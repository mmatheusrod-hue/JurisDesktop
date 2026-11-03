// WhatsApp Business Platform por escritório: casos de docs/WHATSAPP_QR_MULTI_TENANT_CRITERIOS_TESTE.md.
// A Meta (Graph API) e a ElevenLabs são SIMULADAS por um servidor local; números e contatos são fictícios.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer, type Server } from 'node:http'
import { createHmac, randomBytes } from 'node:crypto'
import { createControlPlane, lerCaixaSaidaDev, type ControlPlane } from '../../src/server/app'

let relogio = Date.now()
const SEGREDO_APP = 'segredo-do-app-meta-teste'
const META = { appId: 'app-teste-123', appSecret: SEGREDO_APP, configId: 'cfg-embedded-1', verifyToken: 'token-verificacao-webhook', versao: 'v23.0' }
const WABA_A = '1110001'
const FONE_A = '2220001'
const WABA_B = '1110002'
const FONE_B = '2220002'
const CHAVE_VOZ = 'xi-chave-teste-0123456789abcdef'

// ── Graph API e ElevenLabs simuladas ─────────────────────────────────────
const graph = { revogados: new Set<string>(), enviados: [] as any[], falharEnvio: false, chamadas: 0 }
let mock: Server
let mockBase = ''

async function subirMock() {
  mock = createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      graph.chamadas++
      const u = new URL(req.url!, 'http://mock')
      const tok = String(req.headers.authorization ?? '').replace('Bearer ', '')
      const send = (s: number, b: unknown, tipo = 'application/json') => {
        res.writeHead(s, { 'content-type': tipo })
        res.end(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b))
      }
      if (u.pathname === '/v1/voices') return req.headers['xi-api-key'] === CHAVE_VOZ ? send(200, { voices: [{ voice_id: 'voz-1' }] }) : send(401, {})
      if (u.pathname.startsWith('/v1/text-to-speech/')) return req.headers['xi-api-key'] === CHAVE_VOZ ? send(200, Buffer.from('ID3-audio-falso'), 'audio/mpeg') : send(401, {})
      const p = u.pathname.replace('/v23.0', '')
      if (p === '/oauth/access_token') {
        if (u.searchParams.get('client_secret') !== SEGREDO_APP) return send(400, { error: { message: 'secret' } })
        const code = u.searchParams.get('code')
        return code === 'codigo-A' ? send(200, { access_token: 'tok-A' }) : code === 'codigo-B' ? send(200, { access_token: 'tok-B' }) : send(400, { error: { message: 'code' } })
      }
      if (graph.revogados.has(tok)) return send(401, { error: { code: 190, message: 'Error validating access token' } })
      if (p === `/${WABA_A}/phone_numbers`) return send(200, { data: [{ id: FONE_A }] })
      if (p === `/${WABA_B}/phone_numbers`) return send(200, { data: [{ id: FONE_B }] })
      if (p.endsWith('/subscribed_apps')) return send(200, { success: true })
      if (p === `/${FONE_A}` || p === `/${FONE_B}`) return send(200, { display_phone_number: '+55 14 90000-0001', verified_name: 'Escritório Fictício', code_verification_status: 'VERIFIED' })
      if (p.endsWith('/messages') && req.method === 'POST') {
        if (graph.falharEnvio) return send(500, { error: { message: 'temporário' } })
        graph.enviados.push({ fone: p.split('/')[1], token: tok, corpo: JSON.parse(raw) })
        return send(200, { messages: [{ id: `wamid.${graph.enviados.length}` }] })
      }
      send(404, {})
    })
  })
  await new Promise<void>((r) => mock.listen(0, '127.0.0.1', () => r()))
  mockBase = `http://127.0.0.1:${(mock.address() as any).port}`
}

async function subir(meta: boolean) {
  const dir = mkdtempSync(join(tmpdir(), 'juris-wa-'))
  const tmp = createServer()
  await new Promise<void>((r) => tmp.listen(0, '127.0.0.1', () => r()))
  const porta = (tmp.address() as any).port
  await new Promise<void>((r) => tmp.close(() => r()))
  const base = `http://127.0.0.1:${porta}`
  const cp = createControlPlane({
    dataDir: dir,
    publicUrl: base,
    masterKey: randomBytes(32),
    ambiente: 'teste',
    agora: () => relogio,
    meta: meta ? { ...META, graphBase: mockBase } : null,
    provedores: { elevenlabs: mockBase }
  })
  const server = await cp.listen(porta)
  return { cp, server, base, dir }
}

