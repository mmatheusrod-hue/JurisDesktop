// Equipe, papéis, segurança (verificação em duas etapas) e auditoria do escritório ativo.
import { useState } from 'react'
import { UserPlus, Trash2, ShieldCheck, History } from 'lucide-react'
import { call } from '../api'
import { PageHeader, Card, Badge, Field, ErrorNote, Loading, Tabs, useToast } from '../ui'
import { useAsync, fmtDateTime } from '../lib'
import { QrSvg } from './Conta'

const PAPEIS = [
  { id: 'socio', rotulo: 'Sócio(a) / administrador(a)' },
  { id: 'advogado', rotulo: 'Advogado(a)' },
  { id: 'assistente', rotulo: 'Assistente' },
  { id: 'recepcao', rotulo: 'Recepção' },
  { id: 'colaborador', rotulo: 'Colaborador(a)' }
]

export function Equipe({ permissoes, mfaAtivo }: { permissoes: string[]; mfaAtivo: boolean }) {
  const [aba, setAba] = useState<'equipe' | 'seguranca' | 'auditoria'>('equipe')
  const tabs: { id: 'equipe' | 'seguranca' | 'auditoria'; label: string }[] = [
    { id: 'equipe', label: 'Equipe e papéis' },
    { id: 'seguranca', label: 'Segurança' },
    ...(permissoes.includes('auditoria.ver') ? [{ id: 'auditoria' as const, label: 'Auditoria do escritório' }] : [])
  ]
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHeader title="Equipe e segurança" sub="Quem acessa este escritório, com qual papel — conferido pelo servidor a cada ação." />
      <Tabs tabs={tabs} value={aba} onChange={setAba} />
      {aba === 'equipe' && <Membros gerencia={permissoes.includes('equipe.gerenciar')} />}
      {aba === 'seguranca' && <Seguranca mfaAtivo={mfaAtivo} gerencia={permissoes.includes('escritorio.gerenciar')} />}
      {aba === 'auditoria' && <AuditoriaEscritorio />}
    </div>
  )
}

