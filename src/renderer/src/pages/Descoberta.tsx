import { useEffect, useMemo, useState } from 'react'
import { Radar, Play, Square, RotateCcw, Download, EyeOff, Undo2, Info, Database } from 'lucide-react'
import { call, onEvent } from '../api'
import { Card, PageHeader, Badge, useToast, useNav, Empty, Loading, Tabs } from '../ui'
import { useAsync, todayLocal, addDays, formatBR, formatCnj, fmtDateTime, cx } from '../lib'
import type { Profile } from '../../../shared/types'

const PERIODOS = [
  { dias: 30, label: '30 dias' },
  { dias: 90, label: '90 dias' },
  { dias: 180, label: '6 meses' },
  { dias: 365, label: '12 meses' }
]
const ESTADO_RUN: Record<string, ['green' | 'amber' | 'red' | 'gray' | 'blue', string]> = {
  executando: ['blue', 'em andamento'],
  concluida: ['green', 'concluída'],
  parcial: ['amber', 'parcial'],
  falhou: ['red', 'falhou'],
  cancelada: ['gray', 'cancelada'],
  interrompida: ['amber', 'interrompida']
}
const ESTADO_FONTE: Record<string, ['green' | 'gray' | 'amber', string]> = { ativo: ['green', 'ativa'], desativado: ['gray', 'desativada'], requer_contrato: ['amber', 'requer contrato'] }

