// WhatsApp do escritório (Cloud API oficial da Meta), atendimento com consentimento e funil com decisões humanas.
// Sem configuração Meta tudo roda em MODO DEMONSTRAÇÃO, sem conexão real e sem envio externo.
import { useEffect, useState } from 'react'
import { MessageCircle, RefreshCw, Unplug, Send, UserCheck, ShieldAlert, ListChecks, Gavel, Smartphone } from 'lucide-react'
import { call } from '../api'
import { PageHeader, Card, Badge, Field, ErrorNote, Loading, Tabs, useToast } from '../ui'
import { useAsync, fmtDateTime } from '../lib'

const COR_ESTADO: Record<string, 'green' | 'gray' | 'amber' | 'red'> = {
  ativo: 'green',
  nao_configurado: 'gray',
  aguardando_configuracao: 'amber',
  aguardando_autenticacao: 'amber',
  aguardando_verificacao: 'amber',
  desconectado: 'gray',
  expirado: 'red',
  erro: 'red'
}

export function WhatsApp({ permissoes }: { permissoes: string[] }) {
  const [aba, setAba] = useState<'conexao' | 'atendimento' | 'funil'>('conexao')
  const est = useAsync(() => call('whatsapp.estado'), [])
  const e: any = est.data
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHeader title="WhatsApp e atendimento" sub="Número oficial do escritório, atendimento inicial com consentimento e funil com decisões humanas." />
      {e && e.estado !== 'ativo' && (
        <div role="alert" className="row" style={{ background: '#fff4e5', border: '1px solid #f3c27a', color: '#7a4b00', borderRadius: 8, padding: '10px 14px', fontWeight: 700 }}>
          <ShieldAlert size={18} /> MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP
        </div>
      )}
      <Tabs
        tabs={[
          { id: 'conexao' as const, label: 'Conexão do número' },
          { id: 'atendimento' as const, label: 'Atendimento' },
          { id: 'funil' as const, label: 'Leads e funil' }
        ]}
        value={aba}
        onChange={setAba}
      />
      {aba === 'conexao' && (e ? <Conexao e={e} gerencia={permissoes.includes('whatsapp.gerenciar')} onChange={est.reload} /> : <Loading />)}
      {aba === 'atendimento' && <Atendimento />}
      {aba === 'funil' && <Funil podeAtender={permissoes.includes('leads.atender')} />}
    </div>
  )
}

