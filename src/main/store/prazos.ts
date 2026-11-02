import { type DB, all, get, run, tx, nowIso, AppError } from '../db'
import type {
  Deadline, DeadlineInput, DeadlineHistory, Task, TaskInput, AgendaEvent, EventInput, AgendaItem, AlertRec, Suspension
} from '../../shared/types'
import type { AlertCandidate } from '../../shared/alerts'
import type { CalendarConfig, CalendarDay } from '../../shared/prazos'
import { isValidISODate, todayLocal } from '../../shared/dates'
import { audit, clean, getProcess, getClient, getSetting, setMovementAnalyzed } from './core'

// ───────────────────────── Prazos judiciais ─────────────────────────
const DEADLINE_SELECT = `
  SELECT d.*, p.numero_cnj, p.titulo AS processo_titulo, c.nome AS cliente_nome
  FROM deadlines d JOIN processes p ON p.id = d.process_id LEFT JOIN clients c ON c.id = p.client_id`

export function listDeadlines(
  db: DB,
  f: { status?: string; processId?: number; de?: string; ate?: string; naoConfirmados?: boolean; q?: string } = {}
): Deadline[] {
  const q = clean(f.q)
  return all<Deadline>(
    db,
    `${DEADLINE_SELECT}
     WHERE (:status IS NULL OR d.status = :status)
       AND (:pid IS NULL OR d.process_id = :pid)
       AND (:de IS NULL OR d.data_vencimento >= :de)
       AND (:ate IS NULL OR d.data_vencimento <= :ate)
       AND (:nc = 0 OR d.vencimento_confirmado = 0)
       AND (:q IS NULL OR d.titulo LIKE '%' || :q || '%' COLLATE NOCASE OR p.numero_cnj LIKE '%' || :q || '%'
            OR d.responsavel LIKE '%' || :q || '%' COLLATE NOCASE OR c.nome LIKE '%' || :q || '%' COLLATE NOCASE)
     ORDER BY CASE d.status WHEN 'pendente' THEN 0 ELSE 1 END, d.data_vencimento, d.id`,
    { status: clean(f.status), pid: f.processId ?? null, de: clean(f.de), ate: clean(f.ate), nc: f.naoConfirmados ? 1 : 0, q }
  )
}

export function getDeadline(db: DB, id: number): Deadline {
  const d = get<Deadline>(db, `${DEADLINE_SELECT} WHERE d.id = :id`, { id })
  if (!d) throw new AppError('NAO_ENCONTRADO', 'Prazo não encontrado.')
  return d
}

export function deadlineHistory(db: DB, id: number): DeadlineHistory[] {
  return all<DeadlineHistory>(db, 'SELECT * FROM deadline_history WHERE deadline_id = :id ORDER BY id DESC', { id })
}

function history(db: DB, id: number, acao: string, detalhes?: unknown) {
  run(db, 'INSERT INTO deadline_history(deadline_id, at, acao, detalhes) VALUES (:id,:at,:acao,:det)', {
    id,
    at: nowIso(),
    acao,
    det: detalhes === undefined ? null : typeof detalhes === 'string' ? detalhes : JSON.stringify(detalhes)
  })
}

function validateDeadline(input: DeadlineInput) {
  if (!clean(input.titulo)) throw new AppError('TITULO_OBRIGATORIO', 'Informe o título do prazo (ex.: Contestação).')
  if (!clean(input.tipo)) throw new AppError('TIPO_OBRIGATORIO', 'Informe o tipo do prazo.')
  if (!input.data_vencimento || !isValidISODate(input.data_vencimento)) throw new AppError('VENCIMENTO_INVALIDO', 'Informe uma data de vencimento válida.')
  if (input.data_ciencia && !isValidISODate(input.data_ciencia)) throw new AppError('CIENCIA_INVALIDA', 'Data de ciência inválida.')
  if (input.data_ciencia && input.data_ciencia > input.data_vencimento)
    throw new AppError('DATAS_INCOERENTES', 'A data de ciência não pode ser posterior ao vencimento.')
}

