import { useEffect, useMemo, useState } from 'react'
import { Plus, RefreshCw, Upload, Pencil, Trash2, ArrowLeft, Lightbulb, CheckCheck, Scale, Info, Radar, ClipboardList } from 'lucide-react'
import { ColarLista } from './ColarLista'
import { call } from '../api'
import { Card, Empty, Loading, ErrorNote, PageHeader, useNav, Modal, Badge, SyncBadge, Tabs, Field, useToast, UrgencyBadge, ConfirmBadge } from '../ui'
import { useAsync, formatCnj, formatBR, fmtDateTime, fmtMoney, todayLocal, useDebounced, relDays } from '../lib'
import { urgencia } from '../../../shared/prazos'
import type { Process, Movement, Deadline, Task, AgendaEvent, DocumentRec } from '../../../shared/types'
import type { Sugestao } from '../../../shared/sugestoes'
import { ProcessForm, DeadlineForm, TaskForm, EventForm, type DeadlinePrefill, tipoLabel } from '../forms'
import { DeadlineDetail } from './Prazos'
import { ResumoMovimentacaoModal } from './ResumoIntimacao'

export function Processos() {
  const { go, refreshKey, refresh, route } = useNav()
  const toast = useToast()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('ativo')
  const [sync, setSync] = useState('')
  const dq = useDebounced(q)
  const [form, setForm] = useState(false)
  const [colar, setColar] = useState(false)
  const [importing, setImporting] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (route.open === 'novo') setForm(true)
    if (route.open === 'importar') importar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.open])
  const { data, loading, error, reload } = useAsync<Process[]>(() => call('processes.list', { q: dq || undefined, status: status || undefined, sync: sync || undefined }), [dq, status, sync, refreshKey])

  async function importar() {
    try {
      const r = await call('processes.importCsv')
      if (r) {
        setImporting(r)
        reload()
        refresh()
      }
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  const syncAll = async () => {
    setBusy(true)
    try {
      const r = await call('processes.syncAll')
      toast(`DataJud: ${r.ok}/${r.total} consultado(s), ${r.novos} nova(s) movimentação(ões), ${r.falhas} sem retorno.`, r.falhas ? 'info' : 'success')
      reload()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <PageHeader title="Processos" sub="Cadastro por número CNJ, com consulta opcional à API Pública do DataJud. A busca automática por OAB não é garantida por nenhuma fonte pública — use também Publicações e a importação de planilha.">
        <button className="btn" onClick={() => go({ page: 'descoberta' })}><Radar size={15} /> Descobrir pela OAB</button>
        <button className="btn" onClick={importar}><Upload size={15} /> Importar CSV</button>
        <button className="btn" onClick={syncAll} disabled={busy}><RefreshCw size={15} className={busy ? 'spin' : ''} /> {busy ? 'Consultando…' : 'Atualizar ativos (DataJud)'}</button>
        <button className="btn" onClick={() => setColar(true)}><ClipboardList size={15} /> Colar lista de processos</button>
        <button className="btn btn-primary" onClick={() => setForm(true)}><Plus size={15} /> Cadastrar processo</button>
      </PageHeader>
      <div className="toolbar">
        <input className="input" placeholder="Número, título, parte contrária, cliente, classe…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 320 }} />
        <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Situação">
          <option value="">Todas as situações</option><option value="ativo">Ativos</option><option value="suspenso">Suspensos</option><option value="arquivado">Arquivados</option><option value="encerrado">Encerrados</option>
        </select>
        <select className="select" value={sync} onChange={(e) => setSync(e.target.value)} aria-label="Sincronização">
          <option value="">Qualquer sincronização</option><option value="ok">Atualizados</option><option value="nunca">Nunca consultados</option><option value="nao_encontrado">Não localizados</option><option value="erro">Com erro</option><option value="indisponivel">Fonte indisponível</option><option value="nao_suportado">Sem fonte automática</option>
        </select>
      </div>
      <Card flush>
        {loading && !data ? <Loading /> : error ? <ErrorNote error={error} /> : !data?.length ? (
          <Empty title="Nenhum processo encontrado" icon={<Scale size={22} />} action={<button className="btn btn-primary" onClick={() => setForm(true)}>Cadastrar processo</button>}>
            Informe o número CNJ. O tribunal é identificado pelo próprio número e o dígito verificador é conferido.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Processo</th><th>Cliente / partes</th><th>Tribunal</th><th>Próximo prazo</th><th>Atualização</th></tr></thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id} className="clickable" onClick={() => go({ page: 'processo', id: p.id })}>
                    <td><div className="mono strong">{formatCnj(p.numero_cnj)}</div><div className="cell-sub">{p.titulo ?? p.classe ?? '—'}</div></td>
                    <td><div>{p.cliente_nome ?? <span className="muted">sem cliente</span>}</div><div className="cell-sub">{p.parte_contraria ? `x ${p.parte_contraria}` : ''}</div></td>
                    <td><div>{p.tribunal ?? '—'}</div><div className="cell-sub">{p.orgao_julgador ?? ''}</div></td>
                    <td className="nowrap">{p.proximo_prazo ? <><b>{formatBR(p.proximo_prazo)}</b><div className="cell-sub">{p.prazos_pendentes} pendente(s)</div></> : <span className="muted">—</span>}</td>
                    <td><SyncBadge s={p.sync_status} /><div className="cell-sub">{p.last_sync_at ? fmtDateTime(p.last_sync_at) : `origem: ${p.fonte}`}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {colar && <ColarLista onClose={() => setColar(false)} onDone={() => { reload(); refresh() }} />}
      {form && <ProcessForm onClose={() => setForm(false)} onSaved={(p) => { reload(); refresh(); go({ page: 'processo', id: p.id }) }} />}
      {importing && (
        <Modal title={`Importação de ${importing.arquivo}`} onClose={() => setImporting(null)} footer={<button className="btn btn-primary" onClick={() => setImporting(null)}>Fechar</button>}>
          <div className="notice success">{importing.criados} processo(s) criado(s); {importing.clientesCriados} cliente(s) criado(s).</div>
          {importing.duplicados.length > 0 && <div className="notice warn small">Já cadastrados (ignorados): {importing.duplicados.join(', ')}</div>}
          {importing.invalidos.length > 0 && <div className="notice danger small"><div>{importing.invalidos.map((x: string, i: number) => <div key={i}>{x}</div>)}</div></div>}
          <p className="small muted">Formato aceito: CSV com colunas numero_cnj; titulo; cliente; parte_contraria; observacoes (separador ; ou ,).</p>
        </Modal>
      )}
    </div>
  )
}

type Tab = 'mapa' | 'movimentos' | 'prazos' | 'tarefas' | 'documentos' | 'sync'

export function ProcessoDetalhe({ id, initialTab }: { id: number; initialTab?: string }) {
  const { go, refreshKey, refresh } = useNav()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>((initialTab as Tab) ?? 'mapa')
  const [tick, setTick] = useState(0)
  const { data: p, error } = useAsync<Process>(() => call('processes.get', id), [id, refreshKey, tick])
  const [edit, setEdit] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  if (error) return <ErrorNote error={error} />
  if (!p) return <Loading />
  const bump = () => { setTick((t) => t + 1); refresh() }

  const consultar = async () => {
    setSyncing(true)
    try {
      const r = await call('processes.sync', id)
      toast(r.mensagem, r.status === 'ok' ? 'success' : r.status === 'nao_encontrado' || r.status === 'indisponivel' ? 'info' : 'error')
      bump()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="page">
      <div>
        <button className="btn btn-ghost btn-sm" onClick={() => go({ page: 'processos' })}><ArrowLeft size={15} /> Processos</button>
      </div>
      <PageHeader title={formatCnj(p.numero_cnj)} sub={<>{p.titulo ?? p.classe ?? 'Processo'} · {p.tribunal ?? '—'} {p.segmento ? `(${p.segmento})` : ''}</>}>
        <button className="btn" onClick={consultar} disabled={syncing || p.sync_status === 'nao_suportado'} title={p.sync_status === 'nao_suportado' ? 'Tribunal sem endpoint no DataJud' : ''}>
          <RefreshCw size={15} /> {syncing ? 'Consultando…' : 'Consultar DataJud'}
        </button>
        <button className="btn" onClick={() => setEdit(true)}><Pencil size={15} /> Editar</button>
        <button className="btn btn-danger" onClick={() => setConfirmDel(true)}><Trash2 size={15} /> Excluir</button>
      </PageHeader>

      <div className="grid g4">
        <Card title="Cliente">{p.client_id ? <button className="link" onClick={() => go({ page: 'cliente', id: p.client_id! })}>{p.cliente_nome}</button> : <span className="muted">Não vinculado</span>}<div className="small muted">{p.polo ? `Polo ${p.polo}` : ''}{p.parte_contraria ? ` · x ${p.parte_contraria}` : ''}</div></Card>
        <Card title="Órgão e classe"><div>{p.orgao_julgador ?? '—'}</div><div className="small muted">{p.classe ?? ''}</div></Card>
        <Card title="Situação"><div className="row"><Badge color={p.status === 'ativo' ? 'green' : 'gray'}>{p.status}</Badge> {p.valor_causa ? <span className="small">{fmtMoney(p.valor_causa)}</span> : null}</div><div className="small muted">{p.assuntos ?? ''}</div></Card>
        <Card title="Dados externos">
          <SyncBadge s={p.sync_status} />
          <div className="small muted" style={{ marginTop: 4 }}>
            Origem do cadastro: {p.fonte}<br />
            Última consulta: {fmtDateTime(p.last_sync_at)}<br />
            Atualização na fonte: {fmtDateTime(p.last_source_update)}
          </div>
        </Card>
      </div>
      {p.sync_message && <div className={`notice ${p.sync_status === 'ok' ? 'info' : 'warn'} small`}><Info size={15} /> {p.sync_message}</div>}

      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'mapa', label: 'Mapa do processo' },
          { id: 'movimentos', label: `Movimentações (${p.movimentos_count ?? 0})` },
          { id: 'prazos', label: `Prazos (${p.prazos_pendentes ?? 0} pend.)` },
          { id: 'tarefas', label: 'Tarefas e agenda' },
          { id: 'documentos', label: 'Documentos' },
          { id: 'sync', label: 'Consultas' }
        ]}
      />
      {tab === 'mapa' && <MapaProcesso process={p} tick={tick} />}
      {tab === 'movimentos' && <MovimentosTab process={p} tick={tick} onChanged={bump} />}
      {tab === 'prazos' && <PrazosTab process={p} tick={tick} onChanged={bump} />}
      {tab === 'tarefas' && <TarefasTab process={p} tick={tick} onChanged={bump} />}
      {tab === 'documentos' && <DocsTab process={p} tick={tick} />}
      {tab === 'sync' && <SyncTab process={p} tick={tick} />}

      {edit && <ProcessForm initial={p} onClose={() => setEdit(false)} onSaved={bump} />}
      {confirmDel && (
        <Modal title="Excluir processo" onClose={() => setConfirmDel(false)} footer={<><button className="btn" onClick={() => setConfirmDel(false)}>Cancelar</button><button className="btn btn-danger" onClick={async () => { await call('processes.delete', p.id); toast('Processo excluído.'); refresh(); go({ page: 'processos' }) }}>Excluir definitivamente</button></>}>
          <div className="notice danger">A exclusão remove também as movimentações e os prazos deste processo. Prefira alterar a situação para “arquivado”. Faça um backup antes, se necessário.</div>
        </Modal>
      )}
    </div>
  )
}

interface TLItem {
  key: string
  kind: 'mov' | 'prazo' | 'tarefa' | 'evento' | 'doc'
  date: string
  title: string
  sub?: string
  badge?: React.ReactNode
  onClick?: () => void
}

function MapaProcesso({ process, tick }: { process: Process; tick: number }) {
  const today = todayLocal()
  const { data } = useAsync(async () => {
    const [movs, prazos, tarefas, eventos, docs] = await Promise.all([
      call('movements.list', process.id),
      call('deadlines.list', { processId: process.id }),
      call('tasks.list', { processId: process.id }),
      call('events.list', { processId: process.id }),
      call('documents.list', { processId: process.id })
    ])
    return { movs, prazos, tarefas, eventos, docs }
  }, [process.id, tick])
  const [open, setOpen] = useState<number | null>(null)
  const items = useMemo(() => {
    if (!data) return []
    const out: TLItem[] = []
    for (const m of data.movs) out.push({ key: `m${m.id}`, kind: 'mov', date: m.data, title: m.descricao, sub: `${m.complemento ? m.complemento.slice(0, 160) + ' · ' : ''}fonte: ${m.fonte}`, badge: m.relevante && !m.analisada ? <Badge color="amber">analisar</Badge> : null })
    for (const d of data.prazos) if (d.status !== 'cancelado') out.push({ key: `p${d.id}`, kind: 'prazo', date: d.data_vencimento, title: `Prazo: ${d.titulo}`, sub: d.status === 'cumprido' ? `cumprido — ${d.evidencia_conclusao}` : d.responsavel ? `resp.: ${d.responsavel}` : 'sem responsável', badge: <><UrgencyBadge u={urgencia(today, d.data_vencimento, d.status)} />{d.status === 'pendente' && <ConfirmBadge ok={!!d.vencimento_confirmado} />}</>, onClick: () => setOpen(d.id) })
    for (const t of data.tarefas) if (t.data_limite) out.push({ key: `t${t.id}`, kind: 'tarefa', date: t.data_limite, title: `Tarefa: ${t.titulo}`, sub: t.status })
    for (const e of data.eventos) out.push({ key: `e${e.id}`, kind: 'evento', date: e.inicio, title: `${e.tipo === 'audiencia' ? 'Audiência' : 'Compromisso'}: ${e.titulo}`, sub: e.local ?? undefined })
    for (const d of data.docs) out.push({ key: `d${d.id}`, kind: 'doc', date: d.created_at, title: `Documento: ${d.titulo}`, sub: d.arquivo_nome })
    return out.sort((a, b) => b.date.localeCompare(a.date))
  }, [data, today])
  if (!data) return <Loading />
  if (!items.length) return <Card><Empty title="Linha do tempo vazia">Consulte o DataJud ou cadastre movimentações, prazos, tarefas e documentos para montar o mapa do processo.</Empty></Card>
  const futuros = items.filter((i) => i.date.slice(0, 10) > today)
  const passados = items.filter((i) => i.date.slice(0, 10) <= today)
  return (
    <Card title="Mapa inteligente do processo" actions={<span className="legend"><span><i style={{ background: '#8a96a8' }} />movimentação</span><span><i style={{ background: 'var(--danger)' }} />prazo</span><span><i style={{ background: 'var(--warning)' }} />tarefa</span><span><i style={{ background: 'var(--accent)' }} />agenda</span><span><i style={{ background: 'var(--info)' }} />documento</span></span>}>
      <div className="timeline">
        {futuros.map((i) => <TL key={i.key} i={i} futuro />)}
        <div className="tl-today">— Hoje, {formatBR(today)} —</div>
        {passados.map((i) => <TL key={i.key} i={i} />)}
      </div>
      {open !== null && <DeadlineDetail id={open} onClose={() => setOpen(null)} onEdit={() => setOpen(null)} onChanged={() => {}} />}
    </Card>
  )
}

function TL({ i, futuro }: { i: TLItem; futuro?: boolean }) {
  return (
    <div className={`tl-item ${i.kind} ${futuro ? 'futuro' : ''}`}>
      <span className="tl-dot" />
      <div className="tl-card" onClick={i.onClick} style={{ cursor: i.onClick ? 'pointer' : 'default' }}>
        <div className="row"><span className="tl-date">{fmtDateTime(i.date)}</span><span className="spacer" />{i.badge}</div>
        <div className="strong">{i.title}</div>
        {i.sub && <div className="small muted">{i.sub}</div>}
      </div>
    </div>
  )
}

function MovimentosTab({ process, tick, onChanged }: { process: Process; tick: number; onChanged: () => void }) {
  const toast = useToast()
  const { data, reload } = useAsync<Movement[]>(() => call('movements.list', process.id), [process.id, tick])
  const [add, setAdd] = useState(false)
  const [sug, setSug] = useState<{ m: Movement; s: Sugestao[] } | null>(null)
  const [resumo, setResumo] = useState<number | null>(null)
  const [prefill, setPrefill] = useState<DeadlinePrefill | null>(null)
  const [evPrefill, setEvPrefill] = useState<any>(null)
  const [only, setOnly] = useState(false)
  const list = (data ?? []).filter((m) => !only || (m.relevante && !m.analisada))
  const sugerir = async (m: Movement) => {
    const s = await call('deadlines.suggest', `${m.descricao} ${m.complemento ?? ''}`)
    setSug({ m, s })
  }
  return (
    <Card
      title="Movimentações"
      actions={<>
        <label className="check small"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Somente relevantes não analisadas</label>
        <button className="btn btn-sm btn-primary" onClick={() => setAdd(true)}><Plus size={14} /> Registrar movimentação</button>
      </>}
      flush
    >
      {!list.length ? <Empty title="Nenhuma movimentação">Use “Consultar DataJud” ou registre manualmente movimentações e intimações.</Empty> : (
        <table className="table">
          <thead><tr><th>Data</th><th>Movimentação</th><th>Origem</th><th></th></tr></thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.id}>
                <td className="nowrap small">{fmtDateTime(m.data)}</td>
                <td><div className="cell-title">{m.descricao}{m.codigo ? <span className="muted small"> (cód. {m.codigo})</span> : null}</div>{m.complemento && (m.complemento.length > 240 ? <div className="cell-sub">{m.complemento.slice(0, 240)}… <button className="link small" onClick={() => setResumo(m.id)}>Resumo organizado</button></div> : <div className="cell-sub pre">{m.complemento}</div>)}</td>
                <td><Badge color="outline">{m.fonte}</Badge>{m.relevante ? <div style={{ marginTop: 4 }}>{m.analisada ? <Badge color="green">analisada</Badge> : <Badge color="amber">relevante</Badge>}</div> : null}</td>
                <td className="nowrap">
                  <button className="btn btn-sm" onClick={() => sugerir(m)} title="Central Inteligente de Prazos"><Lightbulb size={14} /> Prazo?</button>{' '}
                  {!m.analisada && <button className="btn btn-sm btn-ghost" title="Marcar como analisada" onClick={async () => { await call('movements.setAnalyzed', m.id, true); reload(); onChanged() }}><CheckCheck size={14} /></button>}
                  {m.fonte === 'manual' && <button className="btn btn-sm btn-ghost" title="Excluir" onClick={async () => { await call('movements.delete', m.id); toast('Movimentação excluída.'); reload(); onChanged() }}><Trash2 size={14} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {add && <AddMovement processId={process.id} onClose={() => setAdd(false)} onSaved={() => { reload(); onChanged() }} />}
      {resumo !== null && <ResumoMovimentacaoModal movementId={resumo} onClose={() => setResumo(null)} />}
      {sug && (
        <Modal title="Central Inteligente de Prazos" onClose={() => setSug(null)} footer={<>
          <button className="btn" onClick={async () => { await call('movements.setAnalyzed', sug.m.id, true); setSug(null); reload(); onChanged() }}>Não abre prazo — marcar analisada</button>
          <button className="btn btn-primary" onClick={() => { setPrefill({ process_id: process.id, movement_id: sug.m.id, ato_origem: `${formatBR(sug.m.data)} — ${sug.m.descricao}${sug.m.complemento ? ': ' + sug.m.complemento : ''}`, data_ciencia: sug.m.data.slice(0, 10) }); setSug(null) }}>Cadastrar prazo manualmente</button>
        </>}>
          <div className="notice info small"><Info size={15} /> Sugestões por regras transparentes de palavras-chave (sem IA). Confirme o tipo de ato, a data da ciência e o rito antes de cadastrar.</div>
          <div className="small"><b>{sug.m.descricao}</b> {sug.m.complemento && <span className="muted">— {sug.m.complemento}</span>}</div>
          {!sug.s.length ? <p className="muted">Nenhum padrão de prazo reconhecido nesta movimentação.</p> : sug.s.map((s) => (
            <div key={s.tipo} className="card" style={{ boxShadow: 'none' }}>
              <div className="card-b row">
                <div style={{ flex: 1 }}>
                  <div className="strong">{s.titulo} {s.dias ? `— ${s.dias} dias ${s.contagem === 'uteis' ? 'úteis' : 'corridos'}` : ''}</div>
                  <div className="small muted">{s.baseLegal} · {s.motivo} · confiança {s.confianca}</div>
                </div>
                {s.evento ? (
                  <button className="btn btn-sm" onClick={() => { setEvPrefill({ process_id: process.id, tipo: 'audiencia', titulo: 'Audiência', descricao: sug.m.descricao }); setSug(null) }}>Criar compromisso</button>
                ) : (
                  <button className="btn btn-sm btn-primary" onClick={() => {
                    setPrefill({ process_id: process.id, movement_id: sug.m.id, titulo: s.titulo, tipo: s.tipo, prazo_dias: s.dias, contagem: s.contagem, ato_origem: `${formatBR(sug.m.data)} — ${sug.m.descricao}${sug.m.complemento ? ': ' + sug.m.complemento : ''}`, data_ciencia: sug.m.data.slice(0, 10) })
                    setSug(null)
                  }}>Usar sugestão</button>
                )}
              </div>
            </div>
          ))}
        </Modal>
      )}
      {prefill && <DeadlineForm prefill={prefill} onClose={() => setPrefill(null)} onSaved={() => { reload(); onChanged() }} />}
      {evPrefill && <EventForm prefill={evPrefill} onClose={() => setEvPrefill(null)} onSaved={onChanged} />}
    </Card>
  )
}

function AddMovement({ processId, onClose, onSaved }: { processId: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ data: todayLocal(), descricao: '', complemento: '' })
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    try {
      const r = await call('movements.add', processId, f)
      if (!r.inserted) setErr('Movimentação idêntica já registrada.')
      else {
        onSaved()
        onClose()
      }
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Modal title="Registrar movimentação / intimação" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></>}>
      <Field label="Data" htmlFor="mv-d"><input id="mv-d" type="date" className="input" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></Field>
      <Field label="Descrição *" htmlFor="mv-desc" hint="Ex.: Intimação — decisão interlocutória; Publicada sentença"><input id="mv-desc" className="input" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      <Field label="Teor / complemento" htmlFor="mv-c"><textarea id="mv-c" className="textarea" value={f.complemento} onChange={(e) => setF({ ...f, complemento: e.target.value })} /></Field>
      <ErrorNote error={err} />
    </Modal>
  )
}

function PrazosTab({ process, tick, onChanged }: { process: Process; tick: number; onChanged: () => void }) {
  const today = todayLocal()
  const { data, reload } = useAsync<Deadline[]>(() => call('deadlines.list', { processId: process.id }), [process.id, tick])
  const [form, setForm] = useState<{ initial?: Deadline } | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  return (
    <Card title="Prazos judiciais do processo" actions={<button className="btn btn-sm btn-primary" onClick={() => setForm({})}><Plus size={14} /> Novo prazo</button>} flush>
      {!data?.length ? <Empty title="Nenhum prazo cadastrado" /> : (
        <table className="table">
          <thead><tr><th>Vencimento</th><th>Prazo</th><th>Responsável</th><th>Situação</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.id} className="clickable" onClick={() => setOpen(d.id)}>
                <td className="nowrap"><b>{formatBR(d.data_vencimento)}</b><div className="cell-sub">{d.status === 'pendente' ? relDays(d.data_vencimento, today) : d.status}</div></td>
                <td><div className="cell-title">{d.titulo}</div><div className="cell-sub">{tipoLabel(d.tipo)}</div></td>
                <td>{d.responsavel ?? '—'}</td>
                <td><UrgencyBadge u={urgencia(today, d.data_vencimento, d.status)} /> {d.status === 'pendente' && <ConfirmBadge ok={!!d.vencimento_confirmado} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {form && <DeadlineForm initial={form.initial} prefill={{ process_id: process.id }} onClose={() => setForm(null)} onSaved={() => { reload(); onChanged() }} />}
      {open !== null && <DeadlineDetail id={open} onClose={() => setOpen(null)} onEdit={(d) => { setOpen(null); setForm({ initial: d }) }} onChanged={() => { reload(); onChanged() }} />}
    </Card>
  )
}

function TarefasTab({ process, tick, onChanged }: { process: Process; tick: number; onChanged: () => void }) {
  const { data: tasks, reload } = useAsync<Task[]>(() => call('tasks.list', { processId: process.id }), [process.id, tick])
  const { data: events, reload: reloadEv } = useAsync<AgendaEvent[]>(() => call('events.list', { processId: process.id }), [process.id, tick])
  const [tf, setTf] = useState(false)
  const [ef, setEf] = useState(false)
  return (
    <div className="grid g2">
      <Card title="Tarefas" actions={<button className="btn btn-sm" onClick={() => setTf(true)}><Plus size={14} /> Tarefa</button>}>
        {!tasks?.length ? <p className="muted small">Nenhuma tarefa.</p> : tasks.map((t) => (
          <div key={t.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <input type="checkbox" checked={t.status === 'concluida'} onChange={async (e) => { await call('tasks.update', t.id, { status: e.target.checked ? 'concluida' : 'aberta' }); reload(); onChanged() }} aria-label="Concluir" />
            <div style={{ flex: 1 }}><div className={t.status === 'concluida' ? 'muted' : 'strong'} style={{ textDecoration: t.status === 'concluida' ? 'line-through' : undefined }}>{t.titulo}</div><div className="small muted">{t.data_limite ? formatBR(t.data_limite) : 'sem data'}{t.responsavel ? ` · ${t.responsavel}` : ''}</div></div>
          </div>
        ))}
      </Card>
      <Card title="Audiências e compromissos" actions={<button className="btn btn-sm" onClick={() => setEf(true)}><Plus size={14} /> Compromisso</button>}>
        {!events?.length ? <p className="muted small">Nenhum compromisso.</p> : events.map((e) => (
          <div key={e.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <div className="strong">{e.titulo} <Badge color="outline">{e.tipo}</Badge></div>
            <div className="small muted">{fmtDateTime(e.inicio)}{e.local ? ` · ${e.local}` : ''}</div>
          </div>
        ))}
      </Card>
      {tf && <TaskForm prefill={{ process_id: process.id, client_id: process.client_id }} onClose={() => setTf(false)} onSaved={() => { reload(); onChanged() }} />}
      {ef && <EventForm prefill={{ process_id: process.id, client_id: process.client_id }} onClose={() => setEf(false)} onSaved={() => { reloadEv(); onChanged() }} />}
    </div>
  )
}

function DocsTab({ process, tick }: { process: Process; tick: number }) {
  const toast = useToast()
  const { data, reload } = useAsync<DocumentRec[]>(() => call('documents.list', { processId: process.id }), [process.id, tick])
  const importar = async () => {
    try {
      const r = await call('documents.import', { process_id: process.id, client_id: process.client_id })
      if (r.importados) toast(`${r.importados} documento(s) importado(s).`, 'success')
      if (r.duplicados.length) toast(`Atenção: possível duplicidade — ${r.duplicados.join('; ')}`, 'info')
      reload()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  return (
    <Card title="Documentos do processo" actions={<button className="btn btn-sm btn-primary" onClick={importar}><Upload size={14} /> Adicionar arquivos</button>} flush>
      {!data?.length ? <Empty title="Nenhum documento" /> : (
        <table className="table">
          <tbody>
            {data.map((d) => (
              <tr key={d.id}>
                <td><div className="cell-title">{d.titulo}</div><div className="cell-sub">{d.arquivo_nome} · {(d.tamanho / 1024).toFixed(0)} KB · {d.origem}</div></td>
                <td className="nowrap small">{fmtDateTime(d.created_at)}</td>
                <td className="nowrap"><button className="btn btn-sm" onClick={() => call('documents.open', d.id).catch((e) => toast(e.message, 'error'))}>Abrir</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}

function SyncTab({ process, tick }: { process: Process; tick: number }) {
  const { data } = useAsync(() => call('processes.syncLog', process.id), [process.id, tick])
  return (
    <Card title="Histórico de consultas externas" flush>
      <div className="card-b">
        <div className="notice info small"><Info size={15} /> Fonte: API Pública DataJud (CNJ). Não inclui processos sob sigilo, pode ter defasagem em relação ao tribunal e não permite busca por advogado/OAB. Confira sempre o sistema do tribunal.</div>
      </div>
      {!data?.length ? <Empty title="Nenhuma consulta realizada" /> : (
        <table className="table">
          <thead><tr><th>Data</th><th>Fonte</th><th>Resultado</th><th>Mensagem</th></tr></thead>
          <tbody>{data.map((l) => <tr key={l.id}><td className="nowrap small">{fmtDateTime(l.at)}</td><td>{l.fonte}</td><td><SyncBadge s={l.status} /></td><td className="small">{l.mensagem}</td></tr>)}</tbody>
        </table>
      )}
    </Card>
  )
}
