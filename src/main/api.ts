// Tabela de comandos expostos à interface via IPC. Cada função executa uma operação real no banco/serviços.
import { app, dialog, shell, net } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs'
import { join, basename, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import type { AppContext } from './context'
import type { Conta } from './conta'
import { AppError, integrityCheck, schemaVersion, get } from './db'
import * as core from './store/core'
import * as pz from './store/prazos'
import * as ex from './store/extras'
import { calcularPrazo, type DeadlineCalcInput } from '../shared/prazos'
import { sugerirPrazos } from '../shared/sugestoes'
import { parseProcessCsv } from '../shared/csv'
import { buildIcs } from '../shared/ics'
import { preencherModelo } from '../shared/modelos'
import { calculoCompleto, monthsRange, SERIES_SGS, type CalculoCompletoInput, type IndexPoint } from '../shared/calculos'
import { formatCnj } from '../shared/cnj'
import { formatBR, dateExtenso, todayLocal } from '../shared/dates'
import { formatDocumento } from '../shared/validators'
import { consultarDatajud, DATAJUD_PUBLIC_KEY_DEFAULT, DATAJUD_KEY_SOURCE, DATAJUD_TERMOS } from './services/datajud'
import { fetchSerieMensal } from './services/bcb'
import { consultarDjen } from './services/djen'
import { createBackup, defaultBackupName, inspectBackup, listBackups, pruneAutoBackups, replaceDatabaseFile } from './services/backup'
import { htmlToPdf, textToDocx, wrapHtml, escapeHtml } from './services/exporter'
import { getSecret, setSecret, hasSecret, secretsAvailable } from './services/secrets'
import { askAssistant, AI_PROVIDERS, type AiProvider } from './services/ai'
import { runAlertCheck, checkDjenMonitor, djenBase, notify, checkEmailMonitor, imapSemTls } from './scheduler'
import { resolveMx } from 'node:dns/promises'
import * as em from './store/email'
import { testarAcesso } from './services/emailMonitor'
import { sugerirServidor, REMETENTES_PADRAO, semCabecalhoEmail } from '../shared/emailIntimacoes'
import * as disc from './store/discovery'
import { pendenciasConferencia } from './store/conferencia'
import { listConnectors } from './connectors/registry'
import { resumirComVencimentos, textoDaMovimentacao, INSTRUCAO_EXPLICAR } from './services/resumo'
import { analisarPasta, type PropostaInterna } from './services/importacaoPasta'
import { aplicarImportacao, type SelecaoImportacao } from './store/importacao'
import { prepararLista, importarListaProcessos, type ItemProposto, type SelecaoLista } from './store/listaProcessos'

/** Última lista de processos colada (lida no processo principal; a tela só envia a seleção). */
let listaColada: ItemProposto[] | null = null
import { homedir } from 'node:os'
import { readdirSync, existsSync } from 'node:fs'

/** Importação da pasta do escritório: uma análise por vez; caminhos absolutos e textos ficam só aqui. */
const importacao: { interna: PropostaInterna | null; cancelar: boolean; emAndamento: boolean } = { interna: null, cancelar: false, emAndamento: false }

/** Pastas candidatas na Área de Trabalho/Documentos com nomes típicos (ex.: "Serviços", "Clientes"). */
function pastasSugeridas(): string[] {
  const bases = [join(homedir(), 'Desktop'), join(homedir(), 'OneDrive', 'Desktop'), join(homedir(), 'Documents'), join(homedir(), 'OneDrive', 'Documentos')]
  const out: string[] = []
  for (const b of bases) {
    if (!existsSync(b)) continue
    try {
      for (const e of readdirSync(b, { withFileTypes: true }))
        if (e.isDirectory() && !e.isSymbolicLink() && /servi[cç]os|clientes|escrit[óo]rio|processos/i.test(e.name)) out.push(join(b, e.name))
    } catch {
      /* sem acesso */
    }
  }
  return out.slice(0, 8)
}
import { runDiscovery, type DiscoveryProgress } from './services/discovery'

/** Varredura de descoberta em andamento (uma por vez). */
let descoberta: { cancelar: boolean; progresso: DiscoveryProgress | null } | null = null

/** Intervalo entre consultas ao DJEN na varredura; reduzido apenas em modo de teste com DJEN simulado. */
function discoveryInterval(ctx: AppContext): number {
  const v = Number(process.env.JURIS_DISCOVERY_INTERVAL_MS)
  return ctx.testMode && process.env.JURIS_DJEN_BASE && Number.isFinite(v) && v >= 0 ? v : 3200
}
import { monitorAtivo, monitorState } from './services/monitor'
import { proximaVerificacao } from '../shared/monitor'
import { log } from './services/logger'
import type { AppInfo } from '../shared/types'

declare const __APP_VERSION__: string

const SETTINGS_WHITELIST = new Set([
  'calendario',
  'notificacoes.ativas',
  'bandeja.fecharParaBandeja',
  'inicializacao.comWindows',
  'backup.automatico',
  'auditoria.diasDesatualizado',
  'datajud.apiKey',
  'djen.ativo',
  'djen.monitorAutomatico',
  'privacidade.logsDetalhados',
  'ia.provedor',
  'ia.modelo',
  'ia.consentimento',
  'onboarding.dicasVistas'
])

const fetchFn = (url: string, init?: RequestInit) => net.fetch(url, init as any)

function datajudKey(ctx: AppContext): string {
  return core.getSetting<string>(ctx.db, 'datajud.apiKey', '') || DATAJUD_PUBLIC_KEY_DEFAULT
}

function datajudAtivo(ctx: AppContext): boolean {
  return core.getSetting<boolean>(ctx.db, 'datajud.ativo', false)
}

function requireDatajud(ctx: AppContext) {
  if (!datajudAtivo(ctx))
    throw new AppError(
      'DATAJUD_DESATIVADO',
      'A consulta à API Pública do DataJud está desativada. Ative em Configurações → Integrações após ler os termos de uso (uso não comercial — Portaria CNJ 374/2026).'
    )
}

async function pickSavePath(ctx: AppContext, defaultName: string, filters: Electron.FileFilter[], testPath?: string): Promise<string | null> {
  if (ctx.testMode && testPath) return testPath
  const r = await dialog.showSaveDialog(ctx.win!, { defaultPath: join(app.getPath('documents'), defaultName), filters })
  return r.canceled || !r.filePath ? null : r.filePath
}

async function pickOpenPaths(ctx: AppContext, filters: Electron.FileFilter[], multi: boolean, testPaths?: string[]): Promise<string[]> {
  if (ctx.testMode && testPaths?.length) return testPaths
  const r = await dialog.showOpenDialog(ctx.win!, { properties: multi ? ['openFile', 'multiSelections'] : ['openFile'], filters })
  return r.canceled ? [] : r.filePaths
}

const MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.odt': 'application/vnd.oasis.opendocument.text'
}

