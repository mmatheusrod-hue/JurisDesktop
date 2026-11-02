// Regras de geração de alertas (função pura, testável).
import type { AlertLevel, ISODate } from './types'
import { daysUntil } from './prazos'
import { formatBR } from './dates'

export interface AlertDeadline {
  id: number
  titulo: string
  numero_cnj: string
  data_vencimento: ISODate
  vencimento_confirmado: number
  status: string
}
export interface AlertTask {
  id: number
  titulo: string
  data_limite: ISODate | null
  status: string
}
export interface AlertEvent {
  id: number
  titulo: string
  inicio: string // AAAA-MM-DDTHH:mm (horário local)
  lembrete_min: number | null
  dia_inteiro: number
}

export interface AlertCandidate {
  chave: string
  ref_tipo: 'prazo' | 'tarefa' | 'evento' | 'publicacao' | 'sistema'
  ref_id: number | null
  nivel: AlertLevel
  titulo: string
  mensagem: string
}

/** Estágios de antecedência (dias corridos) em que um prazo gera alerta. */
export const STAGES = [5, 3, 1, 0] as const

export function deadlineStage(today: ISODate, due: ISODate): string | null {
  const n = daysUntil(today, due)
  if (n < 0) return `vencido:${today}`
  if (n === 0) return 'D0'
  if (n <= 1) return 'D-1'
  if (n <= 3) return 'D-3'
  if (n <= 5) return 'D-5'
  return null
}

export function buildAlerts(params: {
  now: Date
  today: ISODate
  deadlines: AlertDeadline[]
  tasks: AlertTask[]
  events: AlertEvent[]
}): AlertCandidate[] {
  const { today, now } = params
  const out: AlertCandidate[] = []

  for (const d of params.deadlines) {
    if (d.status !== 'pendente') continue
    const stage = deadlineStage(today, d.data_vencimento)
    if (!stage) {
      // Prazo distante, mas ainda não confirmado: um lembrete por semana para conferência.
      if (!d.vencimento_confirmado) {
        const week = Math.floor(daysUntil('2000-01-03', today) / 7)
        out.push({
          chave: `prazo:${d.id}:naoconfirmado:${d.data_vencimento}:s${week}`,
          ref_tipo: 'prazo',
          ref_id: d.id,
          nivel: 'info',
          titulo: 'Prazo aguardando conferência',
          mensagem: `"${d.titulo}" (${d.numero_cnj}) — vencimento sugerido ${formatBR(d.data_vencimento)} ainda não confirmado.`
        })
      }
      continue
    }
    const n = daysUntil(today, d.data_vencimento)
    const conf = d.vencimento_confirmado ? '' : ' Vencimento NÃO confirmado — confira.'
    let nivel: AlertLevel = 'info'
    let titulo = ''
    if (n < 0) {
      nivel = 'critico'
      titulo = 'Prazo VENCIDO sem cumprimento registrado'
    } else if (n === 0) {
      nivel = 'critico'
      titulo = 'Prazo vence HOJE'
    } else if (n <= 1) {
      nivel = 'critico'
      titulo = 'Prazo vence amanhã'
    } else if (n <= 3) {
      nivel = 'aviso'
      titulo = `Prazo vence em ${n} dias`
    } else {
      nivel = 'info'
      titulo = `Prazo vence em ${n} dias`
    }
    out.push({
      chave: `prazo:${d.id}:${d.data_vencimento}:${stage}`,
      ref_tipo: 'prazo',
      ref_id: d.id,
      nivel,
      titulo,
      mensagem: `"${d.titulo}" — processo ${d.numero_cnj} — vencimento ${formatBR(d.data_vencimento)}.${conf}`
    })
  }

  for (const t of params.tasks) {
    if (!t.data_limite || t.status === 'concluida' || t.status === 'cancelada') continue
    const n = daysUntil(today, t.data_limite)
    if (n < 0) {
      out.push({
        chave: `tarefa:${t.id}:${t.data_limite}:atrasada:${today}`,
        ref_tipo: 'tarefa',
        ref_id: t.id,
        nivel: 'aviso',
        titulo: 'Tarefa atrasada',
        mensagem: `"${t.titulo}" — data limite ${formatBR(t.data_limite)}.`
      })
    } else if (n === 0) {
      out.push({
        chave: `tarefa:${t.id}:${t.data_limite}:hoje`,
        ref_tipo: 'tarefa',
        ref_id: t.id,
        nivel: 'info',
        titulo: 'Tarefa para hoje',
        mensagem: `"${t.titulo}" — data limite hoje.`
      })
    }
  }

  for (const e of params.events) {
    const start = localDateTime(e.inicio)
    if (!start) continue
    const lead = (e.dia_inteiro ? 12 * 60 : e.lembrete_min ?? 60) * 60000
    const ms = start.getTime() - now.getTime()
    if (ms >= 0 && ms <= lead) {
      out.push({
        chave: `evento:${e.id}:${e.inicio}:lembrete`,
        ref_tipo: 'evento',
        ref_id: e.id,
        nivel: 'aviso',
        titulo: 'Compromisso em breve',
        mensagem: `"${e.titulo}" — ${e.dia_inteiro ? formatBR(e.inicio) : `${formatBR(e.inicio)} às ${e.inicio.slice(11, 16)}`}.`
      })
    }
  }
  return out
}

/** Converte 'AAAA-MM-DDTHH:mm' (horário local) em Date. */
export function localDateTime(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s)
  if (!m) return null
  return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0)
}
