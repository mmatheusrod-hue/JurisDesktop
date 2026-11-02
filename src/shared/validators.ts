import { UFS } from './cnj'

export function isValidCPF(v: string): boolean {
  const d = v.replace(/\D/g, '')
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const calc = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += parseInt(d[i], 10) * (len + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return calc(9) === parseInt(d[9], 10) && calc(10) === parseInt(d[10], 10)
}

export function isValidCNPJ(v: string): boolean {
  const d = v.replace(/\D/g, '')
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    let sum = 0
    for (let i = 0; i < len; i++) sum += parseInt(d[i], 10) * w[i]
    const r = sum % 11
    return r < 2 ? 0 : 11 - r
  }
  return calc(12) === parseInt(d[12], 10) && calc(13) === parseInt(d[13], 10)
}

export function formatDocumento(v: string | null | undefined): string {
  if (!v) return ''
  const d = v.replace(/\D/g, '')
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
  return v
}

/** Normaliza o número de inscrição na OAB: dígitos, com sufixo opcional de letra (ex.: suplementar "A"/"B"/"E"). */
export function normalizeOab(v: string): string | null {
  const s = (v ?? '').toUpperCase().replace(/[\s.\-/]/g, '')
  const m = /^0*(\d{1,7})([A-Z])?$/.exec(s)
  if (!m) return null
  return m[1] + (m[2] ?? '')
}

export function isValidUF(v: string): boolean {
  return (UFS as readonly string[]).includes((v ?? '').toUpperCase())
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
}
