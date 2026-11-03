// Intimações e avisos processuais recebidos por e-mail: regras puras (sem rede), testáveis.
// O app só baixa e-mails de remetentes da lista (tribunais e serviços de recorte) e nunca marca nada como lido.
import { isValidCnj, onlyDigits, tribunalFromCnj } from './cnj'
import { todayLocal } from './dates'

export interface ServidorImap {
  host: string
  porta: number
  /** Nome amigável do provedor. */
  provedor: string
  /** Como entrar: senha normal do e-mail ou "senha de app" (Gmail, Yahoo, iCloud). */
  senha: 'normal' | 'app' | 'nao_suportado'
  dica: string
}

const GMAIL: ServidorImap = {
  host: 'imap.gmail.com',
  porta: 993,
  provedor: 'Gmail / Google Workspace',
  senha: 'app',
  dica: 'Use uma "senha de app" do Google (myaccount.google.com/apppasswords), que exige a verificação em duas etapas ligada. A senha normal da conta é recusada pelo Google.'
}
const MICROSOFT: ServidorImap = {
  host: 'outlook.office365.com',
  porta: 993,
  provedor: 'Outlook / Hotmail / Microsoft 365',
  senha: 'nao_suportado',
  dica: 'A Microsoft não aceita mais senha em leitores de e-mail (só login pelo navegador), e isso ainda não está disponível aqui. Alternativa: crie no Outlook uma regra que encaminhe os e-mails dos tribunais para um e-mail Gmail ou do provedor do escritório e cadastre esse e-mail.'
}
const normal = (host: string, provedor: string): ServidorImap => ({ host, porta: 993, provedor, senha: 'normal', dica: 'Use o e-mail completo e a senha do e-mail. Se o provedor tiver verificação em duas etapas, gere uma senha de app.' })

/** Provedores mais comuns no Brasil, pelo domínio do e-mail. */
export const PROVEDORES_POR_DOMINIO: Record<string, ServidorImap> = {
  'gmail.com': GMAIL,
  'googlemail.com': GMAIL,
  'outlook.com': MICROSOFT,
  'outlook.com.br': MICROSOFT,
  'hotmail.com': MICROSOFT,
  'hotmail.com.br': MICROSOFT,
  'live.com': MICROSOFT,
  'msn.com': MICROSOFT,
  'yahoo.com': { host: 'imap.mail.yahoo.com', porta: 993, provedor: 'Yahoo', senha: 'app', dica: 'O Yahoo exige uma "senha de app" (Segurança da conta → Gerar senha de app).' },
  'yahoo.com.br': { host: 'imap.mail.yahoo.com', porta: 993, provedor: 'Yahoo', senha: 'app', dica: 'O Yahoo exige uma "senha de app" (Segurança da conta → Gerar senha de app).' },
  'icloud.com': { host: 'imap.mail.me.com', porta: 993, provedor: 'iCloud', senha: 'app', dica: 'A Apple exige uma "senha de app" (appleid.apple.com → Senhas de app).' },
  'me.com': { host: 'imap.mail.me.com', porta: 993, provedor: 'iCloud', senha: 'app', dica: 'A Apple exige uma "senha de app" (appleid.apple.com → Senhas de app).' },
  'uol.com.br': normal('imap.uol.com.br', 'UOL'),
  'bol.com.br': normal('imap.bol.com.br', 'BOL'),
  'terra.com.br': normal('imap.terra.com.br', 'Terra'),
  'zoho.com': normal('imap.zoho.com', 'Zoho')
}

/** Provedores de e-mail com domínio próprio (escritório), reconhecidos pelo registro MX do domínio. */
const POR_MX: [RegExp, ServidorImap][] = [
  [/google\.com$|googlemail\.com$/i, GMAIL],
  [/outlook\.com$|office365\.com$|microsoft\.com$/i, MICROSOFT],
  [/locaweb\.com\.br$|email-ssl\.com\.br$/i, normal('email-ssl.com.br', 'Locaweb')],
  [/hostinger\.com$/i, normal('imap.hostinger.com', 'Hostinger')],
  [/titan\.email$/i, normal('imap.titan.email', 'Titan')],
  [/zoho\.com$|zoho\.eu$/i, normal('imap.zoho.com', 'Zoho')],
  [/uol\.com\.br$|uolhost\.com\.br$/i, normal('imap.uol.com.br', 'UOL Host')],
  [/kinghost\.net$/i, normal('imap.kinghost.net', 'KingHost')],
  [/umbler\.com$/i, normal('imap.umbler.com', 'Umbler')]
]