let com: Awaited<ReturnType<typeof subir>>
let sem: Awaited<ReturnType<typeof subir>>

beforeAll(async () => {
  await subirMock()
  com = await subir(true)
  sem = await subir(false)
})
afterAll(async () => {
  for (const x of [com, sem]) {
    await new Promise<void>((r) => x.server.close(() => r()))
    x.cp.close()
  }
  await new Promise<void>((r) => mock.close(() => r()))
})

async function api(base: string, method: string, path: string, body?: unknown, token?: string, headers: Record<string, string> = {}) {
  const r = await fetch(base + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  })
  const txt = await r.text()
  let j: any
  try {
    j = JSON.parse(txt)
  } catch {
    j = txt
  }
  return { status: r.status, body: j, headers: r.headers }
}

const SENHA = 'senha longa de teste 123'
async function conta(x: typeof com, email: string, nome: string) {
  await api(x.base, 'POST', '/v1/auth/register', { email, senha: SENHA, nome, aceiteTermos: true })
  const codigo = lerCaixaSaidaDev(x.dir).filter((e) => e.para === email && e.finalidade === 'verify').at(-1)!.codigo
  await api(x.base, 'POST', '/v1/auth/verify-email', { email, codigo })
  return (await api(x.base, 'POST', '/v1/auth/login', { email, senha: SENHA })).body.token as string
}
async function escritorio(x: typeof com, token: string, nome: string) {
  return (await api(x.base, 'POST', '/v1/tenants', { nome, aceiteTermos: true, aceitePrivacidade: true }, token)).body.escritorio.id as string
}

function assinar(corpo: string, segredo = SEGREDO_APP) {
  return 'sha256=' + createHmac('sha256', segredo).update(corpo).digest('hex')
}
function webhook(fone: string, msgs: { id: string; from: string; texto: string; ts?: number }[]) {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'x',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '5514900000001', phone_number_id: fone },
              contacts: msgs.map((m) => ({ wa_id: m.from, profile: { name: 'Contato Fictício' } })),
              messages: msgs.map((m) => ({ id: m.id, from: m.from, timestamp: String(Math.floor((m.ts ?? relogio) / 1000)), type: 'text', text: { body: m.texto } }))
            }
          }
        ]
      }
    ]
  })
}

describe('Caso 1–2: sem credenciais Meta', () => {
  it('estado "Não conectado"; Conectar vira "Aguardando configuração Meta" sem URL, token ou QR; pessoal é indisponível', async () => {
    const t = await conta(sem, 'socia@sem-meta.test', 'Sócia Sem Meta')
    await escritorio(sem, t, 'Escritório Sem Meta')
    const g = await api(sem.base, 'GET', '/v1/tenant/whatsapp', undefined, t)
    expect(g.body).toMatchObject({ estado: 'nao_configurado', rotuloEstado: 'Não conectado', metaConfigurada: false, modoDemonstracao: true })
    expect(g.body.modos.find((m: any) => m.id === 'pessoal').suportado).toBe(false)
    const c = await api(sem.base, 'POST', '/v1/tenant/whatsapp/connect', { modo: 'cloud_api' }, t)
    expect(c.body).toMatchObject({ estado: 'aguardando_configuracao', rotuloEstado: 'Aguardando configuração Meta', url: null })
    expect(c.body.instrucoes.length).toBeGreaterThan(3)
    expect(c.body).not.toHaveProperty('qr')
    expect(c.body).not.toHaveProperty('token')
    expect(c.body).not.toHaveProperty('sessaoId')
    const p = await api(sem.base, 'POST', '/v1/tenant/whatsapp/connect', { modo: 'pessoal' }, t)
    expect(p.status).toBe(400)
    expect(p.body.erro.codigo).toBe('MODO_NAO_SUPORTADO')
    expect((await api(sem.base, 'GET', '/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1')).status).toBe(403)
    expect((await api(sem.base, 'POST', '/v1/webhooks/whatsapp', '{}')).status).toBe(503)
  })
})