export function createDeadline(db: DB, input: DeadlineInput, opts: { force?: boolean } = {}): Deadline {
  validateDeadline(input)
  getProcess(db, input.process_id)
  if (!opts.force) {
    const dup = get<{ id: number; titulo: string }>(
      db,
      `SELECT id, titulo FROM deadlines WHERE process_id = :pid AND status = 'pendente'
         AND data_vencimento = :venc AND (tipo = :tipo OR titulo = :titulo COLLATE NOCASE)`,
      { pid: input.process_id, venc: input.data_vencimento, tipo: input.tipo, titulo: input.titulo.trim() }
    )
    if (dup) throw new AppError('DUPLICADO', `Já existe prazo pendente semelhante neste processo e data: "${dup.titulo}".`, { id: dup.id })
  }
  return tx(db, () => {
    const now = nowIso()
    const { id } = run(
      db,
      `INSERT INTO deadlines(process_id, movement_id, titulo, ato_origem, tipo, data_ciencia, prazo_dias, contagem, data_vencimento,
         regra, memoria, vencimento_confirmado, responsavel, prioridade, status, observacoes, created_at, updated_at)
       VALUES (:pid,:mid,:titulo,:ato,:tipo,:ciencia,:dias,:contagem,:venc,:regra,:memoria,0,:resp,:prio,'pendente',:obs,:now,:now)`,
      {
        pid: input.process_id,
        mid: input.movement_id ?? null,
        titulo: input.titulo.trim(),
        ato: clean(input.ato_origem),
        tipo: input.tipo.trim(),
        ciencia: clean(input.data_ciencia),
        dias: input.prazo_dias ?? null,
        contagem: input.contagem ?? null,
        venc: input.data_vencimento,
        regra: clean(input.regra),
        memoria: input.memoria ?? null,
        resp: clean(input.responsavel),
        prio: input.prioridade === 'alta' ? 'alta' : 'normal',
        obs: clean(input.observacoes),
        now
      }
    )
    history(db, id, 'criado', { vencimento: input.data_vencimento, regra: input.regra ?? null, confirmado: false })
    if (input.movement_id) setMovementAnalyzed(db, input.movement_id, true)
    audit(db, 'prazo', id, 'criado', input.titulo)
    return getDeadline(db, id)
  })
}

const EDITABLE: (keyof DeadlineInput)[] = [
  'titulo', 'ato_origem', 'tipo', 'data_ciencia', 'prazo_dias', 'contagem', 'data_vencimento', 'regra', 'memoria', 'responsavel', 'prioridade', 'observacoes'
]

export function updateDeadline(db: DB, id: number, patch: Partial<DeadlineInput>): Deadline {
  const before = getDeadline(db, id)
  const merged = { ...before, ...patch } as unknown as DeadlineInput
  validateDeadline(merged)
  const changes: Record<string, { de: unknown; para: unknown }> = {}
  for (const k of EDITABLE) {
    if (k in patch && ((patch as any)[k] ?? null) !== ((before as any)[k] ?? null) && k !== 'memoria')
      changes[k] = { de: (before as any)[k] ?? null, para: (patch as any)[k] ?? null }
  }
  if (!Object.keys(changes).length && !('memoria' in patch)) return before
  const dateChanged = 'data_vencimento' in changes
  return tx(db, () => {
    run(
      db,
      `UPDATE deadlines SET titulo=:titulo, ato_origem=:ato, tipo=:tipo, data_ciencia=:ciencia, prazo_dias=:dias, contagem=:contagem,
         data_vencimento=:venc, regra=:regra, memoria=:memoria, responsavel=:resp, prioridade=:prio, observacoes=:obs,
         vencimento_confirmado = CASE WHEN :reset = 1 THEN 0 ELSE vencimento_confirmado END,
         confirmado_em = CASE WHEN :reset = 1 THEN NULL ELSE confirmado_em END,
         updated_at=:now WHERE id=:id`,
      {
        titulo: merged.titulo.trim(),
        ato: clean(merged.ato_origem),
        tipo: merged.tipo,
        ciencia: clean(merged.data_ciencia),
        dias: merged.prazo_dias ?? null,
        contagem: merged.contagem ?? null,
        venc: merged.data_vencimento,
        regra: clean(merged.regra),
        memoria: merged.memoria ?? null,
        resp: clean(merged.responsavel),
        prio: merged.prioridade === 'alta' ? 'alta' : 'normal',
        obs: clean(merged.observacoes),
        reset: dateChanged ? 1 : 0,
        now: nowIso(),
        id
      }
    )
    history(db, id, dateChanged ? 'vencimento alterado (confirmação reiniciada)' : 'editado', changes)
    if (dateChanged) dismissAlertsFor(db, 'prazo', id)
    audit(db, 'prazo', id, 'atualizado', Object.keys(changes).join(', '))
    return getDeadline(db, id)
  })
}

