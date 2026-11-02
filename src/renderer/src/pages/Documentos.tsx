import { useState } from 'react'
import { Upload, FileText, Trash2, FolderOpen, Download, Plus, Wand2, Pencil, Info } from 'lucide-react'
import { call } from '../api'
import { Card, Empty, Loading, PageHeader, useNav, Badge, useToast, Modal, Field, Tabs, ErrorNote } from '../ui'
import { useAsync, useDebounced, fmtDateTime, formatCnj } from '../lib'
import type { DocumentRec, Template } from '../../../shared/types'
import { PLACEHOLDERS } from '../../../shared/modelos'
import { ProcessSelect, ClientSelect } from '../forms'

export function Documentos() {
  const [tab, setTab] = useState<'arquivos' | 'modelos'>('arquivos')
  return (
    <div className="page">
      <PageHeader title="Documentos e modelos" sub="Arquivos organizados por cliente e processo, guardados no banco local (incluídos no backup). Modelos próprios com preenchimento automático e exportação em DOCX ou PDF." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'arquivos', label: 'Arquivos' }, { id: 'modelos', label: 'Modelos e geração' }]} />
      {tab === 'arquivos' ? <Arquivos /> : <Modelos />}
    </div>
  )
}

function Arquivos() {
  const { refreshKey, refresh, go } = useNav()
  const toast = useToast()
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [meta, setMeta] = useState<{ process_id: number | null; client_id: number | null; categoria: string } | null>(null)
  const [edit, setEdit] = useState<DocumentRec | null>(null)
  const { data, loading, reload } = useAsync<DocumentRec[]>(() => call('documents.list', { q: dq || undefined }), [dq, refreshKey])
  const importar = async () => {
    try {
      const r = await call('documents.import', { process_id: meta?.process_id ?? null, client_id: meta?.client_id ?? null, categoria: meta?.categoria || null })
      if (r.importados) toast(`${r.importados} documento(s) importado(s).`, 'success')
      if (r.duplicados.length) toast(`Possível duplicidade: ${r.duplicados.join('; ')}`, 'info')
      setMeta(null)
      reload()
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  return (
    <>
      <div className="toolbar">
        <input className="input" placeholder="Buscar por título, arquivo, cliente ou processo…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 320 }} />
        <span className="spacer" />
        <button className="btn btn-primary" onClick={() => setMeta({ process_id: null, client_id: null, categoria: '' })}><Upload size={15} /> Adicionar arquivos</button>
      </div>
      <Card flush>
        {loading && !data ? <Loading /> : !data?.length ? (
          <Empty title="Nenhum documento" icon={<FileText size={22} />} action={<button className="btn btn-primary" onClick={() => setMeta({ process_id: null, client_id: null, categoria: '' })}>Adicionar arquivos</button>} />
        ) : (
          <table className="table">
            <thead><tr><th>Documento</th><th>Vínculo</th><th>Categoria</th><th>Data</th><th></th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id}>
                  <td><div className="cell-title">{d.titulo}</div><div className="cell-sub">{d.arquivo_nome} · {(d.tamanho / 1024).toFixed(0)} KB {d.origem === 'gerado' && <Badge color="teal">gerado</Badge>}</div></td>
                  <td className="small">{d.numero_cnj ? <button className="link mono" onClick={() => go({ page: 'processo', id: d.process_id! })}>{formatCnj(d.numero_cnj)}</button> : null}<div>{d.cliente_nome ?? ''}</div></td>
                  <td>{d.categoria ?? '—'}</td>
                  <td className="small nowrap">{fmtDateTime(d.created_at)}</td>
                  <td className="nowrap">
                    <button className="btn btn-sm" onClick={() => call('documents.open', d.id).catch((e) => toast(e.message, 'error'))}><FolderOpen size={14} /> Abrir</button>{' '}
                    <button className="btn btn-sm btn-ghost" title="Salvar cópia" onClick={async () => { const r = await call('documents.export', d.id); if (r) toast(`Salvo em ${r.arquivo}`, 'success') }}><Download size={14} /></button>
                    <button className="btn btn-sm btn-ghost" title="Editar" onClick={() => setEdit(d)}><Pencil size={14} /></button>
                    <button className="btn btn-sm btn-ghost" title="Excluir" onClick={async () => { await call('documents.delete', d.id); toast('Documento excluído.'); reload() }}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {meta && (
        <Modal title="Adicionar arquivos" onClose={() => setMeta(null)} footer={<><button className="btn" onClick={() => setMeta(null)}>Cancelar</button><button className="btn btn-primary" onClick={importar}>Escolher arquivos…</button></>}>
          <Field label="Processo"><ProcessSelect value={meta.process_id} onChange={(v) => setMeta({ ...meta, process_id: v })} /></Field>
          <Field label="Cliente"><ClientSelect value={meta.client_id} onChange={(v) => setMeta({ ...meta, client_id: v })} /></Field>
          <Field label="Categoria"><input className="input" value={meta.categoria} onChange={(e) => setMeta({ ...meta, categoria: e.target.value })} placeholder="Ex.: Procurações, Provas, Contratos" /></Field>
          <p className="small muted">Os arquivos são copiados para o banco local (limite de 100 MB cada) e passam a fazer parte do backup.</p>
        </Modal>
      )}
      {edit && <EditDoc d={edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </>
  )
}

function EditDoc({ d, onClose, onSaved }: { d: DocumentRec; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ titulo: d.titulo, categoria: d.categoria ?? '', process_id: d.process_id, client_id: d.client_id, observacoes: d.observacoes ?? '' })
  const [err, setErr] = useState<string | null>(null)
  return (
    <Modal title="Editar documento" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={async () => { try { await call('documents.update', d.id, f); onSaved(); onClose() } catch (e: any) { setErr(e.message) } }}>Salvar</button></>}>
      <Field label="Título"><input className="input" value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Field>
      <Field label="Categoria"><input className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /></Field>
      <Field label="Processo"><ProcessSelect value={f.process_id} onChange={(v) => setF({ ...f, process_id: v })} /></Field>
      <Field label="Cliente"><ClientSelect value={f.client_id} onChange={(v) => setF({ ...f, client_id: v })} /></Field>
      <Field label="Observações"><textarea className="textarea" value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
      <ErrorNote error={err} />
    </Modal>
  )
}

function Modelos() {
  const toast = useToast()
  const { data, reload } = useAsync<Template[]>(() => call('templates.list'), [])
  const [edit, setEdit] = useState<Partial<Template> | null>(null)
  const [gen, setGen] = useState<Template | null>(null)
  return (
    <>
      <div className="notice info small"><Info size={15} /> Os modelos incluídos foram escritos para o Juris Desktop e podem ser livremente adaptados. Revise sempre o texto final antes de usar.</div>
      <div className="toolbar"><span className="spacer" /><button className="btn btn-primary" onClick={() => setEdit({ nome: '', categoria: '', conteudo: '' })}><Plus size={15} /> Novo modelo</button></div>
      <div className="grid g3">
        {(data ?? []).map((t) => (
          <Card key={t.id} title={t.nome} actions={t.builtin ? <Badge color="outline">padrão</Badge> : null}>
            <p className="small muted" style={{ minHeight: 40 }}>{t.categoria ?? ''} · {t.conteudo.slice(0, 110).replace(/\n/g, ' ')}…</p>
            <div className="actions" style={{ marginTop: 10 }}>
              <button className="btn btn-sm btn-primary" onClick={() => setGen(t)}><Wand2 size={14} /> Gerar documento</button>
              <button className="btn btn-sm" onClick={() => setEdit(t)}><Pencil size={14} /> Editar</button>
              {!t.builtin && <button className="btn btn-sm btn-ghost" onClick={async () => { await call('templates.delete', t.id); toast('Modelo excluído.'); reload() }}><Trash2 size={14} /></button>}
            </div>
          </Card>
        ))}
      </div>
      {edit && <TemplateEditor t={edit} onClose={() => setEdit(null)} onSaved={reload} />}
      {gen && <Generator t={gen} onClose={() => setGen(null)} />}
    </>
  )
}

function TemplateEditor({ t, onClose, onSaved }: { t: Partial<Template>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ nome: t.nome ?? '', categoria: t.categoria ?? '', conteudo: t.conteudo ?? '' })
  const [err, setErr] = useState<string | null>(null)
  return (
    <Modal wide title={t.id ? 'Editar modelo' : 'Novo modelo'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={async () => { try { await call('templates.save', { id: t.id, ...f }); onSaved(); onClose() } catch (e: any) { setErr(e.message) } }}>Salvar modelo</button></>}>
      <div className="form-grid">
        <Field label="Nome"><input className="input" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Categoria"><input className="input" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /></Field>
      </div>
      <Field label="Conteúdo" hint={<>Campos disponíveis: {PLACEHOLDERS.map((p) => <code key={p.chave} title={p.descricao} style={{ marginRight: 6 }}>{`{{${p.chave}}}`}</code>)}</>}>
        <textarea className="textarea doc-editor" value={f.conteudo} onChange={(e) => setF({ ...f, conteudo: e.target.value })} />
      </Field>
      <ErrorNote error={err} />
    </Modal>
  )
}

function Generator({ t, onClose }: { t: Template; onClose: () => void }) {
  const toast = useToast()
  const { refresh } = useNav()
  const [refs, setRefs] = useState<{ clientId: number | null; processId: number | null }>({ clientId: null, processId: null })
  const [texto, setTexto] = useState<string | null>(null)
  const [faltantes, setFaltantes] = useState<string[]>([])
  const [titulo, setTitulo] = useState(t.nome)
  const [busy, setBusy] = useState(false)
  const preencher = async () => {
    const r = await call('templates.render', t.id, refs)
    setTexto(r.texto)
    setFaltantes(r.faltantes)
  }
  const gerar = async (formato: 'pdf' | 'docx', exportar: boolean) => {
    if (!texto) return
    setBusy(true)
    try {
      const r = await call('documents.generate', { titulo, texto, formato, clientId: refs.clientId, processId: refs.processId, salvarNoSistema: true, exportar })
      toast(`Documento ${formato.toUpperCase()} gerado e salvo em Documentos${r.arquivo ? ` e em ${r.arquivo}` : ''}.`, 'success')
      refresh()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal wide title={`Gerar: ${t.nome}`} onClose={onClose} footer={texto ? <>
      <button className="btn" disabled={busy} onClick={() => gerar('docx', true)}>Gerar DOCX…</button>
      <button className="btn btn-primary" disabled={busy} onClick={() => gerar('pdf', true)}>Gerar PDF…</button>
    </> : <button className="btn btn-primary" onClick={preencher}>Preencher modelo</button>}>
      <div className="form-grid">
        <Field label="Cliente"><ClientSelect value={refs.clientId} onChange={(v) => setRefs({ ...refs, clientId: v })} /></Field>
        <Field label="Processo"><ProcessSelect value={refs.processId} onChange={(v) => setRefs({ ...refs, processId: v })} /></Field>
      </div>
      {texto !== null && (
        <>
          <Field label="Título do documento"><input className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} /></Field>
          {faltantes.length > 0 && <div className="notice warn small">Campos sem dados (marcados entre colchetes): {faltantes.join(', ')}. Complete o cadastro ou edite o texto abaixo.</div>}
          <Field label="Texto (editável antes de gerar)"><textarea className="textarea doc-editor" value={texto} onChange={(e) => setTexto(e.target.value)} /></Field>
          <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={preencher}>Preencher novamente</button>
        </>
      )}
    </Modal>
  )
}
