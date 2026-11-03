// Tipos compartilhados entre os módulos do control plane.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Papel, Permissao } from './rbac'

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

export interface UserRow {
  id: string
  email: string
  nome: string
  password_hash: string
  email_verified_at: string | null
  mfa_secret_enc: string | null
  mfa_enabled: number
  failed_logins: number
  locked_until: string | null
}

export interface SessionRow {
  id: string
  user_id: string
  active_tenant_id: string | null
  expires_at: string
  idle_expires_at: string
  last_seen_at: string
}

export interface Ctx {
  req: IncomingMessage
  res: ServerResponse
  url: URL
  ip: string
  params: Record<string, string>
  body: any
  /** Corpo bruto (necessário para conferir assinaturas de webhook). */
  raw: Buffer
  session?: SessionRow
  user?: UserRow
  tenantId?: string
  papel?: Papel
}

export type Acesso = 'publico' | 'conta' | 'escritorio'

export interface RouteDef {
  method: string
  path: string
  acesso: Acesso
  perm?: Permissao
  html?: boolean
  status?: number
  limiteCorpo?: number
  h: (c: Ctx) => unknown | Promise<unknown>
}

export interface AuditEntry {
  tenantId?: string | null
  userId?: string | null
  acao: string
  alvo?: string | null
  resultado: 'ok' | 'negado' | 'falha'
  ip?: string
  detalhes?: Record<string, unknown>
}