export function confirmDeadline(db: DB, id: number, fonte: string): Deadline {
  const d = getDeadline(db, id)
  if (d.status !== 'pendente') throw new AppError('STATUS_INVALIDO', 'Somente prazos pendentes podem ser confirmados.')
  const f = clean(fonte)
  if (!f) throw new AppError('FONTE_OBRIGATORIA', 'Informe a fonte da conferência (ex.: intimação no DJEN de 03/11, conferida no sistema do tribunal).')
  return tx(db, () => {
    run(db, 'UPDATE deadlines SET vencimento_confirmado = 1, confirmado_em = :now, fonte_confirmacao = :f, updated_at = :now WHERE id = :id', { now: nowIso(), f, id })
    history(db, id, 'vencimento confirmado', { fonte: f, vencimento: d.data_vencimento })
    audit(db, 'prazo', id, 'confirmado', d.titulo)
    return getDeadline(db, id)
  })
}

export function completeDeadline(db: DB, id: number, evidencia: string, data?: string): Deadline {
  const d = getDeadline(db, id)
  if (d.status !== 'pendente') throw new AppError('STATUS_INVALIDO', 'Este prazo não está pendente.')
  const ev = clean(evidencia)
  if (!ev) throw new AppError('EVIDENCIA_OBRIGATORIA', 'Registre a evidência de cumprimento (ex.: protocolo nº, data/hora do peticionamento).')
  const quando = data && isValidISODate(data) ? data : todayLocal()
  return tx(db, () => {
    run(db, "UPDATE deadlines SET status = 'cumprido', cumprido_em = :q, evidencia_conclusao = :ev, updated_at = :now WHERE id = :id", { q: quando, ev, now: nowIso(), id })
    history(db, id, 'cumprido', { evidencia: ev, data: quando })
    dismissAlertsFor(db, 'prazo', id)
    audit(db, 'prazo', id, 'cumprido', d.titulo)
    return getDeadline(db, id)
  })
}

export function cancelDeadline(db: DB, id: number, motivo: string): Deadline {
  const d = getDeadline(db, id)
  const m = clean(motivo)
  if (!m) throw new AppError('MOTIVO_OBRIGATORIO', 'Informe o motivo do cancelamento.')
  return tx(db, () => {
    run(db, "UPDATE deadlines SET status = 'cancelado', updated_at = :now WHERE id = :id", { now: nowIso(), id })
    history(db, id, 'cancelado', { motivo: m, statusAnterior: d.status })
    dismissAlertsFor(db, 'prazo', id)
    audit(db, 'prazo', id, 'cancelado', d.titulo)
    return getDeadline(db, id)
  })
}

export function reopenDeadline(db: DB, id: number): Deadline {
  const d = getDeadline(db, id)
  if (d.status === 'pendente') return d
  return tx(db, () => {
    run(db, "UPDATE deadlines SET status = 'pendente', cumprido_em = NULL, updated_at = :now WHERE id = :id", { now: nowIso(), id })
    history(db, id, 'reaberto', { statusAnterior: d.status })
    audit(db, 'prazo', id, 'reaberto', d.titulo)
    return getDeadline(db, id)
  })
}

