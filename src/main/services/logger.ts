// Log local com rotação simples e mascaramento de dados pessoais (LGPD / sigilo profissional).
import { appendFileSync, mkdirSync, statSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { redact } from '../../shared/redact'

let logFile: string | null = null

export function initLogger(dir: string) {
  mkdirSync(dir, { recursive: true })
  logFile = join(dir, 'juris.log')
  try {
    if (existsSync(logFile) && statSync(logFile).size > 2 * 1024 * 1024) renameSync(logFile, join(dir, 'juris.old.log'))
  } catch {
    /* rotação é melhor esforço */
  }
}

export function log(level: 'info' | 'warn' | 'error', msg: string, extra?: unknown) {
  const line = `${new Date().toISOString()} [${level}] ${redact(msg)}${extra !== undefined ? ' ' + redact(safeString(extra)) : ''}\n`
  if (level === 'error') console.error(line.trim())
  if (!logFile) return
  try {
    appendFileSync(logFile, line, 'utf8')
  } catch {
    /* sem log em disco */
  }
}

function safeString(v: unknown): string {
  if (v instanceof Error) return `${v.name}: ${v.message}`
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}
