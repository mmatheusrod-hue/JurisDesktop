import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { call } from '../api'
import { Field, Logo, ErrorNote } from '../ui'
import { UFS } from '../../../shared/cnj'
import type { Profile } from '../../../shared/types'

export function Onboarding({ onDone, escritorio = null }: { onDone: (p: Profile) => void; escritorio?: string | null }) {
  const [oab, setOab] = useState('')
  const [uf, setUf] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!oab.trim()) return setErr('Informe o número da OAB.')
    if (!uf) return setErr('Selecione a UF da OAB.')
    setBusy(true)
    try {
      onDone(await call('profile.save', { oab_numero: oab, oab_uf: uf }))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="onboard">
      <div className="onboard-art">
        <div className="row" style={{ gap: 12 }}>
          <Logo size={44} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 18, color: '#fff' }}>Juris Desktop</div>
            <div style={{ fontSize: 12.5, color: '#9fb4c8' }}>Gestão jurídica para Windows</div>
          </div>
        </div>
        <div className="stack" style={{ gap: 18 }}>
          <h1>Seu escritório organizado, com prazos sob controle.</h1>
          <ul>
            <li>Prazos judiciais separados de tarefas, com confirmação humana e alertas do Windows.</li>
            <li>Processos, movimentações, clientes, agenda e documentos no mesmo lugar.</li>
            <li>Consulta à API Pública do DataJud (CNJ) e às comunicações do DJEN, quando disponíveis.</li>
            <li>Tudo salvo neste computador, com backup e restauração.</li>
          </ul>
        </div>
        <div className="row small" style={{ color: '#9fb4c8' }}>
          <ShieldCheck size={16} /> Sem login, sem senha e sem assinatura nesta versão.
        </div>
      </div>
      <div className="onboard-form">
        <form className="onboard-card" onSubmit={submit} aria-label="Cadastro inicial">
          <div>
            <h1>{escritorio ? `Configurar ${escritorio}` : 'Bem-vindo ao Juris Desktop'}</h1>
            <p className="muted" style={{ marginTop: 6 }}>
              Informe sua inscrição na OAB para identificar o perfil local. Ela não é uma senha e não dá acesso a dados de terceiros.
            </p>
          </div>
          <Field label="Número da OAB" htmlFor="oab" hint="Somente números (ex.: 123456). Inscrições suplementares podem ter letra no final.">
            <input id="oab" className="input" value={oab} onChange={(e) => setOab(e.target.value)} inputMode="numeric" autoFocus placeholder="123456" />
          </Field>
          <Field label="UF da OAB" htmlFor="uf">
            <select id="uf" className="select" value={uf} onChange={(e) => setUf(e.target.value)}>
              <option value="">Selecione…</option>
              {UFS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
          </Field>
          <ErrorNote error={err} />
          <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>
            Iniciar meu escritório
          </button>
          <p className="small muted">Você poderá completar nome, escritório e cidade depois, em Configurações → Perfil.</p>
          {!escritorio && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => call('conta.definirModo', 'escritorio').catch((e) => setErr(e.message))}>
              Usar conta de escritório (vários usuários, com login)
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
