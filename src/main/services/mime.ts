// Leitor de mensagens de e-mail (MIME) só para extrair texto: cabeçalhos, partes texto/HTML, encaminhados e PDFs anexos.
// Sem dependências externas e tolerante a mensagens truncadas (baixamos só o começo de e-mails muito grandes).
import { textoPdf } from './leitorArquivos'

export interface MensagemMime {
  de: string
  assunto: string
  data: string | null
  messageId: string | null
  texto: string
  anexos: string[]
}

type Cabecalhos = Map<string, string>

const LIMITE_PDF = 10 * 1024 * 1024
const LIMITE_PROFUNDIDADE = 6

export function decodificarCharset(buf: Buffer, charset?: string | null): string {
  const cs = (charset ?? 'utf-8').toLowerCase().replace(/^["']|["']$/g, '')
  const nome = /^(utf-?8|us-ascii|ascii)$/.test(cs) ? 'utf-8' : /^(iso-?8859-?1|latin-?1|windows-1252|cp1252)$/.test(cs) ? 'windows-1252' : cs
  if (nome === 'utf-8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf)
    } catch {
      return new TextDecoder('windows-1252').decode(buf)
    }
  }
  try {
    return new TextDecoder(nome).decode(buf)
  } catch {
    return new TextDecoder('utf-8').decode(buf)
  }
}

/** Palavras codificadas do RFC 2047 (=?utf-8?B?...?= e =?iso-8859-1?Q?...?=). */
export function decodificarPalavras(s: string): string {
  return s
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?[^?]+\?[BbQq]\?)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_m, cs: string, enc: string, dados: string) => {
      try {
        const bytes =
          enc.toUpperCase() === 'B'
            ? Buffer.from(dados, 'base64')
            : Buffer.from(dados.replace(/_/g, ' ').replace(/=([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16))), 'latin1')
        return decodificarCharset(bytes, cs.replace(/\*.*$/, ''))
      } catch {
        return dados
      }
    })
}

function lerCabecalhos(bruto: string): Cabecalhos {
  const h: Cabecalhos = new Map()
  for (const linha of bruto.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = linha.indexOf(':')
    if (i <= 0) continue
    const k = linha.slice(0, i).trim().toLowerCase()
    if (!h.has(k)) h.set(k, linha.slice(i + 1).trim())
  }
  return h
}

