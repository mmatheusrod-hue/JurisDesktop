// Integrações do escritório ativo. Chaves são enviadas ao servidor e NUNCA voltam para esta tela.
import { useEffect, useState } from 'react'
import { Plug, CheckCircle2, XCircle, RefreshCw, Trash2, Smartphone, ExternalLink, Bot, Mic, MessageCircle, CalendarDays, Wallet } from 'lucide-react'
import { call } from '../api'
import { PageHeader, Card, Badge, Field, ErrorNote, Loading, useToast } from '../ui'
import { useAsync, fmtDateTime } from '../lib'
import { QrSvg } from './Conta'

type Integ = {
  provider: string
  nome: string
  estado: string
  conectado: boolean
  chaveFinal: string | null
  conta: string | null
  escopos: string[]
  ultimoTeste: { em: string; ok: boolean; mensagem: string | null } | null
  motivo?: string
}

const ESTADO: Record<string, { rotulo: string; cor: 'green' | 'gray' | 'amber' | 'red' }> = {
  conectado: { rotulo: 'Conectado', cor: 'green' },
  nao_conectado: { rotulo: 'Não conectado', cor: 'gray' },
  revogado: { rotulo: 'Revogado', cor: 'amber' },
  indisponivel: { rotulo: 'Aguardando configuração Meta', cor: 'amber' }
}

const CONSOLE: Record<string, string> = {
  anthropic: 'Crie a chave em console.anthropic.com → API Keys. Assinatura Claude Pro/Max não é a mesma coisa que créditos de API.',
  openai: 'Crie a chave em platform.openai.com → API keys. ChatGPT Plus/Pro não inclui créditos da API.',
  elevenlabs: 'Crie a chave em elevenlabs.io → Developers → API Keys, com permissão de leitura de vozes e conversão de texto em fala.'
}

export function Integracoes({ permissoes }: { permissoes: string[] }) {
  const toast = useToast()
  const { data, reload, error } = useAsync(() => call('integracoes.listar'), [])
  const gerencia = permissoes.includes('integracoes.gerenciar')
  if (error) return <ErrorNote error={String(error)} />
  if (!data) return <Loading />
  const lista = data.integracoes as Integ[]
  const google = lista.find((i) => i.provider === 'google')!
  const whatsapp = lista.find((i) => i.provider === 'whatsapp')!
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHeader title="Integrações" sub="Conexões deste escritório. Cada escritório conecta as próprias contas e paga as próprias APIs." />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))' }}>
        <GoogleCard g={google} configurado={data.googleConfigurado} alcancavel={data.alcancavelPorCelular} onChange={reload} />
        <Card title={<span className="row"><MessageCircle size={16} /> {whatsapp.nome}</span>} actions={<EstadoBadge e={whatsapp.estado} />}>
          <div className="stack small">
            <p>{whatsapp.motivo}</p>
            <p className="muted">
              O número será conectado pelo cadastro oficial da Meta (WhatsApp Business Platform). Não usamos WhatsApp Web, cópia de sessão nem QR não oficial.
            </p>
            <button className="btn" disabled title="Depende da configuração Meta do escritório">Conectar número</button>
          </div>
        </Card>
        {(['anthropic', 'openai', 'elevenlabs'] as const).map((p) => (
          <ChaveCard key={p} i={lista.find((x) => x.provider === p)!} gerencia={gerencia} onChange={reload} toast={toast} />
        ))}
      </div>
      <IaEscritorio gerencia={permissoes.includes('ia.configurar')} lista={lista} />
      {permissoes.includes('consumo.ver') && <Consumo />}
    </div>
  )
}

function EstadoBadge({ e }: { e: string }) {
  const s = ESTADO[e] ?? { rotulo: e, cor: 'gray' as const }
  return <Badge color={s.cor}>{s.rotulo}</Badge>
}

function UltimoTeste({ t }: { t: Integ['ultimoTeste'] }) {
  if (!t) return <span className="small muted">Conexão ainda não testada.</span>
  return (
    <span className="small row" style={{ gap: 6, alignItems: 'flex-start' }} role="status">
      {t.ok ? <CheckCircle2 size={14} color="var(--success, #16a34a)" /> : <XCircle size={14} color="var(--danger)" />}
      <span>
        {t.mensagem} <span className="muted">({fmtDateTime(t.em)})</span>
      </span>
    </span>
  )
}

