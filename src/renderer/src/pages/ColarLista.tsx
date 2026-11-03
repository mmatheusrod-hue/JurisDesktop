// Colar a lista de processos copiada do PJe, e-SAJ, eproc ou PJe-JT e cadastrar tudo de uma vez, com revisão.
import { useMemo, useState } from 'react'
import { ClipboardList, AlertTriangle } from 'lucide-react'
import { call } from '../api'
import { Modal, Badge, ErrorNote, useToast } from '../ui'
import { formatBR } from '../lib'
import type { Api } from '../../../main/api'

type Lido = Awaited<ReturnType<Api['processos.lerLista']>>
type Item = Lido['itens'][number]
type Resultado = Awaited<ReturnType<Api['processos.importarLista']>>
interface Escolha {
  marcado: boolean
  cliente: string
  lado: 'autor' | 'reu' | null
}

const tituloCase = (s: string | null) =>
  !s || s !== s.toUpperCase() ? s ?? '' : s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()).replace(/ (De|Da|Do|Dos|Das|E) /g, (m) => m.toLowerCase())

export function ColarLista({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [texto, setTexto] = useState('')
  const [lido, setLido] = useState<Lido | null>(null)
  const [esc, setEsc] = useState<Record<string, Escolha>>({})
  const [audiencias, setAudiencias] = useState(true)
  const [res, setRes] = useState<Resultado | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const ler = async () => {
    setErr(null)
    try {
      const r = await call('processos.lerLista', texto)
      const e: Record<string, Escolha> = {}
      for (const i of r.itens) e[i.numero] = { marcado: true, cliente: i.confira?.includes('empresas') ? '' : i.clienteSugerido ?? '', lado: i.ladoSugerido }
      setEsc(e)
      setLido(r)
    } catch (x: any) {
      setErr(x.message)
    }
  }
  const mudar = (n: string, p: Partial<Escolha>) => setEsc((e) => ({ ...e, [n]: { ...e[n], ...p } }))
  const trocarLado = (i: Item, lado: 'autor' | 'reu') => mudar(i.numero, { lado, cliente: tituloCase((lado === 'autor' ? i.autor : i.reu)?.replace(/\s+e outros( \(\d+\))?$/i, '') ?? '') })
  const marcados = useMemo(() => (lido ? lido.itens.filter((i) => esc[i.numero]?.marcado) : []), [lido, esc])

  const cadastrar = async () => {
    setBusy(true)
    setErr(null)
    try {
      const r = await call(
        'processos.importarLista',
        marcados.map((i) => ({ numero: i.numero, cliente: esc[i.numero].cliente.trim() || null, lado: esc[i.numero].cliente.trim() ? esc[i.numero].lado : null })),
        { criarAudiencias: audiencias }
      )
      setRes(r)
      toast('Processos cadastrados.', 'success')
      onDone()
    } catch (x: any) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      wide
      title={<span className="row"><ClipboardList size={17} /> Colar lista de processos</span>}
      onClose={onClose}
      footer={
        res ? (
          <button className="btn btn-primary" onClick={onClose}>Fechar</button>
        ) : lido ? (
          <>
            <label className="row small" style={{ marginRight: 'auto' }}>
              <input type="checkbox" checked={audiencias} onChange={(e) => setAudiencias(e.target.checked)} /> Criar na agenda as audiências futuras informadas na lista
            </label>
            <button className="btn" onClick={() => setLido(null)}>Voltar</button>
            <button className="btn btn-primary" disabled={busy || !marcados.length} onClick={cadastrar}>Cadastrar {marcados.length} processo(s)</button>
          </>
        ) : (
          <button className="btn btn-primary" disabled={!texto.trim()} onClick={ler}>Ler lista</button>
        )
      }
    >
      {res ? (
        <div className="stack small" aria-label="Resultado do cadastro em lote">
          <div>Processos: <b>{res.processosCriados}</b> novos · {res.processosAtualizados} já existiam e foram completados</div>
          <div>Clientes: <b>{res.clientesCriados}</b> novos · {res.clientesReaproveitados} reaproveitados · {res.semCliente} processo(s) sem cliente (vincule depois)</div>
          <div>Audiências criadas na agenda: <b>{res.audienciasCriadas}</b></div>
          {res.erros.map((e) => <div key={e} style={{ color: 'var(--danger)' }}>{e}</div>)}
          <p className="muted">Use "Consultar DataJud" ou o monitor do DJEN para trazer as movimentações de cada processo.</p>
        </div>
      ) : !lido ? (
        <div className="stack">
          <p className="small muted">
            Copie a lista da tela do PJe (painel do advogado), do e-SAJ (consulta por OAB), do eproc ou do PJe-JT e cole aqui — pode misturar várias listas.
            O texto é lido só neste computador; nenhum sistema do tribunal é acessado.
          </p>
          <textarea className="textarea" aria-label="Lista de processos" rows={14} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Cole aqui a lista de processos…" />
          <ErrorNote error={err} />
        </div>
      ) : (
        <div className="stack">
          <div className="small">
            <b>{lido.itens.length}</b> processo(s) encontrado(s) · {lido.itens.filter((i) => i.processoId).length} já cadastrado(s) · {lido.itens.filter((i) => i.audiencia).length} com audiência
            {lido.invalidos.length > 0 && <span style={{ color: 'var(--danger)' }}> · {lido.invalidos.length} número(s) com dígito inválido ignorado(s)</span>}
          </div>
          <div style={{ maxHeight: 460, overflow: 'auto' }}>
            <table className="table" aria-label="Processos da lista">
              <thead>
                <tr><th></th><th>Processo</th><th>Partes</th><th>Cliente</th></tr>
              </thead>
              <tbody>
                {lido.itens.map((i) => {
                  const e = esc[i.numero]
                  return (
                    <tr key={i.numero}>
                      <td><input type="checkbox" aria-label={`Cadastrar ${i.formatado}`} checked={e.marcado} onChange={(ev) => mudar(i.numero, { marcado: ev.target.checked })} /></td>
                      <td className="small">
                        <b className="mono">{i.formatado}</b> {i.processoId && <Badge>já cadastrado</Badge>}
                        <div>{i.classes.join(' / ')}</div>
                        <div className="muted">{[i.orgao, i.foro].filter(Boolean).join(' — ')}{i.dataAutuacao ? ` · autuação ${formatBR(i.dataAutuacao)}` : ''}</div>
                        {i.audiencia && <div><Badge color="amber">audiência {formatBR(i.audiencia.slice(0, 10))} {i.audiencia.slice(11)}</Badge></div>}
                      </td>
                      <td className="small">
                        {i.autor || i.reu ? (
                          <div className="stack" style={{ gap: 2 }}>
                            <label className="row"><input type="radio" name={`lado-${i.numero}`} checked={e.lado === 'autor'} onChange={() => trocarLado(i, 'autor')} /> {i.autor}</label>
                            <span className="muted">x</span>
                            <label className="row"><input type="radio" name={`lado-${i.numero}`} checked={e.lado === 'reu'} onChange={() => trocarLado(i, 'reu')} /> {i.reu}</label>
                          </div>
                        ) : (
                          <span className="muted">sem partes na lista</span>
                        )}
                      </td>
                      <td className="small">
                        <input className="input" aria-label={`Cliente de ${i.formatado}`} value={e.cliente} placeholder="sem cliente" onChange={(ev) => mudar(i.numero, { cliente: ev.target.value })} />
                        {i.confira && <div style={{ color: '#8a5a00' }}><AlertTriangle size={12} /> {i.confira}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <ErrorNote error={err} />
        </div>
      )}
    </Modal>
  )
}
