// Cadastro em lote a partir de uma lista de processos colada (PJe, e-SAJ, eproc, TRT). Revisável e sem duplicar:
// processo existente é completado (só campos vazios) e ligado ao cliente se ainda não tiver; cliente é reaproveitado pelo nome.
import { type DB, all, get, run, tx, nowIso } from '../db'
import * as core from './core'
import { createEvent } from './prazos'
import { lerListaProcessos, sugerirLadoCliente, nomeParaCadastro, type ProcessoListado } from '../../shared/listaProcessos'
import { formatBR, todayLocal } from '../../shared/dates'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
const PARTICULAS = new Set(['de', 'da', 'do', 'dos', 'das', 'e'])
function tituloCase(s: string): string {
  if (s !== s.toUpperCase() || /^([A-Z]\.\s*)+$/.test(s.trim())) return s
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && PARTICULAS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
}
const EMPRESA = /\b(LTDA|S\.?\s?\/?A\.?|EIRELI|ME|EPP|BANCO|COMPANHIA|CIA|COOPERATIVA|ASSOCIA[ÇC][AÃ]O|SEGUROS?|ELETR[OÔ]NICA|DISTRIBUIDORA|ODONTOLOGIA|AUTOM[OÓ]VEIS|EVENTOS|ENTERTAINMENT|UNIBANCO|HAPVIDA|UNIMED|CARROS)\b/i
const ORIGEM_ROTULO: Record<string, string> = { 'pje-painel': 'PJe', esaj: 'e-SAJ', tabela: 'eproc/PJe', 'pje-trt': 'PJe-JT', texto: 'texto' }

export interface ItemProposto extends ProcessoListado {
  processoId: number | null
  clienteAtualId: number | null
  ladoSugerido: 'autor' | 'reu' | null
  clienteSugerido: string | null
  confira: string | null
}

/** Lê a lista e indica o que já existe e qual cliente/lado é sugerido (o usuário confirma na tela). */
export function prepararLista(db: DB, texto: string): { itens: ItemProposto[]; invalidos: string[] } {
  const { processos, invalidos } = lerListaProcessos(texto)
  const itens = processos.map((p): ItemProposto => {
    const proc = core.findProcessByNumber(db, p.numero)
    const temPartes = !!(p.autor && p.reu)
    const lado = temPartes ? sugerirLadoCliente(p) : null
    const nome = lado ? nomeParaCadastro(lado === 'autor' ? p.autor : p.reu) : null
    let confira: string | null = null
    if (temPartes && EMPRESA.test(p.autor!) && EMPRESA.test(p.reu!)) confira = 'As duas partes são empresas: confira qual delas é o cliente.'
    else if (!temPartes) confira = 'A lista não traz as partes: o processo entra sem cliente (vincule depois).'
    else if (nome && /^([A-Z]\.\s*){2,}$/.test(nome)) confira = 'Nome abreviado (segredo de justiça ou menor): ajuste se quiser.'
    return { ...p, processoId: proc?.id ?? null, clienteAtualId: proc?.client_id ?? null, ladoSugerido: lado, clienteSugerido: nome ? tituloCase(nome) : null, confira }
  })
  return { itens, invalidos }
}

export interface SelecaoLista {
  numero: string
  /** Nome do cliente a vincular (null = sem cliente). */
  cliente: string | null
  lado: 'autor' | 'reu' | null
}

export interface ResultadoLista {
  processosCriados: number
  processosAtualizados: number
  clientesCriados: number
  clientesReaproveitados: number
  audienciasCriadas: number
  semCliente: number
  erros: string[]
}

