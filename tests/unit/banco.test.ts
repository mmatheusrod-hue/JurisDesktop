import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase, integrityCheck, type DB } from '../../src/main/db'
import * as core from '../../src/main/store/core'
import * as pz from '../../src/main/store/prazos'
import * as ex from '../../src/main/store/extras'
import { createBackup, inspectBackup, replaceDatabaseFile } from '../../src/main/services/backup'
import { computeCheckDigits } from '../../src/shared/cnj'
import { todayLocal, addDays } from '../../src/shared/dates'

function cnj(seq: string, tr = '26', ano = '2024') {
  return `${seq}${computeCheckDigits(seq, ano, '8', tr, '0100')}${ano}8${tr}0100`
}

let dir: string
let db: DB
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'juris-test-'))
  db = openDatabase(join(dir, 'juris.db'))
  ex.seedTemplates(db)
})

describe('Perfil local pela OAB', () => {
  it('salva e valida OAB/UF (sem senha)', () => {
    expect(core.getProfile(db)).toBeNull()
    expect(() => core.saveProfile(db, { oab_numero: 'abc', oab_uf: 'SP' })).toThrow(/OAB/)
    expect(() => core.saveProfile(db, { oab_numero: '123456', oab_uf: 'XX' })).toThrow(/UF/)
    const p = core.saveProfile(db, { oab_numero: '123.456', oab_uf: 'sp' })
    expect(p).toMatchObject({ oab_numero: '123456', oab_uf: 'SP' })
  })
})

describe('Clientes e processos', () => {
  it('CRUD de clientes com validação e proteção de duplicidade', () => {
    const c = core.createClient(db, { tipo: 'PF', nome: 'Maria Teste', documento: '529.982.247-25', email: 'maria@exemplo.com' })
    expect(c.documento).toBe('52998224725')
    expect(() => core.createClient(db, { tipo: 'PF', nome: 'Outra', documento: '52998224725' })).toThrow(/Já existe/)
    expect(() => core.createClient(db, { tipo: 'PF', nome: 'X', documento: '123' })).toThrow(/CPF/)
    const u = core.updateClient(db, c.id, { tipo: 'PF', nome: 'Maria T. Silva', telefone: '(11) 90000-0000' })
    expect(u.nome).toBe('Maria T. Silva')
    expect(core.listClients(db, { q: 'silva' })).toHaveLength(1)
    expect(core.listClients(db, { q: '529982' })).toHaveLength(1)
  })
  it('processos: validação CNJ, duplicidade, tribunal e exclusão protegida do cliente', () => {
    const c = core.createClient(db, { tipo: 'PF', nome: 'João' })
    const p = core.createProcess(db, { numero_cnj: cnj('0001234'), client_id: c.id, titulo: 'Ação de cobrança' })
    expect(p.tribunal).toBe('TJSP')
    expect(p.sync_status).toBe('nunca')
    expect(() => core.createProcess(db, { numero_cnj: cnj('0001234') })).toThrow(/já está cadastrado/)
    expect(() => core.createProcess(db, { numero_cnj: '00012341120248260100' })).toThrow(/verificador|20 dígitos/)
    expect(() => core.deleteClient(db, c.id)).toThrow(/processos vinculados/)
    expect(core.listProcesses(db, { q: 'cobrança' })).toHaveLength(1)
  })
  it('movimentações sem duplicar e marcação de relevância', () => {
    const p = core.createProcess(db, { numero_cnj: cnj('0005555') })
    expect(core.addMovement(db, p.id, { data: '2026-11-03', descricao: 'Publicada sentença de procedência' }).inserted).toBe(true)
    expect(core.addMovement(db, p.id, { data: '2026-11-03', descricao: 'Publicada sentença de procedência' }).inserted).toBe(false)
    const m = core.listMovements(db, p.id)
    expect(m).toHaveLength(1)
    expect(m[0].relevante).toBe(1)
  })
  it('aplica sincronização externa registrando origem e log', () => {
    const p = core.createProcess(db, { numero_cnj: cnj('0007777') })
    const r = core.applySync(db, p.id, {
      status: 'ok', fonte: 'datajud', mensagem: 'ok.',
      dados: { classe: 'Procedimento Comum Cível', orgao_julgador: '1ª Vara Cível', assuntos: 'Cobrança', last_source_update: '2026-10-30T10:00:00Z', movimentos: [{ data: '2026-10-01T10:00:00.000Z', descricao: 'Distribuição', codigo: 26, complemento: null }] }
    })
    expect(r.novos).toBe(1)
    const after = core.getProcess(db, p.id)
    expect(after).toMatchObject({ sync_status: 'ok', classe: 'Procedimento Comum Cível', last_source_update: '2026-10-30T10:00:00Z' })
    expect(core.listSyncLog(db, p.id)).toHaveLength(1)
    core.applySync(db, p.id, { status: 'indisponivel', fonte: 'datajud', mensagem: 'Sem acesso' })
    expect(core.getProcess(db, p.id).sync_status).toBe('indisponivel')
    expect(core.listMovements(db, p.id)).toHaveLength(1)
  })
  it('importa CSV do próprio usuário', () => {
    const r = core.importProcesses(db, [
      { linha: 2, numero: cnj('0000001'), cliente: 'Empresa ABC' },
      { linha: 3, numero: cnj('0000001') },
      { linha: 4, numero: '123' }
    ])
    expect(r).toMatchObject({ criados: 1, clientesCriados: 1 })
    expect(r.invalidos).toHaveLength(1)
  })
})

