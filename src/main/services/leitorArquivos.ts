// Leitura SOMENTE de conteúdo (nunca escreve) de arquivos do escritório: ZIP (DOCX/XLSX), PDF, DOC e texto.
// Só node:zlib — sem dependências externas. Limites de tamanho evitam travar com arquivos enormes.
import { inflateRawSync, inflateSync, constants as Z } from 'node:zlib'
import { isValidCnj, onlyDigits, formatCnj } from '../../shared/cnj'

const LIMITE_SAIDA = 40 * 1024 * 1024

/** Lê o diretório central de um ZIP e devolve as entradas (nome → função que descompacta). Sem ZIP64. */
export function lerZip(buf: Buffer): Map<string, () => Buffer> {
  const out = new Map<string, () => Buffer>()
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) return out
  const total = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  for (let n = 0; n < total && p + 46 <= buf.length; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break
    const metodo = buf.readUInt16LE(p + 10)
    const comp = buf.readUInt32LE(p + 20)
    const nomeLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const comLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const nome = buf.toString('utf8', p + 46, p + 46 + nomeLen)
    p += 46 + nomeLen + extraLen + comLen
    out.set(nome, () => {
      if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('ZIP corrompido')
      const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const dados = buf.subarray(ini, ini + comp)
      if (metodo === 0) return Buffer.from(dados)
      if (metodo === 8) return inflateRawSync(dados, { maxOutputLength: LIMITE_SAIDA })
      throw new Error(`Compressão ZIP não suportada (${metodo})`)
    })
  }
  return out
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
function decodificarXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTIDADES[e.toLowerCase()]
  )
}

/** Texto de um DOCX (parágrafos em linhas). */
export function textoDocx(buf: Buffer): string {
  const doc = lerZip(buf).get('word/document.xml')
  if (!doc) return ''
  const xml = doc().toString('utf8')
  return decodificarXml(
    xml
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br\/>|<w:cr\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function colunaIndice(ref: string): number {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? 'A'
  let n = 0
  for (const ch of letras) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

/** Linhas da primeira planilha de um XLSX (texto de cada célula). */
export function linhasXlsx(buf: Buffer, maxLinhas = 5000): string[][] {
  const z = lerZip(buf)
  const compart: string[] = []
  const ss = z.get('xl/sharedStrings.xml')
  if (ss) {
    for (const m of ss().toString('utf8').matchAll(/<si>([\s\S]*?)<\/si>/g)) compart.push(decodificarXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))
  }
  const planilhas = [...z.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10))
  if (!planilhas.length) return []
  const xml = z.get(planilhas[0])!().toString('utf8')
  const linhas: string[][] = []
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const linha: string[] = []
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1] ?? ''
      const tipo = /\bt="(\w+)"/.exec(attrs)?.[1]
      const corpo = c[2] ?? ''
      let v = ''
      if (tipo === 's') v = compart[parseInt(/<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1] ?? '-1', 10)] ?? ''
      else if (tipo === 'inlineStr') v = decodificarXml([...corpo.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''))
      else v = decodificarXml(/<v>([\s\S]*?)<\/v>/.exec(corpo)?.[1] ?? '')
      linha[ref ? colunaIndice(ref) : linha.length] = v.trim()
    }
    linhas.push(Array.from(linha, (x) => x ?? ''))
    if (linhas.length >= maxLinhas) break
  }
  return linhas
}

/** Texto aproximado de um PDF: strings literais dos fluxos de conteúdo (inclusive compactados com FlateDecode).
 *  Leitura linear (sem regex com retrocesso): PDFs grandes com imagens e fontes não travam nem estouram a pilha. */
export function textoPdf(buf: Buffer): { texto: string; temTexto: boolean } {
  const partes: string[] = []
  let i = 0
  let total = 0
  while ((i = buf.indexOf('stream', i)) !== -1) {
    if (i > 2 && buf.toString('latin1', i - 3, i) === 'end') {
      i += 6
      continue
    }
    let ini = i + 6
    if (buf[ini] === 0x0d) ini++
    if (buf[ini] === 0x0a) ini++
    const fim = buf.indexOf('endstream', ini)
    if (fim < 0) break
    // Dicionário do objeto: do último " obj" antes do fluxo até a palavra "stream".
    const janela = buf.toString('latin1', Math.max(0, i - 600), i)
    const o = janela.lastIndexOf(' obj')
    const dic = o >= 0 ? janela.slice(o) : janela
    // Fluxos que não são texto (imagens, fontes, metadados, tabelas internas) são pulados.
    const naoTexto = /\/(Image|XObject\s*\/Subtype\s*\/Image|Length1|Length2|Length3|FontFile|Metadata|XRef|ObjStm|EmbeddedFile|ICCBased|N\s+\d+\s*\/Alternate)/.test(dic)
    if (!naoTexto) {
      let conteudo: Buffer | null = null
      if (/\/FlateDecode/.test(dic)) {
        try {
          conteudo = inflateSync(buf.subarray(ini, fim), { maxOutputLength: LIMITE_SAIDA, finishFlush: Z.Z_SYNC_FLUSH })
        } catch {
          conteudo = null
        }
      } else if (!/\/Filter/.test(dic)) conteudo = buf.subarray(ini, fim)
      if (conteudo && conteudo.indexOf('BT') !== -1) {
        total += conteudo.length
        const t = textoDeConteudo(conteudo.toString('latin1'))
        if (t) partes.push(t)
      }
    }
    if (total > LIMITE_SAIDA) break
    i = fim + 9
  }
  const texto = partes.join('\n')
  return { texto, temTexto: /[A-Za-zÀ-ú]{3,}/.test(texto) }
}

