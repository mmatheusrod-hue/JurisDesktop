// Serviço local de alertas: verifica prazos, tarefas e compromissos e dispara notificações do Windows.
import { Notification, net } from 'electron'
import { runDjenMonitor, type MonitorRun } from './services/monitor'
import type { AppContext } from './context'
import { all } from './db'
import { buildAlerts, type AlertDeadline, type AlertTask, type AlertEvent } from '../shared/alerts'
import { todayLocal, addDays } from '../shared/dates'
import { formatCnj } from '../shared/cnj'
import { insertAlerts, markAlertsNotified } from './store/prazos'
import { getSetting } from './store/core'
import { contarPendencias } from './store/conferencia'
import { log } from './services/logger'
import { verificarConta, type ResultadoEmail } from './services/emailMonitor'
import { listarContas, chaveSenha } from './store/email'
import { getSecret } from './services/secrets'

export function runAlertCheck(ctx: AppContext, now: Date = new Date()) {
  const db = ctx.db
  const today = todayLocal(now)
  const deadlines = all<AlertDeadline>(
    db,
    `SELECT d.id, d.titulo, p.numero_cnj, d.data_vencimento, d.vencimento_confirmado, d.status
     FROM deadlines d JOIN processes p ON p.id = d.process_id WHERE d.status = 'pendente'`
  ).map((d) => ({ ...d, numero_cnj: formatCnj(d.numero_cnj) }))
  const tasks = all<AlertTask>(db, "SELECT id, titulo, data_limite, status FROM tasks WHERE status IN ('aberta','em_andamento') AND data_limite IS NOT NULL")
  const events = all<AlertEvent>(db, 'SELECT id, titulo, inicio, lembrete_min, dia_inteiro FROM events WHERE substr(inicio,1,10) BETWEEN :a AND :b', {
    a: today,
    b: addDays(today, 1)
  })
  const cands = buildAlerts({ now, today, deadlines, tasks, events })
  // Intimações/movimentações relevantes sem análise: um aviso por dia enquanto houver pendências.
  const pend = contarPendencias(db)
  if (pend > 0)
    cands.push({
      chave: `conferencia:${today}`,
      ref_tipo: 'sistema',
      ref_id: null,
      nivel: 'aviso',
      titulo: `${pend} intimação(ões)/movimentação(ões) aguardando conferência`,
      mensagem: 'Revise as pendências na Central de Prazos: confirme o prazo sugerido ou marque que não gera prazo.'
    })
  const inserted = insertAlerts(db, cands)
  if (!inserted.length) return { novos: 0 }

  const enabled = getSetting(db, 'notificacoes.ativas', true)
  if (enabled) {
    const toNotify = inserted.length > 4
      ? [{ titulo: `${inserted.length} novos alertas no Juris Desktop`, mensagem: inserted.slice(0, 3).map((a) => a.titulo).join(' • ') + ' …', nivel: 'critico' }]
      : inserted.map((a) => ({ titulo: a.titulo, mensagem: a.mensagem, nivel: a.nivel }))
    for (const n of toNotify) notify(ctx, n.titulo, n.mensagem, n.nivel === 'critico')
  }
  markAlertsNotified(db, inserted.map((a) => a.id))
  ctx.emit('alerts-changed', { novos: inserted.length })
  log('info', `Alertas gerados: ${inserted.length}`)
  return { novos: inserted.length }
}

export function notify(ctx: AppContext, title: string, body: string, critical = false) {
  ctx.notifications.push({ at: new Date().toISOString(), title, body })
  if (ctx.notifications.length > 200) ctx.notifications.shift()
  try {
    if (!Notification.isSupported()) return
    const n = new Notification({ title, body, timeoutType: critical ? 'never' : 'default', urgency: critical ? 'critical' : 'normal' })
    n.on('click', () => {
      if (ctx.win) {
        if (ctx.win.isMinimized()) ctx.win.restore()
        ctx.win.show()
        ctx.win.focus()
        ctx.emit('navigate', { page: /publica/i.test(title) ? 'publicacoes' : 'alertas' })
      }
    })
    n.show()
  } catch (e) {
    log('warn', 'Falha ao exibir notificação', e)
  }
}