// ───────────────────────── Tarefas (separadas dos prazos judiciais) ─────────────────────────
const TASK_SELECT = `SELECT t.*, p.numero_cnj, c.nome AS cliente_nome FROM tasks t
  LEFT JOIN processes p ON p.id = t.process_id LEFT JOIN clients c ON c.id = t.client_id`

export function listTasks(db: DB, f: { status?: string; abertas?: boolean; processId?: number; clientId?: number; q?: string } = {}): Task[] {
  const q = clean(f.q)
  return all<Task>(
    db,
    `${TASK_SELECT}
     WHERE (:status IS NULL OR t.status = :status)
       AND (:abertas = 0 OR t.status IN ('aberta','em_andamento'))
       AND (:pid IS NULL OR t.process_id = :pid)
       AND (:cid IS NULL OR t.client_id = :cid)
       AND (:q IS NULL OR t.titulo LIKE '%' || :q || '%' COLLATE NOCASE OR t.responsavel LIKE '%' || :q || '%' COLLATE NOCASE)
     ORDER BY CASE WHEN t.status IN ('aberta','em_andamento') THEN 0 ELSE 1 END,
              CASE WHEN t.data_limite IS NULL THEN 1 ELSE 0 END, t.data_limite,
              CASE t.prioridade WHEN 'alta' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.id DESC`,
    { status: clean(f.status), abertas: f.abertas ? 1 : 0, pid: f.processId ?? null, cid: f.clientId ?? null, q }
  )
}

export function getTask(db: DB, id: number): Task {
  const t = get<Task>(db, `${TASK_SELECT} WHERE t.id = :id`, { id })
  if (!t) throw new AppError('NAO_ENCONTRADO', 'Tarefa não encontrada.')
  return t
}

function normTask(t: TaskInput) {
  const titulo = clean(t.titulo)
  if (!titulo) throw new AppError('TITULO_OBRIGATORIO', 'Informe o título da tarefa.')
  if (t.data_limite && !isValidISODate(t.data_limite)) throw new AppError('DATA_INVALIDA', 'Data limite inválida.')
  return {
    titulo,
    descricao: clean(t.descricao),
    pid: t.process_id ?? null,
    cid: t.client_id ?? null,
    resp: clean(t.responsavel),
    limite: clean(t.data_limite),
    prio: ['baixa', 'normal', 'alta'].includes(t.prioridade ?? '') ? t.prioridade : 'normal',
    status: ['aberta', 'em_andamento', 'concluida', 'cancelada'].includes(t.status ?? '') ? t.status : 'aberta'
  }
}

export function createTask(db: DB, input: TaskInput): Task {
  const t = normTask(input)
  if (t.pid) getProcess(db, t.pid)
  if (t.cid) getClient(db, t.cid)
  const now = nowIso()
  const { id } = run(
    db,
    `INSERT INTO tasks(titulo, descricao, process_id, client_id, responsavel, data_limite, prioridade, status, concluida_em, created_at, updated_at)
     VALUES (:titulo,:descricao,:pid,:cid,:resp,:limite,:prio,:status,:concl,:now,:now)`,
    { ...t, concl: t.status === 'concluida' ? now : null, now }
  )
  audit(db, 'tarefa', id, 'criada', t.titulo)
  return getTask(db, id)
}

export function updateTask(db: DB, id: number, input: Partial<TaskInput>): Task {
  const before = getTask(db, id)
  const t = normTask({ ...before, ...input } as TaskInput)
  const now = nowIso()
  run(
    db,
    `UPDATE tasks SET titulo=:titulo, descricao=:descricao, process_id=:pid, client_id=:cid, responsavel=:resp, data_limite=:limite,
       prioridade=:prio, status=:status, concluida_em = CASE WHEN :status = 'concluida' THEN COALESCE(concluida_em, :now) ELSE NULL END,
       updated_at=:now WHERE id=:id`,
    { ...t, now, id }
  )
  if (t.status !== before.status) {
    audit(db, 'tarefa', id, t.status === 'concluida' ? 'concluida' : `status: ${t.status}`, t.titulo)
    if (t.status === 'concluida' || t.status === 'cancelada') dismissAlertsFor(db, 'tarefa', id)
  } else audit(db, 'tarefa', id, 'atualizada', t.titulo)
  return getTask(db, id)
}

