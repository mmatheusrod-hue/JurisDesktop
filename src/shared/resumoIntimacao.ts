// Resumo organizado de intimações/publicações — feito por REGRAS transparentes, sem IA e sem internet.
// Objetivo: transformar um texto longo e corrido em "o que aconteceu / o que fazer / prazos / valores / datas".
// Tudo é sugestão: o texto integral continua disponível e o advogado confirma antes de agir.

export interface PrazoExtraido {
  dias: number
  contagem: 'uteis' | 'corridos'
  /** true quando o próprio texto diz "úteis" ou "corridos". */
  contagemInformada: boolean
  comum: boolean
  destinatario: string | null
  finalidade: string
  /** "desta_intimacao": começa a contar desta comunicação; "evento_futuro": depende de algo que ainda vai acontecer. */
  inicio: 'desta_intimacao' | 'evento_futuro'
  condicao: string | null
  trecho: string
}

export interface ResumoIntimacao {
  tipoAto: { id: string; rotulo: string }
  manchete: string
  emResumo: string[]
  providencias: string[]
  prazos: PrazoExtraido[]
  valores: { valor: string; contexto: string }[]
  datas: { data: string; hora: string | null; contexto: string }[]
  quesitos: { total: number; itens: string[] } | null
  assinatura: string | null
  fundamentos: string[]
  paragrafos: { tipo: 'texto' | 'item'; texto: string }[]
  avisos: string[]
}

export interface ResumoOpcoes {
  tipoComunicacao?: string | null
  orgao?: string | null
}

// ── utilidades de texto ─────────────────────────────────────────────────────
const ABREVIACOES = ['arts', 'art', 'n', 'nº', 'no', 'fls', 'fl', 'dr', 'dra', 'sr', 'sra', 'inc', 'p', 'pág', 'res', 'min', 'rel', 'des', 'proc', 'ex', 'cf', 'v', 'obs', 'aprox', 'al', 'cap', 'par', 'ref']
const MESES: Record<string, number> = { janeiro: 1, fevereiro: 2, marco: 3, março: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12 }

const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
const limpar = (s: string) => s.replace(/\s+/g, ' ').trim()
const encurtar = (s: string, n = 220) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s)
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** Divide em frases sem quebrar em "art.", "nº", "fls." etc.; itens numerados ("19. O periciando…") viram frases próprias. */
export function dividirFrases(texto: string): string[] {
  let t = limpar(texto)
  // Protege abreviações e números decimais/milhares.
  t = t.replace(new RegExp(`\\b(${ABREVIACOES.join('|')})\\.(?=\\s*[\\wºª§])`, 'gi'), '$1\u0001')
  t = t.replace(/(\d)\.(\d)/g, '$1\u0001$2')
  // Itens numerados depois de ":" ou ";".
  t = t.replace(/([:;])\s+(\d{1,2}[.)])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/g, '$1\n$2 ')
  const partes = t
    .split(/(?<=[.!?])\s+(?=["“(]?[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9])|\n/)
    .map((p) => p.replace(/\u0001/g, '.').trim())
    .filter(Boolean)
  // Junta números de item soltos ("19." + "O periciando…").
  const out: string[] = []
  for (const p of partes) {
    if (out.length && /^\d{1,2}[.)]$/.test(out[out.length - 1])) out[out.length - 1] += ' ' + p
    else out.push(p)
  }
  return out
}

const ehItem = (f: string) => /^\d{1,2}[.)]\s+\S/.test(f)

