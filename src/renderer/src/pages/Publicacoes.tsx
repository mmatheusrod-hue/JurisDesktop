import { useState } from 'react'
import { RefreshCw, Newspaper, Info, Lightbulb, Link2, X, Check, BellRing, Sparkles, ClipboardPaste } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, PageHeader, useNav, Badge, useToast, Modal, Field } from '../ui'
import { useAsync, todayLocal, addDays, formatBR, formatCnj, fmtDateTime, useDebounced } from '../lib'
import type { Profile, Publication } from '../../../shared/types'
import { DeadlineForm, ProcessSelect, type DeadlinePrefill } from '../forms'
import { ResumoIntimacaoView, ExplicacaoIA, type PrazoResumo } from './ResumoIntimacao'
import { EmailIntimacoes } from './EmailIntimacoes'

const porEmail = (p: Publication) => p.fonte.startsWith('email')

export function Publicacoes({ profile }: { profile: Profile }) {
  const { refreshKey, refresh, go } = useNav()
  const toast = useToast()
  const [de, setDe] = useState(addDays(todayLocal(), -7))
  const [ate, setAte] = useState(todayLocal())
  const [status, setStatus] = useState('nova')
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Publication | null>(null)
  const [prefill, setPrefill] = useState<DeadlinePrefill | null>(null)
  const [linkFor, setLinkFor] = useState<Publication | null>(null)
  const [linkPid, setLinkPid] = useState<number | null>(null)
  const [colar, setColar] = useState(false)
  const { data, loading, reload } = useAsync<Publication[]>(() => call('publications.list', { status: status || undefined, q: dq || undefined }), [status, dq, refreshKey])
  const { data: last, reload: reloadLast } = useAsync<any>(() => call('publications.lastSync'), [refreshKey])
  const { data: mon, reload: reloadMon, setData: setMon } = useAsync(() => call('publications.monitorStatus'), [refreshKey])
  const [monBusy, setMonBusy] = useState(false)
  const toggleMonitor = async (v: boolean) => {
    if (mon) setMon({ ...mon, ativo: v })
    await call('settings.set', 'djen.monitorAutomatico', v)
    toast(v ? 'Monitoramento diário ativado. A primeira verificação começa em instantes.' : 'Monitoramento diário desativado.', 'success')
    reloadMon()
    if (v) setTimeout(() => { reloadMon(); reload(); reloadLast() }, 4000)
  }
  const verificarAgora = async () => {
    setMonBusy(true)
    try {
      const r = await call('publications.monitorRun')
      toast(r.status === 'ok' ? `DJEN verificado (${formatBR(r.periodo!.de)} a ${formatBR(r.periodo!.ate)}): ${r.novas} nova(s)${r.movimentacoes ? `, ${r.movimentacoes} registrada(s) nos processos` : ''}.` : r.mensagem ?? 'Falha na verificação.', r.status === 'ok' ? 'success' : 'error')
      reload()
      reloadLast()
      reloadMon()
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setMonBusy(false)
    }
  }

  const sync = async () => {
    setBusy(true)
    try {
      const r = await call('publications.sync', de, ate)
      toast(`${r.mensagem} Novas: ${r.novas}${r.vinculadas ? ` (${r.vinculadas} vinculada(s) a processos cadastrados)` : ''}.`, r.status === 'ok' ? 'success' : 'error')
      reload()
      reloadLast()
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const setSt = async (p: Publication, s: 'analisada' | 'descartada' | 'nova') => {
    await call('publications.setStatus', p.id, s)
    reload()
    refresh()
  }
  const criarPrazo = async (p: Publication, prazo?: PrazoResumo) => {
    let pid = p.process_id
    if (!pid) {
      try {
        const proc = await call('publications.createProcess', p.id)
        pid = proc.id
        toast(`Processo ${formatCnj(proc.numero_cnj)} vinculado/cadastrado.`, 'success')
      } catch (e: any) {
        toast(e.message, 'error')
        return
      }
    }
    setPrefill({
      process_id: pid,
      ato_origem: porEmail(p)
        ? `${p.tipo ?? 'Aviso'} recebido por e-mail em ${formatBR(p.data_disponibilizacao)} (${p.tribunal ?? 'tribunal'}): ${p.texto.slice(0, 1500)}`
        : `${p.tipo ?? 'Comunicação'} disponibilizada em ${formatBR(p.data_disponibilizacao)} (${p.tribunal ?? 'DJEN'}): ${p.texto.slice(0, 1500)}`,
      data_ciencia: p.data_disponibilizacao,
      ...(prazo
        ? {
            titulo: prazo.finalidade.charAt(0).toUpperCase() + prazo.finalidade.slice(1),
            tipo: /manifest/.test(prazo.finalidade) ? 'manifestacao' : 'outro',
            prazo_dias: prazo.dias,
            contagem: prazo.contagem,
            marcoTipo: /djen/i.test(p.fonte) ? ('disponibilizacao_dje' as const) : ('dia_do_comeco' as const)
          }
        : {})
    })
    setOpen(null)
    await call('publications.setStatus', p.id, 'analisada')
    reload()
  }

  return (
    <div className="page">
      <PageHeader title="Publicações e intimações" sub={`Consulta ao Diário de Justiça Eletrônico Nacional (DJEN) pela OAB ${profile.oab_numero}/${profile.oab_uf}.`}>
        <label className="row small">De <input type="date" className="input" value={de} onChange={(e) => setDe(e.target.value)} style={{ width: 150 }} /></label>
        <label className="row small">até <input type="date" className="input" value={ate} onChange={(e) => setAte(e.target.value)} style={{ width: 150 }} /></label>
        <button className="btn" onClick={() => setColar(true)}><ClipboardPaste size={15} /> Resumir texto colado</button>
        <button className="btn btn-primary" onClick={sync} disabled={busy}><RefreshCw size={15} /> {busy ? 'Consultando…' : 'Buscar no DJEN'}</button>
      </PageHeader>
      <div className="notice warn small">
        <Info size={16} />
        <div>
          O DJEN reúne comunicações dos tribunais que publicam nele; <b>a cobertura não é garantida</b> e o resultado não substitui a conferência dos diários e sistemas de cada tribunal. A OAB é usada apenas como parâmetro da consulta pública.
          {last && <div style={{ marginTop: 4 }}>Última consulta: {fmtDateTime(last.at)} ({formatBR(last.de)} a {formatBR(last.ate)}) — {last.status}: {last.mensagem}</div>}
        </div>
      </div>
      {mon && (
        <Card
          title={<span className="row"><BellRing size={16} /> Monitoramento automático diário {mon.ativo ? <Badge color="green">ativo</Badge> : <Badge>desativado</Badge>}</span>}
          actions={<>
            <label className="check small"><input type="checkbox" aria-label="Monitorar o DJEN diariamente" checked={mon.ativo} onChange={(e) => toggleMonitor(e.target.checked)} /> Monitorar diariamente pela minha OAB</label>
            <button className="btn btn-sm" onClick={verificarAgora} disabled={monBusy}><RefreshCw size={14} /> {monBusy ? 'Verificando…' : 'Verificar agora'}</button>
          </>}
        >
          <div className="small stack" style={{ gap: 4 }}>
            <span>
              {mon.ativo
                ? 'Uma vez por dia (e ao abrir o aplicativo) o Juris Desktop consulta o DJEN pela OAB do perfil, registra as novas comunicações, vincula-as aos processos cadastrados como movimentação e emite alerta. Funciona enquanto o computador e o aplicativo (inclusive na bandeja) estiverem ligados.'
                : 'Ative para consultar o DJEN automaticamente todos os dias pela OAB do perfil. Nenhuma consulta automática é feita enquanto estiver desativado.'}
            </span>
            <span id="monitor-status" className="muted">
              Última verificação: {mon.estado.ultimaTentativa ? `${fmtDateTime(mon.estado.ultimaTentativa)} — ${mon.estado.ultimoStatus === 'ok' ? `ok, ${mon.estado.ultimasNovas} nova(s)` : mon.estado.ultimaMensagem}` : 'nunca'}
              {mon.estado.ultimoPeriodo ? ` · período ${formatBR(mon.estado.ultimoPeriodo.de)} a ${formatBR(mon.estado.ultimoPeriodo.ate)}` : ''}
              {mon.ativo && mon.proxima ? ` · próxima: ${/^\d{4}-/.test(mon.proxima) ? fmtDateTime(mon.proxima) : mon.proxima}` : ''}
            </span>
          </div>
        </Card>
      )}
      <EmailIntimacoes />
      <div className="toolbar">
        <div className="segmented">
          {[['nova', 'Novas'], ['analisada', 'Analisadas'], ['descartada', 'Descartadas'], ['', 'Todas']].map(([v, l]) => (
            <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)}>{l}</button>
          ))}
        </div>
        <input className="input" placeholder="Filtrar texto, número, tribunal…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 280 }} />
      </div>
      <Card flush>
        {loading && !data ? <Loading /> : !data?.length ? (
          <Empty title="Nenhuma publicação neste filtro" icon={<Newspaper size={22} />}>Use “Buscar no DJEN” para consultar comunicações do período. As publicações ficam salvas localmente para análise.</Empty>
        ) : (
          <table className="table">
            <thead><tr><th>Data</th><th>Comunicação</th><th>Processo</th><th></th></tr></thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => setOpen(p)}>
                  <td className="nowrap">{formatBR(p.data_disponibilizacao)}<div className="cell-sub">{p.tribunal ?? ''}</div></td>
                  <td><div className="cell-title">{p.tipo ?? 'Comunicação'} {porEmail(p) && <Badge color="teal">e-mail</Badge>} {p.status === 'nova' && <Badge color="blue">nova</Badge>}</div><div className="cell-sub">{p.orgao ?? ''} — {p.texto.slice(0, 160)}{p.texto.length > 160 ? '…' : ''}</div></td>
                  <td className="mono small">{p.numero_cnj ? formatCnj(p.numero_cnj) : '—'}<div>{p.process_id ? <Badge color="green">cadastrado</Badge> : p.numero_cnj ? <Badge color="amber">não cadastrado</Badge> : null}</div></td>
                  <td className="nowrap" onClick={(e) => e.stopPropagation()}>
                    <button className="btn btn-sm btn-primary" onClick={() => criarPrazo(p)}><Lightbulb size={14} /> Prazo</button>{' '}
                    {p.status === 'nova' && <button className="btn btn-sm" title="Marcar como analisada" onClick={() => setSt(p, 'analisada')}><Check size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {open && (
        <Modal wide title={`${open.tipo ?? 'Comunicação'} — ${formatBR(open.data_disponibilizacao)}`} onClose={() => setOpen(null)} footer={<>
          <button className="btn" onClick={() => { setSt(open, 'descartada'); setOpen(null) }}><X size={14} /> Descartar</button>
          {!open.process_id && open.numero_cnj && <button className="btn" onClick={() => { setLinkFor(open); setLinkPid(null) }}><Link2 size={14} /> Vincular a processo</button>}
          {open.process_id && <button className="btn" onClick={() => { go({ page: 'processo', id: open.process_id! }) }}>Abrir processo</button>}
          {open.link && <button className="btn" onClick={() => call('app.openExternal', open.link!).catch((e) => toast(e.message, 'error'))}>Ver na fonte</button>}
          <button className="btn btn-primary" onClick={() => criarPrazo(open)}><Lightbulb size={14} /> Criar prazo a partir desta publicação</button>
        </>}>
          <dl className="kv">
            <dt>Tribunal / órgão</dt><dd>{open.tribunal ?? '—'} — {open.orgao ?? '—'}</dd>
            <dt>Processo</dt><dd className="mono">{open.numero_cnj ? formatCnj(open.numero_cnj) : '—'}</dd>
            <dt>Fonte</dt><dd>{open.fonte}</dd>
          </dl>
          <ResumoPublicacao p={open} onCriarPrazo={(prazo) => criarPrazo(open, prazo)} />
          {porEmail(open) ? (
            <div className="notice warn small"><Info size={15} /> Aviso recebido por e-mail: a data mostrada é a do e-mail, que pode não ser a data oficial da intimação. Confira no sistema do tribunal a data da ciência (ou da disponibilização no DJEN) antes de confirmar o prazo.</div>
          ) : (
            <div className="notice info small"><Info size={15} /> Ao criar o prazo, a data de disponibilização é usada como marco. Na calculadora, escolha “Disponibilização no DJe/DJEN” para aplicar a regra da publicação no 1º dia útil seguinte.</div>
          )}
        </Modal>
      )}
      {linkFor && (
        <Modal title="Vincular a processo cadastrado" onClose={() => setLinkFor(null)} footer={<><button className="btn" onClick={() => setLinkFor(null)}>Cancelar</button><button className="btn btn-primary" disabled={!linkPid} onClick={async () => { await call('publications.link', linkFor.id, linkPid!); toast('Publicação vinculada.'); setLinkFor(null); setOpen(null); reload() }}>Vincular</button></>}>
          <Field label="Processo"><ProcessSelect value={linkPid} onChange={setLinkPid} allowEmpty={false} /></Field>
        </Modal>
      )}
      {colar && <ResumirColado onClose={() => setColar(false)} />}
      {prefill && <DeadlineForm prefill={prefill} onClose={() => setPrefill(null)} onSaved={() => { reload(); refresh() }} />}
    </div>
  )
}

/** Resumo organizado da publicação (regras) + explicação opcional por IA, se configurada. */
function ResumoPublicacao({ p, onCriarPrazo }: { p: Publication; onCriarPrazo: (prazo: PrazoResumo) => void }) {
  const { data: r, error } = useAsync(() => call('publications.resumo', p.id), [p.id])
  const [ia, setIa] = useState<{ texto: string; modelo: string } | null>(null)
  const [iaErr, setIaErr] = useState<string | null>(null)
  const [iaBusy, setIaBusy] = useState(false)
  if (error) return <div className="pre card" style={{ padding: 14, boxShadow: 'none', maxHeight: 380, overflowY: 'auto' }}>{p.texto}</div>
  if (!r) return <Loading />
  return (
    <ResumoIntimacaoView
      r={r}
      onCriarPrazo={onCriarPrazo}
      explicacaoIA={
        <div className="stack" style={{ gap: 6 }}>
          {ia ? (
            <ExplicacaoIA texto={ia.texto} modelo={ia.modelo} />
          ) : (
            <div className="row small" style={{ gap: 8 }}>
              <button
                className="btn btn-sm"
                disabled={iaBusy}
                onClick={async () => {
                  setIaErr(null)
                  setIaBusy(true)
                  try {
                    const x = await call('publications.explicarIA', p.id)
                    setIa({ texto: x.texto, modelo: x.modelo })
                  } catch (e: any) {
                    setIaErr(e.message)
                  } finally {
                    setIaBusy(false)
                  }
                }}
              >
                <Sparkles size={13} /> {iaBusy ? 'Explicando…' : 'Explicar com IA (opcional)'}
              </button>
              <span className="muted">Envia o texto ao provedor de IA configurado, com o seu consentimento.</span>
            </div>
          )}
          {iaErr && <div className="small muted">{iaErr}</div>}
        </div>
      }
    />
  )
}

/** Cole qualquer intimação (PJe, e-mail, diário) e receba a leitura organizada — tudo local, sem IA. */
function ResumirColado({ onClose }: { onClose: () => void }) {
  const [texto, setTexto] = useState('')
  const [data, setData] = useState(todayLocal())
  const [doDjen, setDoDjen] = useState(true)
  const [r, setR] = useState<any>(null)
  const [err, setErr] = useState<string | null>(null)
  return (
    <Modal wide title="Resumir texto de intimação" onClose={onClose} footer={<button className="btn" onClick={onClose}>Fechar</button>}>
      {!r ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            setErr(null)
            try {
              setR(await call('textos.resumir', texto, { data, fonte: doDjen ? 'djen' : 'manual' }))
            } catch (x: any) {
              setErr(x.message)
            }
          }}
        >
          <Field label="Texto da intimação" htmlFor="colar-texto" hint="O texto é analisado só neste computador, por regras (sem IA).">
            <textarea id="colar-texto" className="textarea" rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Cole aqui o texto completo da intimação, despacho ou decisão" />
          </Field>
          <div className="row wrap" style={{ gap: 14 }}>
            <label className="row small">Data <input type="date" className="input" value={data} onChange={(e) => setData(e.target.value)} style={{ width: 160 }} /></label>
            <label className="row small"><input type="checkbox" checked={doDjen} onChange={(e) => setDoDjen(e.target.checked)} /> Data de disponibilização no DJe/DJEN (publicação no 1º dia útil seguinte)</label>
          </div>
          {err && <div className="small" style={{ color: 'var(--danger)' }}>{err}</div>}
          <div><button className="btn btn-primary" type="submit" disabled={!texto.trim()}>Resumir</button></div>
        </form>
      ) : (
        <div className="stack">
          <ResumoIntimacaoView r={r} />
          <div><button className="btn btn-sm" onClick={() => setR(null)}>Resumir outro texto</button></div>
        </div>
      )}
    </Modal>
  )
}