/** Endereço do DJEN; em modo de teste pode apontar para um servidor simulado (JURIS_DJEN_BASE). */
export function djenBase(ctx: AppContext): string | undefined {
  return ctx.testMode && process.env.JURIS_DJEN_BASE ? process.env.JURIS_DJEN_BASE : undefined
}

let monitorRunning = false

/** Executa o monitoramento do DJEN se estiver ativo e pendente (ou se forçado) e notifica novidades. */
export async function checkDjenMonitor(ctx: AppContext, force = false): Promise<MonitorRun | null> {
  if (monitorRunning) return null
  monitorRunning = true
  try {
    const r = await runDjenMonitor(ctx.db, (url, init) => net.fetch(url, init as any), { force, base: djenBase(ctx) })
    if (r.executado) {
      log('info', `Monitor DJEN: ${r.status}, ${r.novas} nova(s)`)
      if (r.alerta && getSetting(ctx.db, 'notificacoes.ativas', true)) {
        notify(ctx, r.alerta.titulo, r.alerta.mensagem)
        markAlertsNotified(ctx.db, [r.alerta.id])
      }
      ctx.emit('alerts-changed')
      ctx.emit('data-changed')
    }
    return r
  } finally {
    monitorRunning = false
  }
}

export function startDjenMonitor(ctx: AppContext): () => void {
  const tick = () => {
    checkDjenMonitor(ctx).catch((e) => log('error', 'Falha no monitor DJEN', e))
  }
  const first = setTimeout(tick, 20000)
  const interval = setInterval(tick, 15 * 60 * 1000)
  return () => {
    clearTimeout(first)
    clearInterval(interval)
  }
}

export function startScheduler(ctx: AppContext): () => void {
  const tick = () => {
    try {
      runAlertCheck(ctx)
    } catch (e) {
      log('error', 'Falha na verificação de alertas', e)
    }
  }
  const first = setTimeout(tick, 3000)
  const interval = setInterval(tick, 5 * 60 * 1000)
  return () => {
    clearTimeout(first)
    clearInterval(interval)
  }
}

/** Em teste, o servidor IMAP simulado (127.0.0.1) pode ser sem TLS. */
export function imapSemTls(ctx: AppContext): boolean {
  return ctx.testMode && process.env.JURIS_IMAP_SEM_TLS === '1'
}

let emailRunning = false

/** Verifica as caixas de e-mail de intimações ativas do usuário atual (ou só uma, se informada) e notifica avisos novos. */
export async function checkEmailMonitor(ctx: AppContext, dono: string, o: { contaId?: number; force?: boolean } = {}): Promise<ResultadoEmail[] | null> {
  if (emailRunning) return null
  emailRunning = true
  try {
    const db = ctx.db
    const contas = listarContas(db, dono).filter((c) => (o.contaId ? c.id === o.contaId : c.ativo))
    const out: ResultadoEmail[] = []
    for (const c of contas) {
      if (!o.force && c.ultima_verificacao && Date.now() - Date.parse(c.ultima_verificacao) < 10 * 60 * 1000) continue
      const r = await verificarConta(db, c, getSecret(db, chaveSenha(c.id)), { semTls: imapSemTls(ctx) })
      log('info', `E-mail de intimações #${c.id}: ${r.status}, ${r.novas} aviso(s) novo(s)`)
      if (r.alerta && getSetting(ctx.db, 'notificacoes.ativas', true)) {
        notify(ctx, r.alerta.titulo, r.alerta.mensagem)
        markAlertsNotified(ctx.db, [r.alerta.id])
      }
      out.push({ ...r, alerta: undefined })
    }
    if (out.some((r) => r.novas > 0)) {
      ctx.emit('alerts-changed')
      ctx.emit('data-changed')
    }
    return out
  } finally {
    emailRunning = false
  }
}

export function startEmailMonitor(ctx: AppContext, dono: () => string): () => void {
  const tick = () => {
    checkEmailMonitor(ctx, dono()).catch((e) => log('error', 'Falha na verificação de e-mail', e))
  }
  const first = setTimeout(tick, 30000)
  const interval = setInterval(tick, 15 * 60 * 1000)
  return () => {
    clearTimeout(first)
    clearInterval(interval)
  }
}
