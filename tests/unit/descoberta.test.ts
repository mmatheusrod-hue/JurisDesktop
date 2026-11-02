import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase, schemaVersion, type DB } from '../../src/main/db'
import * as core from '../../src/main/store/core'
import * as ex from '../../src/main/store/extras'
import * as disc from '../../src/main/store/discovery'
import { runDiscovery, diasDoPeriodo } from '../../src/main/services/discovery'
import { listConnectors } from '../../src/main/connectors/registry'
import { computeCheckDigits } from '../../src/shared/cnj'
import { addDays, todayLocal } from '../../src/shared/dates'

function cnj(seq: string, tr = '26', j = '8', origem = '0100') {
  return `${seq}${computeCheckDigits(seq, '2026', j, tr, origem)}2026${j}${tr}${origem}`
}
const A = cnj('0000101')
const B = cnj('0000202', '15', '5', '0089')
const C = cnj('0000303')

let db: DB
beforeEach(() => {
  db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-desc-')), 'juris.db'))
  core.saveProfile(db, { oab_numero: '999001', oab_uf: 'SP' })
})

const hoje = todayLocal()
const d1 = addDays(hoje, -1)
const d2 = addDays(hoje, -2)

/** DJEN simulado: comunicações por dia; responde 429 uma vez no dia d1. */
function djenSimulado() {
  const calls: string[] = []
  let deu429 = false
  const porDia: Record<string, { numero: string; id: number; oab?: string }[]> = {
    [hoje]: [{ numero: A, id: 1 }],
    [d1]: [{ numero: A, id: 2 }, { numero: B, id: 3 }, { numero: C, id: 9, oab: '123' }],
    [d2]: [{ numero: B, id: 4 }]
  }
  const fetchFn: any = async (url: string) => {
    calls.push(url)
    const dia = new URL(url).searchParams.get('dataDisponibilizacaoInicio')!
    if (dia === d1 && !deu429) {
      deu429 = true
      return new Response('limite', { status: 429 })
    }
    const items = (porDia[dia] ?? []).map((x) => ({
      id: x.id,
      data_disponibilizacao: dia,
      siglaTribunal: x.numero === B ? 'TRT15' : 'TJSP',
      tipoComunicacao: 'Intimação',
      nomeOrgao: 'Vara simulada',
      texto: 'Intime-se.',
      numero_processo: x.numero,
      destinatarioadvogados: [{ advogado: { numero_oab: x.oab ?? '999001', uf_oab: 'SP' } }]
    }))
    return new Response(JSON.stringify({ status: 'success', count: items.length, items }), { status: 200 })
  }
  return { fetchFn, calls }
}

describe('Descoberta de processos pela OAB (DJEN dia a dia)', () => {
  it('migração v2 é aditiva e registra conectores com cobertura declarada', () => {
    expect(schemaVersion(db)).toBe(2)
    const c = listConnectors(db)
    expect(c.find((x) => x.id === 'djen')?.buscaPorOab).toBe('parcial')
    expect(c.find((x) => x.id === 'datajud')?.buscaPorOab).toBe('nao')
    expect(c.find((x) => x.id === 'fornecedor-licenciado')?.estado).toBe('requer_contrato')
  })

  it('varre os dias, elimina duplicados, reconhece processo já cadastrado e espera após 429', async () => {
    const jaCadastrado = core.createProcess(db, { numero_cnj: B })
    const { fetchFn, calls } = djenSimulado()
    const esperas: number[] = []
    const progresso: number[] = []
    const r = await runDiscovery(db, { de: d2, ate: hoje, fetchFn, sleep: async (ms) => void esperas.push(ms), onProgress: (p) => progresso.push(p.feitos) })
    expect(r.status).toBe('concluida')
    expect(r.dias_total).toBe(3)
    expect(r.dias_ok).toBe(3)
    expect(r.novos).toBe(1) // A (C é de outra OAB e é descartado)
    expect(r.existentes).toBe(1) // B já cadastrado
    expect(r.encontrados).toBe(2)
    expect(esperas).toContain(60000)
    expect(calls).toHaveLength(4) // 3 dias + 1 repetição após 429
    expect(progresso.at(-1)).toBe(3)
    const lista = disc.listDiscovered(db)
    expect(lista.map((x) => x.numero_cnj).sort()).toEqual([A, B].sort())
    expect(lista.find((x) => x.numero_cnj === A)?.ocorrencias).toBe(2)
    expect(lista.find((x) => x.numero_cnj === B)).toMatchObject({ status: 'importado', process_id: jaCadastrado.id })
    expect(ex.listPublications(db).length).toBe(4)
  })

  it('importa descobertos para Meus processos com as comunicações como movimentações; ignora sob pedido', async () => {
    const { fetchFn } = djenSimulado()
    await runDiscovery(db, { de: d2, ate: hoje, fetchFn, sleep: async () => {} })
    const pend = disc.listDiscovered(db, { status: 'pendente' })
    expect(pend).toHaveLength(2)
    const a = pend.find((x) => x.numero_cnj === A)!
    const res = disc.importDiscovered(db, [a.id])
    expect(res.importados).toBe(1)
    const proc = core.findProcessByNumber(db, A)!
    expect(proc.fonte).toBe('djen')
    expect(core.listMovements(db, proc.id)).toHaveLength(2)
    const b = pend.find((x) => x.numero_cnj === B)!
    disc.setDiscoveredStatus(db, [b.id], 'ignorado')
    expect(disc.discoveredCounts(db)).toMatchObject({ pendente: 0, importado: 1, ignorado: 1 })
  })

  it('cancela, marca interrompida e retoma sem repetir dias concluídos', async () => {
    const { fetchFn, calls } = djenSimulado()
    let n = 0
    const r1 = await runDiscovery(db, { de: d2, ate: hoje, fetchFn, sleep: async () => {}, cancelado: () => n++ >= 1 })
    expect(r1.status).toBe('cancelada')
    const antes = calls.length
    const r2 = await runDiscovery(db, { de: d2, ate: hoje, fetchFn, sleep: async () => {}, retomarRunId: r1.id })
    expect(r2.status).toBe('concluida')
    expect(r2.dias_ok).toBe(3)
    expect(calls.length - antes).toBeLessThanOrEqual(3)
  })

  it('valida período e calcula dias do mais recente ao mais antigo', async () => {
    expect(diasDoPeriodo('2026-11-01', '2026-11-03')).toEqual(['2026-11-03', '2026-11-02', '2026-11-01'])
    await expect(runDiscovery(db, { de: hoje, ate: addDays(hoje, 1), fetchFn: (async () => new Response('[]')) as any })).rejects.toThrow(/futura/)
    await expect(runDiscovery(db, { de: addDays(hoje, -500), ate: hoje, fetchFn: (async () => new Response('[]')) as any })).rejects.toThrow(/máximo/)
  })
})
