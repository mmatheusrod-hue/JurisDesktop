// Leitura de listas de processos COLADAS de sistemas de tribunais (texto copiado da tela pelo próprio advogado):
// painel do PJe (TRF), consulta por OAB do e-SAJ, tabela do eproc/PJe estadual e listas do PJe do TRT (1º e 2º grau).
// Só interpreta o texto; não acessa nenhum sistema. Números com dígito verificador inválido são descartados.
import { isValidCnj, formatCnj } from './cnj'

export type OrigemLista = 'pje-painel' | 'esaj' | 'tabela' | 'pje-trt' | 'texto'

export interface ProcessoListado {
  numero: string
  formatado: string
  classes: string[]
  assuntos: string | null
  orgao: string | null
  foro: string | null
  relator: string | null
  autor: string | null
  reu: string | null
  dataAutuacao: string | null
  ultimoEvento: string | null
  situacao: string | null
  /** Audiência informada na lista ('AAAA-MM-DDTHH:mm'). */
  audiencia: string | null
  outrosAdvogados: string[]
  origens: OrigemLista[]
}

const RE_NUM = /\b(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})\b/g
const SIGLAS_CLASSE: Record<string, string> = {
  ATOrd: 'Ação Trabalhista - Rito Ordinário',
  ATSum: 'Ação Trabalhista - Rito Sumaríssimo',
  ROT: 'Recurso Ordinário Trabalhista',
  RORSum: 'Recurso Ordinário - Rito Sumaríssimo',
  MSCiv: 'Mandado de Segurança Cível',
  ETCiv: 'Embargos de Terceiro Cível',
  AP: 'Agravo de Petição',
  AIRO: 'Agravo de Instrumento em Recurso Ordinário',
  ATAlc: 'Ação Trabalhista - Rito Ordinário (alçada)',
  CumSen: 'Cumprimento de Sentença',
  ExTiEx: 'Execução de Título Extrajudicial'
}

