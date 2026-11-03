// Resumo organizado de intimações (regras, sem IA). Todos os textos abaixo são FICTÍCIOS.
import { describe, it, expect } from 'vitest'
import { resumirIntimacao, dividirFrases } from '../../src/shared/resumoIntimacao'

// Estrutura típica de decisão longa em JEF previdenciário (perícia + quesitos + honorários + prazos encadeados).
const PERICIA = `Vistos. Trata-se de ação previdenciária em que a parte autora pede benefício por incapacidade. Determino a realização de perícia médica, nomeando como perito do juízo profissional cadastrado no sistema AJG. Quesitos do juízo: 1. O periciando é portador de doença ou lesão? 2. Qual a data provável do início da doença? 3. A doença ou lesão o incapacita para o trabalho? 4. A incapacidade é temporária ou permanente? 5. É possível a reabilitação para outra atividade? 6. Há necessidade de perícia com outra especialidade? Qual? Faculto às partes, no prazo comum de 10 (dez) dias, a apresentação de quesitos complementares a serem respondidos pelo perito judicial (artigo 12, § 2º, da Lei nº 10.259/2001), bem como a indicação de seus assistentes técnicos. Considerando o disposto nos arts. 25 e 28 da Resolução n. 305/2014 do Conselho da Justiça Federal, fixo os honorários periciais nos seguintes patamares: R$ 300,00 para clínico geral; R$ 400,00 para ortopedista; R$ 450,00 para psiquiatra. Com a apresentação dos laudos periciais, abra-se vista às partes para manifestação, no prazo de 15 dias úteis, podendo a autarquia ré, no mesmo prazo, oferecer proposta de acordo. Tudo cumprido, tornem os autos conclusos para deliberação. Intimem-se. Cidade Fictícia/SP, na data da assinatura eletrônica. MARIA EXEMPLO DE TESTE Juíza Federal Substituta`

