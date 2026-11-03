import { useEffect, useState } from 'react'
import { Calculator, Info } from 'lucide-react'
import { call, ApiError } from './api'
import { Modal, Field, ErrorNote, useToast, Badge } from './ui'
import { useAsync, formatCnj, formatBR, nullIfEmpty, todayLocal, parseMoney } from './lib'
import { UFS } from '../../shared/cnj'
import type { Client, Process, Deadline, Task, AgendaEvent, ProcessStatus } from '../../shared/types'
import type { DeadlineCalcResult } from '../../shared/prazos'

// ───────── Seletores ─────────
export function ProcessSelect({ value, onChange, allowEmpty = true, id }: { value: number | null; onChange: (v: number | null) => void; allowEmpty?: boolean; id?: string }) {
  const { data } = useAsync<Process[]>(() => call('processes.list', {}), [])
  return (
    <select id={id} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      {allowEmpty && <option value="">— Sem processo —</option>}
      {!allowEmpty && <option value="">Selecione o processo…</option>}
      {(data ?? []).map((p) => (
        <option key={p.id} value={p.id}>
          {formatCnj(p.numero_cnj)}{p.titulo ? ` — ${p.titulo}` : ''}{p.cliente_nome ? ` (${p.cliente_nome})` : ''}
        </option>
      ))}
    </select>
  )
}

export function ClientSelect({ value, onChange, id }: { value: number | null; onChange: (v: number | null) => void; id?: string }) {
  const { data } = useAsync<Client[]>(() => call('clients.list', {}), [])
  return (
    <select id={id} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">— Sem cliente —</option>
      {(data ?? []).map((c) => (
        <option key={c.id} value={c.id}>{c.nome}</option>
      ))}
    </select>
  )
}

export const TIPOS_PRAZO: { id: string; label: string; dias?: number }[] = [
  { id: 'contestacao', label: 'Contestação', dias: 15 },
  { id: 'replica', label: 'Réplica', dias: 15 },
  { id: 'manifestacao', label: 'Manifestação', dias: 5 },
  { id: 'apelacao', label: 'Apelação', dias: 15 },
  { id: 'contrarrazoes', label: 'Contrarrazões', dias: 15 },
  { id: 'embargos_declaracao', label: 'Embargos de declaração', dias: 5 },
  { id: 'agravo_instrumento', label: 'Agravo de instrumento', dias: 15 },
  { id: 'recurso', label: 'Recurso (outros)', dias: 15 },
  { id: 'pagamento_523', label: 'Pagamento voluntário (art. 523)', dias: 15 },
  { id: 'impugnacao_525', label: 'Impugnação ao cumprimento (art. 525)', dias: 15 },
  { id: 'prazo_assinalado', label: 'Prazo assinalado pelo juízo' },
  { id: 'outro', label: 'Outro' }
]
export const tipoLabel = (id: string) => TIPOS_PRAZO.find((t) => t.id === id)?.label ?? id

// ───────── Prazo judicial ─────────
export interface DeadlinePrefill {
  process_id?: number | null
  movement_id?: number | null
  titulo?: string
  tipo?: string
  ato_origem?: string | null
  data_ciencia?: string | null
  prazo_dias?: number | null
  contagem?: 'uteis' | 'corridos'
  marcoTipo?: 'dia_do_comeco' | 'disponibilizacao_dje'
}