function Membros({ gerencia }: { gerencia: boolean }) {
  const toast = useToast()
  const { data, reload, error } = useAsync(() => call('equipe.listar'), [])
  const convites = useAsync(() => (gerencia ? call('equipe.convites') : Promise.resolve([])), [])
  const [email, setEmail] = useState('')
  const [papel, setPapel] = useState('advogado')
  const [err, setErr] = useState<string | null>(null)
  const executar = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null)
    try {
      await fn()
      toast(ok, 'success')
      reload()
      convites.reload()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  if (error) return <ErrorNote error={String(error)} />
  if (!data) return <Loading />
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title="Membros" flush>
        <table className="table">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>2 etapas</th><th></th></tr></thead>
          <tbody>
            {(data as any[]).map((m) => (
              <tr key={m.userId}>
                <td>{m.nome} {m.voce && <Badge>você</Badge>}</td>
                <td className="small">{m.email}</td>
                <td>
                  {gerencia ? (
                    <select aria-label={`Papel de ${m.nome}`} className="select" value={m.papel} onChange={(e) => executar(() => call('equipe.alterarPapel', m.userId, e.target.value), 'Papel alterado.')}>
                      {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
                    </select>
                  ) : (
                    m.papelRotulo
                  )}
                </td>
                <td>{m.mfaAtivo ? <Badge color="green">ativa</Badge> : <Badge>não</Badge>}</td>
                <td>
                  {gerencia && !m.voce && (
                    <button className="btn btn-danger btn-sm" onClick={() => executar(() => call('equipe.remover', m.userId), 'Acesso removido imediatamente.')}>
                      <Trash2 size={13} /> Remover
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {gerencia && (
        <Card title={<span className="row"><UserPlus size={16} /> Convidar pessoa</span>}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              executar(async () => {
                await call('equipe.convidar', { email, papel })
                setEmail('')
              }, 'Convite enviado por e-mail.')
            }}
          >
            <div className="form-grid">
              <Field label="E-mail" htmlFor="inv-email">
                <input id="inv-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              <Field label="Papel" htmlFor="inv-papel">
                <select id="inv-papel" className="select" value={papel} onChange={(e) => setPapel(e.target.value)}>
                  {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
                </select>
              </Field>
            </div>
            <div><button className="btn btn-primary btn-sm" type="submit">Enviar convite</button></div>
            {(convites.data as any[] | undefined)?.length ? (
              <div className="small stack" style={{ gap: 4 }}>
                <b>Convites pendentes</b>
                {(convites.data as any[]).map((c) => (
                  <div key={c.id} className="row">
                    {c.email} · {c.papelRotulo} · vence {fmtDateTime(c.expiraEm)}
                    <button type="button" className="link" onClick={() => executar(() => call('equipe.revogarConvite', c.id), 'Convite revogado.')}>revogar</button>
                  </div>
                ))}
              </div>
            ) : null}
          </form>
        </Card>
      )}
      <ErrorNote error={err} />
    </div>
  )
}

function Seguranca({ mfaAtivo, gerencia }: { mfaAtivo: boolean; gerencia: boolean }) {
  const toast = useToast()
  const [setup, setSetup] = useState<{ segredo: string; qr: string[] } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [ativo, setAtivo] = useState(mfaAtivo)
  const [err, setErr] = useState<string | null>(null)
  const esc = useAsync(() => call('escritorio.dados'), [])
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title={<span className="row"><ShieldCheck size={16} /> Verificação em duas etapas</span>} actions={ativo ? <Badge color="green">Ativa</Badge> : <Badge color="amber">Desativada</Badge>}>
        {ativo ? (
          <p className="small">Sua conta pede o código do aplicativo autenticador a cada login.</p>
        ) : !setup ? (
          <div className="stack small">
            <p>Recomendada para todos e obrigatória quando o escritório exigir. Use Google Authenticator, Microsoft Authenticator ou similar.</p>
            <div><button className="btn btn-primary btn-sm" onClick={async () => { setErr(null); try { setSetup(await call('conta.mfaIniciar')) } catch (e: any) { setErr(e.message) } }}>Configurar agora</button></div>
          </div>
        ) : (
          <form
            className="row"
            style={{ alignItems: 'flex-start', gap: 16 }}
            onSubmit={async (e) => {
              e.preventDefault()
              setErr(null)
              try {
                await call('conta.mfaAtivar', codigo)
                setAtivo(true)
                toast('Verificação em duas etapas ativada.', 'success')
              } catch (er: any) {
                setErr(er.message)
              }
            }}
          >
            <QrSvg linhas={setup.qr} tamanho={160} titulo="QR do aplicativo autenticador" />
            <div className="stack small">
              <span>1. Leia o QR com o aplicativo autenticador (ou digite a chave <span className="mono">{setup.segredo}</span>).</span>
              <Field label="2. Digite o código de 6 dígitos" htmlFor="mfa-cod">
                <input id="mfa-cod" className="input mono" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" />
              </Field>
              <div><button className="btn btn-primary btn-sm" type="submit">Ativar</button></div>
            </div>
          </form>
        )}
        <ErrorNote error={err} />
      </Card>
      {gerencia && esc.data && (
        <Card title="Política do escritório">
          <label className="row small">
            <input
              type="checkbox"
              checked={(esc.data as any).exigeMfa}
              onChange={async (e) => {
                setErr(null)
                try {
                  await call('escritorio.atualizar', { exigeMfa: e.target.checked })
                  esc.reload()
                } catch (er: any) {
                  setErr(er.message)
                }
              }}
            />
            Exigir verificação em duas etapas de toda a equipe
          </label>
        </Card>
      )}
    </div>
  )
}

function AuditoriaEscritorio() {
  const { data, error } = useAsync(() => call('escritorio.auditoria'), [])
  if (error) return <ErrorNote error={String(error)} />
  if (!data) return <Loading />
  return (
    <Card title={<span className="row"><History size={16} /> Últimos eventos de segurança</span>} flush>
      <table className="table">
        <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Resultado</th></tr></thead>
        <tbody>
          {(data as any[]).map((a) => (
            <tr key={a.id}>
              <td className="nowrap small">{fmtDateTime(a.em)}</td>
              <td className="small">{a.ator ?? '—'}</td>
              <td className="small mono">{a.acao}{a.alvo ? ` · ${a.alvo.length > 20 ? a.alvo.slice(0, 8) + '…' : a.alvo}` : ''}</td>
              <td>{a.resultado === 'ok' ? <Badge color="green">ok</Badge> : <Badge color="red">{a.resultado}</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
