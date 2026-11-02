// Ponte tipada com o processo principal. Todas as operações passam por aqui.
import type { Api } from '../../main/api'

interface Bridge {
  call: (method: string, ...args: unknown[]) => Promise<{ ok: true; data: any } | { ok: false; error: { code: string; message: string; details?: any } }>
  startup: () => Promise<{ integridade: string }>
  on: (cb: (ev: { type: string; payload: unknown }) => void) => () => void
}

declare global {
  interface Window {
    juris: Bridge
  }
}

export class ApiError extends Error {
  constructor(public code: string, message: string, public details?: any) {
    super(message)
  }
}

export async function call<K extends keyof Api>(method: K, ...args: Parameters<Api[K]>): Promise<Awaited<ReturnType<Api[K]>>> {
  const r = await window.juris.call(method as string, ...args)
  if (!r.ok) throw new ApiError(r.error.code, r.error.message, r.error.details)
  return r.data
}

export function onEvent(cb: (ev: { type: string; payload: unknown }) => void) {
  return window.juris.on(cb)
}

export function startupInfo() {
  return window.juris.startup()
}
