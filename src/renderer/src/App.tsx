import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  LayoutDashboard, Scale, CalendarClock, ListChecks, CalendarDays, Users, Newspaper, FileText, Calculator, Bot,
  ShieldCheck, Settings, Bell, Search, AlertTriangle, CheckCheck, X, FolderOpen, Gavel, User, File, Radar, Plug, UserCog, Building2, LogOut, Repeat, MessageCircle, FolderInput
} from 'lucide-react'
import { ContaFlow, type ContaEstado } from './pages/Conta'
import { Integracoes } from './pages/Integracoes'
import { Equipe } from './pages/Equipe'
import { WhatsApp } from './pages/WhatsApp'
import { WhatsAppLocal } from './pages/WhatsAppLocal'
import { Importacao } from './pages/Importacao'
import { Descoberta } from './pages/Descoberta'
import { call, onEvent, startupInfo } from './api'
import { Nav, type Route, type PageId, Logo, useToast, Loading, Badge, useNav } from './ui'
import { useAsync, useDebounced, cx, fmtDateTime, formatCnj } from './lib'
import type { Profile, AlertRec, SearchResult, DashboardData } from '../../shared/types'
import { Onboarding } from './pages/Onboarding'
import { Dashboard } from './pages/Dashboard'
import { Processos, ProcessoDetalhe } from './pages/Processos'
import { Prazos } from './pages/Prazos'
import { Tarefas } from './pages/Tarefas'
import { Agenda } from './pages/Agenda'
import { Clientes, ClienteDetalhe } from './pages/Clientes'
import { Publicacoes } from './pages/Publicacoes'
import { Documentos } from './pages/Documentos'
import { Calculadoras } from './pages/Calculadoras'
import { Assistente } from './pages/Assistente'
import { Auditoria } from './pages/Auditoria'
import { Configuracoes } from './pages/Configuracoes'

export function App() {
  const [conta, setConta] = useState<ContaEstado | undefined>(undefined)
  const [versao, setVersao] = useState(0)
  const recarregar = useCallback(() => {
    call('conta.estado').then(setConta).catch(() => setConta(undefined))
  }, [])
  useEffect(() => {
    recarregar()
    // Login, troca de escritório ou saída: remonta a área de trabalho do zero para não sobrar estado de outro escritório.
    return onEvent((ev) => {
      if (ev.type === 'conta-alterada') {
        setConta(undefined)
        setVersao((v) => v + 1)
        recarregar()
      }
    })
  }, [recarregar])
  if (!conta) return <Loading />
  if (conta.modo === 'escritorio' && !conta.escritorioAtivo) return <ContaFlow key={`conta-${versao}`} estado={conta} onChange={recarregar} />
  return <AreaDeTrabalho key={`area-${versao}`} conta={conta} />
}

function AreaDeTrabalho({ conta }: { conta: ContaEstado }) {
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [integrity, setIntegrity] = useState<string>('ok')
  useEffect(() => {
    call('profile.get').then(setProfile).catch(() => setProfile(null))
    startupInfo().then((s) => setIntegrity(s.integridade)).catch(() => {})
  }, [])
  if (profile === undefined) return <Loading />
  if (profile === null) return <Onboarding onDone={setProfile} escritorio={conta.escritorioAtivo?.nome ?? null} />
  return <Shell profile={profile} integrity={integrity} onProfile={setProfile} conta={conta} />
}

const NAV: { id: PageId; label: string; icon: any; section?: string }[] = [
  { id: 'dashboard', label: 'Painel', icon: LayoutDashboard, section: 'Escritório' },
  { id: 'prazos', label: 'Central de Prazos', icon: CalendarClock },
  { id: 'processos', label: 'Processos', icon: Scale },
  { id: 'descoberta', label: 'Descoberta por OAB', icon: Radar },
  { id: 'publicacoes', label: 'Publicações', icon: Newspaper },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'tarefas', label: 'Tarefas', icon: ListChecks },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'documentos', label: 'Documentos e modelos', icon: FileText, section: 'Produção' },
  { id: 'calculadoras', label: 'Calculadoras', icon: Calculator },
  { id: 'assistente', label: 'Assistente de IA', icon: Bot },
  { id: 'auditoria', label: 'Auditoria da rotina', icon: ShieldCheck, section: 'Controle' },
  { id: 'importacao', label: 'Importar pasta', icon: FolderInput },
  { id: 'configuracoes', label: 'Configurações', icon: Settings }
]

