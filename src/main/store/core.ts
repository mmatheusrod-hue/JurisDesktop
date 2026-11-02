import { createHash } from 'node:crypto'
import { type DB, all, get, run, tx, nowIso, AppError } from '../db'
import type { Client, ClientInput, Process, ProcessInput, Movement, Profile, AuditEntry } from '../../shared/types'
import { onlyDigits, isValidCnj, tribunalFromCnj, formatCnj } from '../../shared/cnj'
import { isValidCPF, isValidCNPJ, normalizeOab, isValidUF, isValidEmail } from '../../shared/validators'
import { pareceRelevante } from '../../shared/sugestoes'
import type { ProcessImportRow } from '../../shared/csv'

// ───────────────────────── Auditoria (registro de alterações) ─────────────────────────
export function audit(db: DB, entidade: string, entidadeId: number | null, acao: string, resumo?: string) {
  run(db, 'INSERT INTO audit_log(at, entidade, entidade_id, acao, resumo) VALUES (:at,:e,:id,:a,:r)', {
    at: nowIso(),
    e: entidade,
    id: entidadeId,
    a: acao,
    r: resumo ?? null
  })
}

export function listAudit(db: DB, limit = 200): AuditEntry[] {
  return all<AuditEntry>(db, 'SELECT * FROM audit_log ORDER BY id DESC LIMIT :limit', { limit })
}

// ───────────────────────── Configurações ─────────────────────────
export function getSetting<T>(db: DB, key: string, fallback: T): T {
  const r = get<{ value: string }>(db, 'SELECT value FROM settings WHERE key = :key', { key })
  if (!r) return fallback
  try {
    return JSON.parse(r.value) as T
  } catch {
    return fallback
  }
}

export function setSetting(db: DB, key: string, value: unknown) {
  run(db, 'INSERT INTO settings(key, value) VALUES (:key, :value) ON CONFLICT(key) DO UPDATE SET value = excluded.value', {
    key,
    value: JSON.stringify(value)
  })
}

// ───────────────────────── Perfil (identificação local pela OAB — não é autenticação) ─────────────────────────
export function getProfile(db: DB): Profile | null {
  return get<Profile>(db, 'SELECT oab_numero, oab_uf, nome, escritorio, email, cidade, created_at, updated_at FROM profile WHERE id = 1') ?? null
}

export function saveProfile(db: DB, input: { oab_numero: string; oab_uf: string; nome?: string | null; escritorio?: string | null; email?: string | null; cidade?: string | null }): Profile {
  const oab = normalizeOab(input.oab_numero)
  if (!oab) throw new AppError('OAB_INVALIDA', 'Informe um número de inscrição na OAB válido (somente dígitos, com letra opcional ao final).')
  const uf = (input.oab_uf ?? '').toUpperCase()
  if (!isValidUF(uf)) throw new AppError('UF_INVALIDA', 'Selecione a UF da seccional da OAB.')
  if (input.email && !isValidEmail(input.email)) throw new AppError('EMAIL_INVALIDO', 'E-mail inválido.')
  const now = nowIso()
  const existing = getProfile(db)
  if (existing) {
    run(db, 'UPDATE profile SET oab_numero=:oab, oab_uf=:uf, nome=:nome, escritorio=:esc, email=:email, cidade=:cidade, updated_at=:now WHERE id=1', {
      oab, uf, nome: clean(input.nome), esc: clean(input.escritorio), email: clean(input.email), cidade: clean(input.cidade), now
    })
    audit(db, 'perfil', 1, 'atualizado', `OAB ${oab}/${uf}`)
  } else {
    run(db, 'INSERT INTO profile(id, oab_numero, oab_uf, nome, escritorio, email, cidade, created_at, updated_at) VALUES (1,:oab,:uf,:nome,:esc,:email,:cidade,:now,:now)', {
      oab, uf, nome: clean(input.nome), esc: clean(input.escritorio), email: clean(input.email), cidade: clean(input.cidade), now
    })
    audit(db, 'perfil', 1, 'criado', `OAB ${oab}/${uf}`)
  }
  return getProfile(db)!
}

export function clean(v: string | null | undefined): string | null {
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  return s === '' ? null : s
}

