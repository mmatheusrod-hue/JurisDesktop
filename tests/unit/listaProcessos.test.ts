// Leitura de listas de processos coladas. Todos os nomes e números são FICTÍCIOS (dígitos verificadores válidos).
import { describe, it, expect } from 'vitest'
import { computeCheckDigits } from '../../src/shared/cnj'
import { lerListaProcessos, sugerirLadoCliente, nomeParaCadastro, desduplicar } from '../../src/shared/listaProcessos'

const n = (seq: string, ano: string, j: string, tr: string, o: string) => `${seq}-${computeCheckDigits(seq, ano, j, tr, o)}.${ano}.${j}.${tr}.${o}`
const TRF1 = n('5009001', '2026', '4', '03', '6325')
const TRF2 = n('5009002', '2026', '4', '03', '6112')
const ESAJ1 = n('1009001', '2026', '8', '26', '0071')
const ESAJ2 = n('1009002', '2024', '8', '26', '0453')
const TAB1 = n('4009001', '2026', '8', '26', '0071')
const TAB2 = n('4009002', '2026', '8', '26', '0071')
const TRT1 = n('0019001', '2022', '5', '15', '0062')
const TRT2 = n('0019002', '2025', '5', '15', '0090')

const LISTA = `${TRF1}\t\t
1ª Vara Gabinete JEF de Cidade Fictícia
21/10/2026
PROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL
MARIA FICTICIA DE TESTE
INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS
Publicado Decisão em 03/11/2026.
${TRF2}\t\t
2ª Vara Federal de Cidade Fictícia
19/08/2026
AÇÃO PENAL - PROCEDIMENTO ORDINÁRIO
MINISTERIO PUBLICO FEDERAL - PR/SP e outros (1)
JOAO RÉU FICTICIO
Decorrido prazo em 26/10/2026 23:59.
Foro Central - Fazenda Pública/Acidentes

* [${ESAJ1}](https://esaj.exemplo/cpopg/show.do?processo.codigo=XYZ)
Advogado(a):
Fulano Colega Ficticio
Procedimento Comum Cível
TRANSPORTE
Recebido em:
10/03/2026 - 6ª Vara de Fazenda Pública

Foro de Cidade Fictícia

* [${ESAJ2}](https://esaj.exemplo/cpopg/show.do?processo.codigo=ABC)
Usucapião
Usucapião Extraordinária
Recebido em:
10/09/2025 - 2ª Vara
[ Incidentes e recursos](https://esaj.exemplo/#)

Lista de Processos (2 registros):
Nº Processo\tData de Autuação\tJuízo\tAutor\tRéu\tClasse Judicial\tÚltimo Evento\tAssunto(s)\tSituação
${TAB1}\t21/07/2025 11:57:16\tFIC1JEC01\tCARLOS AUTOR FICTICIO
LOJA FICTICIA LTDA
CUMPRIMENTO DE SENTENÇA\t03/11/2026 05:24:43 - Disponibilizado no DJ Eletrônico\tIndenização por Dano Material\tMOVIMENTO
${TAB2}\t14/08/2026 14:41:43\tFICT07CIV01\tANA AUTORA FICTICIA
e outros\tBANCO FICTICIO S.A.
Procedimento Comum Cível\t15/10/2026 04:05:39 - Juntada - Registro de pagamento\tBancários\tMOVIMENTO

Processo
Juízo 100% Digital.
Órgão Julgador
Abrir o Peticionar.
Processo ATOrd ${TRT1} ATOrd ${TRT1}
partes:MONICA FICTICIA x MUNICIPIO DE CIDADE FICTICIA
Órgão Julgador Colegiado Vara do Trabalho de FictíciaVara do Trabalho de Fictícia\tData da Audiência --\tData da Autuação 26/07/202226/07/2022\tAbrir o Peticionar, processo ${TRT1}
Processo ATSum ${TRT2} ATSum ${TRT2}
partes:PEDRO FICTICIO x EMPRESA FICTICIA LTDA
Audiência em: 26/11/2026 10:00
Órgão Julgador Colegiado CON1 - FictíciaCON1 - Fictícia\tData da Audiência 26/11/2026 10:0026/11/2026 10:00\tData da Autuação 15/09/202515/09/2025\tAbrir o Peticionar, processo ${TRT2}
Processo ROT ${TRT1} ROT ${TRT1}
partes:MUNICIPIO DE CIDADE FICTICIA x MONICA FICTICIA
Órgão Julgador Colegiado Órgão Especial - Análise de RecursoÓrgão Especial - Análise de Recurso\tÓrgão Julgador Colegiado Gabinete da Vice-PresidênciaGabinete da Vice-Presidência\tRelator DESEMBARGADOR FICTICIODESEMBARGADOR FICTICIO\tData da Audiência --\tData da Autuação 04/05/202304/05/2023\tAbrir o Peticionar, processo ${TRT1}
Número com dígito errado: 0011190-00.2022.5.15.0062
`