describe('Prazos judiciais (separados das tarefas)', () => {
  it('ciclo completo: criação, duplicidade, confirmação, edição, cumprimento e histórico', () => {
    const p = core.createProcess(db, { numero_cnj: cnj('0009999') })
    const venc = addDays(todayLocal(), 10)
    const d = pz.createDeadline(db, { process_id: p.id, titulo: 'Contestação', tipo: 'contestacao', data_vencimento: venc, data_ciencia: todayLocal() })
    expect(d.vencimento_confirmado).toBe(0)
    expect(() => pz.createDeadline(db, { process_id: p.id, titulo: 'Contestação', tipo: 'contestacao', data_vencimento: venc })).toThrow(/semelhante/)
    expect(() => pz.confirmDeadline(db, d.id, '')).toThrow(/fonte/)
    const c = pz.confirmDeadline(db, d.id, 'Intimação DJEN conferida')
    expect(c.vencimento_confirmado).toBe(1)
    const e = pz.updateDeadline(db, d.id, { data_vencimento: addDays(venc, 1) })
    expect(e.vencimento_confirmado).toBe(0)
    expect(() => pz.completeDeadline(db, d.id, '')).toThrow(/evidência/)
    const done = pz.completeDeadline(db, d.id, 'Protocolo 123/2026')
    expect(done.status).toBe('cumprido')
    const h = pz.deadlineHistory(db, d.id).map((x) => x.acao)
    expect(h).toEqual(expect.arrayContaining(['criado', 'vencimento confirmado', 'cumprido']))
    expect(h.some((a) => a.includes('confirmação reiniciada'))).toBe(true)
    expect(pz.listTasks(db)).toHaveLength(0)
  })
  it('tarefas, compromissos e agenda unificada', () => {
    const p = core.createProcess(db, { numero_cnj: cnj('0001111') })
    const hoje = todayLocal()
    const t = pz.createTask(db, { titulo: 'Separar documentos', data_limite: hoje, process_id: p.id })
    pz.updateTask(db, t.id, { status: 'concluida' })
    expect(pz.listTasks(db, { abertas: true })).toHaveLength(0)
    pz.createEvent(db, { titulo: 'Audiência de conciliação', tipo: 'audiencia', inicio: `${hoje}T14:00`, process_id: p.id })
    expect(() => pz.createEvent(db, { titulo: 'x', tipo: 'reuniao', inicio: 'ontem' })).toThrow()
    pz.createDeadline(db, { process_id: p.id, titulo: 'Réplica', tipo: 'replica', data_vencimento: hoje })
    const items = pz.agendaItems(db, hoje, hoje)
    expect(items.map((i) => i.kind).sort()).toEqual(['evento', 'prazo', 'tarefa'])
  })
  it('alertas não duplicam e são encerrados com o prazo', () => {
    const p = core.createProcess(db, { numero_cnj: cnj('0002222') })
    const d = pz.createDeadline(db, { process_id: p.id, titulo: 'Recurso', tipo: 'recurso', data_vencimento: todayLocal() })
    const cand = [{ chave: `prazo:${d.id}:x:D0`, ref_tipo: 'prazo' as const, ref_id: d.id, nivel: 'critico' as const, titulo: 'Vence hoje', mensagem: 'm' }]
    expect(pz.insertAlerts(db, cand)).toHaveLength(1)
    expect(pz.insertAlerts(db, cand)).toHaveLength(0)
    pz.completeDeadline(db, d.id, 'Protocolo 9')
    expect(pz.listAlerts(db, { naoLidos: true })).toHaveLength(0)
  })
})