export function DeadlineForm({ initial, prefill, onClose, onSaved }: { initial?: Deadline; prefill?: DeadlinePrefill; onClose: () => void; onSaved: (d: Deadline) => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    process_id: initial?.process_id ?? prefill?.process_id ?? null,
    movement_id: initial?.movement_id ?? prefill?.movement_id ?? null,
    titulo: initial?.titulo ?? prefill?.titulo ?? '',
    tipo: initial?.tipo ?? prefill?.tipo ?? 'manifestacao',
    ato_origem: initial?.ato_origem ?? prefill?.ato_origem ?? '',
    data_ciencia: initial?.data_ciencia ?? prefill?.data_ciencia ?? '',
    prazo_dias: initial?.prazo_dias ?? prefill?.prazo_dias ?? TIPOS_PRAZO.find((t) => t.id === (prefill?.tipo ?? 'manifestacao'))?.dias ?? 5,
    contagem: (initial?.contagem ?? prefill?.contagem ?? 'uteis') as 'uteis' | 'corridos',
    data_vencimento: initial?.data_vencimento ?? '',
    regra: initial?.regra ?? '',
    memoria: initial?.memoria ?? null as string | null,
    responsavel: initial?.responsavel ?? '',
    prioridade: initial?.prioridade ?? 'normal',
    observacoes: initial?.observacoes ?? ''
  })
  const [calc, setCalc] = useState({ marcoTipo: (prefill?.marcoTipo ?? 'dia_do_comeco') as 'dia_do_comeco' | 'disponibilizacao_dje', emDobro: false, justicaFederal: false, aplicarRecesso: true })
  const [result, setResult] = useState<DeadlineCalcResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [dup, setDup] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))

  const calcular = async () => {
    setErr(null)
    if (!f.data_ciencia) return setErr('Informe a data do marco inicial (ciência/intimação ou disponibilização).')
    try {
      const r = await call('deadlines.calc', {
        marco: f.data_ciencia,
        marcoTipo: calc.marcoTipo,
        dias: Number(f.prazo_dias),
        contagem: f.contagem,
        emDobro: calc.emDobro,
        calendario: { justicaFederal: calc.justicaFederal, aplicarRecesso: calc.aplicarRecesso }
      })
      setResult(r)
    } catch (e: any) {
      setErr(e.message)
    }
  }

  const usarResultado = () => {
    if (!result) return
    setF((x) => ({ ...x, data_vencimento: result.vencimento, regra: result.regra, memoria: JSON.stringify({ marcoTipo: calc.marcoTipo, ...result }) }))
    toast('Vencimento sugerido aplicado. Ele será salvo como NÃO confirmado.', 'info')
  }

  const save = async (force = false) => {
    setErr(null)
    if (!f.process_id) return setErr('Selecione o processo vinculado.')
    if (!f.titulo.trim()) return setErr('Informe o título do prazo.')
    if (!f.data_vencimento) return setErr('Informe ou calcule a data de vencimento.')
    setBusy(true)
    const payload = {
      process_id: f.process_id,
      movement_id: f.movement_id,
      titulo: f.titulo,
      tipo: f.tipo,
      ato_origem: nullIfEmpty(f.ato_origem),
      data_ciencia: nullIfEmpty(f.data_ciencia),
      prazo_dias: f.prazo_dias ? Number(f.prazo_dias) : null,
      contagem: f.contagem,
      data_vencimento: f.data_vencimento,
      regra: nullIfEmpty(f.regra),
      memoria: f.memoria,
      responsavel: nullIfEmpty(f.responsavel),
      prioridade: f.prioridade as 'normal' | 'alta',
      observacoes: nullIfEmpty(f.observacoes)
    }
    try {
      const d = initial ? await call('deadlines.update', initial.id, payload) : await call('deadlines.create', payload, { force })
      toast(initial ? 'Prazo atualizado.' : 'Prazo cadastrado (vencimento não confirmado).', 'success')
      onSaved(d)
      onClose()
    } catch (e: any) {
      if (e instanceof ApiError && e.code === 'DUPLICADO') setDup(e.message)
      else setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  const venceAlterado = initial && f.data_vencimento !== initial.data_vencimento
  return (
    <Modal
      wide
      title={initial ? 'Editar prazo judicial' : 'Novo prazo judicial'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancelar</button>
          {dup && <button className="btn btn-danger" onClick={() => save(true)} disabled={busy}>Criar mesmo assim</button>}
          <button className="btn btn-primary" onClick={() => save(false)} disabled={busy}>Salvar prazo</button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Processo vinculado *" full htmlFor="dl-proc">
          <ProcessSelect id="dl-proc" value={f.process_id} onChange={(v) => set('process_id', v)} allowEmpty={false} />
        </Field>
        <Field label="Tipo de prazo *" htmlFor="dl-tipo">
          <select
            id="dl-tipo"
            className="select"
            value={f.tipo}
            onChange={(e) => {
              const t = TIPOS_PRAZO.find((x) => x.id === e.target.value)
              setF((x) => ({ ...x, tipo: e.target.value, titulo: x.titulo || (t && t.id !== 'outro' ? t.label : ''), prazo_dias: t?.dias ?? x.prazo_dias }))
            }}
          >
            {TIPOS_PRAZO.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Título *" htmlFor="dl-titulo">
          <input id="dl-titulo" className="input" value={f.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder="Ex.: Contestação" />
        </Field>
        <Field label="Ato ou intimação de origem" full hint="Cole o trecho da intimação/publicação ou descreva o ato que abriu o prazo." htmlFor="dl-ato">
          <textarea id="dl-ato" className="textarea" style={{ minHeight: 64 }} value={f.ato_origem ?? ''} onChange={(e) => set('ato_origem', e.target.value)} />
        </Field>
      </div>

      <section className="card" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
        <div className="card-h"><h3 className="row"><Calculator size={16} /> Calcular vencimento sugerido</h3></div>
        <div className="card-b stack">
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
            <Field label="Marco inicial" htmlFor="dl-marco" hint={calc.marcoTipo === 'dia_do_comeco' ? 'Dia do começo (CPC art. 231)' : 'Data de disponibilização'}>
              <input id="dl-marco" type="date" className="input" value={f.data_ciencia ?? ''} onChange={(e) => set('data_ciencia', e.target.value)} />
            </Field>
            <Field label="Tipo de marco" htmlFor="dl-marcotipo">
              <select id="dl-marcotipo" className="select" value={calc.marcoTipo} onChange={(e) => setCalc({ ...calc, marcoTipo: e.target.value as any })}>
                <option value="dia_do_comeco">Ciência / dia do começo</option>
                <option value="disponibilizacao_dje">Disponibilização no DJe/DJEN</option>
              </select>
            </Field>
            <Field label="Prazo (dias)" htmlFor="dl-dias">
              <input id="dl-dias" type="number" min={1} max={365} className="input" value={f.prazo_dias ?? ''} onChange={(e) => set('prazo_dias', e.target.value ? Number(e.target.value) : null)} />
            </Field>
            <Field label="Contagem" htmlFor="dl-contagem">
              <select id="dl-contagem" className="select" value={f.contagem} onChange={(e) => set('contagem', e.target.value)}>
                <option value="uteis">Dias úteis</option>
                <option value="corridos">Dias corridos</option>
              </select>
            </Field>
          </div>
          <div className="row wrap" style={{ gap: 18 }}>
            <label className="check"><input type="checkbox" checked={calc.emDobro} onChange={(e) => setCalc({ ...calc, emDobro: e.target.checked })} /> Prazo em dobro</label>
            <label className="check"><input type="checkbox" checked={calc.aplicarRecesso} onChange={(e) => setCalc({ ...calc, aplicarRecesso: e.target.checked })} /> Suspensão 20/12–20/01</label>
            <label className="check"><input type="checkbox" checked={calc.justicaFederal} onChange={(e) => setCalc({ ...calc, justicaFederal: e.target.checked })} /> Feriados da Justiça Federal</label>
            <span className="spacer" />
            <button className="btn" onClick={calcular}><Calculator size={15} /> Calcular</button>
          </div>
          {result && (
            <div className="stack">
              <div className="notice info">
                <Info size={16} />
                <div style={{ flex: 1 }}>
                  Vencimento sugerido: <b>{formatBR(result.vencimento)}</b>
                  {result.publicacao && <> · publicação em {formatBR(result.publicacao)}</>} · {result.diasConsiderados} dia(s) {f.contagem === 'uteis' ? 'úteis' : 'corridos'}
                  <div className="small">{result.regra}</div>
                </div>
                <button className="btn btn-accent btn-sm" onClick={usarResultado}>Usar este vencimento</button>
              </div>
              {result.avisos.map((a, i) => (
                <div key={i} className="notice warn small">{a}</div>
              ))}
              <details>
                <summary className="small" style={{ cursor: 'pointer' }}>Memória de cálculo ({result.memoria.length} linhas)</summary>
                <MemoriaTable memoria={result.memoria} />
              </details>
            </div>
          )}
        </div>
      </section>

      <div className="form-grid">
        <Field label="Data de vencimento *" htmlFor="dl-venc" hint={venceAlterado ? 'Alterar o vencimento reinicia a confirmação.' : 'Pode ser informada manualmente.'}>
          <input id="dl-venc" type="date" className="input" value={f.data_vencimento} onChange={(e) => set('data_vencimento', e.target.value)} />
        </Field>
        <Field label="Responsável" htmlFor="dl-resp">
          <input id="dl-resp" className="input" value={f.responsavel ?? ''} onChange={(e) => set('responsavel', e.target.value)} placeholder="Quem cumprirá o prazo" />
        </Field>
        <Field label="Calendário e regras aplicáveis" full htmlFor="dl-regra">
          <input id="dl-regra" className="input" value={f.regra ?? ''} onChange={(e) => set('regra', e.target.value)} placeholder="Preenchido pelo cálculo ou descreva a regra (ex.: 15 dias úteis, CPC art. 335)" />
        </Field>
        <Field label="Prioridade" htmlFor="dl-prio">
          <select id="dl-prio" className="select" value={f.prioridade} onChange={(e) => set('prioridade', e.target.value)}>
            <option value="normal">Normal</option>
            <option value="alta">Alta (fatal)</option>
          </select>
        </Field>
        <Field label="Observações" htmlFor="dl-obs">
          <input id="dl-obs" className="input" value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} />
        </Field>
      </div>
      {!initial && <div className="notice warn small"><Info size={15} /> O prazo será salvo como <b>vencimento não confirmado</b>. Após conferir a intimação e o calendário do tribunal, use “Confirmar vencimento” e registre a fonte da conferência.</div>}
      {dup && <div className="notice danger">{dup} Verifique antes de criar outro.</div>}
      <ErrorNote error={err} />
    </Modal>
  )
}

export function MemoriaTable({ memoria }: { memoria: DeadlineCalcResult['memoria'] }) {
  return (
    <div className="memoria" style={{ marginTop: 8 }}>
      <table className="table">
        <thead><tr><th>Data</th><th>Contado</th><th>Observação</th></tr></thead>
        <tbody>
          {memoria.map((m, i) => (
            <tr key={i}>
              <td className="nowrap">{formatBR(m.data)}</td>
              <td>{m.contado ? <Badge color="green">{m.n}º</Badge> : <span className="muted">—</span>}</td>
              <td className="small">{m.observacao ?? ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ───────── Tarefa ─────────
export function TaskForm({ initial, prefill, onClose, onSaved }: { initial?: Task; prefill?: { process_id?: number | null; client_id?: number | null }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    titulo: initial?.titulo ?? '',
    descricao: initial?.descricao ?? '',
    process_id: initial?.process_id ?? prefill?.process_id ?? null,
    client_id: initial?.client_id ?? prefill?.client_id ?? null,
    responsavel: initial?.responsavel ?? '',
    data_limite: initial?.data_limite ?? '',
    prioridade: initial?.prioridade ?? 'normal',
    status: initial?.status ?? 'aberta'
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    try {
      const payload = { ...f, descricao: nullIfEmpty(f.descricao), responsavel: nullIfEmpty(f.responsavel), data_limite: nullIfEmpty(f.data_limite) } as any
      if (initial) await call('tasks.update', initial.id, payload)
      else await call('tasks.create', payload)
      toast('Tarefa salva.', 'success')
      onSaved()
      onClose()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Modal title={initial ? 'Editar tarefa' : 'Nova tarefa'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></>}>
      <div className="notice info small"><Info size={15} /> Tarefas são atividades internas. Prazos processuais devem ser cadastrados na Central de Prazos, com regra e confirmação.</div>
      <div className="form-grid">
        <Field label="Título *" full htmlFor="tk-t"><input id="tk-t" className="input" value={f.titulo} onChange={(e) => set('titulo', e.target.value)} /></Field>
        <Field label="Descrição" full htmlFor="tk-d"><textarea id="tk-d" className="textarea" style={{ minHeight: 60 }} value={f.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} /></Field>
        <Field label="Processo" htmlFor="tk-p"><ProcessSelect id="tk-p" value={f.process_id} onChange={(v) => set('process_id', v)} /></Field>
        <Field label="Cliente" htmlFor="tk-c"><ClientSelect id="tk-c" value={f.client_id} onChange={(v) => set('client_id', v)} /></Field>
        <Field label="Data limite" htmlFor="tk-dl"><input id="tk-dl" type="date" className="input" value={f.data_limite ?? ''} onChange={(e) => set('data_limite', e.target.value)} /></Field>
        <Field label="Responsável" htmlFor="tk-r"><input id="tk-r" className="input" value={f.responsavel ?? ''} onChange={(e) => set('responsavel', e.target.value)} /></Field>
        <Field label="Prioridade" htmlFor="tk-pr">
          <select id="tk-pr" className="select" value={f.prioridade} onChange={(e) => set('prioridade', e.target.value)}>
            <option value="baixa">Baixa</option><option value="normal">Normal</option><option value="alta">Alta</option>
          </select>
        </Field>
        <Field label="Situação" htmlFor="tk-s">
          <select id="tk-s" className="select" value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="aberta">Aberta</option><option value="em_andamento">Em andamento</option><option value="concluida">Concluída</option><option value="cancelada">Cancelada</option>
          </select>
        </Field>
      </div>
      <ErrorNote error={err} />
    </Modal>
  )
}

// ───────── Compromisso ─────────
export function EventForm({ initial, prefill, onClose, onSaved }: { initial?: AgendaEvent; prefill?: { inicio?: string; process_id?: number | null; client_id?: number | null; tipo?: string; titulo?: string; descricao?: string }; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const start = initial?.inicio ?? prefill?.inicio ?? `${todayLocal()}T09:00`
  const [f, setF] = useState({
    titulo: initial?.titulo ?? prefill?.titulo ?? '',
    tipo: initial?.tipo ?? prefill?.tipo ?? 'compromisso',
    data: start.slice(0, 10),
    hora: start.length > 10 ? start.slice(11, 16) : '09:00',
    horaFim: initial?.fim ? initial.fim.slice(11, 16) : '',
    dia_inteiro: !!initial?.dia_inteiro,
    local: initial?.local ?? '',
    process_id: initial?.process_id ?? prefill?.process_id ?? null,
    client_id: initial?.client_id ?? prefill?.client_id ?? null,
    descricao: initial?.descricao ?? prefill?.descricao ?? '',
    lembrete_min: initial?.lembrete_min ?? 60
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    try {
      const inicio = f.dia_inteiro ? f.data : `${f.data}T${f.hora}`
      const fim = !f.dia_inteiro && f.horaFim ? `${f.data}T${f.horaFim}` : null
      const payload = { titulo: f.titulo, tipo: f.tipo as any, inicio, fim, dia_inteiro: f.dia_inteiro ? 1 : 0, local: nullIfEmpty(f.local), process_id: f.process_id, client_id: f.client_id, descricao: nullIfEmpty(f.descricao), lembrete_min: Number(f.lembrete_min) }
      if (initial) await call('events.update', initial.id, payload)
      else await call('events.create', payload)
      toast('Compromisso salvo.', 'success')
      onSaved()
      onClose()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Modal title={initial ? 'Editar compromisso' : 'Novo compromisso'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></>}>
      <div className="form-grid">
        <Field label="Título *" full htmlFor="ev-t"><input id="ev-t" className="input" value={f.titulo} onChange={(e) => set('titulo', e.target.value)} /></Field>
        <Field label="Tipo" htmlFor="ev-tipo">
          <select id="ev-tipo" className="select" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>
            <option value="audiencia">Audiência</option><option value="reuniao">Reunião</option><option value="compromisso">Compromisso</option><option value="outro">Outro</option>
          </select>
        </Field>
        <Field label="Data *" htmlFor="ev-d"><input id="ev-d" type="date" className="input" value={f.data} onChange={(e) => set('data', e.target.value)} /></Field>
        <div className="full row wrap" style={{ gap: 14 }}>
          <label className="check"><input type="checkbox" checked={f.dia_inteiro} onChange={(e) => set('dia_inteiro', e.target.checked)} /> Dia inteiro</label>
          {!f.dia_inteiro && (
            <>
              <label className="row small">Início <input type="time" className="input" style={{ width: 120 }} value={f.hora} onChange={(e) => set('hora', e.target.value)} /></label>
              <label className="row small">Fim <input type="time" className="input" style={{ width: 120 }} value={f.horaFim} onChange={(e) => set('horaFim', e.target.value)} /></label>
            </>
          )}
        </div>
        <Field label="Local / link" full htmlFor="ev-l"><input id="ev-l" className="input" value={f.local ?? ''} onChange={(e) => set('local', e.target.value)} /></Field>
        <Field label="Processo" htmlFor="ev-p"><ProcessSelect id="ev-p" value={f.process_id} onChange={(v) => set('process_id', v)} /></Field>
        <Field label="Cliente" htmlFor="ev-c"><ClientSelect id="ev-c" value={f.client_id} onChange={(v) => set('client_id', v)} /></Field>
        <Field label="Lembrete" htmlFor="ev-lm">
          <select id="ev-lm" className="select" value={f.lembrete_min ?? 60} onChange={(e) => set('lembrete_min', Number(e.target.value))}>
            <option value={15}>15 minutos antes</option><option value={60}>1 hora antes</option><option value={180}>3 horas antes</option><option value={1440}>1 dia antes</option>
          </select>
        </Field>
        <Field label="Descrição" full htmlFor="ev-desc"><textarea id="ev-desc" className="textarea" style={{ minHeight: 60 }} value={f.descricao ?? ''} onChange={(e) => set('descricao', e.target.value)} /></Field>
      </div>
      <ErrorNote error={err} />
    </Modal>
  )
}

// ───────── Cliente ─────────
export function ClientForm({ initial, onClose, onSaved }: { initial?: Client; onClose: () => void; onSaved: (c: Client) => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    tipo: initial?.tipo ?? 'PF',
    nome: initial?.nome ?? '',
    documento: initial?.documento ?? '',
    email: initial?.email ?? '',
    telefone: initial?.telefone ?? '',
    endereco: initial?.endereco ?? '',
    observacoes: initial?.observacoes ?? ''
  })
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    try {
      const payload = { ...f, tipo: f.tipo as 'PF' | 'PJ' }
      const c = initial ? await call('clients.update', initial.id, payload) : await call('clients.create', payload)
      toast('Cliente salvo.', 'success')
      onSaved(c)
      onClose()
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <Modal title={initial ? 'Editar cliente' : 'Novo cliente'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save}>Salvar</button></>}>
      <div className="form-grid">
        <Field label="Tipo" htmlFor="cl-tipo">
          <select id="cl-tipo" className="select" value={f.tipo} onChange={(e) => set('tipo', e.target.value)}>
            <option value="PF">Pessoa física</option><option value="PJ">Pessoa jurídica</option>
          </select>
        </Field>
        <Field label={f.tipo === 'PF' ? 'CPF' : 'CNPJ'} htmlFor="cl-doc" hint="Opcional. Validado pelos dígitos verificadores.">
          <div className="row">
            <input id="cl-doc" className="input" value={f.documento ?? ''} onChange={(e) => set('documento', e.target.value)} />
            {f.tipo === 'PJ' && (f.documento ?? '').replace(/\D/g, '').length === 14 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  try {
                    const r = await call('clients.lookupCnpj', f.documento!)
                    setF((x) => ({ ...x, nome: x.nome || r.nome || '', endereco: x.endereco || r.endereco || '', telefone: x.telefone || r.telefone || '', email: x.email || r.email || '' }))
                    toast(`Dados preenchidos (${r.fonte}${r.situacao ? ` — situação: ${r.situacao}` : ''}). Confira antes de salvar.`, 'success')
                  } catch (e: any) {
                    toast(e.message, 'error')
                  }
                }}
              >
                Buscar CNPJ
              </button>
            )}
          </div>
        </Field>
        <Field label="Nome / razão social *" full htmlFor="cl-nome"><input id="cl-nome" className="input" value={f.nome} onChange={(e) => set('nome', e.target.value)} /></Field>
        <Field label="E-mail" htmlFor="cl-email"><input id="cl-email" className="input" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Telefone" htmlFor="cl-tel"><input id="cl-tel" className="input" value={f.telefone ?? ''} onChange={(e) => set('telefone', e.target.value)} /></Field>
        <Field label="Endereço" full htmlFor="cl-end"><input id="cl-end" className="input" value={f.endereco ?? ''} onChange={(e) => set('endereco', e.target.value)} /></Field>
        <Field label="Observações" full htmlFor="cl-obs"><textarea id="cl-obs" className="textarea" style={{ minHeight: 60 }} value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} /></Field>
      </div>
      <ErrorNote error={err} />
    </Modal>
  )
}

// ───────── Processo ─────────
export function ProcessForm({ initial, prefillClient, onClose, onSaved }: { initial?: Process; prefillClient?: number | null; onClose: () => void; onSaved: (p: Process) => void }) {
  const toast = useToast()
  const [f, setF] = useState({
    numero_cnj: initial ? formatCnj(initial.numero_cnj) : '',
    client_id: initial?.client_id ?? prefillClient ?? null,
    titulo: initial?.titulo ?? '',
    polo: initial?.polo ?? '',
    parte_contraria: initial?.parte_contraria ?? '',
    orgao_julgador: initial?.orgao_julgador ?? '',
    classe: initial?.classe ?? '',
    valor_causa: initial?.valor_causa != null ? String(initial.valor_causa).replace('.', ',') : '',
    status: (initial?.status ?? 'ativo') as ProcessStatus,
    observacoes: initial?.observacoes ?? ''
  })
  const [consultar, setConsultar] = useState(true)
  const { data: integ } = useAsync(() => call('integrations.status'), [])
  const datajudAtivo = !!integ?.datajud.ativo
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const payload = {
        numero_cnj: f.numero_cnj,
        client_id: f.client_id,
        titulo: nullIfEmpty(f.titulo),
        polo: nullIfEmpty(f.polo),
        parte_contraria: nullIfEmpty(f.parte_contraria),
        orgao_julgador: nullIfEmpty(f.orgao_julgador),
        classe: nullIfEmpty(f.classe),
        valor_causa: parseMoney(f.valor_causa),
        status: f.status,
        observacoes: nullIfEmpty(f.observacoes)
      }
      if (initial) {
        const p = await call('processes.update', initial.id, payload)
        toast('Processo atualizado.', 'success')
        onSaved(p)
      } else {
        const r = await call('processes.create', payload, { consultar: consultar && datajudAtivo })
        if (r.sync) toast(`Processo cadastrado. DataJud: ${r.sync.mensagem}`, r.sync.status === 'ok' ? 'success' : 'info')
        else toast('Processo cadastrado.', 'success')
        onSaved(r.processo)
      }
      onClose()
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={initial ? 'Editar processo' : 'Cadastrar processo'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button></>}>
      <div className="form-grid">
        <Field label="Número CNJ *" full htmlFor="pr-num" hint="NNNNNNN-DD.AAAA.J.TR.OOOO — o dígito verificador é conferido automaticamente.">
          <input id="pr-num" className="input mono" value={f.numero_cnj} onChange={(e) => set('numero_cnj', e.target.value)} disabled={!!initial} placeholder="0000000-00.0000.0.00.0000" />
        </Field>
        <Field label="Cliente" htmlFor="pr-cli"><ClientSelect id="pr-cli" value={f.client_id} onChange={(v) => set('client_id', v)} /></Field>
        <Field label="Polo do cliente" htmlFor="pr-polo">
          <select id="pr-polo" className="select" value={f.polo ?? ''} onChange={(e) => set('polo', e.target.value)}>
            <option value="">—</option><option value="ativo">Ativo (autor/exequente)</option><option value="passivo">Passivo (réu/executado)</option><option value="terceiro">Terceiro interessado</option>
          </select>
        </Field>
        <Field label="Título / apelido" full htmlFor="pr-tit"><input id="pr-tit" className="input" value={f.titulo ?? ''} onChange={(e) => set('titulo', e.target.value)} placeholder="Ex.: Indenização — Fulano x Banco" /></Field>
        <Field label="Parte contrária" htmlFor="pr-pc"><input id="pr-pc" className="input" value={f.parte_contraria ?? ''} onChange={(e) => set('parte_contraria', e.target.value)} /></Field>
        <Field label="Órgão julgador / vara" htmlFor="pr-org"><input id="pr-org" className="input" value={f.orgao_julgador ?? ''} onChange={(e) => set('orgao_julgador', e.target.value)} /></Field>
        <Field label="Classe" htmlFor="pr-cl"><input id="pr-cl" className="input" value={f.classe ?? ''} onChange={(e) => set('classe', e.target.value)} /></Field>
        <Field label="Valor da causa" htmlFor="pr-val"><input id="pr-val" className="input" value={f.valor_causa} onChange={(e) => set('valor_causa', e.target.value)} placeholder="R$ 0,00" /></Field>
        <Field label="Situação" htmlFor="pr-st">
          <select id="pr-st" className="select" value={f.status} onChange={(e) => set('status', e.target.value)}>
            <option value="ativo">Ativo</option><option value="suspenso">Suspenso</option><option value="arquivado">Arquivado</option><option value="encerrado">Encerrado</option>
          </select>
        </Field>
        <Field label="Observações" full htmlFor="pr-obs"><textarea id="pr-obs" className="textarea" style={{ minHeight: 60 }} value={f.observacoes ?? ''} onChange={(e) => set('observacoes', e.target.value)} /></Field>
      </div>
      {!initial && datajudAtivo && (
        <label className="check">
          <input type="checkbox" checked={consultar} onChange={(e) => setConsultar(e.target.checked)} />
          <span>Consultar agora a API Pública do DataJud (fonte: CNJ / DataJud) para importar classe, órgão e movimentações. Requer internet; processos em sigilo não são retornados e a resposta pode levar até 1 minuto.</span>
        </label>
      )}
      {!initial && integ && !datajudAtivo && (
        <p className="small muted">A consulta automática ao DataJud está desativada (Configurações → Integrações). O processo será cadastrado apenas com os dados informados.</p>
      )}
      <ErrorNote error={err} />
    </Modal>
  )
}

export { UFS }
export function useProfileData() {
  return useAsync(() => call('profile.get'), [])
}
export function useEffectOnce(fn: () => void) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(fn, [])
}
