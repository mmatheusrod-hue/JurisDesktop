// Backup e restauração do banco local (arquivo único .jdbackup = SQLite íntegro, incluindo documentos).
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, copyFileSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { type DB, integrityCheck, APP_DB_ID, AppError } from '../db'

export const BACKUP_EXT = '.jdbackup'

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export function defaultBackupName(prefix = 'JurisDesktop'): string {
  return `${prefix}-${stamp()}${BACKUP_EXT}`
}

/** Valida um arquivo de backup sem alterá-lo. */
export function inspectBackup(file: string): { ok: boolean; motivo?: string; versao?: number; processos?: number; clientes?: number; prazos?: number; documentos?: number } {
  if (!existsSync(file)) return { ok: false, motivo: 'Arquivo não encontrado' }
  let db: DatabaseSync | null = null
  try {
    db = new DatabaseSync(file, { readOnly: true })
    const integ = integrityCheck(db)
    if (integ !== 'ok') return { ok: false, motivo: `Falha de integridade: ${integ}` }
    const meta = db.prepare("SELECT value FROM meta WHERE key = 'app'").get() as { value: string } | undefined
    if (meta?.value !== APP_DB_ID) return { ok: false, motivo: 'O arquivo não é um backup do Juris Desktop' }
    const n = (t: string) => (db!.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n
    const versao = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    return { ok: true, versao, processos: n('processes'), clientes: n('clients'), prazos: n('deadlines'), documentos: n('documents') }
  } catch (e) {
    return { ok: false, motivo: `Arquivo inválido ou corrompido: ${(e as Error).message}` }
  } finally {
    db?.close()
  }
}

/** Cria backup consistente via VACUUM INTO e verifica a integridade da cópia. */
export function createBackup(db: DB, destFile: string): { arquivo: string; tamanho: number } {
  mkdirSync(dirname(destFile), { recursive: true })
  const tmp = destFile + '.tmp'
  if (existsSync(tmp)) unlinkSync(tmp)
  if (existsSync(destFile)) unlinkSync(destFile)
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  db.prepare('VACUUM INTO ?').run(tmp)
  const check = inspectBackup(tmp)
  if (!check.ok) {
    try {
      unlinkSync(tmp)
    } catch {
      /* ignore */
    }
    throw new AppError('BACKUP_FALHOU', `A cópia gerada não passou na verificação: ${check.motivo}`)
  }
  renameSync(tmp, destFile)
  return { arquivo: destFile, tamanho: statSync(destFile).size }
}

/** Mantém apenas os N backups automáticos mais recentes. */
export function pruneAutoBackups(dir: string, keep: number) {
  if (!existsSync(dir)) return
  const files = readdirSync(dir)
    .filter((f) => f.startsWith('auto-') && f.endsWith(BACKUP_EXT))
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
  for (const x of files.slice(keep)) {
    try {
      unlinkSync(join(dir, x.f))
    } catch {
      /* ignore */
    }
  }
}

export function listBackups(dir: string) {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith(BACKUP_EXT))
    .map((f) => {
      const s = statSync(join(dir, f))
      return { arquivo: join(dir, f), nome: f, tamanho: s.size, data: s.mtime.toISOString() }
    })
    .sort((a, b) => b.data.localeCompare(a.data))
}

/**
 * Substitui o banco atual pelo backup. O chamador deve fechar o banco antes e reabrir depois.
 * Mantém uma cópia de segurança do banco anterior.
 */
export function replaceDatabaseFile(backupFile: string, dbFile: string, safetyDir: string): string {
  const check = inspectBackup(backupFile)
  if (!check.ok) throw new AppError('BACKUP_INVALIDO', check.motivo ?? 'Backup inválido')
  mkdirSync(safetyDir, { recursive: true })
  const safety = join(safetyDir, `antes-da-restauracao-${stamp()}.db`)
  if (existsSync(dbFile)) copyFileSync(dbFile, safety)
  for (const ext of ['-wal', '-shm']) {
    if (existsSync(dbFile + ext)) unlinkSync(dbFile + ext)
  }
  const tmp = dbFile + '.restore'
  copyFileSync(backupFile, tmp)
  renameSync(tmp, dbFile)
  return safety
}