// ── tipo do ato ─────────────────────────────────────────────────────────────
function detectarTipo(t: string, tipoComunicacao?: string | null): { id: string; rotulo: string } {
  const s = semAcento(t).toLowerCase()
  if (/\bacordao\b|\bacordam\b/.test(s)) return { id: 'acordao', rotulo: 'Acórdão' }
  if (/\bjulgo (parcialmente )?(im)?procedente|\bextingo o processo|\bjulgo extint|\bhomologo (o )?acordo|\bsentenca\b[^.]{0,80}\bjulgo/.test(s)) return { id: 'sentenca', rotulo: 'Sentença' }
  if (/\bato ordinatorio\b/.test(s)) return { id: 'ato_ordinatorio', rotulo: 'Ato ordinatório' }
  if (/\bcite-se\b/.test(s) || /^cita/.test(semAcento(tipoComunicacao ?? '').toLowerCase())) return { id: 'citacao', rotulo: 'Citação' }
  if (/\bdecisao\b|\bdefiro\b|\bindefiro\b|\bconcedo\b|\bnomeio\b|\bdesigno\b|\bdetermino\b|\bfixo\b|\btutela\b/.test(s)) return { id: 'decisao', rotulo: 'Decisão' }
  if (/\bdespacho\b|\bvistos\b|\bintime-se\b|\bintimem-se\b|\bmanifeste-se\b|\bdiga\b/.test(s)) return { id: 'despacho', rotulo: 'Despacho' }
  return { id: 'comunicacao', rotulo: tipoComunicacao ? cap(tipoComunicacao.toLowerCase()) : 'Comunicação' }
}

// ── prazos ──────────────────────────────────────────────────────────────────
const RE_PRAZO =
  /\b(prazo\s+(?:legal\s+|comum\s+|sucessivo\s+|improrrog[áa]vel\s+|de\s+)?(?:de\s+)?|em\s+|dentro\s+de\s+|por\s+)(\d{1,3})\s*(?:\(([^)]{1,30})\)\s*)?dias?(\s+(?:[úu]teis|corridos))?/gi

// Sem \b: em JavaScript, \b não reconhece letras acentuadas (ex.: "às"); usa limites Unicode (?<!\p{L}) e (?!\p{L}).
const DESTINATARIOS: [RegExp, string][] = [
  [/(?<!\p{L})[àa]s\s+partes(?!\p{L})/iu, 'as partes'],
  [/(?<!\p{L})(?:[àa]\s+parte\s+autora|ao\s+autor|o\s+autor|ao\s+requerente|ao\s+exequente|ao\s+reclamante)(?!\p{L})/iu, 'a parte autora'],
  [/(?<!\p{L})(?:[àa]\s+parte\s+r[ée]|ao\s+r[ée]u|o\s+r[ée]u|ao\s+requerido|ao\s+executado|[àa]\s+reclamada|ao\s+reclamado)(?!\p{L})/iu, 'a parte ré'],
  [/(?<!\p{L})(?:[àa]\s+autarquia|ao\s+INSS|o\s+INSS|[àa]\s+Uni[ãa]o|[àa]\s+Fazenda)(?!\p{L})/iu, 'a autarquia / Fazenda Pública'],
  [/(?<!\p{L})(?:ao\s+perito|[àa]\s+perita)(?!\p{L})/iu, 'o perito'],
  [/(?<!\p{L})ao\s+Minist[ée]rio\s+P[úu]blico(?!\p{L})/iu, 'o Ministério Público']
]