describe('Lista de processos colada (PJe, e-SAJ, tabela eproc, PJe TRT)', () => {
  const { processos, invalidos } = lerListaProcessos(LISTA)
  const ach = (num: string) => processos.find((p) => p.formatado === num)!

  it('acha todos os números válidos uma vez só e descarta dígito inválido', () => {
    expect(processos.map((p) => p.formatado).sort()).toEqual([TRF1, TRF2, ESAJ1, ESAJ2, TAB1, TAB2, TRT1, TRT2].sort())
    expect(invalidos).toEqual(['0011190-00.2022.5.15.0062'])
  })

  it('painel do PJe (TRF): órgão, data, classe, partes e último movimento', () => {
    expect(ach(TRF1)).toMatchObject({
      orgao: '1ª Vara Gabinete JEF de Cidade Fictícia',
      dataAutuacao: '2026-10-21',
      classes: ['PROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL'],
      autor: 'MARIA FICTICIA DE TESTE',
      reu: 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS',
      ultimoEvento: 'Publicado Decisão em 03/11/2026.',
      origens: ['pje-painel']
    })
  })

  it('e-SAJ: foro do cabeçalho, outro advogado, classe, assunto, data e vara', () => {
    expect(ach(ESAJ1)).toMatchObject({
      foro: 'Foro Central - Fazenda Pública/Acidentes',
      outrosAdvogados: ['Fulano Colega Ficticio'],
      classes: ['Procedimento Comum Cível'],
      assuntos: 'TRANSPORTE',
      dataAutuacao: '2026-03-10',
      orgao: '6ª Vara de Fazenda Pública'
    })
    expect(ach(ESAJ2)).toMatchObject({ foro: 'Foro de Cidade Fictícia', classes: ['Usucapião'], assuntos: 'Usucapião Extraordinária', orgao: '2ª Vara' })
  })

  it('tabela (eproc): partes em linhas, "e outros", classe, evento, assuntos e situação', () => {
    expect(ach(TAB1)).toMatchObject({ autor: 'CARLOS AUTOR FICTICIO', reu: 'LOJA FICTICIA LTDA', classes: ['CUMPRIMENTO DE SENTENÇA'], situacao: 'MOVIMENTO', dataAutuacao: '2025-07-21', orgao: 'FIC1JEC01' })
    expect(ach(TAB2)).toMatchObject({ autor: 'ANA AUTORA FICTICIA e outros', reu: 'BANCO FICTICIO S.A.', classes: ['Procedimento Comum Cível'], assuntos: 'Bancários', situacao: 'MOVIMENTO' })
  })

  it('PJe TRT: sigla da classe, partes, audiência, órgão sem repetição; recurso (ROT) somado ao mesmo processo', () => {
    expect(ach(TRT2)).toMatchObject({ autor: 'PEDRO FICTICIO', reu: 'EMPRESA FICTICIA LTDA', audiencia: '2026-11-26T10:00', orgao: 'CON1 - Fictícia', dataAutuacao: '2025-09-15' })
    expect(ach(TRT1).classes).toEqual(['Ação Trabalhista - Rito Ordinário (ATOrd)', 'Recurso Ordinário Trabalhista (ROT)'])
    expect(ach(TRT1)).toMatchObject({ autor: 'MONICA FICTICIA', reu: 'MUNICIPIO DE CIDADE FICTICIA', orgao: 'Vara do Trabalho de Fictícia', relator: 'DESEMBARGADOR FICTICIO' })
  })

  it('lado do cliente e nome para cadastro', () => {
    expect(sugerirLadoCliente(ach(TRF1))).toBe('autor')
    expect(sugerirLadoCliente(ach(TRF2))).toBe('reu') // ação penal do MPF: o cliente é o réu
    expect(sugerirLadoCliente(ach(TRT1))).toBe('autor')
    expect(nomeParaCadastro('ANA AUTORA FICTICIA e outros')).toBe('ANA AUTORA FICTICIA')
    expect(desduplicar('Vara XVara X')).toBe('Vara X')
  })
})

