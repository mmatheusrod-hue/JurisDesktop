// Cliente IMAP mínimo e SOMENTE LEITURA para buscar avisos de intimação na caixa de entrada.
// • Conexão sempre cifrada (TLS, porta 993, certificado conferido). Sem TLS só em teste e só em 127.0.0.1.
// • Abre a caixa com EXAMINE (somente leitura) e baixa com BODY.PEEK (não marca como lido). Nunca envia STORE,
//   EXPUNGE, MOVE, COPY, APPEND nem DELETE — não altera, não apaga e não envia nada.
// • A senha só trafega dentro do TLS e nunca aparece em mensagens de erro ou logs.
import { connect as tlsConnect } from 'node:tls'
import { connect as netConnect } from 'node:net'
import type { Duplex } from 'node:stream'

export interface ImapConfig {
  host: string
  porta: number
  usuario: string
  senha: string
  /** false só é aceito em testes, com servidor em 127.0.0.1/localhost. */
  tls?: boolean
  timeoutMs?: number
}

export type ImapCodigo = 'AUTENTICACAO' | 'CONEXAO' | 'CERTIFICADO' | 'PROTOCOLO' | 'TEMPO'

export class ImapErro extends Error {
  constructor(
    public codigo: ImapCodigo,
    mensagem: string
  ) {
    super(mensagem)
  }
}

type Valor = string | Buffer | null | Valor[]
interface Resposta {
  texto: string
  literais: Buffer[]
}

const LIMITE_LITERAL = 40 * 1024 * 1024
const COMANDOS_PROIBIDOS = /^(STORE|UID STORE|EXPUNGE|UID EXPUNGE|MOVE|UID MOVE|COPY|UID COPY|APPEND|DELETE|SELECT|CREATE|RENAME)\b/i

/** Lê respostas IMAP (linhas e literais {n}) de um fluxo de bytes. */
class Leitor {
  private buf: Buffer = Buffer.alloc(0)
  private atual: Resposta | null = null
  private falta = -1
  private prontas: Resposta[] = []
  private esperando: ((r: Resposta | Error) => void) | null = null
  private erro: Error | null = null

  dados(chunk: Buffer) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk
    try {
      this.processar()
    } catch (e) {
      this.falhar(e as Error)
    }
  }

  falhar(e: Error) {
    if (this.erro) return
    this.erro = e
    const w = this.esperando
    this.esperando = null
    w?.(e)
  }

  private processar() {
    for (;;) {
      if (this.falta >= 0) {
        if (this.buf.length < this.falta) return
        this.atual!.literais.push(Buffer.from(this.buf.subarray(0, this.falta)))
        this.buf = this.buf.subarray(this.falta)
        this.falta = -1
        continue
      }
      const i = this.buf.indexOf('\r\n')
      if (i < 0) {
        if (this.buf.length > 1024 * 1024) throw new ImapErro('PROTOCOLO', 'Resposta do servidor de e-mail fora do padrão.')
        return
      }
      const linha = this.buf.subarray(0, i).toString('latin1')
      this.buf = this.buf.subarray(i + 2)
      if (!this.atual) this.atual = { texto: '', literais: [] }
      const m = /\{(\d+)\+?\}$/.exec(linha)
      if (m) {
        const n = Number(m[1])
        if (n > LIMITE_LITERAL) throw new ImapErro('PROTOCOLO', 'Mensagem grande demais para ler.')
        this.atual.texto += linha.slice(0, m.index) + `\u0000${this.atual.literais.length}\u0000`
        this.falta = n
        continue
      }
      this.atual.texto += linha
      const r = this.atual
      this.atual = null
      if (this.esperando) {
        const w = this.esperando
        this.esperando = null
        w(r)
      } else this.prontas.push(r)
    }
  }

  proxima(): Promise<Resposta> {
    if (this.prontas.length) return Promise.resolve(this.prontas.shift()!)
    if (this.erro) return Promise.reject(this.erro)
    return new Promise((ok, falha) => {
      this.esperando = (r) => (r instanceof Error ? falha(r) : ok(r))
    })
  }
}

