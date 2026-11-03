// Modo escritório (SaaS): sessão com o control plane, escolha do escritório e banco separado por escritório.
// O token de sessão vive SOMENTE no processo principal (memória + DPAPI). A interface nunca o recebe.
import { safeStorage, shell } from 'electron'
import { existsSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import qrcode from 'qrcode-generator'
import type { AppContext } from './context'
import { BANCO_BLOQUEADO } from './context'
import { AppError } from './db'
import * as core from './store/core'
import { seedTemplates } from './store/extras'
import { markInterruptedRuns } from './store/discovery'
import { log } from './services/logger'

export type ModoConta = 'local' | 'escritorio'
interface ContaConfig {
  modo: ModoConta
  servidor: string
}

export interface EscritorioResumo {
  id: string
  nome: string
  cnpj: string | null
  oabNumero: string | null
  oabUf: string | null
  exigeMfa: boolean
  papel: string
  papelRotulo: string
  permissoes: string[]
}

interface MeResp {
  usuario: { id: string; nome: string; email: string; mfaAtivo: boolean }
  escritorios: EscritorioResumo[]
  escritorioAtivo: EscritorioResumo | null
  sessaoExpiraEm: string
}

const SERVIDOR_PADRAO = 'http://127.0.0.1:8790'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** Matriz do QR (linhas de 0/1) para a interface desenhar em SVG, sem HTML injetado. */
export function matrizQr(texto: string): string[] {
  const qr = qrcode(0, 'M')
  qr.addData(texto)
  qr.make()
  const n = qr.getModuleCount()
  const linhas: string[] = []
  for (let r = 0; r < n; r++) {
    let s = ''
    for (let c = 0; c < n; c++) s += qr.isDark(r, c) ? '1' : '0'
    linhas.push(s)
  }
  return linhas
}

export class Conta {
  private token: string | null = null
  private me: MeResp | null = null
  private cfg: ContaConfig

  constructor(private ctx: AppContext) {
    this.cfg = this.lerConfig()
  }

  // ── configuração e sessão local ─────────────────────────────────────────
  private get cfgFile() {
    return join(this.ctx.dataDir, 'conta.json')
  }
  private get tokenFile() {
    return join(this.ctx.dataDir, 'conta-sessao.bin')
  }

  private lerConfig(): ContaConfig {
    let cfg: ContaConfig = { modo: 'local', servidor: SERVIDOR_PADRAO }
    try {
      if (existsSync(this.cfgFile)) {
        const j = JSON.parse(readFileSync(this.cfgFile, 'utf8'))
        cfg = { modo: j.modo === 'escritorio' ? 'escritorio' : 'local', servidor: typeof j.servidor === 'string' ? j.servidor : SERVIDOR_PADRAO }
      }
    } catch {
      /* configuração corrompida → modo local */
    }
    // Em teste automatizado o servidor pode ser indicado por variável de ambiente.
    if (this.ctx.testMode && process.env.JURIS_CONTROL_PLANE_URL) cfg.servidor = process.env.JURIS_CONTROL_PLANE_URL
    return cfg
  }

  private salvarConfig() {
    mkdirSync(this.ctx.dataDir, { recursive: true })
    writeFileSync(this.cfgFile, JSON.stringify({ modo: this.cfg.modo, servidor: this.cfg.servidor }, null, 2))
  }

  private carregarToken() {
    try {
      if (existsSync(this.tokenFile) && safeStorage.isEncryptionAvailable()) this.token = safeStorage.decryptString(readFileSync(this.tokenFile))
    } catch {
      this.token = null
    }
  }

  private guardarToken(t: string | null) {
    this.token = t
    try {
      if (!t) rmSync(this.tokenFile, { force: true })
      else if (safeStorage.isEncryptionAvailable()) writeFileSync(this.tokenFile, safeStorage.encryptString(t))
      // Sem cofre do sistema disponível, a sessão fica só em memória (login a cada abertura).
    } catch (e) {
      log('warn', 'Não foi possível persistir a sessão com o cofre do sistema', e)
    }
  }

  get modo() {
    return this.cfg.modo
  }

  /** Dono dos dados pessoais deste computador (ex.: e-mails cadastrados): o usuário logado no modo escritório; '' no modo local. */
  get usuarioId(): string {
    return this.cfg.modo === 'escritorio' ? this.me?.usuario.id ?? '' : ''
  }

  // ── HTTP com o control plane ────────────────────────────────────────────
  private async req<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    let r: Response
    try {
      r = await fetch(this.cfg.servidor.replace(/\/+$/, '') + path, {
        method,
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
      })
    } catch {
      throw new AppError('SERVIDOR_INDISPONIVEL', `Não foi possível falar com o servidor do escritório (${this.cfg.servidor}). Verifique se ele está em execução.`)
    }
    const j: any = await r.json().catch(() => ({}))
    if (!r.ok) {
      if (r.status === 401 && this.token && path !== '/v1/auth/login') {
        // Sessão expirada/revogada: encerra o acesso local imediatamente.
        this.guardarToken(null)
        this.me = null
        this.fecharEscritorio()
      }
      if (r.status === 403 && j?.erro?.codigo === 'SEM_VINCULO') this.fecharEscritorio()
      throw new AppError(j?.erro?.codigo ?? `HTTP_${r.status}`, j?.erro?.mensagem ?? `O servidor respondeu HTTP ${r.status}.`)
    }
    return j as T
  }

  private exigirEscritorio() {
    if (this.cfg.modo !== 'escritorio') throw new AppError('MODO_LOCAL', 'Disponível apenas no modo escritório (conta com login).')
    if (!this.ctx.escritorio) throw new AppError('NAO_AUTENTICADO', 'Entre na sua conta e escolha o escritório.')
  }

  // ── ciclo de vida ───────────────────────────────────────────────────────
  /** Chamado na inicialização: no modo escritório começa bloqueado e tenta retomar a sessão salva. */
  async inicializar() {
    if (this.cfg.modo !== 'escritorio') return
    this.ctx.bloqueado = true
    if (this.ctx.dbPath !== BANCO_BLOQUEADO) this.ctx.abrirBanco(BANCO_BLOQUEADO)
    this.carregarToken()
    if (!this.token) return
    try {
      this.me = await this.req<MeResp>('GET', '/v1/me')
      if (this.me.escritorioAtivo) this.abrirEscritorio(this.me.escritorioAtivo)
    } catch (e) {
      log('info', `Sessão salva não retomada: ${(e as AppError).code ?? 'erro'}`)
    }
  }

  private abrirEscritorio(t: EscritorioResumo) {
    if (!UUID_RE.test(t.id)) throw new AppError('ESCRITORIO_INVALIDO', 'Identificador de escritório inválido recebido do servidor.')
    this.ctx.abrirBanco(join(this.ctx.dataDir, 'tenants', t.id, 'juris.db'))
    seedTemplates(this.ctx.db)
    markInterruptedRuns(this.ctx.db)
    // Perfil OAB do escritório pré-preenchido a partir do cadastro (pode ser alterado depois).
    if (!core.getProfile(this.ctx.db) && t.oabNumero && t.oabUf) {
      try {
        core.saveProfile(this.ctx.db, { oab_numero: t.oabNumero, oab_uf: t.oabUf, escritorio: t.nome } as any)
      } catch {
        /* onboarding do escritório pedirá a OAB */
      }
    }
    this.ctx.escritorio = { id: t.id, nome: t.nome, papel: t.papel, papelRotulo: t.papelRotulo, permissoes: t.permissoes }
    this.ctx.bloqueado = false
    log('info', 'Escritório aberto')
  }

  private fecharEscritorio() {
    if (this.cfg.modo !== 'escritorio') return
    this.ctx.escritorio = null
    this.ctx.bloqueado = true
    if (this.ctx.dbPath !== BANCO_BLOQUEADO) this.ctx.abrirBanco(BANCO_BLOQUEADO)
  }

  private avisar() {
    this.ctx.emit('conta-alterada')
  }

  // ── comandos expostos à interface (nenhum devolve o token) ──────────────
  comandos() {
    return {
      'conta.estado': async () => {
        if (this.cfg.modo === 'escritorio' && this.token && !this.me) {
          try {
            this.me = await this.req<MeResp>('GET', '/v1/me')
          } catch {
            /* sem sessão */
          }
        }
        let saude: { emailSimulado?: boolean; googleConfigurado?: boolean } | null = null
        if (this.cfg.modo === 'escritorio' && !this.ctx.escritorio) saude = await fetch(this.cfg.servidor + '/health', { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).catch(() => null)
        return {
          modo: this.cfg.modo,
          servidor: this.cfg.servidor,
          servidorDisponivel: this.cfg.modo === 'local' ? null : saude !== null || !!this.ctx.escritorio,
          emailSimulado: saude?.emailSimulado ?? null,
          autenticado: this.cfg.modo === 'escritorio' && !!this.token && !!this.me,
          usuario: this.me?.usuario ?? null,
          escritorios: this.me?.escritorios ?? [],
          escritorioAtivo: this.ctx.escritorio
        }
      },
      'conta.definirModo': (modo: ModoConta, servidor?: string) => {
        if (this.token) throw new AppError('SAIA_PRIMEIRO', 'Saia da conta antes de trocar o modo.')
        if (modo !== 'local' && modo !== 'escritorio') throw new AppError('MODO_INVALIDO', 'Modo inválido.')
        if (servidor !== undefined) {
          let u: URL
          try {
            u = new URL(servidor)
          } catch {
            throw new AppError('SERVIDOR_INVALIDO', 'Endereço do servidor inválido.')
          }
          const loop = ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname)
          if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loop))
            throw new AppError('SERVIDOR_INSEGURO', 'Use HTTPS para servidores fora deste computador.')
          this.cfg.servidor = u.origin
        }
        this.cfg.modo = modo
        this.salvarConfig()
        if (modo === 'escritorio') {
          this.ctx.bloqueado = true
          this.ctx.escritorio = null
          this.ctx.abrirBanco(BANCO_BLOQUEADO)
        } else {
          this.ctx.bloqueado = false
          this.ctx.escritorio = null
          this.ctx.abrirBanco(join(this.ctx.dataDir, 'juris.db'))
          seedTemplates(this.ctx.db)
        }
        this.avisar()
        return { modo }
      },
      'conta.cadastrar': (d: { nome: string; email: string; senha: string; aceiteTermos: boolean }) => this.req('POST', '/v1/auth/register', d),
      'conta.verificarEmail': (d: { email: string; codigo: string }) => this.req('POST', '/v1/auth/verify-email', d),
      'conta.reenviarCodigo': (email: string) => this.req('POST', '/v1/auth/resend-verification', { email }),
      'conta.recuperarSenha': (email: string) => this.req('POST', '/v1/auth/password-reset/request', { email }),
      'conta.redefinirSenha': (d: { email: string; codigo: string; novaSenha: string }) => this.req('POST', '/v1/auth/password-reset/confirm', d),
      'conta.entrar': async (d: { email: string; senha: string; codigoMfa?: string }) => {
        if (this.cfg.modo !== 'escritorio') throw new AppError('MODO_LOCAL', 'Ative o modo escritório primeiro.')
        const r = await this.req<{ token: string }>('POST', '/v1/auth/login', d)
        this.guardarToken(r.token)
        this.me = await this.req<MeResp>('GET', '/v1/me')
        return { usuario: this.me.usuario, escritorios: this.me.escritorios }
      },
      'conta.sair': async () => {
        if (this.token) await this.req('POST', '/v1/auth/logout', {}).catch(() => null)
        this.guardarToken(null)
        this.me = null
        this.fecharEscritorio()
        this.avisar()
        return { saiu: true }
      },
      'conta.criarEscritorio': async (d: { nome: string; cnpj?: string; oabNumero?: string; oabUf?: string; aceiteTermos: boolean; aceitePrivacidade: boolean }) => {
        const r = await this.req<{ escritorio: EscritorioResumo }>('POST', '/v1/tenants', d)
        this.me = await this.req<MeResp>('GET', '/v1/me')
        this.abrirEscritorio(r.escritorio)
        this.avisar()
        return { escritorio: this.ctx.escritorio }
      },
      'conta.selecionarEscritorio': async (tenantId: string) => {
        const r = await this.req<{ escritorio: EscritorioResumo }>('POST', '/v1/session/tenant', { tenantId })
        this.me = await this.req<MeResp>('GET', '/v1/me')
        this.abrirEscritorio(r.escritorio)
        this.avisar()
        return { escritorio: this.ctx.escritorio }
      },
      'conta.trocarEscritorio': () => {
        this.fecharEscritorio()
        this.avisar()
        return { ok: true }
      },
      'conta.aceitarConvite': async (codigo: string) => {
        const r = await this.req<{ escritorio: EscritorioResumo }>('POST', '/v1/invites/accept', { codigo })
        this.me = await this.req<MeResp>('GET', '/v1/me')
        return r
      },
      'conta.mfaIniciar': async () => {
        const r = await this.req<{ segredo: string; otpauth: string }>('POST', '/v1/me/mfa/setup', {})
        return { segredo: r.segredo, qr: matrizQr(r.otpauth) }
      },
      'conta.mfaAtivar': async (codigo: string) => {
        const r = await this.req('POST', '/v1/me/mfa/enable', { codigo })
        this.me = await this.req<MeResp>('GET', '/v1/me')
        return r
      },

      // Equipe e escritório
      'equipe.listar': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/members')),
      'equipe.convites': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/invites')),
      'equipe.convidar': (d: { email: string; papel: string }) => (this.exigirEscritorio(), this.req('POST', '/v1/tenant/invites', d)),
      'equipe.revogarConvite': (id: string) => (this.exigirEscritorio(), this.req('DELETE', `/v1/tenant/invites/${encodeURIComponent(id)}`)),
      'equipe.alterarPapel': (userId: string, papel: string) => (this.exigirEscritorio(), this.req('PATCH', `/v1/tenant/members/${encodeURIComponent(userId)}`, { papel })),
      'equipe.remover': (userId: string) => (this.exigirEscritorio(), this.req('DELETE', `/v1/tenant/members/${encodeURIComponent(userId)}`)),
      'escritorio.dados': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant')),
      'escritorio.atualizar': (d: { nome?: string; exigeMfa?: boolean }) => (this.exigirEscritorio(), this.req('PATCH', '/v1/tenant', d)),
      'escritorio.auditoria': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/audit')),

      // Integrações por escritório
      'integracoes.listar': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/integrations')),
      'integracoes.salvarChave': (provider: string, apiKey: string) =>
        (this.exigirEscritorio(), this.req('PUT', `/v1/tenant/integrations/${encodeURIComponent(provider)}/key`, { apiKey })),
      'integracoes.testar': (provider: string) => (this.exigirEscritorio(), this.req('POST', `/v1/tenant/integrations/${encodeURIComponent(provider)}/test`, {})),
      'integracoes.revogar': (provider: string) => (this.exigirEscritorio(), this.req('DELETE', `/v1/tenant/integrations/${encodeURIComponent(provider)}`)),
      'integracoes.googleConectar': async (recursos?: string[]) => {
        this.exigirEscritorio()
        const r = await this.req<{ authUrl: string; expiraEm: string; escopos: string[] }>('POST', '/v1/tenant/integrations/google/start', { recursos: recursos ?? ['agenda'] })
        // Abre o consentimento no navegador padrão do sistema (não dentro do app).
        if (!this.ctx.testMode) await shell.openExternal(r.authUrl)
        return { aberto: !this.ctx.testMode, expiraEm: r.expiraEm, escopos: r.escopos }
      },
      'integracoes.audioTeste': (consentimento: boolean, texto?: string) =>
        (this.exigirEscritorio(), this.req<{ mime: string; audioBase64: string; bytes: number; aviso: string }>('POST', '/v1/tenant/integrations/elevenlabs/audio-teste', { consentimento, texto })),

      // WhatsApp oficial (Cloud API / Embedded Signup da Meta), atendimento e funil
      'whatsapp.estado': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/whatsapp')),
      'whatsapp.conectar': async (modo: string) => {
        this.exigirEscritorio()
        const r = await this.req<{ url: string | null; estado: string }>('POST', '/v1/tenant/whatsapp/connect', { modo })
        // O cadastro oficial da Meta abre no navegador do sistema; QR/código, se houver, é exibido pela própria Meta.
        if (r.url && !this.ctx.testMode) await shell.openExternal(r.url)
        const { url: _url, ...resto } = r as any
        return { ...resto, abertoNoNavegador: !!r.url && !this.ctx.testMode, cadastroIniciado: !!r.url }
      },
      'whatsapp.verificar': () => (this.exigirEscritorio(), this.req('POST', '/v1/tenant/whatsapp/verify', {})),
      'whatsapp.desconectar': () => (this.exigirEscritorio(), this.req('DELETE', '/v1/tenant/whatsapp')),
      'whatsapp.simular': (d: { contato: string; texto: string; nome?: string; idMensagem?: string }) => (this.exigirEscritorio(), this.req('POST', '/v1/tenant/whatsapp/simular', d)),
      'whatsapp.conversas': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/whatsapp/conversas')),
      'whatsapp.conversa': (id: string) => (this.exigirEscritorio(), this.req('GET', `/v1/tenant/whatsapp/conversas/${encodeURIComponent(id)}`)),
      'whatsapp.assumir': (id: string) => (this.exigirEscritorio(), this.req('POST', `/v1/tenant/whatsapp/conversas/${encodeURIComponent(id)}/assumir`, {})),
      'whatsapp.responder': (id: string, texto: string) => (this.exigirEscritorio(), this.req('POST', `/v1/tenant/whatsapp/conversas/${encodeURIComponent(id)}/responder`, { texto })),
      'whatsapp.metricas': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/whatsapp/metricas')),
      'leads.listar': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/leads')),
      'leads.detalhe': (id: string) => (this.exigirEscritorio(), this.req('GET', `/v1/tenant/leads/${encodeURIComponent(id)}`)),
      'leads.transicao': (id: string, para: string, nota?: string) => (this.exigirEscritorio(), this.req('POST', `/v1/tenant/leads/${encodeURIComponent(id)}/transicao`, { para, nota })),
      'leads.checklist': (id: string, itemId: number, recebido: boolean) =>
        (this.exigirEscritorio(), this.req('PATCH', `/v1/tenant/leads/${encodeURIComponent(id)}/checklist/${Number(itemId)}`, { recebido })),
      'ia.escritorio': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/ai-settings')),
      'ia.salvarEscritorio': (d: Record<string, unknown>) => (this.exigirEscritorio(), this.req('PUT', '/v1/tenant/ai-settings', d)),
      'consumo.escritorio': () => (this.exigirEscritorio(), this.req('GET', '/v1/tenant/usage'))
    }
  }
}

/** Lê só o modo salvo (antes de abrir qualquer banco), para iniciar bloqueado no modo escritório. */
export function lerModoConta(dataDir: string): ModoConta {
  try {
    const f = join(dataDir, 'conta.json')
    if (existsSync(f)) return JSON.parse(readFileSync(f, 'utf8')).modo === 'escritorio' ? 'escritorio' : 'local'
  } catch {
    /* corrompido → local */
  }
  return 'local'
}
