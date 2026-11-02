// Cliente HTTP com tempo limite e classificação de erros de rede.
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

export class NetError extends Error {
  constructor(public kind: 'timeout' | 'rede' | 'http', message: string, public status?: number, public body?: string) {
    super(message)
  }
}

export async function fetchWithTimeout(fetchFn: FetchFn, url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetchFn(url, { ...init, signal: ctrl.signal })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new NetError('timeout', `Tempo limite de ${Math.round(timeoutMs / 1000)}s excedido`)
    throw new NetError('rede', `Falha de rede: ${e?.cause?.code ?? e?.message ?? 'sem conexão'}`)
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchJson<T>(fetchFn: FetchFn, url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<T> {
  const res = await fetchWithTimeout(fetchFn, url, init, timeoutMs)
  const text = await res.text()
  if (!res.ok) throw new NetError('http', `HTTP ${res.status}`, res.status, text.slice(0, 500))
  try {
    return JSON.parse(text) as T
  } catch {
    throw new NetError('http', 'Resposta não é JSON válido', res.status, text.slice(0, 200))
  }
}
