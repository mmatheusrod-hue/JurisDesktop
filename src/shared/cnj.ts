// Numeração única de processos — Resolução CNJ nº 65/2008.
// Formato: NNNNNNN-DD.AAAA.J.TR.OOOO (20 dígitos). DD = dígito verificador (ISO 7064, módulo 97).

export const UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SE', 'SP', 'TO'
] as const
export type UF = (typeof UFS)[number]

/** Código TR (01–27) → UF, na ordem da tabela da Resolução CNJ 65/2008 (Justiça Estadual e Eleitoral). */
const UF_BY_TR: Record<string, UF> = {
  '01': 'AC', '02': 'AL', '03': 'AP', '04': 'AM', '05': 'BA', '06': 'CE', '07': 'DF', '08': 'ES',
  '09': 'GO', '10': 'MA', '11': 'MT', '12': 'MS', '13': 'MG', '14': 'PA', '15': 'PB', '16': 'PR',
  '17': 'PE', '18': 'PI', '19': 'RJ', '20': 'RN', '21': 'RS', '22': 'RO', '23': 'RR', '24': 'SC',
  '25': 'SE', '26': 'SP', '27': 'TO'
}

export const SEGMENTOS: Record<string, string> = {
  '1': 'Supremo Tribunal Federal',
  '2': 'Conselho Nacional de Justiça',
  '3': 'Superior Tribunal de Justiça',
  '4': 'Justiça Federal',
  '5': 'Justiça do Trabalho',
  '6': 'Justiça Eleitoral',
  '7': 'Justiça Militar da União',
  '8': 'Justiça Estadual',
  '9': 'Justiça Militar Estadual'
}

export function onlyDigits(v: string): string {
  return (v ?? '').replace(/\D+/g, '')
}

export interface CnjParts {
  sequencial: string
  dv: string
  ano: string
  segmento: string
  tribunal: string
  origem: string
}

export function splitCnj(digits: string): CnjParts | null {
  const d = onlyDigits(digits)
  if (d.length !== 20) return null
  return {
    sequencial: d.slice(0, 7),
    dv: d.slice(7, 9),
    ano: d.slice(9, 13),
    segmento: d.slice(13, 14),
    tribunal: d.slice(14, 16),
    origem: d.slice(16, 20)
  }
}

/** Calcula o dígito verificador (DD) a partir das demais partes. */
export function computeCheckDigits(seq: string, ano: string, j: string, tr: string, origem: string): string {
  const base = BigInt(`${seq}${ano}${j}${tr}${origem}00`)
  const dv = 98n - (base % 97n)
  return dv.toString().padStart(2, '0')
}

export function isValidCnj(value: string): boolean {
  const p = splitCnj(value)
  if (!p) return false
  return computeCheckDigits(p.sequencial, p.ano, p.segmento, p.tribunal, p.origem) === p.dv
}

export function formatCnj(value: string): string {
  const p = splitCnj(value)
  if (!p) return value
  return `${p.sequencial}-${p.dv}.${p.ano}.${p.segmento}.${p.tribunal}.${p.origem}`
}

export interface TribunalInfo {
  sigla: string
  segmento: string
  /** Alias do endpoint da API Pública DataJud (api_publica_<alias>) ou null se não houver. */
  datajudAlias: string | null
}

export function tribunalFromCnj(value: string): TribunalInfo | null {
  const p = splitCnj(value)
  if (!p) return null
  const j = p.segmento
  const tr = p.tribunal
  const segmento = SEGMENTOS[j] ?? 'Desconhecido'
  const n = parseInt(tr, 10)
  switch (j) {
    case '1':
      return { sigla: 'STF', segmento, datajudAlias: null }
    case '2':
      return { sigla: 'CNJ', segmento, datajudAlias: null }
    case '3':
      return { sigla: 'STJ', segmento, datajudAlias: 'stj' }
    case '4':
      if (n >= 1 && n <= 6) return { sigla: `TRF${n}`, segmento, datajudAlias: `trf${n}` }
      return { sigla: `JF-${tr}`, segmento, datajudAlias: null }
    case '5':
      if (n === 0) return { sigla: 'TST', segmento, datajudAlias: 'tst' }
      if (n >= 1 && n <= 24) return { sigla: `TRT${n}`, segmento, datajudAlias: `trt${n}` }
      return { sigla: `JT-${tr}`, segmento, datajudAlias: null }
    case '6': {
      if (n === 0) return { sigla: 'TSE', segmento, datajudAlias: 'tse' }
      const uf = UF_BY_TR[tr]
      if (uf) return { sigla: `TRE-${uf}`, segmento, datajudAlias: `tre-${uf.toLowerCase()}` }
      return { sigla: `JE-${tr}`, segmento, datajudAlias: null }
    }
    case '7':
      return { sigla: 'STM', segmento, datajudAlias: 'stm' }
    case '8': {
      const uf = UF_BY_TR[tr]
      if (!uf) return { sigla: `TJ-${tr}`, segmento, datajudAlias: null }
      if (uf === 'DF') return { sigla: 'TJDFT', segmento, datajudAlias: 'tjdft' }
      return { sigla: `TJ${uf}`, segmento, datajudAlias: `tj${uf.toLowerCase()}` }
    }
    case '9': {
      const map: Record<string, string> = { '13': 'TJMMG', '21': 'TJMRS', '26': 'TJMSP' }
      const sigla = map[tr]
      if (sigla) return { sigla, segmento, datajudAlias: sigla.toLowerCase() }
      return { sigla: `JME-${tr}`, segmento, datajudAlias: null }
    }
    default:
      return null
  }
}
