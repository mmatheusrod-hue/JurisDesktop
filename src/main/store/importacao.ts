// Aplica a importação revisada pelo usuário: cria (ou reaproveita) clientes, processos e modelos — sem duplicar.
// A pasta original só é REFERENCIADA (coluna clients.pasta); nenhum arquivo é copiado, movido ou alterado.
import { type DB, all, run, tx, nowIso, AppError } from '../db'
import * as core from './core'
import { saveTemplate } from './extras'
import { formatCnj, isValidCnj, onlyDigits } from '../../shared/cnj'
import { formatBR, todayLocal } from '../../shared/dates'
import type { PropostaInterna } from '../services/importacaoPasta'

export interface SelecaoImportacao {
  propostaId: string
  clientes: { chave: string; nome: string; tipo: 'PF' | 'PJ'; area?: string | null; assunto?: string | null; cnjs: string[] }[]
  modelos: string[]
}

export interface ResultadoImportacao {
  clientesCriados: number
  clientesExistentes: number
  processosCriados: number
  processosVinculados: number
  processosJaDeOutroCliente: string[]
  modelosCriados: number
  modelosExistentes: number
  erros: string[]
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Telefone brasileiro plausível (10 a 13 dígitos, com ou sem DDI). */
function telefoneDe(contato: string | null): string | null {
  if (!contato) return null
  const d = onlyDigits(contato)
  return d.length >= 10 && d.length <= 13 ? contato.trim() : null
}

export function aplicarImportacao(db: DB, interna: PropostaInterna, sel: SelecaoImportacao): ResultadoImportacao {
  const prop = interna.publica
  if (sel.propostaId !== prop.id) throw new AppError('PROPOSTA_DESATUALIZADA', 'A análise mudou. Analise a pasta novamente antes de importar.')
  const r: ResultadoImportacao = {
    clientesCriados: 0,
    clientesExistentes: 0,
    processosCriados: 0,
    processosVinculados: 0,
    processosJaDeOutroCliente: [],
    modelosCriados: 0,
    modelosExistentes: 0,
    erros: []
  }
  const hoje = formatBR(todayLocal())
  tx(db, () => {
    const existentes = new Map(all<{ id: number; nome: string }>(db, 'SELECT id, nome FROM clients').map((c) => [norm(c.nome), c.id]))
    for (const s of sel.clientes) {
      const p = prop.clientes.find((c) => c.chave === s.chave)
      const nome = (s.nome ?? '').trim()
      if (!p || !nome) continue
      try {
        let clientId = existentes.get(norm(nome))
        const pasta = interna.pastas.get(p.chave) ?? null
        if (clientId) {
          r.clientesExistentes++
          if (pasta) run(db, 'UPDATE clients SET pasta = COALESCE(pasta, :p) WHERE id = :id', { p: pasta, id: clientId })
        } else {
          const tel = telefoneDe(p.planilha?.contato ?? null)
          const linhas = [
            `Importado da pasta do escritório em ${hoje}.`,
            s.area ?? p.area ? `Área: ${s.area ?? p.area}` : null,
            s.assunto ?? p.assunto ? `Assunto: ${s.assunto ?? p.assunto}` : null,
            p.situacao ? `Situação indicada na pasta/planilha: ${p.situacao}` : null,
            p.planilha?.situacao && p.planilha.situacao !== p.situacao ? `Situação na planilha: ${p.planilha.situacao}` : null,
            p.parteContraria ? `Parte contrária (pelo nome da pasta): ${p.parteContraria}` : null,
            p.planilha?.valor ? `Valor informado na planilha: ${p.planilha.valor}` : null,
            p.planilha?.contato && !tel ? `Contato na planilha: ${p.planilha.contato}` : null
          ].filter(Boolean)
          const c = core.createClient(db, { tipo: s.tipo === 'PJ' ? 'PJ' : 'PF', nome, telefone: tel, observacoes: linhas.join('\n') })
          clientId = c.id
          existentes.set(norm(nome), c.id)
          if (pasta) run(db, 'UPDATE clients SET pasta = :p WHERE id = :id', { p: pasta, id: c.id })
          r.clientesCriados++
        }
        // Só números que a análise encontrou para este cliente (e com dígito verificador válido).
        const permitidos = new Map(p.cnjs.map((x) => [x.numero, x]))
        for (const n of s.cnjs.map(onlyDigits)) {
          const achado = permitidos.get(n)
          if (!achado || !isValidCnj(n)) continue
          const proc = core.findProcessByNumber(db, n)
          if (!proc) {
            core.createProcess(db, {
              numero_cnj: n,
              client_id: clientId,
              titulo: s.assunto ?? p.assunto ?? 'Processo importado da pasta do escritório',
              parte_contraria: p.parteContraria,
              observacoes: `Número encontrado em: ${achado.arquivos.join('; ')}`,
              fonte: 'importacao'
            })
            r.processosCriados++
          } else if (!proc.client_id) {
            run(db, 'UPDATE processes SET client_id = :c, updated_at = :now WHERE id = :id', { c: clientId, now: nowIso(), id: proc.id })
            r.processosVinculados++
          } else if (proc.client_id !== clientId) r.processosJaDeOutroCliente.push(formatCnj(n))
        }
      } catch (e) {
        r.erros.push(`${nome}: ${(e as Error).message}`)
      }
    }
    const nomesModelos = new Set(all<{ nome: string }>(db, 'SELECT nome FROM templates').map((t) => norm(t.nome)))
    for (const chave of sel.modelos) {
      const m = prop.modelos.find((x) => x.chave === chave)
      const texto = interna.textosModelos.get(chave)
      if (!m || !texto) continue
      if (nomesModelos.has(norm(m.nome))) {
        r.modelosExistentes++
        continue
      }
      try {
        saveTemplate(db, { nome: m.nome, categoria: 'Modelos do escritório', conteudo: texto })
        nomesModelos.add(norm(m.nome))
        r.modelosCriados++
      } catch (e) {
        r.erros.push(`Modelo ${m.nome}: ${(e as Error).message}`)
      }
    }
    run(db, 'INSERT INTO importacoes(raiz, resumo, created_at) VALUES (:raiz,:resumo,:now)', {
      raiz: prop.raiz,
      resumo: JSON.stringify({ ...r, processosJaDeOutroCliente: r.processosJaDeOutroCliente.length, erros: r.erros.length }),
      now: nowIso()
    })
    core.audit(db, 'importacao', null, 'pasta importada', `${r.clientesCriados} cliente(s), ${r.processosCriados} processo(s), ${r.modelosCriados} modelo(s)`)
  })
  return r
}
