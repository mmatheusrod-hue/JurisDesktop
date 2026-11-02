// Conector de comunicações processuais do Diário de Justiça Eletrônico Nacional (DJEN / Comunica PJe).
// Consulta pública por número de inscrição e UF da OAB, para um período. A cobertura depende de quais
// tribunais publicam no DJEN; o resultado NUNCA deve ser tratado como lista completa de intimações.
import { fetchWithTimeout, NetError, type FetchFn } from './http'
import type { Publication } from '../../shared/types'
import { onlyDigits } from '../../shared/cnj'
import { isValidISODate } from '../../shared/dates'

export const DJEN_BASE = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao'

export interface DjenQuery {
  numeroOab: string
  ufOab: string
  de: string
  ate: string
}

type PubItem = Omit<Publication, 'id' | 'process_id' | 'status' | 'created_at'>

export interface DjenResult {
  status: 'ok' | 'erro' | 'indisponivel'
  mensagem: string
  itens: PubItem[]
  paginas: number
}

export function djenUrl(q: DjenQuery, pagina: number, porPagina = 100, base = DJEN_BASE): string {
  const p = new URLSearchParams({
    numeroOab: q.numeroOab,
    ufOab: q.ufOab.toUpperCase(),
    dataDisponibilizacaoInicio: q.de,
    dataDisponibilizacaoFim: q.ate,
    pagina: String(pagina),
    itensPorPagina: String(porPagina)
  })
  return `${base}?${p.toString()}`
}

function pick(o: any, ...keys: string[]): any {
  for (const k of keys) if (o?.[k] !== undefined && o?.[k] !== null && o?.[k] !== '') return o[k]
  return null
}

function stripHtml(s: string): string {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function parseDjenItems(json: any): PubItem[] {
  const items: any[] = json?.items ?? json?.content ?? json?.data ?? []
  if (!Array.isArray(items)) return []
  return items.map((it) => {
    const numero = pick(it, 'numero_processo', 'numeroProcesso', 'numeroprocessocommascara')
    const data = String(pick(it, 'data_disponibilizacao', 'dataDisponibilizacao', 'datadisponibilizacao') ?? '').slice(0, 10)
    const texto = stripHtml(String(pick(it, 'texto', 'conteudo') ?? ''))
    return {
      external_id: `djen:${pick(it, 'id', 'hash') ?? `${numero}-${data}-${texto.slice(0, 40)}`}`,
      data_disponibilizacao: data,
      tribunal: pick(it, 'siglaTribunal', 'sigla_tribunal', 'tribunal'),
      numero_cnj: numero ? onlyDigits(String(numero)) || null : null,
      tipo: pick(it, 'tipoComunicacao', 'tipo_comunicacao', 'tipoDocumento'),
      orgao: pick(it, 'nomeOrgao', 'nome_orgao', 'orgao'),
      texto: texto || '(sem texto)',
      link: pick(it, 'link', 'url'),
      fonte: 'DJEN (comunicaapi.pje.jus.br)'
    }
  })
}

function normOab(v: unknown): string {
  return String(v ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^0+/, '')
}

/** Confere se a comunicação tem, entre os advogados destinatários, a OAB/UF do perfil. */
export function matchesOab(item: any, numeroOab: string, ufOab: string): boolean {
  const advs: any[] = item?.destinatarioadvogados ?? []
  if (!Array.isArray(advs) || !advs.length) return true // sem lista de advogados: mantém (filtrado pela própria API)
  const n = normOab(numeroOab)
  const uf = ufOab.toUpperCase()
  return advs.some((a) => normOab(a?.advogado?.numero_oab) === n && String(a?.advogado?.uf_oab ?? '').toUpperCase() === uf)
}

export async function consultarDjen(fetchFn: FetchFn, q: DjenQuery, maxPaginas = 10, base = DJEN_BASE): Promise<DjenResult> {
  if (!q.numeroOab || !q.ufOab) return { status: 'erro', mensagem: 'OAB/UF não informadas no perfil.', itens: [], paginas: 0 }
  if (!isValidISODate(q.de) || !isValidISODate(q.ate) || q.de > q.ate) return { status: 'erro', mensagem: 'Período inválido.', itens: [], paginas: 0 }
  if ((Date.parse(q.ate) - Date.parse(q.de)) / 86400000 > 31)
    return { status: 'erro', mensagem: 'Consulte no máximo 31 dias por vez (limites do DJEN).', itens: [], paginas: 0 }
  const itens: PubItem[] = []
  let pagina = 1
  try {
    for (; pagina <= maxPaginas; pagina++) {
      const res = await fetchWithTimeout(fetchFn, djenUrl(q, pagina, 100, base), { headers: { Accept: 'application/json' } }, 30000)
      const text = await res.text()
      if (res.status === 429) return { status: 'indisponivel', mensagem: 'Limite de requisições do DJEN atingido (20 por minuto). Aguarde 1 minuto e tente novamente.', itens, paginas: pagina - 1 }
      if (!res.ok) return { status: 'indisponivel', mensagem: `DJEN indisponível (HTTP ${res.status}).`, itens, paginas: pagina - 1 }
      let json: any
      try {
        json = JSON.parse(text)
      } catch {
        return { status: 'erro', mensagem: 'Resposta inválida do DJEN.', itens, paginas: pagina - 1 }
      }
      const raw: any[] = json?.items ?? []
      // O filtro por OAB do DJEN é por igualdade de texto; refiltramos pela OAB/UF do perfil.
      const proprios = raw.filter((it) => matchesOab(it, q.numeroOab, q.ufOab))
      itens.push(...parseDjenItems({ items: proprios }))
      // "count" não é confiável como total; a paginação termina quando a página vem incompleta.
      if (raw.length < 100) break
    }
  } catch (e) {
    const msg = e instanceof NetError ? e.message : (e as Error).message
    return { status: 'indisponivel', mensagem: `Sem acesso ao DJEN: ${msg}. Os dados locais continuam disponíveis.`, itens, paginas: pagina - 1 }
  }
  return {
    status: 'ok',
    mensagem: `${itens.length} comunicação(ões) encontrada(s) no DJEN para o período. A cobertura depende dos tribunais que publicam no DJEN; citações e intimações pessoais pelo Domicílio Judicial Eletrônico não aparecem aqui.`,
    itens,
    paginas: pagina
  }
}
