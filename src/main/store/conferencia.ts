// Pendências de conferência: movimentações/publicações relevantes ainda não analisadas, com prazos SUGERIDOS.
// Nada aqui cria prazo: o advogado revisa, confirma (cria o prazo) ou descarta ("não gera prazo").
import { type DB, all } from '../db'
import { sugerirPrazos, type Sugestao } from '../../shared/sugestoes'
import { calcularPrazo, type MarcoTipo } from '../../shared/prazos'
import { isValidISODate } from '../../shared/dates'
import { calendarConfig } from './prazos'
import { resumirIntimacao } from '../../shared/resumoIntimacao'

export interface SugestaoComVencimento extends Sugestao {
  marcoTipo: MarcoTipo
  marco: string
  vencimento: string | null
  regra: string | null
  avisos: string[]
}

export interface PendenciaConferencia {
  movement_id: number
  process_id: number
  numero_cnj: string
  processo_titulo: string | null
  cliente_nome: string | null
  data: string
  descricao: string
  complemento: string | null
  fonte: string
  /** Uma linha legível gerada pelo resumo por regras. */
  manchete: string
  sugestoes: SugestaoComVencimento[]
}

export function pendenciasConferencia(db: DB, limit = 200): PendenciaConferencia[] {
  const rows = all<Omit<PendenciaConferencia, 'sugestoes' | 'manchete'>>(
    db,
    `SELECT m.id AS movement_id, m.process_id, p.numero_cnj, p.titulo AS processo_titulo, c.nome AS cliente_nome,
            m.data, m.descricao, m.complemento, m.fonte
     FROM movements m JOIN processes p ON p.id = m.process_id LEFT JOIN clients c ON c.id = p.client_id
     WHERE m.relevante = 1 AND m.analisada = 0 AND p.status = 'ativo'
     ORDER BY m.data DESC, m.id DESC LIMIT :limit`,
    { limit }
  )
  const cal = calendarConfig(db)
  return rows.map((r) => {
    const marco = r.data.slice(0, 10)
    // Comunicação do DJEN: a data é de disponibilização (publicação = 1º dia útil seguinte).
    const marcoTipo: MarcoTipo = r.fonte === 'djen' ? 'disponibilizacao_dje' : 'dia_do_comeco'
    const sugestoes = sugerirPrazos(`${r.descricao} ${r.complemento ?? ''}`).map((s) => {
      let vencimento: string | null = null
      let regra: string | null = null
      let avisos: string[] = []
      if (s.dias && isValidISODate(marco)) {
        try {
          const c = calcularPrazo({ marco, marcoTipo, dias: s.dias, contagem: s.contagem, calendario: cal })
          vencimento = c.vencimento
          regra = c.regra
          avisos = c.avisos
        } catch {
          /* sem vencimento sugerido */
        }
      }
      return { ...s, marcoTipo, marco, vencimento, regra, avisos }
    })
    const manchete = resumirIntimacao(`${r.descricao}. ${r.complemento ?? ''}`).manchete
    return { ...r, manchete, sugestoes }
  })
}

export function contarPendencias(db: DB): number {
  return (
    all<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM movements m JOIN processes p ON p.id = m.process_id WHERE m.relevante = 1 AND m.analisada = 0 AND p.status = 'ativo'"
    )[0]?.n ?? 0
  )
}
