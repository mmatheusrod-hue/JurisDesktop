// Cálculos jurídicos determinísticos com memória de cálculo.
// Nenhum resultado é gerado por IA: tudo é aritmética sobre índices oficiais informados/obtidos.

export interface IndexPoint {
  /** Mês de referência 'AAAA-MM'. */
  mes: string
  /** Variação percentual do mês (ex.: 0,56 = 0,56%). */
  valor: number
}

export function monthsRange(inicio: string, fim: string): string[] {
  const [y1, m1] = inicio.split('-').map(Number)
  const [y2, m2] = fim.split('-').map(Number)
  if (!y1 || !m1 || !y2 || !m2) throw new Error('Mês inválido (use AAAA-MM)')
  const out: string[] = []
  let y = y1
  let m = m1
  let guard = 0
  while (y < y2 || (y === y2 && m <= m2)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++
    if (m > 12) {
      m = 1
      y++
    }
    if (++guard > 1200) throw new Error('Período excede 100 anos')
  }
  return out
}

export interface LinhaCorrecao {
  mes: string
  indice: number
  aplicado: number
  fatorMes: number
  fatorAcumulado: number
}

export interface CorrecaoInput {
  valor: number
  /** Primeiro mês cujo índice será aplicado (AAAA-MM). */
  mesInicial: string
  /** Último mês cujo índice será aplicado (AAAA-MM). */
  mesFinal: string
  serie: IndexPoint[]
  /** Se falso, meses com variação negativa (deflação) são aplicados como zero. */
  considerarDeflacao?: boolean
}

export interface CorrecaoResult {
  fator: number
  valorCorrigido: number
  linhas: LinhaCorrecao[]
}

export function correcaoMonetaria(input: CorrecaoInput): CorrecaoResult {
  if (!(input.valor >= 0)) throw new Error('Valor inválido')
  if (input.mesInicial > input.mesFinal) throw new Error('O mês inicial deve ser anterior ou igual ao mês final')
  const meses = monthsRange(input.mesInicial, input.mesFinal)
  const byMonth = new Map(input.serie.map((p) => [p.mes, p.valor]))
  const faltantes = meses.filter((m) => !byMonth.has(m))
  if (faltantes.length) {
    const err = new Error(`Índice indisponível para: ${faltantes.join(', ')}`) as Error & { code?: string }
    err.code = 'INDICE_FALTANTE'
    throw err
  }
  let acc = 1
  const linhas: LinhaCorrecao[] = meses.map((mes) => {
    const indice = byMonth.get(mes)!
    const aplicado = input.considerarDeflacao === false && indice < 0 ? 0 : indice
    const fatorMes = 1 + aplicado / 100
    acc *= fatorMes
    return { mes, indice, aplicado, fatorMes, fatorAcumulado: acc }
  })
  return { fator: acc, valorCorrigido: round2(input.valor * acc), linhas }
}

export interface JurosInput {
  base: number
  /** Taxa mensal em % (ex.: 1 = 1% ao mês). */
  taxaMensal: number
  inicio: string // AAAA-MM-DD
  fim: string // AAAA-MM-DD
}

export interface JurosResult {
  dias: number
  meses: number
  percentual: number
  valor: number
}

/** Juros simples pro rata die (mês comercial de 30 dias). */
export function jurosSimples(input: JurosInput): JurosResult {
  const t1 = Date.parse(input.inicio + 'T00:00:00Z')
  const t2 = Date.parse(input.fim + 'T00:00:00Z')
  if (Number.isNaN(t1) || Number.isNaN(t2)) throw new Error('Datas inválidas para juros')
  const dias = Math.max(0, Math.round((t2 - t1) / 86400000))
  const meses = dias / 30
  const percentual = input.taxaMensal * meses
  return { dias, meses, percentual, valor: round2((input.base * percentual) / 100) }
}

export interface CalculoCompletoInput {
  valor: number
  correcao?: CorrecaoInput | null
  juros?: { taxaMensal: number; inicio: string; fim: string } | null
  multaPercentual?: number
  honorariosPercentual?: number
}

export interface CalculoCompletoResult {
  valorOriginal: number
  correcao: CorrecaoResult | null
  valorCorrigido: number
  juros: JurosResult | null
  subtotal: number
  multa: number
  honorarios: number
  total: number
}

export function calculoCompleto(input: CalculoCompletoInput): CalculoCompletoResult {
  const correcao = input.correcao ? correcaoMonetaria({ ...input.correcao, valor: input.valor }) : null
  const valorCorrigido = correcao ? correcao.valorCorrigido : round2(input.valor)
  const juros = input.juros ? jurosSimples({ base: valorCorrigido, ...input.juros }) : null
  const subtotal = round2(valorCorrigido + (juros?.valor ?? 0))
  const multa = round2((subtotal * (input.multaPercentual ?? 0)) / 100)
  const honorarios = round2(((subtotal + multa) * (input.honorariosPercentual ?? 0)) / 100)
  return {
    valorOriginal: round2(input.valor),
    correcao,
    valorCorrigido,
    juros,
    subtotal,
    multa,
    honorarios,
    total: round2(subtotal + multa + honorarios)
  }
}

export function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100
}

/** Séries do Sistema Gerenciador de Séries Temporais (SGS) do Banco Central usadas pelo app. */
export const SERIES_SGS: Record<string, { codigo: number; nome: string; descricao: string }> = {
  IPCA: { codigo: 433, nome: 'IPCA', descricao: 'Índice Nacional de Preços ao Consumidor Amplo (IBGE) — variação % mensal' },
  INPC: { codigo: 188, nome: 'INPC', descricao: 'Índice Nacional de Preços ao Consumidor (IBGE) — variação % mensal' },
  IGPM: { codigo: 189, nome: 'IGP-M', descricao: 'Índice Geral de Preços do Mercado (FGV) — variação % mensal' },
  IPCA15: { codigo: 7478, nome: 'IPCA-15', descricao: 'IPCA-15 (IBGE) — variação % mensal; base da Tabela Prática do TJSP desde 09/2024 (conferir)' },
  IPCAE: { codigo: 10764, nome: 'IPCA-E', descricao: 'IPCA-Especial (IBGE) — variação % mensal (publicado com atraso no SGS)' },
  SELIC: { codigo: 4390, nome: 'SELIC mensal', descricao: 'Taxa Selic acumulada no mês — % a.m.' }
}
