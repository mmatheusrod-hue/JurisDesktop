import { createHash } from 'node:crypto'
import { type DB, all, get, run, tx, nowIso, AppError } from '../db'
import type { DocumentRec, Template, Publication, DashboardData, SearchResult, Deadline, Task, AgendaEvent, Movement } from '../../shared/types'
import type { IndexPoint } from '../../shared/calculos'
import { MODELOS_PADRAO } from '../../shared/modelos'
import { auditarRotina, type AuditInput } from '../../shared/auditoria'
import { onlyDigits } from '../../shared/cnj'
import { todayLocal, addDays } from '../../shared/dates'
import { audit, clean, getProcess, getClient, getSetting, findProcessByNumber, addMovement } from './core'
import { listDeadlines, listTasks, listEvents } from './prazos'

// ───────────────────────── Documentos (arquivos guardados no banco local) ─────────────────────────
const DOC_SELECT = `SELECT d.id, d.titulo, d.categoria, d.client_id, d.process_id, d.arquivo_nome, d.tamanho, d.sha256, d.mime,
  d.origem, d.observacoes, d.created_at, d.updated_at, c.nome AS cliente_nome, p.numero_cnj
  FROM documents d LEFT JOIN clients c ON c.id = d.client_id LEFT JOIN processes p ON p.id = d.process_id`

export function listDocuments(db: DB, f: { q?: string; processId?: number; clientId?: number; categoria?: string } = {}): DocumentRec[] {
  const q = clean(f.q)
  return all<DocumentRec>(
    db,
    `${DOC_SELECT}
     WHERE (:pid IS NULL OR d.process_id = :pid) AND (:cid IS NULL OR d.client_id = :cid)
       AND (:cat IS NULL OR d.categoria = :cat)
       AND (:q IS NULL OR d.titulo LIKE '%' || :q || '%' COLLATE NOCASE OR d.arquivo_nome LIKE '%' || :q || '%' COLLATE NOCASE
            OR c.nome LIKE '%' || :q || '%' COLLATE NOCASE OR p.numero_cnj LIKE '%' || :q || '%')
     ORDER BY d.created_at DESC`,
    { pid: f.processId ?? null, cid: f.clientId ?? null, cat: clean(f.categoria), q }
  )
}

export function getDocument(db: DB, id: number): DocumentRec {
  const d = get<DocumentRec>(db, `${DOC_SELECT} WHERE d.id = :id`, { id })
  if (!d) throw new AppError('NAO_ENCONTRADO', 'Documento não encontrado.')
  return d
}

export const MAX_DOC_BYTES = 100 * 1024 * 1024

export function addDocument(
  db: DB,
  meta: { titulo?: string | null; categoria?: string | null; client_id?: number | null; process_id?: number | null; observacoes?: string | null; origem?: 'importado' | 'gerado' },
  file: { nome: string; data: Uint8Array; mime?: string | null }
): DocumentRec {
  if (file.data.byteLength > MAX_DOC_BYTES) throw new AppError('ARQUIVO_GRANDE', 'Arquivo acima de 100 MB. Guarde-o em pasta própria e registre apenas a referência.')
  if (meta.process_id) getProcess(db, meta.process_id)
  if (meta.client_id) getClient(db, meta.client_id)
  const sha = createHash('sha256').update(file.data).digest('hex')
  return tx(db, () => {
    const now = nowIso()
    const { id } = run(
      db,
      `INSERT INTO documents(titulo, categoria, client_id, process_id, arquivo_nome, tamanho, sha256, mime, origem, observacoes, created_at, updated_at)
       VALUES (:titulo,:cat,:cid,:pid,:nome,:tam,:sha,:mime,:origem,:obs,:now,:now)`,
      {
        titulo: clean(meta.titulo) ?? file.nome,
        cat: clean(meta.categoria),
        cid: meta.client_id ?? null,
        pid: meta.process_id ?? null,
        nome: file.nome,
        tam: file.data.byteLength,
        sha,
        mime: file.mime ?? null,
        origem: meta.origem ?? 'importado',
        obs: clean(meta.observacoes),
        now
      }
    )
    db.prepare('INSERT INTO document_blobs(document_id, data) VALUES (?, ?)').run(id, file.data)
    audit(db, 'documento', id, meta.origem === 'gerado' ? 'gerado' : 'importado', file.nome)
    return getDocument(db, id)
  })
}