/** Percorre o fluxo uma vez, coletando strings literais "(...)": dentro de [ ... ] (operador TJ) são concatenadas. */
function textoDeConteudo(s: string): string {
  const out: string[] = []
  let arr: string[] | null = null
  const n = s.length
  let i = 0
  while (i < n) {
    const ch = s.charCodeAt(i)
    if (ch === 0x28 /* ( */) {
      let prof = 1
      let j = i + 1
      let buf = ''
      while (j < n && prof > 0) {
        const c = s[j]
        if (c === '\\') {
          const x = s[j + 1]
          if (x === undefined) break
          if (x >= '0' && x <= '7') {
            let k = j + 1
            let oct = ''
            while (k < n && oct.length < 3 && s[k] >= '0' && s[k] <= '7') oct += s[k++]
            buf += String.fromCharCode(parseInt(oct, 8))
            j = k
            continue
          }
          buf += x === 'n' ? '\n' : x === 'r' ? '\r' : x === 't' ? '\t' : x === 'b' || x === 'f' || x === '\r' || x === '\n' ? '' : x
          j += 2
          continue
        }
        if (c === '(') prof++
        else if (c === ')' && --prof === 0) break
        buf += c
        j++
      }
      if (arr) arr.push(buf)
      else out.push(buf)
      i = j + 1
      continue
    }
    if (ch === 0x5b /* [ */) arr = []
    else if (ch === 0x5d /* ] */ && arr) {
      out.push(arr.join(''))
      arr = null
    }
    i++
  }
  return out.join(' ')
}


/** DOC (Word 97-2003): sem formato aberto simples; extrai trechos legíveis só para procurar números. */
export function textoDocBinario(buf: Buffer): string {
  return `${buf.toString('latin1')}\n${buf.toString('utf16le')}`.replace(/[^\x20-\x7EÀ-ÿ\n]+/g, ' ')
}

const RE_CNJ = /(?<!\d)(\d{7})\s?-?\s?(\d{2})\s?\.?\s?(\d{4})\s?\.?\s?(\d)\s?\.?\s?(\d{2})\s?\.?\s?(\d{4})(?!\d)/g

/** Números CNJ válidos (dígito verificador conferido) encontrados no texto. */
export function extrairCnjs(texto: string): string[] {
  const achados = new Set<string>()
  RE_CNJ.lastIndex = 0
  for (const m of texto.matchAll(RE_CNJ)) {
    const d = m.slice(1, 7).join('')
    if (d.length === 20 && isValidCnj(d)) achados.add(d)
  }
  return [...achados]
}

export { formatCnj, onlyDigits }

/** Como extrairCnjs, mas indica se o número aparece como "processo/autos nº ..." (típico do cabeçalho do próprio caso). */
export function extrairCnjsComContexto(texto: string): Map<string, { ocorrencias: number; cabecalho: boolean }> {
  const out = new Map<string, { ocorrencias: number; cabecalho: boolean }>()
  RE_CNJ.lastIndex = 0
  for (const m of texto.matchAll(RE_CNJ)) {
    const d = m.slice(1, 7).join('')
    if (d.length !== 20 || !isValidCnj(d)) continue
    const antes = texto.slice(Math.max(0, m.index! - 40), m.index!)
    const cab = /(processo|autos|proc\.)\s*(?:judicial\s*)?(?:n[.ºo°]*\s*|n[úu]mero\s*)?[:.\-–]?\s*$/i.test(antes)
    const atual = out.get(d) ?? { ocorrencias: 0, cabecalho: false }
    out.set(d, { ocorrencias: atual.ocorrencias + 1, cabecalho: atual.cabecalho || cab })
  }
  return out
}
