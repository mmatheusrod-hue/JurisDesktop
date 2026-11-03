// Banco local SQLite (módulo nativo node:sqlite do Node/Electron — sem dependências nativas externas).
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'

export type DB = DatabaseSync
export type Params = Record<string, unknown>

export const APP_DB_ID = 'juris-desktop'

const MIGRATIONS: string[] = [
  // v1 — esquema inicial
  `
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    oab_numero TEXT NOT NULL,
    oab_uf TEXT NOT NULL,
    nome TEXT, escritorio TEXT, email TEXT, cidade TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE secrets (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);

  CREATE TABLE clients (
    id INTEGER PRIMARY KEY,
    tipo TEXT NOT NULL DEFAULT 'PF' CHECK (tipo IN ('PF','PJ')),
    nome TEXT NOT NULL,
    documento TEXT, email TEXT, telefone TEXT, endereco TEXT, observacoes TEXT,
    arquivado INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX ux_clients_documento ON clients(documento) WHERE documento IS NOT NULL AND documento <> '';
  CREATE INDEX ix_clients_nome ON clients(nome COLLATE NOCASE);

  CREATE TABLE processes (
    id INTEGER PRIMARY KEY,
    numero_cnj TEXT NOT NULL UNIQUE,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    titulo TEXT, polo TEXT, parte_contraria TEXT,
    tribunal TEXT, segmento TEXT, orgao_julgador TEXT, classe TEXT, assuntos TEXT,
    valor_causa REAL,
    status TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','suspenso','arquivado','encerrado')),
    observacoes TEXT,
    fonte TEXT NOT NULL DEFAULT 'manual',
    sync_status TEXT NOT NULL DEFAULT 'nunca',
    sync_message TEXT, last_sync_at TEXT, last_source_update TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX ix_processes_client ON processes(client_id);

  CREATE TABLE movements (
    id INTEGER PRIMARY KEY,
    process_id INTEGER NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    descricao TEXT NOT NULL,
    codigo INTEGER, complemento TEXT,
    fonte TEXT NOT NULL DEFAULT 'manual',
    hash TEXT NOT NULL,
    relevante INTEGER NOT NULL DEFAULT 0,
    analisada INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE (process_id, hash)
  );
  CREATE INDEX ix_movements_process ON movements(process_id, data);

  CREATE TABLE deadlines (
    id INTEGER PRIMARY KEY,
    process_id INTEGER NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
    movement_id INTEGER REFERENCES movements(id) ON DELETE SET NULL,
    titulo TEXT NOT NULL,
    ato_origem TEXT,
    tipo TEXT NOT NULL,
    data_ciencia TEXT,
    prazo_dias INTEGER,
    contagem TEXT,
    data_vencimento TEXT NOT NULL,
    regra TEXT, memoria TEXT,
    vencimento_confirmado INTEGER NOT NULL DEFAULT 0,
    confirmado_em TEXT, fonte_confirmacao TEXT,
    responsavel TEXT,
    prioridade TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','cumprido','cancelado')),
    cumprido_em TEXT, evidencia_conclusao TEXT,
    observacoes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX ix_deadlines_due ON deadlines(status, data_vencimento);
  CREATE INDEX ix_deadlines_process ON deadlines(process_id);

  CREATE TABLE deadline_history (
    id INTEGER PRIMARY KEY,
    deadline_id INTEGER NOT NULL REFERENCES deadlines(id) ON DELETE CASCADE,
    at TEXT NOT NULL, acao TEXT NOT NULL, detalhes TEXT
  );

  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL, descricao TEXT,
    process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    responsavel TEXT, data_limite TEXT,
    prioridade TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_andamento','concluida','cancelada')),
    concluida_em TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );

  CREATE TABLE events (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'compromisso',
    inicio TEXT NOT NULL, fim TEXT,
    dia_inteiro INTEGER NOT NULL DEFAULT 0,
    local TEXT,
    process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    descricao TEXT,
    lembrete_min INTEGER DEFAULT 60,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX ix_events_inicio ON events(inicio);

  CREATE TABLE documents (
    id INTEGER PRIMARY KEY,
    titulo TEXT NOT NULL, categoria TEXT,
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
    arquivo_nome TEXT NOT NULL, tamanho INTEGER NOT NULL, sha256 TEXT NOT NULL, mime TEXT,
    origem TEXT NOT NULL DEFAULT 'importado',
    observacoes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE document_blobs (
    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
    data BLOB NOT NULL
  );

  CREATE TABLE templates (
    id INTEGER PRIMARY KEY,
    nome TEXT NOT NULL UNIQUE, categoria TEXT, conteudo TEXT NOT NULL,
    builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );

  CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    chave TEXT NOT NULL UNIQUE,
    ref_tipo TEXT NOT NULL, ref_id INTEGER,
    nivel TEXT NOT NULL, titulo TEXT NOT NULL, mensagem TEXT NOT NULL,
    created_at TEXT NOT NULL,
    lido INTEGER NOT NULL DEFAULT 0, lido_em TEXT,
    notificado INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    at TEXT NOT NULL, entidade TEXT NOT NULL, entidade_id INTEGER, acao TEXT NOT NULL, resumo TEXT
  );
  CREATE INDEX ix_audit_at ON audit_log(at);

  CREATE TABLE sync_log (
    id INTEGER PRIMARY KEY,
    process_id INTEGER REFERENCES processes(id) ON DELETE CASCADE,
    at TEXT NOT NULL, fonte TEXT NOT NULL, status TEXT NOT NULL, mensagem TEXT
  );

  CREATE TABLE index_values (
    serie TEXT NOT NULL, mes TEXT NOT NULL, valor REAL NOT NULL, fonte TEXT NOT NULL, obtido_em TEXT NOT NULL,
    PRIMARY KEY (serie, mes)
  );

  CREATE TABLE calendar_days (
    id INTEGER PRIMARY KEY,
    data TEXT NOT NULL, nome TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'local',
    abrangencia TEXT, fonte TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (data, nome)
  );
  CREATE TABLE suspensions (
    id INTEGER PRIMARY KEY,
    data_inicio TEXT NOT NULL, data_fim TEXT NOT NULL, descricao TEXT NOT NULL,
    abrangencia TEXT, fonte TEXT, created_at TEXT NOT NULL
  );

  CREATE TABLE publications (
    id INTEGER PRIMARY KEY,
    external_id TEXT NOT NULL UNIQUE,
    data_disponibilizacao TEXT NOT NULL,
    tribunal TEXT, numero_cnj TEXT, tipo TEXT, orgao TEXT,
    texto TEXT NOT NULL, link TEXT,
    process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'nova',
    fonte TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_publications_data ON publications(data_disponibilizacao);
  `,
  // v2 — descoberta de processos pela OAB (somente tabelas novas; nada da v1 é alterado)
  `
  CREATE TABLE discovery_runs (
    id INTEGER PRIMARY KEY,
    oab_numero TEXT NOT NULL, oab_uf TEXT NOT NULL,
    de TEXT NOT NULL, ate TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'executando',
    fontes TEXT NOT NULL,
    dias_total INTEGER NOT NULL DEFAULT 0, dias_ok INTEGER NOT NULL DEFAULT 0, dias_falha INTEGER NOT NULL DEFAULT 0,
    comunicacoes INTEGER NOT NULL DEFAULT 0,
    encontrados INTEGER NOT NULL DEFAULT 0, novos INTEGER NOT NULL DEFAULT 0, existentes INTEGER NOT NULL DEFAULT 0,
    mensagem TEXT,
    started_at TEXT NOT NULL, finished_at TEXT
  );
  CREATE TABLE discovery_days (
    run_id INTEGER NOT NULL REFERENCES discovery_runs(id) ON DELETE CASCADE,
    fonte TEXT NOT NULL, dia TEXT NOT NULL,
    status TEXT NOT NULL, itens INTEGER NOT NULL DEFAULT 0, mensagem TEXT, at TEXT NOT NULL,
    PRIMARY KEY (run_id, fonte, dia)
  );
  CREATE TABLE discovered_processes (
    id INTEGER PRIMARY KEY,
    numero_cnj TEXT NOT NULL UNIQUE,
    tribunal TEXT, orgao TEXT, classe TEXT,
    primeira_data TEXT, ultima_data TEXT,
    ocorrencias INTEGER NOT NULL DEFAULT 0,
    fontes TEXT NOT NULL,
    ultimo_tipo TEXT,
    status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','importado','ignorado')),
    process_id INTEGER REFERENCES processes(id) ON DELETE SET NULL,
    run_id INTEGER REFERENCES discovery_runs(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE INDEX ix_discovered_status ON discovered_processes(status, ultima_data);
  `,
  // v3 — importação da pasta do escritório: referência à pasta do cliente (arquivos NÃO são copiados) e histórico
  `
  ALTER TABLE clients ADD COLUMN pasta TEXT;
  CREATE TABLE importacoes (
    id INTEGER PRIMARY KEY,
    raiz TEXT NOT NULL,
    resumo TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  `,
  // v4 — intimações por e-mail (somente tabelas novas). A senha fica na tabela secrets, cifrada pelo sistema operacional.
  `
  CREATE TABLE email_accounts (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    host TEXT NOT NULL,
    porta INTEGER NOT NULL DEFAULT 993,
    usuario TEXT NOT NULL,
    dono TEXT NOT NULL DEFAULT '',
    ativo INTEGER NOT NULL DEFAULT 1,
    remetentes TEXT NOT NULL,
    dias_iniciais INTEGER NOT NULL DEFAULT 30,
    uid_validity TEXT,
    ultimo_uid INTEGER NOT NULL DEFAULT 0,
    ultima_verificacao TEXT,
    ultimo_status TEXT,
    ultima_mensagem TEXT,
    total_avisos INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (email, dono)
  );
  CREATE TABLE email_mensagens (
    account_id INTEGER NOT NULL REFERENCES email_accounts(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL,
    uid INTEGER,
    data TEXT,
    remetente TEXT,
    assunto TEXT,
    publicacoes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (account_id, message_id)
  );
  `
]

