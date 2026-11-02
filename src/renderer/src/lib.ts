import { useCallback, useEffect, useRef, useState } from 'react'
import { formatCnj } from '../../shared/cnj'
import { formatBR, todayLocal, addDays, diffDays } from '../../shared/dates'

export { formatCnj, formatBR, todayLocal, addDays, diffDays }

export const fmtMoney = (v: number | null | undefined) =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const fmtNum = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatBR(iso)
  const d = new Date(iso.length === 16 ? iso + ':00' : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function relDays(due: string, today = todayLocal()): string {
  const n = diffDays(today, due)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`
}

/** Carrega dados assíncronos com estado de carregamento/erro e recarga. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean; error: string | null; reload: () => void; setData: (d: T) => void } {
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const seq = useRef(0)
  useEffect(() => {
    const my = ++seq.current
    setLoading(true)
    fn()
      .then((d) => {
        if (my === seq.current) {
          setData(d)
          setError(null)
        }
      })
      .catch((e) => my === seq.current && setError(e?.message ?? String(e)))
      .finally(() => my === seq.current && setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { data, loading, error, reload, setData }
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function nullIfEmpty(v: string | null | undefined): string | null {
  const s = (v ?? '').trim()
  return s === '' ? null : s
}

export function parseMoney(s: string): number | null {
  const t = s.trim()
  if (!t) return null
  const n = Number(t.replace(/[R$\s.]/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
