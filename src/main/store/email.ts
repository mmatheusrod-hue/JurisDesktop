// Contas de e-mail de intimações (cada advogado cadastra a sua) e registro das mensagens já lidas.
// A senha NÃO fica nesta tabela: vai para `secrets`, cifrada pelo cofre do sistema operacional.
import { createHash } from 'node:crypto'
import { type DB, all, get, run, tx, nowIso, AppError } from '../db'
import { upsertPublications, getPublication, registrarPublicacaoNoProcesso } from './extras'
import { audit } from './core'
import { dominioDoEmail, normalizarRemetentes, publicacoesDoEmail, REMETENTES_PADRAO, type MensagemLida } from '../../shared/emailIntimacoes'

export interface EmailConta {
  id: number
  email: string
  host: string
  porta: number
  usuario: string
  dono: string
  ativo: boolean
  remetentes: string[]
  dias_iniciais: number
  uid_validity: string | null
  ultimo_uid: number
  ultima_verificacao: string | null
  ultimo_status: 'ok' | 'erro' | null
  ultima_mensagem: string | null
  total_avisos: number
  created_at: string
  updated_at: string
}

interface Linha extends Omit<EmailConta, 'ativo' | 'remetentes'> {
  ativo: number
  remetentes: string
}

const deLinha = (l: Linha): EmailConta => ({ ...l, ativo: !!l.ativo, remetentes: JSON.parse(l.remetentes) as string[] })

export const chaveSenha = (id: number) => `email.senha.${id}`

export function listarContas(db: DB, dono: string): EmailConta[] {
  return all<Linha>(db, 'SELECT * FROM email_accounts WHERE dono = :dono ORDER BY email', { dono }).map(deLinha)
}

export function getConta(db: DB, dono: string, id: number): EmailConta {
  const l = get<Linha>(db, 'SELECT * FROM email_accounts WHERE id = :id AND dono = :dono', { id, dono })
  if (!l) throw new AppError('NAO_ENCONTRADO', 'E-mail não encontrado.')
  return deLinha(l)
}

export interface DadosConta {
  id?: number
  email: string
  host: string
  porta?: number
  usuario?: string | null
  remetentes?: string[]
  dias_iniciais?: number
  ativo?: boolean
}

export interface DadosValidados {
  id?: number
  email: string
  host: string
  porta: number
  usuario: string
  remetentes: string[]
  dias_iniciais: number
  ativo: boolean
}

export function validarDados(d: DadosConta): DadosValidados {
  const email = d.email.trim().toLowerCase()
  if (!dominioDoEmail(email)) throw new AppError('EMAIL_INVALIDO', 'Informe um e-mail válido.')
  const host = d.host.trim().toLowerCase()
  if (!/^[a-z0-9.-]+$/.test(host) || (!host.includes('.') && host !== 'localhost')) throw new AppError('SERVIDOR_INVALIDO', 'Informe o servidor IMAP (ex.: imap.gmail.com).')
  const porta = Number(d.porta ?? 993)
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) throw new AppError('PORTA_INVALIDA', 'Porta inválida (o padrão é 993).')
  const remetentes = normalizarRemetentes(d.remetentes?.length ? d.remetentes : REMETENTES_PADRAO)
  if (!remetentes.length) throw new AppError('REMETENTES_VAZIO', 'Informe ao menos um remetente (ex.: jus.br).')
  if (remetentes.length > 40) throw new AppError('REMETENTES_DEMAIS', 'No máximo 40 remetentes.')
  const dias = Math.min(365, Math.max(1, Math.round(Number(d.dias_iniciais ?? 30))))
  return { id: d.id, email, host, porta, usuario: (d.usuario ?? '').trim() || email, remetentes, dias_iniciais: dias, ativo: d.ativo ?? true }
}

