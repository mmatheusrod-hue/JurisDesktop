// Importação da pasta do escritório: pasta FICTÍCIA com a mesma organização da pasta real (áreas, pastas de cliente,
// atalhos na raiz, planilha de clientes, modelos). Prova também que a origem não é alterada.
import { describe, it, expect, beforeAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, statSync, symlinkSync } from 'node:fs'
import { join, relative } from 'node:path'
import { tmpdir } from 'node:os'
import { deflateRawSync, deflateSync, crc32 } from 'node:zlib'
import { computeCheckDigits } from '../../src/shared/cnj'
import { openDatabase, type DB } from '../../src/main/db'
import * as core from '../../src/main/store/core'
import { listTemplates } from '../../src/main/store/extras'
import { analisarPasta, interpretarNomePasta, type PropostaInterna } from '../../src/main/services/importacaoPasta'
import { aplicarImportacao } from '../../src/main/store/importacao'
import { lerZip, textoDocx, linhasXlsx, textoPdf, extrairCnjs } from '../../src/main/services/leitorArquivos'

const cnj = (seq: string, j: string, tr: string, origem: string, ano = '2025') => {
  const dv = computeCheckDigits(seq, ano, j, tr, origem)
  return { digitos: `${seq}${dv}${ano}${j}${tr}${origem}`, formatado: `${seq}-${dv}.${ano}.${j}.${tr}.${origem}` }
}
const P_TRAB = cnj('0010001', '5', '15', '0001')
const P_TRAB2 = cnj('0010002', '5', '15', '0001')
const P_PREV = cnj('5000001', '4', '03', '6325', '2026')
const P_PLAN = cnj('1000003', '8', '26', '0100')
const P_JURIS = cnj('0099999', '4', '03', '6100', '2019') // "jurisprudência" citada em pastas de vários clientes

/** ZIP mínimo (entradas armazenadas ou comprimidas) para gerar DOCX/XLSX de teste. */
function zip(arquivos: Record<string, string>, comprimir = true): Buffer {
  const locais: Buffer[] = []
  const centrais: Buffer[] = []
  let offset = 0
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const dados = Buffer.from(conteudo, 'utf8')
    const comp = comprimir ? deflateRawSync(dados) : dados
    const n = Buffer.from(nome, 'utf8')
    const crc = crc32(dados)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(comprimir ? 8 : 0, 8)
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(comp.length, 18)
    lh.writeUInt32LE(dados.length, 22)
    lh.writeUInt16LE(n.length, 26)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(comprimir ? 8 : 0, 10)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(comp.length, 20)
    ch.writeUInt32LE(dados.length, 24)
    ch.writeUInt16LE(n.length, 28)
    ch.writeUInt32LE(offset, 42)
    locais.push(lh, n, comp)
    centrais.push(ch, n)
    offset += lh.length + n.length + comp.length
  }
  const cd = Buffer.concat(centrais)
  const fim = Buffer.alloc(22)
  fim.writeUInt32LE(0x06054b50, 0)
  fim.writeUInt16LE(Object.keys(arquivos).length, 8)
  fim.writeUInt16LE(Object.keys(arquivos).length, 10)
  fim.writeUInt32LE(cd.length, 12)
  fim.writeUInt32LE(offset, 16)
  return Buffer.concat([...locais, cd, fim])
}
const docx = (paragrafos: string[]) =>
  zip({
    '[Content_Types].xml': '<Types/>',
    'word/document.xml': `<w:document><w:body>${paragrafos.map((p) => `<w:p><w:r><w:t>${p.replace(/&/g, '&amp;')}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`
  })
function xlsx(linhas: string[][]) {
  const strings: string[] = []
  const idx = (s: string) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1)
  const rows = linhas
    .map((l, r) => `<row r="${r + 1}">${l.map((v, c) => `<c r="${String.fromCharCode(65 + c)}${r + 1}" t="s"><v>${idx(v)}</v></c>`).join('')}</row>`)
    .join('')
  return zip(
    {
      'xl/sharedStrings.xml': `<sst>${strings.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`,
      'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${rows}</sheetData></worksheet>`
    },
    false
  )
}
function pdf(textoNoFluxo: string) {
  const conteudo = deflateSync(Buffer.from(`BT /F1 12 Tf 72 712 Td [(Processo n\\272 )-20(${textoNoFluxo.slice(0, 8)})(${textoNoFluxo.slice(8)})] TJ ET`, 'latin1'))
  return Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj << /Length ${conteudo.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
    conteudo,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1')
  ])
}