export function Descoberta({ profile }: { profile: Profile }) {
  const toast = useToast()
  const { refresh, refreshKey, go } = useNav()
  const [tick, setTick] = useState(0)
  const { data: status } = useAsync(() => call('discovery.status'), [tick, refreshKey])
  const [progEvento, setProgEvento] = useState<any>(null)
  const { data: runs } = useAsync(() => call('discovery.runs', 8), [tick, refreshKey])
  const { data: fontes } = useAsync(() => call('discovery.connectors'), [tick])
  const [aba, setAba] = useState<'pendente' | 'importado' | 'ignorado'>('pendente')
  const { data: lista, loading } = useAsync(() => call('discovery.list', { status: aba }), [aba, tick, refreshKey])
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [dias, setDias] = useState(90)
  const hoje = todayLocal()
  const de = addDays(hoje, -(dias - 1))

  useEffect(
    () =>
      onEvent((ev) => {
        if (ev.type === 'discovery-progress') setProgEvento(ev.payload)
        if (ev.type === 'discovery-done') {
          setProgEvento(null)
          setTick((t) => t + 1)
          const r: any = ev.payload
          toast(r?.mensagem ?? 'Varredura finalizada.', r?.status === 'concluida' ? 'success' : 'info')
        }
      }),
    [toast]
  )
  useEffect(() => setSel(new Set()), [aba, tick])

  const iniciar = async (retomar?: { id: number; de: string; ate: string }) => {
    try {
      await call('discovery.start', retomar?.de ?? de, retomar?.ate ?? hoje, retomar?.id ?? null)
      toast(retomar ? 'Varredura retomada.' : 'Varredura iniciada. Você pode continuar usando o aplicativo.', 'info')
      setTick((t) => t + 1)
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  const p = progEvento ?? status?.progresso
  const ativa = !!status?.ativa || !!progEvento
  const estimativaMin = Math.ceil((dias * ((status?.intervaloMs ?? 3200) + 800)) / 60000)
  const todosSel = useMemo(() => (lista ?? []).length > 0 && (lista ?? []).every((x) => sel.has(x.id)), [lista, sel])
  const acao = async (fn: () => Promise<any>, msg: (r: any) => string) => {
    try {
      const r = await fn()
      toast(msg(r), 'success')
      setTick((t) => t + 1)
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }

  return (
    <div className="page">
      <PageHeader
        title="Descoberta de processos pela OAB"
        sub={`Localiza automaticamente processos com comunicações para a OAB ${profile.oab_numero}/${profile.oab_uf} nas fontes públicas autorizadas e deixa você revisar antes de importar.`}
      />
      <div className="notice warn small">
        <Info size={16} />
        <span>
          <b>Cobertura parcial e declarada:</b> a fonte pública que permite busca por OAB é o DJEN, que só traz processos em que a OAB recebeu comunicações no período. Processos sem publicação, sigilosos ou com intimações apenas pelo Domicílio Judicial Eletrônico podem não aparecer. Complete com o cadastro por número CNJ ou a importação de planilha.
        </span>
      </div>

      <div className="grid g3">
        <Card
          className="span2"
          title={<span className="row"><Radar size={16} /> Varredura</span>}
          actions={ativa ? <Badge color="blue">em andamento</Badge> : status?.ultima ? <Badge color={ESTADO_RUN[status.ultima.status]?.[0] ?? 'gray'}>última: {ESTADO_RUN[status.ultima.status]?.[1]}</Badge> : null}
        >
          {!ativa ? (
            <div className="stack">
              <div className="row wrap">
                <span className="small strong">Período:</span>
                <div className="segmented" role="group" aria-label="Período da varredura">
                  {PERIODOS.map((x) => (
                    <button key={x.dias} className={dias === x.dias ? 'on' : ''} onClick={() => setDias(x.dias)}>{x.label}</button>
                  ))}
                </div>
                <span className="small muted">
                  {formatBR(de)} a {formatBR(hoje)} · {dias} consultas ao DJEN · cerca de {estimativaMin} min (limite público de 20 consultas/min)
                </span>
              </div>
              <div className="row">
                <button className="btn btn-primary" onClick={() => iniciar()}><Play size={15} /> Iniciar varredura</button>
                <span className="small muted">Funciona com o aplicativo aberto (inclusive na bandeja). Se for interrompida, é possível retomar sem repetir os dias já consultados.</span>
              </div>
            </div>
          ) : (
            <div className="stack" aria-live="polite">
              <div className="row">
                <div style={{ flex: 1, height: 10, background: 'var(--surface-3)', borderRadius: 999, overflow: 'hidden' }}>
                  <div style={{ width: `${p ? Math.round((p.feitos / p.total) * 100) : 0}%`, height: '100%', background: 'var(--accent)', transition: 'width .3s' }} />
                </div>
                <b id="descoberta-progresso">{p ? `${p.feitos}/${p.total} dias` : 'iniciando…'}</b>
                <button className="btn btn-danger btn-sm" onClick={() => call('discovery.cancel').then(() => toast('Cancelando após a consulta atual…'))}><Square size={13} /> Cancelar</button>
              </div>
              {p && (
                <div className="small">
                  Dia em consulta: <b>{formatBR(p.dia)}</b> · consultados com sucesso: {p.diasOk} · falhas: {p.diasFalha} · comunicações: {p.comunicacoes} ·
                  processos encontrados: <b>{p.encontrados}</b> (novos: <b>{p.novos}</b>, já cadastrados: {p.existentes})
                  {p.aguardandoLimite && <span className="warn-text"> · limite do DJEN atingido, aguardando 1 minuto…</span>}
                </div>
              )}
            </div>
          )}
          {!!runs?.length && (
            <div style={{ marginTop: 14 }}>
              <div className="small strong" style={{ marginBottom: 6 }}>Últimas varreduras</div>
              <table className="table">
                <thead><tr><th>Início</th><th>Período</th><th>Situação</th><th>Dias</th><th>Encontrados</th><th></th></tr></thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <td className="small nowrap">{fmtDateTime(r.started_at)}</td>
                      <td className="small nowrap">{formatBR(r.de)} a {formatBR(r.ate)}</td>
                      <td><Badge color={ESTADO_RUN[r.status]?.[0] ?? 'gray'}>{ESTADO_RUN[r.status]?.[1] ?? r.status}</Badge>{r.mensagem && <div className="cell-sub">{r.mensagem}</div>}</td>
                      <td className="small">{r.dias_ok}/{r.dias_total}{r.dias_falha ? ` (${r.dias_falha} falha)` : ''}</td>
                      <td className="small">{r.encontrados} ({r.novos} novos)</td>
                      <td>{!ativa && ['parcial', 'cancelada', 'interrompida', 'falhou'].includes(r.status) && <button className="btn btn-sm" onClick={() => iniciar({ id: r.id, de: r.de, ate: r.ate })}><RotateCcw size={13} /> Retomar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={<span className="row"><Database size={16} /> Fontes consultadas</span>}>
          <div className="stack small" style={{ gap: 10 }}>
            {(fontes ?? []).map((f) => (
              <div key={f.id}>
                <div className="row" style={{ gap: 6 }}>
                  <b style={{ flex: 1 }}>{f.nome}</b>
                  <Badge color={ESTADO_FONTE[f.estado][0]}>{ESTADO_FONTE[f.estado][1]}</Badge>
                </div>
                <div className="muted">
                  Busca por OAB: <b>{f.buscaPorOab === 'sim' ? 'sim' : f.buscaPorOab === 'parcial' ? 'parcial' : 'não'}</b> · por CNJ: {f.consultaPorCnj ? 'sim' : 'não'} · {f.autenticacao} · {f.limite}
                  <br />
                  {f.licenca}. {f.observacoes}
                  {f.ultimaSincronizacao && <><br />Última consulta: {fmtDateTime(f.ultimaSincronizacao)}</>}
                  {f.ultimoErro && <><br /><span className="warn-text">Último erro: {f.ultimoErro}</span></>}
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card
        title="Processos encontrados"
        actions={
          <>
            {aba === 'pendente' && (
              <>
                <button className="btn btn-sm btn-primary" disabled={!sel.size} onClick={() => acao(() => call('discovery.import', [...sel]), (r) => `${r.importados} processo(s) importado(s)${r.jaExistiam ? `, ${r.jaExistiam} já existiam` : ''}${r.falhas.length ? `; ${r.falhas.length} falha(s)` : ''}.`)}>
                  <Download size={13} /> Importar selecionados ({sel.size})
                </button>
                <button className="btn btn-sm" disabled={!sel.size} onClick={() => acao(() => call('discovery.setStatus', [...sel], 'ignorado'), () => 'Processos marcados como ignorados.')}><EyeOff size={13} /> Ignorar</button>
              </>
            )}
            {aba === 'ignorado' && <button className="btn btn-sm" disabled={!sel.size} onClick={() => acao(() => call('discovery.setStatus', [...sel], 'pendente'), () => 'Processos devolvidos para revisão.')}><Undo2 size={13} /> Voltar para revisão</button>}
          </>
        }
        flush
      >
        <div className="card-b" style={{ paddingBottom: 0 }}>
          <Tabs
            value={aba}
            onChange={setAba}
            tabs={[
              { id: 'pendente', label: `Para revisar (${status?.contagens.pendente ?? 0})` },
              { id: 'importado', label: `Em Meus processos (${status?.contagens.importado ?? 0})` },
              { id: 'ignorado', label: `Ignorados (${status?.contagens.ignorado ?? 0})` }
            ]}
          />
        </div>
        {loading && !lista ? <Loading /> : !lista?.length ? (
          <Empty title={aba === 'pendente' ? 'Nenhum processo aguardando revisão' : 'Nada nesta lista'} icon={<Radar size={22} />}>
            {aba === 'pendente' ? 'Inicie uma varredura para localizar processos pela OAB. O monitoramento diário de Publicações também adiciona aqui os processos novos que aparecerem.' : ''}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  {aba !== 'importado' && <th style={{ width: 36 }}><input type="checkbox" aria-label="Selecionar todos" checked={todosSel} onChange={(e) => setSel(e.target.checked ? new Set(lista.map((x) => x.id)) : new Set())} /></th>}
                  <th>Processo</th><th>Tribunal / órgão</th><th>Comunicações</th><th>Período</th><th>Última comunicação</th>
                </tr>
              </thead>
              <tbody>
                {lista.map((d) => (
                  <tr key={d.id} className={cx(d.process_id ? 'clickable' : null)} onClick={() => d.process_id && go({ page: 'processo', id: d.process_id })}>
                    {aba !== 'importado' && (
                      <td onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Selecionar ${formatCnj(d.numero_cnj)}`} checked={sel.has(d.id)} onChange={(e) => { const s = new Set(sel); e.target.checked ? s.add(d.id) : s.delete(d.id); setSel(s) }} />
                      </td>
                    )}
                    <td className="mono strong">{formatCnj(d.numero_cnj)}</td>
                    <td>{d.tribunal ?? '—'}<div className="cell-sub">{d.orgao ?? ''}</div></td>
                    <td>{d.ocorrencias}<div className="cell-sub">fonte: {d.fontes}</div></td>
                    <td className="small nowrap">{formatBR(d.primeira_data)} a {formatBR(d.ultima_data)}</td>
                    <td className="small">{d.ultimo_tipo ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
