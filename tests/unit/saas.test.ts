// Control plane SaaS: autenticação, isolamento entre escritórios, integrações, QR e Google PKCE.
// Provedores externos (Google, Anthropic, OpenAI, ElevenLabs) são SIMULADOS por servidores locais neste teste.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer, type Server } from 'node:http'
import { createHash, randomBytes } from 'node:crypto'
import { createControlPlane, lerCaixaSaidaDev, type ControlPlane } from '../../src/server/app'
import { Vault, totp, verifyTotp, base32Decode, hashPassword, verifyPassword, hotp } from '../../src/server/crypto'
import { pode } from '../../src/server/rbac'

describe('Primitivas de segurança', () => {
  it('TOTP confere com o vetor da RFC 6238 e tolera ±30 s', () => {
    const segredo = Buffer.from('12345678901234567890')
    expect(totp(segredo, 59_000, 30, 8)).toBe('94287082')
    expect(totp(segredo, 1111111109_000, 30, 8)).toBe('07081804')
    expect(hotp(segredo, 0)).toBe('755224') // RFC 4226
    const b32 = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    expect(base32Decode(b32).toString()).toBe('12345678901234567890')
    const agora = 1_800_000_000_000
    expect(verifyTotp(b32, totp(segredo, agora - 30_000), agora)).toBe(true)
    expect(verifyTotp(b32, totp(segredo, agora - 120_000), agora)).toBe(false)
  })

  it('cofre por escopo: segredo do escritório A não decifra no escopo do escritório B', () => {
    const v = new Vault(randomBytes(32))
    const blob = v.encrypt('tenant:A', 'sk-ant-segredo')
    expect(blob).not.toContain('segredo')
    expect(v.decrypt('tenant:A', blob)).toBe('sk-ant-segredo')
    expect(() => v.decrypt('tenant:B', blob)).toThrow()
    expect(() => new Vault(randomBytes(32)).decrypt('tenant:A', blob)).toThrow()
  })

  it('senha com scrypt e sal: hashes diferentes para a mesma senha', () => {
    const a = hashPassword('frase longa de teste')
    const b = hashPassword('frase longa de teste')
    expect(a).not.toBe(b)
    expect(verifyPassword('frase longa de teste', a)).toBe(true)
    expect(verifyPassword('frase errada de teste', a)).toBe(false)
  })

  it('RBAC: só sócio gerencia integrações e auditoria', () => {
    expect(pode('socio', 'integracoes.gerenciar')).toBe(true)
    expect(pode('advogado', 'integracoes.gerenciar')).toBe(false)
    expect(pode('assistente', 'auditoria.ver')).toBe(false)
    expect(pode('colaborador', 'equipe.ver')).toBe(false)
  })
})

// ── servidor de teste ─────────────────────────────────────────────────────
let relogio = Date.now()
let cp: ControlPlane
let server: Server
let base = ''
let dir = ''
let mock: Server
let mockBase = ''
const googleEsperado: { challenge?: string; nonce?: string; revogados: string[]; codigos: Map<string, { challenge: string; nonce: string }> } = { revogados: [], codigos: new Map() }
const CHAVE_VALIDA = 'sk-teste-valida-0123456789abcdef'
const CLIENT_ID = 'cliente-oauth-teste.apps.googleusercontent.com'

function b64url(o: unknown) {
  return Buffer.from(JSON.stringify(o)).toString('base64url')
}