/** No modo local, o WhatsApp mostra onde aparece o QR oficial da Meta e o que falta para conectar. */
const NAV_LOCAL: { id: PageId; label: string; icon: any; section?: string }[] = [{ id: 'whatsapp', label: 'WhatsApp e agentes', icon: MessageCircle, section: 'Atendimento' }]

/** Itens que só existem no modo escritório (conta com login). */
const NAV_ESCRITORIO: { id: PageId; label: string; icon: any; section?: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp e atendimento', icon: MessageCircle, section: 'Escritório e equipe' },
  { id: 'integracoes', label: 'Integrações', icon: Plug },
  { id: 'equipe', label: 'Equipe e segurança', icon: UserCog }
]

function Shell({ profile, integrity, onProfile, conta }: { profile: Profile; integrity: string; onProfile: (p: Profile) => void; conta: ContaEstado }) {
  const esc = conta.escritorioAtivo
  const navItens = esc ? [...NAV, ...NAV_ESCRITORIO] : [...NAV, ...NAV_LOCAL]
  const [route, setRoute] = useState<Route>({ page: 'dashboard' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const toast = useToast()
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])
  const go = useCallback((r: Route) => {
    setRoute(r)
    setDrawer(false)
    document.querySelector('.content')?.scrollTo({ top: 0 })
  }, [])

  useEffect(
    () =>
      onEvent((ev) => {
        if (ev.type === 'alerts-changed' || ev.type === 'data-changed') refresh()
        if (ev.type === 'navigate') {
          const p = (ev.payload as any)?.page
          if (p === 'alertas') setDrawer(true)
          else if (p) go({ page: p })
        }
      }),
    [refresh, go]
  )

  const { data: dash } = useAsync<DashboardData>(() => call('dashboard.get'), [refreshKey])
  const { data: alerts, reload: reloadAlerts } = useAsync<AlertRec[]>(() => call('alerts.list', { limit: 100 }), [refreshKey])
  const unread = (alerts ?? []).filter((a) => !a.lido)
  const critical = unread.filter((a) => a.nivel === 'critico')

  const counts: Partial<Record<PageId, { n: number; soft?: boolean }>> = {
    prazos: dash ? { n: dash.counts.prazos_vencidos + dash.counts.prazos_7dias } : undefined,
    tarefas: dash ? { n: dash.counts.tarefas_atrasadas } : undefined,
    publicacoes: dash ? { n: dash.counts.publicacoes_novas, soft: true } : undefined
  }

  const nav = useMemo(() => ({ route, go, refreshKey, refresh }), [route, go, refreshKey, refresh])

  return (
    <Nav.Provider value={nav}>
      <div className="app">
        <aside className="sidebar" aria-label="Navegação principal">
          <div className="brand">
            <Logo />
            <div>
              <div className="brand-name">Juris Desktop</div>
              <div className="brand-sub">{esc ? esc.nome : 'Gestão jurídica local'}</div>
            </div>
          </div>
          {navItens.map((n) => {
            const Icon = n.icon
            const active = route.page === n.id || (route.page === 'processo' && n.id === 'processos') || (route.page === 'cliente' && n.id === 'clientes')
            const c = counts[n.id]
            return (
              <div key={n.id}>
                {n.section && <div className="nav-section">{n.section}</div>}
                <button className={cx('nav-item', active && 'active')} onClick={() => go({ page: n.id })} aria-current={active ? 'page' : undefined}>
                  <Icon size={17} />
                  {n.label}
                  {c && c.n > 0 && <span className={cx('count', c.soft && 'soft')}>{c.n}</span>}
                </button>
              </div>
            )
          })}
          {esc ? (
            <div className="sidebar-footer" aria-label="Escritório ativo">
              <div className="row" style={{ gap: 6 }}><Building2 size={14} /> <b>{esc.nome}</b></div>
              <div>{conta.usuario?.nome} · {esc.papelRotulo}</div>
              <div className="row" style={{ gap: 10, marginTop: 6 }}>
                <button className="link" onClick={() => call('conta.trocarEscritorio')}><Repeat size={12} /> Trocar escritório</button>
                <button className="link" onClick={() => call('conta.sair')}><LogOut size={12} /> Sair</button>
              </div>
            </div>
          ) : (
            <div className="sidebar-footer">
              Dados salvos somente neste computador.
              <br />
              Sem login, sem assinatura.
            </div>
          )}
        </aside>

        <div className="main">
          <header className="topbar">
            <GlobalSearch />
            <div className="topbar-right">
              {esc && (
                <span className="profile-chip" title="Escritório ativo" aria-label={`Escritório ativo: ${esc.nome}`}>
                  <Building2 size={15} /> <b>{esc.nome}</b>
                </span>
              )}
              <button className="icon-btn" onClick={() => setDrawer((d) => !d)} aria-label={`Alertas: ${unread.length} não lidos`} title="Alertas">
                <Bell size={18} />
                {unread.length > 0 && <span className="dot">{unread.length}</span>}
              </button>
              <button className="profile-chip btn-ghost" style={{ cursor: 'pointer' }} onClick={() => go({ page: 'configuracoes', tab: 'perfil' })} title="Perfil local">
                <span className="avatar">{profile.nome ? profile.nome.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() : profile.oab_uf}</span>
                <span>
                  {profile.nome ? <b>{profile.nome}</b> : <b>{esc ? 'Perfil do escritório' : 'Perfil local'}</b>} · OAB {profile.oab_numero}/{profile.oab_uf}
                </span>
              </button>
            </div>
          </header>

          {integrity !== 'ok' && (
            <div className="banner">
              <AlertTriangle size={16} /> A verificação de integridade do banco local apontou problemas. Restaure um backup em Configurações → Backup.
            </div>
          )}
          {critical.length > 0 && (
            <div className="banner" role="alert">
              <AlertTriangle size={16} />
              <span>
                <b>{critical.length}</b> alerta(s) crítico(s) de prazo aguardando ciência: {critical[0].titulo}
                {critical.length > 1 ? ` e mais ${critical.length - 1}` : ''}.
              </span>
              <span className="spacer" />
              <button className="btn btn-sm" onClick={() => setDrawer(true)}>Ver alertas</button>
            </div>
          )}

          <main className="content">
            <Page route={route} profile={profile} onProfile={onProfile} conta={conta} />
          </main>
        </div>
      </div>

      {drawer && (
        <AlertsDrawer
          alerts={alerts ?? []}
          onClose={() => setDrawer(false)}
          onChanged={() => {
            reloadAlerts()
            refresh()
          }}
          onOpen={(a) => {
            if (a.ref_tipo === 'prazo') go({ page: 'prazos', open: `prazo:${a.ref_id}` })
            else if (a.ref_tipo === 'tarefa') go({ page: 'tarefas' })
            else if (a.ref_tipo === 'evento') go({ page: 'agenda' })
            else if (a.ref_tipo === 'publicacao') go({ page: 'publicacoes' })
            else if (a.ref_tipo === 'sistema' && a.chave.startsWith('conferencia:')) go({ page: 'prazos' })
          }}
          onCheck={async () => {
            const r = await call('alerts.check')
            toast(r.novos ? `${r.novos} novo(s) alerta(s).` : 'Nenhum alerta novo.', 'info')
            reloadAlerts()
          }}
        />
      )}
    </Nav.Provider>
  )
}