// ───────────────────────── Clientes ─────────────────────────
function normalizeClient(input: ClientInput) {
  const nome = clean(input.nome)
  if (!nome) throw new AppError('NOME_OBRIGATORIO', 'Informe o nome do cliente.')
  const tipo = input.tipo === 'PJ' ? 'PJ' : 'PF'
  let documento = clean(input.documento)
  if (documento) {
    const d = onlyDigits(documento)
    if (d.length === 11) {
      if (!isValidCPF(d)) throw new AppError('DOC_INVALIDO', 'CPF inválido (dígitos verificadores não conferem).')
    } else if (d.length === 14) {
      if (!isValidCNPJ(d)) throw new AppError('DOC_INVALIDO', 'CNPJ inválido (dígitos verificadores não conferem).')
    } else throw new AppError('DOC_INVALIDO', 'Documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos).')
    documento = d
  }
  const email = clean(input.email)
  if (email && !isValidEmail(email)) throw new AppError('EMAIL_INVALIDO', 'E-mail inválido.')
  return {
    tipo,
    nome,
    documento,
    email,
    telefone: clean(input.telefone),
    endereco: clean(input.endereco),
    observacoes: clean(input.observacoes),
    arquivado: input.arquivado ? 1 : 0
  }
}

export function listClients(db: DB, f: { q?: string; arquivados?: boolean } = {}): Client[] {
  const q = clean(f.q)
  return all<Client>(
    db,
    `SELECT c.*, (SELECT COUNT(*) FROM processes p WHERE p.client_id = c.id) AS processos_count
     FROM clients c
     WHERE (:arq = 1 OR c.arquivado = 0)
       AND (:q IS NULL OR c.nome LIKE '%' || :q || '%' COLLATE NOCASE OR c.documento LIKE '%' || :qd || '%' OR c.email LIKE '%' || :q || '%' COLLATE NOCASE)
     ORDER BY c.nome COLLATE NOCASE`,
    { arq: f.arquivados ? 1 : 0, q, qd: q ? onlyDigits(q) || q : null }
  )
}

export function getClient(db: DB, id: number): Client {
  const c = get<Client>(db, 'SELECT c.*, (SELECT COUNT(*) FROM processes p WHERE p.client_id = c.id) AS processos_count FROM clients c WHERE c.id = :id', { id })
  if (!c) throw new AppError('NAO_ENCONTRADO', 'Cliente não encontrado.')
  return c
}

export function createClient(db: DB, input: ClientInput): Client {
  const c = normalizeClient(input)
  if (c.documento) {
    const dup = get<{ id: number; nome: string }>(db, 'SELECT id, nome FROM clients WHERE documento = :d', { d: c.documento })
    if (dup) throw new AppError('DUPLICADO', `Já existe cliente com este documento: ${dup.nome}.`, { id: dup.id })
  }
  const now = nowIso()
  const { id } = run(
    db,
    `INSERT INTO clients(tipo, nome, documento, email, telefone, endereco, observacoes, arquivado, created_at, updated_at)
     VALUES (:tipo,:nome,:documento,:email,:telefone,:endereco,:observacoes,:arquivado,:now,:now)`,
    { ...c, now }
  )
  audit(db, 'cliente', id, 'criado', c.nome)
  return getClient(db, id)
}

export function updateClient(db: DB, id: number, input: ClientInput): Client {
  const before = getClient(db, id)
  const c = normalizeClient({ ...before, ...input } as ClientInput)
  if (c.documento) {
    const dup = get<{ id: number; nome: string }>(db, 'SELECT id, nome FROM clients WHERE documento = :d AND id <> :id', { d: c.documento, id })
    if (dup) throw new AppError('DUPLICADO', `Já existe cliente com este documento: ${dup.nome}.`, { id: dup.id })
  }
  run(
    db,
    `UPDATE clients SET tipo=:tipo, nome=:nome, documento=:documento, email=:email, telefone=:telefone, endereco=:endereco,
       observacoes=:observacoes, arquivado=:arquivado, updated_at=:now WHERE id=:id`,
    { ...c, now: nowIso(), id }
  )
  audit(db, 'cliente', id, 'atualizado', changedFields(before as any, c as any))
  return getClient(db, id)
}

export function deleteClient(db: DB, id: number): void {
  const c = getClient(db, id)
  if ((c.processos_count ?? 0) > 0)
    throw new AppError('EM_USO', 'Este cliente possui processos vinculados. Arquive o cliente ou desvincule os processos antes de excluir.')
  run(db, 'DELETE FROM clients WHERE id = :id', { id })
  audit(db, 'cliente', id, 'excluido', c.nome)
}