export function dominioDoEmail(email: string): string | null {
  const m = /^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(email.trim())
  return m ? m[1].toLowerCase() : null
}

/** Sugere o servidor IMAP pelo domínio; para domínio próprio, consulta o MX (função injetada, sem rede nos testes). */
export async function sugerirServidor(email: string, resolverMx?: (dominio: string) => Promise<string[]>): Promise<ServidorImap | null> {
  const dom = dominioDoEmail(email)
  if (!dom) return null
  if (PROVEDORES_POR_DOMINIO[dom]) return PROVEDORES_POR_DOMINIO[dom]
  if (resolverMx) {
    try {
      const mx = await resolverMx(dom)
      for (const host of mx) for (const [re, s] of POR_MX) if (re.test(host.replace(/\.$/, ''))) return s
    } catch {
      /* sem MX: cai no palpite abaixo */
    }
  }
  return { host: `imap.${dom}`, porta: 993, provedor: `domínio ${dom}`, senha: 'normal', dica: 'Servidor sugerido pelo domínio; confira com quem administra o e-mail do escritório (o endereço IMAP com SSL, porta 993).' }
}

/** Remetentes lidos por padrão: tribunais (.jus.br, inclui PJe, e-SAJ, eproc e CNJ) e serviços de recorte comuns. */
export const REMETENTES_PADRAO = ['jus.br', 'aasp.org.br', 'jusbrasil.com.br', 'jusfy.com.br', 'escavador.com']

export function normalizarRemetentes(lista: string[]): string[] {
  const out = new Set<string>()
  for (const r of lista) {
    const v = r.trim().toLowerCase().replace(/^.*@/, '').replace(/^\.+|\.+$/g, '')
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v)) out.add(v)
  }
  return [...out]
}

