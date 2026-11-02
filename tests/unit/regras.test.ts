import { describe, it, expect } from 'vitest'
import { computeCheckDigits, isValidCnj, formatCnj, tribunalFromCnj, onlyDigits } from '../../src/shared/cnj'
import { calcularPrazo, easter, ForensicCalendar, urgencia, DEFAULT_CALENDAR } from '../../src/shared/prazos'
import { correcaoMonetaria, jurosSimples, calculoCompleto, monthsRange } from '../../src/shared/calculos'
import { buildAlerts, deadlineStage } from '../../src/shared/alerts'
import { sugerirPrazos, extrairPrazoExplicito } from '../../src/shared/sugestoes'
import { parseCsv, parseProcessCsv } from '../../src/shared/csv'
import { buildIcs, foldLine } from '../../src/shared/ics'
import { isValidCPF, isValidCNPJ, normalizeOab } from '../../src/shared/validators'
import { redact } from '../../src/shared/redact'
import { preencherModelo } from '../../src/shared/modelos'
import { auditarRotina } from '../../src/shared/auditoria'

export function cnj(seq: string, ano: string, j: string, tr: string, origem: string) {
  return `${seq}${computeCheckDigits(seq, ano, j, tr, origem)}${ano}${j}${tr}${origem}`
}

describe('Numeração CNJ', () => {
  it('calcula e valida o dígito verificador (módulo 97)', () => {
    const n = cnj('1234567', '2024', '8', '26', '0100')
    expect(n).toHaveLength(20)
    expect(isValidCnj(n)).toBe(true)
    const wrong = n.slice(0, 7) + String((parseInt(n.slice(7, 9)) + 1) % 100).padStart(2, '0') + n.slice(9)
    expect(isValidCnj(wrong)).toBe(false)
    expect(isValidCnj('123')).toBe(false)
  })
  it('formata e identifica tribunal e alias DataJud', () => {
    const n = cnj('0000123', '2023', '8', '26', '0001')
    expect(formatCnj(n)).toMatch(/^0000123-\d{2}\.2023\.8\.26\.0001$/)
    expect(tribunalFromCnj(n)).toMatchObject({ sigla: 'TJSP', datajudAlias: 'tjsp' })
    expect(tribunalFromCnj(cnj('0000001', '2023', '8', '07', '0001'))?.sigla).toBe('TJDFT')
    expect(tribunalFromCnj(cnj('0000001', '2023', '4', '03', '6100'))).toMatchObject({ sigla: 'TRF3', datajudAlias: 'trf3' })
    expect(tribunalFromCnj(cnj('0000001', '2023', '5', '02', '0001'))).toMatchObject({ sigla: 'TRT2', datajudAlias: 'trt2' })
    expect(tribunalFromCnj(cnj('0000001', '2023', '6', '26', '0001'))).toMatchObject({ sigla: 'TRE-SP', datajudAlias: 'tre-sp' })
    expect(tribunalFromCnj(cnj('0000001', '2023', '1', '00', '0000'))?.datajudAlias).toBeNull()
    expect(onlyDigits('0000123-45.2023.8.26.0001')).toHaveLength(20)
  })
})

