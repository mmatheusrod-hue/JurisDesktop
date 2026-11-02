// Índices econômicos do Banco Central do Brasil — SGS (Sistema Gerenciador de Séries Temporais).
// API pública e gratuita: https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json
import { fetchJson, type FetchFn } from './http'
import type { IndexPoint } from '../../shared/calculos'
import { SERIES_SGS } from '../../shared/calculos'

export const SGS_BASE = 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.'

interface SgsRow {
  data: string // dd/MM/aaaa
  valor: string // "0.56"
}

function lastDayOfMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`
}

export function sgsUrl(codigo: number, inicioYM: string, fimYM: string): string {
  const [y1, m1] = inicioYM.split('-')
  return `${SGS_BASE}${codigo}/dados?formato=json&dataInicial=01/${m1}/${y1}&dataFinal=${lastDayOfMonth(fimYM)}`
}

export function parseSgs(rows: SgsRow[]): IndexPoint[] {
  return rows
    .map((r) => {
      const [d, m, y] = r.data.split('/')
      return { mes: `${y}-${m}`, valor: parseFloat(String(r.valor).replace(',', '.')), dia: d }
    })
    .filter((p) => !Number.isNaN(p.valor))
    .map(({ mes, valor }) => ({ mes, valor }))
}

export async function fetchSerieMensal(fetchFn: FetchFn, serie: keyof typeof SERIES_SGS, inicioYM: string, fimYM: string): Promise<{ pontos: IndexPoint[]; fonte: string; url: string }> {
  const info = SERIES_SGS[serie]
  if (!info) throw new Error(`Série desconhecida: ${serie}`)
  const url = sgsUrl(info.codigo, inicioYM, fimYM)
  const rows = await fetchJson<SgsRow[]>(fetchFn, url, { headers: { Accept: 'application/json' } }, 25000)
  if (!Array.isArray(rows)) throw new Error('Resposta inesperada do SGS/BCB')
  return { pontos: parseSgs(rows), fonte: `BCB/SGS série ${info.codigo} (${info.nome})`, url }
}