function Page({ route, profile, onProfile, conta }: { route: Route; profile: Profile; onProfile: (p: Profile) => void; conta: ContaEstado }) {
  const esc = conta.escritorioAtivo
  switch (route.page) {
    case 'importacao':
      return <Importacao />
    case 'whatsapp':
      return esc ? <WhatsApp permissoes={esc.permissoes} /> : <WhatsAppLocal />
    case 'integracoes':
      return esc ? <Integracoes permissoes={esc.permissoes} /> : <Dashboard profile={profile} />
    case 'equipe':
      return esc ? <Equipe permissoes={esc.permissoes} mfaAtivo={!!conta.usuario?.mfaAtivo} /> : <Dashboard profile={profile} />
    case 'dashboard':
      return <Dashboard profile={profile} />
    case 'processos':
      return <Processos />
    case 'processo':
      return <ProcessoDetalhe id={route.id!} initialTab={route.tab} />
    case 'prazos':
      return <Prazos openKey={route.open} />
    case 'tarefas':
      return <Tarefas />
    case 'agenda':
      return <Agenda />
    case 'clientes':
      return <Clientes />
    case 'cliente':
      return <ClienteDetalhe id={route.id!} />
    case 'publicacoes':
      return <Publicacoes profile={profile} />
    case 'descoberta':
      return <Descoberta profile={profile} />
    case 'documentos':
      return <Documentos />
    case 'calculadoras':
      return <Calculadoras />
    case 'assistente':
      return <Assistente />
    case 'auditoria':
      return <Auditoria />
    case 'configuracoes':
      return <Configuracoes profile={profile} onProfile={onProfile} initialTab={route.tab} />
    default:
      return <Dashboard profile={profile} />
  }
}

