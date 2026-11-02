// Central Inteligente de Prazos: identifica movimentações/publicações que POSSIVELMENTE abrem prazo.
// Regras transparentes por palavras-chave (sem IA). Toda sugestão exige confirmação humana.

export interface Sugestao {
  tipo: string
  titulo: string
  dias: number | null
  contagem: 'uteis' | 'corridos'
  baseLegal: string
  confianca: 'baixa' | 'media'
  motivo: string
  evento?: boolean
}

interface Regra {
  re: RegExp
  sugestoes: Omit<Sugestao, 'motivo' | 'confianca'>[]
  motivo: string
}

const REGRAS: Regra[] = [
  {
    re: /\bcita[çc][ãa]o\b|\bcitad[oa]\b|\bcite-se\b/i,
    motivo: 'Menciona citação',
    sugestoes: [{ tipo: 'contestacao', titulo: 'Contestação', dias: 15, contagem: 'uteis', baseLegal: 'CPC art. 335 (procedimento comum — confira o rito; JEC/execução/trabalhista têm regras próprias)' }]
  },
  {
    re: /\bsenten[çc]a\b|julgo (im)?procedente|julgo extint/i,
    motivo: 'Menciona sentença',
    sugestoes: [
      { tipo: 'apelacao', titulo: 'Apelação', dias: 15, contagem: 'uteis', baseLegal: 'CPC arts. 1.003, §5º, e 1.009' },
      { tipo: 'embargos_declaracao', titulo: 'Embargos de declaração', dias: 5, contagem: 'uteis', baseLegal: 'CPC art. 1.023' }
    ]
  },
  {
    re: /\bac[óo]rd[ãa]o\b/i,
    motivo: 'Menciona acórdão',
    sugestoes: [
      { tipo: 'recurso', titulo: 'Recurso contra acórdão (REsp/RE/outros)', dias: 15, contagem: 'uteis', baseLegal: 'CPC art. 1.003, §5º' },
      { tipo: 'embargos_declaracao', titulo: 'Embargos de declaração', dias: 5, contagem: 'uteis', baseLegal: 'CPC art. 1.023' }
    ]
  },
  {
    re: /decis[ãa]o interlocut|\bdefiro\b|\bindefiro\b|tutela (provis[óo]ria|de urg[êe]ncia)|liminar/i,
    motivo: 'Menciona decisão (possível decisão interlocutória)',
    sugestoes: [
      { tipo: 'agravo_instrumento', titulo: 'Agravo de instrumento (se cabível — CPC art. 1.015)', dias: 15, contagem: 'uteis', baseLegal: 'CPC arts. 1.003, §5º, e 1.015' },
      { tipo: 'embargos_declaracao', titulo: 'Embargos de declaração', dias: 5, contagem: 'uteis', baseLegal: 'CPC art. 1.023' }
    ]
  },
  {
    re: /contrarraz[õo]es|apresentar contrarraz/i,
    motivo: 'Menciona contrarrazões',
    sugestoes: [{ tipo: 'contrarrazoes', titulo: 'Contrarrazões', dias: 15, contagem: 'uteis', baseLegal: 'CPC art. 1.010, §1º (confira o recurso)' }]
  },
  {
    re: /r[ée]plica|impugna[çc][ãa]o [àa] contesta|manifest\w* sobre a contesta/i,
    motivo: 'Menciona réplica/impugnação à contestação',
    sugestoes: [{ tipo: 'replica', titulo: 'Réplica', dias: 15, contagem: 'uteis', baseLegal: 'CPC arts. 350 e 351' }]
  },
  {
    re: /cumprimento de senten[çc]a|art\.?\s*523|pagamento volunt[áa]rio/i,
    motivo: 'Menciona cumprimento de sentença',
    sugestoes: [
      { tipo: 'pagamento_523', titulo: 'Pagamento voluntário', dias: 15, contagem: 'uteis', baseLegal: 'CPC art. 523' },
      { tipo: 'impugnacao_525', titulo: 'Impugnação ao cumprimento de sentença', dias: 15, contagem: 'uteis', baseLegal: 'CPC art. 525 (conta-se após o prazo do art. 523)' }
    ]
  },
  {
    re: /\bintima[çc][ãa]o\b|\bintime-se\b|\bintimad[oa]\b|manifeste-se|\bvista\b.*partes|para manifesta[çc][ãa]o|diga a parte|especifi\w+ provas/i,
    motivo: 'Menciona intimação/manifestação',
    sugestoes: [{ tipo: 'manifestacao', titulo: 'Manifestação', dias: 5, contagem: 'uteis', baseLegal: 'CPC art. 218, §3º (5 dias apenas se não houver prazo legal ou assinalado — confira o ato)' }]
  },
  {
    re: /audi[êe]ncia\b.*\b(designad|marcad|redesignad)|designo audi[êe]ncia|(designad|marcad|redesignad)\w*\s+(a\s+)?audi[êe]ncia/i,
    motivo: 'Menciona audiência designada',
    sugestoes: [{ tipo: 'audiencia', titulo: 'Audiência designada — cadastrar na agenda', dias: null, contagem: 'uteis', baseLegal: 'Conferir data, horário e modalidade no ato', evento: true }]
  }
]

/** Extrai prazo explícito do texto, ex.: "no prazo de 10 (dez) dias úteis". */
export function extrairPrazoExplicito(texto: string): { dias: number; contagem: 'uteis' | 'corridos' | null } | null {
  const m = /prazo\s+(?:legal\s+|comum\s+|sucessivo\s+)?de\s+(\d{1,3})\s*(?:\([^)]{1,30}\)\s*)?dias?(\s+[úu]teis|\s+corridos)?/i.exec(texto)
  if (!m) return null
  const dias = parseInt(m[1], 10)
  if (!dias || dias > 365) return null
  const c = m[2]?.trim().toLowerCase()
  return { dias, contagem: c ? (c.startsWith('c') ? 'corridos' : 'uteis') : null }
}

export function sugerirPrazos(texto: string): Sugestao[] {
  if (!texto) return []
  const out: Sugestao[] = []
  const seen = new Set<string>()
  const explicito = extrairPrazoExplicito(texto)
  for (const r of REGRAS) {
    if (!r.re.test(texto)) continue
    for (const s of r.sugestoes) {
      if (seen.has(s.tipo)) continue
      seen.add(s.tipo)
      out.push({ ...s, motivo: r.motivo, confianca: 'baixa' })
    }
  }
  if (explicito) {
    // Prazo expresso no próprio ato tem precedência sobre o prazo genérico de manifestação.
    const alvo = out.find((s) => s.tipo === 'manifestacao') ?? null
    if (alvo) {
      alvo.dias = explicito.dias
      if (explicito.contagem) alvo.contagem = explicito.contagem
      alvo.confianca = 'media'
      alvo.motivo += `; prazo expresso no texto: ${explicito.dias} dia(s)`
      alvo.baseLegal = 'Prazo assinalado no próprio ato (confira)'
    } else if (!out.length) {
      out.push({
        tipo: 'prazo_assinalado',
        titulo: 'Prazo assinalado no ato',
        dias: explicito.dias,
        contagem: explicito.contagem ?? 'uteis',
        baseLegal: 'Prazo assinalado no próprio ato (confira)',
        confianca: 'media',
        motivo: `Prazo expresso no texto: ${explicito.dias} dia(s)`
      })
    }
  }
  return out
}

export function pareceRelevante(texto: string): boolean {
  return sugerirPrazos(texto).length > 0
}