export function salvarConta(db: DB, dono: string, d: DadosConta): EmailConta {
  const v = validarDados(d)
  const agora = nowIso()
  if (v.id) {
    const atual = getConta(db, dono, v.id)
    // Trocar o servidor, o usuário ou os remetentes recomeça a leitura do zero (sem duplicar: as publicações já gravadas são ignoradas).
    const recomeca = atual.host !== v.host || atual.usuario !== v.usuario || atual.email !== v.email
    run(
      db,
      `UPDATE email_accounts SET email = :email, host = :host, porta = :porta, usuario = :usuario, remetentes = :rem, dias_iniciais = :dias, ativo = :ativo,
         uid_validity = CASE WHEN :rec = 1 THEN NULL ELSE uid_validity END, ultimo_uid = CASE WHEN :rec = 1 THEN 0 ELSE ultimo_uid END, updated_at = :now
       WHERE id = :id AND dono = :dono`,
      { email: v.email, host: v.host, porta: v.porta, usuario: v.usuario, rem: JSON.stringify(v.remetentes), dias: v.dias_iniciais, ativo: v.ativo ? 1 : 0, rec: recomeca ? 1 : 0, now: agora, id: v.id, dono }
    )
    return getConta(db, dono, v.id)
  }
  if (get(db, 'SELECT 1 AS x FROM email_accounts WHERE email = :e AND dono = :d', { e: v.email, d: dono })) throw new AppError('EMAIL_JA_CADASTRADO', 'Este e-mail já está cadastrado.')
  const r = run(
    db,
    `INSERT INTO email_accounts(email, host, porta, usuario, dono, ativo, remetentes, dias_iniciais, created_at, updated_at)
     VALUES (:email,:host,:porta,:usuario,:dono,:ativo,:rem,:dias,:now,:now)`,
    { email: v.email, host: v.host, porta: v.porta, usuario: v.usuario, dono, ativo: v.ativo ? 1 : 0, rem: JSON.stringify(v.remetentes), dias: v.dias_iniciais, now: agora }
  )
  audit(db, 'email', r.id, 'cadastro', `${v.email} (${v.host})`)
  return getConta(db, dono, r.id)
}

export function removerConta(db: DB, dono: string, id: number) {
  const c = getConta(db, dono, id)
  tx(db, () => {
    run(db, 'DELETE FROM email_accounts WHERE id = :id AND dono = :dono', { id, dono })
    run(db, 'DELETE FROM secrets WHERE key = :k', { k: chaveSenha(id) })
  })
  audit(db, 'email', id, 'remocao', c.email)
}

export function registrarVerificacao(
  db: DB,
  id: number,
  r: { status: 'ok' | 'erro'; mensagem: string; uidValidity?: string | null; ultimoUid?: number; novas?: number; agora?: Date }
) {
  run(
    db,
    `UPDATE email_accounts SET ultima_verificacao = :at, ultimo_status = :st, ultima_mensagem = :msg,
       uid_validity = COALESCE(:uv, uid_validity), ultimo_uid = COALESCE(:uid, ultimo_uid), total_avisos = total_avisos + :n WHERE id = :id`,
    { at: (r.agora ?? new Date()).toISOString(), st: r.status, msg: r.mensagem.slice(0, 300), uv: r.uidValidity ?? null, uid: r.ultimoUid ?? null, n: r.novas ?? 0, id }
  )
}

export function mensagemJaLida(db: DB, contaId: number, messageId: string): boolean {
  return !!get(db, 'SELECT 1 AS x FROM email_mensagens WHERE account_id = :c AND message_id = :m', { c: contaId, m: messageId })
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32)

/** Grava as publicações de um e-mail (uma por processo citado) e lança como movimentação nos processos cadastrados. */
export function processarMensagem(db: DB, conta: EmailConta, uid: number, m: MensagemLida): { publicacoes: number; novas: number; vinculadas: number; movimentacoes: number } {
  const itens = publicacoesDoEmail(conta.email, m, hash)
  let res = { novas: 0, vinculadas: 0, novasIds: [] as number[] }
  let movimentacoes = 0
  tx(db, () => {
    if (itens.length) res = upsertPublications(db, itens)
    for (const id of res.novasIds) if (registrarPublicacaoNoProcesso(db, getPublication(db, id))) movimentacoes++
    run(
      db,
      `INSERT OR IGNORE INTO email_mensagens(account_id, message_id, uid, data, remetente, assunto, publicacoes, created_at)
       VALUES (:c,:m,:uid,:data,:de,:as,:n,:now)`,
      { c: conta.id, m: m.messageId, uid, data: m.data, de: m.de.slice(0, 300), as: m.assunto.slice(0, 300), n: itens.length, now: nowIso() }
    )
  })
  return { publicacoes: itens.length, novas: res.novas, vinculadas: res.vinculadas, movimentacoes }
}

export function mensagensLidas(db: DB, dono: string, contaId: number, limite = 50) {
  getConta(db, dono, contaId)
  return all<{ message_id: string; data: string | null; remetente: string | null; assunto: string | null; publicacoes: number; created_at: string }>(
    db,
    'SELECT message_id, data, remetente, assunto, publicacoes, created_at FROM email_mensagens WHERE account_id = :c ORDER BY COALESCE(data, created_at) DESC LIMIT :l',
    { c: contaId, l: limite }
  )
}