beforeAll(async () => {
  // Servidor que simula Google (auth/token/revoke) e as APIs de IA/voz.
  mock = createServer((req, res) => {
    const u = new URL(req.url!, 'http://mock')
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      const send = (s: number, b: unknown) => {
        res.writeHead(s, { 'content-type': 'application/json' })
        res.end(JSON.stringify(b))
      }
      if (u.pathname === '/token') {
        const f = new URLSearchParams(raw)
        if (f.get('grant_type') === 'refresh_token') return send(f.get('refresh_token') === 'rt-teste' ? 200 : 400, { access_token: 'at-novo', expires_in: 3600 })
        const code = f.get('code')!
        const esperado = googleEsperado.codigos.get(code)
        const challenge = createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url')
        if (!esperado || challenge !== esperado.challenge || f.get('client_secret') !== 'segredo-cliente') return send(400, { error: 'invalid_grant' })
        return send(200, {
          access_token: 'at-teste',
          refresh_token: 'rt-teste',
          expires_in: 3600,
          scope: 'openid email https://www.googleapis.com/auth/calendar.events',
          id_token: `${b64url({ alg: 'none' })}.${b64url({ iss: 'https://accounts.google.com', aud: CLIENT_ID, email: 'socio.a@gmail.test', nonce: esperado.nonce, exp: Math.floor(relogio / 1000) + 3600 })}.x`
        })
      }
      if (u.pathname === '/revoke') {
        googleEsperado.revogados.push(new URLSearchParams(raw).get('token') ?? '')
        return send(200, {})
      }
      const chave = req.headers['x-api-key'] ?? req.headers['xi-api-key'] ?? String(req.headers.authorization ?? '').replace('Bearer ', '')
      if (chave !== CHAVE_VALIDA) return send(401, { error: 'invalid key' })
      if (u.pathname === '/v1/models') return send(200, { data: [{ id: 'modelo-a' }, { id: 'modelo-b' }] })
      if (u.pathname === '/v1/voices') return send(200, { voices: [{ voice_id: 'v1' }, { voice_id: 'v2' }, { voice_id: 'v3' }] })
      send(404, {})
    })
  })
  await new Promise<void>((r) => mock.listen(0, '127.0.0.1', () => r()))
  mockBase = `http://127.0.0.1:${(mock.address() as any).port}`

  dir = mkdtempSync(join(tmpdir(), 'juris-cp-'))
  // A porta precisa ser conhecida antes para a URL pública (QR/callback): escolhe uma livre.
  const tmp = createServer()
  await new Promise<void>((r) => tmp.listen(0, '127.0.0.1', () => r()))
  const porta = (tmp.address() as any).port
  await new Promise<void>((r) => tmp.close(() => r()))
  base = `http://127.0.0.1:${porta}`
  cp = createControlPlane({
    dataDir: dir,
    publicUrl: base,
    masterKey: randomBytes(32),
    ambiente: 'teste',
    agora: () => relogio,
    google: { clientId: CLIENT_ID, clientSecret: 'segredo-cliente', authUrl: `${mockBase}/auth`, tokenUrl: `${mockBase}/token`, revokeUrl: `${mockBase}/revoke` },
    provedores: { anthropic: mockBase, openai: mockBase, elevenlabs: mockBase }
  })
  server = await cp.listen(porta)
})

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()))
  await new Promise<void>((r) => mock.close(() => r()))
  cp.close()
})

async function api(method: string, path: string, body?: unknown, token?: string) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual'
  })
  const txt = await r.text()
  let j: any = null
  try {
    j = JSON.parse(txt)
  } catch {
    j = txt
  }
  return { status: r.status, body: j, headers: r.headers }
}

function ultimoCodigo(email: string, finalidade: string) {
  return lerCaixaSaidaDev(dir)
    .filter((e) => e.para === email && e.finalidade === finalidade)
    .at(-1)?.codigo as string
}

async function criarConta(email: string, nome: string, senha = 'senha longa de teste 123') {
  expect((await api('POST', '/v1/auth/register', { email, senha, nome, aceiteTermos: true })).status).toBe(202)
  expect((await api('POST', '/v1/auth/login', { email, senha })).body.erro.codigo).toBe('EMAIL_NAO_VERIFICADO')
  expect((await api('POST', '/v1/auth/verify-email', { email, codigo: ultimoCodigo(email, 'verify') })).status).toBe(200)
  const l = await api('POST', '/v1/auth/login', { email, senha })
  expect(l.status).toBe(200)
  return l.body.token as string
}

