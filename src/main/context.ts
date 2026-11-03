import type { BrowserWindow } from 'electron'
import { join, dirname } from 'node:path'
import { mkdirSync } from 'node:fs'
import { type DB, openDatabase } from './db'

export interface NotificationRecord {
  at: string
  title: string
  body: string
}

/** Banco em memória usado enquanto o modo escritório está sem login: nenhum dado real fica acessível. */
export const BANCO_BLOQUEADO = ':memory:'

export class AppContext {
  db: DB
  dbPath: string
  win: BrowserWindow | null = null
  notifications: NotificationRecord[] = []
  quitting = false
  /** true no modo escritório enquanto não houver sessão + escritório escolhidos e validados pelo servidor. */
  bloqueado = false
  escritorio: { id: string; nome: string; papel: string; papelRotulo: string; permissoes: string[] } | null = null

  constructor(public dataDir: string, public testMode: boolean, opts: { bloqueado?: boolean } = {}) {
    this.bloqueado = !!opts.bloqueado
    this.dbPath = this.bloqueado ? BANCO_BLOQUEADO : join(dataDir, 'juris.db')
    this.db = openDatabase(this.dbPath)
  }

  get dbFile() {
    return this.dbPath
  }
  get backupsDir() {
    return this.dbPath === BANCO_BLOQUEADO ? join(this.dataDir, 'backups') : join(dirname(this.dbPath), 'backups')
  }
  get logsDir() {
    return join(this.dataDir, 'logs')
  }

  /** Fecha o banco atual e abre outro (troca de escritório, bloqueio ou volta ao modo local). */
  abrirBanco(path: string) {
    try {
      this.db.close()
    } catch {
      /* já fechado */
    }
    if (path !== BANCO_BLOQUEADO) mkdirSync(dirname(path), { recursive: true })
    this.dbPath = path
    this.db = openDatabase(path)
  }

  reopen() {
    this.db = openDatabase(this.dbPath)
  }

  emit(type: string, payload?: unknown) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send('juris:event', { type, payload })
  }
}