function ChaveCard({ i, gerencia, onChange, toast }: { i: Integ; gerencia: boolean; onChange: () => void; toast: (t: string, k?: any) => void }) {
  const [chave, setChave] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const Icon = i.provider === 'elevenlabs' ? Mic : Bot
  const executar = async (fn: () => Promise<unknown>, ok?: string) => {
    setErr(null)
    setBusy(true)
    try {
      await fn()
      if (ok) toast(ok, 'success')
      onChange()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card title={<span className="row"><Icon size={16} /> {i.nome}</span>} actions={<EstadoBadge e={i.estado} />}>
      <div className="stack">
        {i.conectado && (
          <div className="small">
            Chave terminada em <b className="mono">{i.chaveFinal}</b> — guardada cifrada no servidor e nunca exibida.
          </div>
        )}
        <UltimoTeste t={i.ultimoTeste} />
        {gerencia ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              executar(async () => {
                await call('integracoes.salvarChave', i.provider, chave)
                setChave('')
              }, 'Chave salva. Clique em "Testar conexão" para confirmar com o provedor.')
            }}
          >
            <Field label={i.conectado ? 'Substituir chave de API' : 'Chave de API do escritório'} htmlFor={`k-${i.provider}`} hint={CONSOLE[i.provider]}>
              <input id={`k-${i.provider}`} className="input mono" type="password" autoComplete="off" spellCheck={false} value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Cole a chave aqui" />
            </Field>
            <div className="row wrap">
              <button className="btn btn-primary btn-sm" type="submit" disabled={busy || chave.trim().length < 20}>Salvar chave</button>
              <button className="btn btn-sm" type="button" disabled={busy || !i.conectado} onClick={() => executar(async () => { const r: any = await call('integracoes.testar', i.provider); toast(r.teste.mensagem, r.teste.ok ? 'success' : 'error') })}>
                <RefreshCw size={13} /> Testar conexão
              </button>
              <button className="btn btn-danger btn-sm" type="button" disabled={busy || !i.conectado} onClick={() => executar(() => call('integracoes.revogar', i.provider), 'Chave revogada; o uso deste provedor foi desligado.')}>
                <Trash2 size={13} /> Revogar
              </button>
            </div>
          </form>
        ) : (
          <p className="small muted">Somente sócios/administradores do escritório conectam ou revogam chaves.</p>
        )}
        <ErrorNote error={err} />
      </div>
    </Card>
  )
}

