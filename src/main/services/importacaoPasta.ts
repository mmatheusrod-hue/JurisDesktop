// Análise SOMENTE LEITURA da pasta de trabalho do escritório (ex.: "Serviços"), para propor um cadastro revisável:
// clientes (pasta por cliente), área, assunto/situação, processos (números CNJ achados nos arquivos), modelos (.docx)
// e dados da planilha de clientes. Nada é movido, renomeado, apagado ou copiado; atalhos (links) são ignorados.
import { promises as fsp, type Dirent } from 'node:fs'
import { join, relative, sep, extname, basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import { textoDocx, linhasXlsx, textoPdf, textoDocBinario, extrairCnjs, extrairCnjsComContexto, formatCnj, onlyDigits } from './leitorArquivos'

export interface Progresso {
  fase: 'listando' | 'lendo' | 'concluido'
  feitos: number
  total: number
  arquivoAtual?: string
}

export interface OpcoesAnalise {
  lerPdfs?: boolean
  limiteArquivoMB?: number
  cancelado?: () => boolean
  onProgresso?: (p: Progresso) => void
}

export interface CnjAchado {
  numero: string
  formatado: string
  arquivos: string[]
  tambemEm: string[]
  /** Provável processo DO cliente (pré-marcado). Números citados só como jurisprudência ficam desmarcados. */
  sugerido: boolean
  motivo: string
}

interface CnjBruto {
  arquivos: string[]
  noNome: boolean
  cabecalho: boolean
  naPlanilha: boolean
}

export interface ClienteProposto {
  chave: string
  origem: 'pasta' | 'planilha'
  pastaRelativa: string | null
  nomePasta: string | null
  nomeSugerido: string | null
  tipo: 'PF' | 'PJ'
  area: string | null
  assunto: string | null
  situacao: string | null
  parteContraria: string | null
  arquivos: number
  cnjs: CnjAchado[]
  planilha: { linha: number; nome: string; contato: string | null; valor: string | null; situacao: string | null; tipoAcao: string | null } | null
  sugerirImportar: boolean
  alertas: string[]
}

export interface ModeloProposto {
  chave: string
  rel: string
  nome: string
  ext: string
  importavel: boolean
  motivo: string | null
  previa: string | null
}

export interface Proposta {
  id: string
  raiz: string
  geradaEm: string
  estatisticas: {
    pastas: number
    arquivos: number
    megabytes: number
    lidos: number
    pdfsLidos: number
    pdfsSemTexto: number
    grandesIgnorados: number
    compactadosNaoAbertos: number
    midias: number
    atalhosIgnorados: number
    duracaoMs: number
  }
  clientes: ClienteProposto[]
  processosSemCliente: CnjAchado[]
  modelos: ModeloProposto[]
  planilha: { arquivo: string; linhas: number; colunas: string[]; casadas: number } | null
  avisos: string[]
}

/** Dados que ficam só no processo principal (caminhos absolutos e textos dos modelos). */
export interface PropostaInterna {
  publica: Proposta
  pastas: Map<string, string>
  textosModelos: Map<string, string>
}

// ── heurísticas de nomes de pasta ───────────────────────────────────────────
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const norm = (s: string) => semAcento(s).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const PARTICULAS = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])

function tituloCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}
const ehMaiusculo = (s: string) => /[A-ZÀ-Ý]/.test(s) && s === s.toUpperCase()

const AREA_PASTA: [RegExp, string][] = [
  [/c[ií]vel.*consum|consum.*c[ií]vel/i, 'Cível e Consumidor'],
  [/penal.*administr/i, 'Penal e Administrativo'],
  [/trabalh/i, 'Trabalhista'],
  [/previd/i, 'Previdenciário'],
  [/c[ií]vel/i, 'Cível'],
  [/consum/i, 'Consumidor'],
  [/penal|criminal/i, 'Penal'],
  [/fam[ií]lia/i, 'Família'],
  [/tribut/i, 'Tributário']
]
function areaDoNome(nome: string): string | null {
  const resto = nome.replace(/^\d{1,3}\s*[-–.]\s*/, '')
  return AREA_PASTA.find(([re]) => re.test(resto))?.[1] ?? null
}
function areaPorPalavras(t: string): string | null {
  const s = norm(t)
  if (/aposentad|inss|bpc|loas|auxilio|pensao por morte|previd|beneficio/.test(s)) return 'Previdenciário'
  if (/\brt\b|reclamac|trabalh|rescis|fgts/.test(s)) return 'Trabalhista'
  if (/flagrant|criminal|penal|denuncia|inquerito/.test(s)) return 'Penal'
  if (/consum|banco|indeniz|revisional|cobranc|contrato|acao/.test(s)) return 'Cível e Consumidor'
  if (/divorc|alimentos|guarda|inventari/.test(s)) return 'Família'
  return null
}