function Conexao({ e, gerencia, onChange }: { e: any; gerencia: boolean; onChange: () => void }) {
  const toast = useToast()
  const [modo, setModo] = useState<string>(e.modo ?? 'cloud_api')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const met = useAsync(() => (gerencia ? call('whatsapp.metricas') : Promise.resolve(null)), [e.estado])
  const executar = async (fn: () => Promise<unknown>, ok?: string) => {
    setErr(null)
    setBusy(true)
    try {
      await fn()
      if (ok) toast(ok, 'info')
      onChange()
    } catch (x: any) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }}>
      <Card title={<span className="row"><MessageCircle size={16} /> Número do escritório</span>} actions={<Badge color={COR_ESTADO[e.estado] ?? 'gray'}>{e.rotuloEstado}</Badge>}>
        <div className="stack">
          {e.numero && (
            <div className="small">
              <b>{e.numero}</b> {e.nomeVerificado && `· ${e.nomeVerificado}`} {e.verificadoEm && <span className="muted">· verificado em {fmtDateTime(e.verificadoEm)}</span>}
            </div>
          )}
          {e.ultimoErro && (
            <p className="small" role="alert" style={{ color: 'var(--danger)' }}>
              {e.ultimoErro}
            </p>
          )}
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }} aria-label="Tipo de WhatsApp">
            <legend className="label-text">Que tipo de WhatsApp o escritório usa?</legend>
            {e.modos.map((m: any) => (
              <label key={m.id} className="row small" style={{ alignItems: 'flex-start', opacity: m.suportado ? 1 : 0.65 }}>
                <input type="radio" name="modo-wa" value={m.id} disabled={!m.suportado || !gerencia} checked={modo === m.id} onChange={() => setModo(m.id)} />
                <span>
                  <b>{m.rotulo}</b> {!m.suportado && <Badge color="red">indisponível</Badge>}
                  <br />
                  <span className="muted">{m.descricao}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {gerencia ? (
            <div className="row wrap">
              <button className="btn btn-primary btn-sm" disabled={busy || e.estado === 'ativo'} onClick={() => executar(async () => {
                const r: any = await call('whatsapp.conectar', modo)
                if (r.abertoNoNavegador) toast('Abrimos o cadastro oficial da Meta no seu navegador. Conclua lá.', 'info')
              })}>
                <Smartphone size={13} /> Conectar número
              </button>
              <button className="btn btn-sm" disabled={busy || !['ativo', 'aguardando_verificacao', 'expirado', 'erro'].includes(e.estado) || !e.wabaId} onClick={() => executar(() => call('whatsapp.verificar'), 'Conexão verificada com a Meta.')}>
                <RefreshCw size={13} /> Verificar conexão
              </button>
              <button className="btn btn-danger btn-sm" disabled={busy || e.estado === 'nao_configurado'} onClick={() => executar(() => call('whatsapp.desconectar'), 'Número desconectado.')}>
                <Unplug size={13} /> Desconectar
              </button>
            </div>
          ) : (
            <p className="small muted">Somente sócios/administradores conectam ou desconectam o número. A equipe atende pela aba Atendimento.</p>
          )}
          <p className="small muted">
            O QR Code ou código, quando existir (coexistência com o app WhatsApp Business), aparece somente na janela oficial da Meta. Este aplicativo não gera QR de WhatsApp, não usa WhatsApp Web e não guarda sua senha da Meta.
          </p>
          <ErrorNote error={err} />
        </div>
      </Card>
      <div className="stack" style={{ gap: 16 }}>
        {e.instrucoes?.length > 0 && (
          <Card title="Para conectar de verdade, falta configurar">
            <ol className="small stack" style={{ paddingLeft: 18, gap: 6 }}>
              {e.instrucoes.map((i: string) => <li key={i}>{i}</li>)}
            </ol>
          </Card>
        )}
        {met.data && (
          <Card title="Números deste escritório">
            <div className="small stack" style={{ gap: 4 }}>
              <span>Conversas: <b>{(met.data as any).conversas}</b></span>
              <span>Mensagens recebidas: <b>{(met.data as any).mensagensRecebidas}</b> · enviadas pela Meta: <b>{(met.data as any).mensagensEnviadas}</b></span>
              <span>Leads: <b>{(met.data as any).leads}</b> · falhas na fila: <b>{(met.data as any).filaComFalha}</b></span>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}

function Atendimento() {
  const toast = useToast()
  const lista = useAsync(() => call('whatsapp.conversas'), [])
  const [sel, setSel] = useState<string | null>(null)
  const det = useAsync(() => (sel ? call('whatsapp.conversa', sel) : Promise.resolve(null)), [sel])
  const [contato, setContato] = useState('DEMO-5514900000001')
  const [texto, setTexto] = useState('')
  const [resposta, setResposta] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const recarregar = () => {
    lista.reload()
    det.reload()
  }
  const simular = async (t: string) => {
    setErr(null)
    try {
      const r: any = await call('whatsapp.simular', { contato, texto: t })
      setTexto('')
      if (r.conversaId) setSel(r.conversaId)
      recarregar()
    } catch (x: any) {
      setErr(x.message)
    }
  }
  const d: any = det.data
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Card title={<span className="row"><MessageCircle size={16} /> Simulador de mensagens <Badge color="amber">DEMO</Badge></span>}>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (texto.trim()) simular(texto)
          }}
        >
          <p className="small muted">MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP. Use contatos fictícios começando com DEMO-. Nenhuma mensagem sai deste sistema.</p>
          <div className="form-grid">
            <Field label="Contato fictício" htmlFor="sim-contato">
              <input id="sim-contato" className="input mono" value={contato} onChange={(e) => setContato(e.target.value)} />
            </Field>
            <Field label="Mensagem do contato" htmlFor="sim-texto">
              <input id="sim-texto" className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: Oi, preciso de ajuda" />
            </Field>
          </div>
          <div className="row wrap">
            <button className="btn btn-primary btn-sm" type="submit" disabled={!texto.trim()}>Simular mensagem</button>
            {['Oi', 'SIM', 'HUMANO', 'SAIR'].map((t) => (
              <button key={t} type="button" className="btn btn-sm" onClick={() => simular(t)}>{t}</button>
            ))}
          </div>
          <ErrorNote error={err} />
        </form>
      </Card>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.4fr)' }}>
        <Card title="Conversas" flush>
          {!lista.data ? (
            <Loading />
          ) : (lista.data as any[]).length === 0 ? (
            <p className="card-b small muted">Nenhuma conversa ainda.</p>
          ) : (
            <div role="list" aria-label="Conversas">
              {(lista.data as any[]).map((c) => (
                <button key={c.id} role="listitem" className="nav-item" style={{ width: '100%', textAlign: 'left', display: 'block', color: 'inherit', background: sel === c.id ? 'var(--surface-2)' : undefined }} onClick={() => setSel(c.id)}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <b className="mono small">{c.contato}</b>
                    {c.demo && <Badge color="amber">DEMO</Badge>}
                  </div>
                  <div className="small">{c.rotuloEstado}</div>
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card title={d ? <span className="row">Conversa com <span className="mono">{d.contato}</span></span> : 'Selecione uma conversa'}>
          {d && (
            <div className="stack">
              <div className="small" role="note" aria-label="Resumo para o atendente" style={{ background: 'var(--surface-2)', borderRadius: 8, padding: '8px 10px' }}>
                <b>Resumo para o atendente:</b> {d.resumoAtendente}
              </div>
              <div className="stack" style={{ gap: 6, maxHeight: 340, overflow: 'auto' }} aria-label="Mensagens">
                {d.mensagens.map((m: any) => (
                  <div key={m.id} style={{ alignSelf: m.direcao === 'entrada' ? 'flex-start' : 'flex-end', maxWidth: '85%', background: m.direcao === 'entrada' ? '#fff' : '#e7f6ec', border: '1px solid var(--border)', borderRadius: 10, padding: '6px 10px', whiteSpace: 'pre-wrap' }}>
                    <div className="small muted">{m.autor === 'contato' ? 'Contato' : m.autor === 'assistente' ? 'Assistente automático' : 'Equipe'} · {fmtDateTime(m.em)}{m.status === 'nao_enviada_demo' ? ' · não enviada (demo)' : ''}</div>
                    <div className="small">{m.texto}</div>
                  </div>
                ))}
              </div>
              <div className="row wrap">
                <button className="btn btn-sm" disabled={d.estado === 'atendimento_humano'} onClick={async () => { await call('whatsapp.assumir', d.id); toast('Atendimento assumido; o assistente foi pausado.', 'info'); recarregar() }}>
                  <UserCheck size={13} /> Assumir atendimento
                </button>
              </div>
              <form
                className="row"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setErr(null)
                  try {
                    const r: any = await call('whatsapp.responder', d.id, resposta)
                    toast(r.aviso, 'info')
                    setResposta('')
                    recarregar()
                  } catch (x: any) {
                    setErr(x.message)
                  }
                }}
              >
                <input className="input" aria-label="Resposta da equipe" value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Responder como equipe do escritório" />
                <button className="btn btn-primary btn-sm" type="submit" disabled={!resposta.trim()}><Send size={13} /> Responder</button>
              </form>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function Funil({ podeAtender }: { podeAtender: boolean }) {
  const toast = useToast()
  const lista = useAsync(() => call('leads.listar'), [])
  const [sel, setSel] = useState<string | null>(null)
  const det = useAsync(() => (sel ? call('leads.detalhe', sel) : Promise.resolve(null)), [sel])
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const l = lista.data as any[] | undefined
    if (!sel && l?.length) setSel(l[0].id)
  }, [lista.data, sel])
  const d: any = det.data
  const mover = async (para: string) => {
    setErr(null)
    try {
      await call('leads.transicao', d.id, para)
      toast('Etapa registrada.', 'success')
      det.reload()
      lista.reload()
    } catch (x: any) {
      setErr(x.message)
    }
  }
  return (
    <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.5fr)' }}>
      <Card title="Leads" flush>
        {!lista.data ? (
          <Loading />
        ) : (lista.data as any[]).length === 0 ? (
          <p className="card-b small muted">Nenhum lead. Eles surgem quando um contato conclui a triagem com consentimento.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Nome</th><th>Área</th><th>Etapa</th></tr></thead>
            <tbody>
              {(lista.data as any[]).map((l) => (
                <tr key={l.id} className="clickable" onClick={() => setSel(l.id)} style={{ background: sel === l.id ? 'var(--surface-2)' : undefined }}>
                  <td>{l.nome} {l.demo && <Badge color="amber">DEMO</Badge>}</td>
                  <td className="small">{l.area}</td>
                  <td className="small">{l.rotuloEstado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Card title={d ? <span className="row"><Gavel size={16} /> {d.nome} · {d.area}</span> : 'Selecione um lead'}>
        {d && (
          <div className="stack">
            <div className="small"><b>Etapa atual:</b> {d.rotuloEstado}</div>
            {d.relato && <div className="small" style={{ background: 'var(--surface-2)', borderRadius: 8, padding: '8px 10px' }}><b>Relato do contato:</b> {d.relato}</div>}
            <div className="row wrap" aria-label="Próximas etapas">
              {d.transicoes.map((t: any) => (
                <button key={t.para} className={t.humano ? 'btn btn-sm btn-primary' : 'btn btn-sm'} disabled={!t.permitido} title={t.permitido ? '' : 'Decisão exclusiva de advogado(a) ou sócio(a)'} onClick={() => mover(t.para)}>
                  {t.rotulo} {t.humano && '· decisão humana'}
                </button>
              ))}
              {d.transicoes.length === 0 && <span className="small muted">Fluxo concluído.</span>}
            </div>
            {d.checklist.length > 0 && (
              <div className="stack small" aria-label="Checklist de documentos">
                <b className="row"><ListChecks size={14} /> Checklist de documentos</b>
                {d.checklist.map((i: any) => (
                  <label key={i.id} className="row">
                    <input type="checkbox" disabled={!podeAtender} checked={i.recebido} onChange={async (e) => { await call('leads.checklist', d.id, i.id, e.target.checked); det.reload() }} /> {i.item}
                  </label>
                ))}
              </div>
            )}
            <div className="stack small" aria-label="Histórico">
              <b>Histórico (quem decidiu e com qual papel)</b>
              {d.eventos.map((ev: any, n: number) => (
                <div key={n}>
                  {fmtDateTime(ev.em)} — {ev.rotulo} {ev.humano && <Badge color="blue">humano</Badge>} {ev.por && <span className="muted">por {ev.por} ({ev.papel})</span>}
                  {ev.nota && <div className="muted">{ev.nota}</div>}
                </div>
              ))}
            </div>
            <ErrorNote error={err} />
          </div>
        )}
      </Card>
    </div>
  )
}
