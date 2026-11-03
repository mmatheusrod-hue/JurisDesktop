// Resumo organizado de intimações no processo principal: aplica o calendário forense configurado para sugerir
// o vencimento dos prazos que começam a contar da própria intimação.
import { type DB, get, AppError } from '../db'
import { resumirIntimacao, type ResumoIntimacao, type PrazoExtraido } from '../../shared/resumoIntimacao'
import { calcularPrazo, type MarcoTipo } from '../../shared/prazos'
import { isValidISODate } from '../../shared/dates'
import { calendarConfig } from '../store/prazos'

export interface PrazoComVencimento extends PrazoExtraido {
  marco: string | null
  marcoTipo: MarcoTipo | null
  vencimento: string | null
  regra: string | null
}

export interface ResumoComVencimentos extends Omit<ResumoIntimacao, 'prazos'> {
  prazos: PrazoComVencimento[]
  origem: { data: string | null; fonte: string | null }
}

export function resumirComVencimentos(
  db: DB,
  texto: string,
  o: { data?: string | null; fonte?: string | null; orgao?: string | null; tipo?: string | null } = {}
): ResumoComVencimentos {
  const r = resumirIntimacao(texto, { orgao: o.orgao, tipoComunicacao: o.tipo })
  const marco = o.data && isValidISODate(o.data.slice(0, 10)) ? o.data.slice(0, 10) : null
  // DJEN informa a data de DISPONIBILIZAÇÃO: a publicação é o 1º dia útil seguinte (Lei 11.419/2006).
  // Fonte pode vir como 'djen' (movimentação) ou 'DJEN (comunicaapi.pje.jus.br)' (publicação).
  const marcoTipo: MarcoTipo = /djen/i.test(o.fonte ?? '') ? 'disponibilizacao_dje' : 'dia_do_comeco'
  const cal = calendarConfig(db)
  const prazos = r.prazos.map((p): PrazoComVencimento => {
    if (p.inicio !== 'desta_intimacao' || !marco) return { ...p, marco: null, marcoTipo: null, vencimento: null, regra: null }
    try {
      const c = calcularPrazo({ marco, marcoTipo, dias: p.dias, contagem: p.contagem, calendario: cal })
      return { ...p, marco, marcoTipo, vencimento: c.vencimento, regra: c.regra }
    } catch {
      return { ...p, marco, marcoTipo, vencimento: null, regra: null }
    }
  })
  return { ...r, prazos, origem: { data: marco, fonte: o.fonte ?? null } }
}

export function textoDaMovimentacao(db: DB, id: number) {
  const m = get<{ id: number; process_id: number; data: string; descricao: string; complemento: string | null; fonte: string }>(
    db,
    'SELECT id, process_id, data, descricao, complemento, fonte FROM movements WHERE id = :id',
    { id }
  )
  if (!m) throw new AppError('NAO_ENCONTRADO', 'Movimentação não encontrada.')
  return m
}

/** Instrução para a IA (opcional): explicar em linguagem simples, sem inventar e sem parecer jurídico conclusivo. */
export const INSTRUCAO_EXPLICAR = `Explique esta intimação para um(a) advogado(a) brasileiro(a) de forma organizada e fácil de ler, em português.
Use exatamente estas seções, com marcadores curtos:
1. Em resumo (2 a 4 frases: o que o juiz decidiu ou determinou);
2. O que fazer agora (providências, quem deve agir e em quantos dias — diga se o prazo já começou ou depende de evento futuro);
3. Prazos citados (lista com dias, contagem e finalidade);
4. Valores e datas citados;
5. Pontos de atenção (riscos, ambiguidades, o que conferir no processo).
Regras: use somente o que está no texto; não invente fatos, números, jurisprudência ou datas; quando algo não estiver claro, diga "não está claro no texto". Não calcule vencimentos (o sistema faz isso).`
