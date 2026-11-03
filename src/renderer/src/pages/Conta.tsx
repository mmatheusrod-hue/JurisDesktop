// Fluxo do modo escritório: LOGIN → ESCOLHER/CRIAR ESCRITÓRIO. Nenhuma tela de dados abre antes disso.
import { useState } from 'react'
import { Building2, LogIn, ShieldCheck, UserPlus, KeyRound, ArrowLeft, Server } from 'lucide-react'
import { call } from '../api'
import { Field, Logo, ErrorNote, Badge } from '../ui'
import { UFS } from '../../../shared/cnj'
import type { Api } from '../../../main/api'

export type ContaEstado = Awaited<ReturnType<Api['conta.estado']>>

type Etapa = 'entrar' | 'cadastro' | 'verificar' | 'recuperar' | 'redefinir'

export function ContaFlow({ estado, onChange }: { estado: ContaEstado; onChange: () => void }) {
  return (
    <div className="onboard">
      <div className="onboard-art">
        <div className="row" style={{ gap: 12 }}>
          <Logo size={44} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 18, color: '#fff' }}>Juris Desktop</div>
            <div style={{ fontSize: 12.5, color: '#9fb4c8' }}>Modo escritório · vários usuários</div>
          </div>
        </div>
        <div className="stack" style={{ gap: 18 }}>
          <h1>Cada escritório com seus dados, sua equipe e suas integrações.</h1>
          <ul>
            <li>Login com e-mail verificado e verificação em duas etapas opcional.</li>
            <li>Os dados de cada escritório ficam em um banco separado neste computador.</li>
            <li>Chaves de IA, Google e voz são do próprio escritório, cifradas no servidor.</li>
            <li>Papéis da equipe (sócio, advogado, assistente, recepção) conferidos pelo servidor.</li>
          </ul>
        </div>
        <div className="row small" style={{ color: '#9fb4c8' }}>
          <Server size={16} /> Servidor: {estado.servidor} {estado.servidorDisponivel === false && '· indisponível'}
        </div>
      </div>
      <div className="onboard-form">
        {estado.autenticado ? <Escritorios estado={estado} onChange={onChange} /> : <Autenticacao estado={estado} onChange={onChange} />}
      </div>
    </div>
  )
}

function AvisoEmailSimulado({ estado }: { estado: ContaEstado }) {
  if (!estado.emailSimulado) return null
  return (
    <p className="small" role="note" style={{ background: '#fff7e6', border: '1px solid #f3d19e', borderRadius: 8, padding: '8px 10px' }}>
      <b>Ambiente de desenvolvimento:</b> este servidor ainda não envia e-mails de verdade. Os códigos ficam na caixa de saída de desenvolvimento do servidor
      (<span className="mono">caixa-saida-dev/emails.jsonl</span>).
    </p>
  )
}

