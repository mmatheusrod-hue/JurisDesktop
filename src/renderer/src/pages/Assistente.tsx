import { useState } from 'react'
import { Bot, Send, ShieldAlert, Copy } from 'lucide-react'
import { call } from '../api'
import { Card, PageHeader, Field, ErrorNote, useNav, useToast, Empty, Badge } from '../ui'
import { useAsync } from '../lib'

export function Assistente() {
  const { go } = useNav()
  const toast = useToast()
  const { data: st } = useAsync(() => call('integrations.status'), [])
  const [pergunta, setPergunta] = useState('')
  const [contexto, setContexto] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [resp, setResp] = useState<{ texto: string; modelo: string; tokensEntrada: number; tokensSaida: number; observacao: string | null } | null>(null)
  const configurado = st && st.ia.provedor !== 'nenhum' && st.ia.chave
  const enviar = async () => {
    setErr(null)
    setBusy(true)
    try {
      setResp(await call('ai.ask', { pergunta, contexto: contexto || null }))
    } catch (e: any) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page">
      <PageHeader title="Assistente de IA (opcional)" sub="Apoio à redação e análise. A gestão do escritório funciona integralmente sem IA." />
      {!configurado ? (
        <Card>
          <Empty title="Nenhum provedor de IA configurado" icon={<Bot size={22} />} action={<button className="btn btn-primary" onClick={() => go({ page: 'configuracoes', tab: 'ia' })}>Configurar provedor</button>}>
            Para usar o assistente, informe uma chave de API própria de um provedor (ex.: Anthropic). O uso é cobrado pelo provedor diretamente na sua conta — o Juris Desktop não intermedeia pagamentos nem simula respostas.
          </Empty>
        </Card>
      ) : (
        <div className="grid g2">
          <Card title="Pergunta">
            <div className="notice warn small"><ShieldAlert size={16} /> O texto abaixo será enviado ao provedor <b>{st!.ia.provedor}</b>. Não cole dados sigilosos sem autorização do cliente e sem necessidade. Documentos do sistema nunca são enviados automaticamente.</div>
            <Field label="O que você precisa?" htmlFor="ai-q"><textarea id="ai-q" className="textarea" value={pergunta} onChange={(e) => setPergunta(e.target.value)} placeholder="Ex.: Resuma a decisão abaixo e liste os pontos que podem ser objeto de embargos de declaração." /></Field>
            <Field label="Material de apoio (opcional)" htmlFor="ai-c" hint={`${contexto.length.toLocaleString('pt-BR')} caracteres`}><textarea id="ai-c" className="textarea" style={{ minHeight: 200 }} value={contexto} onChange={(e) => setContexto(e.target.value)} placeholder="Cole aqui o trecho da decisão, intimação ou documento." /></Field>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn btn-primary" onClick={enviar} disabled={busy || !pergunta.trim()}><Send size={15} /> {busy ? 'Consultando…' : 'Enviar ao provedor'}</button>
            </div>
            <ErrorNote error={err} />
          </Card>
          <Card title="Resposta (rascunho para revisão)" actions={resp && <button className="btn btn-sm" onClick={() => { navigator.clipboard.writeText(resp.texto); toast('Copiado.') }}><Copy size={14} /> Copiar</button>}>
            {!resp ? <p className="muted">A resposta aparecerá aqui. Verifique toda citação de lei, súmula ou julgado na fonte oficial.</p> : (
              <div className="stack">
                <div className="row small muted"><Badge color="outline">{resp.modelo}</Badge> {resp.tokensEntrada} tokens de entrada · {resp.tokensSaida} de saída</div>
                {resp.observacao && <div className="notice warn small">{resp.observacao}</div>}
                <div className="pre">{resp.texto}</div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}
