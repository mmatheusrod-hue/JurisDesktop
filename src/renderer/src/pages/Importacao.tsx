// Importar a pasta de trabalho do escritório: análise somente leitura → revisão → cadastro do que foi marcado.
import { useEffect, useMemo, useState } from 'react'
import { FolderInput, FolderSearch, Square, CheckSquare, Users, Scale, FileText, AlertTriangle, ShieldCheck } from 'lucide-react'
import { call, onEvent } from '../api'
import { PageHeader, Card, Badge, Field, ErrorNote, useNav, useToast } from '../ui'
import { useAsync } from '../lib'
import type { Api } from '../../../main/api'

type Proposta = Awaited<ReturnType<Api['importacao.analisar']>>
type Cliente = Proposta['clientes'][number]
type Resultado = Awaited<ReturnType<Api['importacao.importar']>>
interface Escolha {
  marcado: boolean
  nome: string
  tipo: 'PF' | 'PJ'
  area: string
  cnjs: Set<string>
}

const AREAS = ['Trabalhista', 'Previdenciário', 'Cível e Consumidor', 'Cível', 'Consumidor', 'Família', 'Penal', 'Penal e Administrativo', 'Tributário']

export function Importacao() {
  const { go } = useNav()
  const toast = useToast()
  const sugestoes = useAsync(() => call('importacao.sugerirPastas'), [])
  const [raiz, setRaiz] = useState('')
  const [lerPdfs, setLerPdfs] = useState(true)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<{ fase: string; feitos: number; total: number; arquivoAtual?: string } | null>(null)
  const [prop, setProp] = useState<Proposta | null>(null)
  const [esc, setEsc] = useState<Record<string, Escolha>>({})
  const [modelos, setModelos] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState<'todos' | 'marcados' | 'alerta'>('todos')
  const [res, setRes] = useState<Resultado | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => onEvent((ev) => ev.type === 'importacao-progresso' && setProg(ev.payload as any)), [])
  useEffect(() => {
    if (!raiz && sugestoes.data?.length) setRaiz(sugestoes.data[0])
  }, [sugestoes.data, raiz])

  const analisar = async () => {
    setErr(null)
    setRes(null)
    setProp(null)
    setBusy(true)
    setProg({ fase: 'listando', feitos: 0, total: 0 })
    try {
      const p = await call('importacao.analisar', raiz, { lerPdfs })
      const e: Record<string, Escolha> = {}
      for (const c of p.clientes)
        e[c.chave] = { marcado: c.sugerirImportar, nome: c.nomeSugerido ?? '', tipo: c.tipo, area: c.area ?? '', cnjs: new Set(c.cnjs.filter((x) => x.sugerido).map((x) => x.numero)) }
      setEsc(e)
      setModelos(new Set(p.modelos.filter((m) => m.importavel).map((m) => m.chave)))
      setProp(p)
    } catch (x: any) {
      setErr(x.message)
    } finally {
      setBusy(false)
      setProg(null)
    }
  }

  const marcados = useMemo(() => (prop ? prop.clientes.filter((c) => esc[c.chave]?.marcado) : []), [prop, esc])
  const semNome = marcados.filter((c) => !esc[c.chave].nome.trim())
  const totalProc = marcados.reduce((s, c) => s + esc[c.chave].cnjs.size, 0)
  const lista = prop
    ? prop.clientes.filter((c) => (filtro === 'marcados' ? esc[c.chave]?.marcado : filtro === 'alerta' ? c.alertas.length > 0 : true))
    : []
  const mudar = (chave: string, p: Partial<Escolha>) => setEsc((e) => ({ ...e, [chave]: { ...e[chave], ...p } }))

  const importar = async () => {
    if (!prop) return
    setErr(null)
    setBusy(true)
    try {
      const r = await call('importacao.importar', {
        propostaId: prop.id,
        clientes: marcados.map((c) => ({ chave: c.chave, nome: esc[c.chave].nome.trim(), tipo: esc[c.chave].tipo, area: esc[c.chave].area || null, assunto: c.assunto, cnjs: [...esc[c.chave].cnjs] })),
        modelos: [...modelos]
      })
      setRes(r)
      toast('Importação concluída.', 'success')
    } catch (x: any) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHeader title="Importar pasta do escritório" sub="Lê sua pasta de trabalho SEM alterar nada e propõe clientes, processos e modelos. Você revisa e só entra o que marcar." />

      <Card title={<span className="row"><FolderSearch size={16} /> 1. Pasta a analisar</span>}>
        <div className="stack">
          <div className="row wrap" style={{ alignItems: 'flex-end' }}>
            <Field label="Pasta de trabalho" htmlFor="imp-raiz">
              <input id="imp-raiz" className="input mono" style={{ minWidth: 460 }} value={raiz} onChange={(e) => setRaiz(e.target.value)} placeholder="C:\Users\...\Desktop\Serviços" />
            </Field>
            <button className="btn" disabled={busy} onClick={async () => { const p = await call('importacao.escolherPasta'); if (p) setRaiz(p) }}>Escolher pasta…</button>
          </div>
          {!!sugestoes.data?.length && (
            <div className="row wrap small">
              <span className="muted">Encontradas:</span>
              {sugestoes.data.map((p) => (
                <button key={p} className="btn btn-sm btn-ghost mono" onClick={() => setRaiz(p)}>{p}</button>
              ))}
            </div>
          )}
          <label className="row small">
            <input type="checkbox" checked={lerPdfs} onChange={(e) => setLerPdfs(e.target.checked)} /> Ler o conteúdo dos PDFs (acha mais números de processo; numa pasta grande pode levar alguns minutos)
          </label>
          <div className="row">
            <button className="btn btn-primary" disabled={busy || !raiz.trim()} onClick={analisar}><FolderInput size={15} /> Analisar pasta</button>
            {busy && prog && <button className="btn" onClick={() => call('importacao.cancelar')}>Cancelar</button>}
          </div>
          {busy && prog && (
            <div className="stack small" role="status" aria-label="Progresso da análise">
              <div>{prog.fase === 'listando' ? `Listando arquivos… ${prog.feitos}` : `Lendo ${prog.feitos} de ${prog.total} arquivos${prog.arquivoAtual ? ` — ${prog.arquivoAtual}` : ''}`}</div>
              {prog.total > 0 && (
                <div style={{ height: 6, background: 'var(--surface-3)', borderRadius: 4 }}>
                  <div style={{ width: `${Math.round((prog.feitos / prog.total) * 100)}%`, height: 6, background: 'var(--primary)', borderRadius: 4 }} />
                </div>
              )}
            </div>
          )}
          <p className="small muted"><ShieldCheck size={13} /> Somente leitura: nada é movido, renomeado, apagado ou copiado. Atalhos são ignorados para não contar duas vezes. Arquivos .zip/.rar não são abertos.</p>
          <ErrorNote error={err} />
        </div>
      </Card>

      {prop && !res && (
        <>
          <Card title="2. O que foi encontrado">
            <div className="stack small">
              <div>
                {prop.estatisticas.arquivos} arquivos ({prop.estatisticas.megabytes} MB) em {prop.estatisticas.pastas} pastas · {prop.estatisticas.lidos} lidos ({prop.estatisticas.pdfsLidos} PDFs) · {Math.round(prop.estatisticas.duracaoMs / 1000)} s
              </div>
              <div>
                <b>{prop.clientes.length}</b> cliente(s) propostos · <b>{prop.clientes.reduce((s, c) => s + c.cnjs.filter((x) => x.sugerido).length, 0)}</b> processo(s) pré-marcados ·{' '}
                {prop.planilha ? `planilha "${prop.planilha.arquivo}": ${prop.planilha.casadas} de ${prop.planilha.linhas} linhas ligadas às pastas` : 'nenhuma planilha de clientes'} · {prop.modelos.filter((m) => m.importavel).length} modelo(s) .docx
              </div>
              {prop.avisos.map((a) => (
                <div key={a} className="muted">• {a}</div>
              ))}
            </div>
          </Card>

          <Card
            title={<span className="row"><Users size={16} /> 3. Revise os clientes</span>}
            actions={
              <div className="row small">
                {(['todos', 'marcados', 'alerta'] as const).map((f) => (
                  <button key={f} className={`btn btn-sm ${filtro === f ? 'btn-primary' : ''}`} onClick={() => setFiltro(f)}>
                    {f === 'todos' ? 'Todos' : f === 'marcados' ? 'Marcados' : 'Com alerta'}
                  </button>
                ))}
              </div>
            }
            flush
          >
            <table className="table" aria-label="Clientes propostos">
              <thead>
                <tr><th style={{ width: 34 }}></th><th>Nome do cliente</th><th>Área</th><th>Origem e assunto</th><th>Processos</th></tr>
              </thead>
              <tbody>
                {lista.map((c) => (
                  <LinhaCliente key={c.chave} c={c} e={esc[c.chave]} mudar={(p) => mudar(c.chave, p)} />
                ))}
              </tbody>
            </table>
          </Card>

          {prop.modelos.length > 0 && (
            <Card title={<span className="row"><FileText size={16} /> 4. Modelos de documento</span>}>
              <div className="stack small">
                {prop.modelos.map((m) => (
                  <label key={m.chave} className="row" style={{ alignItems: 'flex-start', opacity: m.importavel ? 1 : 0.6 }}>
                    <input type="checkbox" disabled={!m.importavel} checked={modelos.has(m.chave)} onChange={(e) => setModelos((s) => { const n = new Set(s); e.target.checked ? n.add(m.chave) : n.delete(m.chave); return n })} />
                    <span>
                      <b>{m.nome}</b> <span className="muted mono">{m.ext}</span> {m.motivo && <span className="muted">— {m.motivo}</span>}
                      {m.previa && <div className="muted">{m.previa.slice(0, 160)}…</div>}
                    </span>
                  </label>
                ))}
              </div>
            </Card>
          )}

          {prop.processosSemCliente.length > 0 && (
            <details className="card" style={{ padding: 12 }}>
              <summary className="small" style={{ cursor: 'pointer' }}>{prop.processosSemCliente.length} número(s) de processo fora das pastas de cliente (não serão importados)</summary>
              <div className="small mono" style={{ marginTop: 8, columns: 3 }}>{prop.processosSemCliente.map((p) => <div key={p.numero}>{p.formatado}</div>)}</div>
            </details>
          )}

          <Card>
            <div className="row wrap" style={{ justifyContent: 'space-between' }}>
              <div className="small">
                Vai cadastrar <b>{marcados.length}</b> cliente(s), <b>{totalProc}</b> processo(s) e <b>{modelos.size}</b> modelo(s). Clientes já cadastrados com o mesmo nome são reaproveitados, sem duplicar.
                {semNome.length > 0 && <div style={{ color: 'var(--danger)' }}>Preencha o nome de {semNome.length} cliente(s) marcado(s) ou desmarque-os.</div>}
              </div>
              <button className="btn btn-primary" disabled={busy || !marcados.length || semNome.length > 0} onClick={importar}>Importar selecionados</button>
            </div>
          </Card>
        </>
      )}

      {res && (
        <Card title="Importação concluída">
          <div className="stack small" aria-label="Resultado da importação">
            <div>Clientes: <b>{res.clientesCriados}</b> novos · {res.clientesExistentes} já existiam (reaproveitados)</div>
            <div>Processos: <b>{res.processosCriados}</b> novos · {res.processosVinculados} já existiam e foram ligados ao cliente{res.processosJaDeOutroCliente.length ? ` · ${res.processosJaDeOutroCliente.length} já pertenciam a outro cliente (não alterados)` : ''}</div>
            <div>Modelos: <b>{res.modelosCriados}</b> novos · {res.modelosExistentes} já existiam</div>
            {res.erros.map((e) => <div key={e} style={{ color: 'var(--danger)' }}>{e}</div>)}
            <div className="row"><button className="btn btn-primary btn-sm" onClick={() => go({ page: 'clientes' })}>Ver clientes</button><button className="btn btn-sm" onClick={() => go({ page: 'processos' })}>Ver processos</button></div>
            <p className="muted">Os processos novos ficam com origem "importação". Use "Consultar DataJud" ou o monitor do DJEN para trazer as movimentações.</p>
          </div>
        </Card>
      )}
    </div>
  )
}

