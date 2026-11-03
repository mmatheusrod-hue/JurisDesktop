// Verificação das caixas de e-mail de intimações: busca só e-mails dos remetentes da lista, sem marcar como lido,
// e transforma cada aviso com número de processo em publicação (com resumo e pendência de conferência).
import type { DB } from '../db'
import type { AlertRec } from '../../shared/types'
import { abrirImap, criterioBusca, ImapErro, type ImapConfig, type SessaoImap } from './imap'
import { lerMensagem } from './mime'
import { dataImap, remetentePermitido } from '../../shared/emailIntimacoes'
import { addDays, todayLocal } from '../../shared/dates'
import { type EmailConta, mensagemJaLida, processarMensagem, registrarVerificacao } from '../store/email'
import { insertAlerts } from '../store/prazos'
import { audit } from '../store/core'

/** Máximo de e-mails baixados por verificação (os demais ficam para a próxima, sem perder nenhum). */
export const MAX_POR_VERIFICACAO = 150
const MAX_BYTES_MENSAGEM = 3 * 1024 * 1024

export interface ResultadoEmail {
  contaId: number
  email: string
  status: 'ok' | 'erro'
  mensagem: string
  lidos: number
  avisos: number
  novas: number
  vinculadas: number
  movimentacoes: number
  restantes: number
  alerta?: AlertRec | null
}

export type Conector = (cfg: ImapConfig) => Promise<SessaoImap>

export async function verificarConta(
  db: DB,
  conta: EmailConta,
  senha: string | null,
  o: { agora?: Date; conector?: Conector; semTls?: boolean } = {}
): Promise<ResultadoEmail> {
  const agora = o.agora ?? new Date()
  const base: ResultadoEmail = { contaId: conta.id, email: conta.email, status: 'erro', mensagem: '', lidos: 0, avisos: 0, novas: 0, vinculadas: 0, movimentacoes: 0, restantes: 0 }
  if (!senha) {
    const mensagem = 'Senha do e-mail não encontrada neste computador. Edite o e-mail e informe a senha novamente.'
    registrarVerificacao(db, conta.id, { status: 'erro', mensagem, agora })
    return { ...base, mensagem }
  }
  let s: SessaoImap | null = null
  try {
    s = await (o.conector ?? abrirImap)({ host: conta.host, porta: conta.porta, usuario: conta.usuario, senha, tls: o.semTls ? false : true })
    const caixa = await s.examinar('INBOX')
    const mesmaCaixa = !!caixa.uidValidity && caixa.uidValidity === conta.uid_validity
    const ultimoUid = mesmaCaixa ? conta.ultimo_uid : 0
    const desde = dataImap(addDays(todayLocal(agora), -conta.dias_iniciais))
    const uids = (await s.buscarUids(criterioBusca(conta.remetentes, ultimoUid > 0 ? { uidMaiorQue: ultimoUid } : { desde }))).filter((u) => u > ultimoUid)
    const lote = uids.slice(0, MAX_POR_VERIFICACAO)
    const cabs = lote.length ? await s.cabecalhos(lote) : []
    let maiorUid = ultimoUid
    for (const c of cabs.sort((a, b) => a.uid - b.uid)) {
      const cab = lerMensagem(Buffer.concat([c.cabecalho, Buffer.from('\r\n\r\n')]))
      const messageId = cab.messageId ?? `uid:${caixa.uidValidity}:${c.uid}`
      // Confere o remetente de novo aqui (a busca do servidor é por texto) e pula e-mails já lidos.
      if (remetentePermitido(cab.de, conta.remetentes) && !mensagemJaLida(db, conta.id, messageId)) {
        const bruto = await s.mensagem(c.uid, MAX_BYTES_MENSAGEM)
        if (bruto) {
          const m = lerMensagem(bruto)
          const r = processarMensagem(db, conta, c.uid, {
            messageId,
            de: m.de || cab.de,
            assunto: m.assunto || cab.assunto,
            data: m.data ?? cab.data ?? agora.toISOString(),
            texto: m.texto
          })
          base.lidos++
          base.avisos += r.publicacoes
          base.novas += r.novas
          base.vinculadas += r.vinculadas
          base.movimentacoes += r.movimentacoes
        }
      }
      maiorUid = Math.max(maiorUid, c.uid)
    }
    base.restantes = uids.length - lote.length
    // Sem pendências, avança até o fim da caixa (e-mails de outros remetentes nunca são baixados).
    if (!base.restantes && caixa.uidNext) maiorUid = Math.max(maiorUid, caixa.uidNext - 1)
    base.status = 'ok'
    base.mensagem = base.lidos
      ? `${base.lidos} e-mail(s) de tribunais lido(s): ${base.novas} aviso(s) novo(s)${base.vinculadas ? `, ${base.vinculadas} em processos cadastrados` : ''}.${base.restantes ? ` Faltam ${base.restantes}; continuam na próxima verificação.` : ''}`
      : 'Nenhum e-mail novo dos remetentes da lista.'
    registrarVerificacao(db, conta.id, { status: 'ok', mensagem: base.mensagem, uidValidity: caixa.uidValidity, ultimoUid: maiorUid, novas: base.novas, agora })
    if (base.novas > 0) {
      const [a] = insertAlerts(db, [
        {
          chave: `email:${conta.id}:${agora.toISOString()}`,
          ref_tipo: 'publicacao',
          ref_id: null,
          nivel: 'aviso',
          titulo: `${base.novas} intimação(ões)/aviso(s) novo(s) por e-mail`,
          mensagem: `Recebido(s) em ${conta.email}. Veja o resumo em Publicações e confira o prazo na Central de Prazos.${base.vinculadas ? ` ${base.vinculadas} já vinculado(s) a processos cadastrados.` : ''}`
        }
      ])
      base.alerta = a ?? null
    }
    audit(db, 'email', conta.id, 'verificacao', base.mensagem)
    return base
  } catch (e) {
    const mensagem = e instanceof ImapErro ? e.message : `Falha ao ler o e-mail: ${(e as Error).message}`
    registrarVerificacao(db, conta.id, { status: 'erro', mensagem, agora })
    return { ...base, mensagem }
  } finally {
    await s?.sair()
  }
}

/** Só testa o acesso (login e abertura da caixa em modo leitura), sem baixar nenhuma mensagem. */
export async function testarAcesso(cfg: ImapConfig, conector: Conector = abrirImap): Promise<{ ok: boolean; mensagem: string; mensagens?: number }> {
  let s: SessaoImap | null = null
  try {
    s = await conector(cfg)
    const c = await s.examinar('INBOX')
    return { ok: true, mensagem: `Acesso confirmado. Caixa de entrada com ${c.existentes} mensagem(ns); nada foi alterado.`, mensagens: c.existentes }
  } catch (e) {
    return { ok: false, mensagem: e instanceof ImapErro ? e.message : `Falha ao acessar o e-mail: ${(e as Error).message}` }
  } finally {
    await s?.sair()
  }
}