describe('Calendário forense e cálculo de prazos', () => {
  const cfg = { ...DEFAULT_CALENDAR }
  it('calcula a Páscoa corretamente', () => {
    expect(easter(2024)).toBe('2024-03-31')
    expect(easter(2026)).toBe('2026-04-05')
    expect(easter(2027)).toBe('2027-03-28')
  })
  it('reconhece fins de semana, feriados nacionais e recesso', () => {
    const cal = new ForensicCalendar(cfg)
    expect(cal.nonBusinessReason('2026-11-02')).toMatch(/Finados/)
    expect(cal.nonBusinessReason('2026-11-20')).toMatch(/Consciência Negra/)
    expect(cal.nonBusinessReason('2026-11-07')).toBe('Sábado')
    expect(cal.nonBusinessReason('2026-12-22')).toMatch(/art\. 220/)
    expect(cal.nonBusinessReason('2027-01-20')).toMatch(/art\. 220/)
    expect(cal.isBusinessDay('2027-01-21')).toBe(true)
    expect(cal.nonBusinessReason('2026-02-16')).toMatch(/Carnaval/)
    expect(cal.reducedReason('2026-02-18')).toMatch(/Cinzas/)
  })
  it('5 dias úteis sem feriados', () => {
    const r = calcularPrazo({ marco: '2026-11-03', marcoTipo: 'dia_do_comeco', dias: 5, contagem: 'uteis', calendario: cfg })
    expect(r.vencimento).toBe('2026-11-10')
    expect(r.avisos.join(' ')).toMatch(/SUGERIDO/)
  })
  it('15 dias úteis atravessando o feriado de 20/11', () => {
    const r = calcularPrazo({ marco: '2026-11-09', marcoTipo: 'dia_do_comeco', dias: 15, contagem: 'uteis', calendario: cfg })
    expect(r.vencimento).toBe('2026-12-01')
    expect(r.memoria.some((m) => m.data === '2026-11-20' && !m.contado)).toBe(true)
  })
  it('suspende a contagem no recesso (CPC art. 220)', () => {
    const r = calcularPrazo({ marco: '2026-12-15', marcoTipo: 'dia_do_comeco', dias: 5, contagem: 'uteis', calendario: cfg })
    expect(r.vencimento).toBe('2027-01-22')
  })
  it('publicação no DJe = 1º dia útil após a disponibilização', () => {
    const r = calcularPrazo({ marco: '2026-11-19', marcoTipo: 'disponibilizacao_dje', dias: 5, contagem: 'uteis', calendario: cfg })
    expect(r.publicacao).toBe('2026-11-23')
    expect(r.vencimento).toBe('2026-11-30')
  })
  it('dias corridos prorrogam vencimento em fim de semana', () => {
    expect(calcularPrazo({ marco: '2026-11-03', marcoTipo: 'dia_do_comeco', dias: 10, contagem: 'corridos', calendario: cfg }).vencimento).toBe('2026-11-13')
    expect(calcularPrazo({ marco: '2026-11-04', marcoTipo: 'dia_do_comeco', dias: 10, contagem: 'corridos', calendario: cfg }).vencimento).toBe('2026-11-16')
  })
  it('prazo em dobro e feriado local cadastrado', () => {
    const r = calcularPrazo({ marco: '2026-11-03', marcoTipo: 'dia_do_comeco', dias: 5, contagem: 'uteis', emDobro: true, calendario: cfg })
    expect(r.diasConsiderados).toBe(10)
    // 04,05,06,09,10,11,12,13,16,17/11 (15/11 cai no domingo)
    expect(r.vencimento).toBe('2026-11-17')
    const local = calcularPrazo({
      marco: '2026-11-03', marcoTipo: 'dia_do_comeco', dias: 5, contagem: 'uteis',
      calendario: { ...cfg, extras: [{ date: '2026-11-05', nome: 'Feriado municipal', tipo: 'local' }] }
    })
    expect(local.vencimento).toBe('2026-11-11')
  })
  it('protrai marco em dia sem expediente e rejeita entradas inválidas', () => {
    const r = calcularPrazo({ marco: '2026-11-07', marcoTipo: 'dia_do_comeco', dias: 1, contagem: 'uteis', calendario: cfg })
    expect(r.diaDoComeco).toBe('2026-11-09')
    expect(r.vencimento).toBe('2026-11-10')
    expect(() => calcularPrazo({ marco: '2026-13-01', marcoTipo: 'dia_do_comeco', dias: 5, contagem: 'uteis', calendario: cfg })).toThrow()
    expect(() => calcularPrazo({ marco: '2026-11-03', marcoTipo: 'dia_do_comeco', dias: 0, contagem: 'uteis', calendario: cfg })).toThrow()
  })
  it('classifica urgência', () => {
    expect(urgencia('2026-11-10', '2026-11-09')).toBe('vencido')
    expect(urgencia('2026-11-10', '2026-11-10')).toBe('hoje')
    expect(urgencia('2026-11-10', '2026-11-12')).toBe('critico')
    expect(urgencia('2026-11-10', '2026-11-14')).toBe('proximo')
    expect(urgencia('2026-11-10', '2026-11-30')).toBe('normal')
    expect(urgencia('2026-11-10', '2026-11-01', 'cumprido')).toBe('encerrado')
  })
})

