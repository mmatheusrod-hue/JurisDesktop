// Control plane do Juris Desktop (SaaS multiescritórios) — Fase 2/3, primeira fatia vertical.
// Regras centrais:
//  • o escritório (tenant) vem SEMPRE da sessão autenticada, nunca do corpo/URL enviado pelo cliente;
//  • recurso de outro escritório responde 404 (não revela existência); falta de permissão responde 403;
//  • segredos (chaves de IA, tokens Google, segredo MFA) só existem cifrados por escopo e nunca voltam ao cliente;
//  • auditoria registra ação, ator e resultado — jamais senha, token, código ou chave.
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { mkdirSync, appendFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { openControlPlaneDb, type CPDB } from './cp-db'
import { get, all, run, tx } from '../main/db'
import {
  hashPassword, verifyPassword, DUMMY_PASSWORD_HASH, randomToken, sha256, sha256b64url, randomCode6, Vault, verifyTotp, newTotpSecret, safeEqualHex
} from './crypto'
import { isPapel, pode, permissoes, type Papel, type Permissao, PAPEL_ROTULO } from './rbac'
import { isValidCNPJ, isValidEmail, isValidUF } from '../shared/validators'

export const TERMOS_VERSAO = 'v1-2026-11'

export type ProvedorChave = 'anthropic' | 'openai' | 'elevenlabs'
export const PROVEDORES_CHAVE: ProvedorChave[] = ['anthropic', 'openai', 'elevenlabs']

export interface ControlPlaneOptions {
  dataDir: string
  /** Endereço público usado em links (QR Code e retorno do OAuth). */
  publicUrl: string
  masterKey: Buffer
  ambiente?: 'desenvolvimento' | 'teste' | 'producao'
  agora?: () => number
  fetchFn?: typeof fetch
  google?: { clientId: string; clientSecret: string; authUrl?: string; tokenUrl?: string; revokeUrl?: string } | null
  /** Bases das APIs dos provedores (substituídas apenas em testes automatizados). */
  provedores?: Partial<Record<ProvedorChave, string>>
  sessao?: { inatividadeMs?: number; absolutaMs?: number }
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}

interface UserRow {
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
interface SessionRow {
  id: string
  user_id: string
  active_tenant_id: string | null
  expires_at: string
  idle_expires_at: string
  last_seen_at: string
}
interface TenantRow {
  id: string
  nome: string
  cnpj: string | null
  oab_numero: string | null
  oab_uf: string | null
  exige_mfa: number
  created_at: string
}

interface Ctx {
  req: IncomingMessage
  res: ServerResponse
  url: URL
  ip: string
  params: Record<string, string>
  body: any
  session?: SessionRow
  user?: UserRow
  tenantId?: string
  papel?: Papel
}

type Acesso = 'publico' | 'conta' | 'escritorio'
interface RouteDef {
  method: string
  path: string
  acesso: Acesso
  perm?: Permissao
  html?: boolean
  status?: number
  h: (c: Ctx) => unknown | Promise<unknown>
}

const PROVEDOR_INFO: Record<ProvedorChave | 'google' | 'whatsapp', { nome: string; base?: string }> = {
  google: { nome: 'Google (login, Agenda e Drive)' },
  anthropic: { nome: 'Claude (API oficial da Anthropic)', base: 'https://api.anthropic.com' },
  openai: { nome: 'OpenAI (API oficial)', base: 'https://api.openai.com' },
  elevenlabs: { nome: 'ElevenLabs (voz)', base: 'https://api.elevenlabs.io' },
  whatsapp: { nome: 'WhatsApp Business (Cloud API oficial)' }
}

const GOOGLE_ESCOPOS: Record<string, string[]> = {
  agenda: ['https://www.googleapis.com/auth/calendar.events'],
  drive: ['https://www.googleapis.com/auth/drive.file']
}

class Limiter {
  private hits = new Map<string, number[]>()
  constructor(private max: number, private janelaMs: number, private agora: () => number) {}
  check(key: string) {
    const t = this.agora()
    const arr = (this.hits.get(key) ?? []).filter((x) => t - x < this.janelaMs)
    if (arr.length >= this.max) throw new HttpError(429, 'MUITAS_TENTATIVAS', 'Muitas tentativas. Aguarde alguns minutos e tente de novo.')
    arr.push(t)
    this.hits.set(key, arr)
  }
}

const SEGREDO_RE = /senha|password|token|secret|segredo|chave|apikey|api_key|codigo|code|verifier/i

export function createControlPlane(opts: ControlPlaneOptions) {
  mkdirSync(opts.dataDir, { recursive: true })
  const db: CPDB = openControlPlaneDb(join(opts.dataDir, 'control-plane.db'))
  const vault = new Vault(opts.masterKey)
  const agora = opts.agora ?? (() => Date.now())
  const fetchFn = opts.fetchFn ?? fetch
  const ambiente = opts.ambiente ?? 'desenvolvimento'
  const inatividadeMs = opts.sessao?.inatividadeMs ?? 12 * 3600_000
  const absolutaMs = opts.sessao?.absolutaMs ?? 7 * 24 * 3600_000
  const iso = (ms = agora()) => new Date(ms).toISOString()
  const google = opts.google?.clientId ? opts.google : null
  const publicUrl = opts.publicUrl.replace(/\/+$/, '')

  const lim = {
    loginEmail: new Limiter(10, 15 * 60_000, agora),
    ip: new Limiter(300, 15 * 60_000, agora),
    cadastro: new Limiter(30, 60 * 60_000, agora),
    codigoEmail: new Limiter(10, 15 * 60_000, agora),
    pareamento: new Limiter(5, 5 * 60_000, agora)
  }

  // ── utilidades ──────────────────────────────────────────────────────────────
  function auditar(e: { tenantId?: string | null; userId?: string | null; acao: string; alvo?: string | null; resultado: 'ok' | 'negado' | 'falha'; ip?: string; detalhes?: Record<string, unknown> }) {
    let detalhes: string | null = null
    if (e.detalhes) {
      const limpo: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(e.detalhes)) if (!SEGREDO_RE.test(k)) limpo[k] = v
      detalhes = JSON.stringify(limpo)
    }
    run(db, 'INSERT INTO audit_events(tenant_id, user_id, acao, alvo, resultado, ip, detalhes, created_at) VALUES (:t,:u,:a,:alvo,:r,:ip,:d,:now)', {
      t: e.tenantId ?? null,
      u: e.userId ?? null,
      a: e.acao,
      alvo: e.alvo ?? null,
      r: e.resultado,
      ip: e.ip ?? null,
      d: detalhes,
      now: iso()
    })
  }

  /** Caixa de saída de DESENVOLVIMENTO: não há SMTP configurado. Em produção, o envio falha de forma explícita. */
  function enviarEmail(para: string, assunto: string, corpo: string, meta: Record<string, string> = {}) {
    if (ambiente === 'producao') throw new HttpError(503, 'EMAIL_INDISPONIVEL', 'O envio de e-mails (SMTP) ainda não foi configurado neste servidor.')
    const dir = join(opts.dataDir, 'caixa-saida-dev')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'emails.jsonl'), JSON.stringify({ em: iso(), para, assunto, corpo, ...meta }) + '\n')
  }

  function emitirCodigo(email: string, purpose: 'verify' | 'reset', ttlMs: number): string {
    const code = randomCode6()
    run(db, 'UPDATE email_codes SET used_at = :now WHERE email = :email AND purpose = :p AND used_at IS NULL', { now: iso(), email, p: purpose })
    run(db, 'INSERT INTO email_codes(email, purpose, code_hash, expires_at, created_at) VALUES (:email,:p,:h,:exp,:now)', {
      email,
      p: purpose,
      h: sha256(`${purpose}:${email}:${code}`),
      exp: iso(agora() + ttlMs),
      now: iso()
    })
    return code
  }

  function conferirCodigo(email: string, purpose: 'verify' | 'reset', code: string): boolean {
    const row = get<{ id: number; code_hash: string; attempts: number; expires_at: string }>(
      db,
      'SELECT id, code_hash, attempts, expires_at FROM email_codes WHERE email = :email AND purpose = :p AND used_at IS NULL ORDER BY id DESC LIMIT 1',
      { email, p: purpose }
    )
    if (!row || row.expires_at < iso() || row.attempts >= 5) return false
    run(db, 'UPDATE email_codes SET attempts = attempts + 1 WHERE id = :id', { id: row.id })
    const ok = typeof code === 'string' && /^\d{6}$/.test(code) && safeEqualHex(sha256(`${purpose}:${email}:${code}`), row.code_hash)
    if (ok) run(db, 'UPDATE email_codes SET used_at = :now WHERE id = :id', { now: iso(), id: row.id })
    return ok
  }

  const normEmail = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '')
  function exigirSenhaValida(s: unknown): string {
    if (typeof s !== 'string' || s.length < 10 || s.length > 200)
      throw new HttpError(400, 'SENHA_FRACA', 'A senha deve ter entre 10 e 200 caracteres. Prefira uma frase longa.')
    return s
  }
  function texto(v: unknown, campo: string, min = 1, max = 200): string {
    const s = typeof v === 'string' ? v.trim() : ''
    if (s.length < min || s.length > max) throw new HttpError(400, 'CAMPO_INVALIDO', `Campo inválido: ${campo}.`)
    return s
  }

  function userById(id: string): UserRow | undefined {
    return get<UserRow>(db, 'SELECT * FROM users WHERE id = :id', { id })
  }

  function criarSessao(userId: string, ip: string) {
    const token = randomToken(32)
    const now = agora()
    run(db, 'INSERT INTO sessions(id, user_id, token_hash, created_at, last_seen_at, expires_at, idle_expires_at, ip) VALUES (:id,:u,:h,:c,:c,:exp,:idle,:ip)', {
      id: randomUUID(),
      u: userId,
      h: sha256(token),
      c: iso(now),
      exp: iso(now + absolutaMs),
      idle: iso(now + inatividadeMs),
      ip
    })
    return { token, expiraEm: iso(now + absolutaMs) }
  }

  /** Confere e-mail + senha (+ MFA) e aplica bloqueio progressivo. Usado no login e na aprovação do QR. */
  function autenticarCredenciais(emailIn: unknown, senha: unknown, codigoMfa: unknown, ip: string): UserRow {
    const email = normEmail(emailIn)
    lim.ip.check(`ip:${ip}`)
    lim.loginEmail.check(`login:${email}`)
    const user = email ? get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email }) : undefined
    if (!user) {
      verifyPassword(typeof senha === 'string' ? senha : '', DUMMY_PASSWORD_HASH)
      auditar({ acao: 'login', resultado: 'negado', ip, detalhes: { motivo: 'credenciais' } })
      throw new HttpError(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos.')
    }
    if (user.locked_until && user.locked_until > iso())
      throw new HttpError(423, 'CONTA_BLOQUEADA', 'Muitas tentativas incorretas. A conta foi bloqueada temporariamente; tente em alguns minutos.')
    const falha = (codigo: string, msg: string): never => {
      const n = user.failed_logins + 1
      if (n >= 5) run(db, 'UPDATE users SET failed_logins = 0, locked_until = :t WHERE id = :id', { t: iso(agora() + 15 * 60_000), id: user.id })
      else run(db, 'UPDATE users SET failed_logins = :n WHERE id = :id', { n, id: user.id })
      auditar({ userId: user.id, acao: 'login', resultado: 'negado', ip, detalhes: { motivo: codigo } })
      throw new HttpError(401, codigo, msg)
    }
    if (typeof senha !== 'string' || !verifyPassword(senha, user.password_hash)) falha('CREDENCIAIS_INVALIDAS', 'E-mail ou senha incorretos.')
    if (!user.email_verified_at) throw new HttpError(403, 'EMAIL_NAO_VERIFICADO', 'Confirme o e-mail com o código enviado antes de entrar.')
    if (user.mfa_enabled) {
      if (!codigoMfa) throw new HttpError(401, 'MFA_NECESSARIO', 'Informe o código de 6 dígitos do aplicativo autenticador.')
      const segredo = vault.decrypt(`user:${user.id}`, user.mfa_secret_enc!)
      if (!verifyTotp(segredo, String(codigoMfa), agora())) falha('MFA_INVALIDO', 'Código do autenticador incorreto.')
    }
    run(db, 'UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = :id', { id: user.id })
    return user
  }

  function membership(tenantId: string, userId: string): { papel: Papel } | undefined {
    return get<{ papel: Papel }>(db, 'SELECT papel FROM memberships WHERE tenant_id = :t AND user_id = :u AND removed_at IS NULL', { t: tenantId, u: userId })
  }

  function tenantView(t: TenantRow, papel?: Papel) {
    return {
      id: t.id,
      nome: t.nome,
      cnpj: t.cnpj,
      oabNumero: t.oab_numero,
      oabUf: t.oab_uf,
      exigeMfa: !!t.exige_mfa,
      ...(papel ? { papel, papelRotulo: PAPEL_ROTULO[papel], permissoes: permissoes(papel) } : {})
    }
  }

  // ── autenticação por requisição ───────────────────────────────────────────
  function autenticar(c: Ctx) {
    lim.ip.check(`ip:${c.ip}`)
    const h = c.req.headers.authorization ?? ''
    const m = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(h)
    if (!m) throw new HttpError(401, 'NAO_AUTENTICADO', 'Faça login para continuar.')
    const s = get<SessionRow>(db, 'SELECT id, user_id, active_tenant_id, expires_at, idle_expires_at, last_seen_at FROM sessions WHERE token_hash = :h AND revoked_at IS NULL', {
      h: sha256(m[1])
    })
    if (!s) throw new HttpError(401, 'NAO_AUTENTICADO', 'Sessão inválida. Faça login novamente.')
    const now = iso()
    if (s.expires_at < now || s.idle_expires_at < now) {
      run(db, 'UPDATE sessions SET revoked_at = :now WHERE id = :id', { now, id: s.id })
      throw new HttpError(401, 'SESSAO_EXPIRADA', 'Sua sessão expirou. Faça login novamente.')
    }
    run(db, 'UPDATE sessions SET last_seen_at = :now, idle_expires_at = :idle WHERE id = :id', { now, idle: iso(agora() + inatividadeMs), id: s.id })
    const user = userById(s.user_id)
    if (!user) throw new HttpError(401, 'NAO_AUTENTICADO', 'Sessão inválida.')
    c.session = s
    c.user = user
  }

  function exigirEscritorio(c: Ctx) {
    const t = c.session!.active_tenant_id
    if (!t) throw new HttpError(403, 'ESCRITORIO_NAO_SELECIONADO', 'Escolha o escritório antes de continuar.')
    const m = membership(t, c.user!.id)
    if (!m) {
      run(db, 'UPDATE sessions SET active_tenant_id = NULL WHERE id = :id', { id: c.session!.id })
      auditar({ tenantId: t, userId: c.user!.id, acao: 'acesso.escritorio', resultado: 'negado', ip: c.ip, detalhes: { motivo: 'sem_vinculo' } })
      throw new HttpError(403, 'SEM_VINCULO', 'Você não faz mais parte deste escritório.')
    }
    const tenant = get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t })!
    if (tenant.exige_mfa && !c.user!.mfa_enabled) throw new HttpError(403, 'MFA_OBRIGATORIO', 'Este escritório exige verificação em duas etapas. Ative-a em Segurança.')
    c.tenantId = t
    c.papel = m.papel
  }

  function exigirPermissao(c: Ctx, p: Permissao) {
    if (!pode(c.papel!, p)) {
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'permissao', alvo: p, resultado: 'negado', ip: c.ip })
      throw new HttpError(403, 'SEM_PERMISSAO', 'Seu papel no escritório não permite esta ação.')
    }
  }

  // ── integrações ───────────────────────────────────────────────────────────
  interface ConnRow {
    id: string
    provider: string
    owner_user_id: string
    secret_enc: string | null
    key_hint: string | null
    estado: string
    conta: string | null
    escopos: string | null
    expira_em: string | null
    ultimo_teste_em: string | null
    ultimo_teste_ok: number | null
    ultimo_teste_msg: string | null
    conectado_por: string | null
    updated_at: string
  }

  function conexao(tenantId: string, provider: string, owner = ''): ConnRow | undefined {
    return get<ConnRow>(db, 'SELECT * FROM provider_connections WHERE tenant_id = :t AND provider = :p AND owner_user_id = :o', { t: tenantId, p: provider, o: owner })
  }

  function conexaoView(provider: keyof typeof PROVEDOR_INFO, r?: ConnRow) {
    const conectado = !!r?.secret_enc && r.estado === 'conectado'
    return {
      provider,
      nome: PROVEDOR_INFO[provider].nome,
      estado: r ? (conectado ? 'conectado' : r.estado) : 'nao_conectado',
      conectado,
      chaveFinal: conectado && r?.key_hint ? r.key_hint : null,
      conta: conectado ? r?.conta ?? null : null,
      escopos: conectado && r?.escopos ? r.escopos.split(' ') : [],
      expiraEm: conectado ? r?.expira_em ?? null : null,
      ultimoTeste: r?.ultimo_teste_em ? { em: r.ultimo_teste_em, ok: !!r.ultimo_teste_ok, mensagem: r.ultimo_teste_msg } : null,
      atualizadoEm: r?.updated_at ?? null
    }
  }

  function salvarConexao(tenantId: string, provider: string, owner: string, campos: Partial<ConnRow>, userId: string) {
    const atual = conexao(tenantId, provider, owner)
    const now = iso()
    if (!atual) {
      run(
        db,
        `INSERT INTO provider_connections(id, tenant_id, provider, owner_user_id, secret_enc, key_hint, estado, conta, escopos, expira_em, conectado_por, created_at, updated_at)
         VALUES (:id,:t,:p,:o,:s,:k,:e,:conta,:esc,:exp,:u,:now,:now)`,
        {
          id: randomUUID(),
          t: tenantId,
          p: provider,
          o: owner,
          s: campos.secret_enc ?? null,
          k: campos.key_hint ?? null,
          e: campos.estado ?? 'nao_conectado',
          conta: campos.conta ?? null,
          esc: campos.escopos ?? null,
          exp: campos.expira_em ?? null,
          u: userId,
          now
        }
      )
    } else {
      const m = { ...atual, ...campos }
      run(
        db,
        `UPDATE provider_connections SET secret_enc=:s, key_hint=:k, estado=:e, conta=:conta, escopos=:esc, expira_em=:exp, ultimo_teste_em=:te, ultimo_teste_ok=:tok, ultimo_teste_msg=:tm,
         conectado_por=:u, updated_at=:now WHERE id=:id AND tenant_id=:t`,
        {
          s: m.secret_enc,
          k: m.key_hint,
          e: m.estado,
          conta: m.conta,
          esc: m.escopos,
          exp: m.expira_em,
          te: m.ultimo_teste_em,
          tok: m.ultimo_teste_ok,
          tm: m.ultimo_teste_msg,
          u: userId,
          now,
          id: atual.id,
          t: tenantId
        }
      )
    }
    return conexao(tenantId, provider, owner)!
  }

  async function testarChave(provider: ProvedorChave, chave: string): Promise<{ ok: boolean; mensagem: string; detalhes?: Record<string, number> }> {
    const base = (opts.provedores?.[provider] ?? PROVEDOR_INFO[provider].base!).replace(/\/+$/, '')
    const req: { url: string; headers: Record<string, string> } =
      provider === 'anthropic'
        ? { url: `${base}/v1/models?limit=20`, headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01' } }
        : provider === 'openai'
          ? { url: `${base}/v1/models`, headers: { authorization: `Bearer ${chave}` } }
          : { url: `${base}/v1/voices`, headers: { 'xi-api-key': chave } }
    let r: Response
    try {
      r = await fetchFn(req.url, { headers: req.headers, signal: AbortSignal.timeout(15000) })
    } catch {
      return { ok: false, mensagem: 'Sem conexão com o provedor (rede ou tempo esgotado).' }
    }
    if (r.status === 401 || r.status === 403) return { ok: false, mensagem: `O provedor recusou a chave (HTTP ${r.status}). Confira se ela foi copiada inteira e está ativa.` }
    if (!r.ok) return { ok: false, mensagem: `O provedor respondeu HTTP ${r.status}.` }
    const j: any = await r.json().catch(() => ({}))
    if (provider === 'elevenlabs') {
      const n = Array.isArray(j?.voices) ? j.voices.length : 0
      return { ok: true, mensagem: `Conexão confirmada: ${n} voz(es) disponível(is).`, detalhes: { vozes: n } }
    }
    const n = Array.isArray(j?.data) ? j.data.length : 0
    return { ok: true, mensagem: `Conexão confirmada: ${n} modelo(s) disponível(is) para esta chave.`, detalhes: { modelos: n } }
  }

  function criarEstadoGoogle(tenantId: string, userId: string, recursos: string[]) {
    if (!google) throw new HttpError(409, 'GOOGLE_NAO_CONFIGURADO', 'O login com Google ainda não foi configurado no servidor (falta o cliente OAuth do produto no Google Cloud).')
    const escopos = ['openid', 'email', ...new Set(recursos.flatMap((r) => GOOGLE_ESCOPOS[r] ?? []))]
    const verifier = randomToken(48)
    const state = randomToken(32)
    const nonce = randomToken(16)
    const exp = iso(agora() + 10 * 60_000)
    run(db, 'INSERT INTO oauth_states(id, tenant_id, user_id, provider, state_hash, verifier_enc, nonce, escopos, expires_at, created_at) VALUES (:id,:t,:u,:p,:h,:v,:n,:e,:exp,:now)', {
      id: randomUUID(),
      t: tenantId,
      u: userId,
      p: 'google',
      h: sha256(state),
      v: vault.encrypt(`tenant:${tenantId}`, verifier),
      n: nonce,
      e: escopos.join(' '),
      exp,
      now: iso()
    })
    const u = new URL(google.authUrl ?? 'https://accounts.google.com/o/oauth2/v2/auth')
    u.searchParams.set('client_id', google.clientId)
    u.searchParams.set('redirect_uri', `${publicUrl}/v1/oauth/google/callback`)
    u.searchParams.set('response_type', 'code')
    u.searchParams.set('scope', escopos.join(' '))
    u.searchParams.set('state', state)
    u.searchParams.set('nonce', nonce)
    u.searchParams.set('code_challenge', sha256b64url(verifier))
    u.searchParams.set('code_challenge_method', 'S256')
    u.searchParams.set('access_type', 'offline')
    u.searchParams.set('include_granted_scopes', 'true')
    u.searchParams.set('prompt', 'consent')
    return { authUrl: u.toString(), expiraEm: exp, escopos }
  }

  function decodificarIdToken(idToken: string | undefined): Record<string, any> | null {
    if (!idToken) return null
    try {
      return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString('utf8'))
    } catch {
      return null
    }
  }

  // ── páginas HTML (celular e retorno do OAuth) ─────────────────────────────
  const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)
  function pagina(res: ServerResponse, status: number, titulo: string, corpo: string) {
    res.writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
    })
    res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)} — Juris Desktop</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;background:#f4f5f7;margin:0;padding:24px;color:#1f2937}main{max-width:420px;margin:auto;background:#fff;border-radius:12px;padding:24px;box-shadow:0 1px 3px #0002}h1{font-size:20px}label{display:block;margin:12px 0 4px;font-size:14px}input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-size:16px}button{margin-top:16px;width:100%;padding:12px;border:0;border-radius:8px;background:#1d4ed8;color:#fff;font-size:16px}.muted{color:#64748b;font-size:13px}</style></head>
