// Calendário forense e cálculo SUGERIDO de prazos processuais.
//
// Base normativa considerada (sempre como sugestão — a conferência jurídica é obrigatória):
//  - CPC art. 219: na contagem em dias, computam-se somente os dias úteis.
//  - CPC art. 224: exclui o dia do começo e inclui o do vencimento; §1º protrai começo/vencimento que caiam
//    em dia sem expediente normal ou com indisponibilidade; §3º a contagem tem início no primeiro dia útil
//    seguinte ao da publicação.
//  - CPC art. 220: suspensão dos prazos entre 20 de dezembro e 20 de janeiro, inclusive.
//  - Lei 11.419/2006 art. 4º, §§3º e 4º: publicação no DJe = primeiro dia útil seguinte à disponibilização.
//  - Feriados nacionais: Lei 662/1949 (red. Lei 10.607/2002), Lei 6.802/1980 (12/10), Lei 14.759/2023 (20/11).
//  - Justiça Federal: Lei 5.010/1966, art. 62.
// Feriados locais/estaduais, portarias de suspensão e indisponibilidades NÃO são conhecidos pelo sistema
// a menos que o usuário os cadastre. Por isso o resultado é sempre marcado como "não confirmado".

import type { ISODate, Contagem } from './types'
import { addDays, parseISODate, toISODate, weekday, isValidISODate, formatBR } from './dates'

export type DayKind = 'nacional' | 'forense' | 'justica_federal' | 'local' | 'suspensao' | 'expediente_reduzido'

export interface CalendarDay {
  date: ISODate
  nome: string
  tipo: DayKind
}

export interface SuspensionRange {
  inicio: ISODate
  fim: ISODate
  descricao: string
}

export interface CalendarConfig {
  /** Carnaval, Sexta-feira Santa e Corpus Christi como dias sem expediente forense. */
  incluirForense: boolean
  /** Feriados da Justiça Federal (Lei 5.010/66, art. 62). */
  justicaFederal: boolean
  /** Suspensão de 20/12 a 20/01 (CPC art. 220). */
  aplicarRecesso: boolean
  /** Feriados locais e dias sem expediente cadastrados pelo usuário. */
  extras?: CalendarDay[]
  /** Suspensões de prazo por período (portarias, indisponibilidade etc.). */
  suspensoes?: SuspensionRange[]
}