export function changedFields(before: Record<string, any>, after: Record<string, any>): string {
  const changed = Object.keys(after).filter((k) => k in before && (before[k] ?? null) !== (after[k] ?? null))
  return changed.length ? `Campos alterados: ${changed.join(', ')}` : 'Sem alterações'
}

// ───────────────────────── Processos ─────────────────────────
const PROCESS_SELECT = `
  SELECT p.*, c.nome AS cliente_nome,
    (SELECT COUNT(*) FROM deadlines d WHERE d.process_id = p.id AND d.status = 'pendente') AS prazos_pendentes,
    (SELECT MIN(d.data_vencimento) FROM deadlines d WHERE d.process_id = p.id AND d.status = 'pendente') AS proximo_prazo,
    (SELECT COUNT(*) FROM movements m WHERE m.process_id = p.id) AS movimentos_count
  FROM processes p LEFT JOIN clients c ON c.id = p.client_id`

export function listProcesses(db: DB, f: { q?: string; status?: string; clientId?: number; tribunal?: string; sync?: string } = {}): Process[] {
  const q = clean(f.q)
  return all<Process>(
    db,
    `${PROCESS_SELECT}
     WHERE (:status IS NULL OR p.status = :status)
       AND (:client IS NULL OR p.client_id = :client)
       AND (:tribunal IS NULL OR p.tribunal = :tribunal)
       AND (:sync IS NULL OR p.sync_status = :sync)
       AND (:q IS NULL OR p.numero_cnj LIKE '%' || :qd || '%' OR p.titulo LIKE '%' || :q || '%' COLLATE NOCASE
            OR p.parte_contraria LIKE '%' || :q || '%' COLLATE NOCASE OR c.nome LIKE '%' || :q || '%' COLLATE NOCASE
            OR p.classe LIKE '%' || :q || '%' COLLATE NOCASE)
     ORDER BY CASE WHEN proximo_prazo IS NULL THEN 1 ELSE 0 END, proximo_prazo, p.updated_at DESC`,
    { status: clean(f.status), client: f.clientId ?? null, tribunal: clean(f.tribunal), sync: clean(f.sync), q, qd: q ? onlyDigits(q) || q : null }
  )
}

export function getProcess(db: DB, id: number): Process {
  const p = get<Process>(db, `${PROCESS_SELECT} WHERE p.id = :id`, { id })
  if (!p) throw new AppError('NAO_ENCONTRADO', 'Processo não encontrado.')
  return p
}

export function findProcessByNumber(db: DB, numero: string): Process | undefined {
  return get<Process>(db, `${PROCESS_SELECT} WHERE p.numero_cnj = :n`, { n: onlyDigits(numero) })
}

export function normalizeCnjOrThrow(numero: string): string {
  const digits = onlyDigits(numero)
  if (digits.length !== 20) throw new AppError('CNJ_INVALIDO', 'O número do processo deve ter 20 dígitos no padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO).')
  if (!isValidCnj(digits)) throw new AppError('CNJ_INVALIDO', `Dígito verificador inválido para ${formatCnj(digits)}. Confira o número.`)
  return digits
}

export function createProcess(db: DB, input: ProcessInput): Process {
  const numero = normalizeCnjOrThrow(input.numero_cnj)
  const dup = findProcessByNumber(db, numero)
  if (dup) throw new AppError('DUPLICADO', `O processo ${formatCnj(numero)} já está cadastrado.`, { id: dup.id })
  if (input.client_id) getClient(db, input.client_id)
  const trib = tribunalFromCnj(numero)
  const now = nowIso()
  const { id } = run(
    db,
    `INSERT INTO processes(numero_cnj, client_id, titulo, polo, parte_contraria, tribunal, segmento, orgao_julgador, classe, assuntos,
        valor_causa, status, observacoes, fonte, sync_status, created_at, updated_at)
     VALUES (:numero,:client,:titulo,:polo,:pc,:tribunal,:segmento,:orgao,:classe,:assuntos,:valor,:status,:obs,:fonte,:sync,:now,:now)`,
    {
      numero,
      client: input.client_id ?? null,
      titulo: clean(input.titulo),
      polo: clean(input.polo),
      pc: clean(input.parte_contraria),
      tribunal: trib?.sigla ?? null,
      segmento: trib?.segmento ?? null,
      orgao: clean(input.orgao_julgador),
      classe: clean(input.classe),
      assuntos: clean(input.assuntos),
      valor: input.valor_causa ?? null,
      status: input.status ?? 'ativo',
      obs: clean(input.observacoes),
      fonte: input.fonte ?? 'manual',
      sync: trib?.datajudAlias ? 'nunca' : 'nao_suportado',
      now
    }
  )
  audit(db, 'processo', id, 'criado', formatCnj(numero))
  return getProcess(db, id)
}

