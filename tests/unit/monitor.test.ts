import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { monitorDue, monitorRange, MONITOR_INICIAL, type MonitorState } from '../../src/shared/monitor'
import { openDatabase, type DB } from '../../src/main/db'
import * as core from '../../src/main/store/core'
import * as pz from '../../src/main/store/prazos'
import * as ex from '../../src/main/store/extras'
import { runDjenMonitor } from '../../src/main/services/monitor'
import { computeCheckDigits } from '../../src/shared/cnj'

const at = (s: string) => new Date(s)

describe('Regras do monitoramento DJEN', () => {
  it('só roda quando ativo e uma vez por dia, com nova tentativa após 1 hora', () => {
    const now = at('2026-11-03T09:00:00')
    expect(monitorDue(MONITOR_INICIAL, now, false).due).toBe(false)
    expect(monitorDue(MONITOR_INICIAL, now, true).due).toBe(true)
    const okHoje: MonitorState = { ...MONITOR_INICIAL, ultimoDiaOk: '2026-11-03', ultimaTentativa: '2026-11-03T08:00:00' }
    expect(monitorDue(okHoje, now, true).due).toBe(false)
    const falhou: MonitorState = { ...MONITOR_INICIAL, ultimoDiaOk: '2026-11-02', ultimaTentativa: new Date(now.getTime() - 30 * 60000).toISOString(), ultimoStatus: 'indisponivel' }
    expect(monitorDue(falhou, now, true).due).toBe(false)
    expect(monitorDue(falhou, new Date(now.getTime() + 31 * 60000), true).due).toBe(true)
  })
  it('consulta desde a véspera do último dia verificado, com limites', () => {
    expect(monitorRange(MONITOR_INICIAL, '2026-11-03')).toEqual({ de: '2026-10-27', ate: '2026-11-03' })
    expect(monitorRange({ ...MONITOR_INICIAL, ultimoDiaOk: '2026-11-02' }, '2026-11-03')).toEqual({ de: '2026-11-01', ate: '2026-11-03' })
    expect(monitorRange({ ...MONITOR_INICIAL, ultimoDiaOk: '2026-06-01' }, '2026-11-03')).toEqual({ de: '2026-10-04', ate: '2026-11-03' })
  })
})

function cnj(seq: string) {
  return `${seq}${computeCheckDigits(seq, '2026', '8', '26', '0100')}2026826` + '0100'
}

describe('Serviço de monitoramento (DJEN simulado)', () => {
  let db: DB
  beforeEach(() => {
    db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-mon-')), 'juris.db'))
    core.saveProfile(db, { oab_numero: '999001', oab_uf: 'SP' })
  })

  const item = (id: number, numero: string, oab = '999001') => ({
    id,
    data_disponibilizacao: '2026-11-03',
    siglaTribunal: 'TJSP',
    tipoComunicacao: 'Intimação',
    nomeOrgao: '1ª Vara Cível',
    texto: 'Intime-se a parte autora para manifestação no prazo de 15 (quinze) dias.',
    numero_processo: numero,
    link: 'https://comunica.pje.jus.br/x',
    destinatarioadvogados: [{ advogado: { numero_oab: oab, uf_oab: 'SP' } }]
  })

  it('registra publicações novas, vincula ao processo, gera alerta e não repete no mesmo dia', async () => {
    const proc = core.createProcess(db, { numero_cnj: cnj('0004444') })
    const calls: string[] = []
    const fetchFn: any = async (url: string) => {
      calls.push(url)
      return new Response(JSON.stringify({ status: 'success', count: 3, items: [item(1, proc.numero_cnj), item(2, cnj('0005555')), item(3, cnj('0006666'), '111111')] }), { status: 200 })
    }
    core.setSetting(db, 'djen.monitorAutomatico', true)
    const now = at('2026-11-03T10:00:00')
    const r = await runDjenMonitor(db, fetchFn, { now })
    expect(r.executado).toBe(true)
    expect(r.status).toBe('ok')
    expect(r.novas).toBe(2) // a publicação de outra OAB é descartada
    expect(calls[0]).toContain('numeroOab=999001')
    expect(calls[0]).toContain('dataDisponibilizacaoInicio=2026-10-27')
    const movs = core.listMovements(db, proc.id)
    expect(movs).toHaveLength(1)
    expect(movs[0].fonte).toBe('djen')
    expect(movs[0].relevante).toBe(1)
    const alerts = pz.listAlerts(db, { naoLidos: true })
    expect(alerts.find((a) => a.ref_tipo === 'publicacao')?.titulo).toMatch(/2 nova/)
    expect(ex.listPublications(db, { status: 'nova' })).toHaveLength(2)

    const again = await runDjenMonitor(db, fetchFn, { now: at('2026-11-03T15:00:00') })
    expect(again.executado).toBe(false)
    const forced = await runDjenMonitor(db, fetchFn, { now: at('2026-11-03T15:00:00'), force: true })
    expect(forced.novas).toBe(0)
    expect(core.listMovements(db, proc.id)).toHaveLength(1)
  })

  it('registra falha sem perder dados e respeita o intervalo de nova tentativa', async () => {
    core.setSetting(db, 'djen.monitorAutomatico', true)
    const offline: any = async () => {
      throw new TypeError('fetch failed')
    }
    const r = await runDjenMonitor(db, offline, { now: at('2026-11-03T10:00:00') })
    expect(r.status).toBe('indisponivel')
    const st = core.getSetting<MonitorState>(db, 'djen.monitor', MONITOR_INICIAL)
    expect(st.ultimoDiaOk).toBeNull()
    expect(st.ultimoStatus).toBe('indisponivel')
    expect((await runDjenMonitor(db, offline, { now: at('2026-11-03T10:30:00') })).executado).toBe(false)
  })

  it('não executa quando desativado', async () => {
    const r = await runDjenMonitor(db, (async () => new Response('[]')) as any, { now: at('2026-11-03T10:00:00') })
    expect(r.executado).toBe(false)
  })
})