const limpar = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Telas do PJe repetem textos colados ("Vara XVara X"): devolve a metade quando o texto é a mesma coisa duas vezes. */
export function desduplicar(s: string): string {
  const t = limpar(s)
  if (t.length % 2 === 0) {
    const h = t.length / 2
    if (t.slice(0, h) === t.slice(h)) return t.slice(0, h)
  }
  return t
}
const iso = (d: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(d)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

function novo(numero: string): ProcessoListado {
  return {
    numero,
    formatado: formatCnj(numero),
    classes: [],
    assuntos: null,
    orgao: null,
    foro: null,
    relator: null,
    autor: null,
    reu: null,
    dataAutuacao: null,
    ultimoEvento: null,
    situacao: null,
    audiencia: null,
    outrosAdvogados: [],
    origens: []
  }
}

function addClasse(p: ProcessoListado, c: string | null | undefined) {
  const v = c ? limpar(c) : ''
  if (v && !p.classes.includes(v)) p.classes.push(v)
}

/** Separa partes de um bloco: "A\nB", "A\ne outros\tB", "A x B". "e outros" fica com a parte anterior. */
function partes(linhas: string[]): { autor: string | null; reu: string | null } {
  const ls: string[] = []
  for (const l of linhas.map(limpar).filter(Boolean)) {
    if (/^e outros( \(\d+\))?$/i.test(l) && ls.length) ls[ls.length - 1] += ` ${l}`
    else ls.push(l)
  }
  return { autor: ls[0] ?? null, reu: ls[1] ?? null }
}

export function lerListaProcessos(texto: string): { processos: ProcessoListado[]; invalidos: string[] } {
  const t = (texto ?? '').replace(/\r\n?/g, '\n')
  const invalidos = new Set<string>()
  // Inícios de registro: primeira ocorrência de cada número dentro de um trecho (repetições na mesma linha/bloco não abrem registro novo).
  const inicios: { num: string; pos: number }[] = []
  let atual: string | null = null
  for (const m of t.matchAll(RE_NUM)) {
    const dig = m[1].replace(/\D/g, '')
    if (!isValidCnj(dig)) {
      invalidos.add(m[1])
      continue
    }
    if (dig === atual) continue
    atual = dig
    inicios.push({ num: dig, pos: m.index! })
  }
  const porNumero = new Map<string, ProcessoListado>()
  inicios.forEach((r, k) => {
    const iniLinha = t.lastIndexOf('\n', r.pos) + 1
    const fim = k + 1 < inicios.length ? t.lastIndexOf('\n', inicios[k + 1].pos) + 1 || inicios[k + 1].pos : t.length
    const bloco = t.slice(iniLinha, Math.max(fim, r.pos + 25))
    const p = porNumero.get(r.num) ?? novo(r.num)
    porNumero.set(r.num, p)
    const antesNaLinha = t.slice(iniLinha, r.pos)
    const depois = t.slice(r.pos + 25, Math.max(fim, r.pos + 25))

    if (/partes:/i.test(bloco)) {
      // PJe do TRT: "Processo ATOrd N ATOrd N / partes:A x B / Audiência em: ... / Órgão Julgador ...".
      p.origens.push('pje-trt')
      const sig = /Processo\s+([A-Za-z]+)\s*$/.exec(antesNaLinha)?.[1]
      addClasse(p, sig ? `${SIGLAS_CLASSE[sig] ?? sig} (${sig})` : null)
      const pt = /partes:\s*(.+?)\s+x\s+(.+)$/im.exec(bloco)
      if (pt) {
        p.autor ??= limpar(pt[1])
        p.reu ??= limpar(pt[2])
      }
      const aud = /Audi[êe]ncia em:\s*(\d{2}\/\d{2}\/\d{4})\s+(\d{2}:\d{2})/i.exec(bloco)
      if (aud) p.audiencia ??= `${iso(aud[1])}T${aud[2]}`
      const orgaos = [...bloco.matchAll(/[ÓO]rg[ãa]o Julgador Colegiado\s+([^\t\n]+)/gi)].map((x) => desduplicar(x[1]))
      if (orgaos.length) p.orgao ??= orgaos.length > 1 && /gabinete/i.test(orgaos[1]) ? `${orgaos[0]} — ${orgaos[1]}` : orgaos[0]
      const rel = /Relator\s+([^\t\n]+)/i.exec(bloco)
      if (rel) p.relator ??= desduplicar(rel[1])
      const aut = /Data da Autua[çc][ãa]o\s+(\d{2}\/\d{2}\/\d{4})/i.exec(bloco)
      if (aut) p.dataAutuacao ??= iso(aut[1])
    } else if (/^\s*\*\s*\[/.test(antesNaLinha)) {
      // e-SAJ (consulta por OAB): "* [N](link) / Advogado(a): / Nome / Classe / Assunto / Recebido em: / data - vara".
      p.origens.push('esaj')
      const ls = depois.split('\n').map(limpar).filter((l) => l && !/^\[?\s*Incidentes e recursos/i.test(l))
      let i = 0
      if (/^\]?\(?https?:/.test(ls[0] ?? '') || /^\]\(/.test(ls[0] ?? '')) i++
      while (/^Advogado\(a\):?$/i.test(ls[i] ?? '')) {
        if (ls[i + 1]) p.outrosAdvogados.push(ls[i + 1])
        i += 2
      }
      const ixRec = ls.findIndex((l) => /^Recebido em:?$/i.test(l))
      const meio = ls.slice(i, ixRec >= 0 ? ixRec : undefined)
      addClasse(p, meio[0])
      if (meio[1]) p.assuntos ??= meio[1]
      const rec = ixRec >= 0 ? /^(\d{2}\/\d{2}\/\d{4})\s*-\s*(.+)$/.exec(ls[ixRec + 1] ?? '') : null
      if (rec) {
        p.dataAutuacao ??= iso(rec[1])
        p.orgao ??= limpar(rec[2])
      }
      // Foro: último cabeçalho "Foro …"/"Núcleo …" antes deste item.
      const antes = t.slice(0, iniLinha).split('\n').map(limpar).filter(Boolean)
      for (let j = antes.length - 1; j >= 0 && j >= antes.length - 80; j--) {
        if (/^(Foro|N[úu]cleo|Comarca|Juizado)\b/i.test(antes[j]) && !/^\*/.test(antes[j])) {
          p.foro ??= antes[j]
          break
        }
      }
    } else if (/^\t+\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/.test(depois)) {
      // Tabela (eproc/PJe estadual): Nº \t Autuação \t Juízo \t Autor \n Réu [\n|\t] Classe \t Último evento \t Assuntos \t Situação
      // (a classe costuma vir na mesma célula das partes, na última linha).
      p.origens.push('tabela')
      const tok = depois.split('\t').map((x) => x.trim())
      while (tok.length && !tok[0]) tok.shift()
      if (tok.length >= 6) {
        p.dataAutuacao ??= iso(tok[0])
        p.orgao ??= tok[1] || null
        const fimTok = tok.length
        // O último campo pode arrastar o cabeçalho da lista seguinte: vale só a primeira linha de cada um.
        const [ultimo, assuntos, situacao] = tok.slice(fimTok - 3).map((x) => x.split('\n')[0])
        const meio = tok
          .slice(2, fimTok - 3)
          .join('\n')
          .split('\n')
          .map(limpar)
          .filter(Boolean)
        addClasse(p, meio.pop())
        p.ultimoEvento ??= limpar(ultimo) || null
        p.assuntos ??= limpar(assuntos) || null
        p.situacao ??= limpar(situacao) || null
        const pr = partes(meio)
        p.autor ??= pr.autor
        p.reu ??= pr.reu
      }
    } else {
      const ls = depois.split('\n').map(limpar).filter(Boolean)
      if (ls.length >= 5 && /^\d{2}\/\d{2}\/\d{4}$/.test(ls[1] ?? '') && ls[2] === ls[2].toUpperCase()) {
        // Painel do PJe (TRF): órgão / data / CLASSE / polo ativo / polo passivo / último movimento
        p.origens.push('pje-painel')
        p.orgao ??= ls[0]
        p.dataAutuacao ??= iso(ls[1])
        addClasse(p, ls[2])
        p.autor ??= ls[3]
        p.reu ??= ls[4]
        if (ls[5] && !RE_NUM.test(ls[5])) p.ultimoEvento ??= ls[5]
        RE_NUM.lastIndex = 0
      } else {
        p.origens.push('texto')
        if (ls[0]) p.ultimoEvento ??= ls[0].slice(0, 200)
      }
    }
    p.origens = [...new Set(p.origens)]
  })
  return { processos: [...porNumero.values()], invalidos: [...invalidos] }
}

// ── qual parte é o cliente ──────────────────────────────────────────────────
const ENTE_PUBLICO = /\b(INSS|INSTITUTO NACIONAL DO SEGURO SOCIAL|UNI[ÃA]O|FAZENDA|MUNIC[IÍ]PIO|ESTADO DE|MINIST[EÉ]RIO P[UÚ]BLICO|PREFEITURA|AUTARQUIA|CAIXA ECON[OÔ]MICA|JU[IÍ]ZO D[AEO])\b/i
const EMPRESA = /\b(LTDA|S\.?\s?\/?A\.?|EIRELI|ME|EPP|BANCO|COMPANHIA|CIA|COOPERATIVA|ASSOCIA[ÇC][AÃ]O|SEGUROS?|ELETR[OÔ]NICA|DISTRIBUIDORA|ODONTOLOGIA|AUTOM[OÓ]VEIS|EVENTOS)\b/i

/** Sugestão de lado do cliente: o escritório normalmente atua para a pessoa/empresa contra ente público ou fornecedor. */
export function sugerirLadoCliente(p: Pick<ProcessoListado, 'autor' | 'reu'>): 'autor' | 'reu' {
  const a = p.autor ?? ''
  const r = p.reu ?? ''
  if (ENTE_PUBLICO.test(a) && !ENTE_PUBLICO.test(r)) return 'reu'
  if (EMPRESA.test(a) && r && !EMPRESA.test(r) && !ENTE_PUBLICO.test(r)) return 'autor'
  return 'autor'
}

/** Nome de pessoa/empresa para cadastro: tira "e outros", siglas de órgão e sufixos de polo. */
export function nomeParaCadastro(s: string | null): string | null {
  if (!s) return null
  const n = limpar(s.replace(/\s+e outros( \(\d+\))?$/i, '').replace(/\s+-\s+(PR|PRR|PGR)\/[A-Z]{2}$/i, ''))
  return n || null
}