describe('Cálculos jurídicos', () => {
  const serie = [
    { mes: '2026-01', valor: 1 },
    { mes: '2026-02', valor: 2 },
    { mes: '2026-03', valor: -0.5 }
  ]
  it('correção monetária acumula fatores mensais', () => {
    const r = correcaoMonetaria({ valor: 1000, mesInicial: '2026-01', mesFinal: '2026-03', serie })
    expect(r.fator).toBeCloseTo(1.025049, 6)
    expect(r.valorCorrigido).toBe(1025.05)
    expect(r.linhas).toHaveLength(3)
  })
  it('opção de desconsiderar deflação', () => {
    const r = correcaoMonetaria({ valor: 1000, mesInicial: '2026-01', mesFinal: '2026-03', serie, considerarDeflacao: false })
    expect(r.valorCorrigido).toBe(1030.2)
  })
  it('falha quando falta índice (não inventa valores)', () => {
    expect(() => correcaoMonetaria({ valor: 1000, mesInicial: '2026-01', mesFinal: '2026-04', serie })).toThrow(/2026-04/)
  })
  it('juros simples pro rata e cálculo completo', () => {
    expect(jurosSimples({ base: 1025.05, taxaMensal: 1, inicio: '2026-01-01', fim: '2026-03-02' })).toMatchObject({ dias: 60, valor: 20.5 })
    const c = calculoCompleto({
      valor: 1000,
      correcao: { valor: 1000, mesInicial: '2026-01', mesFinal: '2026-03', serie },
      juros: { taxaMensal: 1, inicio: '2026-01-01', fim: '2026-03-02' },
      multaPercentual: 10,
      honorariosPercentual: 10
    })
    expect(c.subtotal).toBe(1045.55)
    expect(c.multa).toBe(104.56)
    expect(c.honorarios).toBe(115.01)
    expect(c.total).toBe(1265.12)
  })
  it('gera intervalo de meses', () => {
    expect(monthsRange('2025-11', '2026-02')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02'])
  })
})

describe('Alertas de prazos', () => {
  const base = { id: 1, titulo: 'Contestação', numero_cnj: 'X', vencimento_confirmado: 1, status: 'pendente' }
  it('estágios D-5, D-3, D-1, D0 e vencido', () => {
    expect(deadlineStage('2026-11-10', '2026-11-15')).toBe('D-5')
    expect(deadlineStage('2026-11-10', '2026-11-13')).toBe('D-3')
    expect(deadlineStage('2026-11-10', '2026-11-11')).toBe('D-1')
    expect(deadlineStage('2026-11-10', '2026-11-10')).toBe('D0')
    expect(deadlineStage('2026-11-10', '2026-11-09')).toBe('vencido:2026-11-10')
    expect(deadlineStage('2026-11-10', '2026-11-30')).toBeNull()
  })
  it('gera alertas críticos, de tarefas e de compromissos', () => {
    const now = new Date(2026, 10, 10, 9, 0)
    const a = buildAlerts({
      now,
      today: '2026-11-10',
      deadlines: [
        { ...base, data_vencimento: '2026-11-10' },
        { ...base, id: 2, data_vencimento: '2026-12-30', vencimento_confirmado: 0 },
        { ...base, id: 3, data_vencimento: '2026-11-10', status: 'cumprido' }
      ],
      tasks: [{ id: 7, titulo: 'Ligar cliente', data_limite: '2026-11-09', status: 'aberta' }],
      events: [{ id: 9, titulo: 'Audiência', inicio: '2026-11-10T09:30', lembrete_min: 60, dia_inteiro: 0 }]
    })
    expect(a.find((x) => x.ref_id === 1)?.nivel).toBe('critico')
    expect(a.find((x) => x.ref_id === 2)?.chave).toMatch(/naoconfirmado/)
    expect(a.some((x) => x.ref_id === 3)).toBe(false)
    expect(a.find((x) => x.ref_tipo === 'tarefa')?.titulo).toMatch(/atrasada/)
    expect(a.find((x) => x.ref_tipo === 'evento')).toBeTruthy()
  })
})

describe('Central Inteligente de Prazos (sugestões)', () => {
  it('sugere prazos a partir do texto do ato', () => {
    expect(sugerirPrazos('Expedida citação do réu').map((s) => s.tipo)).toContain('contestacao')
    const s = sugerirPrazos('Publicada sentença: julgo procedente o pedido')
    expect(s.map((x) => x.tipo)).toEqual(expect.arrayContaining(['apelacao', 'embargos_declaracao']))
    expect(sugerirPrazos('Juntada de petição')).toHaveLength(0)
  })
  it('usa prazo expresso no ato', () => {
    expect(extrairPrazoExplicito('manifeste-se no prazo de 10 (dez) dias úteis')).toEqual({ dias: 10, contagem: 'uteis' })
    const s = sugerirPrazos('Intime-se a parte autora para manifestação no prazo de 10 (dez) dias.')
    expect(s.find((x) => x.tipo === 'manifestacao')?.dias).toBe(10)
  })
})

describe('Utilitários', () => {
  it('CSV com aspas e ponto e vírgula', () => {
    expect(parseCsv('a;b\n"x;1";"di""z"\n')).toEqual([['a', 'b'], ['x;1', 'di"z']])
    const r = parseProcessCsv('numero_cnj;cliente\n0000123-45.2023.8.26.0001;Maria\n;Sem número\n')
    expect(r.rows).toHaveLength(1)
    expect(r.rows[0]).toMatchObject({ cliente: 'Maria' })
    expect(r.erros).toHaveLength(1)
  })
  it('ICS válido com escape e dobra de linha', () => {
    const ics = buildIcs([{ uid: 'a@b', titulo: 'Audiência; sala 2, fórum', inicio: '2026-11-10T14:00', fim: '2026-11-10T15:00', alarmeMin: 30 }], new Date('2026-11-01T00:00:00Z'))
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('SUMMARY:Audiência\\; sala 2\\, fórum')
    expect(ics).toContain('DTSTART:20261110T140000')
    expect(ics).toContain('TRIGGER:-PT30M')
    expect(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75)).toBe(true)
    expect(foldLine('x'.repeat(200)).split('\r\n').length).toBeGreaterThan(2)
  })
  it('valida CPF, CNPJ e OAB', () => {
    expect(isValidCPF('529.982.247-25')).toBe(true)
    expect(isValidCPF('111.111.111-11')).toBe(false)
    expect(isValidCNPJ('11.222.333/0001-81')).toBe(true)
    expect(isValidCNPJ('11.222.333/0001-80')).toBe(false)
    expect(normalizeOab('123.456')).toBe('123456')
    expect(normalizeOab('12345a')).toBe('12345A')
    expect(normalizeOab('abc')).toBeNull()
  })
  it('mascara dados pessoais em logs', () => {
    const out = redact('cliente 529.982.247-25 email a@b.com proc 0000123-45.2023.8.26.0001 APIKey abcdefghijkl')
    expect(out).not.toMatch(/529|a@b|0000123|abcdefghijkl/)
  })
  it('preenche modelos e aponta campos faltantes', () => {
    const r = preencherModelo('Olá {{cliente.nome}}, OAB {{advogado.oab}}', { 'cliente.nome': 'Ana' })
    expect(r.texto).toBe('Olá Ana, OAB [ADVOGADO.OAB]')
    expect(r.faltantes).toEqual(['advogado.oab'])
  })
  it('auditoria da rotina prioriza riscos', () => {
    const r = auditarRotina({
      today: '2026-11-10',
      staleDays: 30,
      deadlines: [{ id: 1, titulo: 'Recurso', numero_cnj: 'X', process_id: 1, data_vencimento: '2026-11-01', vencimento_confirmado: 1, status: 'pendente', responsavel: null, evidencia_conclusao: null }],
      tasks: [],
      processes: [],
      movements: [],
      lastBackup: null
    })
    expect(r.achados[0].severidade).toBe('critica')
    expect(r.resumo.critica).toBe(1)
    expect(r.achados.some((a) => a.titulo.includes('backup'))).toBe(true)
  })
})
