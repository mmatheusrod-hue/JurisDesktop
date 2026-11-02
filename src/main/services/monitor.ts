// Monitoramento automático diário de publicações no DJEN pela OAB do perfil (opcional, desligado por padrão).
// Sem dependência do Electron: recebe o fetch e o relógio, o que permite testes com DJEN simulado.
import type { DB } from '../db'
import type { FetchFn } from './http'
import type { AlertRec } from '../../shared/types'
import { consultarDjen, DJEN_BASE } from './djen'
import { getProfile, getSetting, setSetting, audit } from '../store/core'
import { upsertPublications, getPublication, registrarPublicacaoNoProcesso } from '../store/extras'
import { insertAlerts } from '../store/prazos'
import { upsertDiscovered } from '../store/discovery'
import { monitorDue, monitorRange, MONITOR_INICIAL, type MonitorState } from '../../shared/monitor'
import { todayLocal, formatBR } from '../../shared/dates'
import { formatCnj } from '../../shared/cnj'

export interface MonitorRun {
  executado: boolean
  motivo?: string
  status?: 'ok' | 'erro' | 'indisponivel'
  mensagem?: string
  novas: number
  vinculadas: number
  movimentacoes: number
  processosNovos?: number
  periodo?: { de: string; ate: string }
  alerta?: AlertRec | null
}

export function monitorAtivo(db: DB): boolean {
  return getSetting<boolean>(db, 'djen.monitorAutomatico', false)
}

export function monitorState(db: DB): MonitorState {
  return { ...MONITOR_INICIAL, ...getSetting<Partial<MonitorState>>(db, 'djen.monitor', {}) }
}

export async function runDjenMonitor(db: DB, fetchFn: FetchFn, opts: { now?: Date; force?: boolean; base?: string } = {}): Promise<MonitorRun> {
  const now = opts.now ?? new Date()
  const state = monitorState(db)
  const ativo = monitorAtivo(db)
  if (!opts.force) {
    const d = monitorDue(state, now, ativo)
    if (!d.due) return { executado: false, motivo: d.motivo, novas: 0, vinculadas: 0, movimentacoes: 0 }
  }
  const perfil = getProfile(db)
  if (!perfil) return { executado: false, motivo: 'Perfil sem OAB cadastrada.', novas: 0, vinculadas: 0, movimentacoes: 0 }

  const hoje = todayLocal(now)
  const periodo = monitorRange(state, hoje)
  const r = await consultarDjen(fetchFn, { numeroOab: perfil.oab_numero.replace(/\D/g, ''), ufOab: perfil.oab_uf, de: periodo.de, ate: periodo.ate }, 10, opts.base ?? DJEN_BASE)

  const novoEstado: MonitorState = {
    ...state,
    ultimaTentativa: now.toISOString(),
    ultimoStatus: r.status,
    ultimaMensagem: r.mensagem,
    ultimoPeriodo: periodo
  }
  let novas = 0
  let vinculadas = 0
  let movimentacoes = 0
  let processosNovos = 0
  let alerta: AlertRec | null = null

  if (r.status === 'ok') {
    const saved = r.itens.length ? upsertPublications(db, r.itens) : { novas: 0, vinculadas: 0, novasIds: [] as number[] }
    novas = saved.novas
    vinculadas = saved.vinculadas
    const pubs = saved.novasIds.map((id) => getPublication(db, id))
    for (const p of pubs) if (registrarPublicacaoNoProcesso(db, p)) movimentacoes++
    // Processos citados que ainda não estão em "Meus processos" entram na lista de descobertos para revisão.
    processosNovos = r.itens.length ? upsertDiscovered(db, r.itens, 'djen', null).inseridosPendentes : 0
    novoEstado.ultimoDiaOk = hoje
    novoEstado.ultimoSucessoEm = now.toISOString()
    novoEstado.ultimasNovas = novas
    if (novas > 0) {
      const amostra = pubs
        .slice(0, 3)
        .map((p) => `${p.tribunal ?? 'DJEN'} ${p.numero_cnj ? formatCnj(p.numero_cnj) : ''} (${formatBR(p.data_disponibilizacao)})`.trim())
        .join('; ')
      const [inserido] = insertAlerts(db, [
        {
          chave: `djen:${now.toISOString()}`,
          ref_tipo: 'publicacao',
          ref_id: null,
          nivel: 'aviso',
          titulo: `${novas} nova(s) publicação(ões) no DJEN`,
          mensagem: `${amostra}${novas > 3 ? ` e mais ${novas - 3}` : ''}. Analise em Publicações e cadastre os prazos.${vinculadas ? ` ${vinculadas} já vinculada(s) a processos cadastrados.` : ''}${processosNovos ? ` ${processosNovos} processo(s) novo(s) encontrado(s) para revisar em Descoberta por OAB.` : ''}`
        }
      ])
      alerta = inserido ?? null
    }
  }

  setSetting(db, 'djen.monitor', novoEstado)
  setSetting(db, 'djen.ultimaConsulta', { at: now.toISOString(), de: periodo.de, ate: periodo.ate, status: r.status, mensagem: r.mensagem })
  audit(db, 'publicacoes', null, `monitor DJEN${opts.force ? ' (manual)' : ''}`, `${periodo.de} a ${periodo.ate}: ${r.status}, ${novas} nova(s)`)
  return { executado: true, status: r.status, mensagem: r.mensagem, novas, vinculadas, movimentacoes, processosNovos, periodo, alerta }
}