/** Endereço do remetente (de "Nome <a@b>" ou "a@b"). */
export function enderecoRemetente(from: string): string | null {
  const m = /<([^<>@\s]+@[^<>\s]+)>/.exec(from) ?? /([^\s<>"]+@[^\s<>"]+)/.exec(from)
  return m ? m[1].toLowerCase().replace(/[>"]$/, '') : null
}

/** O remetente pertence a um dos domínios da lista (o próprio domínio ou subdomínio: tjsp.jus.br ⊂ jus.br). */
export function remetentePermitido(from: string, remetentes: string[]): boolean {
  const end = enderecoRemetente(from)
  if (!end) return false
  const dom = end.split('@')[1] ?? ''
  return remetentes.some((r) => dom === r || dom.endsWith('.' + r))
}

const RE_CNJ = /(?<!\d)(\d{7})[-.\s]?(\d{2})[.\s]?(\d{4})[.\s]?(\d)[.\s]?(\d{2})[.\s]?(\d{4})(?!\d)/g

/** Números CNJ válidos (dígito verificador conferido) com a posição no texto. */
export function cnjsComPosicao(texto: string): { numero: string; pos: number }[] {
  const out: { numero: string; pos: number }[] = []
  for (const m of texto.matchAll(RE_CNJ)) {
    const n = onlyDigits(m.slice(1).join(''))
    if (n.length === 20 && isValidCnj(n)) out.push({ numero: n, pos: m.index! })
  }
  return out
}

export function tipoPelaMensagem(assunto: string, texto: string): string {
  const s = `${assunto}\n${texto.slice(0, 1500)}`
  if (/cita[çc][ãa]o|citad[oa]/i.test(s)) return 'Citação'
  if (/intima[çc][ãa]o|intimad[oa]/i.test(s)) return 'Intimação'
  if (/audi[êe]ncia/i.test(s)) return 'Audiência'
  if (/senten[çc]a/i.test(s)) return 'Sentença'
  if (/despacho|decis[ãa]o/i.test(s)) return 'Decisão/Despacho'
  if (/publica[çc][ãa]o|recorte/i.test(s)) return 'Publicação'
  if (/movimenta/i.test(s)) return 'Movimentação'
  return 'Aviso por e-mail'
}

export interface TrechoProcesso {
  numero: string
  texto: string
}

/**
 * Separa o texto por processo. Um aviso com um só número fica inteiro; um resumo diário com vários processos
 * é cortado onde aparece um número diferente do anterior (cada trecho vai para o seu processo).
 */
export function separarPorProcesso(texto: string): TrechoProcesso[] {
  const achados = cnjsComPosicao(texto)
  const distintos = [...new Set(achados.map((a) => a.numero))]
  if (distintos.length === 0) return []
  if (distintos.length === 1) return [{ numero: distintos[0], texto: texto.trim() }]
  // Início de cada trecho: a primeira ocorrência de um número diferente do trecho atual.
  const cortes: { numero: string; pos: number }[] = []
  for (const a of achados) if (!cortes.length || cortes[cortes.length - 1].numero !== a.numero) cortes.push(a)
  // Recua o corte até o início da linha (o cabeçalho "Processo nº ..." fica no trecho certo).
  const inicioLinha = (pos: number) => {
    const i = texto.lastIndexOf('\n', pos)
    return i < 0 ? 0 : i + 1
  }
  const trechos = new Map<string, string[]>()
  cortes.forEach((c, i) => {
    const ini = i === 0 ? 0 : inicioLinha(c.pos)
    const fim = i + 1 < cortes.length ? inicioLinha(cortes[i + 1].pos) : texto.length
    const t = texto.slice(ini, fim).trim()
    if (t) trechos.set(c.numero, [...(trechos.get(c.numero) ?? []), t])
  })
  return [...trechos].map(([numero, partes]) => ({ numero, texto: partes.join('\n\n') }))
}

export interface MensagemLida {
  messageId: string
  de: string
  assunto: string
  /** Data do e-mail (ISO). */
  data: string
  texto: string
}

export interface PublicacaoDeEmail {
  external_id: string
  data_disponibilizacao: string
  tribunal: string | null
  numero_cnj: string
  tipo: string
  orgao: string | null
  texto: string
  link: null
  fonte: string
}

/** Converte um e-mail já lido em publicações (uma por processo citado). E-mail sem número de processo não gera nada. */
export function publicacoesDoEmail(conta: string, m: MensagemLida, hash: (s: string) => string): PublicacaoDeEmail[] {
  const corpo = m.texto.trim()
  const trechos = separarPorProcesso(`${m.assunto}\n${corpo}`)
  const dataLocal = dataLocalIso(m.data)
  return trechos.map((t) => {
    const trib = tribunalFromCnj(t.numero)
    const cabecalho = `Aviso recebido por e-mail em ${dataLocal.split('-').reverse().join('/')} — de: ${m.de}\nAssunto: ${m.assunto}`
    return {
      external_id: `email:${hash(`${conta.toLowerCase()}|${m.messageId}|${t.numero}`)}`,
      data_disponibilizacao: dataLocal,
      tribunal: trib?.sigla ?? null,
      numero_cnj: t.numero,
      tipo: tipoPelaMensagem(m.assunto, t.texto),
      orgao: null,
      texto: `${cabecalho}\n\n${t.texto}`.slice(0, 60000),
      link: null,
      fonte: `email (${conta.toLowerCase()})`
    }
  })
}

/** Tira o cabeçalho que o app acrescenta ("Aviso recebido por e-mail em…" e "Assunto:") antes de resumir o texto. */
export function semCabecalhoEmail(texto: string): string {
  return texto.replace(/^Aviso recebido por e-mail em [^\n]*\nAssunto: [^\n]*\n+/, '')
}

/** Data local (fuso do computador) de um instante ISO. */
export function dataLocalIso(iso: string): string {
  const d = new Date(iso)
  return todayLocal(isNaN(d.getTime()) ? new Date() : d)
}

/** Data no formato do comando SEARCH do IMAP (ex.: 03-Nov-2026). */
export function dataImap(isoDate: string): string {
  const [a, m, d] = isoDate.slice(0, 10).split('-').map(Number)
  const meses = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${String(d).padStart(2, '0')}-${meses[m - 1]}-${a}`
}