/** Analisa uma resposta em átomos, strings, literais (Buffer), NIL (null) e listas. */
export function analisar(r: Resposta): Valor[] {
  const s = r.texto
  let i = 0
  const lista = (fim: string | null): Valor[] => {
    const out: Valor[] = []
    while (i < s.length) {
      const c = s[i]
      if (c === ' ') {
        i++
        continue
      }
      if (fim && c === fim) {
        i++
        return out
      }
      if (c === '(') {
        i++
        out.push(lista(')'))
        continue
      }
      if (c === '"') {
        i++
        let v = ''
        while (i < s.length && s[i] !== '"') {
          if (s[i] === '\\' && i + 1 < s.length) i++
          v += s[i++]
        }
        i++
        out.push(v)
        continue
      }
      if (c === '\u0000') {
        const f = s.indexOf('\u0000', i + 1)
        out.push(r.literais[Number(s.slice(i + 1, f))] ?? Buffer.alloc(0))
        i = f + 1
        continue
      }
      let v = ''
      while (i < s.length && s[i] !== ' ' && s[i] !== ')' && s[i] !== '(' && s[i] !== '\u0000') {
        if (s[i] === '[') {
          // BODY[HEADER.FIELDS (FROM SUBJECT)] e afins: tudo até o "]" correspondente faz parte do átomo.
          let prof = 0
          do {
            if (s[i] === '[') prof++
            else if (s[i] === ']') prof--
            v += s[i++]
          } while (i < s.length && prof > 0)
          continue
        }
        v += s[i++]
      }
      out.push(v.toUpperCase() === 'NIL' ? null : v)
    }
    return out
  }
  return lista(null)
}

