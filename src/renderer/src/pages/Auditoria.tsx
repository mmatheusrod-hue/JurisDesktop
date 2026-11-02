import { useState } from 'react'
import { ShieldCheck, FileDown, RefreshCw } from 'lucide-react'
import { call } from '../api'
import { Card, PageHeader, Tabs, Loading, useNav, Badge, useToast, Empty } from '../ui'
import { useAsync, fmtDateTime } from '../lib'
import type { Achado, Severidade } from '../../../shared/auditoria'

const SEV: Record<Severidade, ['red' | 'amber' | 'blue' | 'gray', string]> = { critica: ['red', 'Crítica'], alta: ['amber', 'Alta'], media: ['blue', 'Média'], baixa: ['gray', 'Baixa'] }

export function Auditoria() {
  const [tab, setTab] = useState<'rotina' | 'log'>('rotina')
  return (
    <div className="page">
      <PageHeader title="Auditoria da rotina" sub="Pendências priorizadas a partir dos dados do escritório e registro das alterações importantes." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'rotina', label: 'Relatório de pendências' }, { id: 'log', label: 'Registro de alterações' }]} />
      {tab === 'rotina' ? <Rotina /> : <Log />}
    </div>
  )
}

function Rotina() {
  const { go, refreshKey } = useNav()
  const toast = useToast()
  const { data, loading, reload } = useAsync(() => call('audit.routine'), [refreshKey])
  const [sev, setSev] = useState<Severidade | ''>('')
  if (loading && !data) return <Loading />
  if (!data) return null
  const list = data.achados.filter((a) => !sev || a.severidade === sev)
  const abrir = (a: Achado) => {
    if (a.ref.tipo === 'prazo') go({ page: 'prazos', open: `prazo:${a.ref.id}` })
    else if (a.ref.tipo === 'tarefa') go({ page: 'tarefas' })
    else if (a.ref.tipo === 'processo' || a.ref.tipo === 'movimento') go({ page: 'processo', id: a.ref.process_id ?? a.ref.id!, tab: a.ref.tipo === 'movimento' ? 'movimentos' : undefined })
    else if (a.ref.tipo === 'sistema') go({ page: 'configuracoes', tab: 'backup' })
  }
  return (
    <>
      <div className="grid g4">
        {(['critica', 'alta', 'media', 'baixa'] as Severidade[]).map((s) => (
          <button key={s} className={`stat ${s === 'critica' && data.resumo[s] ? 'danger' : s === 'alta' && data.resumo[s] ? 'warning' : ''}`} onClick={() => setSev(sev === s ? '' : s)} aria-pressed={sev === s}>
            <span className="label">{SEV[s][1]}</span>
            <span className="value">{data.resumo[s]}</span>
          </button>
        ))}
      </div>
      <Card
        title={`Pendências (${list.length})`}
        actions={<>
          <span className="small muted">Gerado em {fmtDateTime(data.geradoEm)}</span>
          <button className="btn btn-sm" onClick={reload}><RefreshCw size={14} /> Recalcular</button>
          <button className="btn btn-sm btn-primary" onClick={async () => { try { const r = await call('audit.routinePdf'); if (r) toast(`Relatório salvo em ${r.arquivo}`, 'success') } catch (e: any) { toast(e.message, 'error') } }}><FileDown size={14} /> Exportar PDF</button>
        </>}
        flush
      >
        {!list.length ? <Empty title="Nenhuma pendência encontrada" icon={<ShieldCheck size={22} />}>Ótimo. Lembre-se: o relatório considera apenas os dados cadastrados neste computador.</Empty> : (
          <table className="table">
            <thead><tr><th>Severidade</th><th>Categoria</th><th>Pendência</th><th></th></tr></thead>
            <tbody>
              {list.map((a, i) => (
                <tr key={i}>
                  <td><Badge color={SEV[a.severidade][0]}>{SEV[a.severidade][1]}</Badge></td>
                  <td className="small">{a.categoria}</td>
                  <td><div className="cell-title">{a.titulo}</div><div className="cell-sub">{a.detalhe}</div></td>
                  <td><button className="btn btn-sm" onClick={() => abrir(a)}>Resolver</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  )
}

function Log() {
  const { data } = useAsync(() => call('audit.log', 500), [])
  return (
    <Card flush>
      {!data?.length ? <Empty title="Sem registros" /> : (
        <table className="table">
          <thead><tr><th>Data</th><th>Entidade</th><th>Ação</th><th>Resumo</th></tr></thead>
          <tbody>{data.map((l) => <tr key={l.id}><td className="small nowrap">{fmtDateTime(l.at)}</td><td>{l.entidade}{l.entidade_id ? ` #${l.entidade_id}` : ''}</td><td>{l.acao}</td><td className="small">{l.resumo ?? ''}</td></tr>)}</tbody>
        </table>
      )}
    </Card>
  )
}
