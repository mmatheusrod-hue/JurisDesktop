import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Download, Trash2 } from 'lucide-react'
import { call } from '../api'
import { Card, PageHeader, useNav, Modal, useToast, Badge, ConfirmBadge } from '../ui'
import { useAsync, todayLocal, addDays, formatBR, cx, formatCnj } from '../lib'
import { parseISODate, toISODate, WEEKDAYS_PT, MONTHS_PT } from '../../../shared/dates'
import { nationalHolidays, forenseDays } from '../../../shared/prazos'
import type { AgendaItem, AgendaEvent } from '../../../shared/types'
import { EventForm } from '../forms'
import { DeadlineDetail } from './Prazos'

type View = 'mes' | 'semana' | 'dia'
const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function range(view: View, anchor: string): [string, string] {
  const d = parseISODate(anchor)
  if (view === 'dia') return [anchor, anchor]
  if (view === 'semana') {
    const start = addDays(anchor, -d.getUTCDay())
    return [start, addDays(start, 6)]
  }
  const first = toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)))
  const start = addDays(first, -parseISODate(first).getUTCDay())
  return [start, addDays(start, 41)]
}

export function Agenda() {
  const { refreshKey, refresh, go } = useNav()
  const toast = useToast()
  const today = todayLocal()
  const [view, setView] = useState<View>('mes')
  const [anchor, setAnchor] = useState(today)
  const [de, ate] = range(view, anchor)
  const { data, reload } = useAsync<AgendaItem[]>(() => call('agenda.items', de, ate), [de, ate, refreshKey])
  const [form, setForm] = useState<{ initial?: AgendaEvent; inicio?: string } | null>(null)
  const [openEvent, setOpenEvent] = useState<AgendaEvent | null>(null)
  const [openPrazo, setOpenPrazo] = useState<number | null>(null)

  const holidays = useMemo(() => {
    const y = parseISODate(anchor).getUTCFullYear()
    const m = new Map<string, string>()
    for (const yy of [y - 1, y, y + 1]) for (const h of [...nationalHolidays(yy), ...forenseDays(yy)]) if (h.tipo !== 'expediente_reduzido') m.set(h.date, h.nome)
    return m
  }, [anchor])

  const byDay = useMemo(() => {
    const m = new Map<string, AgendaItem[]>()
    for (const i of data ?? []) {
      const k = i.inicio.slice(0, 10)
      m.set(k, [...(m.get(k) ?? []), i])
    }
    return m
  }, [data])

  const move = (dir: number) => {
    const d = parseISODate(anchor)
    if (view === 'mes') setAnchor(toISODate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1))))
    else setAnchor(addDays(anchor, dir * (view === 'semana' ? 7 : 1)))
  }
  const title = (() => {
    const d = parseISODate(anchor)
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
    if (view === 'mes') return `${cap(MONTHS_PT[d.getUTCMonth()])} de ${d.getUTCFullYear()}`
    if (view === 'semana') return `${formatBR(de)} a ${formatBR(ate)}`
    return `${cap(WEEKDAYS_PT[d.getUTCDay()])}, ${formatBR(anchor)}`
  })()

  const openItem = async (i: AgendaItem) => {
    if (i.kind === 'prazo') setOpenPrazo(i.id)
    else if (i.kind === 'tarefa') go({ page: 'tarefas' })
    else {
      const evs = await call('events.list', { de: i.inicio.slice(0, 10), ate: i.inicio.slice(0, 10) })
      setOpenEvent(evs.find((e) => e.id === i.id) ?? null)
    }
  }
  const exportIcs = async () => {
    try {
      const r = await call('agenda.exportIcs', de, ate)
      if (r) toast(`Agenda exportada (${r.itens} itens): ${r.arquivo}. Importe o arquivo .ics no Google Agenda ou Outlook.`, 'success')
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }

  const ItemChip = ({ i }: { i: AgendaItem }) => (
    <div
      className={cx('ev', i.kind === 'evento' ? (i.subtipo === 'audiencia' ? 'audiencia' : 'evento') : i.kind, i.status === 'cumprido' && 'cumprido')}
      title={`${i.kind === 'prazo' ? 'Prazo judicial' : i.kind === 'tarefa' ? 'Tarefa' : i.subtipo}: ${i.titulo}${i.numero_cnj ? ' — ' + formatCnj(i.numero_cnj) : ''}`}
      onClick={(e) => { e.stopPropagation(); openItem(i) }}
    >
      {!i.dia_inteiro && i.inicio.length > 10 ? `${i.inicio.slice(11, 16)} ` : ''}
      {i.kind === 'prazo' ? '⚖ ' : ''}{i.titulo}
    </div>
  )

  const days: string[] = []
  for (let d = de; d <= ate; d = addDays(d, 1)) days.push(d)
  const month = parseISODate(anchor).getUTCMonth()

  return (
    <div className="page">
      <PageHeader title="Agenda" sub="Compromissos, audiências, reuniões, tarefas e prazos judiciais em um só calendário.">
        <button className="btn" onClick={exportIcs}><Download size={15} /> Exportar .ics</button>
        <button className="btn btn-primary" onClick={() => setForm({ inicio: `${anchor}T09:00` })}><Plus size={15} /> Novo compromisso</button>
      </PageHeader>
      <div className="toolbar">
        <button className="btn btn-sm" onClick={() => move(-1)} aria-label="Anterior"><ChevronLeft size={16} /></button>
        <button className="btn btn-sm" onClick={() => setAnchor(today)}>Hoje</button>
        <button className="btn btn-sm" onClick={() => move(1)} aria-label="Próximo"><ChevronRight size={16} /></button>
        <h2 style={{ minWidth: 220 }}>{title}</h2>
        <span className="spacer" />
        <div className="legend">
          <span><i style={{ background: 'var(--danger)' }} />Prazo judicial</span>
          <span><i style={{ background: '#6b46c1' }} />Audiência</span>
          <span><i style={{ background: 'var(--accent)' }} />Compromisso/reunião</span>
          <span><i style={{ background: 'var(--warning)' }} />Tarefa</span>
        </div>
        <div className="segmented">
          <button className={view === 'mes' ? 'on' : ''} onClick={() => setView('mes')}>Mês</button>
          <button className={view === 'semana' ? 'on' : ''} onClick={() => setView('semana')}>Semana</button>
          <button className={view === 'dia' ? 'on' : ''} onClick={() => setView('dia')}>Dia</button>
        </div>
      </div>

      {view !== 'dia' ? (
        <Card flush>
          <div className="cal">
            {WD.map((w) => <div key={w} className="cal-h">{w}</div>)}
            {days.map((d) => {
              const hol = holidays.get(d)
              return (
                <div
                  key={d}
                  className={cx('cal-d', view === 'mes' && parseISODate(d).getUTCMonth() !== month && 'out', d === today && 'today', hol && 'holiday')}
                  style={view === 'semana' ? { minHeight: 360 } : undefined}
                  onClick={() => { setAnchor(d); setView('dia') }}
                  title={hol ?? undefined}
                >
                  <div className="row" style={{ gap: 4 }}><span className="cal-n">{parseISODate(d).getUTCDate()}</span>{hol && <span className="small muted" style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{hol}</span>}</div>
                  {(byDay.get(d) ?? []).slice(0, view === 'mes' ? 4 : 20).map((i) => <ItemChip key={i.key} i={i} />)}
                  {view === 'mes' && (byDay.get(d)?.length ?? 0) > 4 && <span className="small muted">+{byDay.get(d)!.length - 4} mais</span>}
                </div>
              )
            })}
          </div>
        </Card>
      ) : (
        <Card title={holidays.get(anchor) ? `Feriado/sem expediente: ${holidays.get(anchor)}` : undefined} actions={<button className="btn btn-sm" onClick={() => setForm({ inicio: `${anchor}T09:00` })}><Plus size={14} /> Compromisso neste dia</button>}>
          {!(byDay.get(anchor) ?? []).length ? <p className="muted">Nada agendado para este dia.</p> : (
            <div className="stack">
              {(byDay.get(anchor) ?? []).map((i) => (
                <div key={i.key} className="row card" style={{ padding: 12, boxShadow: 'none', cursor: 'pointer' }} onClick={() => openItem(i)}>
                  <span className="mono" style={{ width: 70 }}>{i.dia_inteiro || i.inicio.length <= 10 ? 'dia todo' : i.inicio.slice(11, 16)}</span>
                  <div style={{ flex: 1 }}>
                    <div className="strong">{i.titulo}</div>
                    <div className="small muted">{i.kind === 'prazo' ? 'Prazo judicial' : i.kind === 'tarefa' ? 'Tarefa' : i.subtipo}{i.numero_cnj ? ` · ${formatCnj(i.numero_cnj)}` : ''}</div>
                  </div>
                  {i.kind === 'prazo' && (i.status === 'cumprido' ? <Badge color="green">cumprido</Badge> : <ConfirmBadge ok={!!i.confirmado} />)}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
      <p className="small muted">Integração direta com o Google Agenda exige credencial OAuth própria do aplicativo (ainda não configurada). Enquanto isso, use “Exportar .ics” e importe o arquivo no Google Agenda/Outlook.</p>

      {form && <EventForm initial={form.initial} prefill={{ inicio: form.inicio }} onClose={() => setForm(null)} onSaved={() => { reload(); refresh() }} />}
      {openEvent && (
        <Modal title={openEvent.titulo} onClose={() => setOpenEvent(null)} footer={<>
          <button className="btn btn-danger" onClick={async () => { await call('events.delete', openEvent.id); toast('Compromisso excluído.'); setOpenEvent(null); reload(); refresh() }}><Trash2 size={14} /> Excluir</button>
          <span className="spacer" />
          <button className="btn btn-primary" onClick={() => { setForm({ initial: openEvent }); setOpenEvent(null) }}>Editar</button>
        </>}>
          <dl className="kv">
            <dt>Tipo</dt><dd>{openEvent.tipo}</dd>
            <dt>Quando</dt><dd>{openEvent.dia_inteiro ? `${formatBR(openEvent.inicio)} (dia inteiro)` : `${formatBR(openEvent.inicio)} ${openEvent.inicio.slice(11, 16)}${openEvent.fim ? '–' + openEvent.fim.slice(11, 16) : ''}`}</dd>
            <dt>Local</dt><dd>{openEvent.local ?? '—'}</dd>
            <dt>Processo</dt><dd>{openEvent.numero_cnj ? formatCnj(openEvent.numero_cnj) : '—'}</dd>
            <dt>Cliente</dt><dd>{openEvent.cliente_nome ?? '—'}</dd>
            <dt>Descrição</dt><dd className="pre">{openEvent.descricao ?? '—'}</dd>
          </dl>
        </Modal>
      )}
      {openPrazo !== null && <DeadlineDetail id={openPrazo} onClose={() => setOpenPrazo(null)} onEdit={() => { setOpenPrazo(null); go({ page: 'prazos' }) }} onChanged={() => { reload(); refresh() }} />}
    </div>
  )
}