export function openDatabase(file: string): DB {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;')
  backupBeforeMigration(db, file)
  migrate(db)
  return db
}

/** Antes de migrar um banco existente para uma versão nova de esquema, guarda uma cópia íntegra. */
function backupBeforeMigration(db: DB, file: string) {
  const v = schemaVersion(db)
  if (v === 0 || v >= MIGRATIONS.length || file === ':memory:') return
  const dir = join(dirname(file), 'backups')
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  db.prepare('VACUUM INTO ?').run(join(dir, `pre-migracao-v${v}-para-v${MIGRATIONS.length}-${stamp}.jdbackup`))
}

export function schemaVersion(db: DB): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  return row.user_version
}

export function migrate(db: DB): void {
  let v = schemaVersion(db)
  while (v < MIGRATIONS.length) {
    const sql = MIGRATIONS[v]
    tx(db, () => {
      db.exec(sql)
      db.exec(`PRAGMA user_version = ${v + 1}`)
      if (v === 0) {
        db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES ('app', ?)").run(APP_DB_ID)
        db.prepare("INSERT OR REPLACE INTO meta(key, value) VALUES ('created_at', ?)").run(nowIso())
      }
    })
    v++
  }
}

export function integrityCheck(db: DB): string {
  const rows = db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]
  return rows.map((r) => r.integrity_check).join('; ')
}

