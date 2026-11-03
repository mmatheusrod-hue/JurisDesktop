import { useEffect, useState } from 'react'
import { Plus, Users, ArrowLeft, Pencil, Trash2, Archive, FolderInput, FolderOpen } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, ErrorNote, PageHeader, useNav, Badge, useToast, Modal, SyncBadge } from '../ui'
import { useAsync, useDebounced, formatCnj, formatBR, fmtDateTime } from '../lib'
import { formatDocumento } from '../../../shared/validators'
import type { Client, Process, DocumentRec, Task, AgendaEvent, AuditEntry } from '../../../shared/types'
import { ClientForm, ProcessForm, TaskForm, EventForm } from '../forms'

export function Clientes() {
  const { refreshKey, refresh, go, route } = useNav()
  const [q, setQ] = useState('')
  const [arq, setArq] = useState(false)
  const dq = useDebounced(q)
  const [form, setForm] = useState(false)
  useEffect(() => {
    if (route.open === 'novo') setForm(true)
  }, [route.open])
  const { data, loading, error, reload } = useAsync<Client[]>(() => call('clients.list', { q: dq || undefined, arquivados: arq }), [dq, arq, refreshKey])
  return (
    <div className="page">
      <PageHeader title="Clientes" sub="Cadastro, histórico, processos, documentos e compromissos de cada cliente.">
        <button className="btn" onClick={() => go({ page: 'importacao' })}><FolderInput size={15} /> Importar da pasta do escritório</button>
        <button className="btn btn-primary" onClick={() => setForm(true)}><Plus size={15} /> Novo cliente</button>
      </PageHeader>
      <div className="toolbar">
        <input className="input" placeholder="Nome, CPF/CNPJ ou e-mail…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 300 }} />
        <label className="check small"><input type="checkbox" checked={arq} onChange={(e) => setArq(e.target.checked)} /> Incluir arquivados</label>
      </div>
      <Card flush>
        {loading && !data ? <Loading /> : error ? <ErrorNote error={error} /> : !data?.length ? (
          <Empty title="Nenhum cliente" icon={<Users size={22} />} action={<button className="btn btn-primary" onClick={() => setForm(true)}>Cadastrar cliente</button>} />
        ) : (
          <table className="table">
            <thead><tr><th>Nome</th><th>Documento</th><th>Contato</th><th>Processos</th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => go({ page: 'cliente', id: c.id })}>
                  <td><div className="cell-title">{c.nome} {c.arquivado ? <Badge>arquivado</Badge> : null}</div><div className="cell-sub">{c.tipo === 'PF' ? 'Pessoa física' : 'Pessoa jurídica'}</div></td>
                  <td className="mono small">{formatDocumento(c.documento) || '—'}</td>
                  <td className="small">{c.email ?? ''}<div className="cell-sub">{c.telefone ?? ''}</div></td>
                  <td>{c.processos_count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {form && <ClientForm onClose={() => setForm(false)} onSaved={(c) => { reload(); refresh(); go({ page: 'cliente', id: c.id }) }} />}
    </div>
  )
}

export function ClienteDetalhe({ id }: { id: number }) {
  const { go, refresh } = useNav()
  const toast = useToast()
  const [tick, setTick] = useState(0)
  const { data: c, error } = useAsync<Client>(() => call('clients.get', id), [id, tick])
  const { data: procs } = useAsync<Process[]>(() => call('processes.list', { clientId: id }), [id, tick])
  const { data: docs } = useAsync<DocumentRec[]>(() => call('documents.list', { clientId: id }), [id, tick])
  const { data: tasks } = useAsync<Task[]>(() => call('tasks.list', { clientId: id }), [id, tick])
  const { data: events } = useAsync<AgendaEvent[]>(() => call('events.list', { clientId: id }), [id, tick])
  const { data: log } = useAsync<AuditEntry[]>(() => call('audit.log', 500), [id, tick])
  const [edit, setEdit] = useState(false)
  const [newProc, setNewProc] = useState(false)
  const [newTask, setNewTask] = useState(false)
  const [newEv, setNewEv] = useState(false)
  const [del, setDel] = useState(false)
  if (error) return <ErrorNote error={error} />
  if (!c) return <Loading />
  const bump = () => { setTick((t) => t + 1); refresh() }
  const historico = (log ?? []).filter((l) => l.entidade === 'cliente' && l.entidade_id === id)
  const importar = async () => {
    try {
      const r = await call('documents.import', { client_id: id })
      if (r.importados) toast(`${r.importados} documento(s) importado(s).`, 'success')
      bump()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  return (
    <div className="page">
      <div><button className="btn btn-ghost btn-sm" onClick={() => go({ page: 'clientes' })}><ArrowLeft size={15} /> Clientes</button></div>
      <PageHeader title={c.nome} sub={`${c.tipo === 'PF' ? 'Pessoa física' : 'Pessoa jurídica'}${c.documento ? ' · ' + formatDocumento(c.documento) : ''}`}>
        <button className="btn" onClick={async () => { await call('clients.update', id, { tipo: c.tipo, nome: c.nome, arquivado: c.arquivado ? 0 : 1 }); toast(c.arquivado ? 'Cliente reativado.' : 'Cliente arquivado.'); bump() }}><Archive size={15} /> {c.arquivado ? 'Reativar' : 'Arquivar'}</button>
        {c.pasta && <button className="btn" title={c.pasta} onClick={() => call('clients.abrirPasta', id).catch((e) => toast(e.message, 'error'))}><FolderOpen size={15} /> Abrir pasta</button>}
        <button className="btn" onClick={() => setEdit(true)}><Pencil size={15} /> Editar</button>
        <button className="btn btn-danger" onClick={() => setDel(true)}><Trash2 size={15} /> Excluir</button>
      </PageHeader>
      <div className="grid g3">
        <Card title="Dados de contato">
          <dl className="kv" style={{ gridTemplateColumns: '90px 1fr' }}>
            <dt>E-mail</dt><dd>{c.email ?? '—'}</dd>
            <dt>Telefone</dt><dd>{c.telefone ?? '—'}</dd>
            <dt>Endereço</dt><dd>{c.endereco ?? '—'}</dd>
            <dt>Observações</dt><dd className="pre">{c.observacoes ?? '—'}</dd>
          </dl>
        </Card>
        <Card className="span2" title={`Processos (${procs?.length ?? 0})`} actions={<button className="btn btn-sm" onClick={() => setNewProc(true)}><Plus size={14} /> Processo</button>} flush>
          {!procs?.length ? <Empty title="Nenhum processo vinculado" /> : (
            <table className="table"><tbody>
              {procs.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => go({ page: 'processo', id: p.id })}>
                  <td><div className="mono strong">{formatCnj(p.numero_cnj)}</div><div className="cell-sub">{p.titulo ?? p.classe ?? ''}</div></td>
                  <td>{p.tribunal}</td>
                  <td className="nowrap">{p.proximo_prazo ? `Prazo ${formatBR(p.proximo_prazo)}` : '—'}</td>
                  <td><SyncBadge s={p.sync_status} /></td>
                </tr>
              ))}
            </tbody></table>
          )}
        </Card>
      </div>
      <div className="grid g3">
        <Card title="Documentos" actions={<button className="btn btn-sm" onClick={importar}><Plus size={14} /> Arquivos</button>}>
          {!docs?.length ? <p className="muted small">Nenhum documento.</p> : docs.map((d) => (
            <div key={d.id} className="row" style={{ padding: '5px 0' }}>
              <span style={{ flex: 1 }} className="small">{d.titulo}</span>
              <button className="btn btn-sm" onClick={() => call('documents.open', d.id).catch((e) => toast(e.message, 'error'))}>Abrir</button>
            </div>
          ))}
        </Card>
        <Card title="Compromissos e tarefas" actions={<><button className="btn btn-sm" onClick={() => setNewEv(true)}><Plus size={14} /> Compromisso</button><button className="btn btn-sm" onClick={() => setNewTask(true)}><Plus size={14} /> Tarefa</button></>}>
          {!events?.length && !tasks?.length ? <p className="muted small">Nada registrado.</p> : (
            <div className="stack" style={{ gap: 6 }}>
              {(events ?? []).map((e) => <div key={`e${e.id}`} className="small"><b>{fmtDateTime(e.inicio)}</b> — {e.titulo} <Badge color="outline">{e.tipo}</Badge></div>)}
              {(tasks ?? []).map((t) => <div key={`t${t.id}`} className="small">{t.status === 'concluida' ? '✔' : '○'} {t.titulo} {t.data_limite ? `(até ${formatBR(t.data_limite)})` : ''}</div>)}
            </div>
          )}
        </Card>
        <Card title="Histórico do cadastro">
          {!historico.length ? <p className="muted small">Sem registros.</p> : historico.map((h) => <div key={h.id} className="small"><span className="muted">{fmtDateTime(h.at)}</span> — {h.acao}{h.resumo ? `: ${h.resumo}` : ''}</div>)}
        </Card>
      </div>
      {edit && <ClientForm initial={c} onClose={() => setEdit(false)} onSaved={bump} />}
      {newProc && <ProcessForm prefillClient={id} onClose={() => setNewProc(false)} onSaved={bump} />}
      {newTask && <TaskForm prefill={{ client_id: id }} onClose={() => setNewTask(false)} onSaved={bump} />}
      {newEv && <EventForm prefill={{ client_id: id }} onClose={() => setNewEv(false)} onSaved={bump} />}
      {del && (
        <Modal title="Excluir cliente" onClose={() => setDel(false)} footer={<><button className="btn" onClick={() => setDel(false)}>Cancelar</button><button className="btn btn-danger" onClick={async () => { try { await call('clients.delete', id); toast('Cliente excluído.'); refresh(); go({ page: 'clientes' }) } catch (e: any) { toast(e.message, 'error'); setDel(false) } }}>Excluir</button></>}>
          <p>Excluir <b>{c.nome}</b>? Clientes com processos vinculados não podem ser excluídos — arquive-os.</p>
        </Modal>
      )}
    </div>
  )
}