function finalidadeDe(frase: string): string {
  const f = semAcento(frase).toLowerCase()
  const sobre = /\b(?:manifesta\w*|vista)\b[^.]{0,40}?\bsobre\s+(?:o|a|os|as)\s+([^,.;]{3,60})/i.exec(frase)
  if (/quesitos?/.test(f)) return `apresentar quesitos${/complementar/.test(f) ? ' complementares' : ''}${/assistentes?\s+tecnic/.test(f) ? ' e indicar assistentes técnicos' : ''}`
  if (/laudo/.test(f) && /manifest|vista/.test(f)) return 'manifestar-se sobre os laudos periciais'
  if (sobre)
    return `manifestar-se sobre ${sobre[0]
      .match(/sobre\s+(.+)/i)![1]
      .replace(/\s+(?:no|em|dentro)\s+(?:prazo|de\s+\d|\d).*$/i, '')
      .trim()}`
  if (/contesta/.test(f)) return 'apresentar contestação'
  if (/replica/.test(f)) return 'apresentar réplica'
  if (/emend/.test(f)) return 'emendar a petição inicial'
  if (/especific\w*\s+(as\s+)?provas|provas que pretende/.test(f)) return 'especificar as provas que pretende produzir'
  if (/custas|preparo|recolh/.test(f)) return 'recolher custas / preparo'
  if (/proposta de acordo/.test(f)) return 'apresentar proposta de acordo'
  if (/contrarraz/.test(f)) return 'apresentar contrarrazões'
  if (/embargos de declaracao/.test(f)) return 'opor embargos de declaração'
  if (/recurso|apela|agravo/.test(f)) return 'recorrer'
  if (/pagamento|pagar|deposit/.test(f)) return 'efetuar pagamento / depósito'
  if (/juntar|apresentar\s+(os\s+)?documentos|traga|trazer/.test(f)) return 'juntar documentos'
  if (/manifest|diga|dizer|vista/.test(f)) return 'manifestar-se'
  if (/cumpr/.test(f)) return 'cumprir a determinação'
  const para = /\bpara\s+([^,.;]{5,80})/i.exec(frase)
  return para ? para[1].trim() : 'cumprir o que foi determinado'
}

const RE_CONDICAO =
  /\b(com\s+a\s+(?:apresenta[çc][ãa]o|juntada|vinda|entrega)\s+d[oa]s?\s+[^,]{3,60}|ap[óo]s\s+(?:a|o|as|os)\s+[^,]{3,60}|depois\s+d[aoe]s?\s+[^,]{3,60}|uma\s+vez\s+[^,]{3,60}|quando\s+[^,]{3,60}|juntad[oa]s?\s+(?:o|a|os|as)\s+[^,]{3,60}|com\s+o\s+retorno\s+[^,]{3,60}|cumprid[oa]\s+[^,]{0,60})/i

function extrairPrazos(frases: string[]): PrazoExtraido[] {
  const out: PrazoExtraido[] = []
  for (const frase of frases) {
    RE_PRAZO.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = RE_PRAZO.exec(frase))) {
      const dias = parseInt(m[2], 10)
      if (!dias || dias > 365) continue
      const cont = (m[4] ?? '').trim().toLowerCase()
      const antes = frase.slice(0, m.index)
      const cond = RE_CONDICAO.exec(antes)
      const destino = DESTINATARIOS.find(([re]) => re.test(frase))
      const p: PrazoExtraido = {
        dias,
        contagem: cont.startsWith('c') ? 'corridos' : 'uteis',
        contagemInformada: !!cont,
        comum: /prazo\s+comum/i.test(m[0]) || /prazo\s+comum/i.test(frase),
        destinatario: destino ? destino[1] : null,
        finalidade: finalidadeDe(frase),
        inicio: cond ? 'evento_futuro' : 'desta_intimacao',
        condicao: cond ? limpar(cond[1]).replace(/[,;]$/, '') : null,
        trecho: encurtar(frase, 320)
      }
      if (!out.some((x) => x.dias === p.dias && x.finalidade === p.finalidade && x.trecho === p.trecho)) out.push(p)
    }
  }
  return out
}

// ── valores, datas, fundamentos, quesitos, assinatura ───────────────────────
function extrairValores(frases: string[]) {
  const out: { valor: string; contexto: string }[] = []
  for (const f of frases) {
    const re = /R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?/g
    let m: RegExpExecArray | null
    while ((m = re.exec(f)) && out.length < 12) {
      const depois = /^\s*(?:para|referente\s+a|a\s+título\s+de|de)\s+([^;,.]{3,50})/i.exec(f.slice(m.index + m[0].length))
      const antes = f.slice(Math.max(0, m.index - 70), m.index).replace(/[,:;]\s*$/, '').trim()
      const tema = /honor[áa]rios\s+periciais/i.test(f) ? 'Honorários periciais' : /multa/i.test(f) ? 'Multa' : /custas/i.test(f) ? 'Custas' : /conden[oa]/i.test(f) ? 'Condenação' : ''
      const ctx = depois ? depois[1].trim() : antes.split(/\s+/).slice(-6).join(' ')
      out.push({ valor: m[0].replace(/\s/, ' '), contexto: [tema, ctx].filter(Boolean).join(' — ') })
    }
  }
  return out
}

