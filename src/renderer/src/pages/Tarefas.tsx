import { useState } from 'react'
import { Plus, ListChecks, Trash2, Pencil } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, ErrorNote, PageHeader, useNav, Badge, useToast } from '../ui'
import { useAsync, formatBR, relDays, todayLocal, useDebounced, formatCnj } from '../lib'
import type { Task } from '../../../shared/types'
import { TaskForm } from '../forms'

export function Tarefas() {
  const { refreshKey, refresh, go } = useNav()
  const toast = useToast()
  const [filtro, setFiltro] = useState<'abertas' | 'concluida' | 'todas'>('abertas')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [form, setForm] = useState<{ initial?: Task } | null>(null)
  const { data, loading, error, reload } = useAsync<Task[]>(
    () => call('tasks.list', { abertas: filtro === 'abertas', status: filtro === 'concluida' ? 'concluida' : undefined, q: dq || undefined }),
    [filtro, dq, refreshKey]
  )
  const today = todayLocal()
  const toggle = async (t: Task) => {
    await call('tasks.update', t.id, { status: t.status === 'concluida' ? 'aberta' : 'concluida' })
    toast(t.status === 'concluida' ? 'Tarefa reaberta.' : 'Tarefa concluída.', 'success')
    reload()
    refresh()
  }
  return (
    <div className="page">
      <PageHeader title="Tarefas" sub="Atividades internas do escritório. Não use tarefas para controlar prazos processuais — eles ficam na Central de Prazos.">
        <button className="btn btn-primary" onClick={() => setForm({})}><Plus size={15} /> Nova tarefa</button>
      </PageHeader>
      <div className="toolbar">
        <div className="segmented">
          <button className={filtro === 'abertas' ? 'on' : ''} onClick={() => setFiltro('abertas')}>Abertas</button>
          <button className={filtro === 'concluida' ? 'on' : ''} onClick={() => setFiltro('concluida')}>Concluídas</button>
          <button className={filtro === 'todas' ? 'on' : ''} onClick={() => setFiltro('todas')}>Todas</button>
        </div>
        <input className="input" placeholder="Filtrar por título ou responsável…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Card flush>
        {loading && !data ? <Loading /> : error ? <ErrorNote error={error} /> : !data?.length ? (
          <Empty title="Nenhuma tarefa" icon={<ListChecks size={22} />} action={<button className="btn btn-primary" onClick={() => setForm({})}>Criar tarefa</button>} />
        ) : (
          <table className="table">
            <thead><tr><th style={{ width: 40 }}></th><th>Tarefa</th><th>Vínculo</th><th>Data limite</th><th>Prioridade</th><th></th></tr></thead>
            <tbody>
              {data.map((t) => {
                const late = t.data_limite && t.data_limite < today && t.status !== 'concluida' && t.status !== 'cancelada'
                return (
                  <tr key={t.id}>
                    <td><input type="checkbox" checked={t.status === 'concluida'} onChange={() => toggle(t)} aria-label={`Concluir ${t.titulo}`} /></td>
                    <td>
                      <div className="cell-title" style={{ textDecoration: t.status === 'concluida' ? 'line-through' : undefined }}>{t.titulo}</div>
                      <div className="cell-sub">{t.descricao ?? ''}{t.responsavel ? ` · resp.: ${t.responsavel}` : ''}</div>
                    </td>
                    <td className="small">
                      {t.process_id ? <button className="link mono" onClick={() => go({ page: 'processo', id: t.process_id! })}>{formatCnj(t.numero_cnj ?? '')}</button> : null}
                      {t.cliente_nome ? <div>{t.cliente_nome}</div> : null}
                    </td>
                    <td className="nowrap">{t.data_limite ? <><span className={late ? 'danger-text strong' : ''}>{formatBR(t.data_limite)}</span><div className="cell-sub">{relDays(t.data_limite, today)}</div></> : <span className="muted">—</span>}</td>
                    <td><Badge color={t.prioridade === 'alta' ? 'red' : t.prioridade === 'baixa' ? 'gray' : 'blue'}>{t.prioridade}</Badge> {t.status === 'em_andamento' && <Badge color="teal">em andamento</Badge>}</td>
                    <td className="nowrap">
                      <button className="btn btn-sm btn-ghost" onClick={() => setForm({ initial: t })} aria-label="Editar"><Pencil size={14} /></button>
                      <button className="btn btn-sm btn-ghost" onClick={async () => { await call('tasks.delete', t.id); toast('Tarefa excluída.'); reload(); refresh() }} aria-label="Excluir"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>
      {form && <TaskForm initial={form.initial} onClose={() => setForm(null)} onSaved={() => { reload(); refresh() }} />}
    </div>
  )
}