export function findDocumentsBySha(db: DB, sha: string): DocumentRec[] {
  return all<DocumentRec>(db, `${DOC_SELECT} WHERE d.sha256 = :sha`, { sha })
}

export function getDocumentData(db: DB, id: number): Uint8Array {
  const r = db.prepare('SELECT data FROM document_blobs WHERE document_id = ?').get(id) as { data: Uint8Array } | undefined
  if (!r) throw new AppError('NAO_ENCONTRADO', 'Conteúdo do documento não encontrado.')
  return r.data
}

export function updateDocument(db: DB, id: number, meta: { titulo?: string; categoria?: string | null; client_id?: number | null; process_id?: number | null; observacoes?: string | null }): DocumentRec {
  const d = getDocument(db, id)
  run(db, 'UPDATE documents SET titulo=:t, categoria=:c, client_id=:cid, process_id=:pid, observacoes=:o, updated_at=:now WHERE id=:id', {
    t: clean(meta.titulo) ?? d.titulo,
    c: meta.categoria === undefined ? d.categoria : clean(meta.categoria),
    cid: meta.client_id === undefined ? d.client_id : meta.client_id,
    pid: meta.process_id === undefined ? d.process_id : meta.process_id,
    o: meta.observacoes === undefined ? d.observacoes : clean(meta.observacoes),
    now: nowIso(),
    id
  })
  audit(db, 'documento', id, 'atualizado', d.arquivo_nome)
  return getDocument(db, id)
}

export function deleteDocument(db: DB, id: number) {
  const d = getDocument(db, id)
  run(db, 'DELETE FROM documents WHERE id = :id', { id })
  audit(db, 'documento', id, 'excluido', d.arquivo_nome)
}

// ───────────────────────── Modelos ─────────────────────────
export function seedTemplates(db: DB) {
  const now = nowIso()
  for (const m of MODELOS_PADRAO) {
    run(db, 'INSERT OR IGNORE INTO templates(nome, categoria, conteudo, builtin, created_at, updated_at) VALUES (:n,:c,:t,1,:now,:now)', {
      n: m.nome, c: m.categoria, t: m.conteudo, now
    })
  }
}

export function listTemplates(db: DB): Template[] {
  return all<Template>(db, 'SELECT * FROM templates ORDER BY categoria, nome')
}

export function getTemplate(db: DB, id: number): Template {
  const t = get<Template>(db, 'SELECT * FROM templates WHERE id = :id', { id })
  if (!t) throw new AppError('NAO_ENCONTRADO', 'Modelo não encontrado.')
  return t
}

export function saveTemplate(db: DB, t: { id?: number; nome: string; categoria?: string | null; conteudo: string }): Template {
  const nome = clean(t.nome)
  if (!nome) throw new AppError('NOME_OBRIGATORIO', 'Informe o nome do modelo.')
  if (!clean(t.conteudo)) throw new AppError('CONTEUDO_OBRIGATORIO', 'O modelo está vazio.')
  const dup = get<{ id: number }>(db, 'SELECT id FROM templates WHERE nome = :n COLLATE NOCASE AND id <> :id', { n: nome, id: t.id ?? 0 })
  if (dup) throw new AppError('DUPLICADO', 'Já existe um modelo com este nome.')
  const now = nowIso()
  if (t.id) {
    run(db, 'UPDATE templates SET nome=:n, categoria=:c, conteudo=:t, updated_at=:now WHERE id=:id', { n: nome, c: clean(t.categoria), t: t.conteudo, now, id: t.id })
    audit(db, 'modelo', t.id, 'atualizado', nome)
    return getTemplate(db, t.id)
  }
  const { id } = run(db, 'INSERT INTO templates(nome, categoria, conteudo, builtin, created_at, updated_at) VALUES (:n,:c,:t,0,:now,:now)', {
    n: nome, c: clean(t.categoria), t: t.conteudo, now
  })
  audit(db, 'modelo', id, 'criado', nome)
  return getTemplate(db, id)
}