function safeFileName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 120)
}

async function syncProcess(ctx: AppContext, id: number) {
  requireDatajud(ctx)
  const p = core.getProcess(ctx.db, id)
  const r = await consultarDatajud(fetchFn, datajudKey(ctx), p.numero_cnj)
  const applied = core.applySync(ctx.db, id, r)
  log('info', `Sincronização DataJud: status=${r.status} novos=${applied.novos}`)
  return { status: r.status, mensagem: r.mensagem, ...applied, processo: core.getProcess(ctx.db, id) }
}

async function ensureSeries(ctx: AppContext, serie: string, inicio: string, fim: string, online: boolean) {
  const meses = monthsRange(inicio, fim)
  let cached = ex.getIndexSeries(ctx.db, serie, inicio, fim)
  const have = new Set(cached.map((c) => c.mes))
  const missing = meses.filter((m) => !have.has(m))
  let aviso: string | null = null
  if (missing.length && online) {
    try {
      const r = await fetchSerieMensal(fetchFn, serie as keyof typeof SERIES_SGS, missing[0], missing[missing.length - 1])
      ex.saveIndexSeries(ctx.db, serie, r.pontos, r.fonte)
      cached = ex.getIndexSeries(ctx.db, serie, inicio, fim)
    } catch (e) {
      aviso = `Não foi possível obter ${serie} no Banco Central (${(e as Error).message}). Usando apenas o cache local.`
    }
  }
  return { pontos: cached, aviso }
}

function profileData(ctx: AppContext) {
  const p = core.getProfile(ctx.db)
  return {
    'advogado.nome': p?.nome,
    'advogado.oab': p?.oab_numero,
    'advogado.uf': p?.oab_uf,
    'escritorio.nome': p?.escritorio,
    'escritorio.cidade': p?.cidade,
    'data.hoje': formatBR(todayLocal()),
    'data.extenso': dateExtenso(todayLocal())
  }
}

