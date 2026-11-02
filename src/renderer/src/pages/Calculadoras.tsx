import { useState } from 'react'
import { Calculator, FileDown, RefreshCw, Info } from 'lucide-react'
import { call } from '../api'
import { Card, PageHeader, Tabs, Field, ErrorNote, useToast, Badge } from '../ui'
import { useAsync, fmtMoney, fmtNum, todayLocal, formatBR, parseMoney, fmtDateTime } from '../lib'
import type { CalculoCompletoResult } from '../../../shared/calculos'
import type { DeadlineCalcResult } from '../../../shared/prazos'
import { MemoriaTable } from '../forms'

export function Calculadoras() {
  const [tab, setTab] = useState<'atualizacao' | 'prazo' | 'indices'>('atualizacao')
  return (
    <div className="page">
      <PageHeader title="Calculadoras" sub="Cálculos determinísticos com memória de cálculo e fonte dos índices. Nenhum resultado é gerado por IA." />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'atualizacao', label: 'Atualização monetária e juros' }, { id: 'prazo', label: 'Contagem de prazo' }, { id: 'indices', label: 'Índices econômicos' }]} />
      {tab === 'atualizacao' && <Atualizacao />}
      {tab === 'prazo' && <ContagemPrazo />}
      {tab === 'indices' && <Indices />}
    </div>
  )
}

const ym = (iso: string) => iso.slice(0, 7)