function Autenticacao({ estado, onChange }: { estado: ContaEstado; onChange: () => void }) {
  const [etapa, setEtapa] = useState<Etapa>('entrar')
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [senha2, setSenha2] = useState('')
  const [codigo, setCodigo] = useState('')
  const [mfa, setMfa] = useState('')
  const [pedirMfa, setPedirMfa] = useState(false)
  const [aceite, setAceite] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const executar = async (fn: () => Promise<void>) => {
    setErr(null)
    setInfo(null)
    setBusy(true)
    try {
      await fn()
    } catch (e: any) {
      if (e.code === 'MFA_NECESSARIO') setPedirMfa(true)
      if (e.code === 'EMAIL_NAO_VERIFICADO') setEtapa('verificar')
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const entrar = () =>
    executar(async () => {
      await call('conta.entrar', { email, senha, codigoMfa: mfa || undefined })
      onChange()
    })

  const voltarLocal = () =>
    executar(async () => {
      await call('conta.definirModo', 'local')
    })

  return (
    <form
      className="onboard-card"
      aria-label="Conta do escritório"
      onSubmit={(e) => {
        e.preventDefault()
        if (etapa === 'entrar') entrar()
        if (etapa === 'cadastro')
          executar(async () => {
            if (senha !== senha2) throw Object.assign(new Error('As senhas não conferem.'), { code: 'SENHA' })
            if (!aceite) throw Object.assign(new Error('Aceite os termos de uso e o aviso de privacidade.'), { code: 'TERMOS' })
            await call('conta.cadastrar', { nome, email, senha, aceiteTermos: true })
            setEtapa('verificar')
            setInfo('Enviamos um código de 6 dígitos para o seu e-mail.')
          })
        if (etapa === 'verificar')
          executar(async () => {
            await call('conta.verificarEmail', { email, codigo })
            setCodigo('')
            if (senha) {
              await call('conta.entrar', { email, senha })
              onChange()
            } else {
              setEtapa('entrar')
              setInfo('E-mail confirmado. Entre com sua senha.')
            }
          })
        if (etapa === 'recuperar')
          executar(async () => {
            await call('conta.recuperarSenha', email)
            setEtapa('redefinir')
            setInfo('Se o e-mail estiver cadastrado, enviamos um código.')
          })
        if (etapa === 'redefinir')
          executar(async () => {
            if (senha !== senha2) throw Object.assign(new Error('As senhas não conferem.'), { code: 'SENHA' })
            await call('conta.redefinirSenha', { email, codigo, novaSenha: senha })
            setCodigo('')
            setEtapa('entrar')
            setInfo('Senha redefinida. Todas as sessões anteriores foram encerradas; entre novamente.')
          })
      }}
    >
      <div>
        <h1>
          {etapa === 'entrar' && 'Entrar no escritório'}
          {etapa === 'cadastro' && 'Criar conta'}
          {etapa === 'verificar' && 'Confirme seu e-mail'}
          {etapa === 'recuperar' && 'Recuperar senha'}
          {etapa === 'redefinir' && 'Nova senha'}
        </h1>
        <p className="muted" style={{ marginTop: 6 }}>
          {etapa === 'entrar' && 'Use a conta do Juris Desktop do seu escritório. Nenhum dado aparece antes do login.'}
          {etapa === 'cadastro' && 'Depois de confirmar o e-mail, você cria o escritório ou aceita um convite.'}
          {etapa === 'verificar' && `Digite o código de 6 dígitos enviado para ${email || 'seu e-mail'}.`}
          {etapa === 'recuperar' && 'Enviaremos um código para redefinir a senha.'}
          {etapa === 'redefinir' && 'Digite o código recebido e escolha uma nova senha (mínimo de 10 caracteres).'}
        </p>
      </div>
      <AvisoEmailSimulado estado={estado} />
      {etapa === 'cadastro' && (
        <Field label="Nome completo" htmlFor="c-nome">
          <input id="c-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required />
        </Field>
      )}
      {etapa !== 'verificar' && etapa !== 'redefinir' && (
        <Field label="E-mail" htmlFor="c-email">
          <input id="c-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required autoFocus />
        </Field>
      )}
      {(etapa === 'entrar' || etapa === 'cadastro' || etapa === 'redefinir') && (
        <Field label={etapa === 'redefinir' ? 'Nova senha' : 'Senha'} htmlFor="c-senha" hint={etapa !== 'entrar' ? 'Mínimo de 10 caracteres. Uma frase longa é mais segura e fácil de lembrar.' : undefined}>
          <input id="c-senha" className="input" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete={etapa === 'entrar' ? 'current-password' : 'new-password'} required />
        </Field>
      )}
      {(etapa === 'cadastro' || etapa === 'redefinir') && (
        <Field label="Repita a senha" htmlFor="c-senha2">
          <input id="c-senha2" className="input" type="password" value={senha2} onChange={(e) => setSenha2(e.target.value)} autoComplete="new-password" required />
        </Field>
      )}
      {(etapa === 'verificar' || etapa === 'redefinir') && (
        <Field label="Código de 6 dígitos" htmlFor="c-codigo">
          <input id="c-codigo" className="input mono" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required />
        </Field>
      )}
      {etapa === 'entrar' && pedirMfa && (
        <Field label="Código do autenticador" htmlFor="c-mfa" hint="Aplicativo autenticador (Google Authenticator, Microsoft Authenticator…).">
          <input id="c-mfa" className="input mono" value={mfa} onChange={(e) => setMfa(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" />
        </Field>
      )}
      {etapa === 'cadastro' && (
        <label className="row small" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
          <span>Li e aceito os termos de uso e o aviso de privacidade do Juris Desktop.</span>
        </label>
      )}
      {info && <p className="small" role="status">{info}</p>}
      <ErrorNote error={err} />
      <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
        {etapa === 'entrar' && (<><LogIn size={16} /> Entrar</>)}
        {etapa === 'cadastro' && (<><UserPlus size={16} /> Criar conta</>)}
        {etapa === 'verificar' && 'Confirmar e-mail'}
        {etapa === 'recuperar' && 'Enviar código'}
        {etapa === 'redefinir' && (<><KeyRound size={16} /> Salvar nova senha</>)}
      </button>
      <div className="row wrap small" style={{ justifyContent: 'space-between' }}>
        {etapa === 'entrar' ? (
          <>
            <button type="button" className="link" onClick={() => setEtapa('cadastro')}>Criar conta</button>
            <button type="button" className="link" onClick={() => setEtapa('recuperar')}>Esqueci a senha</button>
          </>
        ) : (
          <button type="button" className="link" onClick={() => setEtapa('entrar')}><ArrowLeft size={13} /> Voltar para entrar</button>
        )}
        {etapa === 'verificar' && (
          <button type="button" className="link" onClick={() => executar(async () => { await call('conta.reenviarCodigo', email); setInfo('Se houver cadastro pendente, enviamos um novo código.') })}>
            Reenviar código
          </button>
        )}
      </div>
      <hr style={{ border: 0, borderTop: '1px solid var(--border)' }} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={voltarLocal} disabled={busy}>
        Usar sozinho neste computador (modo local, sem login)
      </button>
    </form>
  )
}

function Escritorios({ estado, onChange }: { estado: ContaEstado; onChange: () => void }) {
  const [criando, setCriando] = useState(estado.escritorios.length === 0)
  const [nome, setNome] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [oab, setOab] = useState('')
  const [uf, setUf] = useState('')
  const [termos, setTermos] = useState(false)
  const [priv, setPriv] = useState(false)
  const [convite, setConvite] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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
    <div className="onboard-card" aria-label="Escolher escritório">
      <div>
        <h1>Olá, {estado.usuario?.nome?.split(' ')[0]}</h1>
        <p className="muted" style={{ marginTop: 6 }}>
          Escolha em qual escritório deseja trabalhar agora. Os dados de cada escritório ficam separados.
        </p>
      </div>
      {estado.escritorios.length > 0 && (
        <div className="stack" role="list" aria-label="Seus escritórios">
          {estado.escritorios.map((t) => (
            <div key={t.id} role="listitem" className="row" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
              <Building2 size={18} />
              <div style={{ flex: 1 }}>
                <b>{t.nome}</b>
                <div className="small muted">
                  {t.papelRotulo}
                  {t.exigeMfa && ' · exige verificação em duas etapas'}
                </div>
              </div>
              <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => executar(async () => { await call('conta.selecionarEscritorio', t.id); onChange() })}>
                Entrar
              </button>
            </div>
          ))}
        </div>
      )}

      {!criando ? (
        <button className="btn" onClick={() => setCriando(true)}>
          <Building2 size={15} /> Criar novo escritório
        </button>
      ) : (
        <form
          className="stack"
          aria-label="Criar escritório"
          onSubmit={(e) => {
            e.preventDefault()
            executar(async () => {
              await call('conta.criarEscritorio', { nome, cnpj: cnpj || undefined, oabNumero: oab || undefined, oabUf: uf || undefined, aceiteTermos: termos, aceitePrivacidade: priv })
              onChange()
            })
          }}
        >
          <Field label="Nome do escritório" htmlFor="e-nome">
            <input id="e-nome" className="input" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </Field>
          <div className="form-grid">
            <Field label="CNPJ (opcional)" htmlFor="e-cnpj">
              <input id="e-cnpj" className="input" value={cnpj} onChange={(e) => setCnpj(e.target.value)} inputMode="numeric" />
            </Field>
            <Field label="OAB responsável (opcional)" htmlFor="e-oab">
              <div className="row">
                <input id="e-oab" className="input" value={oab} onChange={(e) => setOab(e.target.value)} inputMode="numeric" placeholder="Número" />
                <select aria-label="UF da OAB" className="select" value={uf} onChange={(e) => setUf(e.target.value)} style={{ width: 90 }}>
                  <option value="">UF</option>
                  {UFS.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              </div>
            </Field>
          </div>
          <label className="row small">
            <input type="checkbox" checked={termos} onChange={(e) => setTermos(e.target.checked)} /> Aceito os termos de uso em nome do escritório.
          </label>
          <label className="row small">
            <input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Li o aviso de privacidade (LGPD) e sou responsável pelo cadastro da equipe.
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy}>Criar e entrar</button>
        </form>
      )}

      <form
        className="row"
        aria-label="Aceitar convite"
        onSubmit={(e) => {
          e.preventDefault()
          executar(async () => {
            await call('conta.aceitarConvite', convite.trim())
            setConvite('')
            onChange()
          })
        }}
      >
        <input className="input" aria-label="Código do convite" placeholder="Tenho um código de convite" value={convite} onChange={(e) => setConvite(e.target.value)} />
        <button className="btn" type="submit" disabled={busy || !convite.trim()}>Aceitar</button>
      </form>

      <ErrorNote error={err} />
      <div className="row small" style={{ justifyContent: 'space-between' }}>
        <span className="muted">
          <ShieldCheck size={13} /> {estado.usuario?.email} {estado.usuario?.mfaAtivo ? <Badge color="green">2 etapas</Badge> : null}
        </span>
        <button className="link" onClick={() => executar(async () => { await call('conta.sair'); onChange() })}>Sair</button>
      </div>
    </div>
  )
}

/** Desenha a matriz do QR em SVG (gerada no processo principal, sem segredos). */
export function QrSvg({ linhas, tamanho = 200, titulo }: { linhas: string[]; tamanho?: number; titulo: string }) {
  const n = linhas.length
  const m = 2
  return (
    <svg role="img" aria-label={titulo} width={tamanho} height={tamanho} viewBox={`0 0 ${n + m * 2} ${n + m * 2}`} shapeRendering="crispEdges" style={{ background: '#fff' }}>
      <title>{titulo}</title>
      {linhas.flatMap((l, y) => [...l].map((b, x) => (b === '1' ? <rect key={`${x}-${y}`} x={x + m} y={y + m} width={1} height={1} fill="#000" /> : null)))}
    </svg>
  )
}