let raiz = ''
function foto(dir: string): string[] {
  const out: string[] = []
  const andar = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const abs = join(d, e.name)
      if (e.isSymbolicLink()) out.push(`L ${relative(dir, abs)}`)
      else if (e.isDirectory()) {
        out.push(`D ${relative(dir, abs)}`)
        andar(abs)
      } else {
        const s = statSync(abs)
        out.push(`F ${relative(dir, abs)} ${s.size} ${s.mtimeMs}`)
      }
    }
  }
  andar(dir)
  return out.sort()
}

beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), 'servicos-ficticio-'))
  const w = (rel: string, dados: string | Buffer) => {
    mkdirSync(join(raiz, rel, '..'), { recursive: true })
    writeFileSync(join(raiz, rel), dados)
  }
  w('00 - CONTROLE DO ESCRITORIO/Modelos e Referencias/Procuração ad judicia.docx', docx(['PROCURAÇÃO AD JUDICIA', 'OUTORGANTE: {{cliente.nome}}, portador do CPF {{cliente.documento}}, nomeia e constitui seu advogado.']))
  w('00 - CONTROLE DO ESCRITORIO/Modelos e Referencias/Modelo antigo.doc', Buffer.from('arquivo binario antigo do Word'))
  w('00 - CONTROLE DO ESCRITORIO/Diversos a Classificar/anotacao.txt', 'sem numero aqui')
  w(`01 - TRABALHISTA/MARIA EXEMPLO DE SOUZA - RT/Inicial ${P_TRAB.formatado}.pdf`, Buffer.from('%PDF-1.4 vazio'))
  w('01 - TRABALHISTA/MARIA EXEMPLO DE SOUZA - RT/andamento.txt', `Processo ${P_TRAB2.digitos} redistribuído. Também citado: ${P_TRAB.formatado}`)
  w('01 - TRABALHISTA/MARIA EXEMPLO DE SOUZA - RT/foto.jpg', Buffer.alloc(10))
  w('02 - PREVIDENCIARIO/Aposentadoria Joao Ficticio/peticao.pdf', pdf(P_PREV.formatado))
  w('02 - PREVIDENCIARIO/PEDRO TESTE DA SILVA - AUXILIO-ACIDENTE- Feito/notas.txt', `Cliente trouxe laudo. Ver precedente ${P_JURIS.formatado}.`)
  w('02 - PREVIDENCIARIO/Nikolas menor BPC LOAS/rg.txt', `documento; precedente ${P_JURIS.formatado}`)
  w('03 - CIVEL E CONSUMIDOR/Ação Banco Ficticio SA/contrato.txt', `contrato; jurisprudência ${P_JURIS.formatado}`)
  w('03 - CIVEL E CONSUMIDOR/Ação Banco Ficticio SA/arquivo.rar', Buffer.alloc(5))
  w('04 - PENAL E ADMINISTRATIVO/Denuncia MPF/representacao.txt', 'material do MPF')
  w('Clientes.xlsx', xlsx([
    ['Tipo De ação', 'Nome do Cliente', 'Estado que se encontra', 'Valor', 'Numero do processo', 'Contato'],
    ['Reclamação trabalhista', 'MARIA EXEMPLO DE SOUZA', 'Aguardando audiência', 'R$ 10.000,00', P_TRAB.formatado, '(14) 99999-0001'],
    ['Indenização', 'CARLA SO NA PLANILHA', 'Inicial', '', P_PLAN.formatado, 'mãe: 14 3333-0000 ramal']
  ]))
  w('1-inicial-modelo AA.doc', Buffer.from('modelo antigo'))
  // Atalho na raiz apontando para uma pasta de cliente (como na pasta real): deve ser ignorado.
  symlinkSync(join(raiz, '01 - TRABALHISTA', 'MARIA EXEMPLO DE SOUZA - RT'), join(raiz, 'MARIA atalho'), 'junction')
})

