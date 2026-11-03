import { useEffect, useMemo, useState } from 'react'
import { Plus, CheckCircle2, ShieldCheck, Pencil, Ban, RotateCcw, History, CalendarClock } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, ErrorNote, PageHeader, UrgencyBadge, ConfirmBadge, useNav, Modal, PromptDialog, Badge, useToast } from '../ui'
import { useAsync, formatCnj, formatBR, relDays, todayLocal, fmtDateTime, useDebounced, addDays } from '../lib'
import { urgencia } from '../../../shared/prazos'
import type { Deadline, DeadlineHistory } from '../../../shared/types'
import { DeadlineForm, MemoriaTable, tipoLabel, type DeadlinePrefill } from '../forms'
import { ResumoMovimentacaoModal } from './ResumoIntimacao'

/** Pendências de conferência: movimentações/publicações relevantes com prazo SUGERIDO, aguardando decisão humana. */
function Pendencias({ onCriar }: { onCriar: (p: DeadlinePrefill) => void }) {
  const { refreshKey, refresh, go } = useNav()
  const toast = useToast()
  const { data, reload } = useAsync(() => call('deadlines.pendencias', 50), [refreshKey])
  const [aberto, setAberto] = useState(true)
  const [resumo, setResumo] = useState<number | null>(null)
  if (!data?.length) return null
  return (
    <Card
      title={<span className="row"><ShieldCheck size={16} /> Pendências de conferência <Badge color="amber">{data.length}</Badge></span>}
      actions={<button className="btn btn-sm btn-ghost" onClick={() => setAberto(!aberto)}>{aberto ? 'Recolher' : 'Mostrar'}</button>}
      flush
    >
      {aberto && (
        <>
          <div className="card-b small muted" style={{ paddingBottom: 0 }}>
            Intimações e movimentações relevantes ainda não analisadas. As sugestões seguem regras transparentes (sem IA) e o vencimento é <b>sugerido</b>: confira o ato, o rito e o calendário antes de criar o prazo.
          </div>
          <table className="table">
            <thead><tr><th>Data</th><th>Ato / processo</th><th>Sugestões</th><th></th></tr></thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.movement_id}>
                  <td className="nowrap small">{formatBR(p.data)}<div className="cell-sub">{p.fonte === 'djen' ? 'DJEN (disponibilização)' : p.fonte}</div></td>
                  <td>
                    <div className="cell-title">{p.descricao}</div>
                    <div className="cell-sub"><b>{p.manchete}</b>{' '}<button className="link small" onClick={() => setResumo(p.movement_id)}>Ver resumo</button></div>
                    <button className="link small mono" onClick={() => go({ page: 'processo', id: p.process_id, tab: 'movimentos' })}>{formatCnj(p.numero_cnj)}</button>
                    {p.cliente_nome && <span className="small muted"> · {p.cliente_nome}</span>}
                  </td>
                  <td>
                    {!p.sugestoes.length ? <span className="small muted">Nenhum padrão de prazo reconhecido</span> : (
                      <div className="stack" style={{ gap: 6 }}>
                        {p.sugestoes.map((s) => (
                          <div key={s.tipo} className="row wrap" style={{ gap: 6 }}>
                            <span className="small"><b>{s.titulo}</b>{s.dias ? ` · ${s.dias} dia(s) ${s.contagem === 'uteis' ? 'úteis' : 'corridos'}` : ''}{s.vencimento ? ` · vence ${formatBR(s.vencimento)} (sugerido)` : ''}</span>
                            <Badge color={s.confianca === 'media' ? 'blue' : 'gray'}>confiança {s.confianca}</Badge>
                            {!s.evento && (
                              <button
                                className="btn btn-sm btn-primary"
                                onClick={() =>
                                  onCriar({
                                    process_id: p.process_id,
                                    movement_id: p.movement_id,
                                    titulo: s.titulo,
                                    tipo: s.tipo,
                                    prazo_dias: s.dias,
                                    contagem: s.contagem,
                                    marcoTipo: s.marcoTipo,
                                    data_ciencia: s.marco,
                                    ato_origem: `${formatBR(p.data)} — ${p.descricao}${p.complemento ? ': ' + p.complemento.slice(0, 1500) : ''}\nFundamento sugerido: ${s.baseLegal}`
                                  })
                                }
                              >
                                Revisar e criar prazo
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="nowrap">
                    <button className="btn btn-sm" title="Marcar como analisada sem criar prazo" onClick={async () => { await call('movements.setAnalyzed', p.movement_id, true); toast('Marcada como analisada (não gera prazo).'); reload(); refresh() }}>
                      Não gera prazo
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {resumo !== null && <ResumoMovimentacaoModal movementId={resumo} onClose={() => setResumo(null)} />}
    </Card>
  )
}

type Filtro = 'abertos' | 'vencidos' | 'semana' | 'nao_confirmados' | 'cumpridos' | 'cancelados' | 'todos'

export function Prazos({ openKey }: { openKey?: string }) {
  const { refreshKey, refresh } = useNav()
  const [filtro, setFiltro] = useState<Filtro>('abertos')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [form, setForm] = useState<{ initial?: Deadline; prefill?: DeadlinePrefill } | null>(null)
  const [detail, setDetail] = useState<number | null>(null)
  const today = todayLocal()

  useEffect(() => {
    if (openKey === 'novo') setForm({})
    else if (openKey?.startsWith('prazo:')) setDetail(Number(openKey.split(':')[1]))
  }, [openKey])

  const params = useMemo(() => {
    switch (filtro) {
      case 'abertos': return { status: 'pendente' }
      case 'vencidos': return { status: 'pendente', ate: addDays(today, -1) }
      case 'semana': return { status: 'pendente', de: today, ate: addDays(today, 7) }
      case 'nao_confirmados': return { status: 'pendente', naoConfirmados: true }
      case 'cumpridos': return { status: 'cumprido' }
      case 'cancelados': return { status: 'cancelado' }
      default: return {}
    }
  }, [filtro, today])
  const { data, loading, error, reload } = useAsync<Deadline[]>(() => call('deadlines.list', { ...params, q: dq || undefined }), [params, dq, refreshKey])

  const filtros: { id: Filtro; label: string }[] = [
    { id: 'abertos', label: 'Pendentes' },
    { id: 'vencidos', label: 'Vencidos' },
    { id: 'semana', label: 'Próximos 7 dias' },
    { id: 'nao_confirmados', label: 'Não confirmados' },
    { id: 'cumpridos', label: 'Cumpridos' },
    { id: 'cancelados', label: 'Cancelados' },
    { id: 'todos', label: 'Todos' }
  ]

  return (
    <div className="page">
      <PageHeader title="Central de Prazos" sub="Prazos judiciais com processo vinculado, regra de contagem, confirmação humana, responsável, histórico e evidência de cumprimento.">
        <button className="btn btn-primary" onClick={() => setForm({})}><Plus size={15} /> Novo prazo judicial</button>
      </PageHeader>

      <Pendencias onCriar={(p) => setForm({ prefill: p })} />

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filtro de prazos">
          {filtros.map((f) => (
            <button key={f.id} className={filtro === f.id ? 'on' : ''} onClick={() => setFiltro(f.id)}>{f.label}</button>
          ))}
        </div>
        <input className="input" placeholder="Filtrar por título, processo, cliente, responsável…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 300 }} />
      </div>

      <Card flush>
        {loading && !data ? (
          <Loading />
        ) : error ? (
          <ErrorNote error={error} />
        ) : !data?.length ? (
          <Empty title="Nenhum prazo neste filtro" icon={<CalendarClock size={22} />} action={<button className="btn btn-primary" onClick={() => setForm({})}>Cadastrar prazo</button>}>
            Cadastre prazos a partir de intimações, publicações ou movimentações. O vencimento calculado é sempre uma sugestão até ser confirmado.
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Vencimento</th><th>Prazo</th><th>Processo / cliente</th><th>Responsável</th><th>Situação</th></tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="clickable" onClick={() => setDetail(d.id)}>
                    <td className="nowrap">
                      <b>{formatBR(d.data_vencimento)}</b>
                      <div className="cell-sub">{d.status === 'pendente' ? relDays(d.data_vencimento, today) : d.status}</div>
                    </td>
                    <td>
                      <div className="cell-title">{d.titulo} {d.prioridade === 'alta' && <Badge color="red">fatal</Badge>}</div>
                      <div className="cell-sub">{tipoLabel(d.tipo)}{d.regra ? ` · ${d.regra.slice(0, 80)}${d.regra.length > 80 ? '…' : ''}` : ''}</div>
                    </td>
                    <td><div className="mono small">{formatCnj(d.numero_cnj ?? '')}</div><div className="cell-sub">{d.cliente_nome ?? d.processo_titulo ?? ''}</div></td>
                    <td>{d.responsavel ?? <span className="warn-text small">sem responsável</span>}</td>
                    <td>
                      <div className="stack" style={{ gap: 4 }}>
                        <UrgencyBadge u={urgencia(today, d.data_vencimento, d.status)} />
                        {d.status === 'pendente' && <ConfirmBadge ok={!!d.vencimento_confirmado} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {form && <DeadlineForm initial={form.initial} prefill={form.prefill} onClose={() => setForm(null)} onSaved={() => { reload(); refresh() }} />}
      {detail !== null && (
        <DeadlineDetail
          id={detail}
          onClose={() => setDetail(null)}
          onEdit={(d) => { setDetail(null); setForm({ initial: d }) }}
          onChanged={() => { reload(); refresh() }}
        />
      )}
    </div>
  )
}

export function DeadlineDetail({ id, onClose, onEdit, onChanged }: { id: number; onClose: () => void; onEdit: (d: Deadline) => void; onChanged: () => void }) {
  const toast = useToast()
  const { go } = useNav()
  const [tick, setTick] = useState(0)
  const { data: d, error } = useAsync<Deadline>(() => call('deadlines.get', id), [id, tick])
  const { data: hist } = useAsync<DeadlineHistory[]>(() => call('deadlines.history', id), [id, tick])
  const [dialog, setDialog] = useState<'confirmar' | 'cumprir' | 'cancelar' | null>(null)
  const today = todayLocal()
  const changed = () => {
    setTick((t) => t + 1)
    onChanged()
  }
  if (error) return <Modal title="Prazo" onClose={onClose}><ErrorNote error={error} /></Modal>
  if (!d) return null
  let memoria: any = null
  try {
    memoria = d.memoria ? JSON.parse(d.memoria) : null
  } catch {
    memoria = null
  }
  return (
    <>
      <Modal
        wide
        title={<span className="row">{d.titulo} <UrgencyBadge u={urgencia(today, d.data_vencimento, d.status)} /> {d.status === 'pendente' && <ConfirmBadge ok={!!d.vencimento_confirmado} />}</span>}
        onClose={onClose}
        footer={
          <>
            {d.status === 'pendente' && (
              <>
                <button className="btn btn-danger" onClick={() => setDialog('cancelar')}><Ban size={15} /> Cancelar prazo</button>
                <span className="spacer" />
                <button className="btn" onClick={() => onEdit(d)}><Pencil size={15} /> Editar</button>
                {!d.vencimento_confirmado && <button className="btn btn-accent" onClick={() => setDialog('confirmar')}><ShieldCheck size={15} /> Confirmar vencimento</button>}
                <button className="btn btn-primary" onClick={() => setDialog('cumprir')}><CheckCircle2 size={15} /> Registrar cumprimento</button>
              </>
            )}
            {d.status !== 'pendente' && (
              <button className="btn" onClick={async () => { await call('deadlines.reopen', d.id); toast('Prazo reaberto.'); changed() }}><RotateCcw size={15} /> Reabrir</button>
            )}
          </>
        }
      >
        {d.status === 'pendente' && !d.vencimento_confirmado && (
          <div className="notice warn small">Vencimento ainda não conferido. Confira a intimação, a regra e o calendário do tribunal e confirme registrando a fonte.</div>
        )}
        <dl className="kv">
          <dt>Processo</dt>
          <dd><button className="link mono" onClick={() => { onClose(); go({ page: 'processo', id: d.process_id }) }}>{formatCnj(d.numero_cnj ?? '')}</button>{d.cliente_nome ? ` · ${d.cliente_nome}` : ''}</dd>
          <dt>Tipo</dt><dd>{tipoLabel(d.tipo)}</dd>
          <dt>Vencimento</dt><dd><b>{formatBR(d.data_vencimento)}</b> ({relDays(d.data_vencimento, today)})</dd>
          <dt>Marco inicial / ciência</dt><dd>{formatBR(d.data_ciencia)}</dd>
          <dt>Prazo</dt><dd>{d.prazo_dias ? `${d.prazo_dias} dia(s) ${d.contagem === 'corridos' ? 'corridos' : 'úteis'}` : '—'}</dd>
          <dt>Calendário e regras</dt><dd>{d.regra ?? '—'}</dd>
          <dt>Responsável</dt><dd>{d.responsavel ?? <span className="warn-text">não definido</span>}</dd>
          <dt>Confirmação</dt><dd>{d.vencimento_confirmado ? `Confirmado em ${fmtDateTime(d.confirmado_em)} — fonte: ${d.fonte_confirmacao}` : 'Não confirmado'}</dd>
          {d.status === 'cumprido' && (<><dt>Cumprimento</dt><dd>{formatBR(d.cumprido_em)} — evidência: {d.evidencia_conclusao}</dd></>)}
          <dt>Ato de origem</dt><dd className="pre">{d.ato_origem ?? '—'}</dd>
          {d.observacoes && (<><dt>Observações</dt><dd>{d.observacoes}</dd></>)}
        </dl>
        {memoria?.memoria && (
          <details>
            <summary style={{ cursor: 'pointer' }} className="small">Memória de cálculo do vencimento sugerido</summary>
            <MemoriaTable memoria={memoria.memoria} />
          </details>
        )}
        <div>
          <h3 className="row" style={{ marginBottom: 8 }}><History size={15} /> Histórico de alterações</h3>
          <div className="stack" style={{ gap: 6 }}>
            {(hist ?? []).map((h) => (
              <div key={h.id} className="small row" style={{ alignItems: 'flex-start' }}>
                <span className="muted nowrap">{fmtDateTime(h.at)}</span>
                <span><b>{h.acao}</b>{h.detalhes ? <span className="muted"> — {formatHist(h.detalhes)}</span> : null}</span>
              </div>
            ))}
          </div>
        </div>
      </Modal>
      {dialog === 'confirmar' && (
        <PromptDialog
          title="Confirmar vencimento"
          message={<>Você conferiu que o prazo vence em <b>{formatBR(d.data_vencimento)}</b>? Registre a fonte da conferência.</>}
          label="Fonte da conferência *"
          placeholder="Ex.: Intimação DJEN 03/11/2026 conferida no eproc; calendário TJSP 2026"
          required
          confirmText="Confirmar vencimento"
          onConfirm={async (v) => { await call('deadlines.confirm', d.id, v); toast('Vencimento confirmado.', 'success'); changed() }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'cumprir' && (
        <PromptDialog
          title="Registrar cumprimento"
          message="Informe a evidência do cumprimento (número de protocolo, data e hora do peticionamento, recibo do sistema)."
          label="Evidência *"
          placeholder="Ex.: Protocolo nº 2026.0001234 em 05/11/2026 14:32 — eproc"
          required
          confirmText="Marcar como cumprido"
          onConfirm={async (v) => { await call('deadlines.complete', d.id, v); toast('Prazo marcado como cumprido.', 'success'); changed() }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'cancelar' && (
        <PromptDialog
          title="Cancelar prazo"
          label="Motivo *"
          placeholder="Ex.: prazo cadastrado em duplicidade; ato tornado sem efeito"
          required
          danger
          confirmText="Cancelar prazo"
          onConfirm={async (v) => { await call('deadlines.cancel', d.id, v); toast('Prazo cancelado.'); changed() }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

function formatHist(det: string): string {
  try {
    const o = JSON.parse(det)
    return Object.entries(o)
      .map(([k, v]: [string, any]) => (v && typeof v === 'object' && 'de' in v ? `${k}: ${v.de ?? '—'} → ${v.para ?? '—'}` : `${k}: ${v}`))
      .join('; ')
  } catch {
    return det
  }
}