export function deleteTask(db: DB, id: number) {
  const t = getTask(db, id)
  run(db, 'DELETE FROM tasks WHERE id = :id', { id })
  dismissAlertsFor(db, 'tarefa', id)
  audit(db, 'tarefa', id, 'excluida', t.titulo)
}

// ───────────────────────── Agenda ─────────────────────────
const EVENT_SELECT = `SELECT e.*, p.numero_cnj, c.nome AS cliente_nome FROM events e
  LEFT JOIN processes p ON p.id = e.process_id LEFT JOIN clients c ON c.id = e.client_id`

export function listEvents(db: DB, f: { de?: string; ate?: string; processId?: number; clientId?: number } = {}): AgendaEvent[] {
  return all<AgendaEvent>(
    db,
    `${EVENT_SELECT}
     WHERE (:de IS NULL OR substr(e.inicio,1,10) >= :de) AND (:ate IS NULL OR substr(e.inicio,1,10) <= :ate)
       AND (:pid IS NULL OR e.process_id = :pid) AND (:cid IS NULL OR e.client_id = :cid)
     ORDER BY e.inicio`,
    { de: clean(f.de), ate: clean(f.ate), pid: f.processId ?? null, cid: f.clientId ?? null }
  )
}

export function getEvent(db: DB, id: number): AgendaEvent {
  const e = get<AgendaEvent>(db, `${EVENT_SELECT} WHERE e.id = :id`, { id })
  if (!e) throw new AppError('NAO_ENCONTRADO', 'Compromisso não encontrado.')
  return e
}

function normEvent(e: EventInput) {
  const titulo = clean(e.titulo)
  if (!titulo) throw new AppError('TITULO_OBRIGATORIO', 'Informe o título do compromisso.')
  const re = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/
  if (!e.inicio || !re.test(e.inicio) || !isValidISODate(e.inicio.slice(0, 10))) throw new AppError('INICIO_INVALIDO', 'Informe data e hora de início válidas.')
  if (e.fim && (!re.test(e.fim) || e.fim < e.inicio)) throw new AppError('FIM_INVALIDO', 'O término deve ser posterior ao início.')
  return {
    titulo,
    tipo: ['audiencia', 'reuniao', 'compromisso', 'outro'].includes(e.tipo) ? e.tipo : 'compromisso',
    inicio: e.inicio,
    fim: clean(e.fim),
    dia: e.dia_inteiro ? 1 : 0,
    local: clean(e.local),
    pid: e.process_id ?? null,
    cid: e.client_id ?? null,
    descricao: clean(e.descricao),
    lembrete: e.lembrete_min ?? 60
  }
}

export function createEvent(db: DB, input: EventInput): AgendaEvent {
  const e = normEvent(input)
  if (e.pid) getProcess(db, e.pid)
  if (e.cid) getClient(db, e.cid)
  const now = nowIso()
  const { id } = run(
    db,
    `INSERT INTO events(titulo, tipo, inicio, fim, dia_inteiro, local, process_id, client_id, descricao, lembrete_min, created_at, updated_at)
     VALUES (:titulo,:tipo,:inicio,:fim,:dia,:local,:pid,:cid,:descricao,:lembrete,:now,:now)`,
    { ...e, now }
  )
  audit(db, 'compromisso', id, 'criado', `${e.tipo}: ${e.titulo}`)
  return getEvent(db, id)
}