describe('Casos 3, 5–10 com a Meta simulada', () => {
  let tA = ''
  let tB = ''
  let tC = ''
  let escA = ''
  let escB = ''
  let leadA = ''
  let convA = ''

  it('Caso 3: cadastro oficial (Embedded Signup) — sessão de uso único, troca do código no servidor, prova por chamadas oficiais', async () => {
    tA = await conta(com, 'socia@a.test', 'Sócia A')
    escA = await escritorio(com, tA, 'Escritório A')
    tB = await conta(com, 'socio@b.test', 'Sócio B')
    escB = await escritorio(com, tB, 'Escritório B')
    const c = await api(com.base, 'POST', '/v1/tenant/whatsapp/connect', { modo: 'cloud_api' }, tA)
    expect(c.body.estado).toBe('aguardando_autenticacao')
    expect(c.body.url).toMatch(new RegExp(`^${com.base}/whatsapp/cadastro/[0-9a-f-]{36}\\?n=`))
    const pagina = await fetch(c.body.url)
    const html = await pagina.text()
    expect(pagina.headers.get('content-security-policy')).toContain('https://connect.facebook.net')
    expect(html).toContain('connect.facebook.net/pt_BR/sdk.js')
    expect(html).toContain(META.configId)
    expect(html).not.toContain(SEGREDO_APP)
    const n = new URL(c.body.url).searchParams.get('n')
    const concluir = (nonce: string | null, code = 'codigo-A', waba = WABA_A, fone = FONE_A) =>
      api(com.base, 'POST', `/whatsapp/cadastro/${c.body.sessaoId}/concluir`, { n: nonce, code, evento: 'FINISH', wabaId: waba, phoneNumberId: fone })
    expect((await concluir('nonce-errado')).status).toBe(410)
    const ok = await concluir(n)
    expect(ok.body.conectado).toBe(true)
    expect((await concluir(n)).status).toBe(410) // uso único
    const v = await api(com.base, 'GET', '/v1/tenant/whatsapp', undefined, tA)
    expect(v.body).toMatchObject({ estado: 'ativo', rotuloEstado: 'Ativo', numero: '+55 14 90000-0001', modoDemonstracao: false })
    expect(readFileSync(join(com.dir, 'control-plane.db')).includes(Buffer.from('tok-A'))).toBe(false)
    expect((await api(com.base, 'GET', '/v1/tenant/whatsapp', undefined, tB)).body.estado).toBe('nao_configurado')
  })

  it('Caso 9: número já usado por outro escritório é recusado com orientação; cadastro cancelado não conecta', async () => {
    const c = await api(com.base, 'POST', '/v1/tenant/whatsapp/connect', { modo: 'coexistencia' }, tB)
    const n = new URL(c.body.url).searchParams.get('n')
    const r = await api(com.base, 'POST', `/whatsapp/cadastro/${c.body.sessaoId}/concluir`, { n, code: 'codigo-B', evento: 'FINISH', wabaId: WABA_A, phoneNumberId: FONE_A })
    expect(r.status).toBe(409)
    expect(r.body.erro.mensagem).toMatch(/outro escritório/)
    expect((await api(com.base, 'GET', '/v1/tenant/whatsapp', undefined, tB)).body).toMatchObject({ estado: 'erro' })
    const c2 = await api(com.base, 'POST', '/v1/tenant/whatsapp/connect', { modo: 'coexistencia' }, tB)
    const n2 = new URL(c2.body.url).searchParams.get('n')
    expect((await api(com.base, 'POST', `/whatsapp/cadastro/${c2.body.sessaoId}/concluir`, { n: n2, code: null, evento: 'CANCEL' })).status).toBe(400)
    expect((await api(com.base, 'GET', '/v1/tenant/whatsapp', undefined, tB)).body.estado).toBe('desconectado')
  })

  it('Webhook: handshake, assinatura X-Hub-Signature-256, roteamento pelo número, desconhecido descartado, idempotência e reenvio antigo', async () => {
    expect(await (await fetch(`${com.base}/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${META.verifyToken}&hub.challenge=desafio42`)).text()).toBe('desafio42')
    expect((await api(com.base, 'GET', '/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=1')).status).toBe(403)
    const corpo = webhook(FONE_A, [{ id: 'wamid.IN1', from: '5514999990001', texto: 'Olá' }])
    expect((await api(com.base, 'POST', '/v1/webhooks/whatsapp', corpo)).status).toBe(401)
    expect((await api(com.base, 'POST', '/v1/webhooks/whatsapp', corpo, undefined, { 'x-hub-signature-256': assinar(corpo, 'outro-segredo') })).status).toBe(401)
    const ok = await api(com.base, 'POST', '/v1/webhooks/whatsapp', corpo, undefined, { 'x-hub-signature-256': assinar(corpo) })
    expect(ok.body).toMatchObject({ recebido: true, processadas: 1 })
    const dup = await api(com.base, 'POST', '/v1/webhooks/whatsapp', corpo, undefined, { 'x-hub-signature-256': assinar(corpo) })
    expect(dup.body.processadas).toBe(0) // reentrega não duplica
    const conversas = (await api(com.base, 'GET', '/v1/tenant/whatsapp/conversas', undefined, tA)).body
    expect(conversas).toHaveLength(1)
    convA = conversas[0].id
    expect(conversas[0].contato).toBe('+55 •••• 0001')
    const msgs = (await api(com.base, 'GET', `/v1/tenant/whatsapp/conversas/${convA}`, undefined, tA)).body.mensagens
    expect(msgs.filter((m: any) => m.direcao === 'entrada')).toHaveLength(1)
    expect(msgs.find((m: any) => m.direcao === 'saida').texto).toMatch(/assistente automático[\s\S]*não um advogado[\s\S]*SIM[\s\S]*HUMANO[\s\S]*SAIR/)
    expect((await api(com.base, 'GET', '/v1/tenant/whatsapp/conversas', undefined, tB)).body).toEqual([])
    const desconhecido = webhook('9999999', [{ id: 'wamid.X', from: '5511900000000', texto: 'oi' }])
    expect((await api(com.base, 'POST', '/v1/webhooks/whatsapp', desconhecido, undefined, { 'x-hub-signature-256': assinar(desconhecido) })).body).toMatchObject({ processadas: 0, ignoradas: 1 })
    const antigo = webhook(FONE_A, [{ id: 'wamid.VELHO', from: '5514999990001', texto: 'oi', ts: relogio - 8 * 24 * 3600_000 }])
    expect((await api(com.base, 'POST', '/v1/webhooks/whatsapp', antigo, undefined, { 'x-hub-signature-256': assinar(antigo) })).body).toMatchObject({ processadas: 0, ignoradas: 1 })
    const met = (await api(com.base, 'GET', '/v1/tenant/whatsapp/metricas', undefined, tA)).body
    expect(met).toMatchObject({ conversas: 1, mensagensRecebidas: 1 })
    expect((await api(com.base, 'GET', '/v1/tenant/whatsapp/metricas', undefined, tB)).body).toMatchObject({ conversas: 0, mensagensRecebidas: 0 })
  })

  it('Envio oficial: só dentro da janela de 24 h e com número ativo; falha temporária tenta 3x e vai para DLQ', async () => {
    let r = await com.cp.processarFila()
    expect(r.enviados).toBe(1) // aviso de automação + pedido de consentimento
    expect(graph.enviados.at(-1)).toMatchObject({ fone: FONE_A, token: 'tok-A', corpo: { messaging_product: 'whatsapp', to: '5514999990001', type: 'text' } })
    // Consentimento → próxima pergunta.
    const sim = webhook(FONE_A, [{ id: 'wamid.IN2', from: '5514999990001', texto: 'SIM' }])
    await api(com.base, 'POST', '/v1/webhooks/whatsapp', sim, undefined, { 'x-hub-signature-256': assinar(sim) })
    graph.falharEnvio = true
    for (let i = 0; i < 3; i++) {
      await com.cp.processarFila()
      relogio += 5 * 60_000
    }
    graph.falharEnvio = false
    const falhas = (await api(com.base, 'GET', '/v1/tenant/whatsapp/metricas', undefined, tA)).body.filaComFalha
    expect(falhas).toBe(1)
    // Resposta humana fora da janela de 24 h é bloqueada (regra da Meta).
    relogio += 25 * 3600_000
    // Após 25 h as sessões expiram por inatividade (12 h): novo login, como na vida real.
    tA = (await api(com.base, 'POST', '/v1/auth/login', { email: 'socia@a.test', senha: SENHA })).body.token
    await api(com.base, 'POST', '/v1/session/tenant', { tenantId: escA }, tA)
    tB = (await api(com.base, 'POST', '/v1/auth/login', { email: 'socio@b.test', senha: SENHA })).body.token
    await api(com.base, 'POST', '/v1/session/tenant', { tenantId: escB }, tB)
    const fora = await api(com.base, 'POST', `/v1/tenant/whatsapp/conversas/${convA}/responder`, { texto: 'Olá, aqui é a advogada.' }, tA)
    expect(fora.body.erro.codigo).toBe('FORA_DA_JANELA')
  })

  it('Caso 9: token revogado na Meta vira "Autorização expirada" com orientação; desconectar libera o número', async () => {
    graph.revogados.add('tok-A')
    const v = await api(com.base, 'POST', '/v1/tenant/whatsapp/verify', {}, tA)
    expect(v.body).toMatchObject({ estado: 'expirado', rotuloEstado: 'Autorização expirada' })
    expect(v.body.ultimoErro).toMatch(/Conectar número/)
    graph.revogados.delete('tok-A')
    expect((await api(com.base, 'POST', '/v1/tenant/whatsapp/verify', {}, tA)).body.estado).toBe('ativo') // reconexão/reverificação recuperável
  })

  it('Casos 6–7: simulador DEMO — consentimento antes da triagem, HUMANO pausa, SAIR bloqueia; nada sai para a rede', async () => {
    const antes = graph.chamadas
    const s = (texto: string, contato = 'DEMO-5514900000101', idMensagem?: string) => api(com.base, 'POST', '/v1/tenant/whatsapp/simular', { contato, texto, idMensagem }, tA)
    expect((await api(com.base, 'POST', '/v1/tenant/whatsapp/simular', { contato: '5511999999999', texto: 'oi' }, tA)).body.erro.codigo).toBe('SOMENTE_DEMO')
    const r1 = await s('Bom dia, preciso de ajuda')
    expect(r1.body.modo).toBe('MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP')
    expect(r1.body.respostas[0]).toMatch(/assistente automático/)
    const r2 = await s('fui demitido')
    expect(r2.body.respostas[0]).toMatch(/consentimento/) // sem consentimento, não há triagem
    expect(r2.body.conversa.consentimento).toBe('pendente')
    // HUMANO pausa a automação.
    const h = await s('HUMANO', 'DEMO-5514900000102')
    expect(h.body.conversa.estado).toBe('atendimento_humano')
    expect((await s('alô?', 'DEMO-5514900000102')).body.respostas).toEqual([])
    // SAIR = opt-out: sem automação e sem respostas humanas.
    await s('SAIR', 'DEMO-5514900000103')
    const depois = await s('oi de novo', 'DEMO-5514900000103')
    expect(depois.body.respostas).toEqual([])
    expect(depois.body.conversa.optOut).toBe(true)
    expect((await api(com.base, 'POST', `/v1/tenant/whatsapp/conversas/${depois.body.conversaId}/responder`, { texto: 'oi' }, tA)).body.erro.codigo).toBe('OPT_OUT')
    // Triagem completa → lead somente no escritório A; mensagem duplicada não duplica.
    await s('SIM')
    await s('Maria Fictícia DEMO')
    await s('1')
    await s('Fui dispensada sem receber as verbas.', undefined, 'DEMO-msg-relato')
    expect((await s('Fui dispensada sem receber as verbas.', undefined, 'DEMO-msg-relato')).body.duplicada).toBe(true)
    const fim = await s('SIM')
    expect(fim.body.respostas[0]).toMatch(/advogad/)
    expect(fim.body.conversa.resumoAtendente).toMatch(/Lead criado \(Trabalhista\)/)
    const leads = (await api(com.base, 'GET', '/v1/tenant/leads', undefined, tA)).body
    expect(leads).toHaveLength(1)
    leadA = leads[0].id
    expect(leads[0]).toMatchObject({ nome: 'Maria Fictícia DEMO', area: 'Trabalhista', estado: 'triagem_concluida', demo: true })
    expect((await api(com.base, 'GET', '/v1/tenant/leads', undefined, tB)).body).toEqual([])
    expect((await api(com.base, 'GET', `/v1/tenant/leads/${leadA}`, undefined, tB)).status).toBe(404)
    expect((await api(com.base, 'POST', `/v1/tenant/leads/${leadA}/transicao`, { para: 'reuniao_solicitada' }, tB)).status).toBe(404)
    await com.cp.processarFila()
    expect(graph.chamadas).toBe(antes) // demonstração nunca chama a Meta
    const db = readFileSync(join(com.dir, 'control-plane.db'))
    expect(db.includes(Buffer.from('Fui dispensada'))).toBe(false) // conteúdo cifrado por escritório
  })

  it('Caso 8: funil com gates humanos validados pelo servidor e checklist documental', async () => {
    tC = await conta(com, 'assistente@a.test', 'Assistente C')
    await api(com.base, 'POST', '/v1/tenant/invites', { email: 'assistente@a.test', papel: 'assistente' }, tA)
    const codigo = lerCaixaSaidaDev(com.dir).filter((e) => e.para === 'assistente@a.test' && e.finalidade === 'invite').at(-1)!.codigo
    await api(com.base, 'POST', '/v1/invites/accept', { codigo }, tC)
    await api(com.base, 'POST', '/v1/session/tenant', { tenantId: escA }, tC)
    const ir = (token: string, para: string, extra: Record<string, unknown> = {}) => api(com.base, 'POST', `/v1/tenant/leads/${leadA}/transicao`, { para, ...extra }, token)
    expect((await ir(tC, 'reuniao_solicitada')).body.eventos.at(-1).nota).toMatch(/SIMULADO: Google Agenda não conectado/)
    expect((await ir(tC, 'reuniao_realizada')).status).toBe(200)
    // Assistente não decide contratação, mesmo declarando papel "humano"/"socio" no corpo.
    const neg = await ir(tC, 'contratado', { papel: 'socio', humano: true })
    expect(neg.status).toBe(403)
    expect(neg.body.erro.codigo).toBe('GATE_HUMANO')
    expect((await ir(tA, 'protocolado')).body.erro.codigo).toBe('TRANSICAO_INVALIDA')
    await ir(tA, 'contratado')
    await ir(tA, 'conflitos_verificados')
    const docs = await ir(tC, 'documentos_solicitados')
    expect(docs.body.checklist.map((i: any) => i.item)).toContain('Carteira de trabalho (CTPS)')
    expect((await ir(tA, 'documentos_conferidos')).body.erro.codigo).toBe('CHECKLIST_INCOMPLETO')
    for (const i of docs.body.checklist) await api(com.base, 'PATCH', `/v1/tenant/leads/${leadA}/checklist/${i.id}`, { recebido: true }, tC)
    expect((await ir(tC, 'documentos_conferidos')).status).toBe(403)
    await ir(tA, 'documentos_conferidos')
    await ir(tC, 'minuta_em_revisao')
    expect((await ir(tC, 'minuta_aprovada')).status).toBe(403)
    await ir(tA, 'minuta_aprovada')
    const fim = await ir(tA, 'protocolado')
    expect(fim.body.estado).toBe('protocolado')
    const humanos = fim.body.eventos.filter((e: any) => e.humano)
    expect(humanos.map((e: any) => e.para)).toEqual(expect.arrayContaining(['contratado', 'documentos_conferidos', 'minuta_aprovada', 'protocolado']))
    expect(humanos.filter((e: any) => ['contratado', 'minuta_aprovada', 'protocolado'].includes(e.para)).every((e: any) => e.papel === 'socio' && e.por === 'Sócia A')).toBe(true)
  })

  it('Caso 10: ElevenLabs gera só áudio de teste autorizado', async () => {
    await api(com.base, 'PUT', '/v1/tenant/integrations/elevenlabs/key', { apiKey: CHAVE_VOZ }, tA)
    expect((await api(com.base, 'POST', '/v1/tenant/integrations/elevenlabs/audio-teste', {}, tA)).body.erro.codigo).toBe('CONSENTIMENTO_NECESSARIO')
    const a = await api(com.base, 'POST', '/v1/tenant/integrations/elevenlabs/audio-teste', { consentimento: true }, tA)
    expect(a.body).toMatchObject({ mime: 'audio/mpeg' })
    expect(Buffer.from(a.body.audioBase64, 'base64').toString()).toBe('ID3-audio-falso')
    expect((await api(com.base, 'POST', '/v1/tenant/integrations/elevenlabs/audio-teste', { consentimento: true }, tB)).body.erro.codigo).toBe('NAO_CONECTADO')
  })

  it('Caso 12: auditoria e logs sem conteúdo de mensagens, tokens ou segredos', async () => {
    const linhas = JSON.stringify(com.cp.db.prepare('SELECT * FROM audit_events').all()) + JSON.stringify(com.cp.db.prepare('SELECT * FROM webhook_events').all())
    for (const proibido of ['tok-A', SEGREDO_APP, 'Fui dispensada', 'Maria Fictícia', '5514999990001']) expect(linhas).not.toContain(proibido)
  })
})