function parametro(valor: string, nome: string): string | null {
  const re = new RegExp(`(?:^|;)\\s*${nome}\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i')
  const m = re.exec(valor)
  if (!m) return null
  const v = m[1] ?? m[2]
  // RFC 2231 (filename*=utf-8''nome%20com%20espaco)
  const ext = /^([^']*)'[^']*'(.*)$/.exec(v)
  if (ext && /\*=/.test(m[0])) {
    try {
      return decodificarCharset(Buffer.from(decodeURIComponent(ext[2]), 'latin1'), ext[1] || 'utf-8')
    } catch {
      return ext[2]
    }
  }
  return v
}

function decodificarCorpo(corpo: Buffer, cte: string | undefined): Buffer {
  const enc = (cte ?? '').trim().toLowerCase()
  if (enc === 'base64') return Buffer.from(corpo.toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64')
  if (enc === 'quoted-printable') {
    const s = corpo
      .toString('latin1')
      .replace(/=\r?\n/g, '')
      .replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
    return Buffer.from(s, 'latin1')
  }
  return corpo
}

const ENTIDADES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', sect: '§', deg: '°', ndash: '–', mdash: '—', hellip: '…',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', bull: '•', euro: '€', copy: '©', reg: '®'
}
const ACENTOS: Record<string, string> = { acute: '́', grave: '̀', circ: '̂', tilde: '̃', uml: '̈', cedil: '̧' }

function entidade(nome: string): string | null {
  if (ENTIDADES[nome]) return ENTIDADES[nome]
  const m = /^([a-zA-Z])(acute|grave|circ|tilde|uml|cedil)$/.exec(nome)
  return m ? (m[1] + ACENTOS[m[2]]).normalize('NFC') : null
}

/** HTML de e-mail → texto legível (parágrafos e linhas de tabela viram quebras de linha). */
export function htmlParaTexto(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote|section|article)\s*>/gi, '\n')
    .replace(/<(p|div|tr|li|h[1-6]|table)\b[^>]*>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' \t')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-zA-Z]+);/g, (m, n: string) => entidade(n) ?? m)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

interface Parte {
  cab: Cabecalhos
  corpo: Buffer
}

function separarCabecalho(buf: Buffer): Parte {
  const s = buf.toString('latin1')
  let i = s.search(/\r?\n\r?\n/)
  let corpoIni: number
  if (i < 0) {
    i = s.length
    corpoIni = s.length
  } else corpoIni = i + (s.slice(i).match(/^\r?\n\r?\n/)![0].length)
  const brutoCab = decodificarCharset(buf.subarray(0, i), 'utf-8')
  return { cab: lerCabecalhos(brutoCab), corpo: buf.subarray(corpoIni) }
}

function partesMultipart(corpo: Buffer, fronteira: string): Buffer[] {
  const s = corpo.toString('latin1')
  const marca = '--' + fronteira
  const partes: Buffer[] = []
  let pos = s.indexOf(marca)
  while (pos >= 0) {
    const fimLinha = s.indexOf('\n', pos)
    if (fimLinha < 0) break
    if (s.startsWith(marca + '--', pos)) break
    const prox = s.indexOf('\n' + marca, fimLinha)
    const fim = prox < 0 ? s.length : prox
    let parte = s.slice(fimLinha + 1, fim)
    if (parte.endsWith('\r')) parte = parte.slice(0, -1)
    partes.push(Buffer.from(parte, 'latin1'))
    if (prox < 0) break
    pos = prox + 1
  }
  return partes
}

interface Coleta {
  /** Textos na ordem em que aparecem (o HTML já convertido). */
  textos: string[]
  anexos: string[]
}

function coletar(p: Parte, c: Coleta, nivel: number) {
  if (nivel > LIMITE_PROFUNDIDADE) return
  const ct = p.cab.get('content-type') ?? 'text/plain'
  const tipo = ct.split(';')[0].trim().toLowerCase()
  const disp = p.cab.get('content-disposition') ?? ''
  const nome = decodificarPalavras(parametro(disp, 'filename') ?? parametro(ct, 'name') ?? '')
  if (tipo.startsWith('multipart/')) {
    const fr = parametro(ct, 'boundary')
    if (!fr) return
    const filhos = partesMultipart(p.corpo, fr).map(separarCabecalho)
    if (tipo === 'multipart/alternative') {
      // Prefere o texto simples; se não houver, o HTML.
      const plano = filhos.find((f) => /^text\/plain/i.test(f.cab.get('content-type') ?? 'text/plain'))
      const escolhido = plano && textoDaParte(plano).trim().length > 20 ? plano : filhos.find((f) => /^text\/html/i.test(f.cab.get('content-type') ?? '')) ?? plano
      for (const f of escolhido ? [escolhido, ...filhos.filter((x) => !/^text\//i.test(x.cab.get('content-type') ?? 'text/plain'))] : filhos) coletar(f, c, nivel + 1)
    } else for (const f of filhos) coletar(f, c, nivel + 1)
    return
  }
  if (tipo === 'message/rfc822') {
    // E-mail encaminhado como anexo: entra inteiro (com remetente e assunto originais).
    const interno = separarCabecalho(decodificarCorpo(p.corpo, p.cab.get('content-transfer-encoding')))
    const de = decodificarPalavras(interno.cab.get('from') ?? '')
    const as = decodificarPalavras(interno.cab.get('subject') ?? '')
    c.textos.push(`---------- Mensagem encaminhada ----------\nDe: ${de}\nAssunto: ${as}`)
    coletar(interno, c, nivel + 1)
    return
  }
  const anexo = /attachment/i.test(disp) || (!!nome && !tipo.startsWith('text/'))
  if (tipo === 'application/pdf' || (/octet-stream/.test(tipo) && /\.pdf$/i.test(nome))) {
    c.anexos.push(nome || 'anexo.pdf')
    const bin = decodificarCorpo(p.corpo, p.cab.get('content-transfer-encoding'))
    if (bin.length <= LIMITE_PDF) {
      try {
        const r = textoPdf(bin)
        if (r.temTexto && r.texto.trim()) c.textos.push(`---------- Anexo: ${nome || 'documento.pdf'} ----------\n${r.texto.trim()}`)
      } catch {
        /* PDF ilegível ou truncado: fica só o nome do anexo */
      }
    }
    return
  }
  if (anexo) {
    if (nome) c.anexos.push(nome)
    return
  }
  if (tipo === 'text/html') c.textos.push(htmlParaTexto(textoDaParte(p)))
  else if (tipo.startsWith('text/')) c.textos.push(textoDaParte(p))
}

function textoDaParte(p: Parte): string {
  const ct = p.cab.get('content-type') ?? 'text/plain'
  return decodificarCharset(decodificarCorpo(p.corpo, p.cab.get('content-transfer-encoding')), parametro(ct, 'charset'))
}

export function lerMensagem(buf: Buffer): MensagemMime {
  const raiz = separarCabecalho(buf)
  const c: Coleta = { textos: [], anexos: [] }
  coletar(raiz, c, 0)
  const partes = c.textos.filter((t) => t.trim())
  const dataBruta = raiz.cab.get('date')
  const data = dataBruta && !isNaN(Date.parse(dataBruta)) ? new Date(dataBruta).toISOString() : null
  return {
    de: decodificarPalavras(raiz.cab.get('from') ?? ''),
    assunto: decodificarPalavras(raiz.cab.get('subject') ?? '').replace(/\s+/g, ' ').trim(),
    data,
    messageId: (raiz.cab.get('message-id') ?? '').trim() || null,
    texto: partes
      .join('\n\n')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    anexos: c.anexos
  }
}