describe('Leitores de arquivo (somente leitura)', () => {
  it('ZIP comprimido e armazenado, DOCX, XLSX, PDF com fluxo compactado e números CNJ com dígito verificado', () => {
    expect([...lerZip(zip({ 'a.txt': 'olá' })).keys()]).toEqual(['a.txt'])
    expect(lerZip(zip({ 'a.txt': 'olá' }, false)).get('a.txt')!().toString()).toBe('olá')
    expect(textoDocx(docx(['Linha 1', 'Linha 2 & fim']))).toBe('Linha 1\nLinha 2 & fim')
    expect(linhasXlsx(xlsx([['A', 'B'], ['1', '2']]))).toEqual([['A', 'B'], ['1', '2']])
    const t = textoPdf(pdf(P_PREV.formatado))
    expect(t.texto).toContain(P_PREV.formatado)
    expect(extrairCnjs(`ok ${P_PREV.formatado} e ${P_TRAB2.digitos}; inválido 0010001-00.2025.5.15.0001`)).toEqual([P_PREV.digitos, P_TRAB2.digitos])
  })

  it('PDF hostil (fluxo grande com "[" e "(" sem fechar, imagem, fonte) não trava nem estoura a pilha', () => {
    const lixo = 'BT ' + '[('.repeat(1_500_000)
    const hostil = Buffer.concat([
      Buffer.from('%PDF-1.4\n1 0 obj << /Length 9 >>\nstream\n', 'latin1'),
      Buffer.from(lixo, 'latin1'),
      Buffer.from('\nendstream\nendobj\n2 0 obj << /Subtype /Image /Filter /FlateDecode >>\nstream\n', 'latin1'),
      deflateSync(Buffer.alloc(200_000, 7)),
      Buffer.from('\nendstream\nendobj\n', 'latin1'),
      pdf(P_PREV.formatado)
    ])
    const t0 = Date.now()
    const r = textoPdf(hostil)
    expect(Date.now() - t0).toBeLessThan(5000)
    expect(r.texto).toContain(P_PREV.formatado)
  })

  it('interpreta nomes de pasta reais típicos', () => {
    expect(interpretarNomePasta('ALINE EXEMPLO DE OLIVEIRA- Feito')).toMatchObject({ nome: 'Aline Exemplo de Oliveira', situacao: 'feito' })
    expect(interpretarNomePasta('JOSE TESTE NUNES - RT')).toMatchObject({ nome: 'Jose Teste Nunes', assunto: 'Reclamação trabalhista' })
    expect(interpretarNomePasta('Aposentadoria Rita')).toMatchObject({ nome: 'Rita', assunto: 'Aposentadoria' })
    expect(interpretarNomePasta('Tânia-aposentadoria')).toMatchObject({ nome: 'Tânia', assunto: 'Aposentadoria' })
    expect(interpretarNomePasta('Marcio-AA- esperando documento')).toMatchObject({ nome: 'Marcio', situacao: 'aguardando documentos' })
    expect(interpretarNomePasta('WALLACE TESTE XAVIER - AUXILIO-ACIDENTE')).toMatchObject({ nome: 'Wallace Teste Xavier', assunto: 'Auxílio-acidente' })
    expect(interpretarNomePasta('LUIS EXEMPLO GARCIA (FLAGRANTEADO)')).toMatchObject({ nome: 'Luis Exemplo Garcia', assunto: 'Prisão em flagrante' })
    expect(interpretarNomePasta('Azul Companhia')).toMatchObject({ nome: null, parteContraria: 'Azul Companhia' })
    expect(interpretarNomePasta('Isabelle x Facop')).toMatchObject({ nome: 'Isabelle', parteContraria: 'Facop' })
    expect(interpretarNomePasta('CIDADANIA PORTUGUESA')).toMatchObject({ nome: null, assunto: 'Cidadania' })
    expect(interpretarNomePasta('Processo Nicole Exemplo')).toMatchObject({ nome: 'Nicole Exemplo', assunto: null })
    expect(interpretarNomePasta('léo caixa')).toMatchObject({ nome: 'Léo', parteContraria: 'Caixa' })
    expect(interpretarNomePasta('Processo vó da isa').nome).toBeNull()
    expect(interpretarNomePasta('Jurisprudencias').apoio).toBe(true)
    expect(interpretarNomePasta('Denuncia MPF')).toMatchObject({ nome: null, assunto: 'Denúncia' })
    expect(interpretarNomePasta('Denuncia MPF').alertas.join(' ')).toMatch(/MPF/)
  })
})

