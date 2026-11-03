// Banco do control plane (Fase 2: SQLite via node:sqlite; Fase 5: Postgres dedicado com RLS).
// Toda tabela de escritório tem tenant_id NOT NULL; o repositório só aceita o tenant da sessão.
import { DatabaseSync } from 'node:sqlite'
import { tx } from '../main/db'

export type CPDB = DatabaseSync

const CP_MIGRATIONS: string[] = [
  `
  CREATE TABLE users(
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    nome TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    email_verified_at TEXT,
    mfa_secret_enc TEXT,
    mfa_enabled INTEGER NOT NULL DEFAULT 0,
    failed_logins INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE email_codes(
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_email_codes ON email_codes(email, purpose);
  CREATE TABLE sessions(
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    token_hash TEXT NOT NULL UNIQUE,
    active_tenant_id TEXT,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    idle_expires_at TEXT NOT NULL,
    revoked_at TEXT,
    ip TEXT
  );
  CREATE INDEX ix_sessions_user ON sessions(user_id);
  CREATE TABLE tenants(
    id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    cnpj TEXT,
    oab_numero TEXT,
    oab_uf TEXT,
    termos_versao TEXT NOT NULL,
    termos_aceitos_em TEXT NOT NULL,
    exige_mfa INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE memberships(
    id INTEGER PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    user_id TEXT NOT NULL REFERENCES users(id),
    papel TEXT NOT NULL,
    created_at TEXT NOT NULL,
    removed_at TEXT,
    UNIQUE(tenant_id, user_id)
  );
  CREATE INDEX ix_memberships_user ON memberships(user_id);
  CREATE TABLE invites(
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    email TEXT NOT NULL,
    papel TEXT NOT NULL,
    code_hash TEXT NOT NULL UNIQUE,
    invited_by TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    accepted_at TEXT,
    revoked_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_invites_tenant ON invites(tenant_id);
  CREATE TABLE provider_connections(
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    provider TEXT NOT NULL,
    owner_user_id TEXT NOT NULL DEFAULT '',
    secret_enc TEXT,
    key_hint TEXT,
    estado TEXT NOT NULL,
    conta TEXT,
    escopos TEXT,
    expira_em TEXT,
    ultimo_teste_em TEXT,
    ultimo_teste_ok INTEGER,
    ultimo_teste_msg TEXT,
    conectado_por TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(tenant_id, provider, owner_user_id)
  );
  CREATE TABLE oauth_states(
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    user_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    state_hash TEXT NOT NULL UNIQUE,
    verifier_enc TEXT NOT NULL,
    nonce TEXT NOT NULL,
    escopos TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE pairings(
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    user_id TEXT NOT NULL,
    finalidade TEXT NOT NULL,
    nonce_hash TEXT NOT NULL,
    estado TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    approved_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_pairings_tenant ON pairings(tenant_id);
  CREATE TABLE ai_settings(
    tenant_id TEXT PRIMARY KEY REFERENCES tenants(id),
    claude_ativo INTEGER NOT NULL DEFAULT 0,
    openai_ativo INTEGER NOT NULL DEFAULT 0,
    primario TEXT,
    revisor TEXT,
    usar_ambos INTEGER NOT NULL DEFAULT 0,
    consentimento_segundo INTEGER NOT NULL DEFAULT 0,
    orcamento_mensal_brl REAL,
    bloquear_no_teto INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE usage_ledger(
    id INTEGER PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES tenants(id),
    provider TEXT NOT NULL,
    tarefa TEXT NOT NULL,
    modelo TEXT,
    tokens_entrada INTEGER,
    tokens_saida INTEGER,
    custo_brl REAL NOT NULL DEFAULT 0,
    ator TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_usage_tenant ON usage_ledger(tenant_id, created_at);
  CREATE TABLE audit_events(
    id INTEGER PRIMARY KEY,
    tenant_id TEXT,
    user_id TEXT,
    acao TEXT NOT NULL,
    alvo TEXT,
    resultado TEXT NOT NULL,
    ip TEXT,
    detalhes TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX ix_audit_tenant ON audit_events(tenant_id, id);
  `
]

export function openControlPlaneDb(file: string): CPDB {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA secure_delete = ON;')
  let v = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
  while (v < CP_MIGRATIONS.length) {
    const sql = CP_MIGRATIONS[v]
    tx(db, () => {
      db.exec(sql)
      db.exec(`PRAGMA user_version = ${v + 1}`)
    })
    v++
  }
  return db
}

export function cpSchemaVersion(db: CPDB): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
}
