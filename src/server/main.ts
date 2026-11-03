// Ponto de entrada do control plane. Por padrão escuta SOMENTE em 127.0.0.1.
// Variáveis: JURIS_CP_DATA_DIR, JURIS_CP_HOST, JURIS_CP_PORT, JURIS_CP_PUBLIC_URL, JURIS_CP_MASTER_KEY (base64, 32 bytes),
//            JURIS_CP_AMBIENTE (desenvolvimento|teste|producao), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { createControlPlane } from './app'

const ambiente = (process.env.JURIS_CP_AMBIENTE as 'desenvolvimento' | 'teste' | 'producao') || 'desenvolvimento'
const dataDir =
  process.env.JURIS_CP_DATA_DIR || (process.env.APPDATA ? join(process.env.APPDATA, 'JurisDesktop-ControlPlane') : join(homedir(), '.juris-control-plane'))
const host = process.env.JURIS_CP_HOST || '127.0.0.1'
const port = Number(process.env.JURIS_CP_PORT ?? 8790)

const LOOPBACK = ['127.0.0.1', 'localhost', '::1']
if (!LOOPBACK.includes(host) && process.env.JURIS_CP_PERMITIR_REDE !== '1') {
  console.error(
    `Recusado: o control plane só escuta em 127.0.0.1 nesta fase. Para expor em rede é obrigatório TLS, cofre de segredos, Postgres/RLS e checklist de segurança (docs/SAAS_MULTI_TENANT_PLANO.md, Fase 5).`
  )
  process.exit(2)
}

function chaveMestra(): Buffer {
  if (process.env.JURIS_CP_MASTER_KEY) {
    const k = Buffer.from(process.env.JURIS_CP_MASTER_KEY, 'base64')
    if (k.length !== 32) throw new Error('JURIS_CP_MASTER_KEY deve ter 32 bytes em base64.')
    return k
  }
  if (ambiente === 'producao') throw new Error('Em produção a chave-mestra deve vir de um cofre/variável de ambiente (JURIS_CP_MASTER_KEY).')
  // Desenvolvimento: chave local fora do repositório, criada uma vez.
  mkdirSync(dataDir, { recursive: true })
  const f = join(dataDir, 'master.key')
  if (!existsSync(f)) writeFileSync(f, randomBytes(32).toString('base64'), { mode: 0o600 })
  return Buffer.from(readFileSync(f, 'utf8').trim(), 'base64')
}

async function main() {
  const cp0 = { host, port }
  const google =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          // Bases alternativas só valem em ambiente de teste automatizado.
          ...(ambiente === 'teste' && process.env.JURIS_CP_GOOGLE_AUTH_URL ? { authUrl: process.env.JURIS_CP_GOOGLE_AUTH_URL } : {}),
          ...(ambiente === 'teste' && process.env.JURIS_CP_GOOGLE_TOKEN_URL ? { tokenUrl: process.env.JURIS_CP_GOOGLE_TOKEN_URL } : {})
        }
      : null
  const provedores =
    ambiente === 'teste' && process.env.JURIS_CP_PROVEDORES_BASE
      ? { anthropic: process.env.JURIS_CP_PROVEDORES_BASE, openai: process.env.JURIS_CP_PROVEDORES_BASE, elevenlabs: process.env.JURIS_CP_PROVEDORES_BASE }
      : undefined
  const meta =
    process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_CONFIG_ID && process.env.META_WEBHOOK_VERIFY_TOKEN
      ? {
          appId: process.env.META_APP_ID,
          appSecret: process.env.META_APP_SECRET,
          configId: process.env.META_CONFIG_ID,
          verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
          versao: process.env.META_GRAPH_VERSION || undefined,
          ...(ambiente === 'teste' && process.env.JURIS_CP_META_GRAPH_BASE ? { graphBase: process.env.JURIS_CP_META_GRAPH_BASE } : {})
        }
      : null
  // Porta 0 = escolhida pelo sistema (testes). O endereço público é ajustado depois de conhecer a porta.
  let publicUrl = process.env.JURIS_CP_PUBLIC_URL || ''
  const cp = createControlPlane({ dataDir, publicUrl: publicUrl || `http://${host}:${port}`, masterKey: chaveMestra(), ambiente, google, provedores, meta })
  const server = await cp.listen(cp0.port, host)
  const addr = server.address()
  const realPort = typeof addr === 'object' && addr ? addr.port : port
  if (!publicUrl && realPort !== port) {
    // Recria com a URL correta quando a porta foi escolhida pelo sistema.
    server.close()
    cp.close()
    publicUrl = `http://${host}:${realPort}`
    const cp2 = createControlPlane({ dataDir, publicUrl, masterKey: chaveMestra(), ambiente, google, provedores, meta })
    await cp2.listen(realPort, host)
  }
  console.log(JSON.stringify({ pronto: true, url: `http://${host}:${realPort}`, ambiente, dataDir, emailSimulado: ambiente !== 'producao', googleConfigurado: !!google, metaConfigurada: !!meta }))
}

main().catch((e) => {
  console.error('Falha ao iniciar o control plane:', e?.message ?? e)
  process.exit(1)
})