function GoogleCard({ g, configurado, alcancavel, onChange }: { g: Integ; configurado: boolean; alcancavel: boolean; onChange: () => void }) {
  const toast = useToast()
  const [qr, setQr] = useState<{ id: string; expiraEm: string; qr: string[]; alcancavelPorCelular: boolean } | null>(null)
  const [estadoQr, setEstadoQr] = useState<string>('pending')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!qr) return
    const t = setInterval(async () => {
      try {
        const s: any = await call('integracoes.statusPareamento', qr.id)
        setEstadoQr(s.estado)
        if (s.estado !== 'pending') {
          clearInterval(t)
          onChange()
        }
      } catch {
        clearInterval(t)
      }
    }, 2500)
    return () => clearInterval(t)
  }, [qr, onChange])

  const executar = async (fn: () => Promise<unknown>) => {
    setErr(null)
    setBusy(true)
    try {
      await fn()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={<span className="row"><CalendarDays size={16} /> {g.nome}</span>} actions={<EstadoBadge e={g.estado} />}>
      <div className="stack">
        {g.conectado ? (
          <div className="small">
            Conectado como <b>{g.conta}</b>
            <div className="muted">Permissões: {g.escopos.filter((s) => s.startsWith('https')).map((s) => s.split('/').pop()).join(', ') || 'login'}</div>
          </div>
        ) : (
          <p className="small muted">Cada pessoa conecta a própria conta Google deste escritório. Usamos o login oficial do Google (OAuth com PKCE) no navegador do sistema.</p>
        )}
        {!configurado && (
          <p className="small" style={{ background: '#fff7e6', border: '1px solid #f3d19e', borderRadius: 8, padding: '8px 10px' }}>
            O servidor ainda não tem o cliente OAuth do Google (Google Cloud). Até lá, a conexão fica indisponível — nada é simulado.
          </p>
        )}
        <UltimoTeste t={g.ultimoTeste} />
        <div className="row wrap">
          <button className="btn btn-primary btn-sm" disabled={busy || !configurado} onClick={() => executar(async () => { await call('integracoes.googleConectar', ['agenda']); toast('Abrimos o Google no seu navegador. Conclua a autorização lá.', 'info') })}>
            <ExternalLink size={13} /> {g.conectado ? 'Reconectar' : 'Conectar Google Agenda'}
          </button>
          <button className="btn btn-sm" disabled={busy} onClick={() => executar(async () => { setEstadoQr('pending'); setQr(await call('integracoes.parearCelular')) })}>
            <Smartphone size={13} /> Conectar pelo celular
          </button>
          {g.conectado && (
            <>
              <button className="btn btn-sm" disabled={busy} onClick={() => executar(async () => { const r: any = await call('integracoes.testar', 'google'); toast(r.teste.mensagem, r.teste.ok ? 'success' : 'error'); onChange() })}>
                <RefreshCw size={13} /> Testar
              </button>
              <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => executar(async () => { await call('integracoes.revogar', 'google'); onChange() })}>
                <Trash2 size={13} /> Revogar
              </button>
            </>
          )}
        </div>
        {qr && (
          <div className="row" style={{ alignItems: 'flex-start', gap: 14 }} aria-label="Pareamento pelo celular">
            <QrSvg linhas={qr.qr} tamanho={150} titulo="QR Code de pareamento (sem senha nem chave)" />
            <div className="stack small" style={{ gap: 6 }}>
              <b>{estadoQr === 'pending' ? 'Aguardando confirmação no celular' : estadoQr === 'approved' ? 'Aprovado no celular' : 'QR expirado — gere outro'}</b>
              <span className="muted">Vale até {fmtDateTime(qr.expiraEm)}. Só funciona para você, neste escritório, uma única vez. O QR não contém senha, token nem chave.</span>
              {!qr.alcancavelPorCelular && !alcancavel && (
                <span style={{ color: 'var(--danger)' }}>
                  Atenção: o servidor está em 127.0.0.1 (este computador). O celular só alcançará o QR quando o servidor tiver endereço HTTPS próprio (Fase 5).
                </span>
              )}
            </div>
          </div>
        )}
        <ErrorNote error={err} />
      </div>
    </Card>
  )
}

