// Leitura de CSV (vírgula ou ponto e vírgula, aspas duplas) para importação de dados do próprio usuário.

export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const counts = { ',': 0, ';': 0, '\t': 0 } as Record<string, number>
  let inQ = false
  for (const ch of first) {
    if (ch === '"') inQ = !inQ
    else if (!inQ && ch in counts) counts[ch]++
  }
  if (counts['\t'] > counts[';'] && counts['\t'] > counts[',']) return '\t'
  return counts[';'] >= counts[','] && counts[';'] > 0 ? ';' : ','
}

export function parseCsv(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const delim = delimiter ?? detectDelimiter(src)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQ = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQ) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else inQ = false
      } else field += ch
      continue
    }
    if (ch === '"') inQ = true
    else if (ch === delim) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
    } else field += ch
  }
  row.push(field)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
}

export interface ProcessImportRow {
  linha: number
  numero: string
  titulo?: string
  cliente?: string
  parte_contraria?: string
  observacoes?: string
}

/** Interpreta CSV de processos. Coluna obrigatória: numero/numero_cnj/processo. */
export function parseProcessCsv(text: string): { rows: ProcessImportRow[]; erros: string[] } {
  const data = parseCsv(text)
  const erros: string[] = []
  if (!data.length) return { rows: [], erros: ['Arquivo vazio'] }
  const header = data[0].map(norm)
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h))
  const iNum = idx(['numero_cnj', 'numero', 'processo', 'numero_do_processo', 'n_processo', 'cnj'])
  let start = 1
  let cols = { num: iNum, tit: idx(['titulo', 'acao', 'descricao']), cli: idx(['cliente', 'nome_cliente']), pc: idx(['parte_contraria', 'reu', 'parte_adversa']), obs: idx(['observacoes', 'obs', 'observacao']) }
  if (iNum === -1) {
    // Sem cabeçalho reconhecido: assume que a primeira coluna é o número.
    if (/\d{7}-?\d{2}\.?\d{4}/.test(data[0][0] ?? '') || (data[0][0] ?? '').replace(/\D/g, '').length === 20) {
      start = 0
      cols = { num: 0, tit: 1, cli: 2, pc: 3, obs: 4 }
    } else {
      return { rows: [], erros: ['Cabeçalho sem coluna de número do processo (use "numero_cnj").'] }
    }
  }
  const rows: ProcessImportRow[] = []
  for (let r = start; r < data.length; r++) {
    const line = data[r]
    const get = (i: number) => (i >= 0 ? (line[i] ?? '').trim() : '') || undefined
    const numero = get(cols.num)
    if (!numero) {
      erros.push(`Linha ${r + 1}: número do processo ausente`)
      continue
    }
    rows.push({ linha: r + 1, numero, titulo: get(cols.tit), cliente: get(cols.cli), parte_contraria: get(cols.pc), observacoes: get(cols.obs) })
  }
  return { rows, erros }
}