export const DEFAULT_CALENDAR: CalendarConfig = {
  incluirForense: true,
  justicaFederal: false,
  aplicarRecesso: true,
  extras: [],
  suspensoes: []
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function easter(year: number): ISODate {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return toISODate(new Date(Date.UTC(year, month - 1, day)))
}

export function nationalHolidays(year: number): CalendarDay[] {
  const f = (md: string, nome: string): CalendarDay => ({ date: `${year}-${md}`, nome, tipo: 'nacional' })
  const list = [
    f('01-01', 'Confraternização Universal'),
    f('04-21', 'Tiradentes'),
    f('05-01', 'Dia do Trabalho'),
    f('09-07', 'Independência do Brasil'),
    f('10-12', 'Nossa Senhora Aparecida'),
    f('11-02', 'Finados'),
    f('11-15', 'Proclamação da República'),
    f('12-25', 'Natal')
  ]
  if (year >= 2024) list.push(f('11-20', 'Dia Nacional de Zumbi e da Consciência Negra'))
  return list
}

export function forenseDays(year: number): CalendarDay[] {
  const p = easter(year)
  return [
    { date: addDays(p, -48), nome: 'Carnaval (segunda-feira)', tipo: 'forense' },
    { date: addDays(p, -47), nome: 'Carnaval (terça-feira)', tipo: 'forense' },
    { date: addDays(p, -46), nome: 'Quarta-feira de Cinzas (expediente reduzido)', tipo: 'expediente_reduzido' },
    { date: addDays(p, -2), nome: 'Sexta-feira Santa', tipo: 'forense' },
    { date: addDays(p, 60), nome: 'Corpus Christi (confira o calendário do tribunal)', tipo: 'forense' }
  ]
}

export function justicaFederalDays(year: number): CalendarDay[] {
  const p = easter(year)
  return [
    { date: addDays(p, -48), nome: 'Carnaval (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: addDays(p, -47), nome: 'Carnaval (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: addDays(p, -4), nome: 'Semana Santa (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: addDays(p, -3), nome: 'Semana Santa (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: addDays(p, -2), nome: 'Semana Santa (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: `${year}-08-11`, nome: 'Dia da Justiça / cursos jurídicos (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: `${year}-11-01`, nome: 'Todos os Santos (Lei 5.010/66)', tipo: 'justica_federal' },
    { date: `${year}-12-08`, nome: 'Dia da Justiça (Lei 5.010/66)', tipo: 'justica_federal' }
  ]
}

export class ForensicCalendar {
  private closed = new Map<ISODate, string>()
  private reduced = new Map<ISODate, string>()
  private years = new Set<number>()

  constructor(private cfg: CalendarConfig) {
    for (const e of cfg.extras ?? []) {
      if (e.tipo === 'expediente_reduzido') this.reduced.set(e.date, e.nome)
      else this.closed.set(e.date, e.nome)
    }
  }

  private ensureYear(year: number) {
    if (this.years.has(year)) return
    this.years.add(year)
    const add = (list: CalendarDay[]) => {
      for (const d of list) {
        if (d.tipo === 'expediente_reduzido') {
          if (!this.closed.has(d.date)) this.reduced.set(d.date, d.nome)
        } else if (!this.closed.has(d.date)) this.closed.set(d.date, d.nome)
      }
    }
    add(nationalHolidays(year))
    if (this.cfg.incluirForense) add(forenseDays(year))
    if (this.cfg.justicaFederal) add(justicaFederalDays(year))
  }

  /** Motivo pelo qual o dia não é útil, ou null se for dia útil. */
  nonBusinessReason(iso: ISODate): string | null {
    const year = parseISODate(iso).getUTCFullYear()
    this.ensureYear(year)
    const wd = weekday(iso)
    if (wd === 0) return 'Domingo'
    if (wd === 6) return 'Sábado'
    const h = this.closed.get(iso)
    if (h) return h
    if (this.cfg.aplicarRecesso) {
      const md = iso.slice(5)
      if (md >= '12-20' || md <= '01-20') return 'Recesso / suspensão de prazos (CPC art. 220)'
    }
    for (const s of this.cfg.suspensoes ?? []) {
      if (iso >= s.inicio && iso <= s.fim) return `Suspensão: ${s.descricao}`
    }
    return null
  }

  reducedReason(iso: ISODate): string | null {
    this.ensureYear(parseISODate(iso).getUTCFullYear())
    return this.reduced.get(iso) ?? null
  }

  isBusinessDay(iso: ISODate): boolean {
    return this.nonBusinessReason(iso) === null
  }

  /** Primeiro dia útil (com expediente normal) estritamente posterior a `iso`. */
  nextFullBusinessDay(iso: ISODate): ISODate {
    let d = addDays(iso, 1)
    for (let i = 0; i < 400; i++) {
      if (this.isBusinessDay(d) && !this.reducedReason(d)) return d
      d = addDays(d, 1)
    }
    throw new Error('Calendário inconsistente: nenhum dia útil encontrado em 400 dias')
  }

  businessDaysBetween(from: ISODate, to: ISODate): number {
    let count = 0
    let d = addDays(from, 1)
    while (d <= to) {
      if (this.isBusinessDay(d)) count++
      d = addDays(d, 1)
    }
    return count
  }
}

export type MarcoTipo = 'dia_do_comeco' | 'disponibilizacao_dje'

export interface DeadlineCalcInput {
  /** Data do marco inicial informado pelo usuário. */
  marco: ISODate
  marcoTipo: MarcoTipo
  dias: number
  contagem: Contagem
  /** Prazo em dobro (ex.: CPC arts. 180, 183, 186, 229). */
  emDobro?: boolean
  calendario: CalendarConfig
}

export interface MemoriaLinha {
  data: ISODate
  contado: boolean
  n?: number
  observacao?: string
}

export interface DeadlineCalcResult {
  vencimento: ISODate
  diaDoComeco: ISODate
  publicacao?: ISODate
  diasConsiderados: number
  memoria: MemoriaLinha[]
  avisos: string[]
  regra: string
}

export function calcularPrazo(input: DeadlineCalcInput): DeadlineCalcResult {
  if (!isValidISODate(input.marco)) throw new Error('Data do marco inicial inválida')
  if (!Number.isInteger(input.dias) || input.dias < 1 || input.dias > 3650) throw new Error('Quantidade de dias inválida')
  const cal = new ForensicCalendar(input.calendario)
  const dias = input.emDobro ? input.dias * 2 : input.dias
  const avisos: string[] = []
  const memoria: MemoriaLinha[] = []

  let diaDoComeco = input.marco
  let publicacao: ISODate | undefined
  if (input.marcoTipo === 'disponibilizacao_dje') {
    publicacao = cal.nextFullBusinessDay(input.marco)
    diaDoComeco = publicacao
    memoria.push({ data: input.marco, contado: false, observacao: 'Disponibilização no diário eletrônico' })
    memoria.push({ data: publicacao, contado: false, observacao: 'Publicação: 1º dia útil seguinte (Lei 11.419/2006, art. 4º, §3º)' })
  } else {
    const motivo = cal.nonBusinessReason(diaDoComeco) ?? cal.reducedReason(diaDoComeco)
    if (motivo) {
      const novo = cal.nextFullBusinessDay(diaDoComeco)
      memoria.push({ data: diaDoComeco, contado: false, observacao: `Marco em dia sem expediente normal (${motivo}); protraído (CPC art. 224, §1º)` })
      avisos.push(`O marco informado (${formatBR(diaDoComeco)}) cai em dia sem expediente normal: ${motivo}. O dia do começo foi protraído para ${formatBR(novo)}.`)
      diaDoComeco = novo
    }
    memoria.push({ data: diaDoComeco, contado: false, observacao: 'Dia do começo — excluído da contagem (CPC art. 224)' })
  }

  let count = 0
  let d = diaDoComeco
  let guard = 0
  while (count < dias) {
    d = addDays(d, 1)
    if (++guard > 5000) throw new Error('Contagem excedeu o limite de segurança')
    const motivo = cal.nonBusinessReason(d)
    if (input.contagem === 'uteis') {
      if (motivo) {
        memoria.push({ data: d, contado: false, observacao: motivo })
        continue
      }
    } else if (motivo && motivo.startsWith('Recesso') ) {
      // Prazos em dias corridos também ficam suspensos no período do art. 220 quando assim configurado.
      memoria.push({ data: d, contado: false, observacao: motivo })
      continue
    }
    count++
    memoria.push({ data: d, contado: true, n: count, observacao: motivo ?? cal.reducedReason(d) ?? undefined })
  }

  let vencimento = d
  const motivoVenc = cal.nonBusinessReason(vencimento) ?? cal.reducedReason(vencimento)
  if (motivoVenc) {
    const novo = cal.nextFullBusinessDay(vencimento)
    memoria.push({ data: novo, contado: false, observacao: `Vencimento prorrogado: ${formatBR(vencimento)} sem expediente normal (${motivoVenc}) — CPC art. 224, §1º` })
    vencimento = novo
  }

  avisos.push(
    'Vencimento SUGERIDO. Confira a data da ciência/intimação, a regra aplicável ao rito, feriados locais, portarias de suspensão e indisponibilidades do sistema antes de confirmar.'
  )
  if (input.contagem === 'corridos') avisos.push('Contagem em dias corridos: confirme se a regra aplicável não é a de dias úteis (CPC art. 219).')
  if (!input.calendario.extras?.length && !input.calendario.suspensoes?.length)
    avisos.push('Nenhum feriado local ou suspensão foi cadastrado para este cálculo.')

  const partes = [
    input.contagem === 'uteis' ? 'Dias úteis (CPC art. 219)' : 'Dias corridos',
    `${dias} dia(s)${input.emDobro ? ' (prazo em dobro)' : ''}`,
    'exclui o dia do começo e inclui o vencimento (CPC art. 224)',
    'feriados nacionais',
    input.calendario.incluirForense ? 'Carnaval/Sexta-feira Santa/Corpus Christi' : null,
    input.calendario.justicaFederal ? 'feriados da Justiça Federal (Lei 5.010/66)' : null,
    input.calendario.aplicarRecesso ? 'suspensão 20/12–20/01 (CPC art. 220)' : null,
    input.marcoTipo === 'disponibilizacao_dje' ? 'publicação no 1º dia útil após a disponibilização (Lei 11.419/06)' : null
  ].filter(Boolean)

  return {
    vencimento,
    diaDoComeco,
    publicacao,
    diasConsiderados: dias,
    memoria,
    avisos,
    regra: partes.join('; ')
  }
}

/** Dias corridos entre hoje e o vencimento (negativo = vencido). */
export function daysUntil(today: ISODate, due: ISODate): number {
  return Math.round((parseISODate(due).getTime() - parseISODate(today).getTime()) / 86400000)
}

export type Urgencia = 'vencido' | 'hoje' | 'critico' | 'proximo' | 'normal' | 'encerrado'

export function urgencia(today: ISODate, due: ISODate, status: string = 'pendente'): Urgencia {
  if (status !== 'pendente') return 'encerrado'
  const n = daysUntil(today, due)
  if (n < 0) return 'vencido'
  if (n === 0) return 'hoje'
  if (n <= 2) return 'critico'
  if (n <= 5) return 'proximo'
  return 'normal'
}

export const URGENCIA_LABEL: Record<Urgencia, string> = {
  vencido: 'Vencido',
  hoje: 'Vence hoje',
  critico: 'Crítico',
  proximo: 'Próximo',
  normal: 'No prazo',
  encerrado: 'Encerrado'
}