const txDepth = new WeakMap<DB, number>()

/** Transação reentrante: chamadas aninhadas participam da transação externa. */
export function tx<T>(db: DB, fn: () => T): T {
  const depth = txDepth.get(db) ?? 0
  if (depth > 0) {
    txDepth.set(db, depth + 1)
    try {
      return fn()
    } finally {
      txDepth.set(db, depth)
    }
  }
  db.exec('BEGIN IMMEDIATE')
  txDepth.set(db, 1)
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    try {
      db.exec('ROLLBACK')
    } catch {
      /* já revertido */
    }
    throw e
  } finally {
    txDepth.set(db, 0)
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}

const paramCache = new Map<string, string[]>()
function paramNames(sql: string): string[] {
  let names = paramCache.get(sql)
  if (!names) {
    // Remove literais de string antes de procurar :nome / $nome / @nome.
    const clean = sql.replace(/'(?:[^']|'')*'/g, "''")
    names = [...new Set([...clean.matchAll(/[:$@]([A-Za-z_]\w*)/g)].map((m) => m[1]))]
    paramCache.set(sql, names)
  }
  return names
}

/**
 * Prepara parâmetros nomeados: mantém só os usados no SQL (node:sqlite rejeita chaves extras),
 * converte undefined → null e booleanos → 0/1.
 */
export function bind(sql: string, p: Params): Record<string, any> {
  const out: Record<string, any> = {}
  for (const k of paramNames(sql)) {
    const v = p[k]
    if (v === undefined) out[k] = null
    else if (typeof v === 'boolean') out[k] = v ? 1 : 0
    else out[k] = v
  }
  return out
}

export function all<T>(db: DB, sql: string, p: Params = {}): T[] {
  return (db.prepare(sql).all(bind(sql, p)) as any[]).map((r) => ({ ...r })) as T[]
}

export function get<T>(db: DB, sql: string, p: Params = {}): T | undefined {
  const r = db.prepare(sql).get(bind(sql, p)) as any
  return r ? ({ ...r } as T) : undefined
}

export function run(db: DB, sql: string, p: Params = {}): { changes: number; id: number } {
  const r = db.prepare(sql).run(bind(sql, p))
  return { changes: Number(r.changes), id: Number(r.lastInsertRowid) }
}

export class AppError extends Error {
  constructor(public code: string, message: string, public details?: unknown) {
    super(message)
  }
}