const SITUACOES: [RegExp, string][] = [
  [/esperando documentos?|aguardando documentos?/i, 'aguardando documentos'],
  [/\bfeito\b/i, 'feito'],
  [/\bganh(ei|o|amos)\b/i, 'ganho'],
  [/\bperd(i|ido|emos)\b/i, 'perdido'],
  [/\barquivad[oa]\b/i, 'arquivado'],
  [/\b(encerrad|conclu[ií]d|finalizad)[oa]\b/i, 'encerrado']
]
const ASSUNTOS: [RegExp, string][] = [
  [/aposentadoria especial/i, 'Aposentadoria especial'],
  [/aposentadoria por idade/i, 'Aposentadoria por idade'],
  [/aposentadoria por invalidez/i, 'Aposentadoria por invalidez'],
  [/aposentadoria/i, 'Aposentadoria'],
  [/revis[aã]o\s+(do\s+)?inss/i, 'Revisão INSS'],
  [/aux[ií]lio[- ]acidente/i, 'Auxílio-acidente'],
  [/aux[ií]lio[- ]doen[çc]a|incapacidade/i, 'Benefício por incapacidade'],
  [/bpc\s*\/?\s*loas|\bbpc\b|\bloas\b/i, 'BPC/LOAS'],
  [/pens[aã]o por morte/i, 'Pensão por morte'],
  [/reclama[çc][aã]o trabalhista|\brt\b/i, 'Reclamação trabalhista'],
  [/processo trabalhista/i, 'Processo trabalhista'],
  [/audi[eê]ncias?/i, 'Audiências'],
  [/flagrant\w*/i, 'Prisão em flagrante'],
  [/den[uú]ncia/i, 'Denúncia'],
  [/cidadania(\s+(portuguesa|italiana|espanhola|alem[aã]))?/i, 'Cidadania'],
  [/revisional/i, 'Revisional'],
  [/indeniza\w*/i, 'Indenização'],
  [/div[oó]rcio/i, 'Divórcio'],
  [/pens[aã]o aliment\w*|\balimentos\b/i, 'Alimentos'],
  [/invent[aá]rio/i, 'Inventário']
]
const EMPRESAS =
  /\b(companhia|cia|banco|ltda|s\/?a|eireli|ita[uú]|santander|bradesco|caixa|nubank|inter|volvo|citro[eë]n|fiat|decolar|azul|latam|gol|claro|vivo|tim|amazon|mercado livre|magazine|energia|cpfl|sabesp|enel|facop|tigrinho|carros|seguradora|seguros|construtora|imobili[aá]ria|faculdade|universidade|escola)\b/i
const APOIO = /^(jurisprud|modelos?|refer|anexos|diversos|a classificar|fotos?$|backup|documentos avulsos|pendencia|temp)/i

