import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { X, Inbox, CheckCircle2, AlertTriangle, Info } from 'lucide-react'
import { cx } from './lib'
import type { Urgencia } from '../../shared/prazos'
import { URGENCIA_LABEL } from '../../shared/prazos'

// ───────── Navegação ─────────
export type PageId =
  | 'dashboard' | 'processos' | 'processo' | 'prazos' | 'tarefas' | 'agenda' | 'clientes' | 'cliente'
  | 'publicacoes' | 'documentos' | 'calculadoras' | 'assistente' | 'auditoria' | 'configuracoes' | 'alertas' | 'descoberta'
  | 'integracoes' | 'equipe' | 'whatsapp' | 'importacao'
export interface Route {
  page: PageId
  id?: number
  tab?: string
  open?: string
}
interface NavCtx {
  route: Route
  go: (r: Route) => void
  refreshKey: number
  refresh: () => void
}
export const Nav = createContext<NavCtx>({ route: { page: 'dashboard' }, go: () => {}, refreshKey: 0, refresh: () => {} })
export const useNav = () => useContext(Nav)

// ───────── Toasts ─────────
type ToastKind = 'info' | 'success' | 'error'
interface ToastItem {
  id: number
  kind: ToastKind
  text: string
}
const ToastCtx = createContext<(text: string, kind?: ToastKind) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = Date.now() + Math.random()
    setItems((x) => [...x.slice(-3), { id, kind, text }])
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 4000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx('toast', t.kind)}>
            {t.kind === 'success' ? <CheckCircle2 size={16} /> : t.kind === 'error' ? <AlertTriangle size={16} /> : <Info size={16} />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

// ───────── Componentes base ─────────
export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {sub && <p className="sub">{sub}</p>}
      </div>
      {children && <div className="actions">{children}</div>}
    </div>
  )
}

export function Card({ title, actions, children, flush, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; flush?: boolean; className?: string }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <div className="card-h">
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {actions && <div className="actions">{actions}</div>}
        </div>
      )}
      <div className={cx('card-b', flush && 'flush')}>{children}</div>
    </section>
  )
}

export function Empty({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon ?? <Inbox size={22} />}</div>
      <h3>{title}</h3>
      {children && <p style={{ maxWidth: 460 }}>{children}</p>}
      {action}
    </div>
  )
}

export function Loading() {
  return (
    <div className="loading">
      <div className="spinner" aria-label="Carregando" />
    </div>
  )
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null
  return <div className="notice danger" role="alert"><AlertTriangle size={16} /> {error}</div>
}

export function Field({ label, hint, error, children, full, htmlFor }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; full?: boolean; htmlFor?: string }) {
  return (
    <div className={cx('field', full && 'full')}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const first = ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal-close)')
    first?.focus()
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" ref={ref}>
        <div className="modal-h">
          <h2 style={{ flex: 1 }}>{title}</h2>
          <button className="btn btn-ghost btn-sm modal-close" onClick={onClose} aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  )
}

/** Diálogo de confirmação com campo de texto opcional (ex.: motivo, evidência). */
export function PromptDialog({
  title, message, label, placeholder, confirmText = 'Confirmar', danger, required, onConfirm, onClose, multiline
}: {
  title: string
  message?: ReactNode
  label?: string
  placeholder?: string
  confirmText?: string
  danger?: boolean
  required?: boolean
  multiline?: boolean
  onConfirm: (value: string) => Promise<void> | void
  onClose: () => void
}) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const inputId = useId()
  const submit = async () => {
    if (required && !v.trim()) return setErr('Campo obrigatório.')
    setBusy(true)
    try {
      await onConfirm(v)
      onClose()
    } catch (e: any) {
      setErr(e?.message ?? String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className={cx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={submit} disabled={busy}>{confirmText}</button>
        </>
      }
    >
      {message && <div>{message}</div>}
      {label && (
        <Field label={label} error={err} htmlFor={inputId}>
          {multiline ? (
            <textarea id={inputId} className="textarea" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} />
          ) : (
            <input id={inputId} className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          )}
        </Field>
      )}
      {!label && err && <ErrorNote error={err} />}
    </Modal>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={cx(value === t.id && 'on')} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Badge({ color = 'gray', children, title }: { color?: 'gray' | 'blue' | 'green' | 'red' | 'amber' | 'teal' | 'outline'; children: ReactNode; title?: string }) {
  return <span className={`badge b-${color}`} title={title}>{children}</span>
}

const URG_COLOR: Record<Urgencia, 'red' | 'amber' | 'blue' | 'gray' | 'green'> = {
  vencido: 'red', hoje: 'red', critico: 'red', proximo: 'amber', normal: 'blue', encerrado: 'gray'
}
export function UrgencyBadge({ u }: { u: Urgencia }) {
  return <Badge color={URG_COLOR[u]}>{URGENCIA_LABEL[u]}</Badge>
}

export function ConfirmBadge({ ok }: { ok: boolean }) {
  return ok ? <Badge color="green" title="Vencimento conferido por pessoa responsável">Confirmado</Badge> : <Badge color="amber" title="Vencimento sugerido — exige conferência">Não confirmado</Badge>
}

const SYNC_LABEL: Record<string, [string, 'gray' | 'green' | 'amber' | 'red' | 'blue']> = {
  nunca: ['Nunca consultado', 'gray'],
  ok: ['Atualizado', 'green'],
  nao_encontrado: ['Não localizado', 'amber'],
  erro: ['Erro na consulta', 'red'],
  indisponivel: ['Fonte indisponível', 'amber'],
  nao_suportado: ['Sem fonte automática', 'gray']
}
export function SyncBadge({ s }: { s: string }) {
  const [l, c] = SYNC_LABEL[s] ?? [s, 'gray']
  return <Badge color={c}>{l}</Badge>
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="jg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2f7fb6" />
          <stop offset="1" stopColor="#0f7d79" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#jg)" />
      <path d="M16 46h32" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M20 40V26M32 40V26M44 40V26" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M14 22 32 13l18 9" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