export function updateProcess(db: DB, id: number, input: Partial<ProcessInput>): Process {
  const before = getProcess(db, id)
  if (input.numero_cnj && onlyDigits(input.numero_cnj) !== before.numero_cnj)
    throw new AppError('NUMERO_IMUTAVEL', 'O número do processo não pode ser alterado. Cadastre um novo processo se necessário.')
  if (input.client_id) getClient(db, input.client_id)
  const m = {
    client: input.client_id === undefined ? before.client_id : input.client_id,
    titulo: input.titulo === undefined ? before.titulo : clean(input.titulo),
    polo: input.polo === undefined ? before.polo : clean(input.polo),
    pc: input.parte_contraria === undefined ? before.parte_contraria : clean(input.parte_contraria),
    orgao: input.orgao_julgador === undefined ? before.orgao_julgador : clean(input.orgao_julgador),
    classe: input.classe === undefined ? before.classe : clean(input.classe),
    assuntos: input.assuntos === undefined ? before.assuntos : clean(input.assuntos),
    valor: input.valor_causa === undefined ? before.valor_causa : input.valor_causa,
    status: input.status ?? before.status,
    obs: input.observacoes === undefined ? before.observacoes : clean(input.observacoes)
  }
  run(
    db,
    `UPDATE processes SET client_id=:client, titulo=:titulo, polo=:polo, parte_contraria=:pc, orgao_julgador=:orgao, classe=:classe,
       assuntos=:assuntos, valor_causa=:valor, status=:status, observacoes=:obs, updated_at=:now WHERE id=:id`,
    { ...m, now: nowIso(), id }
  )
  audit(db, 'processo', id, 'atualizado', formatCnj(before.numero_cnj))
  return getProcess(db, id)
}

export function deleteProcess(db: DB, id: number): void {
  const p = getProcess(db, id)
  run(db, 'DELETE FROM processes WHERE id = :id', { id })
  audit(db, 'processo', id, 'excluido', `${formatCnj(p.numero_cnj)} (com movimentações e prazos vinculados)`)
}

export function importProcesses(db: DB, rows: ProcessImportRow[]) {
  const result = { criados: 0, duplicados: [] as string[], invalidos: [] as string[], clientesCriados: 0 }
  tx(db, () => {
    for (const r of rows) {
      let numero: string
      try {
        numero = normalizeCnjOrThrow(r.numero)
      } catch (e) {
        result.invalidos.push(`Linha ${r.linha}: ${r.numero} — ${(e as Error).message}`)
        continue
      }
      if (findProcessByNumber(db, numero)) {
        result.duplicados.push(formatCnj(numero))
        continue
      }
      let clientId: number | null = null
      const nomeCliente = clean(r.cliente)
      if (nomeCliente) {
        const c = get<{ id: number }>(db, 'SELECT id FROM clients WHERE nome = :n COLLATE NOCASE', { n: nomeCliente })
        if (c) clientId = c.id
        else {
          clientId = createClient(db, { tipo: 'PF', nome: nomeCliente }).id
          result.clientesCriados++
        }
      }
      createProcess(db, { numero_cnj: numero, client_id: clientId, titulo: r.titulo, parte_contraria: r.parte_contraria, observacoes: r.observacoes, fonte: 'importacao' })
      result.criados++
    }
  })
  return result
}

// ───────────────────────── Movimentações ─────────────────────────
export function movementHash(data: string, descricao: string, codigo: number | null, complemento: string | null): string {
  return createHash('sha1').update(`${data}|${descricao.trim().toLowerCase()}|${codigo ?? ''}|${complemento ?? ''}`).digest('hex')
}

export function listMovements(db: DB, processId: number): Movement[] {
  return all<Movement>(db, 'SELECT * FROM movements WHERE process_id = :id ORDER BY data DESC, id DESC', { id: processId })
}