function aspas(v: string): string {
  if (/[\r\n\u0000]/.test(v)) throw new ImapErro('PROTOCOLO', 'Valor inválido para o servidor de e-mail.')
  return '"' + v.replace(/[\\"]/g, (c) => '\\' + c) + '"'
}

export interface Cabecalho {
  uid: number
  tamanho: number
  cabecalho: Buffer
}

export class SessaoImap {
  private n = 0
  capacidades = new Set<string>()

  constructor(
    private sock: Duplex,
    private leitor: Leitor,
    private timeoutMs: number
  ) {}

  private escrever(s: string) {
    this.sock.write(s + '\r\n')
  }

  private async proxima(): Promise<Resposta> {
    let t: NodeJS.Timeout | undefined
    try {
      return await Promise.race([
        this.leitor.proxima(),
        new Promise<never>((_ok, falha) => {
          t = setTimeout(() => falha(new ImapErro('TEMPO', 'O servidor de e-mail demorou demais para responder.')), this.timeoutMs)
        })
      ])
    } finally {
      clearTimeout(t)
    }
  }

  /** Envia um comando e junta as respostas até a resposta com a etiqueta. */
  async comando(cmd: string, aoContinuar?: () => string): Promise<{ status: string; texto: string; respostas: Resposta[] }> {
    if (COMANDOS_PROIBIDOS.test(cmd)) throw new ImapErro('PROTOCOLO', 'Comando de alteração bloqueado: o leitor de e-mail é somente leitura.')
    const tag = `J${++this.n}`
    this.escrever(`${tag} ${cmd}`)
    const respostas: Resposta[] = []
    for (;;) {
      const r = await this.proxima()
      if (r.texto.startsWith('+')) {
        if (!aoContinuar) throw new ImapErro('PROTOCOLO', 'O servidor de e-mail pediu um dado inesperado.')
        this.escrever(aoContinuar())
        continue
      }
      if (r.texto.startsWith(tag + ' ')) {
        const m = /^\S+ (OK|NO|BAD)\b ?(.*)$/i.exec(r.texto)
        return { status: (m?.[1] ?? 'BAD').toUpperCase(), texto: m?.[2] ?? r.texto, respostas }
      }
      if (/^\* BYE\b/i.test(r.texto) && !/^LOGOUT/i.test(cmd)) throw new ImapErro('CONEXAO', 'O servidor de e-mail encerrou a conexão.')
      respostas.push(r)
    }
  }

  private async exigirOk(cmd: string) {
    const r = await this.comando(cmd)
    if (r.status !== 'OK') throw new ImapErro('PROTOCOLO', `O servidor de e-mail recusou o pedido (${limpar(r.texto)}).`)
    return r
  }

  async iniciar(usuario: string, senha: string) {
    const g = await this.proxima()
    if (/^\* BYE/i.test(g.texto)) throw new ImapErro('CONEXAO', 'O servidor de e-mail recusou a conexão.')
    if (!/^\* (OK|PREAUTH)/i.test(g.texto)) throw new ImapErro('PROTOCOLO', 'Isto não parece um servidor IMAP.')
    const cap = await this.exigirOk('CAPABILITY')
    for (const r of cap.respostas) {
      const m = /^\* CAPABILITY (.*)$/i.exec(r.texto)
      if (m) for (const c of m[1].split(/\s+/)) this.capacidades.add(c.toUpperCase())
    }
    let r
    if (this.capacidades.has('AUTH=PLAIN')) {
      const plano = Buffer.from(`\u0000${usuario}\u0000${senha}`, 'utf8').toString('base64')
      r = await this.comando('AUTHENTICATE PLAIN', () => plano)
    } else {
      if (this.capacidades.has('LOGINDISABLED')) throw new ImapErro('AUTENTICACAO', 'O servidor de e-mail não aceita login por senha.')
      if (/[^\x20-\x7e]/.test(senha)) throw new ImapErro('AUTENTICACAO', 'Este servidor só aceita senhas sem acentos ou símbolos especiais.')
      r = await this.comando(`LOGIN ${aspas(usuario)} ${aspas(senha)}`)
    }
    if (r.status !== 'OK')
      throw new ImapErro('AUTENTICACAO', `E-mail ou senha recusados pelo provedor${/\[([A-Z-]+)\]/.test(r.texto) ? ` (${/\[([A-Z-]+)\]/.exec(r.texto)![1]})` : ''}.`)
  }

  /** Abre a caixa em modo somente leitura. */
  async examinar(caixa = 'INBOX'): Promise<{ uidValidity: string | null; uidNext: number | null; existentes: number }> {
    const r = await this.exigirOk(`EXAMINE ${aspas(caixa)}`)
    let uidValidity: string | null = null
    let uidNext: number | null = null
    let existentes = 0
    for (const x of r.respostas) {
      const v = /\[UIDVALIDITY (\d+)\]/i.exec(x.texto)
      if (v) uidValidity = v[1]
      const nx = /\[UIDNEXT (\d+)\]/i.exec(x.texto)
      if (nx) uidNext = Number(nx[1])
      const e = /^\* (\d+) EXISTS/i.exec(x.texto)
      if (e) existentes = Number(e[1])
    }
    return { uidValidity, uidNext, existentes }
  }

  async buscarUids(criterios: string): Promise<number[]> {
    const r = await this.exigirOk(`UID SEARCH ${criterios}`)
    const out: number[] = []
    for (const x of r.respostas) {
      const m = /^\* SEARCH\b(.*)$/i.exec(x.texto)
      if (m) for (const n of m[1].trim().split(/\s+/)) if (/^\d+$/.test(n)) out.push(Number(n))
    }
    return [...new Set(out)].sort((a, b) => a - b)
  }

  private async fetch(uids: number[], itens: string): Promise<Map<number, Map<string, Valor>>> {
    const out = new Map<number, Map<string, Valor>>()
    for (let i = 0; i < uids.length; i += 100) {
      const lote = uids.slice(i, i + 100)
      const r = await this.exigirOk(`UID FETCH ${lote.join(',')} ${itens}`)
      for (const x of r.respostas) {
        const v = analisar(x)
        if (v[0] !== '*' || typeof v[2] !== 'string' || v[2].toUpperCase() !== 'FETCH' || !Array.isArray(v[3])) continue
        const campos = new Map<string, Valor>()
        const l = v[3]
        for (let k = 0; k + 1 < l.length; k += 2) if (typeof l[k] === 'string') campos.set((l[k] as string).toUpperCase().replace(/<\d+>$/, ''), l[k + 1])
        const uid = Number(campos.get('UID'))
        if (uid) out.set(uid, campos)
      }
    }
    return out
  }

  async cabecalhos(uids: number[]): Promise<Cabecalho[]> {
    const m = await this.fetch(uids, '(UID RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE MESSAGE-ID)])')
    return [...m].map(([uid, c]) => {
      const corpo = [...c].find(([k]) => k.startsWith('BODY['))?.[1]
      return { uid, tamanho: Number(c.get('RFC822.SIZE') ?? 0), cabecalho: Buffer.isBuffer(corpo) ? corpo : Buffer.from(typeof corpo === 'string' ? corpo : '', 'latin1') }
    })
  }

  /** Baixa a mensagem (no máximo `maxBytes` do começo), sem marcar como lida. */
  async mensagem(uid: number, maxBytes: number): Promise<Buffer | null> {
    const m = await this.fetch([uid], `(UID BODY.PEEK[]<0.${maxBytes}>)`)
    const c = m.get(uid)
    if (!c) return null
    const corpo = [...c].find(([k]) => k.startsWith('BODY['))?.[1]
    return Buffer.isBuffer(corpo) ? corpo : typeof corpo === 'string' ? Buffer.from(corpo, 'latin1') : null
  }

  async sair() {
    try {
      await this.comando('LOGOUT')
    } catch {
      /* já desconectado */
    } finally {
      this.sock.destroy()
    }
  }

  destruir() {
    this.sock.destroy()
  }
}

function limpar(s: string): string {
  return s.replace(/[^\p{L}\p{N} .,:;()[\]_-]/gu, '').slice(0, 120)
}

function erroDeConexao(e: NodeJS.ErrnoException, host: string): ImapErro {
  const c = e.code ?? ''
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ALTNAME|ERR_SSL|ERR_TLS/i.test(c) || /certificate/i.test(e.message))
    return new ImapErro('CERTIFICADO', `O certificado de segurança de ${host} não confere. A conexão foi recusada por segurança.`)
  if (c === 'ENOTFOUND' || c === 'EAI_AGAIN') return new ImapErro('CONEXAO', `Servidor ${host} não encontrado. Confira o endereço do servidor IMAP e a internet.`)
  if (c === 'ECONNREFUSED') return new ImapErro('CONEXAO', `O servidor ${host} recusou a conexão na porta informada.`)
  if (c === 'ETIMEDOUT') return new ImapErro('TEMPO', `O servidor ${host} não respondeu a tempo.`)
  return new ImapErro('CONEXAO', `Falha de conexão com ${host}${c ? ` (${c})` : ''}.`)
}

/** Conecta, autentica e devolve a sessão. Quem chama deve sempre chamar `sair()`. */
export async function abrirImap(cfg: ImapConfig): Promise<SessaoImap> {
  const tls = cfg.tls !== false
  if (!tls && !/^(127\.0\.0\.1|localhost|::1)$/.test(cfg.host)) throw new ImapErro('CONEXAO', 'Conexão sem criptografia não é permitida.')
  if (!cfg.host || !cfg.porta) throw new ImapErro('CONEXAO', 'Informe o servidor IMAP e a porta.')
  const timeoutMs = cfg.timeoutMs ?? 30000
  const leitor = new Leitor()
  const sock: Duplex = await new Promise((ok, falha) => {
    const s = tls
      ? tlsConnect({ host: cfg.host, port: cfg.porta, servername: /^[\d.:]+$/.test(cfg.host) ? undefined : cfg.host, rejectUnauthorized: true, minVersion: 'TLSv1.2' })
      : netConnect({ host: cfg.host, port: cfg.porta })
    const t = setTimeout(() => {
      s.destroy()
      falha(new ImapErro('TEMPO', `O servidor ${cfg.host} não respondeu a tempo.`))
    }, timeoutMs)
    s.once(tls ? 'secureConnect' : 'connect', () => {
      clearTimeout(t)
      ok(s)
    })
    s.once('error', (e) => {
      clearTimeout(t)
      falha(erroDeConexao(e as NodeJS.ErrnoException, cfg.host))
    })
  })
  sock.on('data', (c: Buffer) => leitor.dados(c))
  sock.on('error', (e) => leitor.falhar(erroDeConexao(e as NodeJS.ErrnoException, cfg.host)))
  sock.on('close', () => leitor.falhar(new ImapErro('CONEXAO', 'A conexão com o servidor de e-mail foi encerrada.')))
  const sessao = new SessaoImap(sock, leitor, timeoutMs)
  try {
    await sessao.iniciar(cfg.usuario, cfg.senha)
  } catch (e) {
    sessao.destruir()
    throw e
  }
  return sessao
}

/** Critério de busca: (FROM a OU FROM b ...) e, opcionalmente, desde uma data ou a partir de um UID. */
export function criterioBusca(remetentes: string[], o: { desde?: string; uidMaiorQue?: number }): string {
  const ors = (l: string[]): string => (l.length === 1 ? `FROM ${aspas(l[0])}` : `OR FROM ${aspas(l[0])} ${ors(l.slice(1))}`)
  const partes: string[] = []
  if (o.uidMaiorQue && o.uidMaiorQue > 0) partes.push(`UID ${o.uidMaiorQue + 1}:*`)
  if (o.desde) partes.push(`SINCE ${o.desde}`)
  if (remetentes.length) partes.push(remetentes.length === 1 ? ors(remetentes) : `(${ors(remetentes)})`)
  return partes.join(' ') || 'ALL'
}