describe('Análise e importação da pasta do escritório', () => {
  let interna: PropostaInterna
  let db: DB
  let antes: string[]

  it('analisa sem alterar nada: clientes por pasta, área, assunto, processos, planilha, modelos e atalhos ignorados', async () => {
    antes = foto(raiz)
    const progresso: string[] = []
    interna = await analisarPasta(raiz, { onProgresso: (p) => progresso.push(p.fase) })
    const p = interna.publica
    expect(progresso).toContain('lendo')
    expect(progresso.at(-1)).toBe('concluido')
    expect(p.estatisticas).toMatchObject({ atalhosIgnorados: 1, compactadosNaoAbertos: 1, midias: 1, pdfsLidos: 2 })
    const maria = p.clientes.find((c) => c.nomePasta === 'MARIA EXEMPLO DE SOUZA - RT')!
    expect(maria).toMatchObject({ nomeSugerido: 'Maria Exemplo de Souza', area: 'Trabalhista', assunto: 'Reclamação trabalhista', sugerirImportar: true, arquivos: 3 })
    expect(maria.cnjs.map((x) => x.numero).sort()).toEqual([P_TRAB.digitos, P_TRAB2.digitos].sort())
    expect(maria.cnjs.find((x) => x.numero === P_TRAB.digitos)).toMatchObject({ sugerido: true, motivo: 'Está na planilha de clientes.' })
    expect(maria.cnjs.find((x) => x.numero === P_TRAB2.digitos)).toMatchObject({ sugerido: true })
    const juris = p.clientes.flatMap((c) => c.cnjs).find((x) => x.numero === P_JURIS.digitos)!
    expect(juris).toMatchObject({ sugerido: false })
    expect(juris.motivo).toMatch(/vários clientes/)
    expect(juris.tambemEm).toHaveLength(2)
    expect(maria.planilha).toMatchObject({ contato: '(14) 99999-0001', situacao: 'Aguardando audiência' })
    const joao = p.clientes.find((c) => c.nomePasta === 'Aposentadoria Joao Ficticio')!
    expect(joao).toMatchObject({ nomeSugerido: 'Joao Ficticio', area: 'Previdenciário', assunto: 'Aposentadoria' })
    expect(joao.cnjs.map((x) => x.formatado)).toEqual([P_PREV.formatado]) // achado DENTRO do PDF compactado
    expect(joao.cnjs[0]).toMatchObject({ sugerido: true, motivo: 'Único número da pasta, citado como "processo nº".' })
    expect(p.clientes.find((c) => c.nomePasta?.startsWith('PEDRO'))).toMatchObject({ nomeSugerido: 'Pedro Teste da Silva', assunto: 'Auxílio-acidente', situacao: 'feito' })
    expect(p.clientes.find((c) => c.nomePasta?.startsWith('Nikolas'))!.alertas.join(' ')).toMatch(/menor/)
    expect(p.clientes.find((c) => c.nomePasta === 'Ação Banco Ficticio SA')).toMatchObject({ nomeSugerido: null, parteContraria: 'Banco Ficticio SA', sugerirImportar: false, area: 'Cível e Consumidor' })
    const mpf = p.clientes.find((c) => c.nomePasta === 'Denuncia MPF')!
    expect(mpf.sugerirImportar).toBe(false)
    const soPlanilha = p.clientes.find((c) => c.origem === 'planilha')!
    expect(soPlanilha).toMatchObject({ nomeSugerido: 'Carla So Na Planilha', assunto: 'Indenização' })
    expect(soPlanilha.cnjs.map((x) => x.formatado)).toEqual([P_PLAN.formatado])
    expect(p.planilha).toMatchObject({ linhas: 2, casadas: 1 })
    expect(p.modelos.find((m) => m.nome === 'Procuração ad judicia')).toMatchObject({ importavel: true })
    expect(p.modelos.find((m) => m.ext === '.doc')!.motivo).toMatch(/salve como \.docx/)
    expect(p.clientes.some((c) => c.nomePasta === 'MARIA atalho')).toBe(false)
    expect(foto(raiz)).toEqual(antes)
  })

  it('importa só o que foi marcado, sem duplicar na segunda vez, guardando só a referência da pasta', () => {
    db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-imp-')), 'juris.db'))
    const p = interna.publica
    const marcados = p.clientes.filter((c) => c.sugerirImportar && c.nomeSugerido)
    const sel = {
      propostaId: p.id,
      clientes: marcados.map((c) => ({ chave: c.chave, nome: c.nomeSugerido!, tipo: c.tipo, area: c.area, assunto: c.assunto, cnjs: c.cnjs.filter((x) => x.sugerido).map((x) => x.numero) })),
      modelos: p.modelos.filter((m) => m.importavel).map((m) => m.chave)
    }
    const r1 = aplicarImportacao(db, interna, sel)
    expect(r1).toMatchObject({ clientesCriados: marcados.length, processosCriados: 4, modelosCriados: 1, erros: [] })
    const maria = core.listClients(db).find((c) => c.nome === 'Maria Exemplo de Souza')!
    expect(maria.telefone).toBe('(14) 99999-0001')
    expect((maria as any).pasta).toBe(join(raiz, '01 - TRABALHISTA', 'MARIA EXEMPLO DE SOUZA - RT'))
    expect(maria.observacoes).toMatch(/Área: Trabalhista/)
    expect(core.findProcessByNumber(db, P_PREV.digitos)).toMatchObject({ fonte: 'importacao', titulo: 'Aposentadoria' })
    expect(core.listClients(db).some((c) => c.nome.includes('MPF') || c.nome.includes('Denuncia'))).toBe(false)
    expect(core.findProcessByNumber(db, P_JURIS.digitos)).toBeUndefined() // jurisprudência não vira processo
    expect(listTemplates(db).find((t) => t.nome === 'Procuração ad judicia')!.conteudo).toContain('{{cliente.nome}}')
    const r2 = aplicarImportacao(db, interna, sel)
    expect(r2).toMatchObject({ clientesCriados: 0, clientesExistentes: marcados.length, processosCriados: 0, modelosCriados: 0, modelosExistentes: 1 })
    expect(foto(raiz)).toEqual(antes) // origem intacta depois de importar
    expect(() => aplicarImportacao(db, interna, { ...sel, propostaId: 'outra' })).toThrow(/Analise a pasta novamente/)
  })
})