export function interpretarNomePasta(original: string) {
  const alertas: string[] = []
  let s = original.trim()
  let assunto: string | null = null
  let situacao: string | null = null
  let parteContraria: string | null = null
  const nomes: string[] = []
  if (/\bmpf\b|minist[eé]rio\s+p[uú]blico/i.test(s)) {
    alertas.push('Possível material do MPF: fica fora da advocacia privada por padrão.')
    // "MPF" não é nome de cliente: some do texto antes de procurar o nome.
    s = s.replace(/\bmpf\b|minist[eé]rio\s+p[uú]blico(\s+federal)?/gi, ' ').replace(/\s+/g, ' ').trim()
  }
  if (APOIO.test(semAcento(s))) return { nome: null, assunto: null, situacao: null, parteContraria: null, tipo: 'PF' as const, apoio: true, alertas: ['Pasta de apoio (não parece ser de cliente).'] }
  // Parênteses: "(FLAGRANTEADO)" etc.
  s = s.replace(/\(([^)]{2,40})\)/g, (_m, dentro: string) => {
    const a = ASSUNTOS.find(([re]) => re.test(dentro))
    if (a) assunto ??= a[1]
    else alertas.push(`Observação no nome da pasta: ${dentro.trim()}`)
    return ' '
  })
  // "Fulano x Empresa" / "Fulano contra Empresa"
  const versus = /^(.+?)\s+(?:x|vs\.?|versus|contra)\s+(.+)$/i.exec(s)
  if (versus) {
    s = versus[1]
    parteContraria = versus[2].trim()
  }
  const segmentos = s
    .split(/\s+[-–]\s*|\s*[-–]\s+/)
    .flatMap((seg) => {
      const m = /^([^-]+)-([^-]+)$/.exec(seg.trim())
      if (m && (ASSUNTOS.some(([re]) => re.test(m[2])) || SITUACOES.some(([re]) => re.test(m[2])) || /^[A-Z]{1,3}$/.test(m[2]))) return [m[1], m[2]]
      return [seg]
    })
    .map((x) => x.trim())
    .filter(Boolean)
  for (let seg of segmentos) {
    const st = SITUACOES.find(([re]) => re.test(seg))
    if (st) {
      situacao ??= st[1]
      seg = seg.replace(st[0], ' ').trim()
    }
    if (/^[A-Z]{1,3}$/.test(seg) && nomes.length && !ASSUNTOS.some(([re]) => re.test(seg))) {
      assunto ??= `Sigla na pasta: ${seg}`
      continue
    }
    if (/^(a[çc][aã]o|processo)\b/i.test(seg)) {
      assunto ??= seg
      const resto = seg.replace(/^(a[çc][aã]o|processo)\s*/i, '').trim()
      if (resto && EMPRESAS.test(resto)) parteContraria ??= resto
      else if (resto && !/\d/.test(resto) && resto.split(/\s+/).length <= 5 && resto.split(/\s+/).every((w) => PARTICULAS.has(w.toLowerCase()) || /^[A-ZÀ-Ý]/.test(w))) {
        nomes.push(resto)
        assunto = null
      }
      continue
    }
    const a = ASSUNTOS.find(([re]) => re.test(seg))
    if (a) {
      assunto ??= a[1]
      seg = seg.replace(a[0], ' ').replace(/\s+/g, ' ').trim()
    }
    if (/\bmenor\b/i.test(seg)) {
      alertas.push('Cliente menor de idade: confira o representante legal.')
      seg = seg.replace(/\bmenor\b/i, ' ').replace(/\s+/g, ' ').trim()
    }
    if (!seg) continue
    if (/\d/.test(seg)) {
      assunto ??= seg
      continue
    }
    if (EMPRESAS.test(seg)) {
      const empresas = seg.match(new RegExp(EMPRESAS.source, 'gi')) ?? []
      const sobra = seg.replace(new RegExp(EMPRESAS.source, 'gi'), ' ').replace(/\s+/g, ' ').trim()
      if (sobra && sobra.split(/\s+/).length <= 3 && !nomes.length) {
        nomes.push(sobra)
        parteContraria ??= tituloCase(empresas.join(' '))
      } else parteContraria ??= seg
      continue
    }
    const palavras = seg.split(/\s+/)
    const pareceNome = palavras.length <= 2 || ehMaiusculo(seg) || palavras.every((w) => PARTICULAS.has(w.toLowerCase()) || /^[A-ZÀ-Ý]/.test(w))
    if (pareceNome && palavras.length <= 7) nomes.push(seg)
    else assunto ??= seg
  }
  let nome = nomes[0] ?? null
  if (nome) {
    if (/^[A-ZÀ-Ý]{2,6}$/.test(nome)) alertas.push('Nome curto em maiúsculas: confira se é pessoa, empresa ou sigla.')
    else if (ehMaiusculo(nome) || nome === nome.toLowerCase()) nome = tituloCase(nome)
  }
  if (!nome) alertas.push('Não foi possível identificar o nome do cliente: preencha antes de importar.')
  if (parteContraria && ehMaiusculo(parteContraria)) parteContraria = tituloCase(parteContraria)
  return { nome, assunto, situacao, parteContraria, tipo: 'PF' as const, apoio: false, alertas }
}