export function updateEvent(db: DB, id: number, input: Partial<EventInput>): AgendaEvent {
  const before = getEvent(db, id)
  const e = normEvent({ ...before, ...input } as EventInput)
  run(
    db,
    `UPDATE events SET titulo=:titulo, tipo=:tipo, inicio=:inicio, fim=:fim, dia_inteiro=:dia, local=:local, process_id=:pid,
       client_id=:cid, descricao=:descricao, lembrete_min=:lembrete, updated_at=:now WHERE id=:id`,
    { ...e, now: nowIso(), id }
  )
  audit(db, 'compromisso', id, 'atualizado', e.titulo)
  return getEvent(db, id)
}

export function deleteEvent(db: DB, id: number) {
  const e = getEvent(db, id)
  run(db, 'DELETE FROM events WHERE id = :id', { id })
  dismissAlertsFor(db, 'evento', id)
  audit(db, 'compromisso', id, 'excluido', e.titulo)
}

export function agendaItems(db: DB, de: string, ate: string): AgendaItem[] {
  const items: AgendaItem[] = []
  for (const e of listEvents(db, { de, ate })) {
    items.push({ key: `e${e.id}`, kind: 'evento', id: e.id, titulo: e.titulo, subtipo: e.tipo, inicio: e.inicio, fim: e.fim, dia_inteiro: !!e.dia_inteiro, numero_cnj: e.numero_cnj })
  }
  for (const d of listDeadlines(db, { de, ate })) {
    if (d.status === 'cancelado') continue
    items.push({ key: `p${d.id}`, kind: 'prazo', id: d.id, titulo: d.titulo, subtipo: 'prazo judicial', inicio: d.data_vencimento, fim: null, dia_inteiro: true, status: d.status, confirmado: !!d.vencimento_confirmado, numero_cnj: d.numero_cnj })
  }
  for (const t of all<Task>(db, `${TASK_SELECT} WHERE t.data_limite BETWEEN :de AND :ate AND t.status <> 'cancelada'`, { de, ate })) {
    items.push({ key: `t${t.id}`, kind: 'tarefa', id: t.id, titulo: t.titulo, subtipo: 'tarefa', inicio: t.data_limite!, fim: null, dia_inteiro: true, status: t.status, numero_cnj: t.numero_cnj })
  }
  return items.sort((a, b) => a.inicio.localeCompare(b.inicio))
}

// ───────────────────────── Alertas ─────────────────────────
export function listAlerts(db: DB, f: { naoLidos?: boolean; limit?: number } = {}): AlertRec[] {
  return all<AlertRec>(
    db,
    `SELECT * FROM alerts WHERE (:nl = 0 OR lido = 0)
     ORDER BY lido, CASE nivel WHEN 'critico' THEN 0 WHEN 'aviso' THEN 1 ELSE 2 END, id DESC LIMIT :limit`,
    { nl: f.naoLidos ? 1 : 0, limit: f.limit ?? 200 }
  )
}

export function insertAlerts(db: DB, cands: AlertCandidate[]): AlertRec[] {
  const inserted: AlertRec[] = []
  for (const c of cands) {
    const r = run(
      db,
      `INSERT OR IGNORE INTO alerts(chave, ref_tipo, ref_id, nivel, titulo, mensagem, created_at) VALUES (:chave,:rt,:rid,:nivel,:titulo,:msg,:now)`,
      { chave: c.chave, rt: c.ref_tipo, rid: c.ref_id, nivel: c.nivel, titulo: c.titulo, msg: c.mensagem, now: nowIso() }
    )
    if (r.changes > 0) inserted.push(get<AlertRec>(db, 'SELECT * FROM alerts WHERE id = :id', { id: r.id })!)
  }
  return inserted
}

export function markAlertsNotified(db: DB, ids: number[]) {
  for (const id of ids) run(db, 'UPDATE alerts SET notificado = 1 WHERE id = :id', { id })
}

export function markAlertRead(db: DB, id: number) {
  run(db, 'UPDATE alerts SET lido = 1, lido_em = :now WHERE id = :id', { now: nowIso(), id })
}