function IaEscritorio({ gerencia, lista }: { gerencia: boolean; lista: Integ[] }) {
  const toast = useToast()
  const { data, reload } = useAsync(() => call('ia.escritorio'), [lista.map((i) => i.estado).join()])
  const [f, setF] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => setF(data ? { ...data } : null), [data])
  if (!f) return null
  const salvar = async () => {
    setErr(null)
    try {
      await call('ia.salvarEscritorio', f)
      toast('Configuração de IA salva.', 'success')
      reload()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Card title={<span className="row"><Bot size={16} /> Inteligência Artificial do escritório</span>} actions={f.modoDemonstracao ? <Badge color="amber">Modo demonstração — nenhuma IA ativa</Badge> : <Badge color="green">IA ativa</Badge>}>
      <div className="stack">
        <div className="row wrap" style={{ gap: 18 }}>
          <label className="row small">
            <input type="checkbox" disabled={!gerencia || !f.claudeChaveConectada} checked={f.claudeAtivo} onChange={(e) => setF({ ...f, claudeAtivo: e.target.checked })} /> Ativar Claude
            {!f.claudeChaveConectada && <span className="muted">(conecte a chave)</span>}
          </label>
          <label className="row small">
            <input type="checkbox" disabled={!gerencia || !f.openaiChaveConectada} checked={f.openaiAtivo} onChange={(e) => setF({ ...f, openaiAtivo: e.target.checked })} /> Ativar GPT
            {!f.openaiChaveConectada && <span className="muted">(conecte a chave)</span>}
          </label>
          <label className="row small">
            <input type="checkbox" disabled={!gerencia || !(f.claudeAtivo && f.openaiAtivo)} checked={f.usarAmbos} onChange={(e) => setF({ ...f, usarAmbos: e.target.checked })} /> Usar ambos (o segundo revisa)
          </label>
        </div>
        {f.claudeAtivo && f.openaiAtivo && (
          <div className="form-grid">
            <Field label="Provedor principal" htmlFor="ia-prim">
              <select id="ia-prim" className="select" disabled={!gerencia} value={f.primario ?? ''} onChange={(e) => setF({ ...f, primario: e.target.value })}>
                <option value="anthropic">Claude</option>
                <option value="openai">GPT</option>
              </select>
            </Field>
            {f.usarAmbos && (
              <label className="row small full" style={{ alignItems: 'flex-start' }}>
                <input type="checkbox" disabled={!gerencia} checked={f.consentimentoSegundoProvedor} onChange={(e) => setF({ ...f, consentimentoSegundoProvedor: e.target.checked })} />
                <span>
                  Autorizo enviar o mesmo conteúdo ao segundo provedor para revisão independente. Sem esta autorização, material do escritório só vai ao provedor principal.
                </span>
              </label>
            )}
          </div>
        )}
        <div className="form-grid">
          <Field label="Orçamento mensal de IA (R$)" htmlFor="ia-orc" hint="Alertas em 50%, 80% e 100%. Não é preço de assinatura: cada provedor cobra pelo uso na conta do escritório.">
            <input id="ia-orc" className="input" type="number" min={0} step={10} disabled={!gerencia} value={f.orcamentoMensalBRL ?? ''} onChange={(e) => setF({ ...f, orcamentoMensalBRL: e.target.value === '' ? null : Number(e.target.value) })} />
          </Field>
          <label className="row small" style={{ alignSelf: 'end' }}>
            <input type="checkbox" disabled={!gerencia} checked={f.bloquearNoTeto} onChange={(e) => setF({ ...f, bloquearNoTeto: e.target.checked })} /> Bloquear o uso ao atingir 100%
          </label>
        </div>
        <p className="small muted">
          Quando o conteúdo é enviado: somente quando alguém do escritório pede uma tarefa de IA (resumo, minuta, revisão). Nada é enviado em segundo plano sem uma ação humana.
        </p>
        <ErrorNote error={err} />
        {gerencia && (
          <div>
            <button className="btn btn-primary btn-sm" onClick={salvar}>Salvar configuração de IA</button>
          </div>
        )}
      </div>
    </Card>
  )
}

function Consumo() {
  const { data } = useAsync(() => call('consumo.escritorio'), [])
  if (!data) return null
  const d: any = data
  return (
    <Card title={<span className="row"><Wallet size={16} /> Consumo de IA em {d.mes}</span>} actions={d.bloqueado ? <Badge color="red">Bloqueado: orçamento atingido</Badge> : d.alertas.length ? <Badge color="amber">{Math.max(...d.alertas)}% do orçamento</Badge> : null}>
      <div className="stack small">
        <div>
          Total estimado: <b>R$ {d.totalBRL.toFixed(2).replace('.', ',')}</b>
          {d.orcamentoMensalBRL ? ` de R$ ${Number(d.orcamentoMensalBRL).toFixed(2).replace('.', ',')} (${d.percentual}%)` : ' — sem orçamento definido'}
        </div>
        {d.porProvedor.length === 0 ? <span className="muted">Nenhum uso registrado neste mês.</span> : d.porProvedor.map((p: any) => <div key={p.provider}>{p.provider}: R$ {p.custo.toFixed(2).replace('.', ',')} em {p.chamadas} chamada(s)</div>)}
        <span className="muted">{d.observacao}</span>
      </div>
    </Card>
  )
}

export { Plug as IntegracoesIcon }