// ── leitura de arquivos ─────────────────────────────────────────────────────
const TEXTO = new Set(['.txt', '.md', '.csv', '.html', '.htm', '.json', '.xml', '.eml', '.rtf'])
const MIDIA = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.mp4', '.mov', '.avi', '.ogg', '.opus', '.mp3', '.m4a', '.wav'])
const COMPACTADO = new Set(['.zip', '.rar', '.7z', '.tar', '.gz'])
const MODELO_NOME = /modelo|procura[çc][ãa]o|declara[çc][ãa]o|contrato|hipossufic|substabelec|requerimento|peti[çc][ãa]o inicial|inicial/i
const IGNORAR_PASTAS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information'])

interface ArquivoListado {
  abs: string
  rel: string
  partes: string[]
  ext: string
  tamanho: number
}

async function listar(raiz: string, est: Proposta['estatisticas'], opts: OpcoesAnalise): Promise<ArquivoListado[]> {
  const out: ArquivoListado[] = []
  const pilha = [raiz]
  while (pilha.length) {
    if (opts.cancelado?.()) throw new Error('CANCELADO')
    const dir = pilha.pop()!
    let itens: Dirent[]
    try {
      itens = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const it of itens) {
      const abs = join(dir, it.name)
      if (it.isSymbolicLink()) {
        est.atalhosIgnorados++
        continue
      }
      if (it.isDirectory()) {
        if (IGNORAR_PASTAS.has(it.name.toLowerCase())) continue
        est.pastas++
        pilha.push(abs)
      } else if (it.isFile()) {
        if (/^~\$|^desktop\.ini$|^thumbs\.db$/i.test(it.name)) continue
        let tamanho = 0
        try {
          tamanho = (await fsp.lstat(abs)).size
        } catch {
          continue
        }
        const rel = relative(raiz, abs)
        out.push({ abs, rel, partes: rel.split(sep), ext: extname(it.name).toLowerCase(), tamanho })
      }
    }
    opts.onProgresso?.({ fase: 'listando', feitos: out.length, total: 0 })
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel, 'pt-BR'))
}

async function textoDoArquivo(a: ArquivoListado, opts: OpcoesAnalise, est: Proposta['estatisticas']): Promise<string> {
  const limite = (opts.limiteArquivoMB ?? 30) * 1024 * 1024
  const ler = TEXTO.has(a.ext) || a.ext === '.docx' || a.ext === '.doc' || (a.ext === '.pdf' && opts.lerPdfs !== false)
  if (!ler) return ''
  if (a.tamanho > limite) {
    est.grandesIgnorados++
    return ''
  }
  let buf: Buffer
  try {
    buf = await fsp.readFile(a.abs, { flag: 'r' })
  } catch {
    return ''
  }
  est.lidos++
  try {
    if (TEXTO.has(a.ext)) return buf.toString('utf8')
    if (a.ext === '.docx') return textoDocx(buf)
    if (a.ext === '.doc') return textoDocBinario(buf)
    if (a.ext === '.pdf') {
      est.pdfsLidos++
      const r = textoPdf(buf)
      if (!r.temTexto) est.pdfsSemTexto++
      return r.texto
    }
  } catch {
    /* arquivo corrompido ou protegido: segue */
  }
  return ''
}

