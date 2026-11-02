// Credenciais de APIs (ex.: chave de IA) cifradas com o cofre do sistema operacional (DPAPI no Windows).
import { safeStorage } from 'electron'
import { type DB, get, run, nowIso, AppError } from '../db'

export function secretsAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

export function setSecret(db: DB, key: string, value: string | null) {
  if (!value) {
    run(db, 'DELETE FROM secrets WHERE key = :key', { key })
    return
  }
  if (!secretsAvailable()) throw new AppError('COFRE_INDISPONIVEL', 'A criptografia do sistema operacional não está disponível; a chave não foi salva.')
  const enc = safeStorage.encryptString(value).toString('base64')
  run(db, 'INSERT INTO secrets(key, value, updated_at) VALUES (:key,:v,:now) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at', {
    key,
    v: enc,
    now: nowIso()
  })
}

export function getSecret(db: DB, key: string): string | null {
  const r = get<{ value: string }>(db, 'SELECT value FROM secrets WHERE key = :key', { key })
  if (!r) return null
  if (!secretsAvailable()) return null
  try {
    return safeStorage.decryptString(Buffer.from(r.value, 'base64'))
  } catch {
    return null
  }
}

export function hasSecret(db: DB, key: string): boolean {
  return !!get(db, 'SELECT 1 AS x FROM secrets WHERE key = :key', { key })
}