export function createApi(ctx: AppContext, conta: Conta) {
  const db = () => ctx.db

  return {
    // ───────── Aplicativo ─────────
    'app.info': (): AppInfo => ({
      version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0',
      dataDir: ctx.dataDir,
      dbPath: ctx.dbFile,
      testMode: ctx.testMode,
      safeStorage: secretsAvailable(),
      electron: process.versions.electron ?? '',
      sqlite: (get<{ v: string }>(db(), 'SELECT sqlite_version() AS v')?.v ?? '') + ` (esquema v${schemaVersion(db())})`
    }),
    'app.integrity': () => ({ resultado: integrityCheck(db()) }),
    'app.openDataDir': async () => {
      await shell.openPath(ctx.dataDir)
      return true
    },
    'app.openExternal': async (url: string) => {
      if (!/^https:\/\//i.test(url)) throw new AppError('URL_INVALIDA', 'Somente endereços https são permitidos.')
      await shell.openExternal(url)
      return true
    },

    // ───────── Perfil e configurações ─────────
    'profile.get': () => core.getProfile(db()),
    'profile.save': (input: Parameters<typeof core.saveProfile>[1]) => core.saveProfile(db(), input),
    'settings.get': (key: string, fallback: unknown = null) => {
      if (!SETTINGS_WHITELIST.has(key)) throw new AppError('CONFIG_INVALIDA', `Configuração desconhecida: ${key}`)
      return core.getSetting(db(), key, fallback)
    },
    'settings.set': (key: string, value: unknown) => {
      if (!SETTINGS_WHITELIST.has(key)) throw new AppError('CONFIG_INVALIDA', `Configuração desconhecida: ${key}`)
      core.setSetting(db(), key, value)
      core.audit(db(), 'configuracao', null, 'alterada', key)
      if (key === 'inicializacao.comWindows' && !ctx.testMode) app.setLoginItemSettings({ openAtLogin: !!value, args: ['--hidden'] })
      // Ao ativar o monitoramento, a primeira verificação do dia acontece logo em seguida.
      if (key === 'djen.monitorAutomatico' && value) setTimeout(() => checkDjenMonitor(ctx).catch(() => {}), 1000)
      return true
    },

    // ───────── Clientes ─────────
    'clients.list': (f?: Parameters<typeof core.listClients>[1]) => core.listClients(db(), f),
    'clients.get': (id: number) => core.getClient(db(), id),
    'clients.create': (input: Parameters<typeof core.createClient>[1]) => core.createClient(db(), input),
    'clients.update': (id: number, input: Parameters<typeof core.updateClient>[2]) => core.updateClient(db(), id, input),
    'clients.delete': (id: number) => (core.deleteClient(db(), id), true),

    // ───────── Processos e movimentações ─────────
    'processes.list': (f?: Parameters<typeof core.listProcesses>[1]) => core.listProcesses(db(), f),
    'processes.get': (id: number) => core.getProcess(db(), id),
    'processes.create': async (input: Parameters<typeof core.createProcess>[1], opts?: { consultar?: boolean }) => {
      const p = core.createProcess(db(), input)
      if (opts?.consultar && p.sync_status !== 'nao_suportado' && datajudAtivo(ctx)) {
        const s = await syncProcess(ctx, p.id)
        return { processo: s.processo, sync: { status: s.status, mensagem: s.mensagem, novos: s.novos } }
      }
      return { processo: p, sync: null }
    },
    'processes.update': (id: number, input: Parameters<typeof core.updateProcess>[2]) => core.updateProcess(db(), id, input),
    'processes.delete': (id: number) => (core.deleteProcess(db(), id), true),
    'processes.sync': (id: number) => syncProcess(ctx, id),
    'processes.syncAll': async () => {
      requireDatajud(ctx)
      const list = core.listProcesses(db(), { status: 'ativo' }).filter((p) => p.sync_status !== 'nao_suportado')
      const out = { total: list.length, ok: 0, falhas: 0, novos: 0 }
      for (const p of list) {
        const r = await syncProcess(ctx, p.id)
        if (r.status === 'ok') out.ok++
        else out.falhas++
        out.novos += r.novos
      }
      ctx.emit('data-changed')
      return out
    },
    'processes.syncLog': (id: number) => core.listSyncLog(db(), id),
    'processes.importCsv': async (testPath?: string) => {
      const paths = await pickOpenPaths(ctx, [{ name: 'Planilha CSV', extensions: ['csv', 'txt'] }], false, testPath ? [testPath] : undefined)
      if (!paths.length) return null
      const text = readFileSync(paths[0], 'utf8')
      const parsed = parseProcessCsv(text)
      const r = core.importProcesses(db(), parsed.rows)
      return { ...r, invalidos: [...parsed.erros, ...r.invalidos], arquivo: basename(paths[0]) }
    },
    'movements.list': (processId: number) => core.listMovements(db(), processId),
    'movements.add': (processId: number, m: Parameters<typeof core.addMovement>[2]) => core.addMovement(db(), processId, { ...m, fonte: 'manual' }),
    'movements.setAnalyzed': (id: number, v: boolean) => (core.setMovementAnalyzed(db(), id, v), true),
    'movements.delete': (id: number) => (core.deleteMovement(db(), id), true),

    // ───────── Prazos judiciais ─────────
    'deadlines.list': (f?: Parameters<typeof pz.listDeadlines>[1]) => pz.listDeadlines(db(), f),
    'deadlines.get': (id: number) => pz.getDeadline(db(), id),
    'deadlines.history': (id: number) => pz.deadlineHistory(db(), id),
    'deadlines.create': (input: Parameters<typeof pz.createDeadline>[1], opts?: { force?: boolean }) => {
      const d = pz.createDeadline(db(), input, opts)
      runAlertCheck(ctx)
      return d
    },
    'deadlines.update': (id: number, patch: Parameters<typeof pz.updateDeadline>[2]) => {
      const d = pz.updateDeadline(db(), id, patch)
      runAlertCheck(ctx)
      return d
    },
    'deadlines.confirm': (id: number, fonte: string) => pz.confirmDeadline(db(), id, fonte),
    'deadlines.complete': (id: number, evidencia: string, data?: string) => pz.completeDeadline(db(), id, evidencia, data),
    'deadlines.cancel': (id: number, motivo: string) => pz.cancelDeadline(db(), id, motivo),
    'deadlines.reopen': (id: number) => pz.reopenDeadline(db(), id),
    'deadlines.calc': (input: Omit<DeadlineCalcInput, 'calendario'> & { calendario?: Partial<DeadlineCalcInput['calendario']> }) =>
      calcularPrazo({ ...input, calendario: pz.calendarConfig(db(), input.calendario ?? {}) }),
    'deadlines.suggest': (texto: string) => sugerirPrazos(texto),
    'deadlines.pendencias': (limit?: number) => pendenciasConferencia(db(), limit),

    // ───────── Tarefas ─────────
    'tasks.list': (f?: Parameters<typeof pz.listTasks>[1]) => pz.listTasks(db(), f),
    'tasks.create': (input: Parameters<typeof pz.createTask>[1]) => pz.createTask(db(), input),
    'tasks.update': (id: number, input: Parameters<typeof pz.updateTask>[2]) => pz.updateTask(db(), id, input),
    'tasks.delete': (id: number) => (pz.deleteTask(db(), id), true),

    // ───────── Agenda ─────────
    'events.list': (f?: Parameters<typeof pz.listEvents>[1]) => pz.listEvents(db(), f),
    'events.create': (input: Parameters<typeof pz.createEvent>[1]) => pz.createEvent(db(), input),
    'events.update': (id: number, input: Parameters<typeof pz.updateEvent>[2]) => pz.updateEvent(db(), id, input),
    'events.delete': (id: number) => (pz.deleteEvent(db(), id), true),
    'agenda.items': (de: string, ate: string) => pz.agendaItems(db(), de, ate),
    'agenda.exportIcs': async (de: string, ate: string, testPath?: string) => {
      const items = pz.agendaItems(db(), de, ate)
      const ics = buildIcs(
        items.map((i) => ({
          uid: `${i.key}-${i.inicio}@jurisdesktop.local`,
          titulo: i.kind === 'prazo' ? `PRAZO: ${i.titulo}${i.confirmado ? '' : ' (não confirmado)'}` : i.kind === 'tarefa' ? `Tarefa: ${i.titulo}` : i.titulo,
          descricao: i.numero_cnj ? `Processo ${formatCnj(i.numero_cnj)}` : null,
          inicio: i.inicio,
          fim: i.fim,
          diaInteiro: i.dia_inteiro,
          alarmeMin: i.kind === 'prazo' ? 24 * 60 : 60
        }))
      )
      const path = await pickSavePath(ctx, `agenda-juris-${de}-a-${ate}.ics`, [{ name: 'Calendário iCalendar', extensions: ['ics'] }], testPath)
      if (!path) return null
      writeFileSync(path, ics, 'utf8')
      return { arquivo: path, itens: items.length }
    },

    // ───────── Alertas ─────────
    'alerts.list': (f?: Parameters<typeof pz.listAlerts>[1]) => pz.listAlerts(db(), f),
    'alerts.markRead': (id: number) => (pz.markAlertRead(db(), id), ctx.emit('alerts-changed'), true),
    'alerts.markAllRead': () => (pz.markAllAlertsRead(db()), ctx.emit('alerts-changed'), true),
    'alerts.check': () => runAlertCheck(ctx),

    // ───────── Calendário forense ─────────
    'calendar.days': () => pz.listCalendarDays(db()),
    'calendar.addDay': (d: Parameters<typeof pz.addCalendarDay>[1]) => (pz.addCalendarDay(db(), d), true),
    'calendar.deleteDay': (id: number) => (pz.deleteCalendarDay(db(), id), true),
    'calendar.suspensions': () => pz.listSuspensions(db()),
    'calendar.addSuspension': (s: Parameters<typeof pz.addSuspension>[1]) => (pz.addSuspension(db(), s), true),
    'calendar.deleteSuspension': (id: number) => (pz.deleteSuspension(db(), id), true),
    'calendar.config': () => pz.calendarConfig(db()),

    // ───────── Documentos e modelos ─────────
    'documents.list': (f?: Parameters<typeof ex.listDocuments>[1]) => ex.listDocuments(db(), f),
    'documents.import': async (meta: Parameters<typeof ex.addDocument>[1], testPaths?: string[]) => {
      const paths = await pickOpenPaths(ctx, [{ name: 'Documentos', extensions: ['pdf', 'doc', 'docx', 'odt', 'txt', 'jpg', 'jpeg', 'png', 'xlsx'] }, { name: 'Todos', extensions: ['*'] }], true, testPaths)
      const out = { importados: 0, duplicados: [] as string[] }
      for (const p of paths) {
        if (statSync(p).size > ex.MAX_DOC_BYTES) throw new AppError('ARQUIVO_GRANDE', `${basename(p)} excede 100 MB.`)
        const data = readFileSync(p)
        const sha = createHash('sha256').update(data).digest('hex')
        const dups = ex.findDocumentsBySha(db(), sha)
        if (dups.length) out.duplicados.push(`${basename(p)} (já cadastrado como "${dups[0].titulo}")`)
        ex.addDocument(db(), { ...meta, titulo: paths.length === 1 ? meta.titulo : null }, { nome: basename(p), data, mime: MIME[extname(p).toLowerCase()] ?? null })
        out.importados++
      }
      return out
    },
    'documents.update': (id: number, meta: Parameters<typeof ex.updateDocument>[2]) => ex.updateDocument(db(), id, meta),
    'documents.delete': (id: number) => (ex.deleteDocument(db(), id), true),
    'documents.open': async (id: number) => {
      const d = ex.getDocument(db(), id)
      const dir = join(tmpdir(), 'juris-desktop-docs')
      mkdirSync(dir, { recursive: true })
      const file = join(dir, `${id}-${safeFileName(d.arquivo_nome)}`)
      writeFileSync(file, ex.getDocumentData(db(), id))
      const err = await shell.openPath(file)
      if (err) throw new AppError('ABRIR_FALHOU', `Não foi possível abrir: ${err}`)
      return { arquivo: file }
    },
    'documents.export': async (id: number, testPath?: string) => {
      const d = ex.getDocument(db(), id)
      const path = await pickSavePath(ctx, safeFileName(d.arquivo_nome), [{ name: 'Arquivo', extensions: [extname(d.arquivo_nome).slice(1) || '*'] }], testPath)
      if (!path) return null
      writeFileSync(path, ex.getDocumentData(db(), id))
      return { arquivo: path }
    },
    'templates.list': () => ex.listTemplates(db()),
    'templates.save': (t: Parameters<typeof ex.saveTemplate>[1]) => ex.saveTemplate(db(), t),
    'templates.delete': (id: number) => (ex.deleteTemplate(db(), id), true),
    'templates.render': (templateId: number, refs: { clientId?: number | null; processId?: number | null }) => {
      const t = ex.getTemplate(db(), templateId)
      const dados: Record<string, string | null | undefined> = { ...profileData(ctx) }
      if (refs.processId) {
        const p = core.getProcess(db(), refs.processId)
        Object.assign(dados, {
          'processo.numero': formatCnj(p.numero_cnj),
          'processo.tribunal': p.tribunal,
          'processo.orgao': p.orgao_julgador,
          'processo.parte_contraria': p.parte_contraria,
          'processo.classe': p.classe
        })
        if (!refs.clientId && p.client_id) refs.clientId = p.client_id
      }
      if (refs.clientId) {
        const c = core.getClient(db(), refs.clientId)
        Object.assign(dados, {
          'cliente.nome': c.nome,
          'cliente.documento': formatDocumento(c.documento),
          'cliente.endereco': c.endereco,
          'cliente.email': c.email,
          'cliente.telefone': c.telefone
        })
      }
      return preencherModelo(t.conteudo, dados)
    },
    'documents.generate': async (g: { titulo: string; texto: string; formato: 'pdf' | 'docx'; clientId?: number | null; processId?: number | null; salvarNoSistema: boolean; exportar: boolean; testPath?: string }) => {
      const titulo = (g.titulo ?? '').trim() || 'Documento'
      const buf =
        g.formato === 'pdf'
          ? await htmlToPdf(wrapHtml(titulo, `<pre class="doc">${escapeHtml(g.texto)}</pre>`))
          : await textToDocx(titulo, g.texto)
      const nome = `${safeFileName(titulo)}.${g.formato}`
      let doc = null
      if (g.salvarNoSistema)
        doc = ex.addDocument(db(), { titulo, categoria: 'Gerado por modelo', client_id: g.clientId ?? null, process_id: g.processId ?? null, origem: 'gerado' }, { nome, data: buf, mime: MIME['.' + g.formato] })
      let arquivo: string | null = null
      if (g.exportar) {
        arquivo = await pickSavePath(ctx, nome, [{ name: g.formato.toUpperCase(), extensions: [g.formato] }], g.testPath)
        if (arquivo) writeFileSync(arquivo, buf)
      }
      return { documento: doc, arquivo, tamanho: buf.length }
    },

    // ───────── Cálculos ─────────
    'indices.series': () => Object.entries(SERIES_SGS).map(([id, s]) => ({ id, ...s })),
    'indices.coverage': () => ex.indexCoverage(db()),
    'indices.get': (serie: string, de: string, ate: string) => ex.getIndexSeries(db(), serie, de, ate),
    'indices.update': async (serie: string, de: string, ate: string) => {
      const r = await fetchSerieMensal(fetchFn, serie as keyof typeof SERIES_SGS, de, ate)
      ex.saveIndexSeries(db(), serie, r.pontos, r.fonte)
      return { meses: r.pontos.length, fonte: r.fonte, url: r.url }
    },
    'indices.saveManual': (serie: string, pontos: IndexPoint[]) => {
      ex.saveIndexSeries(db(), serie, pontos, 'Informado manualmente pelo usuário')
      return true
    },
    'calc.completo': async (input: CalculoCompletoInput & { serie?: string | null; buscarOnline?: boolean }) => {
      let aviso: string | null = null
      let fonte: string | null = null
      if (input.correcao && input.serie) {
        const r = await ensureSeries(ctx, input.serie, input.correcao.mesInicial, input.correcao.mesFinal, input.buscarOnline !== false)
        aviso = r.aviso
        input.correcao.serie = r.pontos
        fonte = [...new Set(r.pontos.map((p) => `${p.fonte} (obtido em ${formatBR(p.obtido_em)})`))].join('; ')
      }
      const resultado = calculoCompleto(input)
      return { resultado, fonte, aviso }
    },
    'calc.exportPdf': async (titulo: string, html: string, testPath?: string) => {
      const buf = await htmlToPdf(wrapHtml(titulo, html))
      const path = await pickSavePath(ctx, `${safeFileName(titulo)}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }], testPath)
      if (!path) return null
      writeFileSync(path, buf)
      return { arquivo: path }
    },

    // ───────── Publicações (DJEN) ─────────
    'publications.list': (f?: Parameters<typeof ex.listPublications>[1]) => ex.listPublications(db(), f),
    'publications.sync': async (de: string, ate: string) => {
      const p = core.getProfile(db())
      if (!p) throw new AppError('SEM_PERFIL', 'Cadastre a OAB no perfil.')
      const r = await consultarDjen(fetchFn, { numeroOab: p.oab_numero.replace(/\D/g, ''), ufOab: p.oab_uf, de, ate }, 10, djenBase(ctx))
      const saved = r.itens.length ? ex.upsertPublications(db(), r.itens) : { novas: 0, vinculadas: 0, novasIds: [] as number[] }
      for (const id of saved.novasIds) ex.registrarPublicacaoNoProcesso(db(), ex.getPublication(db(), id))
      core.setSetting(db(), 'djen.ultimaConsulta', { at: new Date().toISOString(), de, ate, status: r.status, mensagem: r.mensagem })
      core.audit(db(), 'publicacoes', null, 'consulta DJEN', `${de} a ${ate}: ${r.status}, ${saved.novas} nova(s)`)
      return { ...r, itens: undefined, recebidas: r.itens.length, novas: saved.novas, vinculadas: saved.vinculadas }
    },
    // ───────── Descoberta de processos pela OAB ─────────
    'discovery.connectors': () => listConnectors(db()),
    'discovery.status': () => ({
      ativa: !!descoberta,
      progresso: descoberta?.progresso ?? null,
      contagens: disc.discoveredCounts(db()),
      ultima: disc.listRuns(db(), 1)[0] ?? null,
      intervaloMs: discoveryInterval(ctx)
    }),
    'discovery.runs': (limit?: number) => disc.listRuns(db(), limit),
    'discovery.list': (f?: Parameters<typeof disc.listDiscovered>[1]) => disc.listDiscovered(db(), f),
    'discovery.start': (de: string, ate: string, retomarRunId?: number | null) => {
      if (descoberta) throw new AppError('EM_ANDAMENTO', 'Já existe uma varredura em andamento.')
      const estado = { cancelar: false, progresso: null as DiscoveryProgress | null }
      descoberta = estado
      runDiscovery(db(), {
        de,
        ate,
        retomarRunId: retomarRunId ?? null,
        fetchFn,
        base: djenBase(ctx),
        intervaloMs: discoveryInterval(ctx),
        cancelado: () => estado.cancelar,
        onProgress: (p) => {
          estado.progresso = p
          ctx.emit('discovery-progress', p)
        }
      })
        .then((r) => {
          ctx.emit('discovery-done', r)
          ctx.emit('data-changed')
          if (r.novos > 0 && core.getSetting(db(), 'notificacoes.ativas', true))
            notify(ctx, `${r.novos} processo(s) encontrado(s) pela OAB`, `Varredura do DJEN (${formatBR(r.de)} a ${formatBR(r.ate)}). Revise e importe em Descoberta por OAB.`)
        })
        .catch((e) => {
          log('error', 'Falha na descoberta', e)
          ctx.emit('discovery-done', { status: 'falhou', mensagem: (e as Error).message })
        })
        .finally(() => {
          descoberta = null
        })
      return { iniciada: true }
    },
    'discovery.cancel': () => {
      if (descoberta) descoberta.cancelar = true
      return true
    },
    'discovery.import': (ids: number[]) => {
      const r = disc.importDiscovered(db(), ids)
      ctx.emit('data-changed')
      return r
    },
    'discovery.setStatus': (ids: number[], status: 'pendente' | 'ignorado') => (disc.setDiscoveredStatus(db(), ids, status), true),

    'publications.monitorStatus': () => {
      const ativo = monitorAtivo(db())
      const estado = monitorState(db())
      return { ativo, estado, proxima: proximaVerificacao(estado, new Date(), ativo) }
    },
    'publications.monitorRun': async () => {
      const r = await checkDjenMonitor(ctx, true)
      if (!r) throw new AppError('EM_ANDAMENTO', 'Uma verificação do DJEN já está em andamento.')
      return { ...r, alerta: undefined }
    },
    'publications.lastSync': () => core.getSetting(db(), 'djen.ultimaConsulta', null),

    // ───────── Intimações por e-mail (cada advogado cadastra o seu; somente leitura) ─────────
    'email.sugerirServidor': async (email: string) =>
      sugerirServidor(String(email ?? ''), async (d) => (await resolveMx(d)).sort((a, b) => a.priority - b.priority).map((m) => m.exchange)),
    'email.remetentesPadrao': () => REMETENTES_PADRAO,
    'email.contas': () => em.listarContas(db(), conta.usuarioId).map((c) => ({ ...c, temSenha: hasSecret(db(), em.chaveSenha(c.id)) })),
    'email.testar': async (d: em.DadosConta & { senha?: string | null }) => {
      const v = em.validarDados(d)
      const senha = d.senha || (d.id ? getSecret(db(), em.chaveSenha(em.getConta(db(), conta.usuarioId, d.id).id)) : null)
      if (!senha) throw new AppError('SENHA_OBRIGATORIA', 'Informe a senha do e-mail (ou a senha de app).')
      return testarAcesso({ host: v.host, porta: v.porta, usuario: v.usuario, senha, tls: !imapSemTls(ctx) })
    },
    'email.salvarConta': async (d: em.DadosConta & { senha?: string | null }) => {
      if (!secretsAvailable()) throw new AppError('COFRE_INDISPONIVEL', 'A criptografia do Windows não está disponível; a senha não pode ser guardada com segurança.')
      const v = em.validarDados(d)
      const senha = d.senha || (d.id ? getSecret(db(), em.chaveSenha(em.getConta(db(), conta.usuarioId, d.id).id)) : null)
      if (!senha) throw new AppError('SENHA_OBRIGATORIA', 'Informe a senha do e-mail (ou a senha de app).')
      // Só salva depois de confirmar o acesso (login e caixa de entrada em modo leitura).
      const teste = await testarAcesso({ host: v.host, porta: v.porta, usuario: v.usuario, senha, tls: !imapSemTls(ctx) })
      if (!teste.ok) throw new AppError('ACESSO_RECUSADO', teste.mensagem)
      const c = em.salvarConta(db(), conta.usuarioId, d)
      if (d.senha) setSecret(db(), em.chaveSenha(c.id), d.senha)
      ctx.emit('data-changed')
      return { conta: c, teste }
    },
    'email.ativar': (id: number, ativo: boolean) => {
      const c = em.getConta(db(), conta.usuarioId, id)
      return em.salvarConta(db(), conta.usuarioId, { ...c, ativo: !!ativo })
    },
    'email.removerConta': (id: number) => {
      em.removerConta(db(), conta.usuarioId, id)
      ctx.emit('data-changed')
      return true
    },
    'email.verificar': async (id?: number) => {
      const r = await checkEmailMonitor(ctx, conta.usuarioId, { contaId: id, force: true })
      if (!r) throw new AppError('EM_ANDAMENTO', 'Uma verificação de e-mail já está em andamento.')
      ctx.emit('data-changed')
      return r
    },
    'email.mensagens': (id: number) => em.mensagensLidas(db(), conta.usuarioId, id),
    // Resumo organizado (regras, sem IA) e explicação opcional por IA
    'textos.resumir': (texto: string, o?: { data?: string | null; fonte?: string | null; orgao?: string | null; tipo?: string | null }) => {
      if (typeof texto !== 'string' || !texto.trim()) throw new AppError('TEXTO_VAZIO', 'Cole o texto da intimação.')
      return resumirComVencimentos(db(), texto.slice(0, 60000), o ?? {})
    },
    'publications.resumo': (id: number) => {
      const p = ex.getPublication(db(), id)
      return resumirComVencimentos(db(), p.fonte.startsWith('email') ? semCabecalhoEmail(p.texto) : p.texto, { data: p.data_disponibilizacao, fonte: p.fonte, orgao: p.orgao, tipo: p.tipo })
    },
    'movements.resumo': (id: number) => {
      const m = textoDaMovimentacao(db(), id)
      return resumirComVencimentos(db(), `${m.descricao}. ${m.fonte === 'email' ? semCabecalhoEmail(m.complemento ?? '') : m.complemento ?? ''}`, { data: m.data, fonte: m.fonte })
    },
    'publications.explicarIA': async (id: number) => {
      const p = ex.getPublication(db(), id)
      const provedor = core.getSetting<string>(db(), 'ia.provedor', 'nenhum') as AiProvider | 'nenhum'
      if (provedor === 'nenhum') throw new AppError('IA_DESATIVADA', 'A explicação por IA é opcional e não está configurada. O resumo por regras continua disponível.')
      if (!core.getSetting(db(), 'ia.consentimento', false))
        throw new AppError('SEM_CONSENTIMENTO', 'Confirme o consentimento para envio de texto ao provedor de IA em Configurações → Assistente de IA.')
      const key = getSecret(db(), 'ia.apiKey')
      if (!key) throw new AppError('SEM_CHAVE', 'Chave de API do provedor de IA não configurada.')
      core.audit(db(), 'ia', null, 'explicação de intimação', `${provedor}; publicação #${id}; ${p.texto.length} caracteres`)
      return askAssistant(fetchFn, { provedor, apiKey: key, modelo: core.getSetting<string | null>(db(), 'ia.modelo', null), pergunta: INSTRUCAO_EXPLICAR, contexto: p.texto })
    },
    // ───────── Importação da pasta do escritório (somente leitura da origem; revisão antes de cadastrar) ─────────
    'importacao.sugerirPastas': () => pastasSugeridas(),
    'importacao.escolherPasta': async () => {
      if (ctx.testMode || !ctx.win) return null
      const r = await dialog.showOpenDialog(ctx.win, { title: 'Escolha a pasta de trabalho do escritório', properties: ['openDirectory'] })
      return r.canceled ? null : r.filePaths[0] ?? null
    },
    'importacao.analisar': async (raiz: string, o?: { lerPdfs?: boolean }) => {
      if (importacao.emAndamento) throw new AppError('EM_ANDAMENTO', 'Já existe uma análise em andamento.')
      if (typeof raiz !== 'string' || !raiz.trim()) throw new AppError('PASTA_INVALIDA', 'Informe a pasta.')
      importacao.cancelar = false
      importacao.emAndamento = true
      try {
        const interna = await analisarPasta(raiz.trim(), {
          lerPdfs: o?.lerPdfs !== false,
          cancelado: () => importacao.cancelar,
          onProgresso: (p) => ctx.emit('importacao-progresso', p)
        })
        importacao.interna = interna
        log('info', `Pasta analisada: ${interna.publica.estatisticas.arquivos} arquivos, ${interna.publica.clientes.length} clientes propostos`)
        return interna.publica
      } catch (e) {
        const m = (e as Error).message
        if (m === 'CANCELADO') throw new AppError('CANCELADO', 'Análise cancelada.')
        if (m === 'PASTA_INVALIDA') throw new AppError('PASTA_INVALIDA', 'Pasta não encontrada ou sem acesso.')
        throw e
      } finally {
        importacao.emAndamento = false
      }
    },
    'importacao.cancelar': () => {
      importacao.cancelar = true
      return true
    },
    'importacao.importar': (sel: SelecaoImportacao) => {
      if (!importacao.interna) throw new AppError('SEM_ANALISE', 'Analise a pasta antes de importar.')
      const r = aplicarImportacao(db(), importacao.interna, sel)
      ctx.emit('data-changed')
      return r
    },
    'processos.lerLista': (texto: string) => {
      if (typeof texto !== 'string' || !texto.trim()) throw new AppError('TEXTO_VAZIO', 'Cole a lista de processos.')
      const r = prepararLista(db(), texto.slice(0, 2_000_000))
      listaColada = r.itens
      return r
    },
    'processos.importarLista': (sel: SelecaoLista[], o?: { criarAudiencias?: boolean }) => {
      if (!listaColada) throw new AppError('SEM_LISTA', 'Leia a lista antes de cadastrar.')
      const r = importarListaProcessos(db(), listaColada, sel, { criarAudiencias: o?.criarAudiencias !== false })
      listaColada = null
      ctx.emit('data-changed')
      return r
    },
    'clients.abrirPasta': async (id: number) => {
      const c = core.getClient(db(), id) as { pasta?: string | null }
      if (!c.pasta) throw new AppError('SEM_PASTA', 'Este cliente não tem pasta vinculada.')
      if (!existsSync(c.pasta)) throw new AppError('PASTA_NAO_ENCONTRADA', 'A pasta vinculada não existe mais neste computador.')
      const erro = await shell.openPath(c.pasta)
      if (erro) throw new AppError('PASTA_NAO_ABRIU', erro)
      return true
    },
    'publications.setStatus': (id: number, s: 'nova' | 'analisada' | 'descartada') => (ex.setPublicationStatus(db(), id, s), true),
    'publications.link': (id: number, processId: number) => (ex.linkPublication(db(), id, processId), true),
    'publications.createProcess': (id: number) => {
      const pub = ex.getPublication(db(), id)
      if (!pub.numero_cnj) throw new AppError('SEM_NUMERO', 'A publicação não informa número de processo.')
      const existing = core.findProcessByNumber(db(), pub.numero_cnj)
      const proc = existing ?? core.createProcess(db(), { numero_cnj: pub.numero_cnj, titulo: pub.tipo ? `${pub.tipo} — ${pub.orgao ?? ''}`.trim() : null, fonte: 'djen' })
      ex.linkPublication(db(), id, proc.id)
      ex.registrarPublicacaoNoProcesso(db(), ex.getPublication(db(), id))
      return core.getProcess(db(), proc.id)
    },

    // ───────── Auditoria e relatórios ─────────
    'audit.routine': () => ex.routineAudit(db()),
    'audit.routinePdf': async (testPath?: string) => {
      const r = ex.routineAudit(db())
      const p = core.getProfile(db())
      const sev: Record<string, string> = { critica: 'Crítica', alta: 'Alta', media: 'Média', baixa: 'Baixa' }
      const rows = r.achados
        .map((a) => `<tr><td class="${a.severidade === 'critica' ? 'crit' : a.severidade === 'alta' ? 'alta' : ''}">${sev[a.severidade]}</td><td>${escapeHtml(a.categoria)}</td><td>${escapeHtml(a.titulo)}</td><td>${escapeHtml(a.detalhe)}</td></tr>`)
        .join('')
      const html = `<h1>Auditoria da Rotina do Escritório</h1>
        <p class="muted">Gerado em ${new Date().toLocaleString('pt-BR')} — OAB ${escapeHtml(p?.oab_numero ?? '')}/${escapeHtml(p?.oab_uf ?? '')} — Juris Desktop</p>
        <div class="box">Críticas: <b>${r.resumo.critica}</b> · Altas: <b>${r.resumo.alta}</b> · Médias: <b>${r.resumo.media}</b> · Baixas: <b>${r.resumo.baixa}</b></div>
        ${r.achados.length ? `<table><thead><tr><th>Severidade</th><th>Categoria</th><th>Pendência</th><th>Detalhe</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>Nenhuma pendência encontrada.</p>'}
        <p class="muted">Relatório baseado exclusivamente nos dados cadastrados neste computador. Não substitui a conferência dos sistemas dos tribunais.</p>`
      const buf = await htmlToPdf(wrapHtml('Auditoria da Rotina', html))
      const path = await pickSavePath(ctx, `auditoria-rotina-${todayLocal()}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }], testPath)
      if (!path) return null
      writeFileSync(path, buf)
      return { arquivo: path }
    },
    'audit.log': (limit?: number) => core.listAudit(db(), limit),

    // ───────── Busca e dashboard ─────────
    'search.global': (q: string) => ex.globalSearch(db(), q),
    'dashboard.get': () => ex.dashboard(db()),

    // ───────── Backup e restauração ─────────
    'backup.create': async (testPath?: string) => {
      const path = await pickSavePath(ctx, defaultBackupName(), [{ name: 'Backup Juris Desktop', extensions: ['jdbackup'] }], testPath)
      if (!path) return null
      const r = createBackup(db(), path)
      core.setSetting(db(), 'ultimoBackup', new Date().toISOString())
      core.audit(db(), 'backup', null, 'criado', basename(path))
      return r
    },
    'backup.auto': () => runAutoBackup(ctx, true),
    'data.exportJson': async (testPath?: string) => {
      const tables = ['profile', 'clients', 'processes', 'movements', 'deadlines', 'deadline_history', 'tasks', 'events', 'documents', 'templates', 'publications', 'calendar_days', 'suspensions', 'index_values', 'audit_log']
      const dump: Record<string, unknown> = { app: 'Juris Desktop', exportadoEm: new Date().toISOString(), observacao: 'Conteúdo dos arquivos não incluído (use o backup .jdbackup para cópia completa).' }
      for (const t of tables) dump[t] = db().prepare(`SELECT * FROM ${t}`).all()
      const path = await pickSavePath(ctx, `juris-dados-${todayLocal()}.json`, [{ name: 'JSON', extensions: ['json'] }], testPath)
      if (!path) return null
      writeFileSync(path, JSON.stringify(dump, null, 2), 'utf8')
      core.audit(db(), 'exportacao', null, 'dados exportados em JSON', basename(path))
      return { arquivo: path }
    },
    'backup.list': () => listBackups(ctx.backupsDir),
    'backup.inspect': async (testPath?: string) => {
      const paths = await pickOpenPaths(ctx, [{ name: 'Backup Juris Desktop', extensions: ['jdbackup', 'db'] }], false, testPath ? [testPath] : undefined)
      if (!paths.length) return null
      return { arquivo: paths[0], ...inspectBackup(paths[0]) }
    },
    'backup.restore': (file: string) => {
      const check = inspectBackup(file)
      if (!check.ok) throw new AppError('BACKUP_INVALIDO', check.motivo ?? 'Backup inválido')
      ctx.db.close()
      let safety = ''
      try {
        safety = replaceDatabaseFile(file, ctx.dbFile, join(ctx.backupsDir, 'seguranca'))
      } finally {
        ctx.reopen()
      }
      ex.seedTemplates(ctx.db)
      core.audit(ctx.db, 'backup', null, 'restaurado', basename(file))
      log('info', 'Banco restaurado a partir de backup')
      ctx.emit('data-changed')
      return { ok: true, copiaDeSeguranca: safety }
    },

    // ───────── Integrações ─────────
    'integrations.status': () => ({
      datajud: {
        ativo: datajudAtivo(ctx),
        termosAceitosEm: core.getSetting<string | null>(db(), 'datajud.termosAceitosEm', null),
        chaveConfigurada: !!datajudKey(ctx),
        chavePadrao: !core.getSetting<string>(db(), 'datajud.apiKey', ''),
        fonteChave: DATAJUD_KEY_SOURCE,
        termos: DATAJUD_TERMOS
      },
      djen: { ultimaConsulta: core.getSetting(db(), 'djen.ultimaConsulta', null) },
      ia: { provedor: core.getSetting<string>(db(), 'ia.provedor', 'nenhum'), chave: hasSecret(db(), 'ia.apiKey'), cofre: secretsAvailable() }
    }),

    'datajud.setAtivo': (ativo: boolean, aceiteTermos: boolean) => {
      if (ativo && !aceiteTermos) throw new AppError('TERMOS', 'É preciso declarar ciência dos termos de uso da API Pública do DataJud.')
      core.setSetting(db(), 'datajud.ativo', !!ativo)
      if (ativo) core.setSetting(db(), 'datajud.termosAceitosEm', new Date().toISOString())
      core.audit(db(), 'integracao', null, ativo ? 'DataJud ativado (termos aceitos)' : 'DataJud desativado')
      return true
    },
    'clients.lookupCnpj': async (cnpj: string) => {
      const d = cnpj.replace(/\D/g, '')
      if (d.length !== 14) throw new AppError('CNPJ_INVALIDO', 'Informe um CNPJ com 14 dígitos.')
      let res: Response
      try {
        res = await net.fetch(`https://brasilapi.com.br/api/cnpj/v1/${d}`, { headers: { Accept: 'application/json' } })
      } catch (e) {
        throw new AppError('SEM_REDE', `Sem acesso à BrasilAPI: ${(e as Error).message}. Preencha manualmente.`)
      }
      if (res.status === 404) throw new AppError('NAO_ENCONTRADO', 'CNPJ não encontrado na base pública consultada.')
      if (!res.ok) throw new AppError('INDISPONIVEL', `Consulta de CNPJ indisponível (HTTP ${res.status}). Preencha manualmente.`)
      const j: any = await res.json()
      const end = [j.logradouro, j.numero, j.complemento, j.bairro, j.municipio && `${j.municipio}/${j.uf ?? ''}`, j.cep && `CEP ${j.cep}`]
        .filter((x) => x && String(x).trim())
        .join(', ')
      return {
        nome: j.razao_social ?? null,
        nomeFantasia: j.nome_fantasia ?? null,
        endereco: end || null,
        telefone: j.ddd_telefone_1 ?? null,
        email: j.email ?? null,
        situacao: j.descricao_situacao_cadastral ?? null,
        fonte: 'BrasilAPI (dados públicos da Receita Federal)'
      }
    },

    // ───────── Assistente de IA (opcional) ─────────
    'ai.providers': () => AI_PROVIDERS,
    'ai.configure': (cfg: { provedor: AiProvider | 'nenhum'; modelo?: string; apiKey?: string | null; consentimento: boolean }) => {
      core.setSetting(db(), 'ia.provedor', cfg.provedor)
      core.setSetting(db(), 'ia.modelo', cfg.modelo ?? null)
      core.setSetting(db(), 'ia.consentimento', !!cfg.consentimento)
      if (cfg.apiKey !== undefined) setSecret(db(), 'ia.apiKey', cfg.apiKey)
      core.audit(db(), 'ia', null, 'configurada', cfg.provedor)
      return true
    },
    'ai.ask': async (req: { pergunta: string; contexto?: string | null }) => {
      const provedor = core.getSetting<string>(db(), 'ia.provedor', 'nenhum') as AiProvider | 'nenhum'
      if (provedor === 'nenhum') throw new AppError('IA_DESATIVADA', 'Nenhum provedor de IA configurado. A IA é opcional; configure em Configurações → Assistente de IA.')
      if (!core.getSetting(db(), 'ia.consentimento', false))
        throw new AppError('SEM_CONSENTIMENTO', 'Confirme o consentimento para envio de texto ao provedor externo em Configurações → Assistente de IA.')
      const key = getSecret(db(), 'ia.apiKey')
      if (!key) throw new AppError('SEM_CHAVE', 'Chave de API do provedor de IA não configurada.')
      const modelo = core.getSetting<string | null>(db(), 'ia.modelo', null)
      core.audit(db(), 'ia', null, 'consulta enviada', `${provedor}; ${req.pergunta.length + (req.contexto?.length ?? 0)} caracteres`)
      return askAssistant(fetchFn, { provedor, apiKey: key, modelo, pergunta: req.pergunta, contexto: req.contexto ?? null })
    },

    // ───────── Somente em modo de teste automatizado ─────────
    'debug.notifications': () => {
      if (!ctx.testMode) throw new AppError('PROIBIDO', 'Disponível apenas em modo de teste.')
      return ctx.notifications
    },
    'debug.alertCheckAt': (isoNow: string) => {
      if (!ctx.testMode) throw new AppError('PROIBIDO', 'Disponível apenas em modo de teste.')
      return runAlertCheck(ctx, new Date(isoNow))
    },

    // ───────── Modo escritório (SaaS): conta, equipe e integrações — sem token na interface ─────────
    ...conta.comandos()
  }
}

export type Api = ReturnType<typeof createApi>

export function runAutoBackup(ctx: AppContext, force = false) {
  if (ctx.bloqueado) return null
  if (!force && !core.getSetting(ctx.db, 'backup.automatico', true)) return null
  const last = core.getSetting<string | null>(ctx.db, 'backup.ultimoAutomatico', null)
  if (!force && last && Date.now() - Date.parse(last) < 24 * 3600 * 1000) return null
  const file = join(ctx.backupsDir, defaultBackupName('auto'))
  const r = createBackup(ctx.db, file)
  pruneAutoBackups(ctx.backupsDir, 7)
  const now = new Date().toISOString()
  core.setSetting(ctx.db, 'backup.ultimoAutomatico', now)
  core.setSetting(ctx.db, 'ultimoBackup', now)
  log('info', 'Backup automático criado')
  return r
}