function extrairDatas(frases: string[]) {
  const out: { data: string; hora: string | null; contexto: string }[] = []
  const iso = (d: number, m: number, a: number) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  for (const f of frases) {
    const encontrados: { idx: number; data: string }[] = []
    for (const m of f.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) encontrados.push({ idx: m.index!, data: iso(+m[1], +m[2], +m[3]) })
    for (const m of semAcento(f).matchAll(/\b(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\b/gi))
      encontrados.push({ idx: m.index!, data: iso(+m[1], MESES[m[2].toLowerCase()], +m[3]) })
    for (const e of encontrados) {
      const resto = f.slice(e.idx, e.idx + 60)
      const h = /(?:às|as)\s+(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i.exec(resto)
      const tema = /audi[êe]ncia/i.test(f) ? 'Audiência' : /per[íi]cia/i.test(f) ? 'Perícia' : /sess[ãa]o/i.test(f) ? 'Sessão de julgamento' : /vencimento|venc/i.test(f) ? 'Vencimento' : 'Data citada'
      out.push({ data: e.data, hora: h ? `${h[1].padStart(2, '0')}:${h[2] ?? '00'}` : null, contexto: `${tema}: ${encurtar(f, 140)}` })
    }
  }
  return out.slice(0, 10)
}

function extrairFundamentos(texto: string): string[] {
  const re =
    /\b(?:arts?\.\s*\d+[\wºª°-]*(?:\s*,\s*§\s*\d+[ºª°]?)?(?:\s*(?:,|e)\s*\d+[\wºª°-]*)*(?:,?\s+(?:d[aoe]s?\s+)?(?:Lei\s+n?[ºo°.]?\s*[\d.]+\/\d{2,4}|CPC|CLT|CDC|CF|C[óo]digo\s+[A-Z][\wçã ]{2,30}))?|Lei\s+n?[ºo°.]?\s*[\d.]+\/\d{2,4}|Resolu[çc][ãa]o\s+n?[ºo°.]?\s*[\d.]+\/\d{2,4}(?:\s+do\s+[A-Z][\wçãõ ]{2,40}?)?(?=[,.;)]|\s+bem|\s+e\s)|S[úu]mula\s+(?:Vinculante\s+)?n?[ºo°.]?\s*\d+(?:\s+do\s+(?:STF|STJ|TST))?)/g
  return [...new Set((texto.match(re) ?? []).map((s) => limpar(s)))].slice(0, 8)
}

function extrairQuesitos(frases: string[], texto: string) {
  const itens = frases.filter(ehItem)
  if (itens.length < 3) return null
  if (!/quesit|periciand|perit/i.test(texto) && !itens.some((i) => i.trim().endsWith('?'))) return null
  return { total: itens.length, itens: itens.map((i) => encurtar(i, 160)) }
}

function extrairAssinatura(texto: string): string | null {
  const t = limpar(texto)
  const porNome = /assinad[oa]\s+(?:eletronicamente|digitalmente)\s+por\s+([^,]{5,80}),\s*(Ju[íi]za?\s[^,.]{3,60}|Desembargador[a]?[^,.]{0,60})/i.exec(t)
  if (porNome) return `${porNome[1].trim()} — ${porNome[2].trim()}`
  const fim = /([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ'’ -]{4,80})\s+(Ju[íi]za?\s+(?:Federal|de\s+Direito|do\s+Trabalho|Substitut[oa]|Titular)[^.]{0,40}|Desembargador[a]?\s+[^.]{0,40}|Ministr[oa]\s+[^.]{0,40})\.?\s*$/.exec(t)
  if (fim) return `${fim[1].trim()} — ${fim[2].trim()}`
  return null
}

// ── temas (para o "Em resumo") ──────────────────────────────────────────────
function temas(texto: string, frases: string[], valores: { valor: string; contexto: string }[], quesitos: ResumoIntimacao['quesitos']): string[] {
  const s = semAcento(texto).toLowerCase()
  const out: string[] = []
  const medica = /medic|clinico|ortoped|psiquiat|neurolog|oftalmolog|especialidade/.test(s)
  if (/\bpericia\b|\bperit[oa]\b/.test(s) && /nomeio|designo|determino|defiro a (realizacao|producao)|realizacao de pericia/.test(s))
    out.push(`Foi determinada perícia${medica ? ' médica' : ''}.`)
  else if (/\bpericia\b|\blaudo/.test(s)) out.push('O ato trata de perícia ou laudo pericial.')
  if (quesitos) out.push(`O juízo listou ${quesitos.total} quesitos (perguntas) que o perito deverá responder.`)
  const hon = valores.filter((v) => v.contexto.startsWith('Honorários periciais'))
  if (hon.length) out.push(`Honorários periciais fixados: ${hon.map((v) => `${v.valor}${v.contexto.includes('—') ? ` (${v.contexto.split('—')[1].trim()})` : ''}`).join('; ')}.`)
  const proc = /julgo (parcialmente )?(im)?procedente/.exec(s)
  if (proc) out.push(`Sentença: pedido julgado ${proc[0].replace('julgo ', '')}.`)
  if (/extingo o processo|julgo extint/.test(s)) out.push('O processo foi extinto.')
  if (/homologo (o )?acordo/.test(s)) out.push('O acordo entre as partes foi homologado.')
  if (/(defiro|concedo)[^.]{0,60}tutela/.test(s)) out.push('Pedido de tutela (urgência/evidência) deferido.')
  else if (/indefiro[^.]{0,60}tutela/.test(s)) out.push('Pedido de tutela indeferido.')
  if (/(defiro|concedo)[^.]{0,60}(gratuidade|justica gratuita|assistencia judiciaria)/.test(s)) out.push('Justiça gratuita deferida.')
  if (/designo audiencia|audiencia[^.]{0,40}designada|designada audiencia/.test(s)) out.push('Foi designada audiência.')
  if (/\bcite-se\b/.test(s)) out.push('Determinada a citação da parte contrária.')
  if (/emend\w* a (peticao )?inicial/.test(s)) out.push('Determinada a emenda da petição inicial.')
  if (/proposta de acordo|conciliacao/.test(s)) out.push(/autarquia|inss|uniao|re[ ,]/.test(s) ? 'Há abertura para acordo: a parte ré pode apresentar proposta.' : 'Há abertura para acordo/conciliação.')
  const concl = /conclusos\s+para\s+(deliberacao|sentenca|decisao|julgamento)/.exec(s)
  if (concl) out.push(`Depois disso, o processo volta ao juiz para ${concl[1].replace('deliberacao', 'deliberação').replace('sentenca', 'sentença').replace('decisao', 'decisão')}.`)
  if (/arquivem-se|arquivamento/.test(s)) out.push('Determinado o arquivamento.')
  if (/transito em julgado|transitou em julgado/.test(s)) out.push('Menciona trânsito em julgado.')
  if (/\brpv\b|precatorio/.test(s)) out.push('Trata de pagamento por RPV/precatório.')
  if (!out.length) {
    const det = frases.filter((f) => /\b(determino|defiro|indefiro|intime-se|intimem-se|manifeste-se|designo|fixo|nomeio|concedo|julgo|recebo|remetam-se|cumpra-se|vista)\b/i.test(f)).slice(0, 2)
    for (const f of det) out.push(encurtar(f, 220))
  }
  return out
}

// ── montagem ────────────────────────────────────────────────────────────────
export function resumirIntimacao(texto: string, opts: ResumoOpcoes = {}): ResumoIntimacao {
  const frases = dividirFrases(texto ?? '')
  const tipoAto = detectarTipo(texto ?? '', opts.tipoComunicacao)
  const prazos = extrairPrazos(frases)
  const valores = extrairValores(frases)
  const datas = extrairDatas(frases)
  const quesitos = extrairQuesitos(frases, texto ?? '')
  const emResumo = temas(texto ?? '', frases, valores, quesitos)

  const providencias: string[] = []
  for (const p of prazos) {
    const quem = p.destinatario ? `${cap(p.destinatario)}: ` : ''
    const dur = `${p.dias} dia${p.dias > 1 ? 's' : ''} ${p.contagem === 'uteis' ? 'úteis' : 'corridos'}${p.comum ? ' (prazo comum)' : ''}`
    if (p.inicio === 'desta_intimacao') providencias.push(`${quem}${cap(p.finalidade)} — ${dur}, contados desta intimação.`)
    else providencias.push(`Quando ocorrer "${p.condicao}": ${p.finalidade} — ${dur}. Esse prazo ainda não começou; acompanhe o processo.`)
  }
  const s = semAcento(texto ?? '').toLowerCase()
  if (tipoAto.id === 'sentenca' && !prazos.length)
    providencias.push('Avaliar recurso: apelação em 15 dias úteis e embargos de declaração em 5 dias úteis (CPC) — confira o rito do processo.')
  if (datas.some((d) => d.contexto.startsWith('Audiência'))) providencias.push('Registrar a audiência na agenda e avisar o cliente.')
  if (/\bpericia\b/.test(s) && /nomeio|designo|determino/.test(s)) providencias.push('Acompanhar o agendamento da perícia e avisar o cliente para reunir exames e laudos.')
  if (!providencias.length)
    providencias.push(
      /intime-se|intimem-se|manifeste-se/.test(s)
        ? 'Nenhum prazo expresso no texto. Confira se há prazo legal; sem prazo legal ou assinalado, o CPC prevê 5 dias (art. 218, §3º).'
        : 'Nenhuma providência expressa identificada. Leia o texto integral para confirmar.'
    )

  const avisos = ['Resumo automático feito por regras a partir do texto publicado. Confira o texto integral antes de agir; prazos e vencimentos são sugestões, não confirmações.']
  if (prazos.some((p) => !p.contagemInformada)) avisos.push('Quando o texto não diz "úteis" ou "corridos", o resumo presume dias úteis (CPC, art. 219) — confira a regra do rito.')
  if (/\bjef\b|juizado/i.test(`${opts.orgao ?? ''} ${texto}`)) avisos.push('Juizado Especial: confira as regras próprias de prazo e intimação do rito.')

  const tema = emResumo[0]?.replace(/\.$/, '')
  const p0 = prazos.find((p) => p.inicio === 'desta_intimacao')
  const manchete = [tipoAto.rotulo, tema && tema.length < 90 ? tema.charAt(0).toLowerCase() + tema.slice(1) : null, p0 ? `prazo de ${p0.dias} dias para ${p0.finalidade}` : null].filter(Boolean).join(' · ')

  // Texto integral organizado: itens numerados em linhas próprias; demais frases em parágrafos curtos.
  const paragrafos: ResumoIntimacao['paragrafos'] = []
  let buf = ''
  const flush = () => {
    if (buf) paragrafos.push({ tipo: 'texto', texto: buf.trim() })
    buf = ''
  }
  for (const f of frases) {
    if (ehItem(f)) {
      flush()
      paragrafos.push({ tipo: 'item', texto: f })
    } else {
      buf += (buf ? ' ' : '') + f
      if (buf.length > 380) flush()
    }
  }
  flush()

  return {
    tipoAto,
    manchete,
    emResumo,
    providencias,
    prazos,
    valores,
    datas,
    quesitos,
    assinatura: extrairAssinatura(texto ?? ''),
    fundamentos: extrairFundamentos(texto ?? ''),
    paragrafos,
    avisos
  }
}
