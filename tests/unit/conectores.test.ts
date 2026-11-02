import { describe, it, expect } from 'vitest'
import { consultarDatajud, parseDatajud, datajudUrl } from '../../src/main/services/datajud'
import { parseSgs, sgsUrl } from '../../src/main/services/bcb'
import { parseDjenItems, consultarDjen, djenUrl } from '../../src/main/services/djen'
import { computeCheckDigits } from '../../src/shared/cnj'

const numero = (() => {
  const seq = '0001234'
  return `${seq}${computeCheckDigits(seq, '2024', '8', '26', '0100')}202482601 00`.replace(' ', '')
})()

function mockFetch(status: number, body: unknown): any {
  return async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
}

describe('Conector DataJud', () => {
  it('monta URL por tribunal', () => {
    expect(datajudUrl('tjsp')).toBe('https://api-publica.datajud.cnj.jus.br/api_publica_tjsp/_search')
  })
  it('interpreta resposta com movimentos e complementos', () => {
    const r = parseDatajud({
      hits: {
        hits: [
          {
            _source: {
              numeroProcesso: numero,
              classe: { nome: 'Procedimento Comum Cível' },
              grau: 'G1',
              orgaoJulgador: { nome: '1ª Vara Cível' },
              assuntos: [{ nome: 'Indenização por Dano Moral' }],
              dataHoraUltimaAtualizacao: '2026-10-01T12:00:00.000Z',
              movimentos: [{ codigo: 26, nome: 'Distribuição', dataHora: '2024-01-10T10:00:00.000Z', complementosTabelados: [{ nome: 'tipo_de_distribuicao_redistribuicao', descricao: 'sorteio' }] }]
            }
          }
        ]
      }
    })
    expect(r.status).toBe('ok')
    expect(r.dados?.movimentos[0]).toMatchObject({ descricao: 'Distribuição', codigo: 26 })
    expect(r.dados?.movimentos[0].complemento).toContain('sorteio')
    expect(r.dados?.assuntos).toBe('Indenização por Dano Moral')
  })
  it('trata não encontrado, chave recusada, indisponibilidade e falta de chave', async () => {
    expect(parseDatajud({ hits: { hits: [] } }).status).toBe('nao_encontrado')
    expect((await consultarDatajud(mockFetch(401, 'no'), 'k', numero)).status).toBe('erro')
    expect((await consultarDatajud(mockFetch(503, 'x'), 'k', numero)).status).toBe('indisponivel')
    const offline: any = async () => {
      throw new TypeError('fetch failed')
    }
    const r = await consultarDatajud(offline, 'k', numero)
    expect(r.status).toBe('indisponivel')
    expect(r.mensagem).toMatch(/dados locais/)
    expect((await consultarDatajud(mockFetch(200, {}), '', numero)).status).toBe('erro')
  })
})

describe('Conector BCB/SGS', () => {
  it('monta URL e interpreta série mensal', () => {
    expect(sgsUrl(433, '2026-01', '2026-02')).toContain('bcdata.sgs.433/dados?formato=json&dataInicial=01/01/2026&dataFinal=28/02/2026')
    expect(parseSgs([{ data: '01/01/2026', valor: '0.16' }, { data: '01/02/2026', valor: '-0.10' }])).toEqual([
      { mes: '2026-01', valor: 0.16 },
      { mes: '2026-02', valor: -0.1 }
    ])
  })
})

describe('Conector DJEN', () => {
  it('monta URL com OAB/UF e período', () => {
    const u = djenUrl({ numeroOab: '123456', ufOab: 'sp', de: '2026-11-01', ate: '2026-11-02' }, 1)
    expect(u).toContain('numeroOab=123456')
    expect(u).toContain('ufOab=SP')
  })
  it('interpreta comunicações e lida com indisponibilidade', async () => {
    const items = parseDjenItems({ count: 1, items: [{ id: 99, data_disponibilizacao: '2026-11-01', siglaTribunal: 'TJSP', numero_processo: numero, tipoComunicacao: 'Intimação', nomeOrgao: '1ª Vara', texto: '<p>Intime-se</p>', link: 'https://x' }] })
    expect(items[0]).toMatchObject({ external_id: 'djen:99', tribunal: 'TJSP', texto: 'Intime-se', numero_cnj: numero })
    const r = await consultarDjen(mockFetch(500, 'erro'), { numeroOab: '1', ufOab: 'SP', de: '2026-11-01', ate: '2026-11-02' })
    expect(r.status).toBe('indisponivel')
  })
})
