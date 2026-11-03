// Visão organizada de uma intimação: o que aconteceu, o que fazer, prazos, valores, datas e texto integral legível.
import { Fragment, type ReactNode } from 'react'
import { ListChecks, CalendarClock, Banknote, CalendarDays, PenLine, Scale, Info, Sparkles, FileText } from 'lucide-react'
import { Badge, Modal, Loading } from '../ui'
import { formatBR, useAsync } from '../lib'
import { call } from '../api'
import type { Api } from '../../../main/api'

export type ResumoDados = Awaited<ReturnType<Api['publications.resumo']>>
export type PrazoResumo = ResumoDados['prazos'][number]

const RE_DESTAQUE = /(prazo[^.;,]{0,25}?\d{1,3}\s*(?:\([^)]{1,30}\)\s*)?dias?(?:\s+(?:[úu]teis|corridos))?|R\$\s?\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\b\d{1,2}\/\d{1,2}\/\d{4}\b)/gi

/** Destaca prazos, valores e datas no texto integral (sem HTML injetado). */
function destacar(t: string): ReactNode[] {
  const out: ReactNode[] = []
  let ultimo = 0
  for (const m of t.matchAll(RE_DESTAQUE)) {
    if (m.index! > ultimo) out.push(t.slice(ultimo, m.index))
    out.push(<mark key={m.index} style={{ background: '#fff1b8', padding: '0 2px', borderRadius: 3 }}>{m[0]}</mark>)
    ultimo = m.index! + m[0].length
  }
  out.push(t.slice(ultimo))
  return out
}

function Secao({ icone, titulo, children }: { icone: ReactNode; titulo: string; children: ReactNode }) {
  return (
    <section className="stack" style={{ gap: 6 }} aria-label={titulo}>
      <h3 className="row" style={{ fontSize: 14, gap: 6, margin: 0 }}>
        {icone} {titulo}
      </h3>
      {children}
    </section>
  )
}