// ── análise ─────────────────────────────────────────────────────────────────
export async function analisarPasta(raiz: string, opts: OpcoesAnalise = {}): Promise<PropostaInterna> {
  const inicio = Date.now()
  const st = await fsp.stat(raiz).catch(() => null)
  if (!st?.isDirectory()) throw new Error('PASTA_INVALIDA')
  const est: Proposta['estatisticas'] = {
    pastas: 0,
    arquivos: 0,
    megabytes: 0,
    lidos: 0,
    pdfsLidos: 0,
    pdfsSemTexto: 0,
    grandesIgnorados: 0,
    compactadosNaoAbertos: 0,
    midias: 0,
    atalhosIgnorados: 0,
    duracaoMs: 0
  }
  const arquivos = await listar(raiz, est, opts)
  est.arquivos = arquivos.length
  est.megabytes = Math.round(arquivos.reduce((s, a) => s + a.tamanho, 0) / 1024 / 1024)

  // Unidade de cliente: "<área>/<cliente>/..." ou "<cliente>/..." na raiz.
  const clientes = new Map<string, ClienteProposto & { _cnj: Map<string, CnjBruto> }>()
  const pastas = new Map<string, string>()
  const semCliente = new Map<string, string[]>()
  const modelos: ModeloProposto[] = []
  const textosModelos = new Map<string, string>()
  let planilhaArquivo: ArquivoListado | null = null

  function unidade(a: ArquivoListado): { chave: string; nomePasta: string; area: string | null } | null {
    const [p0, p1] = a.partes
    if (a.partes.length < 2) return null
    const ehArea = /^\d{1,3}\s*[-–.]\s*\S/.test(p0)
    if (ehArea) {
      if (/controle|administra[çc][ãa]o do escrit|escrit[óo]rio/i.test(p0)) return null
      if (a.partes.length < 3) return null
      return { chave: `${p0}${sep}${p1}`, nomePasta: p1, area: areaDoNome(p0) }
    }
    return { chave: p0, nomePasta: p0, area: null }
  }

  let feitos = 0
  for (const a of arquivos) {
    if (opts.cancelado?.()) throw new Error('CANCELADO')
    feitos++
    if (feitos % 15 === 0 || feitos === arquivos.length) opts.onProgresso?.({ fase: 'lendo', feitos, total: arquivos.length, arquivoAtual: a.partes.slice(0, 2).join(' / ') })
    if (MIDIA.has(a.ext)) est.midias++
    if (COMPACTADO.has(a.ext)) est.compactadosNaoAbertos++
    const nomeArq = basename(a.rel)
    if (!planilhaArquivo && a.ext === '.xlsx' && /client/i.test(nomeArq) && a.partes.length <= 2) planilhaArquivo = a

    const ehModelo =
      ['.docx', '.doc', '.pdf'].includes(a.ext) &&
      (a.partes.slice(0, -1).some((p) => /modelos?/i.test(p)) || (a.partes.length === 1 && MODELO_NOME.test(nomeArq) && a.ext !== '.pdf'))
    const texto = `${nomeArq}\n${await textoDoArquivo(a, opts, est)}`
    if (ehModelo) {
      const chave = `modelo:${a.rel}`
      const nome = basename(nomeArq, a.ext).replace(/[_]+/g, ' ').trim()
      if (a.ext === '.docx') {
        const corpo = texto.slice(nomeArq.length + 1).trim()
        const ok = corpo.length >= 50
        if (ok) textosModelos.set(chave, corpo)
        modelos.push({ chave, rel: a.rel, nome, ext: a.ext, importavel: ok, motivo: ok ? null : 'Documento sem texto suficiente.', previa: ok ? corpo.slice(0, 280) : null })
      } else {
        modelos.push({
          chave,
          rel: a.rel,
          nome,
          ext: a.ext,
          importavel: false,
          motivo: a.ext === '.doc' ? 'Formato .doc antigo: abra no Word e salve como .docx para importar como modelo.' : 'PDF serve como referência; não é um modelo editável.',
          previa: null
        })
      }
    }

    const doNome = new Set(extrairCnjs(nomeArq))
    const doTexto = extrairCnjsComContexto(texto.slice(nomeArq.length + 1))
    const todos = new Set([...doNome, ...doTexto.keys()])
    const u = unidade(a)
    if (!u) {
      for (const n of todos) semCliente.set(n, [...(semCliente.get(n) ?? []), a.rel].slice(0, 5))
      continue
    }
    let c = clientes.get(u.chave)
    if (!c) {
      const i = interpretarNomePasta(u.nomePasta)
      const area = u.area ?? areaPorPalavras(`${u.nomePasta} ${i.assunto ?? ''}`)
      c = {
        chave: u.chave,
        origem: 'pasta',
        pastaRelativa: u.chave,
        nomePasta: u.nomePasta,
        nomeSugerido: i.nome,
        tipo: i.tipo,
        area,
        assunto: i.assunto,
        situacao: i.situacao,
        parteContraria: i.parteContraria,
        arquivos: 0,
        cnjs: [],
        planilha: null,
        sugerirImportar: !!i.nome && !i.apoio && !i.alertas.some((x) => x.includes('MPF')),
        alertas: i.alertas,
        _cnj: new Map()
      }
      clientes.set(u.chave, c)
      pastas.set(u.chave, join(raiz, u.chave))
    }
    c.arquivos++
    for (const n of todos) {
      const x = c._cnj.get(n) ?? { arquivos: [], noNome: false, cabecalho: false, naPlanilha: false }
      x.arquivos.push(a.rel)
      x.noNome ||= doNome.has(n)
      x.cabecalho ||= !!doTexto.get(n)?.cabecalho
      c._cnj.set(n, x)
    }
  }

  // Cada número fica no cliente onde aparece em mais arquivos; os demais ficam como "também citado em".
  const dono = new Map<string, string>()
  for (const c of clientes.values())
    for (const [n, arqs] of c._cnj) {
      const atual = dono.get(n)
      if (!atual || (clientes.get(atual)!._cnj.get(n)?.arquivos.length ?? 0) < arqs.arquivos.length) dono.set(n, c.chave)
    }

  // Planilha de clientes: casa primeiro pelo número do processo, depois pelo nome.
  let planilha: Proposta['planilha'] = null
  const avisos: string[] = []
  if (planilhaArquivo) {
    try {
      const linhas = linhasXlsx(await fsp.readFile(planilhaArquivo.abs))
      const cab = (linhas[0] ?? []).map((h) => norm(h))
      const col = (re: RegExp) => cab.findIndex((h) => re.test(h))
      const iNome = col(/nome|cliente/)
      const iProc = col(/processo|cnj|numero/)
      const iTipo = col(/tipo|acao|assunto/)
      const iEstado = col(/estado|situac|status|fase/)
      const iValor = col(/valor/)
      const iContato = col(/contato|telefone|celular|whats|fone/)
      let casadas = 0
      linhas.slice(1).forEach((l, k) => {
        const nome = (l[iNome] ?? '').trim()
        if (!nome) return
        const procs = iProc >= 0 ? extrairCnjs(l[iProc] ?? '') : []
        const dados = {
          linha: k + 2,
          nome,
          contato: iContato >= 0 ? (l[iContato] ?? '').trim() || null : null,
          valor: iValor >= 0 ? (l[iValor] ?? '').trim() || null : null,
          situacao: iEstado >= 0 ? (l[iEstado] ?? '').trim() || null : null,
          tipoAcao: iTipo >= 0 ? (l[iTipo] ?? '').trim() || null : null
        }
        const nn = norm(nome)
        let alvo = [...clientes.values()].find((c) => procs.some((p) => c._cnj.has(p)))
        if (!alvo)
          alvo = [...clientes.values()].find((c) => {
            if (!c.nomeSugerido) return false
            const nc = norm(c.nomeSugerido)
            return nc === nn || (nc.length >= 4 && (nn.startsWith(nc + ' ') || nc.startsWith(nn + ' ')))
          })
        const origemPlanilha = `${basename(planilhaArquivo!.rel)} (linha ${dados.linha})`
        const marcar = (c: { chave: string; _cnj: Map<string, CnjBruto> }) => {
          for (const p of procs) {
            const x = c._cnj.get(p) ?? { arquivos: [], noNome: false, cabecalho: false, naPlanilha: false }
            x.naPlanilha = true
            x.arquivos.push(origemPlanilha)
            c._cnj.set(p, x)
            dono.set(p, c.chave)
          }
        }
        if (alvo) {
          casadas++
          if (!alvo.planilha) {
            alvo.planilha = dados
            if (nome.length > (alvo.nomeSugerido?.length ?? 0)) alvo.nomeSugerido = ehMaiusculo(nome) ? tituloCase(nome) : nome
            alvo.assunto ??= dados.tipoAcao
          } else alvo.alertas.push(`Também aparece na linha ${dados.linha} da planilha.`)
          alvo.sugerirImportar = alvo.sugerirImportar || (!!alvo.nomeSugerido && !alvo.alertas.some((x) => x.includes('MPF')))
          marcar(alvo)
        } else {
          const chave = `planilha:${dados.linha}`
          clientes.set(chave, {
            chave,
            origem: 'planilha',
            pastaRelativa: null,
            nomePasta: null,
            nomeSugerido: ehMaiusculo(nome) ? tituloCase(nome) : nome,
            tipo: 'PF',
            area: areaPorPalavras(`${dados.tipoAcao ?? ''}`),
            assunto: dados.tipoAcao,
            situacao: dados.situacao,
            parteContraria: null,
            arquivos: 0,
            cnjs: [],
            planilha: dados,
            sugerirImportar: true,
            alertas: ['Cliente só na planilha (sem pasta própria).'],
            _cnj: new Map()
          })
          marcar(clientes.get(chave)!)
        }
      })
      planilha = { arquivo: planilhaArquivo.rel, linhas: Math.max(0, linhas.length - 1), colunas: linhas[0] ?? [], casadas }
    } catch {
      avisos.push(`Não foi possível ler a planilha ${planilhaArquivo.rel}.`)
    }
  }

  for (const c of clientes.values()) {
    const meus = [...c._cnj.entries()].filter(([n]) => dono.get(n) === c.chave)
    // O número do próprio caso costuma aparecer em muitos arquivos da pasta; precedentes aparecem em poucos.
    const topo = Math.max(0, ...meus.map(([, x]) => new Set(x.arquivos).size))
    const corte = Math.max(3, Math.ceil(topo * 0.3))
    c.cnjs = meus
      .map(([n, x]): CnjAchado => {
        const outros = [...clientes.values()].filter((o) => o.chave !== c.chave && o._cnj.has(n)).map((o) => o.nomePasta ?? o.nomeSugerido ?? o.chave)
        const distintos = new Set(x.arquivos).size
        let sugerido = false
        let motivo: string
        if (x.naPlanilha) {
          sugerido = true
          motivo = 'Está na planilha de clientes.'
        } else if (outros.length >= 2) motivo = 'Citado em pastas de vários clientes (provável jurisprudência).'
        else if (x.noNome) {
          sugerido = true
          motivo = 'Aparece no nome de um arquivo do cliente.'
        } else if (distintos >= corte) {
          sugerido = true
          motivo = `Aparece em ${distintos} arquivos do cliente.`
        } else if (x.cabecalho && ((distintos >= 2 && distintos >= Math.ceil(topo * 0.3)) || meus.length <= 2)) {
          sugerido = true
          motivo = distintos >= 2 ? 'Aparece como "processo nº" em mais de um arquivo.' : 'Único número da pasta, citado como "processo nº".'
        } else motivo = distintos === 1 ? 'Citado em um único arquivo (pode ser jurisprudência).' : `Citado em ${distintos} arquivos.`
        return { numero: n, formatado: formatCnj(n), arquivos: [...new Set(x.arquivos)].slice(0, 5), tambemEm: outros, sugerido, motivo }
      })
      .sort((a, b) => Number(b.sugerido) - Number(a.sugerido) || b.arquivos.length - a.arquivos.length)
  }
  for (const n of dono.keys()) semCliente.delete(n)
  if (est.atalhosIgnorados) avisos.push(`${est.atalhosIgnorados} atalho(s) ignorado(s) — eles apontam para pastas já analisadas, então nada foi contado duas vezes.`)
  if (est.pdfsSemTexto) avisos.push(`${est.pdfsSemTexto} PDF(s) sem texto legível (provavelmente digitalizados): números de processo neles só aparecem se estiverem no nome do arquivo.`)
  if (est.compactadosNaoAbertos) avisos.push(`${est.compactadosNaoAbertos} arquivo(s) compactado(s) (.zip/.rar) não foram abertos.`)
  if (est.grandesIgnorados) avisos.push(`${est.grandesIgnorados} arquivo(s) muito grandes não foram lidos (limite de ${opts.limiteArquivoMB ?? 30} MB).`)
  est.duracaoMs = Date.now() - inicio
  opts.onProgresso?.({ fase: 'concluido', feitos: arquivos.length, total: arquivos.length })

  const ordem = (c: ClienteProposto) => `${c.origem === 'planilha' ? '1' : '0'} ${c.area ?? 'zz'} ${c.nomeSugerido ?? c.nomePasta ?? ''}`
  const lista = [...clientes.values()]
    .map(({ _cnj, ...c }) => c)
    .sort((a, b) => ordem(a).localeCompare(ordem(b), 'pt-BR'))
  return {
    publica: {
      id: randomUUID(),
      raiz,
      geradaEm: new Date().toISOString(),
      estatisticas: est,
      clientes: lista,
      processosSemCliente: [...semCliente.entries()].map(([n, arqs]) => ({ numero: n, formatado: formatCnj(n), arquivos: arqs, tambemEm: [], sugerido: false, motivo: 'Fora das pastas de cliente.' })),
      modelos,
      planilha,
      avisos
    },
    pastas,
    textosModelos
  }
}

export { onlyDigits }