describe('Documentos, busca, painel e auditoria', () => {
  it('guarda arquivo no banco com hash e recupera conteúdo', () => {
    const doc = ex.addDocument(db, { titulo: 'Procuração' }, { nome: 'proc.txt', data: Buffer.from('conteúdo'), mime: 'text/plain' })
    expect(doc.sha256).toHaveLength(64)
    expect(Buffer.from(ex.getDocumentData(db, doc.id)).toString()).toBe('conteúdo')
    expect(ex.findDocumentsBySha(db, doc.sha256)).toHaveLength(1)
    expect(ex.listTemplates(db).length).toBeGreaterThanOrEqual(5)
  })
  it('busca global, dashboard e auditoria da rotina com dados reais', () => {
    const c = core.createClient(db, { tipo: 'PJ', nome: 'Construtora Fictícia Ltda' })
    const p = core.createProcess(db, { numero_cnj: cnj('0003333'), client_id: c.id })
    pz.createDeadline(db, { process_id: p.id, titulo: 'Embargos', tipo: 'embargos_declaracao', data_vencimento: addDays(todayLocal(), -1) })
    expect(ex.globalSearch(db, 'Construtora').some((r) => r.tipo === 'cliente')).toBe(true)
    const dash = ex.dashboard(db)
    expect(dash.counts).toMatchObject({ clientes: 1, processos_ativos: 1, prazos_vencidos: 1, prazos_nao_confirmados: 1 })
    const a = ex.routineAudit(db)
    expect(a.resumo.critica).toBeGreaterThanOrEqual(1)
  })
})

describe('Backup e restauração', () => {
  it('cria backup íntegro, rejeita arquivo inválido e restaura', () => {
    core.createClient(db, { tipo: 'PF', nome: 'Cliente Antes do Backup' })
    const file = join(dir, 'b', 'teste.jdbackup')
    const r = createBackup(db, file)
    expect(r.tamanho).toBeGreaterThan(0)
    expect(inspectBackup(file)).toMatchObject({ ok: true, clientes: 1 })
    expect(inspectBackup(join(dir, 'nao-existe.jdbackup')).ok).toBe(false)

    core.createClient(db, { tipo: 'PF', nome: 'Cliente Depois do Backup' })
    expect(core.listClients(db)).toHaveLength(2)
    db.close()
    const safety = replaceDatabaseFile(file, join(dir, 'juris.db'), join(dir, 'seguranca'))
    expect(existsSync(safety)).toBe(true)
    db = openDatabase(join(dir, 'juris.db'))
    expect(core.listClients(db).map((c) => c.nome)).toEqual(['Cliente Antes do Backup'])
    expect(integrityCheck(db)).toBe('ok')
  })
})
