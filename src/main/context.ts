import type { BrowserWindow } from 'electron'
import { join } from 'node:path'
import { type DB, openDatabase } from './db'

export interface NotificationRecord {
  at: string
  title: string
  body: string
}

export class AppContext {
  db: DB
  win: BrowserWindow | null = null
  notifications: NotificationRecord[] = []
  quitting = false

  constructor(public dataDir: string, public testMode: boolean) {
    this.db = openDatabase(this.dbFile)
  }

  get dbFile() {
    return join(this.dataDir, 'juris.db')
  }
  get backupsDir() {
    return join(this.dataDir, 'backups')
  }
  get logsDir() {
    return join(this.dataDir, 'logs')
  }

  reopen() {
    this.db = openDatabase(this.dbFile)
  }

  emit(type: string, payload?: unknown) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send('juris:event', { type, payload })
  }
}
