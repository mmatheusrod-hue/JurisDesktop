// Conector da API Pública do DataJud (CNJ) — consulta de metadados e movimentações por número CNJ.
// Documentação: https://datajud-wiki.cnj.jus.br/api-publica/
// Limitações: não há busca por advogado/OAB; processos sob sigilo não são retornados; há defasagem entre o
// tribunal e o DataJud. O uso deve observar os termos da API (ver docs/MAPA_APIS.md).
import { fetchWithTimeout, NetError, type FetchFn } from './http'
import type { SyncApplyInput } from '../store/core'
import { onlyDigits, tribunalFromCnj } from '../../shared/cnj'

export const DATAJUD_BASE = 'https://api-publica.datajud.cnj.jus.br'

/**
 * Chave pública divulgada pelo CNJ na wiki da API Pública (pode ser alterada pelo CNJ a qualquer momento;
 * o usuário pode atualizá-la em Configurações → Integrações).
 */
export const DATAJUD_PUBLIC_KEY_DEFAULT = 'cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw=='
export const DATAJUD_KEY_SOURCE = 'https://datajud-wiki.cnj.jus.br/api-publica/acesso'
export const DATAJUD_TERMOS =
  'A API Pública do DataJud só pode ser usada para fins legais, não comerciais e autorizados; é proibido modificar, distribuir, vender ou explorar comercialmente os dados, e a fonte "CNJ / DataJud" deve ser citada (Portaria CNJ nº 160/2020, alterada pela Portaria nº 374/2026, art. 4º; Termo de Uso da API Pública). Limite: 120 requisições por minuto.'

interface DjMovimento {
  codigo?: number
  nome?: string
  dataHora?: string
  complementosTabelados?: { codigo?: number; valor?: number | string; nome?: string; descricao?: string }[]
}
interface DjSource {
  numeroProcesso?: string
  classe?: { codigo?: number; nome?: string }
  tribunal?: string
  grau?: string
  dataAjuizamento?: string
  dataHoraUltimaAtualizacao?: string
  orgaoJulgador?: { codigo?: number; nome?: string }
  assuntos?: ({ codigo?: number; nome?: string } | { codigo?: number; nome?: string }[])[]
  movimentos?: DjMovimento[]
  sistema?: { nome?: string }
  formato?: { nome?: string }
}
interface DjResponse {
  hits?: { total?: { value?: number }; hits?: { _source?: DjSource }[] }
}

export function datajudUrl(alias: string): string {
  return `${DATAJUD_BASE}/api_publica_${alias}/_search`
}

export function parseDatajud(resp: DjResponse): SyncApplyInput {
  const hits = resp.hits?.hits ?? []
  if (!hits.length) {
    return {
      status: 'nao_encontrado',
      fonte: 'datajud',
      mensagem:
        'Processo não localizado na API Pública DataJud. Possíveis causas: segredo de justiça/sigilo, defasagem de envio pelo tribunal ou número ainda não indexado. Cadastre as movimentações manualmente se necessário.'
    }
  }
  const sources = hits.map((h) => h._source ?? {})
  const first = sources[0]
  const assuntos = new Set<string>()
  for (const s of sources)
    for (const a of s.assuntos ?? []) {
      const list = Array.isArray(a) ? a : [a]
      for (const x of list) if (x?.nome) assuntos.add(x.nome)
    }
  const movimentos: NonNullable<SyncApplyInput['dados']>['movimentos'] = []
  let lastUpdate: string | null = null
  for (const s of sources) {
    if (s.dataHoraUltimaAtualizacao && (!lastUpdate || s.dataHoraUltimaAtualizacao > lastUpdate)) lastUpdate = s.dataHoraUltimaAtualizacao
    for (const m of s.movimentos ?? []) {
      if (!m.dataHora || !m.nome) continue
      const comps = (m.complementosTabelados ?? [])
        .map((c) => [c.nome, c.descricao ?? c.valor].filter((x) => x !== undefined && x !== null && x !== '').join(': '))
        .filter(Boolean)
      const prefix = sources.length > 1 && s.grau ? `[${s.grau}] ` : ''
      movimentos.push({ data: m.dataHora, descricao: m.nome, codigo: m.codigo ?? null, complemento: (prefix + comps.join('; ')).trim() || null })
    }
  }
  const graus = [...new Set(sources.map((s) => s.grau).filter(Boolean))].join(', ')
  return {
    status: 'ok',
    fonte: 'datajud',
    mensagem: `Consulta concluída — fonte: CNJ / DataJud${graus ? ` (graus: ${graus})` : ''}.`,
    dados: {
      classe: first.classe?.nome ?? null,
      orgao_julgador: first.orgaoJulgador?.nome ?? null,
      assuntos: assuntos.size ? [...assuntos].join('; ') : null,
      tribunal: first.tribunal ?? null,
      last_source_update: lastUpdate,
      movimentos
    }
  }
}

export async function consultarDatajud(fetchFn: FetchFn, apiKey: string, numero: string): Promise<SyncApplyInput> {
  const digits = onlyDigits(numero)
  const trib = tribunalFromCnj(digits)
  if (!trib?.datajudAlias) {
    return { status: 'nao_suportado', fonte: 'datajud', mensagem: `O tribunal ${trib?.sigla ?? 'deste número'} não possui endpoint na API Pública DataJud.` }
  }
  if (!apiKey) {
    return { status: 'erro', fonte: 'datajud', mensagem: 'Chave da API Pública DataJud não configurada (Configurações → Integrações).' }
  }
  try {
    const res = await fetchWithTimeout(
      fetchFn,
      datajudUrl(trib.datajudAlias),
      {
        method: 'POST',
        headers: { Authorization: `APIKey ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ size: 10, query: { match: { numeroProcesso: digits } } })
      },
      // O CNJ responde em 7–55 s em média (medido em 02/11/2026); damos margem.
      90000
    )
    const text = await res.text()
    if (res.status === 401 || res.status === 403)
      return { status: 'erro', fonte: 'datajud', mensagem: `A API DataJud recusou a chave (HTTP ${res.status}). Atualize a chave pública em Configurações → Integrações.` }
    if (res.status === 429) return { status: 'indisponivel', fonte: 'datajud', mensagem: 'Limite de requisições da API DataJud atingido. Tente novamente mais tarde.' }
    if (!res.ok) return { status: 'indisponivel', fonte: 'datajud', mensagem: `API DataJud indisponível (HTTP ${res.status}).` }
    let json: DjResponse
    try {
      json = JSON.parse(text)
    } catch {
      return { status: 'erro', fonte: 'datajud', mensagem: 'Resposta inválida da API DataJud.' }
    }
    return parseDatajud(json)
  } catch (e) {
    const msg = e instanceof NetError ? e.message : (e as Error).message
    return { status: 'indisponivel', fonte: 'datajud', mensagem: `Sem acesso à API DataJud: ${msg}. Os dados locais continuam disponíveis.` }
  }
}