export function addMovement(
  db: DB,
  processId: number,
  m: { data: string; descricao: string; codigo?: number | null; complemento?: string | null; fonte?: string }
): { id: number; inserted: boolean } {
  getProcess(db, processId)
  const descricao = clean(m.descricao)
  if (!descricao) throw new AppError('DESCRICAO_OBRIGATORIA', 'Descreva a movimentação.')
  if (!m.data) throw new AppError('DATA_OBRIGATORIA', 'Informe a data da movimentação.')
  const hash = movementHash(m.data, descricao, m.codigo ?? null, m.complemento ?? null)
  const texto = `${descricao} ${m.complemento ?? ''}`
  const r = run(
    db,
    `INSERT OR IGNORE INTO movements(process_id, data, descricao, codigo, complemento, fonte, hash, relevante, analisada, created_at)
     VALUES (:pid,:data,:descricao,:codigo,:complemento,:fonte,:hash,:relevante,0,:now)`,
    {
      pid: processId,
      data: m.data,
      descricao,
      codigo: m.codigo ?? null,
      complemento: clean(m.complemento),
      fonte: m.fonte ?? 'manual',
      hash,
      relevante: pareceRelevante(texto) ? 1 : 0,
      now: nowIso()
    }
  )
  if (r.changes === 0) {
    const ex = get<{ id: number }>(db, 'SELECT id FROM movements WHERE process_id = :pid AND hash = :hash', { pid: processId, hash })
    return { id: ex!.id, inserted: false }
  }
  run(db, 'UPDATE processes SET updated_at = :now WHERE id = :id', { now: nowIso(), id: processId })
  return { id: r.id, inserted: true }
}

export function setMovementAnalyzed(db: DB, id: number, analisada: boolean) {
  run(db, 'UPDATE movements SET analisada = :a WHERE id = :id', { a: analisada ? 1 : 0, id })
}

export function deleteMovement(db: DB, id: number) {
  const m = get<Movement>(db, 'SELECT * FROM movements WHERE id = :id', { id })
  if (!m) throw new AppError('NAO_ENCONTRADO', 'Movimentação não encontrada.')
  if (m.fonte !== 'manual') throw new AppError('ORIGEM_EXTERNA', 'Somente movimentações cadastradas manualmente podem ser excluídas.')
  run(db, 'DELETE FROM movements WHERE id = :id', { id })
  audit(db, 'movimentacao', id, 'excluida', m.descricao.slice(0, 80))
}

export interface SyncApplyInput {
  status: 'ok' | 'nao_encontrado' | 'erro' | 'indisponivel' | 'nao_suportado'
  mensagem: string
  fonte: string
  dados?: {
    classe?: string | null
    orgao_julgador?: string | null
    assuntos?: string | null
    tribunal?: string | null
    last_source_update?: string | null
    movimentos: { data: string; descricao: string; codigo: number | null; complemento: string | null }[]
  }
}

export function applySync(db: DB, processId: number, r: SyncApplyInput): { novos: number; total: number } {
  return tx(db, () => {
    let novos = 0
    const total = r.dados?.movimentos.length ?? 0
    if (r.status === 'ok' && r.dados) {
      for (const m of r.dados.movimentos) {
        if (addMovement(db, processId, { ...m, fonte: r.fonte }).inserted) novos++
      }
      run(
        db,
        `UPDATE processes SET classe = COALESCE(:classe, classe), orgao_julgador = COALESCE(:orgao, orgao_julgador),
           assuntos = COALESCE(:assuntos, assuntos), last_source_update = COALESCE(:lsu, last_source_update) WHERE id = :id`,
        { classe: r.dados.classe ?? null, orgao: r.dados.orgao_julgador ?? null, assuntos: r.dados.assuntos ?? null, lsu: r.dados.last_source_update ?? null, id: processId }
      )
    }
    const now = nowIso()
    run(db, 'UPDATE processes SET sync_status = :s, sync_message = :m, last_sync_at = :now WHERE id = :id', {
      s: r.status,
      m: r.status === 'ok' ? `${r.mensagem} ${novos} nova(s) movimentação(ões).` : r.mensagem,
      now,
      id: processId
    })
    run(db, 'INSERT INTO sync_log(process_id, at, fonte, status, mensagem) VALUES (:pid,:at,:f,:s,:m)', {
      pid: processId,
      at: now,
      f: r.fonte,
      s: r.status,
      m: r.mensagem
    })
    return { novos, total }
  })
}

export function listSyncLog(db: DB, processId: number) {
  return all<{ id: number; at: string; fonte: string; status: string; mensagem: string }>(
    db,
    'SELECT id, at, fonte, status, mensagem FROM sync_log WHERE process_id = :id ORDER BY id DESC LIMIT 50',
    { id: processId }
  )
}