export function deleteTemplate(db: DB, id: number) {
  const t = getTemplate(db, id)
  run(db, 'DELETE FROM templates WHERE id = :id', { id })
  audit(db, 'modelo', id, 'excluido', t.nome)
}

// ───────────────────────── Publicações (comunicações processuais) ─────────────────────────
export function listPublications(db: DB, f: { status?: string; q?: string } = {}): Publication[] {
  const q = clean(f.q)
  return all<Publication>(
    db,
    `SELECT * FROM publications WHERE (:s IS NULL OR status = :s)
       AND (:q IS NULL OR texto LIKE '%' || :q || '%' COLLATE NOCASE OR numero_cnj LIKE '%' || :q || '%' OR tribunal LIKE '%' || :q || '%')
     ORDER BY data_disponibilizacao DESC, id DESC LIMIT 500`,
    { s: clean(f.status), q }
  )
}

export function upsertPublications(
  db: DB,
  items: Omit<Publication, 'id' | 'process_id' | 'status' | 'created_at'>[]
): { novas: number; vinculadas: number; novasIds: number[] } {
  let novas = 0
  let vinculadas = 0
  const novasIds: number[] = []
  tx(db, () => {
    for (const it of items) {
      const proc = it.numero_cnj ? findProcessByNumber(db, it.numero_cnj) : undefined
      const r = run(
        db,
        `INSERT OR IGNORE INTO publications(external_id, data_disponibilizacao, tribunal, numero_cnj, tipo, orgao, texto, link, process_id, status, fonte, created_at)
         VALUES (:eid,:data,:trib,:num,:tipo,:orgao,:texto,:link,:pid,'nova',:fonte,:now)`,
        {
          eid: it.external_id,
          data: it.data_disponibilizacao,
          trib: it.tribunal,
          num: it.numero_cnj ? onlyDigits(it.numero_cnj) : null,
          tipo: it.tipo,
          orgao: it.orgao,
          texto: it.texto,
          link: it.link,
          pid: proc?.id ?? null,
          fonte: it.fonte,
          now: nowIso()
        }
      )
      if (r.changes > 0) {
        novas++
        novasIds.push(r.id)
        if (proc) vinculadas++
      }
    }
  })
  return { novas, vinculadas, novasIds }
}

/** Registra a publicação como movimentação do processo vinculado (sem duplicar). */
export function registrarPublicacaoNoProcesso(db: DB, pub: Publication): boolean {
  if (!pub.process_id) return false
  // Aviso recebido por e-mail: a data é a do e-mail (não é a disponibilização no DJEN), por isso a fonte é outra.
  const porEmail = pub.fonte.startsWith('email')
  return addMovement(db, pub.process_id, {
    data: pub.data_disponibilizacao,
    descricao: porEmail ? `Aviso por e-mail (${pub.tipo ?? 'comunicação'})` : `Publicação/comunicação (${pub.tipo ?? 'DJEN'})`,
    complemento: pub.texto.slice(0, 2000),
    fonte: porEmail ? 'email' : 'djen'
  }).inserted
}

export function setPublicationStatus(db: DB, id: number, status: 'nova' | 'analisada' | 'descartada') {
  run(db, 'UPDATE publications SET status = :s WHERE id = :id', { s: status, id })
}

export function linkPublication(db: DB, id: number, processId: number) {
  getProcess(db, processId)
  run(db, 'UPDATE publications SET process_id = :pid WHERE id = :id', { pid: processId, id })
}

export function getPublication(db: DB, id: number): Publication {
  const p = get<Publication>(db, 'SELECT * FROM publications WHERE id = :id', { id })
  if (!p) throw new AppError('NAO_ENCONTRADO', 'Publicação não encontrada.')
  return p
}

// ───────────────────────── Índices econômicos (cache local) ─────────────────────────
export function getIndexSeries(db: DB, serie: string, de: string, ate: string): (IndexPoint & { fonte: string; obtido_em: string })[] {
  return all(db, 'SELECT mes, valor, fonte, obtido_em FROM index_values WHERE serie = :s AND mes BETWEEN :de AND :ate ORDER BY mes', { s: serie, de, ate })
}

