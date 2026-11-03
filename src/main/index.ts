import { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, powerMonitor, session, shell, dialog, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { AppContext } from './context'
import { AppError, integrityCheck } from './db'
import { createApi, runAutoBackup } from './api'
import { startScheduler, runAlertCheck, notify, startDjenMonitor, checkDjenMonitor, startEmailMonitor, checkEmailMonitor } from './scheduler'
import { seedTemplates } from './store/extras'
import { markInterruptedRuns } from './store/discovery'
import { getSetting } from './store/core'
import { initLogger, log } from './services/logger'
import { redact } from '../shared/redact'
import { Conta, lerModoConta } from './conta'

const testMode = process.env.JURIS_TEST === '1'
const devUrl = process.env.VITE_DEV_SERVER_URL
const startHidden = process.argv.includes('--hidden')

if (process.env.JURIS_DATA_DIR) app.setPath('userData', process.env.JURIS_DATA_DIR)
app.setAppUserModelId('br.com.jurisdesktop.app')

let ctx: AppContext | null = null
let tray: Tray | null = null
let trayHintShown = false

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.whenReady().then(boot).catch((e) => {
    log('error', 'Falha ao iniciar', e)
    dialog.showErrorBox('Juris Desktop', `Não foi possível iniciar o aplicativo.\n\n${redact((e as Error).message)}`)
    app.quit()
  })
}

function iconPath(): string | undefined {
  const p = join(__dirname, 'icon.png')
  return existsSync(p) ? p : undefined
}

function isTrustedSender(e: IpcMainInvokeEvent): boolean {
  const url = e.senderFrame?.url ?? ''
  if (devUrl && url.startsWith(devUrl)) return true
  return url.startsWith('file://')
}

async function boot() {
  const dataDir = app.getPath('userData')
  initLogger(join(dataDir, 'logs'))
  log('info', `Iniciando Juris Desktop (teste=${testMode})`)
  ctx = new AppContext(dataDir, testMode, { bloqueado: lerModoConta(dataDir) === 'escritorio' })
  const conta = new Conta(ctx)
  await conta.inicializar()

  const integ = integrityCheck(ctx.db)
  if (integ !== 'ok') log('error', `Verificação de integridade do banco: ${integ}`)
  seedTemplates(ctx.db)
  markInterruptedRuns(ctx.db)

  // A interface não precisa de nenhuma permissão do navegador (câmera, microfone, geolocalização...).
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))

  registerIpc(ctx, conta, integ)
  createWindow()
  createTray()
  startScheduler(ctx)
  startDjenMonitor(ctx)
  if (!testMode) startEmailMonitor(ctx, () => conta.usuarioId)
  powerMonitor.on('resume', () => {
    if (!ctx) return
    safe(() => runAlertCheck(ctx!))
    checkDjenMonitor(ctx).catch((e) => log('error', 'Falha no monitor DJEN', e))
    if (!testMode) checkEmailMonitor(ctx, conta.usuarioId).catch((e) => log('error', 'Falha na verificação de e-mail', e))
  })

  if (!testMode) setTimeout(() => safe(() => runAutoBackup(ctx!)), 15000)
}

function safe(fn: () => unknown) {
  try {
    fn()
  } catch (e) {
    log('error', 'Falha em tarefa de fundo', e)
  }
}

function registerIpc(ctx: AppContext, conta: Conta, integ: string) {
  const api = createApi(ctx, conta) as Record<string, (...a: any[]) => unknown>
  ipcMain.handle('juris:call', async (event, method: string, args: unknown[]) => {
    if (!isTrustedSender(event)) return { ok: false, error: { code: 'ORIGEM_NAO_AUTORIZADA', message: 'Origem não autorizada.' } }
    if (typeof method !== 'string' || !Object.prototype.hasOwnProperty.call(api, method))
      return { ok: false, error: { code: 'COMANDO_DESCONHECIDO', message: `Comando desconhecido: ${String(method)}` } }
    // Modo escritório sem login/escritório validado: só os comandos de conta respondem.
    if (ctx.bloqueado && !method.startsWith('conta.'))
      return { ok: false, error: { code: 'NAO_AUTENTICADO', message: 'Entre na conta do escritório para continuar.' } }
    try {
      const data = await api[method](...(Array.isArray(args) ? args : []))
      return { ok: true, data }
    } catch (e) {
      if (e instanceof AppError) return { ok: false, error: { code: e.code, message: e.message, details: e.details ?? null } }
      log('error', `Falha no comando ${method}`, e)
      return { ok: false, error: { code: 'ERRO_INTERNO', message: `Erro interno: ${redact((e as Error).message)}` } }
    }
  })
  ipcMain.handle('juris:startup', () => ({ integridade: integ }))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    backgroundColor: '#f4f5f7',
    title: 'Juris Desktop',
    icon: iconPath(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: true,
      devTools: !app.isPackaged || testMode
    }
  })
  ctx!.win = win
  Menu.setApplicationMenu(null)
  try {
    win.webContents.session.setSpellCheckerLanguages(['pt-BR'])
  } catch {
    /* dicionário indisponível */
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!(devUrl && url.startsWith(devUrl))) e.preventDefault()
  })
  if (devUrl) win.loadURL(devUrl)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  win.once('ready-to-show', () => {
    if (!startHidden || testMode) win.show()
  })
  win.on('close', (e) => {
    if (!ctx || ctx.quitting || testMode) return
    if (getSetting(ctx.db, 'bandeja.fecharParaBandeja', true)) {
      e.preventDefault()
      win.hide()
      if (!trayHintShown) {
        trayHintShown = true
        notify(ctx, 'Juris Desktop continua ativo', 'Os alertas de prazos seguem funcionando. Para sair, use o ícone na bandeja do Windows → Sair.')
      }
    }
  })
  win.on('closed', () => {
    if (ctx) ctx.win = null
  })
}

function showWindow() {
  if (!ctx) return
  if (!ctx.win || ctx.win.isDestroyed()) createWindow()
  const w = ctx.win!
  if (w.isMinimized()) w.restore()
  w.show()
  w.focus()
}

function createTray() {
  if (testMode) return
  const icon = iconPath()
  if (!icon) return
  tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 16, height: 16 }))
  tray.setToolTip('Juris Desktop — alertas de prazos ativos')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Abrir Juris Desktop', click: () => showWindow() },
      { label: 'Verificar alertas agora', click: () => ctx && safe(() => runAlertCheck(ctx!)) },
      { type: 'separator' },
      {
        label: 'Sair',
        click: () => {
          if (ctx) ctx.quitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('double-click', () => showWindow())
}

app.on('before-quit', () => {
  if (ctx) ctx.quitting = true
})

app.on('window-all-closed', () => {
  if (testMode || !tray) app.quit()
})

app.on('will-quit', () => {
  try {
    ctx?.db.close()
  } catch {
    /* já fechado */
  }
})