describe('Resumo de intimação por regras', () => {
  it('decisão longa: tipo, perícia, quesitos, honorários, prazo atual e prazo futuro, assinatura e fundamentos', () => {
    const r = resumirIntimacao(PERICIA, { tipoComunicacao: 'Intimação', orgao: '1ª Vara-Gabinete JEF de Cidade Fictícia' })
    expect(r.tipoAto.id).toBe('decisao')
    expect(r.emResumo).toEqual(
      expect.arrayContaining([
        'Foi determinada perícia médica.',
        'O juízo listou 6 quesitos (perguntas) que o perito deverá responder.',
        'Honorários periciais fixados: R$ 300,00 (clínico geral); R$ 400,00 (ortopedista); R$ 450,00 (psiquiatra).',
        'Depois disso, o processo volta ao juiz para deliberação.'
      ])
    )
    expect(r.prazos).toHaveLength(2)
    expect(r.prazos[0]).toMatchObject({
      dias: 10,
      comum: true,
      contagem: 'uteis',
      contagemInformada: false,
      destinatario: 'as partes',
      finalidade: 'apresentar quesitos complementares e indicar assistentes técnicos',
      inicio: 'desta_intimacao'
    })
    expect(r.prazos[1]).toMatchObject({
      dias: 15,
      contagem: 'uteis',
      contagemInformada: true,
      destinatario: 'as partes',
      finalidade: 'manifestar-se sobre os laudos periciais',
      inicio: 'evento_futuro',
      condicao: 'Com a apresentação dos laudos periciais'
    })
    expect(r.providencias[0]).toBe('As partes: Apresentar quesitos complementares e indicar assistentes técnicos — 10 dias úteis (prazo comum), contados desta intimação.')
    expect(r.providencias[1]).toMatch(/^Quando ocorrer "Com a apresentação dos laudos periciais": manifestar-se sobre os laudos periciais — 15 dias úteis\. Esse prazo ainda não começou/)
    expect(r.providencias).toContain('Acompanhar o agendamento da perícia e avisar o cliente para reunir exames e laudos.')
    expect(r.valores.map((v) => v.contexto)).toEqual(['Honorários periciais — clínico geral', 'Honorários periciais — ortopedista', 'Honorários periciais — psiquiatra'])
    expect(r.quesitos?.total).toBe(6)
    expect(r.assinatura).toBe('MARIA EXEMPLO DE TESTE — Juíza Federal Substituta')
    expect(r.fundamentos).toEqual(expect.arrayContaining(['Lei nº 10.259/2001', 'arts. 25 e 28', 'Resolução n. 305/2014 do Conselho da Justiça Federal']))
    expect(r.manchete).toBe('Decisão · foi determinada perícia médica · prazo de 10 dias para apresentar quesitos complementares e indicar assistentes técnicos')
    expect(r.avisos.join(' ')).toMatch(/presume dias úteis/)
    expect(r.avisos.join(' ')).toMatch(/Juizado Especial/)
    // Texto integral reorganizado: cada quesito numa linha própria.
    expect(r.paragrafos.filter((p) => p.tipo === 'item').map((p) => p.texto.slice(0, 2))).toEqual(['1.', '2.', '3.', '4.', '5.', '6.'])
  })

  it('não quebra frases em "art.", "nº", "n." nem em milhares', () => {
    const f = dividirFrases('Nos termos do art. 1.022 do CPC e da Resolução n. 305/2014, fixo R$ 1.500,00. Intime-se.')
    expect(f).toEqual(['Nos termos do art. 1.022 do CPC e da Resolução n. 305/2014, fixo R$ 1.500,00.', 'Intime-se.'])
  })

  it('sentença: resultado, condenação e orientação de recurso quando não há prazo expresso', () => {
    const r = resumirIntimacao('SENTENÇA. Ante o exposto, JULGO PROCEDENTE o pedido para condenar a ré ao pagamento de R$ 5.000,00 a título de danos morais, com correção monetária. Publique-se. Intimem-se.')
    expect(r.tipoAto.id).toBe('sentenca')
    expect(r.emResumo).toContain('Sentença: pedido julgado procedente.')
    expect(r.valores[0]).toEqual({ valor: 'R$ 5.000,00', contexto: 'Condenação — danos morais' })
    expect(r.providencias[0]).toMatch(/apelação em 15 dias úteis e embargos de declaração em 5 dias úteis/)
  })

  it('audiência: data e hora extraídas e providência de agenda', () => {
    const r = resumirIntimacao('Designo audiência de conciliação para o dia 10/12/2026, às 14h30, a ser realizada por videoconferência. Intimem-se as partes.')
    expect(r.datas[0]).toMatchObject({ data: '2026-12-10', hora: '14:30' })
    expect(r.datas[0].contexto).toMatch(/^Audiência/)
    expect(r.emResumo).toContain('Foi designada audiência.')
    expect(r.providencias).toContain('Registrar a audiência na agenda e avisar o cliente.')
  })

  it('manifestação sobre a contestação: destinatário e finalidade enxutos; corridos respeitados', () => {
    const r = resumirIntimacao('Intime-se a parte autora para se manifestar sobre a contestação no prazo de 15 (quinze) dias.')
    expect(r.prazos[0]).toMatchObject({ dias: 15, destinatario: 'a parte autora', finalidade: 'manifestar-se sobre a contestação', inicio: 'desta_intimacao' })
    const c = resumirIntimacao('Cite-se o réu para, querendo, apresentar contestação no prazo de 30 dias corridos.')
    expect(c.tipoAto.id).toBe('citacao')
    expect(c.prazos[0]).toMatchObject({ dias: 30, contagem: 'corridos', finalidade: 'apresentar contestação', destinatario: 'a parte ré' })
  })

  it('sem prazo expresso: lembra a regra do CPC, art. 218, §3º', () => {
    const r = resumirIntimacao('Ciência às partes do retorno dos autos do Tribunal. Intimem-se.')
    expect(r.prazos).toEqual([])
    expect(r.providencias[0]).toMatch(/art\. 218, §3º/)
  })
})

describe('Resumo com vencimento (processo principal)', () => {
  it('publicação do DJEN (fonte "DJEN (comunicaapi…)") usa a disponibilização como marco; prazo condicionado não recebe vencimento', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { openDatabase } = await import('../../src/main/db')
    const { resumirComVencimentos } = await import('../../src/main/services/resumo')
    const db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-resumo-')), 'juris.db'))
    const r = resumirComVencimentos(db, 'Intime-se a parte autora para se manifestar sobre a contestação no prazo de 15 (quinze) dias. Com a juntada do laudo, vista às partes por 5 dias.', {
      data: '2026-11-03',
      fonte: 'DJEN (comunicaapi.pje.jus.br)'
    })
    expect(r.prazos[0]).toMatchObject({ dias: 15, marcoTipo: 'disponibilizacao_dje', vencimento: '2026-11-26' })
    expect(r.prazos[1]).toMatchObject({ dias: 5, inicio: 'evento_futuro', vencimento: null })
    db.close()
  })
})
