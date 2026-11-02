// Processos descobertos pela OAB (aguardando revisão do advogado) e histórico das varreduras.
import { type DB, all, get, run, tx, nowIso, AppError } from '../db'
import type { Publication } from '../../shared/types'
import { onlyDigits, tribunalFromCnj, isValidCnj } from '../../shared/cnj'
import { audit, createProcess, findProcessByNumber } from './core'
import { registrarPublicacaoNoProcesso } from './extras'

export interface DiscoveredProcess {
  id: number
  numero_cnj: string
  tribunal: string | null
  orgao: string | null
  classe: string | null
  primeira_data: string | null
  ultima_data: string | null
  ocorrencias: number
  fontes: string
  ultimo_tipo: string | null
  status: 'pendente' | 'importado' | 'ignorado'
  process_id: number | null
  run_id: number | null
  created_at: string
  updated_at: string
}

export interface DiscoveryRun {
  id: number
  oab_numero: string
  oab_uf: string
  de: string
  ate: string
  status: 'executando' | 'concluida' | 'parcial' | 'falhou' | 'cancelada' | 'interrompida'
  fontes: string
  dias_total: number
  dias_ok: number
  dias_falha: number
  comunicacoes: number
  encontrados: number
  novos: number
  existentes: number
  mensagem: string | null
  started_at: string
  finished_at: string | null
}

type PubLike = Pick<Publication, 'numero_cnj' | 'data_disponibilizacao' | 'tribunal' | 'orgao' | 'tipo'>

/**
 * Registra os processos citados nas comunicações (sem duplicar). Retorna quantos números distintos foram vistos,
 * quantos são novos (ainda não cadastrados nem descobertos) e quantos já estão cadastrados no Juris Desktop.
 */
export function upsertDiscovered(db: DB, itens: PubLike[], fonte: string, runId: number | null) {
  /** numero → se já está cadastrado em "Meus processos". */
  const vistos = new Map<string, boolean>()
  /** Linhas novas criadas como pendentes (processos nunca vistos antes). */
  let inseridosPendentes = 0
  tx(db, () => {
    for (const it of itens) {
      const numero = it.numero_cnj ? onlyDigits(it.numero_cnj) : ''
      if (numero.length !== 20 || !isValidCnj(numero)) continue
      const cadastrado = findProcessByNumber(db, numero)
      vistos.set(numero, !!cadastrado)
      const atual = get<DiscoveredProcess>(db, 'SELECT * FROM discovered_processes WHERE numero_cnj = :n', { n: numero })
      const data = (it.data_disponibilizacao ?? '').slice(0, 10) || null
      const now = nowIso()
      if (!atual) {
        run(
          db,
          `INSERT INTO discovered_processes(numero_cnj, tribunal, orgao, primeira_data, ultima_data, ocorrencias, fontes, ultimo_tipo, status, process_id, run_id, created_at, updated_at)
           VALUES (:n,:trib,:orgao,:d,:d,1,:fonte,:tipo,:status,:pid,:run,:now,:now)`,
          {
            n: numero,
            trib: it.tribunal ?? tribunalFromCnj(numero)?.sigla ?? null,
            orgao: it.orgao ?? null,
            d: data,
            fonte,
            tipo: it.tipo ?? null,
            status: cadastrado ? 'importado' : 'pendente',
            pid: cadastrado?.id ?? null,
            run: runId,
            now
          }
        )
        if (!cadastrado) inseridosPendentes++
      } else {
        const fontes = new Set(atual.fontes.split(',').filter(Boolean))
        fontes.add(fonte)
        run(
          db,
          `UPDATE discovered_processes SET ocorrencias = ocorrencias + 1,
             primeira_data = CASE WHEN primeira_data IS NULL OR (:d IS NOT NULL AND :d < primeira_data) THEN :d ELSE primeira_data END,
             ultima_data = CASE WHEN ultima_data IS NULL OR (:d IS NOT NULL AND :d > ultima_data) THEN :d ELSE ultima_data END,
             ultimo_tipo = COALESCE(:tipo, ultimo_tipo), orgao = COALESCE(:orgao, orgao), fontes = :fontes,
             status = CASE WHEN :pid IS NOT NULL THEN 'importado' ELSE status END,
             process_id = COALESCE(:pid, process_id), run_id = COALESCE(:run, run_id), updated_at = :now
           WHERE id = :id`,
          { d: data, tipo: it.tipo ?? null, orgao: it.orgao ?? null, fontes: [...fontes].join(','), pid: cadastrado?.id ?? null, run: runId, now, id: atual.id }
        )
      }
    }
  })
  return { vistos, inseridosPendentes }
}

