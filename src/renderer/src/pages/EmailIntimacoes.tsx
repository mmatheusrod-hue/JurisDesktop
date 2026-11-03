// Intimações por e-mail: cada advogado cadastra o próprio e-mail; o app lê só avisos de tribunais (somente leitura).
import { useState } from 'react'
import { Mail, RefreshCw, Plus, Trash2, Pencil, ShieldCheck, AlertTriangle, Info } from 'lucide-react'
import { call } from '../api'
import { Card, Badge, Modal, Field, ErrorNote, useToast, useNav } from '../ui'
import { useAsync, fmtDateTime } from '../lib'
import type { Api } from '../../../main/api'

type Conta = Awaited<ReturnType<Api['email.contas']>>[number]
type Servidor = NonNullable<Awaited<ReturnType<Api['email.sugerirServidor']>>>
type Resultado = Awaited<ReturnType<Api['email.verificar']>>

const resumoResultado = (r: Resultado) =>
  r.length === 0
    ? 'Nenhum e-mail ativo para verificar.'
    : r.map((x) => (r.length > 1 ? `${x.email}: ${x.mensagem}` : x.mensagem)).join(' ')

export function EmailIntimacoes() {
  const toast = useToast()
  const { refreshKey, refresh } = useNav()
  const { data: contas, reload } = useAsync(() => call('email.contas'), [refreshKey])
  const [editar, setEditar] = useState<Conta | 'nova' | null>(null)
  const [busy, setBusy] = useState<number | 'todas' | null>(null)
  const [remover, setRemover] = useState<number | null>(null)

  const verificar = async (id?: number) => {
    setBusy(id ?? 'todas')
    try {
      const r = await call('email.verificar', id)
      toast(resumoResultado(r), r.some((x) => x.status === 'erro') ? 'error' : 'success')
      reload()
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(null)
    }
  }
  const confirmarRemocao = async (c: Conta) => {
    await call('email.removerConta', c.id)
    toast(`${c.email} removido. As publicações já importadas continuam salvas.`, 'success')
    setRemover(null)
    reload()
  }
  const alternar = async (c: Conta, ativo: boolean) => {
    await call('email.ativar', c.id, ativo)
    reload()
  }

  return (
    <Card
      title={
        <span className="row">
          <Mail size={16} /> Intimações por e-mail {contas?.length ? <Badge color="green">{contas.length} e-mail(s)</Badge> : <Badge>nenhum cadastrado</Badge>}
        </span>
      }
      actions={
        <>
          {!!contas?.length && (
            <button className="btn btn-sm" onClick={() => verificar()} disabled={busy !== null}>
              <RefreshCw size={14} /> {busy === 'todas' ? 'Verificando…' : 'Verificar e-mails agora'}
            </button>
          )}
          <button className="btn btn-sm btn-primary" onClick={() => setEditar('nova')}>
            <Plus size={14} /> Cadastrar e-mail
          </button>
        </>
      }
    >
      <div className="small stack" style={{ gap: 8 }}>
        <span>
          Cadastre o e-mail onde chegam os avisos dos tribunais (PJe, e-SAJ, eproc e outros). A cada 15 minutos, com o app aberto, ele busca <b>só</b> os e-mails desses
          remetentes, cria a publicação com o resumo e a pendência de prazo na Central de Prazos. <b>Somente leitura:</b> nada é marcado como lido, apagado ou enviado; a senha fica
          cifrada neste computador.
        </span>
        {contas?.map((c) => (
          <div key={c.id} className="row" style={{ gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--border, #e5e7eb)', paddingTop: 8 }} aria-label={`E-mail ${c.email}`}>
            <div style={{ flex: '1 1 260px' }}>
              <b>{c.email}</b> {c.ativo ? <Badge color="green">ativo</Badge> : <Badge>pausado</Badge>} {!c.temSenha && <Badge color="red">sem senha</Badge>}
              <div className="muted">
                {c.host}:{c.porta} · {c.remetentes.length} remetente(s) · {c.total_avisos} aviso(s) importado(s)
              </div>
              <div className={c.ultimo_status === 'erro' ? '' : 'muted'} style={c.ultimo_status === 'erro' ? { color: 'var(--danger, #b42318)' } : undefined}>
                Última verificação: {c.ultima_verificacao ? `${fmtDateTime(c.ultima_verificacao)} — ${c.ultima_mensagem ?? ''}` : 'ainda não verificado'}
              </div>
            </div>
            <label className="check small">
              <input type="checkbox" checked={c.ativo} onChange={(e) => alternar(c, e.target.checked)} aria-label={`Verificar ${c.email} automaticamente`} /> automático
            </label>
            <button className="btn btn-sm" onClick={() => verificar(c.id)} disabled={busy !== null}>
              <RefreshCw size={14} /> {busy === c.id ? 'Verificando…' : 'Verificar'}
            </button>
            <button className="btn btn-sm" onClick={() => setEditar(c)} title="Editar">
              <Pencil size={14} />
            </button>
            {remover === c.id ? (
              <>
                <button className="btn btn-sm" onClick={() => setRemover(null)}>Cancelar</button>
                <button className="btn btn-sm btn-danger" onClick={() => confirmarRemocao(c)}>Confirmar remoção</button>
              </>
            ) : (
              <button className="btn btn-sm" onClick={() => setRemover(c.id)} title="Remover">
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>
      {editar && (
        <ContaEmailForm
          conta={editar === 'nova' ? null : editar}
          onClose={() => setEditar(null)}
          onSaved={async (id) => {
            setEditar(null)
            reload()
            await verificar(id)
          }}
        />
      )}
    </Card>
  )
}

function ContaEmailForm({ conta, onClose, onSaved }: { conta: Conta | null; onClose: () => void; onSaved: (id: number) => void }) {
  const toast = useToast()
  const { data: padrao } = useAsync(() => call('email.remetentesPadrao'), [])
  const [email, setEmail] = useState(conta?.email ?? '')
  const [senha, setSenha] = useState('')
  const [host, setHost] = useState(conta?.host ?? '')
  // Servidor digitado (ou já salvo) não é trocado pela sugestão automática.
  const [hostManual, setHostManual] = useState(!!conta)
  const [porta, setPorta] = useState(String(conta?.porta ?? 993))
  const [usuario, setUsuario] = useState(conta && conta.usuario !== conta.email ? conta.usuario : '')
  const [remetentes, setRemetentes] = useState<string | null>(conta ? conta.remetentes.join('\n') : null)
  const [dias, setDias] = useState(String(conta?.dias_iniciais ?? 30))
  const [servidor, setServidor] = useState<Servidor | null>(null)
  const [avancado, setAvancado] = useState(!!conta)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const lista = remetentes ?? (padrao ?? []).join('\n')

  const detectar = async () => {
    if (!/@/.test(email)) return
    try {
      const s = await call('email.sugerirServidor', email)
      setServidor(s)
      if (s && !hostManual) {
        setHost(s.host)
        setPorta(String(s.porta))
      }
    } catch {
      /* sem sugestão: o usuário preenche */
    }
  }

  const salvar = async () => {
    setErr(null)
    setBusy(true)
    try {
      const r = await call('email.salvarConta', {
        id: conta?.id,
        email,
        senha: senha || null,
        host,
        porta: Number(porta),
        usuario: usuario || null,
        remetentes: lista.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean),
        dias_iniciais: Number(dias),
        ativo: conta?.ativo ?? true
      })
      setSenha('')
      toast(`${r.teste.mensagem} Buscando os avisos…`, 'success')
      onSaved(r.conta.id)
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={<span className="row"><Mail size={17} /> {conta ? 'Editar e-mail de intimações' : 'Cadastrar e-mail de intimações'}</span>}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={salvar} disabled={busy || !email || !host || (!conta && !senha)}>
            <ShieldCheck size={15} /> {busy ? 'Testando acesso…' : 'Testar e salvar'}
          </button>
        </>
      }
    >
      <div className="stack">
        <Field label="E-mail onde chegam as intimações" htmlFor="email-conta">
          <input id="email-conta" className="input" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={detectar} placeholder="advogado@gmail.com" />
        </Field>
        {servidor && (
          <div className={`notice ${servidor.senha === 'nao_suportado' ? 'warn' : 'info'} small`} aria-label="Orientação do provedor">
            {servidor.senha === 'nao_suportado' ? <AlertTriangle size={15} /> : <Info size={15} />}
            <div>
              <b>{servidor.provedor}.</b> {servidor.dica}
            </div>
          </div>
        )}
        <Field label={servidor?.senha === 'app' ? 'Senha de app' : 'Senha do e-mail'} htmlFor="email-senha" hint={conta ? 'Deixe em branco para manter a senha já guardada.' : 'Digitada só aqui; fica cifrada pelo Windows neste computador.'}>
          <input id="email-senha" className="input" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </Field>
        <Field label="Servidor IMAP" htmlFor="email-host" hint="Preenchido pelo domínio do e-mail. Conexão sempre cifrada (SSL/TLS).">
          <div className="row">
            <input id="email-host" className="input" value={host} onChange={(e) => {
                setHost(e.target.value)
                setHostManual(true)
              }}
              placeholder="imap.gmail.com" />
            <input className="input" aria-label="Porta" value={porta} onChange={(e) => setPorta(e.target.value.replace(/\D/g, ''))} style={{ width: 80 }} />
          </div>
        </Field>
        {!avancado ? (
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAvancado(true)}>Mais opções (remetentes, período inicial, usuário)</button>
        ) : (
          <>
            <Field label="Remetentes lidos (um por linha)" htmlFor="email-remetentes" hint='"jus.br" cobre todos os tribunais (PJe, e-SAJ, eproc). E-mails de outros remetentes nunca são baixados.'>
              <textarea id="email-remetentes" className="textarea" rows={5} value={lista} onChange={(e) => setRemetentes(e.target.value)} />
            </Field>
            <div className="row" style={{ gap: 12 }}>
              <Field label="Na primeira verificação, buscar os últimos" htmlFor="email-dias" hint="dias (1 a 365)">
                <input id="email-dias" className="input" value={dias} onChange={(e) => setDias(e.target.value.replace(/\D/g, ''))} style={{ width: 90 }} />
              </Field>
              <Field label="Usuário (se for diferente do e-mail)" htmlFor="email-usuario">
                <input id="email-usuario" className="input" autoComplete="off" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
              </Field>
            </div>
          </>
        )}
        <ErrorNote error={err} />
      </div>
    </Modal>
  )
}