export function markAllAlertsRead(db: DB) {
  run(db, 'UPDATE alerts SET lido = 1, lido_em = :now WHERE lido = 0', { now: nowIso() })
}

export function dismissAlertsFor(db: DB, refTipo: string, refId: number) {
  run(db, 'UPDATE alerts SET lido = 1, lido_em = :now WHERE ref_tipo = :t AND ref_id = :id AND lido = 0', { now: nowIso(), t: refTipo, id: refId })
}

// ───────────────────────── Calendário forense (feriados locais e suspensões) ─────────────────────────
export function listCalendarDays(db: DB) {
  return all<{ id: number; data: string; nome: string; tipo: string; abrangencia: string | null; fonte: string | null }>(
    db,
    'SELECT * FROM calendar_days ORDER BY data'
  )
}

export function addCalendarDay(db: DB, d: { data: string; nome: string; tipo?: string; abrangencia?: string | null; fonte?: string | null }) {
  if (!isValidISODate(d.data)) throw new AppError('DATA_INVALIDA', 'Data inválida.')
  if (!clean(d.nome)) throw new AppError('NOME_OBRIGATORIO', 'Informe a descrição do feriado/dia sem expediente.')
  const tipo = d.tipo === 'expediente_reduzido' ? 'expediente_reduzido' : 'local'
  run(db, 'INSERT OR IGNORE INTO calendar_days(data, nome, tipo, abrangencia, fonte, created_at) VALUES (:data,:nome,:tipo,:abr,:fonte,:now)', {
    data: d.data, nome: d.nome.trim(), tipo, abr: clean(d.abrangencia), fonte: clean(d.fonte), now: nowIso()
  })
  audit(db, 'calendario', null, 'dia adicionado', `${d.data} ${d.nome}`)
}

export function deleteCalendarDay(db: DB, id: number) {
  run(db, 'DELETE FROM calendar_days WHERE id = :id', { id })
  audit(db, 'calendario', id, 'dia removido')
}

export function listSuspensions(db: DB): Suspension[] {
  return all<Suspension>(db, 'SELECT * FROM suspensions ORDER BY data_inicio')
}

export function addSuspension(db: DB, s: { data_inicio: string; data_fim: string; descricao: string; abrangencia?: string | null; fonte?: string | null }) {
  if (!isValidISODate(s.data_inicio) || !isValidISODate(s.data_fim) || s.data_fim < s.data_inicio)
    throw new AppError('PERIODO_INVALIDO', 'Período de suspensão inválido.')
  if (!clean(s.descricao)) throw new AppError('DESCRICAO_OBRIGATORIA', 'Descreva a suspensão (ex.: Portaria nº/ano do tribunal).')
  run(db, 'INSERT INTO suspensions(data_inicio, data_fim, descricao, abrangencia, fonte, created_at) VALUES (:i,:f,:d,:a,:fonte,:now)', {
    i: s.data_inicio, f: s.data_fim, d: s.descricao.trim(), a: clean(s.abrangencia), fonte: clean(s.fonte), now: nowIso()
  })
  audit(db, 'calendario', null, 'suspensão adicionada', `${s.data_inicio}–${s.data_fim} ${s.descricao}`)
}

export function deleteSuspension(db: DB, id: number) {
  run(db, 'DELETE FROM suspensions WHERE id = :id', { id })
  audit(db, 'calendario', id, 'suspensão removida')
}

export function calendarConfig(db: DB, overrides: Partial<CalendarConfig> = {}): CalendarConfig {
  const base = getSetting(db, 'calendario', { incluirForense: true, justicaFederal: false, aplicarRecesso: true })
  const extras: CalendarDay[] = listCalendarDays(db).map((d) => ({ date: d.data, nome: d.nome, tipo: d.tipo === 'expediente_reduzido' ? 'expediente_reduzido' : 'local' }))
  const suspensoes = listSuspensions(db).map((s) => ({ inicio: s.data_inicio, fim: s.data_fim, descricao: s.descricao }))
  return { ...base, ...overrides, extras, suspensoes }
}