export function saveIndexSeries(db: DB, serie: string, pontos: IndexPoint[], fonte: string) {
  tx(db, () => {
    const now = nowIso()
    for (const p of pontos) {
      run(db, 'INSERT INTO index_values(serie, mes, valor, fonte, obtido_em) VALUES (:s,:m,:v,:f,:now) ON CONFLICT(serie, mes) DO UPDATE SET valor=excluded.valor, fonte=excluded.fonte, obtido_em=excluded.obtido_em', {
        s: serie, m: p.mes, v: p.valor, f: fonte, now
      })
    }
  })
}

export function indexCoverage(db: DB) {
  return all<{ serie: string; inicio: string; fim: string; meses: number; obtido_em: string }>(
    db,
    'SELECT serie, MIN(mes) AS inicio, MAX(mes) AS fim, COUNT(*) AS meses, MAX(obtido_em) AS obtido_em FROM index_values GROUP BY serie ORDER BY serie'
  )
}

// ───────────────────────── Busca global ─────────────────────────
export function globalSearch(db: DB, term: string): SearchResult[] {
  const q = clean(term)
  if (!q || q.length < 2) return []
  const qd = onlyDigits(q)
  const out: SearchResult[] = []
  const like = { q, qd: qd.length >= 3 ? qd : '§§' }
  for (const c of all<{ id: number; nome: string; documento: string | null }>(db, "SELECT id, nome, documento FROM clients WHERE nome LIKE '%'||:q||'%' COLLATE NOCASE OR documento LIKE '%'||:qd||'%' LIMIT 8", like))
    out.push({ tipo: 'cliente', id: c.id, titulo: c.nome, detalhe: c.documento, client_id: c.id })
  for (const p of all<{ id: number; numero_cnj: string; titulo: string | null; tribunal: string | null }>(
    db,
    "SELECT id, numero_cnj, titulo, tribunal FROM processes WHERE numero_cnj LIKE '%'||:qd||'%' OR titulo LIKE '%'||:q||'%' COLLATE NOCASE OR parte_contraria LIKE '%'||:q||'%' COLLATE NOCASE LIMIT 8",
    like
  ))
    out.push({ tipo: 'processo', id: p.id, titulo: p.numero_cnj, detalhe: [p.tribunal, p.titulo].filter(Boolean).join(' — ') || null, process_id: p.id })
  for (const d of all<{ id: number; titulo: string; data_vencimento: string; process_id: number }>(db, "SELECT id, titulo, data_vencimento, process_id FROM deadlines WHERE titulo LIKE '%'||:q||'%' COLLATE NOCASE LIMIT 6", like))
    out.push({ tipo: 'prazo', id: d.id, titulo: d.titulo, detalhe: d.data_vencimento, process_id: d.process_id })
  for (const t of all<{ id: number; titulo: string; status: string }>(db, "SELECT id, titulo, status FROM tasks WHERE titulo LIKE '%'||:q||'%' COLLATE NOCASE LIMIT 6", like))
    out.push({ tipo: 'tarefa', id: t.id, titulo: t.titulo, detalhe: t.status })
  for (const e of all<{ id: number; titulo: string; inicio: string }>(db, "SELECT id, titulo, inicio FROM events WHERE titulo LIKE '%'||:q||'%' COLLATE NOCASE LIMIT 6", like))
    out.push({ tipo: 'evento', id: e.id, titulo: e.titulo, detalhe: e.inicio })
  for (const d of all<{ id: number; titulo: string; arquivo_nome: string }>(db, "SELECT id, titulo, arquivo_nome FROM documents WHERE titulo LIKE '%'||:q||'%' COLLATE NOCASE OR arquivo_nome LIKE '%'||:q||'%' COLLATE NOCASE LIMIT 6", like))
    out.push({ tipo: 'documento', id: d.id, titulo: d.titulo, detalhe: d.arquivo_nome })
  return out
}