export function ResumoIntimacaoView({
  r,
  onCriarPrazo,
  explicacaoIA
}: {
  r: ResumoDados
  onCriarPrazo?: (p: PrazoResumo) => void
  explicacaoIA?: ReactNode
}) {
  const outras = r.providencias.slice(r.prazos.length)
  return (
    <div className="stack" style={{ gap: 14 }} aria-label="Resumo da intimação">
      <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
        <Badge color="blue">{r.tipoAto.rotulo}</Badge>
        <b style={{ fontSize: 15, lineHeight: 1.35 }}>{r.manchete}</b>
      </div>

      <Secao icone={<Info size={15} />} titulo="Em resumo">
        <ul className="small stack" style={{ gap: 4, paddingLeft: 18, margin: 0 }}>
          {r.emResumo.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Secao>

      <Secao icone={<ListChecks size={15} />} titulo="O que você precisa fazer">
        <div className="stack" style={{ gap: 8 }}>
          {r.prazos.map((p, i) => (
            <div key={i} className="card" style={{ padding: '10px 12px', boxShadow: 'none', borderLeft: `4px solid ${p.inicio === 'desta_intimacao' ? 'var(--primary)' : '#d4a72c'}` }}>
              <div className="row wrap" style={{ gap: 8, justifyContent: 'space-between' }}>
                <div className="small">
                  <b>
                    {p.dias} dia{p.dias > 1 ? 's' : ''} {p.contagem === 'uteis' ? 'úteis' : 'corridos'}
                  </b>
                  {p.comum && ' · prazo comum'} {p.destinatario && <>· <b>{p.destinatario}</b></>} — {p.finalidade}
                </div>
                {p.inicio === 'desta_intimacao' ? <Badge color="blue">começa a contar desta intimação</Badge> : <Badge color="amber">ainda não começou</Badge>}
              </div>
              {p.inicio === 'evento_futuro' && <div className="small muted">Começa quando: {p.condicao}.</div>}
              {p.vencimento && (
                <div className="small" style={{ marginTop: 4 }}>
                  <CalendarClock size={13} /> Vencimento <b>sugerido</b>: <b>{formatBR(p.vencimento)}</b>
                  {p.marcoTipo === 'disponibilizacao_dje' && <span className="muted"> (contado da publicação, 1º dia útil após a disponibilização)</span>} — confira antes de confirmar.
                </div>
              )}
              {!p.contagemInformada && <div className="small muted">O texto não diz "úteis" ou "corridos"; foram presumidos dias úteis (CPC, art. 219).</div>}
              {onCriarPrazo && p.inicio === 'desta_intimacao' && (
                <div style={{ marginTop: 6 }}>
                  <button className="btn btn-sm btn-primary" onClick={() => onCriarPrazo(p)}>
                    Revisar e criar este prazo
                  </button>
                </div>
              )}
            </div>
          ))}
          {outras.length > 0 && (
            <ul className="small stack" style={{ gap: 4, paddingLeft: 18, margin: 0 }}>
              {outras.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      </Secao>

      {(r.valores.length > 0 || r.datas.length > 0 || r.assinatura || r.fundamentos.length > 0) && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          {r.valores.length > 0 && (
            <Secao icone={<Banknote size={15} />} titulo="Valores citados">
              {r.valores.map((v, i) => (
                <div key={i} className="small">
                  <b>{v.valor}</b> {v.contexto && <span className="muted">— {v.contexto}</span>}
                </div>
              ))}
            </Secao>
          )}
          {r.datas.length > 0 && (
            <Secao icone={<CalendarDays size={15} />} titulo="Datas citadas">
              {r.datas.map((d, i) => (
                <div key={i} className="small">
                  <b>
                    {formatBR(d.data)}
                    {d.hora ? ` às ${d.hora}` : ''}
                  </b>{' '}
                  <span className="muted">— {d.contexto}</span>
                </div>
              ))}
            </Secao>
          )}
          {r.assinatura && (
            <Secao icone={<PenLine size={15} />} titulo="Quem assinou">
              <div className="small">{r.assinatura}</div>
            </Secao>
          )}
          {r.fundamentos.length > 0 && (
            <Secao icone={<Scale size={15} />} titulo="Fundamentos citados">
              <div className="small">{r.fundamentos.join(' · ')}</div>
            </Secao>
          )}
        </div>
      )}

      {r.quesitos && (
        <details className="small">
          <summary style={{ cursor: 'pointer' }}>Ver os {r.quesitos.total} quesitos do juízo</summary>
          <ol className="stack" style={{ gap: 3, paddingLeft: 18, marginTop: 6 }}>
            {r.quesitos.itens.map((q, i) => (
              <li key={i}>{q.replace(/^\d{1,2}[.)]\s*/, '')}</li>
            ))}
          </ol>
        </details>
      )}

      {explicacaoIA}

      <details>
        <summary className="small" style={{ cursor: 'pointer' }}>
          <FileText size={13} /> Texto integral (organizado em parágrafos, com prazos, valores e datas destacados)
        </summary>
        <div className="card stack" style={{ padding: 14, boxShadow: 'none', gap: 8, maxHeight: 420, overflowY: 'auto', marginTop: 8 }}>
          {r.paragrafos.map((p, i) => (
            <Fragment key={i}>
              {p.tipo === 'item' ? (
                <div className="small" style={{ paddingLeft: 14, borderLeft: '2px solid var(--border)' }}>
                  {destacar(p.texto)}
                </div>
              ) : (
                <p className="small" style={{ margin: 0, lineHeight: 1.55 }}>
                  {destacar(p.texto)}
                </p>
              )}
            </Fragment>
          ))}
        </div>
      </details>

      <div className="small muted">
        {r.avisos.map((a) => (
          <div key={a}>• {a}</div>
        ))}
      </div>
    </div>
  )
}

export function ExplicacaoIA({ texto, modelo }: { texto: string; modelo: string }) {
  return (
    <section className="card" style={{ padding: 12, boxShadow: 'none', background: '#f7f5ff' }} aria-label="Explicação por IA">
      <div className="row small" style={{ gap: 6, marginBottom: 6 }}>
        <Sparkles size={14} /> <b>Explicação por IA</b> <span className="muted">({modelo}) — gerada a partir do texto; confira antes de usar.</span>
      </div>
      <div className="small pre">{texto}</div>
    </section>
  )
}

/** Modal com o resumo organizado de uma movimentação (ex.: intimação do DJEN registrada no processo). */
export function ResumoMovimentacaoModal({ movementId, onClose }: { movementId: number; onClose: () => void }) {
  const { data, error } = useAsync(() => call('movements.resumo', movementId), [movementId])
  return (
    <Modal wide title="Resumo organizado da movimentação" onClose={onClose} footer={<button className="btn" onClick={onClose}>Fechar</button>}>
      {error ? <div className="small">{String(error)}</div> : !data ? <Loading /> : <ResumoIntimacaoView r={data} />}
    </Modal>
  )
}