<body><main><h1>${esc(titulo)}</h1>${corpo}</main></body></html>`)
  }

  function pairingValido(id: string, nonce: string) {
    const p = get<{ id: string; tenant_id: string; user_id: string; finalidade: string; nonce_hash: string; estado: string; expires_at: string }>(
      db,
      'SELECT * FROM pairings WHERE id = :id',
      { id }
    )
    if (!p || typeof nonce !== 'string' || !safeEqualHex(sha256(nonce), p.nonce_hash)) return { p: null, motivo: 'invalido' as const }
    if (p.estado === 'pending' && p.expires_at < iso()) {
      run(db, "UPDATE pairings SET estado = 'expired' WHERE id = :id", { id })
      return { p: null, motivo: 'expirado' as const }
    }
    if (p.estado !== 'pending') return { p: null, motivo: p.estado === 'expired' ? ('expirado' as const) : ('usado' as const) }
    return { p, motivo: null }
  }

  // ── rotas ─────────────────────────────────────────────────────────────────
  const R: RouteDef[] = []
  const rota = (method: string, path: string, acesso: Acesso, h: RouteDef['h'], extra: Partial<RouteDef> = {}) => R.push({ method, path, acesso, h, ...extra })

  rota('GET', '/health', 'publico', () => ({ status: 'ok', servico: 'juris-control-plane', ambiente, emailSimulado: ambiente !== 'producao', googleConfigurado: !!google }))

  rota(
    'POST',
    '/v1/auth/register',
    'publico',
    (c) => {
      lim.cadastro.check(`cad:${c.ip}`)
      const email = normEmail(c.body.email)
      if (!isValidEmail(email)) throw new HttpError(400, 'EMAIL_INVALIDO', 'Informe um e-mail válido.')
      const senha = exigirSenhaValida(c.body.senha)
      const nome = texto(c.body.nome, 'nome', 2, 120)
      if (c.body.aceiteTermos !== true) throw new HttpError(400, 'TERMOS_NAO_ACEITOS', 'É preciso aceitar os termos de uso e o aviso de privacidade.')
      const existente = get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email })
      if (existente) {
        if (!existente.email_verified_at) {
          const code = emitirCodigo(email, 'verify', 30 * 60_000)
          enviarEmail(email, 'Juris Desktop — confirme seu e-mail', `Seu código de verificação é ${code}. Ele vale por 30 minutos.`, { finalidade: 'verify', codigo: code })
        } else {
          enviarEmail(email, 'Juris Desktop — tentativa de cadastro', 'Alguém tentou criar uma conta com este e-mail, que já está cadastrado. Se não foi você, ignore esta mensagem.', {
            finalidade: 'aviso'
          })
        }
      } else {
        const id = randomUUID()
        run(db, 'INSERT INTO users(id, email, nome, password_hash, created_at) VALUES (:id,:email,:nome,:h,:now)', { id, email, nome, h: hashPassword(senha), now: iso() })
        const code = emitirCodigo(email, 'verify', 30 * 60_000)
        enviarEmail(email, 'Juris Desktop — confirme seu e-mail', `Seu código de verificação é ${code}. Ele vale por 30 minutos.`, { finalidade: 'verify', codigo: code })
        auditar({ userId: id, acao: 'conta.cadastro', resultado: 'ok', ip: c.ip })
      }
      return { mensagem: 'Se o e-mail puder ser usado, enviamos um código de verificação.', emailSimulado: ambiente !== 'producao' }
    },
    { status: 202 }
  )

  rota('POST', '/v1/auth/verify-email', 'publico', (c) => {
    const email = normEmail(c.body.email)
    lim.codigoEmail.check(`cod:${email}`)
    const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email })
    if (!user || user.email_verified_at || !conferirCodigo(email, 'verify', String(c.body.codigo ?? '')))
      throw new HttpError(400, 'CODIGO_INVALIDO', 'Código inválido ou expirado. Peça um novo código.')
    run(db, 'UPDATE users SET email_verified_at = :now WHERE id = :id', { now: iso(), id: user.id })
    auditar({ userId: user.id, acao: 'conta.email_verificado', resultado: 'ok', ip: c.ip })
    return { verificado: true }
  })

  rota(
    'POST',
    '/v1/auth/resend-verification',
    'publico',
    (c) => {
      const email = normEmail(c.body.email)
      lim.codigoEmail.check(`cod:${email}`)
      const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email })
      if (user && !user.email_verified_at) {
        const code = emitirCodigo(email, 'verify', 30 * 60_000)
        enviarEmail(email, 'Juris Desktop — confirme seu e-mail', `Seu código de verificação é ${code}. Ele vale por 30 minutos.`, { finalidade: 'verify', codigo: code })
      }
      return { mensagem: 'Se houver cadastro pendente, enviamos um novo código.' }
    },
    { status: 202 }
  )

  rota('POST', '/v1/auth/login', 'publico', (c) => {
    const user = autenticarCredenciais(c.body.email, c.body.senha, c.body.codigoMfa, c.ip)
    const s = criarSessao(user.id, c.ip)
    auditar({ userId: user.id, acao: 'login', resultado: 'ok', ip: c.ip })
    return { token: s.token, expiraEm: s.expiraEm }
  })

  rota(
    'POST',
    '/v1/auth/password-reset/request',
    'publico',
    (c) => {
      const email = normEmail(c.body.email)
      lim.codigoEmail.check(`cod:${email}`)
      const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email })
      if (user?.email_verified_at) {
        const code = emitirCodigo(email, 'reset', 30 * 60_000)
        enviarEmail(email, 'Juris Desktop — redefinição de senha', `Seu código para redefinir a senha é ${code}. Ele vale por 30 minutos. Se não foi você, ignore.`, {
          finalidade: 'reset',
          codigo: code
        })
        auditar({ userId: user.id, acao: 'conta.senha_reset_pedido', resultado: 'ok', ip: c.ip })
      }
      return { mensagem: 'Se o e-mail estiver cadastrado, enviamos um código.' }
    },
    { status: 202 }
  )

  rota('POST', '/v1/auth/password-reset/confirm', 'publico', (c) => {
    const email = normEmail(c.body.email)
    lim.codigoEmail.check(`cod:${email}`)
    const senha = exigirSenhaValida(c.body.novaSenha)
    const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = :email', { email })
    if (!user || !conferirCodigo(email, 'reset', String(c.body.codigo ?? ''))) throw new HttpError(400, 'CODIGO_INVALIDO', 'Código inválido ou expirado.')
    tx(db, () => {
      run(db, 'UPDATE users SET password_hash = :h, failed_logins = 0, locked_until = NULL WHERE id = :id', { h: hashPassword(senha), id: user.id })
      run(db, 'UPDATE sessions SET revoked_at = :now WHERE user_id = :id AND revoked_at IS NULL', { now: iso(), id: user.id })
    })
    auditar({ userId: user.id, acao: 'conta.senha_redefinida', resultado: 'ok', ip: c.ip, detalhes: { sessoesEncerradas: true } })
    return { redefinida: true }
  })

  rota('POST', '/v1/auth/logout', 'conta', (c) => {
    run(db, 'UPDATE sessions SET revoked_at = :now WHERE id = :id', { now: iso(), id: c.session!.id })
    auditar({ tenantId: c.session!.active_tenant_id, userId: c.user!.id, acao: 'logout', resultado: 'ok', ip: c.ip })
    return { saiu: true }
  })

  rota('GET', '/v1/me', 'conta', (c) => {
    const u = c.user!
    const escritorios = all<TenantRow & { papel: Papel }>(
      db,
      'SELECT t.*, m.papel FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = :u AND m.removed_at IS NULL ORDER BY t.nome',
      { u: u.id }
    ).map((t) => tenantView(t, t.papel))
    let ativo = c.session!.active_tenant_id ? escritorios.find((t) => t.id === c.session!.active_tenant_id) ?? null : null
    if (c.session!.active_tenant_id && !ativo) run(db, 'UPDATE sessions SET active_tenant_id = NULL WHERE id = :id', { id: c.session!.id })
    if (ativo?.exigeMfa && !u.mfa_enabled) ativo = null
    return {
      usuario: { id: u.id, nome: u.nome, email: u.email, mfaAtivo: !!u.mfa_enabled },
      escritorios,
      escritorioAtivo: ativo,
      sessaoExpiraEm: c.session!.expires_at
    }
  })

  rota('POST', '/v1/me/mfa/setup', 'conta', (c) => {
    const u = c.user!
    if (u.mfa_enabled) throw new HttpError(409, 'MFA_JA_ATIVO', 'A verificação em duas etapas já está ativa.')
    const segredo = newTotpSecret()
    run(db, 'UPDATE users SET mfa_secret_enc = :s WHERE id = :id', { s: vault.encrypt(`user:${u.id}`, segredo), id: u.id })
    const rotulo = encodeURIComponent(`Juris Desktop:${u.email}`)
    // O segredo do autenticador é do próprio usuário e precisa ser lido por ele uma única vez (QR ou digitação).
    return { segredo, otpauth: `otpauth://totp/${rotulo}?secret=${segredo}&issuer=${encodeURIComponent('Juris Desktop')}&digits=6&period=30` }
  })

  rota('POST', '/v1/me/mfa/enable', 'conta', (c) => {
    const u = c.user!
    if (!u.mfa_secret_enc) throw new HttpError(409, 'MFA_NAO_INICIADO', 'Gere o QR do autenticador primeiro.')
    if (!verifyTotp(vault.decrypt(`user:${u.id}`, u.mfa_secret_enc), String(c.body.codigo ?? ''), agora()))
      throw new HttpError(400, 'MFA_INVALIDO', 'Código incorreto. Confira o horário do celular e tente de novo.')
    run(db, 'UPDATE users SET mfa_enabled = 1 WHERE id = :id', { id: u.id })
    auditar({ tenantId: c.session!.active_tenant_id, userId: u.id, acao: 'conta.mfa_ativado', resultado: 'ok', ip: c.ip })
    return { mfaAtivo: true }
  })

  rota(
    'POST',
    '/v1/tenants',
    'conta',
    (c) => {
      const nome = texto(c.body.nome, 'nome do escritório', 2, 120)
      const cnpj = typeof c.body.cnpj === 'string' && c.body.cnpj.trim() ? c.body.cnpj.replace(/\D/g, '') : null
      if (cnpj && !isValidCNPJ(cnpj)) throw new HttpError(400, 'CNPJ_INVALIDO', 'CNPJ inválido.')
      const oab = typeof c.body.oabNumero === 'string' && c.body.oabNumero.trim() ? c.body.oabNumero.replace(/\D/g, '') : null
      const uf = typeof c.body.oabUf === 'string' && c.body.oabUf.trim() ? c.body.oabUf.trim().toUpperCase() : null
      if ((oab && !/^\d{1,7}$/.test(oab)) || (oab && !uf) || (uf && !isValidUF(uf))) throw new HttpError(400, 'OAB_INVALIDA', 'Informe o número da OAB e a UF corretamente.')
      if (c.body.aceiteTermos !== true || c.body.aceitePrivacidade !== true)
        throw new HttpError(400, 'TERMOS_NAO_ACEITOS', 'Aceite os termos de uso e o aviso de privacidade do escritório.')
      const id = randomUUID()
      const now = iso()
      tx(db, () => {
        run(
          db,
          'INSERT INTO tenants(id, nome, cnpj, oab_numero, oab_uf, termos_versao, termos_aceitos_em, created_by, created_at) VALUES (:id,:nome,:cnpj,:oab,:uf,:tv,:now,:u,:now)',
          { id, nome, cnpj, oab, uf, tv: TERMOS_VERSAO, now, u: c.user!.id }
        )
        run(db, "INSERT INTO memberships(tenant_id, user_id, papel, created_at) VALUES (:t,:u,'socio',:now)", { t: id, u: c.user!.id, now })
        run(db, 'INSERT INTO ai_settings(tenant_id, updated_at) VALUES (:t,:now)', { t: id, now })
        run(db, 'UPDATE sessions SET active_tenant_id = :t WHERE id = :s', { t: id, s: c.session!.id })
      })
      auditar({ tenantId: id, userId: c.user!.id, acao: 'escritorio.criado', alvo: id, resultado: 'ok', ip: c.ip, detalhes: { termos: TERMOS_VERSAO } })
      return { escritorio: tenantView(get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :id', { id })!, 'socio') }
    },
    { status: 201 }
  )

  rota('POST', '/v1/session/tenant', 'conta', (c) => {
    const t = typeof c.body.tenantId === 'string' ? c.body.tenantId : ''
    const m = t ? membership(t, c.user!.id) : undefined
    if (!m) {
      auditar({ userId: c.user!.id, acao: 'escritorio.selecionar', alvo: t || null, resultado: 'negado', ip: c.ip })
      throw new HttpError(404, 'ESCRITORIO_NAO_ENCONTRADO', 'Escritório não encontrado entre os seus vínculos.')
    }
    const tenant = get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t })!
    if (tenant.exige_mfa && !c.user!.mfa_enabled) throw new HttpError(403, 'MFA_OBRIGATORIO', 'Este escritório exige verificação em duas etapas. Ative-a antes de entrar.')
    run(db, 'UPDATE sessions SET active_tenant_id = :t WHERE id = :s', { t, s: c.session!.id })
    auditar({ tenantId: t, userId: c.user!.id, acao: 'escritorio.selecionado', resultado: 'ok', ip: c.ip })
    return { escritorio: tenantView(tenant, m.papel) }
  })

  rota('POST', '/v1/invites/accept', 'conta', (c) => {
    const code = typeof c.body.codigo === 'string' ? c.body.codigo.trim() : ''
    const inv = code
      ? get<{ id: string; tenant_id: string; email: string; papel: Papel; expires_at: string }>(
          db,
          'SELECT * FROM invites WHERE code_hash = :h AND accepted_at IS NULL AND revoked_at IS NULL',
          { h: sha256(`invite:${code}`) }
        )
      : undefined
    if (!inv || inv.expires_at < iso() || inv.email !== c.user!.email) {
      auditar({ userId: c.user!.id, acao: 'convite.aceitar', resultado: 'negado', ip: c.ip })
      throw new HttpError(404, 'CONVITE_INVALIDO', 'Convite inválido, expirado ou destinado a outro e-mail.')
    }
    tx(db, () => {
      const ja = get<{ id: number }>(db, 'SELECT id FROM memberships WHERE tenant_id = :t AND user_id = :u', { t: inv.tenant_id, u: c.user!.id })
      if (ja) run(db, 'UPDATE memberships SET papel = :p, removed_at = NULL WHERE id = :id', { p: inv.papel, id: ja.id })
      else run(db, 'INSERT INTO memberships(tenant_id, user_id, papel, created_at) VALUES (:t,:u,:p,:now)', { t: inv.tenant_id, u: c.user!.id, p: inv.papel, now: iso() })
      run(db, 'UPDATE invites SET accepted_at = :now WHERE id = :id', { now: iso(), id: inv.id })
    })
    auditar({ tenantId: inv.tenant_id, userId: c.user!.id, acao: 'convite.aceito', alvo: inv.id, resultado: 'ok', ip: c.ip, detalhes: { papel: inv.papel } })
    const t = get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t: inv.tenant_id })!
    return { escritorio: tenantView(t, inv.papel) }
  })

  // ── rotas do escritório ativo (tenant vem da sessão) ─────────────────────
  rota('GET', '/v1/tenant', 'escritorio', (c) => tenantView(get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t: c.tenantId })!, c.papel))

  rota(
    'PATCH',
    '/v1/tenant',
    'escritorio',
    (c) => {
      const t = get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t: c.tenantId })!
      const nome = c.body.nome !== undefined ? texto(c.body.nome, 'nome do escritório', 2, 120) : t.nome
      const exige = c.body.exigeMfa !== undefined ? !!c.body.exigeMfa : !!t.exige_mfa
      if (exige && !c.user!.mfa_enabled) throw new HttpError(409, 'MFA_PROPRIO_NECESSARIO', 'Ative a verificação em duas etapas na sua conta antes de exigi-la da equipe.')
      run(db, 'UPDATE tenants SET nome = :n, exige_mfa = :m WHERE id = :t', { n: nome, m: exige, t: c.tenantId })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'escritorio.alterado', resultado: 'ok', ip: c.ip, detalhes: { exigeMfa: exige } })
      return tenantView(get<TenantRow>(db, 'SELECT * FROM tenants WHERE id = :t', { t: c.tenantId })!, c.papel)
    },
    { perm: 'escritorio.gerenciar' }
  )

  rota(
    'GET',
    '/v1/tenant/members',
    'escritorio',
    (c) =>
      all<{ user_id: string; nome: string; email: string; papel: Papel; created_at: string; mfa_enabled: number }>(
        db,
        'SELECT m.user_id, u.nome, u.email, m.papel, m.created_at, u.mfa_enabled FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = :t AND m.removed_at IS NULL ORDER BY u.nome',
        { t: c.tenantId }
      ).map((m) => ({ userId: m.user_id, nome: m.nome, email: m.email, papel: m.papel, papelRotulo: PAPEL_ROTULO[m.papel], desde: m.created_at, mfaAtivo: !!m.mfa_enabled, voce: m.user_id === c.user!.id })),
    { perm: 'equipe.ver' }
  )

  function membroDoEscritorio(c: Ctx) {
    const m = get<{ id: number; user_id: string; papel: Papel }>(db, 'SELECT id, user_id, papel FROM memberships WHERE tenant_id = :t AND user_id = :u AND removed_at IS NULL', {
      t: c.tenantId,
      u: c.params.userId
    })
    if (!m) throw new HttpError(404, 'MEMBRO_NAO_ENCONTRADO', 'Membro não encontrado neste escritório.')
    return m
  }
  const totalSocios = (t: string) => get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM memberships WHERE tenant_id = :t AND papel = 'socio' AND removed_at IS NULL", { t })!.n

  rota(
    'PATCH',
    '/v1/tenant/members/:userId',
    'escritorio',
    (c) => {
      const m = membroDoEscritorio(c)
      if (!isPapel(c.body.papel)) throw new HttpError(400, 'PAPEL_INVALIDO', 'Papel inválido.')
      if (m.papel === 'socio' && c.body.papel !== 'socio' && totalSocios(c.tenantId!) <= 1)
        throw new HttpError(409, 'ULTIMO_SOCIO', 'O escritório precisa de ao menos um sócio/administrador.')
      run(db, 'UPDATE memberships SET papel = :p WHERE id = :id', { p: c.body.papel, id: m.id })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'equipe.papel_alterado', alvo: m.user_id, resultado: 'ok', ip: c.ip, detalhes: { de: m.papel, para: c.body.papel } })
      return { userId: m.user_id, papel: c.body.papel }
    },
    { perm: 'equipe.gerenciar' }
  )

  rota(
    'DELETE',
    '/v1/tenant/members/:userId',
    'escritorio',
    (c) => {
      const m = membroDoEscritorio(c)
      if (m.papel === 'socio' && totalSocios(c.tenantId!) <= 1) throw new HttpError(409, 'ULTIMO_SOCIO', 'O escritório precisa de ao menos um sócio/administrador.')
      tx(db, () => {
        run(db, 'UPDATE memberships SET removed_at = :now WHERE id = :id', { now: iso(), id: m.id })
        // Remove o contexto deste escritório de todas as sessões do usuário removido (efeito imediato).
        run(db, 'UPDATE sessions SET active_tenant_id = NULL WHERE user_id = :u AND active_tenant_id = :t', { u: m.user_id, t: c.tenantId })
      })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'equipe.removido', alvo: m.user_id, resultado: 'ok', ip: c.ip })
      return { removido: true }
    },
    { perm: 'equipe.gerenciar' }
  )

  rota(
    'POST',
    '/v1/tenant/invites',
    'escritorio',
    (c) => {
      const email = normEmail(c.body.email)
      if (!isValidEmail(email)) throw new HttpError(400, 'EMAIL_INVALIDO', 'Informe um e-mail válido.')
      if (!isPapel(c.body.papel)) throw new HttpError(400, 'PAPEL_INVALIDO', 'Papel inválido.')
      const code = randomToken(12)
      const id = randomUUID()
      const exp = iso(agora() + 7 * 24 * 3600_000)
      run(db, 'INSERT INTO invites(id, tenant_id, email, papel, code_hash, invited_by, expires_at, created_at) VALUES (:id,:t,:e,:p,:h,:u,:exp,:now)', {
        id,
        t: c.tenantId,
        e: email,
        p: c.body.papel,
        h: sha256(`invite:${code}`),
        u: c.user!.id,
        exp,
        now: iso()
      })
      const t = get<TenantRow>(db, 'SELECT nome FROM tenants WHERE id = :t', { t: c.tenantId })!
      enviarEmail(email, `Convite para o escritório ${t.nome} no Juris Desktop`, `Você foi convidado(a) como ${PAPEL_ROTULO[c.body.papel as Papel]}. Código do convite: ${code} (válido por 7 dias).`, {
        finalidade: 'invite',
        codigo: code
      })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'equipe.convite', alvo: id, resultado: 'ok', ip: c.ip, detalhes: { papel: c.body.papel } })
      return { id, email, papel: c.body.papel, expiraEm: exp, emailSimulado: ambiente !== 'producao' }
    },
    { perm: 'equipe.gerenciar', status: 201 }
  )

  rota(
    'GET',
    '/v1/tenant/invites',
    'escritorio',
    (c) =>
      all<{ id: string; email: string; papel: Papel; expires_at: string; created_at: string }>(
        db,
        'SELECT id, email, papel, expires_at, created_at FROM invites WHERE tenant_id = :t AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > :now ORDER BY created_at DESC',
        { t: c.tenantId, now: iso() }
      ).map((i) => ({ id: i.id, email: i.email, papel: i.papel, papelRotulo: PAPEL_ROTULO[i.papel], expiraEm: i.expires_at, criadoEm: i.created_at })),
    { perm: 'equipe.gerenciar' }
  )

  rota(
    'DELETE',
    '/v1/tenant/invites/:id',
    'escritorio',
    (c) => {
      const r = run(db, 'UPDATE invites SET revoked_at = :now WHERE id = :id AND tenant_id = :t AND accepted_at IS NULL AND revoked_at IS NULL', { now: iso(), id: c.params.id, t: c.tenantId })
      if (!r.changes) throw new HttpError(404, 'CONVITE_NAO_ENCONTRADO', 'Convite não encontrado neste escritório.')
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'equipe.convite_revogado', alvo: c.params.id, resultado: 'ok', ip: c.ip })
      return { revogado: true }
    },
    { perm: 'equipe.gerenciar' }
  )

  rota(
    'GET',
    '/v1/tenant/integrations',
    'escritorio',
    (c) => {
      const t = c.tenantId!
      return {
        googleConfigurado: !!google,
        publicUrl,
        alcancavelPorCelular: !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(publicUrl),
        integracoes: [
          { ...conexaoView('google', conexao(t, 'google', c.user!.id)), porUsuario: true },
          ...PROVEDORES_CHAVE.map((p) => conexaoView(p, conexao(t, p))),
          {
            ...conexaoView('whatsapp'),
            estado: 'indisponivel',
            motivo: 'Exige conta Meta Business verificada, número e WABA do próprio escritório e webhook HTTPS público (Fase 4/5). Nenhuma biblioteca não oficial é usada.'
          }
        ]
      }
    },
    { perm: 'integracoes.ver' }
  )

  function provedorChave(c: Ctx): ProvedorChave {
    const p = c.params.provider as ProvedorChave
    if (!PROVEDORES_CHAVE.includes(p)) throw new HttpError(404, 'PROVEDOR_DESCONHECIDO', 'Provedor não suportado para chave de API.')
    return p
  }

  rota(
    'POST',
    '/v1/tenant/integrations/google/start',
    'escritorio',
    (c) => {
      const recursos = Array.isArray(c.body.recursos) ? c.body.recursos.filter((r: unknown) => typeof r === 'string' && r in GOOGLE_ESCOPOS) : ['agenda']
      const r = criarEstadoGoogle(c.tenantId!, c.user!.id, recursos.length ? recursos : ['agenda'])
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'google.autorizacao_iniciada', resultado: 'ok', ip: c.ip, detalhes: { escopos: r.escopos.join(' ') } })
      return r
    },
    { perm: 'google.conectar' }
  )

  rota(
    'PUT',
    '/v1/tenant/integrations/:provider/key',
    'escritorio',
    (c) => {
      const p = provedorChave(c)
      const chave = typeof c.body.apiKey === 'string' ? c.body.apiKey.trim() : ''
      if (chave.length < 20 || chave.length > 400 || /\s/.test(chave)) throw new HttpError(400, 'CHAVE_INVALIDA', 'A chave de API parece incompleta. Copie-a novamente do console do provedor.')
      const r = salvarConexao(
        c.tenantId!,
        p,
        '',
        { secret_enc: vault.encrypt(`tenant:${c.tenantId}`, chave), key_hint: chave.slice(-4), estado: 'conectado', ultimo_teste_em: null, ultimo_teste_ok: null, ultimo_teste_msg: null },
        c.user!.id
      )
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'integracao.chave_salva', alvo: p, resultado: 'ok', ip: c.ip })
      return conexaoView(p, r)
    },
    { perm: 'integracoes.gerenciar' }
  )

  rota(
    'POST',
    '/v1/tenant/integrations/:provider/test',
    'escritorio',
    async (c) => {
      if (c.params.provider === 'google') {
        const r = conexao(c.tenantId!, 'google', c.user!.id)
        if (!r?.secret_enc || r.estado !== 'conectado') throw new HttpError(409, 'NAO_CONECTADO', 'Conecte sua conta Google primeiro.')
        if (!google) throw new HttpError(409, 'GOOGLE_NAO_CONFIGURADO', 'O cliente OAuth do Google não está configurado no servidor.')
        const tok = JSON.parse(vault.decrypt(`tenant:${c.tenantId}`, r.secret_enc))
        let ok = false
        let mensagem = ''
        try {
          const resp = await fetchFn(google.tokenUrl ?? 'https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tok.refresh_token ?? '', client_id: google.clientId, client_secret: google.clientSecret }),
            signal: AbortSignal.timeout(15000)
          })
          ok = resp.ok
          mensagem = ok ? 'Autorização do Google válida.' : `O Google recusou a autorização (HTTP ${resp.status}). Reconecte a conta.`
        } catch {
          mensagem = 'Sem conexão com o Google.'
        }
        const atual = salvarConexao(c.tenantId!, 'google', c.user!.id, { ultimo_teste_em: iso(), ultimo_teste_ok: ok ? 1 : 0, ultimo_teste_msg: mensagem }, c.user!.id)
        auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'integracao.teste', alvo: 'google', resultado: ok ? 'ok' : 'falha', ip: c.ip })
        return { ...conexaoView('google', atual), teste: { ok, mensagem } }
      }
      const p = provedorChave(c)
      if (!pode(c.papel!, 'integracoes.gerenciar')) exigirPermissao(c, 'integracoes.gerenciar')
      const r = conexao(c.tenantId!, p)
      if (!r?.secret_enc || r.estado !== 'conectado') throw new HttpError(409, 'NAO_CONECTADO', 'Nenhuma chave conectada (ou ela foi revogada).')
      const res = await testarChave(p, vault.decrypt(`tenant:${c.tenantId}`, r.secret_enc))
      const atual = salvarConexao(c.tenantId!, p, '', { ultimo_teste_em: iso(), ultimo_teste_ok: res.ok ? 1 : 0, ultimo_teste_msg: res.mensagem }, c.user!.id)
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'integracao.teste', alvo: p, resultado: res.ok ? 'ok' : 'falha', ip: c.ip })
      return { ...conexaoView(p, atual), teste: res }
    },
    { perm: 'integracoes.ver' }
  )

  rota(
    'DELETE',
    '/v1/tenant/integrations/:provider',
    'escritorio',
    async (c) => {
      if (c.params.provider === 'google') {
        if (!pode(c.papel!, 'google.conectar')) exigirPermissao(c, 'google.conectar')
        const r = conexao(c.tenantId!, 'google', c.user!.id)
        if (!r?.secret_enc) throw new HttpError(404, 'NAO_CONECTADO', 'Não há conta Google conectada por você neste escritório.')
        const tok = JSON.parse(vault.decrypt(`tenant:${c.tenantId}`, r.secret_enc))
        if (google && (tok.refresh_token || tok.access_token)) {
          await fetchFn(google.revokeUrl ?? 'https://oauth2.googleapis.com/revoke', {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token: tok.refresh_token ?? tok.access_token }),
            signal: AbortSignal.timeout(15000)
          }).catch(() => null)
        }
        const atual = salvarConexao(c.tenantId!, 'google', c.user!.id, { secret_enc: null, estado: 'revogado', expira_em: null }, c.user!.id)
        auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'integracao.revogada', alvo: 'google', resultado: 'ok', ip: c.ip })
        return conexaoView('google', atual)
      }
      const p = provedorChave(c)
      if (!pode(c.papel!, 'integracoes.gerenciar')) exigirPermissao(c, 'integracoes.gerenciar')
      const r = conexao(c.tenantId!, p)
      if (!r) throw new HttpError(404, 'NAO_CONECTADO', 'Nenhuma chave cadastrada para este provedor.')
      const atual = salvarConexao(c.tenantId!, p, '', { secret_enc: null, key_hint: null, estado: 'revogado' }, c.user!.id)
      // Desativa o uso da IA correspondente: revogar a chave impede qualquer uso posterior.
      if (p === 'anthropic') run(db, 'UPDATE ai_settings SET claude_ativo = 0, usar_ambos = 0 WHERE tenant_id = :t', { t: c.tenantId })
      if (p === 'openai') run(db, 'UPDATE ai_settings SET openai_ativo = 0, usar_ambos = 0 WHERE tenant_id = :t', { t: c.tenantId })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'integracao.revogada', alvo: p, resultado: 'ok', ip: c.ip })
      return conexaoView(p, atual)
    },
    { perm: 'integracoes.ver' }
  )

  rota(
    'POST',
    '/v1/tenant/pairings',
    'escritorio',
    (c) => {
      const finalidade = c.body.finalidade === 'google' ? 'google' : null
      if (!finalidade) throw new HttpError(400, 'FINALIDADE_INVALIDA', 'Finalidade de pareamento não suportada.')
      const id = randomUUID()
      const nonce = randomToken(18)
      const exp = iso(agora() + 5 * 60_000)
      run(db, "INSERT INTO pairings(id, tenant_id, user_id, finalidade, nonce_hash, estado, expires_at, created_at) VALUES (:id,:t,:u,:f,:h,'pending',:exp,:now)", {
        id,
        t: c.tenantId,
        u: c.user!.id,
        f: finalidade,
        h: sha256(nonce),
        exp,
        now: iso()
      })
      auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'pareamento.criado', alvo: id, resultado: 'ok', ip: c.ip, detalhes: { finalidade } })
      return {
        id,
        url: `${publicUrl}/pair/${id}?n=${nonce}`,
        expiraEm: exp,
        alcancavelPorCelular: !/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(publicUrl)
      }
    },
    { perm: 'google.conectar', status: 201 }
  )

  rota(
    'GET',
    '/v1/tenant/pairings/:id',
    'escritorio',
    (c) => {
      const p = get<{ id: string; estado: string; expires_at: string }>(db, 'SELECT id, estado, expires_at FROM pairings WHERE id = :id AND tenant_id = :t AND user_id = :u', {
        id: c.params.id,
        t: c.tenantId,
        u: c.user!.id
      })
      if (!p) throw new HttpError(404, 'PAREAMENTO_NAO_ENCONTRADO', 'Pareamento não encontrado.')
      let estado = p.estado
      if (estado === 'pending' && p.expires_at < iso()) {
        run(db, "UPDATE pairings SET estado = 'expired' WHERE id = :id", { id: p.id })
        estado = 'expired'
      }
      return { id: p.id, estado, expiraEm: p.expires_at }
    },
    { perm: 'google.conectar' }
  )

  interface AiRow {
    claude_ativo: number
    openai_ativo: number
    primario: string | null
    revisor: string | null
    usar_ambos: number
    consentimento_segundo: number
    orcamento_mensal_brl: number | null
    bloquear_no_teto: number
    updated_at: string
  }
  function aiView(t: string) {
    const s = get<AiRow>(db, 'SELECT * FROM ai_settings WHERE tenant_id = :t', { t })!
    const claudeChave = !!conexao(t, 'anthropic')?.secret_enc
    const openaiChave = !!conexao(t, 'openai')?.secret_enc
    return {
      claudeAtivo: !!s.claude_ativo && claudeChave,
      openaiAtivo: !!s.openai_ativo && openaiChave,
      claudeChaveConectada: claudeChave,
      openaiChaveConectada: openaiChave,
      primario: s.primario,
      revisor: s.revisor,
      usarAmbos: !!s.usar_ambos,
      consentimentoSegundoProvedor: !!s.consentimento_segundo,
      orcamentoMensalBRL: s.orcamento_mensal_brl,
      bloquearNoTeto: !!s.bloquear_no_teto,
      modoDemonstracao: !(s.claude_ativo && claudeChave) && !(s.openai_ativo && openaiChave),
      atualizadoEm: s.updated_at
    }
  }

  rota('GET', '/v1/tenant/ai-settings', 'escritorio', (c) => aiView(c.tenantId!), { perm: 'integracoes.ver' })

  rota(
    'PUT',
    '/v1/tenant/ai-settings',
    'escritorio',
    (c) => {
      const t = c.tenantId!
      const b = c.body ?? {}
      const claude = !!b.claudeAtivo
      const gpt = !!b.openaiAtivo
      if (claude && !conexao(t, 'anthropic')?.secret_enc) throw new HttpError(409, 'CHAVE_NAO_CONECTADA', 'Conecte uma chave da API da Anthropic antes de ativar o Claude.')
      if (gpt && !conexao(t, 'openai')?.secret_enc) throw new HttpError(409, 'CHAVE_NAO_CONECTADA', 'Conecte uma chave da API da OpenAI antes de ativar o GPT.')
      const ativos = [claude && 'anthropic', gpt && 'openai'].filter(Boolean) as string[]
      const primario = ativos.includes(b.primario) ? b.primario : ativos[0] ?? null
      const usarAmbos = !!b.usarAmbos && ativos.length === 2
      const revisor = usarAmbos ? ativos.find((x) => x !== primario)! : null
      const orc = b.orcamentoMensalBRL === null || b.orcamentoMensalBRL === undefined || b.orcamentoMensalBRL === '' ? null : Number(b.orcamentoMensalBRL)
      if (orc !== null && (!Number.isFinite(orc) || orc < 0 || orc > 1_000_000)) throw new HttpError(400, 'ORCAMENTO_INVALIDO', 'Orçamento mensal inválido.')
      run(
        db,
        `UPDATE ai_settings SET claude_ativo=:c, openai_ativo=:o, primario=:p, revisor=:r, usar_ambos=:a, consentimento_segundo=:cs, orcamento_mensal_brl=:orc, bloquear_no_teto=:b, updated_by=:u, updated_at=:now WHERE tenant_id=:t`,
        { c: claude, o: gpt, p: primario, r: revisor, a: usarAmbos, cs: usarAmbos && !!b.consentimentoSegundoProvedor, orc, b: b.bloquearNoTeto !== false, u: c.user!.id, now: iso(), t }
      )
      auditar({ tenantId: t, userId: c.user!.id, acao: 'ia.configurada', resultado: 'ok', ip: c.ip, detalhes: { claude, gpt, primario, usarAmbos, orcamento: orc } })
      return aiView(t)
    },
    { perm: 'ia.configurar' }
  )

  function resumoConsumo(t: string) {
    const inicio = iso().slice(0, 7) + '-01T00:00:00.000Z'
    const linhas = all<{ provider: string; custo: number; chamadas: number }>(
      db,
      'SELECT provider, ROUND(SUM(custo_brl), 2) AS custo, COUNT(*) AS chamadas FROM usage_ledger WHERE tenant_id = :t AND created_at >= :ini GROUP BY provider ORDER BY provider',
      { t, ini: inicio }
    )
    const total = Math.round(linhas.reduce((s, l) => s + l.custo, 0) * 100) / 100
    const s = get<AiRow>(db, 'SELECT orcamento_mensal_brl, bloquear_no_teto FROM ai_settings WHERE tenant_id = :t', { t })
    const orc = s?.orcamento_mensal_brl ?? null
    const pct = orc ? Math.round((total / orc) * 1000) / 10 : null
    return {
      mes: inicio.slice(0, 7),
      porProvedor: linhas,
      totalBRL: total,
      orcamentoMensalBRL: orc,
      percentual: pct,
      alertas: pct === null ? [] : [50, 80, 100].filter((x) => pct >= x),
      bloqueado: !!(orc && s?.bloquear_no_teto && pct !== null && pct >= 100),
      observacao: 'Custos estimados a partir do uso registrado pelo Juris Desktop; a cobrança real é feita por cada provedor na conta do escritório.'
    }
  }

  rota('GET', '/v1/tenant/usage', 'escritorio', (c) => resumoConsumo(c.tenantId!), { perm: 'consumo.ver' })

  rota(
    'GET',
    '/v1/tenant/audit',
    'escritorio',
    (c) =>
      all<{ id: number; acao: string; alvo: string | null; resultado: string; created_at: string; nome: string | null; email: string | null; detalhes: string | null }>(
        db,
        'SELECT a.id, a.acao, a.alvo, a.resultado, a.created_at, a.detalhes, u.nome, u.email FROM audit_events a LEFT JOIN users u ON u.id = a.user_id WHERE a.tenant_id = :t ORDER BY a.id DESC LIMIT 200',
        { t: c.tenantId }
      ).map((a) => ({ id: a.id, acao: a.acao, alvo: a.alvo, resultado: a.resultado, em: a.created_at, ator: a.nome ? `${a.nome} <${a.email}>` : null, detalhes: a.detalhes ? JSON.parse(a.detalhes) : null })),
    { perm: 'auditoria.ver' }
  )

  // ── páginas públicas: retorno do OAuth e aprovação de QR pelo celular ────
  rota(
    'GET',
    '/v1/oauth/google/callback',
    'publico',
    async (c) => {
      const state = c.url.searchParams.get('state') ?? ''
      const st = state
        ? get<{ id: string; tenant_id: string; user_id: string; verifier_enc: string; nonce: string; escopos: string; expires_at: string; used_at: string | null }>(
            db,
            'SELECT * FROM oauth_states WHERE state_hash = :h',
            { h: sha256(state) }
          )
        : undefined
      if (!st || st.used_at || st.expires_at < iso()) return pagina(c.res, 400, 'Link inválido ou expirado', '<p>Este link de autorização não é mais válido. Volte ao Juris Desktop e clique em <b>Conectar Google</b> novamente.</p>')
      run(db, 'UPDATE oauth_states SET used_at = :now WHERE id = :id', { now: iso(), id: st.id })
      if (c.url.searchParams.get('error') || !c.url.searchParams.get('code')) {
        auditar({ tenantId: st.tenant_id, userId: st.user_id, acao: 'google.autorizacao', resultado: 'negado', ip: c.ip })
        return pagina(c.res, 400, 'Autorização não concluída', '<p>A autorização foi cancelada ou recusada no Google. Nada foi conectado.</p>')
      }
      if (!membership(st.tenant_id, st.user_id)) return pagina(c.res, 403, 'Acesso não permitido', '<p>Seu vínculo com o escritório não está mais ativo.</p>')
      if (!google) return pagina(c.res, 409, 'Google não configurado', '<p>O servidor não tem cliente OAuth do Google configurado.</p>')
      let tok: any
      try {
        const r = await fetchFn(google.tokenUrl ?? 'https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code: c.url.searchParams.get('code')!,
            client_id: google.clientId,
            client_secret: google.clientSecret,
            redirect_uri: `${publicUrl}/v1/oauth/google/callback`,
            grant_type: 'authorization_code',
            code_verifier: vault.decrypt(`tenant:${st.tenant_id}`, st.verifier_enc)
          }),
          signal: AbortSignal.timeout(15000)
        })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        tok = await r.json()
      } catch {
        auditar({ tenantId: st.tenant_id, userId: st.user_id, acao: 'google.autorizacao', resultado: 'falha', ip: c.ip })
        return pagina(c.res, 502, 'Falha ao concluir', '<p>Não foi possível trocar o código de autorização com o Google. Tente conectar novamente.</p>')
      }
      const claims = decodificarIdToken(tok.id_token)
      // ID token recebido diretamente do endpoint de token (TLS) — checagens de audiência, emissor, validade e nonce.
      const emissorOk = claims && ['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)
      if (!claims || claims.aud !== google.clientId || !emissorOk || claims.nonce !== st.nonce || (claims.exp && claims.exp * 1000 < agora())) {
        auditar({ tenantId: st.tenant_id, userId: st.user_id, acao: 'google.autorizacao', resultado: 'negado', ip: c.ip, detalhes: { motivo: 'id_token' } })
        return pagina(c.res, 400, 'Resposta inválida', '<p>A resposta do Google não pôde ser validada. Nada foi conectado.</p>')
      }
      salvarConexao(
        st.tenant_id,
        'google',
        st.user_id,
        {
          secret_enc: vault.encrypt(`tenant:${st.tenant_id}`, JSON.stringify({ refresh_token: tok.refresh_token ?? null, access_token: tok.access_token ?? null })),
          key_hint: null,
          estado: 'conectado',
          conta: typeof claims.email === 'string' ? claims.email : null,
          escopos: typeof tok.scope === 'string' ? tok.scope : st.escopos,
          expira_em: tok.expires_in ? iso(agora() + Number(tok.expires_in) * 1000) : null
        },
        st.user_id
      )
      auditar({ tenantId: st.tenant_id, userId: st.user_id, acao: 'google.conectado', resultado: 'ok', ip: c.ip, detalhes: { escopos: tok.scope ?? st.escopos } })
      return pagina(c.res, 200, 'Google conectado', `<p>A conta <b>${esc(String(claims.email ?? ''))}</b> foi conectada ao seu escritório no Juris Desktop.</p><p class="muted">Você já pode fechar esta janela.</p>`)
    },
    { html: true }
  )

  rota(
    'GET',
    '/pair/:id',
    'publico',
    (c) => {
      const n = c.url.searchParams.get('n') ?? ''
      const { p, motivo } = pairingValido(c.params.id, n)
      if (!p) return pagina(c.res, 410, motivo === 'expirado' ? 'QR Code expirado' : 'QR Code inválido', '<p>Gere um novo QR Code no Juris Desktop (Integrações → Google → Conectar pelo celular).</p>')
      return pagina(
        c.res,
        200,
        'Confirmar pareamento',
        `<p>Entre com a <b>mesma conta</b> usada no Juris Desktop para autorizar a conexão do Google neste escritório.</p>
<form method="post" action="/pair/${esc(p.id)}" autocomplete="on">
<input type="hidden" name="n" value="${esc(n)}">
<label for="email">E-mail</label><input id="email" name="email" type="email" required autocomplete="username">
<label for="senha">Senha</label><input id="senha" name="senha" type="password" required autocomplete="current-password">
<label for="mfa">Código do autenticador (se ativado)</label><input id="mfa" name="codigoMfa" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code">
<button type="submit">Confirmar</button></form>
<p class="muted">Este QR expira em poucos minutos e só funciona para o usuário e o escritório que o geraram. Nenhuma senha ou chave fica no QR.</p>`
      )
    },
    { html: true }
  )

  rota(
    'POST',
    '/pair/:id',
    'publico',
    (c) => {
      lim.pareamento.check(`pair:${c.params.id}`)
      const { p, motivo } = pairingValido(c.params.id, String(c.body.n ?? ''))
      if (!p) return pagina(c.res, 410, motivo === 'expirado' ? 'QR Code expirado' : 'QR Code inválido', '<p>Gere um novo QR Code no Juris Desktop.</p>')
      let user: UserRow
      try {
        user = autenticarCredenciais(c.body.email, c.body.senha, c.body.codigoMfa || undefined, c.ip)
      } catch (e) {
        const msg = e instanceof HttpError ? e.message : 'Não foi possível confirmar.'
        return pagina(c.res, e instanceof HttpError ? e.status : 400, 'Não confirmado', `<p>${esc(msg)}</p><p class="muted">Volte e tente de novo.</p>`)
      }
      if (user.id !== p.user_id || !membership(p.tenant_id, user.id)) {
        auditar({ tenantId: p.tenant_id, userId: user.id, acao: 'pareamento.aprovar', alvo: p.id, resultado: 'negado', ip: c.ip })
        return pagina(c.res, 403, 'Não autorizado', '<p>Este QR Code foi gerado para outro usuário ou escritório.</p>')
      }
      run(db, "UPDATE pairings SET estado = 'approved', approved_at = :now WHERE id = :id AND estado = 'pending'", { now: iso(), id: p.id })
      auditar({ tenantId: p.tenant_id, userId: user.id, acao: 'pareamento.aprovado', alvo: p.id, resultado: 'ok', ip: c.ip })
      if (p.finalidade === 'google' && google) {
        const r = criarEstadoGoogle(p.tenant_id, user.id, ['agenda'])
        c.res.writeHead(303, { location: r.authUrl, 'cache-control': 'no-store' })
        c.res.end()
        return
      }
      return pagina(c.res, 200, 'Pareamento aprovado', '<p>Pareamento confirmado. O login com Google ainda não está configurado neste servidor.</p>')
    },
    { html: true }
  )

  // ── despacho ──────────────────────────────────────────────────────────────
  const compiladas = R.map((r) => ({ def: r, re: new RegExp('^' + r.path.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$') }))

  function json(res: ServerResponse, status: number, body: unknown) {
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    })
    res.end(JSON.stringify(body))
  }

  function lerCorpo(req: IncomingMessage, limite = 64 * 1024): Promise<string> {
    return new Promise((resolve, reject) => {
      let n = 0
      const partes: Buffer[] = []
      req.on('data', (d: Buffer) => {
        n += d.length
        if (n > limite) {
          reject(new HttpError(413, 'CORPO_GRANDE', 'Requisição muito grande.'))
          req.destroy()
        } else partes.push(d)
      })
      req.on('end', () => resolve(Buffer.concat(partes).toString('utf8')))
      req.on('error', reject)
    })
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://cp.local')
    const ip = req.socket.remoteAddress ?? ''
    let def: RouteDef | undefined
    try {
      let params: Record<string, string> = {}
      const candidatas = compiladas.filter((r) => r.re.test(url.pathname))
      const achada = candidatas.find((r) => r.def.method === req.method)
      if (!achada) throw new HttpError(candidatas.length ? 405 : 404, candidatas.length ? 'METODO_NAO_PERMITIDO' : 'NAO_ENCONTRADO', 'Rota não encontrada.')
      def = achada.def
      params = { ...(achada.re.exec(url.pathname)!.groups ?? {}) }
      let body: any = {}
      if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
        const raw = await lerCorpo(req)
        const tipo = String(req.headers['content-type'] ?? '')
        if (def.html) body = Object.fromEntries(new URLSearchParams(raw))
        else if (!raw) body = {}
        else if (!tipo.includes('application/json')) throw new HttpError(415, 'TIPO_NAO_SUPORTADO', 'Envie JSON.')
        else {
          try {
            body = JSON.parse(raw)
          } catch {
            throw new HttpError(400, 'JSON_INVALIDO', 'JSON inválido.')
          }
        }
        if (body === null || typeof body !== 'object' || Array.isArray(body)) body = {}
      }
      const c: Ctx = { req, res, url, ip, params, body }
      if (def.acesso !== 'publico') autenticar(c)
      if (def.acesso === 'escritorio') exigirEscritorio(c)
      if (def.perm) exigirPermissao(c, def.perm)
      const out = await def.h(c)
      if (!res.headersSent) json(res, def.status ?? 200, out ?? { ok: true })
    } catch (e) {
      if (res.headersSent) return
      if (e instanceof HttpError) {
        if (def?.html) pagina(res, e.status, 'Não foi possível concluir', `<p>${esc(e.message)}</p>`)
        else json(res, e.status, { erro: { codigo: e.code, mensagem: e.message } })
      } else {
        console.error('[control-plane] erro interno:', (e as Error)?.message)
        json(res, 500, { erro: { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno do servidor.' } })
      }
    }
  }

  return {
    db,
    handle,
    rotas: R.map((r) => ({ method: r.method, path: r.path, acesso: r.acesso, perm: r.perm ?? null })),
    /** Registra consumo estimado de IA (usado pelo proxy de IA da Fase 4 e pelos testes). */
    registrarConsumo(tenantId: string, e: { provider: string; tarefa: string; modelo?: string; custoBRL: number; ator?: string }) {
      run(db, 'INSERT INTO usage_ledger(tenant_id, provider, tarefa, modelo, custo_brl, ator, created_at) VALUES (:t,:p,:ta,:m,:c,:a,:now)', {
        t: tenantId,
        p: e.provider,
        ta: e.tarefa,
        m: e.modelo ?? null,
        c: e.custoBRL,
        a: e.ator ?? null,
        now: iso()
      })
    },
    listen(port: number, host = '127.0.0.1'): Promise<Server> {
      const server = createServer((req, res) => void handle(req, res))
      return new Promise((resolve) => server.listen(port, host, () => resolve(server)))
    },
    close() {
      db.close()
    }
  }
}

export type ControlPlane = ReturnType<typeof createControlPlane>

/** Lê a caixa de saída de DESENVOLVIMENTO (e-mails simulados). */
export function lerCaixaSaidaDev(dataDir: string): { em: string; para: string; assunto: string; corpo: string; finalidade?: string; codigo?: string }[] {
  const f = join(dataDir, 'caixa-saida-dev', 'emails.jsonl')
  if (!existsSync(f)) return []
  return readFileSync(f, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
}