export function listDiscovered(db: DB, f: { status?: string; q?: string } = {}): DiscoveredProcess[] {
  return all<DiscoveredProcess>(
    db,
    `SELECT * FROM discovered_processes
     WHERE (:s IS NULL OR status = :s) AND (:q IS NULL OR numero_cnj LIKE '%' || :q || '%' OR tribunal LIKE '%' || :q || '%' OR orgao LIKE '%' || :q || '%' COLLATE NOCASE)
     ORDER BY CASE status WHEN 'pendente' THEN 0 WHEN 'importado' THEN 1 ELSE 2 END, ultima_data DESC, id DESC`,
    { s: f.status ?? null, q: f.q?.trim() || null }
  )
}

export function discoveredCounts(db: DB) {
  const r = all<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) AS n FROM discovered_processes GROUP BY status')
  const out = { pendente: 0, importado: 0, ignorado: 0 }
  for (const x of r) (out as any)[x.status] = x.n
  return out
}

/** Importa processos descobertos para "Meus processos", vinculando as comunicações já registradas. */
export function importDiscovered(db: DB, ids: number[]) {
  const res = { importados: 0, jaExistiam: 0, falhas: [] as string[] }
  for (const id of ids) {
    const d = get<DiscoveredProcess>(db, 'SELECT * FROM discovered_processes WHERE id = :id', { id })
    if (!d || d.status === 'importado') continue
    tx(db, () => {
      let proc = findProcessByNumber(db, d.numero_cnj)
      if (proc) res.jaExistiam++
      else {
        try {
          proc = createProcess(db, { numero_cnj: d.numero_cnj, orgao_julgador: d.orgao, fonte: 'djen', observacoes: `Descoberto pela OAB no DJEN (${d.ocorrencias} comunicação(ões), ${d.primeira_data ?? '?'} a ${d.ultima_data ?? '?'}).` })
          res.importados++
        } catch (e) {
          res.falhas.push(`${d.numero_cnj}: ${(e as Error).message}`)
          return
        }
      }
      run(db, "UPDATE discovered_processes SET status = 'importado', process_id = :pid, updated_at = :now WHERE id = :id", { pid: proc.id, now: nowIso(), id })
      run(db, 'UPDATE publications SET process_id = :pid WHERE numero_cnj = :n AND process_id IS NULL', { pid: proc.id, n: d.numero_cnj })
      for (const p of all<Publication>(db, 'SELECT * FROM publications WHERE process_id = :pid', { pid: proc.id })) registrarPublicacaoNoProcesso(db, p)
    })
  }
  if (res.importados || res.jaExistiam) audit(db, 'descoberta', null, 'processos importados', `${res.importados} novo(s), ${res.jaExistiam} já existente(s)`)
  return res
}

export function setDiscoveredStatus(db: DB, ids: number[], status: 'pendente' | 'ignorado') {
  for (const id of ids) run(db, "UPDATE discovered_processes SET status = :s, updated_at = :now WHERE id = :id AND status <> 'importado'", { s: status, now: nowIso(), id })
}

export function listRuns(db: DB, limit = 20): DiscoveryRun[] {
  return all<DiscoveryRun>(db, 'SELECT * FROM discovery_runs ORDER BY id DESC LIMIT :limit', { limit })
}

export function getRun(db: DB, id: number): DiscoveryRun {
  const r = get<DiscoveryRun>(db, 'SELECT * FROM discovery_runs WHERE id = :id', { id })
  if (!r) throw new AppError('NAO_ENCONTRADO', 'Varredura não encontrada.')
  return r
}

/** Varreduras que ficaram "executando" (app fechado no meio) passam a "interrompida" ao abrir. */
export function markInterruptedRuns(db: DB) {
  run(db, "UPDATE discovery_runs SET status = 'interrompida', finished_at = :now, mensagem = COALESCE(mensagem, 'Interrompida (aplicativo encerrado durante a varredura).') WHERE status = 'executando'", { now: nowIso() })
}

export function daysDone(db: DB, runId: number): Set<string> {
  return new Set(all<{ dia: string }>(db, "SELECT dia FROM discovery_days WHERE run_id = :r AND status = 'ok'", { r: runId }).map((x) => x.dia))
}