function AlertsDrawer({ alerts, onClose, onChanged, onOpen, onCheck }: { alerts: AlertRec[]; onClose: () => void; onChanged: () => void; onOpen: (a: AlertRec) => void; onCheck: () => void }) {
  const markRead = async (id: number) => {
    await call('alerts.markRead', id)
    onChanged()
  }
  const unread = alerts.filter((a) => !a.lido)
  return (
    <aside className="drawer" aria-label="Alertas">
      <div className="drawer-h">
        <Bell size={18} />
        <h2 style={{ flex: 1 }}>Alertas</h2>
        <button className="btn btn-sm" onClick={onCheck}>Verificar agora</button>
        {unread.length > 0 && (
          <button className="btn btn-sm" onClick={async () => { await call('alerts.markAllRead'); onChanged() }}>
            <CheckCheck size={14} /> Ciente de todos
          </button>
        )}
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fechar alertas"><X size={16} /></button>
      </div>
      <div className="drawer-b">
        {alerts.length === 0 && <p className="muted small" style={{ padding: 12 }}>Nenhum alerta. Os alertas são gerados automaticamente a partir dos prazos, tarefas e compromissos cadastrados (D-5, D-3, D-1, no dia e após o vencimento).</p>}
        {alerts.map((a) => (
          <div key={a.id} className={cx('alert-item', a.nivel, a.lido ? 'lido' : null)}>
            <div className="row">
              <b style={{ flex: 1 }}>{a.titulo}</b>
              {a.nivel === 'critico' && <Badge color="red">crítico</Badge>}
            </div>
            <div className="small">{a.mensagem}</div>
            <div className="row small muted">
              <span>{fmtDateTime(a.created_at)}</span>
              <span className="spacer" />
              {(a.ref_id || a.ref_tipo === 'publicacao' || a.chave.startsWith('conferencia:')) && <button className="link small" onClick={() => onOpen(a)}>Abrir</button>}
              {!a.lido && <button className="btn btn-sm" onClick={() => markRead(a.id)}>Ciente</button>}
            </div>
          </div>
        ))}
      </div>
    </aside>
  )
}

const SEARCH_ICON: Record<SearchResult['tipo'], any> = { cliente: User, processo: Gavel, prazo: CalendarClock, tarefa: ListChecks, documento: File, evento: CalendarDays }

function GlobalSearch() {
  const { go } = useNav()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [sel, setSel] = useState(0)
  const dq = useDebounced(q, 200)
  const [results, setResults] = useState<SearchResult[]>([])
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (dq.trim().length < 2) return setResults([])
    call('search.global', dq).then((r) => {
      setResults(r)
      setSel(0)
    })
  }, [dq])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const choose = (r: SearchResult) => {
    setOpen(false)
    setQ('')
    if (r.tipo === 'cliente') go({ page: 'cliente', id: r.id })
    else if (r.tipo === 'processo') go({ page: 'processo', id: r.id })
    else if (r.tipo === 'prazo') go({ page: 'prazos', open: `prazo:${r.id}` })
    else if (r.tipo === 'tarefa') go({ page: 'tarefas' })
    else if (r.tipo === 'evento') go({ page: 'agenda' })
    else go({ page: 'documentos' })
  }
  return (
    <div className="search">
      <Search size={16} className="icon" />
      <input
        ref={ref}
        value={q}
        placeholder="Buscar processos, clientes, prazos, documentos…"
        aria-label="Busca global"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, results.length - 1))
          if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0))
          if (e.key === 'Enter' && results[sel]) choose(results[sel])
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {!q && <span className="kbd">Ctrl K</span>}
      {open && q.trim().length >= 2 && (
        <div className="search-results">
          {results.length === 0 && <div className="muted small" style={{ padding: 10 }}>Nada encontrado para “{q}”.</div>}
          {results.map((r, i) => {
            const Icon = SEARCH_ICON[r.tipo] ?? FolderOpen
            return (
              <button key={`${r.tipo}-${r.id}`} className={cx(i === sel && 'sel')} onMouseDown={() => choose(r)}>
                <Icon size={16} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <div className="strong">{r.tipo === 'processo' ? formatCnj(r.titulo) : r.titulo}</div>
                  {r.detalhe && <div className="small muted">{r.detalhe}</div>}
                </span>
                <Badge color="outline">{r.tipo}</Badge>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