function Atualizacao() {
  const toast = useToast()
  const { data: series } = useAsync(() => call('indices.series'), [])
  const hoje = todayLocal()
  const [f, setF] = useState({
    valor: '10.000,00',
    serie: 'IPCA',
    mesInicial: '2025-01',
    mesFinal: ym(hoje),
    deflacao: true,
    juros: true,
    taxa: '1',
    jurosInicio: '2025-01-01',
    jurosFim: hoje,
    multa: '0',
    honorarios: '0',
    online: true
  })
  const [res, setRes] = useState<{ resultado: CalculoCompletoResult; fonte: string | null; aviso: string | null } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: any) => setF((x) => ({ ...x, [k]: v }))
  const valor = parseMoney(f.valor) ?? 0
  const calcular = async () => {
    setErr(null)
    setRes(null)
    try {
      const r = await call('calc.completo', {
        valor,
        serie: f.serie || null,
        buscarOnline: f.online,
        correcao: f.serie ? { valor, mesInicial: f.mesInicial, mesFinal: f.mesFinal, serie: [], considerarDeflacao: f.deflacao } : null,
        juros: f.juros ? { taxaMensal: Number(f.taxa.replace(',', '.')), inicio: f.jurosInicio, fim: f.jurosFim } : null,
        multaPercentual: Number(f.multa.replace(',', '.')) || 0,
        honorariosPercentual: Number(f.honorarios.replace(',', '.')) || 0
      })
      setRes(r)
    } catch (e: any) {
      setErr(e.message)
    }
  }
  const exportar = async () => {
    if (!res) return
    const r = res.resultado
    const linhas = r.correcao?.linhas.map((l) => `<tr><td>${l.mes}</td><td class="num">${fmtNum(l.indice, 4)}%</td><td class="num">${fmtNum(l.fatorMes, 6)}</td><td class="num">${fmtNum(l.fatorAcumulado, 6)}</td></tr>`).join('') ?? ''
    const html = `<h1>Memória de cálculo — atualização monetária</h1>
      <p class="muted">Gerado pelo Juris Desktop em ${new Date().toLocaleString('pt-BR')}. Conferir critérios (índice, termo inicial, juros) com a decisão/contrato aplicável.</p>
      <table><tbody>
        <tr><th>Valor original</th><td class="num">${fmtMoney(r.valorOriginal)}</td></tr>
        <tr><th>Índice</th><td>${f.serie || 'sem correção'} — ${f.mesInicial} a ${f.mesFinal}${f.deflacao ? '' : ' (deflação desconsiderada)'}</td></tr>
        <tr><th>Fonte dos índices</th><td>${res.fonte ?? '—'}</td></tr>
        <tr><th>Fator acumulado</th><td class="num">${r.correcao ? fmtNum(r.correcao.fator, 6) : '1'}</td></tr>
        <tr><th>Valor corrigido</th><td class="num">${fmtMoney(r.valorCorrigido)}</td></tr>
        <tr><th>Juros</th><td class="num">${r.juros ? `${fmtNum(r.juros.percentual, 4)}% (${r.juros.dias} dias, ${f.taxa}% a.m. simples pro rata) = ${fmtMoney(r.juros.valor)}` : '—'}</td></tr>
        <tr><th>Multa</th><td class="num">${fmtMoney(r.multa)}</td></tr>
        <tr><th>Honorários</th><td class="num">${fmtMoney(r.honorarios)}</td></tr>
        <tr><th>Total</th><td class="num"><b>${fmtMoney(r.total)}</b></td></tr>
      </tbody></table>
      ${linhas ? `<h2>Índices mensais aplicados</h2><table><thead><tr><th>Mês</th><th>Variação</th><th>Fator do mês</th><th>Fator acumulado</th></tr></thead><tbody>${linhas}</tbody></table>` : ''}`
    try {
      const out = await call('calc.exportPdf', 'Memória de cálculo', html)
      if (out) toast(`PDF salvo em ${out.arquivo}`, 'success')
    } catch (e: any) {
      toast(e.message, 'error')
    }
  }
  return (
    <div className="grid g2">
      <Card title="Dados do cálculo">
        <div className="form-grid">
          <Field label="Valor original (R$)" htmlFor="c-valor"><input id="c-valor" className="input" value={f.valor} onChange={(e) => set('valor', e.target.value)} /></Field>
          <Field label="Índice de correção" htmlFor="c-serie">
            <select id="c-serie" className="select" value={f.serie} onChange={(e) => set('serie', e.target.value)}>
              <option value="">Sem correção monetária</option>
              {(series ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome} (SGS {s.codigo})</option>)}
            </select>
          </Field>
          {f.serie && (
            <>
              <Field label="Primeiro mês do índice" htmlFor="c-mi" hint="Mês cuja variação é aplicada primeiro"><input id="c-mi" type="month" className="input" value={f.mesInicial} onChange={(e) => set('mesInicial', e.target.value)} /></Field>
              <Field label="Último mês do índice" htmlFor="c-mf"><input id="c-mf" type="month" className="input" value={f.mesFinal} onChange={(e) => set('mesFinal', e.target.value)} /></Field>
              <label className="check full"><input type="checkbox" checked={f.deflacao} onChange={(e) => set('deflacao', e.target.checked)} /> Considerar meses de deflação (variação negativa)</label>
            </>
          )}
          <label className="check full"><input type="checkbox" checked={f.juros} onChange={(e) => set('juros', e.target.checked)} /> Aplicar juros simples (pro rata die, mês de 30 dias)</label>
          {f.juros && (
            <>
              <Field label="Taxa (% ao mês)" htmlFor="c-tx"><input id="c-tx" className="input" value={f.taxa} onChange={(e) => set('taxa', e.target.value)} /></Field>
              <div />
              <Field label="Juros desde" htmlFor="c-ji"><input id="c-ji" type="date" className="input" value={f.jurosInicio} onChange={(e) => set('jurosInicio', e.target.value)} /></Field>
              <Field label="Juros até" htmlFor="c-jf"><input id="c-jf" type="date" className="input" value={f.jurosFim} onChange={(e) => set('jurosFim', e.target.value)} /></Field>
            </>
          )}
          <Field label="Multa (%)" htmlFor="c-mu"><input id="c-mu" className="input" value={f.multa} onChange={(e) => set('multa', e.target.value)} /></Field>
          <Field label="Honorários (%)" htmlFor="c-ho"><input id="c-ho" className="input" value={f.honorarios} onChange={(e) => set('honorarios', e.target.value)} /></Field>
          <label className="check full"><input type="checkbox" checked={f.online} onChange={(e) => set('online', e.target.checked)} /> Buscar índices faltantes no Banco Central (SGS) se houver internet</label>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn btn-primary" onClick={calcular}><Calculator size={15} /> Calcular</button>
        </div>
        <div className="notice info small" style={{ marginTop: 12 }}><Info size={15} /> Critérios jurídicos (índice, termo inicial, taxa de juros — inclusive a regra da Lei 14.905/2024 para juros legais) dependem do título e da decisão aplicável. Confira antes de usar.</div>
        <ErrorNote error={err} />
      </Card>
      <Card title="Resultado" actions={res && <button className="btn btn-sm" onClick={exportar}><FileDown size={14} /> Exportar PDF</button>}>
        {!res ? <p className="muted">Preencha os dados e clique em Calcular.</p> : (
          <div className="stack">
            {res.aviso && <div className="notice warn small">{res.aviso}</div>}
            <dl className="kv">
              <dt>Valor original</dt><dd>{fmtMoney(res.resultado.valorOriginal)}</dd>
              {res.resultado.correcao && <><dt>Fator acumulado</dt><dd>{fmtNum(res.resultado.correcao.fator, 6)} ({res.resultado.correcao.linhas.length} meses)</dd></>}
              <dt>Valor corrigido</dt><dd><b>{fmtMoney(res.resultado.valorCorrigido)}</b></dd>
              {res.resultado.juros && <><dt>Juros</dt><dd>{fmtNum(res.resultado.juros.percentual, 4)}% · {res.resultado.juros.dias} dias · {fmtMoney(res.resultado.juros.valor)}</dd></>}
              <dt>Subtotal</dt><dd>{fmtMoney(res.resultado.subtotal)}</dd>
              <dt>Multa</dt><dd>{fmtMoney(res.resultado.multa)}</dd>
              <dt>Honorários</dt><dd>{fmtMoney(res.resultado.honorarios)}</dd>
              <dt>Total</dt><dd style={{ fontSize: 20, fontWeight: 700 }}>{fmtMoney(res.resultado.total)}</dd>
              <dt>Fonte dos índices</dt><dd className="small">{res.fonte ?? '—'}</dd>
            </dl>
            {res.resultado.correcao && (
              <details>
                <summary className="small" style={{ cursor: 'pointer' }}>Memória mês a mês</summary>
                <div className="memoria">
                  <table className="table">
                    <thead><tr><th>Mês</th><th className="num">Variação</th><th className="num">Fator</th><th className="num">Acumulado</th></tr></thead>
                    <tbody>{res.resultado.correcao.linhas.map((l) => <tr key={l.mes}><td>{l.mes}</td><td className="num">{fmtNum(l.indice, 4)}%{l.aplicado !== l.indice ? ' (0)' : ''}</td><td className="num">{fmtNum(l.fatorMes, 6)}</td><td className="num">{fmtNum(l.fatorAcumulado, 6)}</td></tr>)}</tbody>
                  </table>
                </div>
              </details>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}

function ContagemPrazo() {
  const [f, setF] = useState({ marco: todayLocal(), marcoTipo: 'dia_do_comeco', dias: 15, contagem: 'uteis', emDobro: false, justicaFederal: false, aplicarRecesso: true })
  const [r, setR] = useState<DeadlineCalcResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const calc = async () => {
    setErr(null)
    try {
      setR(await call('deadlines.calc', { marco: f.marco, marcoTipo: f.marcoTipo as any, dias: Number(f.dias), contagem: f.contagem as any, emDobro: f.emDobro, calendario: { justicaFederal: f.justicaFederal, aplicarRecesso: f.aplicarRecesso } }))
    } catch (e: any) {
      setErr(e.message)
    }
  }
  return (
    <div className="grid g2">
      <Card title="Parâmetros">
        <div className="form-grid">
          <Field label="Marco inicial"><input type="date" className="input" value={f.marco} onChange={(e) => setF({ ...f, marco: e.target.value })} /></Field>
          <Field label="Tipo de marco">
            <select className="select" value={f.marcoTipo} onChange={(e) => setF({ ...f, marcoTipo: e.target.value })}>
              <option value="dia_do_comeco">Ciência / dia do começo</option><option value="disponibilizacao_dje">Disponibilização no DJe/DJEN</option>
            </select>
          </Field>
          <Field label="Dias"><input type="number" min={1} className="input" value={f.dias} onChange={(e) => setF({ ...f, dias: Number(e.target.value) })} /></Field>
          <Field label="Contagem">
            <select className="select" value={f.contagem} onChange={(e) => setF({ ...f, contagem: e.target.value })}><option value="uteis">Dias úteis</option><option value="corridos">Dias corridos</option></select>
          </Field>
          <label className="check"><input type="checkbox" checked={f.emDobro} onChange={(e) => setF({ ...f, emDobro: e.target.checked })} /> Prazo em dobro</label>
          <label className="check"><input type="checkbox" checked={f.aplicarRecesso} onChange={(e) => setF({ ...f, aplicarRecesso: e.target.checked })} /> Suspensão 20/12–20/01</label>
          <label className="check"><input type="checkbox" checked={f.justicaFederal} onChange={(e) => setF({ ...f, justicaFederal: e.target.checked })} /> Feriados da Justiça Federal</label>
        </div>
        <div style={{ marginTop: 14 }}><button className="btn btn-primary" onClick={calc}><Calculator size={15} /> Calcular</button></div>
        <p className="small muted" style={{ marginTop: 10 }}>Feriados locais e suspensões cadastrados em Configurações → Calendário forense são considerados automaticamente.</p>
        <ErrorNote error={err} />
      </Card>
      <Card title="Vencimento sugerido">
        {!r ? <p className="muted">Informe os parâmetros e calcule.</p> : (
          <div className="stack">
            <div style={{ fontSize: 26, fontWeight: 700 }}>{formatBR(r.vencimento)}</div>
            <div className="small">{r.regra}</div>
            {r.avisos.map((a, i) => <div key={i} className="notice warn small">{a}</div>)}
            <MemoriaTable memoria={r.memoria} />
          </div>
        )}
      </Card>
    </div>
  )
}

function Indices() {
  const toast = useToast()
  const { data: series } = useAsync(() => call('indices.series'), [])
  const { data: cov, reload } = useAsync(() => call('indices.coverage'), [])
  const [serie, setSerie] = useState('IPCA')
  const [de, setDe] = useState('2020-01')
  const [ate, setAte] = useState(ym(todayLocal()))
  const [manual, setManual] = useState('')
  const [busy, setBusy] = useState(false)
  const atualizar = async () => {
    setBusy(true)
    try {
      const r = await call('indices.update', serie, de, ate)
      toast(`${r.meses} mês(es) de ${serie} atualizados — ${r.fonte}.`, 'success')
      reload()
    } catch (e: any) {
      toast(`Falha ao consultar o Banco Central: ${e.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }
  const salvarManual = async () => {
    const pontos = manual.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const [m, v] = l.split(/[;\t]/)
      return { mes: (m ?? '').trim(), valor: Number((v ?? '').trim().replace(',', '.')) }
    })
    const bad = pontos.filter((p) => !/^\d{4}-\d{2}$/.test(p.mes) || !Number.isFinite(p.valor))
    if (bad.length) return toast(`Linhas inválidas: ${bad.map((b) => b.mes || '?').join(', ')}. Use AAAA-MM;valor`, 'error')
    await call('indices.saveManual', serie, pontos)
    toast(`${pontos.length} valor(es) salvos manualmente.`, 'success')
    setManual('')
    reload()
  }
  return (
    <div className="grid g2">
      <Card title="Índices em cache local" flush>
        {!cov?.length ? <p className="muted" style={{ padding: 16 }}>Nenhum índice armazenado. Atualize a partir do Banco Central (requer internet) ou informe manualmente.</p> : (
          <table className="table">
            <thead><tr><th>Série</th><th>Período</th><th>Meses</th><th>Obtido em</th></tr></thead>
            <tbody>{cov.map((c) => <tr key={c.serie}><td><Badge color="blue">{c.serie}</Badge></td><td>{c.inicio} a {c.fim}</td><td>{c.meses}</td><td className="small">{fmtDateTime(c.obtido_em)}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
      <Card title="Atualizar ou informar índices">
        <div className="form-grid">
          <Field label="Série"><select className="select" value={serie} onChange={(e) => setSerie(e.target.value)}>{(series ?? []).map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</select></Field>
          <div />
          <Field label="De"><input type="month" className="input" value={de} onChange={(e) => setDe(e.target.value)} /></Field>
          <Field label="Até"><input type="month" className="input" value={ate} onChange={(e) => setAte(e.target.value)} /></Field>
        </div>
        <div style={{ marginTop: 12 }}><button className="btn btn-primary" onClick={atualizar} disabled={busy}><RefreshCw size={15} /> {busy ? 'Consultando…' : 'Buscar no Banco Central (SGS)'}</button></div>
        <hr className="sep" style={{ margin: '16px 0' }} />
        <Field label="Inserção manual (uma linha por mês: AAAA-MM;variação%)" hint="Use apenas valores de fonte oficial; a origem fica registrada como “informado manualmente”.">
          <textarea className="textarea mono" value={manual} onChange={(e) => setManual(e.target.value)} placeholder={'2026-01;0,16\n2026-02;0,32'} />
        </Field>
        <div style={{ marginTop: 8 }}><button className="btn" onClick={salvarManual} disabled={!manual.trim()}>Salvar valores manuais</button></div>
      </Card>
    </div>
  )
}
