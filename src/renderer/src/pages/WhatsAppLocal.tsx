// WhatsApp no modo local: explica onde aparece o QR Code OFICIAL (da Meta) e o que falta para os agentes atenderem.
// Não gera QR: QR de WhatsApp sem o canal oficial seria WhatsApp Web não oficial, proibido pelas regras do projeto e da Meta.
import { MessageCircle, QrCode, CheckCircle2, Circle, Info } from 'lucide-react'
import { Card, PageHeader } from '../ui'

const PASSOS: { titulo: string; quem: string; detalhe: string }[] = [
  {
    titulo: 'Número no app WhatsApp Business',
    quem: 'Você, no celular',
    detalhe: 'O número do escritório precisa estar no aplicativo WhatsApp Business (gratuito), não no WhatsApp comum. A migração mantém as conversas.'
  },
  {
    titulo: 'Conta no Meta Business do escritório',
    quem: 'Você, em business.facebook.com',
    detalhe: 'Crie ou use a conta empresarial do escritório e conclua a verificação da empresa quando a Meta pedir.'
  },
  {
    titulo: 'Aplicativo do escritório na Meta (Embedded Signup)',
    quem: 'Você cria em developers.facebook.com; eu configuro o servidor',
    detalhe: 'O App ID e o ID de configuração não são secretos e podem ser informados. O "App Secret" é secreto: vai direto para o servidor, nunca para o chat nem para o Git.'
  },
  {
    titulo: 'Servidor do escritório com HTTPS',
    quem: 'Decisão sua',
    detalhe: 'Para a Meta entregar as mensagens aos agentes, o servidor precisa de um endereço HTTPS acessível pela internet. Hoje ele roda só neste computador, por segurança, e nada foi exposto.'
  },
  {
    titulo: 'Modo escritório → WhatsApp → "Conectar"',
    quem: 'Você, no Juris Desktop',
    detalhe: 'A janela oficial da Meta abre e mostra o QR Code. Você escaneia com o WhatsApp Business no celular e continua usando o app normalmente (coexistência).'
  }
]

export function WhatsAppLocal() {
  return (
    <div className="page">
      <PageHeader title="WhatsApp e agentes" sub="Atendimento pelos agentes no WhatsApp oficial do escritório." />
      <Card title={<span className="row"><QrCode size={16} /> Onde fica o QR Code</span>}>
        <div className="small stack" style={{ gap: 8 }}>
          <span>
            O QR Code para ligar o WhatsApp aos agentes é <b>o da própria Meta</b>. Ele aparece na janela oficial de cadastro, dentro do modo escritório, e você o confirma no app{' '}
            <b>WhatsApp Business</b> do celular. Este computador está no <b>modo local</b>, por isso o QR ainda não aparece.
          </span>
          <div className="notice info small">
            <Info size={15} />
            <div>
              O Juris Desktop não gera QR de "WhatsApp Web". Essa via não é oficial, pode levar ao bloqueio do número e expõe as conversas dos clientes. Por isso não é usada.
            </div>
          </div>
        </div>
      </Card>
      <Card title={<span className="row"><MessageCircle size={16} /> O que falta para os agentes atenderem</span>}>
        <ol className="stack small" style={{ gap: 10, paddingLeft: 0, listStyle: 'none', margin: 0 }} aria-label="Passos para conectar o WhatsApp">
          {PASSOS.map((p, i) => (
            <li key={p.titulo} className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
              {i === PASSOS.length - 1 ? <Circle size={16} style={{ flex: 'none', marginTop: 2 }} /> : <CheckCircle2 size={16} style={{ flex: 'none', marginTop: 2, opacity: 0.45 }} />}
              <div>
                <b>
                  {i + 1}. {p.titulo}
                </b>{' '}
                <span className="muted">— {p.quem}</span>
                <div>{p.detalhe}</div>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
