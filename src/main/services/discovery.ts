// Descoberta automática de processos pela OAB: varre o DJEN dia a dia no período escolhido,
// registra as comunicações e os números de processo distintos para revisão do advogado.
// Respeita o limite público do DJEN (20 req/min) com intervalo entre consultas e uma nova tentativa após 429.
import type { DB } from '../db'
import { run, all, nowIso } from '../db'
import type { FetchFn } from './http'
import { consultarDjen, DJEN_BASE } from './djen'
import { getProfile, audit, setSetting } from '../store/core'
import { upsertPublications, getPublication, registrarPublicacaoNoProcesso } from '../store/extras'
import { upsertDiscovered, getRun, daysDone, type DiscoveryRun } from '../store/discovery'
import { addDays, isValidISODate, todayLocal } from '../../shared/dates'

export interface DiscoveryProgress {
  runId: number
  dia: string
  feitos: number
  total: number
  diasOk: number
  diasFalha: number
  comunicacoes: number
  encontrados: number
  novos: number
  existentes: number
  aguardandoLimite?: boolean
}

export interface DiscoveryOptions {
  de: string
  ate: string
  fetchFn: FetchFn
  base?: string
  /** Intervalo entre requisições (padrão 3,2 s ≈ 18 req/min). */
  intervaloMs?: number
  /** Espera após HTTP 429 (padrão 60 s). */
  esperaLimiteMs?: number
  /** Retomar uma varredura interrompida, pulando os dias já concluídos. */
  retomarRunId?: number | null
  cancelado?: () => boolean
  onProgress?: (p: DiscoveryProgress) => void
  sleep?: (ms: number) => Promise<void>
}

export const MAX_DIAS_VARREDURA = 400

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export function diasDoPeriodo(de: string, ate: string): string[] {
  const out: string[] = []
  for (let d = ate; d >= de; d = addDays(d, -1)) out.push(d)
  return out
}