// ───────────────────────── Dashboard ─────────────────────────
export function dashboard(db: DB): DashboardData {
  const today = todayLocal()
  const in7 = addDays(today, 7)
  const n = (sql: string, p: Record<string, unknown> = {}) => get<{ n: number }>(db, sql, p)!.n
  const counts = {
    clientes: n('SELECT COUNT(*) n FROM clients WHERE arquivado = 0'),
    processos_ativos: n("SELECT COUNT(*) n FROM processes WHERE status = 'ativo'"),
    prazos_pendentes: n("SELECT COUNT(*) n FROM deadlines WHERE status = 'pendente'"),
    prazos_vencidos: n("SELECT COUNT(*) n FROM deadlines WHERE status = 'pendente' AND data_vencimento < :t", { t: today }),
    prazos_nao_confirmados: n("SELECT COUNT(*) n FROM deadlines WHERE status = 'pendente' AND vencimento_confirmado = 0"),
    prazos_7dias: n("SELECT COUNT(*) n FROM deadlines WHERE status = 'pendente' AND data_vencimento BETWEEN :t AND :t7", { t: today, t7: in7 }),
    tarefas_abertas: n("SELECT COUNT(*) n FROM tasks WHERE status IN ('aberta','em_andamento')"),
    tarefas_atrasadas: n("SELECT COUNT(*) n FROM tasks WHERE status IN ('aberta','em_andamento') AND data_limite < :t", { t: today }),
    eventos_hoje: n('SELECT COUNT(*) n FROM events WHERE substr(inicio,1,10) = :t', { t: today }),
    alertas_nao_lidos: n('SELECT COUNT(*) n FROM alerts WHERE lido = 0'),
    publicacoes_novas: n("SELECT COUNT(*) n FROM publications WHERE status = 'nova'")
  }
  const proximosPrazos: Deadline[] = listDeadlines(db, { status: 'pendente' }).slice(0, 8)
  const tarefas: Task[] = listTasks(db, { abertas: true }).slice(0, 8)
  const eventosHoje: AgendaEvent[] = listEvents(db, { de: today, ate: today })
  const movimentosRecentes = all<Movement & { numero_cnj: string; processo_titulo: string | null }>(
    db,
    `SELECT m.*, p.numero_cnj, p.titulo AS processo_titulo FROM movements m JOIN processes p ON p.id = m.process_id
     ORDER BY m.created_at DESC, m.data DESC LIMIT 8`
  )
  return { counts, proximosPrazos, tarefas, eventosHoje, movimentosRecentes, ultimoBackup: getSetting<string | null>(db, 'ultimoBackup', null) }
}

// ───────────────────────── Auditoria da rotina ─────────────────────────
export function routineAudit(db: DB, staleDays?: number) {
  const input: AuditInput = {
    today: todayLocal(),
    staleDays: staleDays ?? getSetting(db, 'auditoria.diasDesatualizado', 30),
    deadlines: all(db, `SELECT d.id, d.titulo, p.numero_cnj, d.process_id, d.data_vencimento, d.vencimento_confirmado, d.status, d.responsavel, d.evidencia_conclusao
                        FROM deadlines d JOIN processes p ON p.id = d.process_id WHERE d.status IN ('pendente','cumprido')`),
    tasks: all(db, 'SELECT id, titulo, data_limite, status, responsavel FROM tasks'),
    processes: all(db, `SELECT p.id, p.numero_cnj, p.titulo, p.status, p.sync_status, p.sync_message, p.last_sync_at, p.updated_at, p.client_id,
                          (SELECT COUNT(*) FROM deadlines d WHERE d.process_id = p.id AND d.status = 'pendente')
                          + (SELECT COUNT(*) FROM tasks t WHERE t.process_id = p.id AND t.status IN ('aberta','em_andamento'))
                          + (SELECT COUNT(*) FROM events e WHERE e.process_id = p.id AND substr(e.inicio,1,10) >= :t) AS pendencias
                        FROM processes p`, { t: todayLocal() }),
    movements: all(db, `SELECT m.id, m.process_id, p.numero_cnj, m.data, m.descricao, m.relevante, m.analisada
                        FROM movements m JOIN processes p ON p.id = m.process_id WHERE m.relevante = 1 AND m.analisada = 0`),
    lastBackup: getSetting<string | null>(db, 'ultimoBackup', null)
  }
  return { geradoEm: new Date().toISOString(), ...auditarRotina(input) }
}