describe('Cadastro em lote da lista colada', () => {
  it('cria processos e clientes, completa existentes, cria audiência futura uma vez e não duplica', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { tmpdir } = await import('node:os')
    const { openDatabase } = await import('../../src/main/db')
    const core = await import('../../src/main/store/core')
    const { listEvents } = await import('../../src/main/store/prazos')
    const { prepararLista, importarListaProcessos } = await import('../../src/main/store/listaProcessos')
    const db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-lista-')), 'juris.db'))
    core.createProcess(db, { numero_cnj: TAB1 }) // já existia, sem cliente
    const { itens } = prepararLista(db, LISTA + `\n${n('4009003', '2026', '8', '26', '0071')}\t01/09/2026 10:00:00\tFIC5CIV01\tEMPRESA UM LTDA\nEMPRESA DOIS S.A.\nProcedimento Comum Cível\t01/10/2026 - Juntada\tCobrança\tMOVIMENTO`)
    expect(itens.find((i) => i.formatado === TAB1)!.processoId).not.toBeNull()
    expect(itens.find((i) => i.formatado === TRF2)).toMatchObject({ ladoSugerido: 'reu', clienteSugerido: 'Joao Réu Ficticio' })
    expect(itens.find((i) => i.formatado === ESAJ1)!.confira).toMatch(/sem cliente/)
    expect(itens.find((i) => i.formatado.startsWith('4009003'))!.confira).toMatch(/duas partes são empresas/)
    const sel = itens.map((i) => ({ numero: i.numero, cliente: i.confira?.includes('empresas') ? null : i.clienteSugerido, lado: i.ladoSugerido }))
    const r1 = importarListaProcessos(db, itens, sel, { agora: new Date('2026-11-03T12:00:00Z') })
    expect(r1).toMatchObject({ processosCriados: 8, processosAtualizados: 1, audienciasCriadas: 1, erros: [] })
    expect(r1.clientesCriados).toBe(6) // Maria, João (réu), Carlos, Ana, Mônica, Pedro
    const trt1 = core.findProcessByNumber(db, TRT1.replace(/\D/g, ''))!
    expect(trt1).toMatchObject({ polo: 'ativo', parte_contraria: 'Municipio de Cidade Ficticia', classe: 'Ação Trabalhista - Rito Ordinário (ATOrd) / Recurso Ordinário Trabalhista (ROT)' })
    expect(core.findProcessByNumber(db, TRF2.replace(/\D/g, ''))).toMatchObject({ polo: 'passivo', cliente_nome: 'Joao Réu Ficticio' })
    expect(core.findProcessByNumber(db, TAB1.replace(/\D/g, ''))).toMatchObject({ cliente_nome: 'Carlos Autor Ficticio', classe: 'Cumprimento de Sentença' })
    expect(core.findProcessByNumber(db, ESAJ1.replace(/\D/g, ''))!.observacoes).toMatch(/Outros advogados: Fulano Colega Ficticio/)
    expect(listEvents(db).filter((e) => e.tipo === 'audiencia')).toHaveLength(1)
    const r2 = importarListaProcessos(db, prepararLista(db, LISTA).itens, sel.filter((s) => !s.numero.startsWith('4009003')), { agora: new Date('2026-11-03T12:00:00Z') })
    expect(r2).toMatchObject({ processosCriados: 0, clientesCriados: 0, audienciasCriadas: 0 })
    expect(core.listClients(db)).toHaveLength(6)
    db.close()
  })
})