export async function runDiscovery(db: DB, o: DiscoveryOptions): Promise<DiscoveryRun> {
  const perfil = getProfile(db)
  if (!perfil) throw new Error('Cadastre a OAB no perfil.')
  if (!isValidISODate(o.de) || !isValidISODate(o.ate) || o.de > o.ate) throw new Error('Período inválido.')
  if (o.ate > todayLocal()) throw new Error('A data final não pode ser futura.')
  const dias = diasDoPeriodo(o.de, o.ate)
  if (dias.length > MAX_DIAS_VARREDURA) throw new Error(`Período máximo: ${MAX_DIAS_VARREDURA} dias por varredura.`)
  const sleep = o.sleep ?? dormir
  const intervalo = o.intervaloMs ?? 3200
  const esperaLimite = o.esperaLimiteMs ?? 60000
  const oab = perfil.oab_numero.replace(/\D/g, '')

  let runId: number
  let jaFeitos = new Set<string>()
  if (o.retomarRunId) {
    runId = o.retomarRunId
    jaFeitos = daysDone(db, runId)
    run(db, "UPDATE discovery_runs SET status = 'executando', finished_at = NULL, mensagem = NULL WHERE id = :id", { id: runId })
  } else {
    runId = run(
      db,
      `INSERT INTO discovery_runs(oab_numero, oab_uf, de, ate, status, fontes, dias_total, started_at) VALUES (:oab,:uf,:de,:ate,'executando','djen',:t,:now)`,
      { oab, uf: perfil.oab_uf, de: o.de, ate: o.ate, t: dias.length, now: nowIso() }
    ).id
  }
  const r0 = getRun(db, runId)
  const st = { diasOk: r0.dias_ok, diasFalha: 0, comunicacoes: r0.comunicacoes, encontrados: r0.encontrados, novos: r0.novos, existentes: r0.existentes }
  const salvar = (status?: string, mensagem?: string) =>
    run(
      db,
      `UPDATE discovery_runs SET dias_ok=:ok, dias_falha=:falha, comunicacoes=:com, encontrados=:enc, novos=:novos, existentes=:exist,
         status = COALESCE(:status, status), mensagem = COALESCE(:msg, mensagem), finished_at = CASE WHEN :status IS NOT NULL THEN :now ELSE finished_at END
       WHERE id = :id`,
      { ok: st.diasOk, falha: st.diasFalha, com: st.comunicacoes, enc: st.encontrados, novos: st.novos, exist: st.existentes, status: status ?? null, msg: mensagem ?? null, now: nowIso(), id: runId }
    )

  let feitos = jaFeitos.size
  let primeira = true
  // Processos distintos vistos nesta varredura (inclusive de execuções anteriores, ao retomar).
  const distintos = new Map<string, boolean>()
  for (const x of all<{ numero_cnj: string; process_id: number | null }>(db, 'SELECT numero_cnj, process_id FROM discovered_processes WHERE run_id = :r', { r: runId }))
    distintos.set(x.numero_cnj, x.process_id !== null)
  const recontar = () => {
    st.encontrados = distintos.size
    st.existentes = [...distintos.values()].filter(Boolean).length
    st.novos = st.encontrados - st.existentes
  }
  for (const dia of dias) {
    if (jaFeitos.has(dia)) continue
    if (o.cancelado?.()) {
      salvar('cancelada', `Cancelada pelo usuário após ${feitos} de ${dias.length} dia(s).`)
      return getRun(db, runId)
    }
    if (!primeira) await sleep(intervalo)
    primeira = false
    let r = await consultarDjen(o.fetchFn, { numeroOab: oab, ufOab: perfil.oab_uf, de: dia, ate: dia }, 10, o.base ?? DJEN_BASE)
    if (r.status === 'indisponivel' && /limite/i.test(r.mensagem)) {
      o.onProgress?.({ runId, dia, feitos, total: dias.length, ...st, aguardandoLimite: true })
      await sleep(esperaLimite)
      r = await consultarDjen(o.fetchFn, { numeroOab: oab, ufOab: perfil.oab_uf, de: dia, ate: dia }, 10, o.base ?? DJEN_BASE)
    }
    if (r.status === 'ok') {
      st.diasOk++
      st.comunicacoes += r.itens.length
      if (r.itens.length) {
        const pubs = upsertPublications(db, r.itens)
        for (const id of pubs.novasIds) registrarPublicacaoNoProcesso(db, getPublication(db, id))
        const d = upsertDiscovered(db, r.itens, 'djen', runId)
        for (const [num, cad] of d.vistos) distintos.set(num, cad)
        recontar()
      }
    } else st.diasFalha++
    run(db, 'INSERT OR REPLACE INTO discovery_days(run_id, fonte, dia, status, itens, mensagem, at) VALUES (:r,\'djen\',:d,:s,:i,:m,:now)', {
      r: runId,
      d: dia,
      s: r.status,
      i: r.itens.length,
      m: r.status === 'ok' ? null : r.mensagem,
      now: nowIso()
    })
    feitos++
    salvar()
    o.onProgress?.({ runId, dia, feitos, total: dias.length, ...st })
  }

  const status = st.diasFalha === 0 ? 'concluida' : st.diasOk === 0 ? 'falhou' : 'parcial'
  const msg =
    status === 'concluida'
      ? `Varredura concluída: ${st.encontrados} processo(s) com comunicações para a OAB no período (${st.novos} novo(s)). Cobertura limitada ao DJEN.`
      : status === 'parcial'
        ? `${st.diasFalha} dia(s) não puderam ser consultados (fonte indisponível ou limite). Use "Retomar" para completar.`
        : 'Nenhum dia pôde ser consultado. Verifique a internet e tente novamente.'
  salvar(status, msg)
  setSetting(db, 'descoberta.ultima', { runId, at: nowIso(), status })
  audit(db, 'descoberta', runId, `varredura DJEN ${status}`, `${o.de} a ${o.ate}: ${st.encontrados} processo(s), ${st.novos} novo(s)`)
  return getRun(db, runId)
}