describe('Control plane multiescritórios', () => {
  let tA = ''
  let tB = ''
  let tC = ''
  let escA = ''
  let escB = ''
  let userC = ''

  it('cadastro com e-mail verificado, login, criação de escritórios A e B (contexto vindo da sessão)', async () => {
    tA = await criarConta('socio.a@escritorio-a.test', 'Sócia A')
    tB = await criarConta('socio.b@escritorio-b.test', 'Sócio B')
    // Sem escritório escolhido, as rotas do escritório recusam.
    expect((await api('GET', '/v1/tenant', undefined, tA)).body.erro.codigo).toBe('ESCRITORIO_NAO_SELECIONADO')
    const a = await api('POST', '/v1/tenants', { nome: 'Escritório A (teste)', oabNumero: '999001', oabUf: 'SP', aceiteTermos: true, aceitePrivacidade: true }, tA)
    expect(a.status).toBe(201)
    escA = a.body.escritorio.id
    const b = await api('POST', '/v1/tenants', { nome: 'Escritório B (teste)', aceiteTermos: true, aceitePrivacidade: true }, tB)
    escB = b.body.escritorio.id
    expect(escA).not.toBe(escB)
    expect((await api('GET', '/v1/tenant', undefined, tA)).body.nome).toBe('Escritório A (teste)')
    expect((await api('GET', '/v1/tenant', undefined, tB)).body.nome).toBe('Escritório B (teste)')
    // Termos são obrigatórios.
    expect((await api('POST', '/v1/tenants', { nome: 'Sem termos' }, tB)).status).toBe(400)
  })

  it('sem login: TODAS as rotas protegidas respondem 401', async () => {
    const protegidas = cp.rotas.filter((r) => r.acesso !== 'publico')
    expect(protegidas.length).toBeGreaterThan(20)
    for (const r of protegidas) {
      const path = r.path.replace(/:(\w+)/g, (_m, p) => (p === 'provider' ? 'anthropic' : '00000000-0000-4000-8000-000000000000'))
      const res = await api(r.method, path, r.method === 'GET' || r.method === 'DELETE' ? undefined : {})
      expect(res.status, `${r.method} ${r.path}`).toBe(401)
      const falso = await api(r.method, path, r.method === 'GET' || r.method === 'DELETE' ? undefined : {}, 'token-inventado-'.padEnd(43, 'x'))
      expect(falso.status, `token falso ${r.method} ${r.path}`).toBe(401)
    }
  })

  it('B não acessa nada de A: escolher A, membros, pareamento e chaves (404) e tenantId do corpo é ignorado', async () => {
    expect((await api('POST', '/v1/session/tenant', { tenantId: escA }, tB)).status).toBe(404)
    const membrosA = await api('GET', '/v1/tenant/members', undefined, tA)
    const idSociaA = membrosA.body[0].userId
    expect((await api('PATCH', `/v1/tenant/members/${idSociaA}`, { papel: 'colaborador' }, tB)).status).toBe(404)
    expect((await api('DELETE', `/v1/tenant/members/${idSociaA}`, undefined, tB)).status).toBe(404)
    const par = await api('POST', '/v1/tenant/pairings', { finalidade: 'google' }, tA)
    expect((await api('GET', `/v1/tenant/pairings/${par.body.id}`, undefined, tB)).status).toBe(404)
    // A salva chave; B não vê, e enviar tenantId de A no corpo não muda o contexto.
    expect((await api('PUT', '/v1/tenant/integrations/anthropic/key', { apiKey: CHAVE_VALIDA }, tA)).body.chaveFinal).toBe('cdef')
    const intB = await api('GET', '/v1/tenant/integrations', undefined, tB)
    expect(intB.body.integracoes.find((i: any) => i.provider === 'anthropic').conectado).toBe(false)
    const putB = await api('PUT', '/v1/tenant/ai-settings', { tenantId: escA, claudeAtivo: true }, tB)
    expect(putB.status).toBe(409)
    expect((await api('POST', '/v1/tenant/integrations/anthropic/test', { tenantId: escA }, tB)).body.erro.codigo).toBe('NAO_CONECTADO')
    const membrosB = await api('GET', `/v1/tenant/members?tenantId=${escA}`, undefined, tB)
    expect(membrosB.body.every((m: any) => m.email.endsWith('@escritorio-b.test'))).toBe(true)
    const audB = await api('GET', '/v1/tenant/audit', undefined, tB)
    expect(audB.body.some((e: any) => e.acao === 'integracao.chave_salva')).toBe(false)
  })

  it('chave de IA: cifrada no banco, nunca devolvida, teste real contra o provedor (simulado) e revogação impede uso', async () => {
    const bytes = readFileSync(join(dir, 'control-plane.db'))
    expect(bytes.includes(Buffer.from(CHAVE_VALIDA))).toBe(false)
    const lista = await api('GET', '/v1/tenant/integrations', undefined, tA)
    expect(JSON.stringify(lista.body)).not.toContain(CHAVE_VALIDA)
    const t = await api('POST', '/v1/tenant/integrations/anthropic/test', {}, tA)
    expect(t.body.teste).toMatchObject({ ok: true })
    expect(t.body.teste.mensagem).toMatch(/2 modelo/)
    await api('PUT', '/v1/tenant/integrations/openai/key', { apiKey: 'sk-chave-errada-000000000000000' }, tA)
    const t2 = await api('POST', '/v1/tenant/integrations/openai/test', {}, tA)
    expect(t2.body.teste.ok).toBe(false)
    expect(t2.body.teste.mensagem).toMatch(/recusou/)
    await api('PUT', '/v1/tenant/integrations/elevenlabs/key', { apiKey: CHAVE_VALIDA }, tA)
    expect((await api('POST', '/v1/tenant/integrations/elevenlabs/test', {}, tA)).body.teste.mensagem).toMatch(/3 voz/)
    // Duas IAs: GPT só ativa com chave; "usar ambos" exige as duas e consentimento explícito para o segundo provedor.
    await api('PUT', '/v1/tenant/integrations/openai/key', { apiKey: CHAVE_VALIDA }, tA)
    const ia = await api('PUT', '/v1/tenant/ai-settings', { claudeAtivo: true, openaiAtivo: true, primario: 'openai', usarAmbos: true, consentimentoSegundoProvedor: true, orcamentoMensalBRL: 100 }, tA)
    expect(ia.body).toMatchObject({ claudeAtivo: true, openaiAtivo: true, primario: 'openai', revisor: 'anthropic', usarAmbos: true, consentimentoSegundoProvedor: true, modoDemonstracao: false })
    const iaB = await api('GET', '/v1/tenant/ai-settings', undefined, tB)
    expect(iaB.body).toMatchObject({ claudeAtivo: false, openaiAtivo: false, modoDemonstracao: true })
    // Revogar a chave desliga o provedor e impede novo teste/uso.
    await api('DELETE', '/v1/tenant/integrations/anthropic', undefined, tA)
    expect((await api('GET', '/v1/tenant/ai-settings', undefined, tA)).body).toMatchObject({ claudeAtivo: false, usarAmbos: false })
    expect((await api('POST', '/v1/tenant/integrations/anthropic/test', {}, tA)).body.erro.codigo).toBe('NAO_CONECTADO')
    // Auditoria registra a ação sem a chave.
    const aud = await api('GET', '/v1/tenant/audit', undefined, tA)
    expect(aud.body.some((e: any) => e.acao === 'integracao.revogada' && e.alvo === 'anthropic')).toBe(true)
    expect(JSON.stringify(aud.body)).not.toContain(CHAVE_VALIDA)
  })

  it('consumo e orçamento por escritório: alertas 50/80/100% e bloqueio no teto só para A', async () => {
    cp.registrarConsumo(escA, { provider: 'openai', tarefa: 'resumo', custoBRL: 85 })
    let u = await api('GET', '/v1/tenant/usage', undefined, tA)
    expect(u.body).toMatchObject({ totalBRL: 85, orcamentoMensalBRL: 100, alertas: [50, 80], bloqueado: false })
    cp.registrarConsumo(escA, { provider: 'openai', tarefa: 'resumo', custoBRL: 20 })
    u = await api('GET', '/v1/tenant/usage', undefined, tA)
    expect(u.body).toMatchObject({ alertas: [50, 80, 100], bloqueado: true })
    expect((await api('GET', '/v1/tenant/usage', undefined, tB)).body).toMatchObject({ totalBRL: 0, bloqueado: false })
  })

  it('convite, papéis no servidor (403) e membro removido perde acesso na hora', async () => {
    tC = await criarConta('assistente.c@escritorio-a.test', 'Assistente C')
    const inv = await api('POST', '/v1/tenant/invites', { email: 'assistente.c@escritorio-a.test', papel: 'assistente' }, tA)
    expect(inv.status).toBe(201)
    expect(JSON.stringify(inv.body)).not.toMatch(/codigo/i)
    // B não consegue usar convite de A (e-mail diferente) nem revogar convites de A.
    expect((await api('POST', '/v1/invites/accept', { codigo: ultimoCodigo('assistente.c@escritorio-a.test', 'invite') }, tB)).status).toBe(404)
    expect((await api('DELETE', `/v1/tenant/invites/${inv.body.id}`, undefined, tB)).status).toBe(404)
    const ac = await api('POST', '/v1/invites/accept', { codigo: ultimoCodigo('assistente.c@escritorio-a.test', 'invite') }, tC)
    expect(ac.body.escritorio.id).toBe(escA)
    expect((await api('POST', '/v1/session/tenant', { tenantId: escA }, tC)).status).toBe(200)
    userC = (await api('GET', '/v1/me', undefined, tC)).body.usuario.id
    expect((await api('GET', '/v1/tenant/members', undefined, tC)).status).toBe(200)
    expect((await api('PUT', '/v1/tenant/integrations/openai/key', { apiKey: CHAVE_VALIDA }, tC)).status).toBe(403)
    expect((await api('GET', '/v1/tenant/audit', undefined, tC)).status).toBe(403)
    expect((await api('POST', '/v1/tenant/invites', { email: 'x@y.test', papel: 'socio' }, tC)).status).toBe(403)
    // Não dá para rebaixar o único sócio.
    const idSociaA = (await api('GET', '/v1/me', undefined, tA)).body.usuario.id
    expect((await api('PATCH', `/v1/tenant/members/${idSociaA}`, { papel: 'advogado' }, tA)).body.erro.codigo).toBe('ULTIMO_SOCIO')
    // Remoção: efeito imediato na sessão já aberta de C.
    expect((await api('DELETE', `/v1/tenant/members/${userC}`, undefined, tA)).status).toBe(200)
    expect((await api('GET', '/v1/tenant/members', undefined, tC)).status).toBe(403)
    expect((await api('GET', '/v1/me', undefined, tC)).body).toMatchObject({ escritorios: [], escritorioAtivo: null })
    expect((await api('POST', '/v1/session/tenant', { tenantId: escA }, tC)).status).toBe(404)
  })

  it('QR Code: só o mesmo usuário/escritório aprova, expira em 5 min e é de uso único; sem segredo no QR', async () => {
    const p = await api('POST', '/v1/tenant/pairings', { finalidade: 'google' }, tA)
    expect(p.body.url).toMatch(new RegExp(`^${base}/pair/[0-9a-f-]{36}\\?n=[A-Za-z0-9_-]+$`))
    expect(p.body.url).not.toContain(tA)
    expect(p.body.alcancavelPorCelular).toBe(false) // 127.0.0.1 não é alcançável pelo celular
    const pagina = await fetch(p.body.url)
    expect(pagina.status).toBe(200)
    expect(await pagina.text()).toContain('Confirmar pareamento')
    const n = new URL(p.body.url).searchParams.get('n')!
    const form = (email: string, senha = 'senha longa de teste 123', nonce = n) =>
      fetch(`${base}/pair/${p.body.id}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ n: nonce, email, senha }),
        redirect: 'manual'
      })
    expect((await form('socio.a@escritorio-a.test', 'senha longa de teste 123', 'nonce-errado')).status).toBe(410)
    expect((await form('socio.b@escritorio-b.test')).status).toBe(403) // outro escritório
    expect((await api('GET', `/v1/tenant/pairings/${p.body.id}`, undefined, tA)).body.estado).toBe('pending')
    const ok = await form('socio.a@escritorio-a.test')
    expect(ok.status).toBe(303) // segue para o OAuth do Google (fluxo oficial)
    expect(ok.headers.get('location')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\?/)
    expect((await api('GET', `/v1/tenant/pairings/${p.body.id}`, undefined, tA)).body.estado).toBe('approved')
    expect((await form('socio.a@escritorio-a.test')).status).toBe(410) // uso único
    // Expiração.
    const p2 = await api('POST', '/v1/tenant/pairings', { finalidade: 'google' }, tA)
    relogio += 6 * 60_000
    expect((await fetch(p2.body.url)).status).toBe(410)
    expect((await api('GET', `/v1/tenant/pairings/${p2.body.id}`, undefined, tA)).body.estado).toBe('expired')
  })

  it('Google OAuth: PKCE S256, state de uso único ligado a escritório/usuário, tokens cifrados e revogação', async () => {
    const s = await api('POST', '/v1/tenant/integrations/google/start', { recursos: ['agenda'] }, tA)
    const u = new URL(s.body.authUrl)
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('scope')).toBe('openid email https://www.googleapis.com/auth/calendar.events')
    expect(u.searchParams.get('redirect_uri')).toBe(`${base}/v1/oauth/google/callback`)
    const state = u.searchParams.get('state')!
    googleEsperado.codigos.set('codigo-1', { challenge: u.searchParams.get('code_challenge')!, nonce: u.searchParams.get('nonce')! })
    expect((await fetch(`${base}/v1/oauth/google/callback?state=inventado&code=codigo-1`)).status).toBe(400)
    const cb = await fetch(`${base}/v1/oauth/google/callback?state=${state}&code=codigo-1`)
    expect(cb.status).toBe(200)
    const html = await cb.text()
    expect(html).toContain('socio.a@gmail.test')
    expect(html).not.toMatch(/rt-teste|at-teste/)
    expect((await fetch(`${base}/v1/oauth/google/callback?state=${state}&code=codigo-1`)).status).toBe(400) // replay
    const g = (await api('GET', '/v1/tenant/integrations', undefined, tA)).body.integracoes.find((i: any) => i.provider === 'google')
    expect(g).toMatchObject({ conectado: true, conta: 'socio.a@gmail.test' })
    expect((await api('GET', '/v1/tenant/integrations', undefined, tB)).body.integracoes.find((i: any) => i.provider === 'google').conectado).toBe(false)
    expect(readFileSync(join(dir, 'control-plane.db')).includes(Buffer.from('rt-teste'))).toBe(false)
    expect((await api('POST', '/v1/tenant/integrations/google/test', {}, tA)).body.teste.ok).toBe(true)
    await api('DELETE', '/v1/tenant/integrations/google', undefined, tA)
    expect(googleEsperado.revogados).toContain('rt-teste')
    expect((await api('POST', '/v1/tenant/integrations/google/test', {}, tA)).body.erro.codigo).toBe('NAO_CONECTADO')
    // Verificador PKCE errado é recusado pelo provedor → nada conectado.
    const s2 = await api('POST', '/v1/tenant/integrations/google/start', {}, tA)
    const u2 = new URL(s2.body.authUrl)
    googleEsperado.codigos.set('codigo-2', { challenge: 'outro-challenge', nonce: u2.searchParams.get('nonce')! })
    expect((await fetch(`${base}/v1/oauth/google/callback?state=${u2.searchParams.get('state')}&code=codigo-2`)).status).toBe(502)
  })

  it('sessão: logout revoga, inatividade expira; bloqueio após 5 senhas erradas; redefinição encerra sessões', async () => {
    const t = (await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'senha longa de teste 123' })).body.token
    expect((await api('POST', '/v1/auth/logout', {}, t)).status).toBe(200)
    expect((await api('GET', '/v1/me', undefined, t)).status).toBe(401)
    const t2 = (await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'senha longa de teste 123' })).body.token
    relogio += 13 * 3600_000
    expect((await api('GET', '/v1/me', undefined, t2)).body.erro.codigo).toBe('SESSAO_EXPIRADA')
    for (let i = 0; i < 5; i++) expect((await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'errada errada errada' })).status).toBe(401)
    expect((await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'senha longa de teste 123' })).status).toBe(423)
    relogio += 16 * 60_000
    const t3 = (await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'senha longa de teste 123' })).body.token
    expect((await api('POST', '/v1/auth/password-reset/request', { email: 'socio.b@escritorio-b.test' })).status).toBe(202)
    const r = await api('POST', '/v1/auth/password-reset/confirm', { email: 'socio.b@escritorio-b.test', codigo: ultimoCodigo('socio.b@escritorio-b.test', 'reset'), novaSenha: 'nova frase longa 456' })
    expect(r.status).toBe(200)
    expect((await api('GET', '/v1/me', undefined, t3)).status).toBe(401)
    tB = (await api('POST', '/v1/auth/login', { email: 'socio.b@escritorio-b.test', senha: 'nova frase longa 456' })).body.token
    expect((await api('POST', '/v1/session/tenant', { tenantId: escB }, tB)).status).toBe(200)
  })

  it('MFA: ativação com TOTP, login exige código e escritório pode exigir MFA da equipe', async () => {
    tA = (await api('POST', '/v1/auth/login', { email: 'socio.a@escritorio-a.test', senha: 'senha longa de teste 123' })).body.token
    await api('POST', '/v1/session/tenant', { tenantId: escA }, tA)
    expect((await api('PATCH', '/v1/tenant', { exigeMfa: true }, tA)).body.erro.codigo).toBe('MFA_PROPRIO_NECESSARIO')
    const setup = await api('POST', '/v1/me/mfa/setup', {}, tA)
    expect(setup.body.otpauth).toMatch(/^otpauth:\/\/totp\//)
    expect((await api('POST', '/v1/me/mfa/enable', { codigo: '000000' }, tA)).status).toBe(400)
    const codigo = totp(base32Decode(setup.body.segredo), relogio)
    expect((await api('POST', '/v1/me/mfa/enable', { codigo }, tA)).body.mfaAtivo).toBe(true)
    expect((await api('POST', '/v1/auth/login', { email: 'socio.a@escritorio-a.test', senha: 'senha longa de teste 123' })).body.erro.codigo).toBe('MFA_NECESSARIO')
    const l = await api('POST', '/v1/auth/login', { email: 'socio.a@escritorio-a.test', senha: 'senha longa de teste 123', codigoMfa: totp(base32Decode(setup.body.segredo), relogio) })
    expect(l.status).toBe(200)
    expect((await api('PATCH', '/v1/tenant', { exigeMfa: true }, tA)).body.exigeMfa).toBe(true)
    // Membro sem MFA (C readmitido) é barrado ao escolher o escritório.
    await api('POST', '/v1/tenant/invites', { email: 'assistente.c@escritorio-a.test', papel: 'assistente' }, tA)
    tC = (await api('POST', '/v1/auth/login', { email: 'assistente.c@escritorio-a.test', senha: 'senha longa de teste 123' })).body.token
    expect((await api('POST', '/v1/invites/accept', { codigo: ultimoCodigo('assistente.c@escritorio-a.test', 'invite') }, tC)).status).toBe(200)
    expect((await api('POST', '/v1/session/tenant', { tenantId: escA }, tC)).body.erro.codigo).toBe('MFA_OBRIGATORIO')
  })

  it('auditoria e caixa de saída não guardam senha, token, chave nem refresh token', async () => {
    const linhas = (cp.db.prepare('SELECT acao, detalhes FROM audit_events').all() as any[]).map((r) => JSON.stringify(r)).join('\n')
    for (const proibido of [CHAVE_VALIDA, 'rt-teste', 'at-teste', 'senha longa de teste', tA, tB]) expect(linhas).not.toContain(proibido)
    const sessoes = cp.db.prepare('SELECT token_hash FROM sessions').all() as any[]
    expect(sessoes.every((s) => /^[0-9a-f]{64}$/.test(s.token_hash))).toBe(true)
    const emails = JSON.stringify(lerCaixaSaidaDev(dir))
    expect(emails).not.toContain('senha longa de teste')
  })
})