function LinhaCliente({ c, e, mudar }: { c: Cliente; e: Escolha; mudar: (p: Partial<Escolha>) => void }) {
  const [aberto, setAberto] = useState(false)
  const rotulo = c.nomePasta ?? c.nomeSugerido ?? c.chave
  return (
    <>
      <tr>
        <td>
          <button className="btn btn-sm btn-ghost" aria-label={`${e.marcado ? 'Desmarcar' : 'Marcar'} ${rotulo}`} aria-pressed={e.marcado} onClick={() => mudar({ marcado: !e.marcado })}>
            {e.marcado ? <CheckSquare size={16} /> : <Square size={16} />}
          </button>
        </td>
        <td>
          <input className="input" aria-label={`Nome do cliente — ${rotulo}`} value={e.nome} placeholder="Preencha o nome" onChange={(ev) => mudar({ nome: ev.target.value, marcado: e.marcado || !!ev.target.value.trim() })} />
          {(() => {
            const al = c.alertas.filter((x) => !(e.nome.trim() && x.startsWith('Não foi possível identificar o nome')))
            return al.length > 0 ? (
              <div className="small" style={{ color: '#8a5a00', marginTop: 3 }}>
                <AlertTriangle size={12} /> {al.join(' ')}
              </div>
            ) : null
          })()}
        </td>
        <td>
          <input className="input" list="areas-imp" aria-label={`Área — ${rotulo}`} value={e.area} onChange={(ev) => mudar({ area: ev.target.value })} style={{ width: 200 }} />
          <datalist id="areas-imp">{AREAS.map((a) => <option key={a} value={a} />)}</datalist>
        </td>
        <td className="small">
          <div className="mono">{c.origem === 'planilha' ? `Planilha, linha ${c.planilha?.linha}` : c.nomePasta}</div>
          <div className="muted">
            {[c.assunto, c.situacao, c.parteContraria && `contra ${c.parteContraria}`, `${c.arquivos} arquivo(s)`, c.planilha && 'na planilha'].filter(Boolean).join(' · ')}
          </div>
        </td>
        <td className="small">
          {c.cnjs.length ? (
            <button className="link" onClick={() => setAberto(!aberto)}>
              <Scale size={12} /> {e.cnjs.size} de {c.cnjs.length} marcado(s)
            </button>
          ) : (
            <span className="muted">nenhum número</span>
          )}
        </td>
      </tr>
      {aberto && (
        <tr>
          <td></td>
          <td colSpan={4}>
            <div className="stack small" style={{ gap: 4 }}>
              {c.cnjs.map((x) => (
                <label key={x.numero} className="row" style={{ alignItems: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={e.cnjs.has(x.numero)}
                    onChange={(ev) => {
                      const n = new Set(e.cnjs)
                      ev.target.checked ? n.add(x.numero) : n.delete(x.numero)
                      mudar({ cnjs: n })
                    }}
                  />
                  <span>
                    <b className="mono">{x.formatado}</b> {x.sugerido ? <Badge color="green">provável processo do cliente</Badge> : <Badge>citado</Badge>} <span className="muted">{x.motivo}</span>
                    <div className="muted">{x.arquivos.slice(0, 2).join(' · ')}{x.tambemEm.length ? ` · também em: ${x.tambemEm.slice(0, 3).join(', ')}` : ''}</div>
                  </span>
                </label>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