export function importarListaProcessos(db: DB, itens: ItemProposto[], sel: SelecaoLista[], o: { criarAudiencias?: boolean; agora?: Date } = {}): ResultadoLista {
  const r: ResultadoLista = { processosCriados: 0, processosAtualizados: 0, clientesCriados: 0, clientesReaproveitados: 0, audienciasCriadas: 0, semCliente: 0, erros: [] }
  const hoje = formatBR(todayLocal())
  const agoraIso = (o.agora ?? new Date()).toISOString().slice(0, 16)
  tx(db, () => {
    const clientes = new Map(all<{ id: number; nome: string }>(db, 'SELECT id, nome FROM clients').map((c) => [norm(c.nome), c.id]))
    for (const s of sel) {
      const p = itens.find((x) => x.numero === s.numero)
      if (!p) continue
      try {
        // Cliente
        let clientId: number | null = null
        const nome = s.cliente?.trim() ? tituloCase(s.cliente.trim()) : null
        if (nome) {
          clientId = clientes.get(norm(nome)) ?? null
          if (clientId) r.clientesReaproveitados++
          else {
            const c = core.createClient(db, { tipo: EMPRESA.test(nome) ? 'PJ' : 'PF', nome, observacoes: `Cadastrado a partir da lista de processos colada em ${hoje}.` })
            clientId = c.id
            clientes.set(norm(nome), c.id)
            r.clientesCriados++
          }
        } else r.semCliente++
        const contraria = s.lado ? nomeParaCadastro(s.lado === 'autor' ? p.reu : p.autor) : null
        const obs = [
          `Importado de lista colada (${p.origens.map((x) => ORIGEM_ROTULO[x] ?? x).join(', ')}) em ${hoje}.`,
          p.autor || p.reu ? `Partes: ${p.autor ?? '?'} x ${p.reu ?? '?'}` : null,
          p.dataAutuacao ? `Autuação: ${formatBR(p.dataAutuacao)}` : null,
          p.relator ? `Relator: ${p.relator}` : null,
          p.ultimoEvento ? `Último evento na lista: ${p.ultimoEvento}` : null,
          p.situacao ? `Situação na lista: ${p.situacao}` : null,
          p.outrosAdvogados.length ? `Outros advogados: ${[...new Set(p.outrosAdvogados)].join(', ')}` : null
        ]
          .filter(Boolean)
          .join('\n')
        const classe = p.classes.map(tituloCase).join(' / ') || null
        const orgao = [p.orgao, p.foro].filter(Boolean).join(' — ') || null
        const assuntos = p.assuntos ? p.assuntos.slice(0, 600) : null
        let procId = p.processoId ?? core.findProcessByNumber(db, p.numero)?.id ?? null
        if (!procId) {
          procId = core.createProcess(db, {
            numero_cnj: p.numero,
            client_id: clientId,
            titulo: p.classes[0] ? tituloCase(p.classes[0]) : null,
            polo: s.lado === 'autor' ? 'ativo' : s.lado === 'reu' ? 'passivo' : null,
            parte_contraria: contraria ? tituloCase(contraria) : null,
            orgao_julgador: orgao,
            classe,
            assuntos,
            observacoes: obs,
            fonte: 'importacao'
          }).id
          r.processosCriados++
        } else {
          const atual = core.getProcess(db, procId)
          run(
            db,
            `UPDATE processes SET client_id = COALESCE(client_id, :c), classe = COALESCE(classe, :classe), assuntos = COALESCE(assuntos, :assuntos),
             orgao_julgador = COALESCE(orgao_julgador, :orgao), parte_contraria = COALESCE(parte_contraria, :pc), polo = COALESCE(polo, :polo),
             observacoes = CASE WHEN observacoes IS NULL OR observacoes = '' THEN :obs ELSE observacoes || char(10) || :obs END, updated_at = :now WHERE id = :id`,
            {
              c: clientId,
              classe,
              assuntos,
              orgao,
              pc: contraria ? tituloCase(contraria) : null,
              polo: s.lado === 'autor' ? 'ativo' : s.lado === 'reu' ? 'passivo' : null,
              obs: atual.observacoes?.includes(obs.split('\n')[0]) ? '' : obs,
              now: nowIso(),
              id: procId
            }
          )
          r.processosAtualizados++
        }
        // Audiência futura informada na lista → compromisso na agenda (uma vez só).
        if (o.criarAudiencias !== false && p.audiencia && p.audiencia > agoraIso) {
          const ja = get(db, "SELECT 1 AS x FROM events WHERE process_id = :p AND tipo = 'audiencia' AND inicio = :i", { p: procId, i: p.audiencia })
          if (!ja) {
            createEvent(db, {
              titulo: `Audiência — ${p.formatado}`,
              tipo: 'audiencia',
              inicio: p.audiencia,
              process_id: procId,
              client_id: clientId,
              local: p.orgao,
              descricao: 'Data informada na lista do PJe colada no Juris Desktop. Confira no sistema do tribunal.',
              lembrete_min: 1440
            })
            r.audienciasCriadas++
          }
        }
      } catch (e) {
        r.erros.push(`${p.formatado}: ${(e as Error).message}`)
      }
    }
    core.audit(db, 'importacao', null, 'lista de processos', `${r.processosCriados} criado(s), ${r.processosAtualizados} atualizado(s), ${r.clientesCriados} cliente(s)`)
  })
  return r
}
