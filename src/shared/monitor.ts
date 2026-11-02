// Regras do monitoramento automático de publicações (DJEN). Funções puras, testáveis.
import { todayLocal, addDays } from './dates'

export interface MonitorState {
  ultimaTentativa: string | null
  ultimoSucessoEm: string | null
  /** Último dia (AAAA-MM-DD, horário local) em que a consulta terminou com sucesso. */
  ultimoDiaOk: string | null
  ultimoStatus: 'ok' | 'erro' | 'indisponivel' | null
  ultimaMensagem: string | null
  ultimasNovas: number
  ultimoPeriodo: { de: string; ate: string } | null
}

export const MONITOR_INICIAL: MonitorState = {
  ultimaTentativa: null,
  ultimoSucessoEm: null,
  ultimoDiaOk: null,
  ultimoStatus: null,
  ultimaMensagem: null,
  ultimasNovas: 0,
  ultimoPeriodo: null
}

/** Intervalo mínimo entre tentativas após uma falha (respeita o limite de 20 req/min do DJEN com folga). */
export const RETRY_MS = 60 * 60 * 1000
/** Período consultado na primeira execução. */
export const PRIMEIRA_JANELA_DIAS = 7
/** Janela máxima por consulta (limite operacional do conector). */
export const JANELA_MAXIMA_DIAS = 30

export function monitorDue(state: MonitorState, now: Date, ativo: boolean): { due: boolean; motivo: string } {
  if (!ativo) return { due: false, motivo: 'Monitoramento desativado.' }
  const hoje = todayLocal(now)
  if (state.ultimoDiaOk === hoje) return { due: false, motivo: 'Já verificado hoje.' }
  if (state.ultimaTentativa && now.getTime() - Date.parse(state.ultimaTentativa) < RETRY_MS)
    return { due: false, motivo: 'Aguardando nova tentativa (intervalo de 1 hora após falha).' }
  return { due: true, motivo: 'Verificação do dia pendente.' }
}

/**
 * Período a consultar: desde a véspera do último dia verificado com sucesso (publicações podem chegar
 * tarde no dia), limitado a 30 dias; na primeira execução, os últimos 7 dias.
 */
export function monitorRange(state: MonitorState, hoje: string): { de: string; ate: string } {
  const base = state.ultimoDiaOk ? addDays(state.ultimoDiaOk, -1) : addDays(hoje, -PRIMEIRA_JANELA_DIAS)
  const limite = addDays(hoje, -JANELA_MAXIMA_DIAS)
  return { de: base < limite ? limite : base > hoje ? hoje : base, ate: hoje }
}

export function proximaVerificacao(state: MonitorState, now: Date, ativo: boolean): string | null {
  if (!ativo) return null
  const due = monitorDue(state, now, ativo)
  if (due.due) return 'nos próximos minutos'
  if (state.ultimoDiaOk === todayLocal(now)) return 'amanhã, ao abrir o aplicativo ou na virada do dia'
  if (state.ultimaTentativa) return new Date(Date.parse(state.ultimaTentativa) + RETRY_MS).toISOString()
  return null
}
