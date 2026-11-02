import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, Gavel, Users, Newspaper, Plus, HardDriveDownload, CalendarDays } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, ErrorNote, PageHeader, UrgencyBadge, ConfirmBadge, useNav, Badge } from '../ui'
import { useAsync, formatCnj, formatBR, relDays, todayLocal, fmtDateTime } from '../lib'
import { urgencia } from '../../../shared/prazos'
import { dateExtenso } from '../../../shared/dates'
import type { Profile, DashboardData } from '../../../shared/types'

export function Dashboard({ profile }: { profile: Profile }) {
  const { go, refreshKey } = useNav()
  const { data, loading, error } = useAsync<DashboardData>(() => call('dashboard.get'), [refreshKey])
  const today = todayLocal()
  if (loading && !data) return <Loading />
  if (!data) return <ErrorNote error={error} />
  const c = data.counts
  const vazio = c.processos_ativos === 0 && c.clientes === 0 && c.prazos_pendentes === 0

  return (
    <div className="page">
      <PageHeader title={`Bom trabalho${profile.nome ? ', ' + profile.nome.split(' ')[0] : ''}`} sub={`${dateExtenso(today)} · OAB ${profile.oab_numero}/${profile.oab_uf}`}>
        <button className="btn" onClick={() => go({ page: 'clientes', open: 'novo' })}><Plus size={15} /> Cliente</button>
        <button className="btn" onClick={() => go({ page: 'processos', open: 'novo' })}><Plus size={15} /> Processo</button>
        <button className="btn btn-primary" onClick={() => go({ page: 'prazos', open: 'novo' })}><Plus size={15} /> Prazo judicial</button>
      </PageHeader>

      {vazio && (
        <Card>
          <Empty
            title="Comece cadastrando seus dados"
            icon={<Gavel size={22} />}
            action={
              <div className="actions" style={{ justifyContent: 'center' }}>
                <button className="btn btn-primary" onClick={() => go({ page: 'descoberta' })}>Descobrir meus processos pela OAB</button>
                <button className="btn" onClick={() => go({ page: 'processos', open: 'novo' })}>Cadastrar processo pelo número CNJ</button>
                <button className="btn" onClick={() => go({ page: 'processos', open: 'importar' })}>Importar planilha CSV</button>
                <button className="btn" onClick={() => go({ page: 'publicacoes' })}>Buscar publicações pela OAB</button>
              </div>
            }
          >
            O painel mostra apenas informações reais do seu banco local. Cadastre processos (com consulta opcional ao DataJud), clientes e prazos para ver indicadores e alertas aqui.
          </Empty>
        </Card>
      )}

      <div className="grid g6">
        <button className={`stat ${c.prazos_vencidos ? 'danger' : ''}`} onClick={() => go({ page: 'prazos' })}>
          <span className="label"><AlertTriangle size={14} /> Prazos vencidos</span>
          <span className="value">{c.prazos_vencidos}</span>
        </button>
        <button className={`stat ${c.prazos_7dias ? 'warning' : ''}`} onClick={() => go({ page: 'prazos' })}>
          <span className="label"><CalendarClock size={14} /> Prazos em 7 dias</span>
          <span className="value">{c.prazos_7dias}</span>
        </button>
        <button className={`stat ${c.prazos_nao_confirmados ? 'warning' : ''}`} onClick={() => go({ page: 'prazos' })}>
          <span className="label"><CheckCircle2 size={14} /> Não confirmados</span>
          <span className="value">{c.prazos_nao_confirmados}</span>
        </button>
        <button className={`stat ${c.tarefas_atrasadas ? 'warning' : ''}`} onClick={() => go({ page: 'tarefas' })}>
          <span className="label"><ClipboardList size={14} /> Tarefas abertas</span>
          <span className="value">{c.tarefas_abertas}</span>
        </button>
        <button className="stat" onClick={() => go({ page: 'processos' })}>
          <span className="label"><Gavel size={14} /> Processos ativos</span>
          <span className="value">{c.processos_ativos}</span>
        </button>
        <button className="stat" onClick={() => go({ page: 'clientes' })}>
          <span className="label"><Users size={14} /> Clientes</span>
          <span className="value">{c.clientes}</span>
        </button>
      </div>

      <div className="grid g3">
        <Card className="span2" title="Próximos prazos judiciais" actions={<button className="btn btn-sm" onClick={() => go({ page: 'prazos' })}>Central de Prazos</button>} flush>
          {data.proximosPrazos.length === 0 ? (
            <Empty title="Nenhum prazo pendente">Cadastre prazos a partir das intimações ou das movimentações dos processos.</Empty>
          ) : (
            <table className="table">
              <thead>
                <tr><th>Vencimento</th><th>Prazo</th><th>Processo</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {data.proximosPrazos.map((d) => (
                  <tr key={d.id} className="clickable" onClick={() => go({ page: 'prazos', open: `prazo:${d.id}` })}>
                    <td className="nowrap"><b>{formatBR(d.data_vencimento)}</b><div className="cell-sub">{relDays(d.data_vencimento, today)}</div></td>
                    <td><div className="cell-title">{d.titulo}</div><div className="cell-sub">{d.responsavel ? `Resp.: ${d.responsavel}` : 'Sem responsável'}</div></td>
                    <td className="mono small">{formatCnj(d.numero_cnj ?? '')}<div className="cell-sub">{d.cliente_nome ?? ''}</div></td>
                    <td><div className="stack" style={{ gap: 4 }}><UrgencyBadge u={urgencia(today, d.data_vencimento, d.status)} /><ConfirmBadge ok={!!d.vencimento_confirmado} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <div className="stack" style={{ gap: 16 }}>
          <Card title="Hoje na agenda" actions={<button className="btn btn-sm" onClick={() => go({ page: 'agenda' })}>Agenda</button>}>
            {data.eventosHoje.length === 0 ? (
              <p className="muted small">Nenhum compromisso hoje.</p>
            ) : (
              <div className="stack">
                {data.eventosHoje.map((e) => (
                  <div key={e.id} className="row">
                    <CalendarDays size={15} className="muted" />
                    <div style={{ flex: 1 }}>
                      <div className="strong">{e.titulo}</div>
                      <div className="small muted">{e.dia_inteiro ? 'Dia inteiro' : e.inicio.slice(11, 16)} · {e.tipo}{e.local ? ` · ${e.local}` : ''}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card title="Tarefas" actions={<button className="btn btn-sm" onClick={() => go({ page: 'tarefas' })}>Ver todas</button>}>
            {data.tarefas.length === 0 ? (
              <p className="muted small">Nenhuma tarefa aberta.</p>
            ) : (
              <div className="stack">
                {data.tarefas.slice(0, 5).map((t) => (
                  <div key={t.id} className="row">
                    <ClipboardList size={15} className="muted" />
                    <div style={{ flex: 1 }}>
                      <div className="strong">{t.titulo}</div>
                      <div className="small muted">{t.data_limite ? `Até ${formatBR(t.data_limite)} (${relDays(t.data_limite, today)})` : 'Sem data limite'}</div>
                    </div>
                    {t.prioridade === 'alta' && <Badge color="red">alta</Badge>}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="grid g3">
        <Card className="span2" title="Movimentações recentes" flush>
          {data.movimentosRecentes.length === 0 ? (
            <Empty title="Sem movimentações registradas">Consulte os processos no DataJud ou registre movimentações manualmente.</Empty>
          ) : (
            <table className="table">
              <tbody>
                {data.movimentosRecentes.map((m) => (
                  <tr key={m.id} className="clickable" onClick={() => go({ page: 'processo', id: m.process_id, tab: 'movimentos' })}>
                    <td className="nowrap small">{fmtDateTime(m.data)}</td>
                    <td>
                      <div className="cell-title">{m.descricao}</div>
                      <div className="cell-sub mono">{formatCnj(m.numero_cnj)}{m.processo_titulo ? ` · ${m.processo_titulo}` : ''}</div>
                    </td>
                    <td className="nowrap">
                      <Badge color="outline">{m.fonte}</Badge> {m.relevante && !m.analisada ? <Badge color="amber">analisar</Badge> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <div className="stack" style={{ gap: 16 }}>
          <Card title="Publicações">
            <div className="row">
              <Newspaper size={18} className="muted" />
              <span style={{ flex: 1 }}>{c.publicacoes_novas} nova(s) para analisar</span>
              <button className="btn btn-sm" onClick={() => go({ page: 'publicacoes' })}>Abrir</button>
            </div>
          </Card>
          <Card title="Segurança dos dados">
            <div className="row">
              <HardDriveDownload size={18} className="muted" />
              <span style={{ flex: 1 }} className="small">
                {data.ultimoBackup ? `Último backup: ${fmtDateTime(data.ultimoBackup)}` : <span className="danger-text">Nenhum backup realizado ainda.</span>}
              </span>
              <button className="btn btn-sm" onClick={() => go({ page: 'configuracoes', tab: 'backup' })}>Backup</button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
