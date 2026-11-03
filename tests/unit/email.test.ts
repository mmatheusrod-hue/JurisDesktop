// Intimações por e-mail: regras, leitor MIME, cliente IMAP somente leitura e importação (dados fictícios).
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { deflateSync } from 'node:zlib'
import { computeCheckDigits } from '../../src/shared/cnj'
import { openDatabase, all, type DB } from '../../src/main/db'
import * as core from '../../src/main/store/core'
import { listPublications } from '../../src/main/store/extras'
import { pendenciasConferencia } from '../../src/main/store/conferencia'
import * as em from '../../src/main/store/email'
import { verificarConta, testarAcesso } from '../../src/main/services/emailMonitor'
import { abrirImap, criterioBusca } from '../../src/main/services/imap'
import { lerMensagem, htmlParaTexto, decodificarPalavras } from '../../src/main/services/mime'
import { semCabecalhoEmail, sugerirServidor, remetentePermitido, separarPorProcesso, cnjsComPosicao, normalizarRemetentes, dataImap, tipoPelaMensagem } from '../../src/shared/emailIntimacoes'
// @ts-expect-error módulo de teste em JavaScript
import { iniciarImapFalso, montarEmail } from '../imapFalso.mjs'

const cnj = (seq: string, j: string, tr: string, origem: string, ano = '2026') => {
  const dv = computeCheckDigits(seq, ano, j, tr, origem)
  return { digitos: `${seq}${dv}${ano}${j}${tr}${origem}`, formatado: `${seq}-${dv}.${ano}.${j}.${tr}.${origem}` }
}
const P1 = cnj('5001234', '4', '03', '6112')
const P2 = cnj('1009876', '8', '26', '0100')
const P3 = cnj('0010555', '5', '15', '0062')

describe('Regras de e-mail de intimações', () => {
  it('sugere o servidor pelo domínio e pelo MX do domínio próprio', async () => {
    expect((await sugerirServidor('fulano@gmail.com'))!).toMatchObject({ host: 'imap.gmail.com', porta: 993, senha: 'app' })
    expect((await sugerirServidor('fulano@uol.com.br'))!.host).toBe('imap.uol.com.br')
    expect((await sugerirServidor('fulano@hotmail.com'))!.senha).toBe('nao_suportado')
    const mx = async (d: string) => (d === 'escritorio-a.adv.br' ? ['aspmx.l.google.com.'] : d === 'escritorio-b.adv.br' ? ['mx.a.locaweb.com.br'] : [])
    expect((await sugerirServidor('a@escritorio-a.adv.br', mx))!.provedor).toBe('Gmail / Google Workspace')
    expect((await sugerirServidor('b@escritorio-b.adv.br', mx))!.host).toBe('email-ssl.com.br')
    expect((await sugerirServidor('c@escritorio-c.adv.br', mx))!.host).toBe('imap.escritorio-c.adv.br')
    expect(await sugerirServidor('sem-arroba')).toBeNull()
  })

  it('só aceita remetentes dos domínios da lista (subdomínio sim, imitação não)', () => {
    const lista = normalizarRemetentes(['jus.br', '@aasp.org.br', ' JUSBRASIL.com.br ', 'lixo inválido'])
    expect(lista).toEqual(['jus.br', 'aasp.org.br', 'jusbrasil.com.br'])
    expect(remetentePermitido('Sistema PJe <naoresponda@trf3.jus.br>', lista)).toBe(true)
    expect(remetentePermitido('esaj@tjsp.jus.br', lista)).toBe(true)
    expect(remetentePermitido('"Golpe" <intimacao@jus.br.golpe.com>', lista)).toBe(false)
    expect(remetentePermitido('cliente@gmail.com', lista)).toBe(false)
  })

  it('separa um resumo diário com vários processos e ignora número com dígito errado', () => {
    const errado = P1.formatado.replace(/^(\d{7})-(\d)/, (_m, a, b) => `${a}-${(Number(b) + 1) % 10}`)
    expect(cnjsComPosicao(`ver ${errado}`)).toEqual([])
    const txt = `Recortes de 03/11/2026\nProcesso ${P1.formatado}\nIntimação: manifeste-se em 15 dias.\nProcesso ${P2.formatado}\nDespacho: aguarde-se.\nProcesso ${P1.formatado} (continuação)\nJuntada.`
    const t = separarPorProcesso(txt)
    expect(t.map((x) => x.numero)).toEqual([P1.digitos, P2.digitos])
    expect(t[0].texto).toContain('manifeste-se em 15 dias')
    expect(t[0].texto).toContain('Juntada')
    expect(t[1].texto).toContain('aguarde-se')
    expect(t[1].texto).not.toContain('manifeste-se')
    expect(separarPorProcesso('Newsletter sem processo')).toEqual([])
    expect(tipoPelaMensagem('Aviso de intimação', '')).toBe('Intimação')
    expect(dataImap('2026-11-03')).toBe('03-Nov-2026')
    expect(criterioBusca(['jus.br', 'aasp.org.br'], { desde: '04-Oct-2026' })).toBe('SINCE 04-Oct-2026 (OR FROM "jus.br" FROM "aasp.org.br")')
    expect(criterioBusca(['jus.br'], { uidMaiorQue: 9 })).toBe('UID 10:* FROM "jus.br"')
  })
})

describe('Leitor MIME', () => {
  it('lê assunto codificado, quoted-printable em latin1 e prefere o texto simples', () => {
    expect(decodificarPalavras('=?UTF-8?B?SW50aW1hw6fDo28=?= =?ISO-8859-1?Q?_eletr=F4nica?=')).toBe('Intimação eletrônica')
    const bruto = montarEmail({
      de: 'PJe <pje@trf3.jus.br>',
      assunto: '=?ISO-8859-1?Q?Intima=E7=E3o?=',
      data: '2026-11-03T13:00:00Z',
      messageId: '<a1@trf3.jus.br>',
      texto: `Processo ${P1.formatado}\nFica Vossa Senhoria intimada para manifestação no prazo de 15 (quinze) dias.`,
      html: '<p>versão HTML</p>',
      charset: 'iso-8859-1',
      cte: 'quoted-printable'
    })
    const m = lerMensagem(bruto)
    expect(m.assunto).toBe('Intimação')
    expect(m.texto).toContain('manifestação no prazo de 15 (quinze) dias')
    expect(m.texto).not.toContain('versão HTML')
    expect(m.messageId).toBe('<a1@trf3.jus.br>')
    expect(m.data).toBe('2026-11-03T13:00:00.000Z')
  })

  it('converte HTML (entidades e tabelas) e lê PDF anexo e e-mail encaminhado', () => {
    expect(htmlParaTexto('<style>x{}</style><p>Intima&ccedil;&atilde;o&nbsp;&#8211; prazo</p><table><tr><td>Processo</td><td>123</td></tr></table>')).toBe('Intimação – prazo\n\nProcesso 123')
    const conteudo = deflateSync(Buffer.from(`BT /F1 12 Tf 72 712 Td (Decisao no processo ${P2.formatado}) Tj ET`, 'latin1'))
    const pdf = Buffer.concat([Buffer.from(`%PDF-1.4\n1 0 obj << /Length ${conteudo.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'), conteudo, Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1')])
    const bruto = montarEmail({ de: 'esaj@tjsp.jus.br', assunto: 'Publicação', data: '2026-11-02T10:00:00Z', messageId: '<a2@tjsp.jus.br>', html: '<b>Veja o anexo</b>', texto: '', cte: 'base64', anexos: [{ nome: 'decisao.pdf', tipo: 'application/pdf', conteudo: pdf }] })
    const m = lerMensagem(bruto)
    expect(m.texto).toContain('Veja o anexo')
    expect(m.texto).toContain(`Decisao no processo ${P2.formatado}`)
    expect(m.anexos).toEqual(['decisao.pdf'])
    const fw = Buffer.from(
      `From: eu@exemplo.test\r\nSubject: Fwd: aviso\r\nMessage-ID: <fw@x>\r\nContent-Type: multipart/mixed; boundary="z"\r\n\r\n--z\r\nContent-Type: text/plain\r\n\r\nSegue.\r\n--z\r\nContent-Type: message/rfc822\r\n\r\nFrom: eproc@trf4.jus.br\r\nSubject: Evento 12\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nIntimação eletrônica no processo ${P3.formatado}.\r\n--z--\r\n`,
      'utf8'
    )
    const f = lerMensagem(fw)
    expect(f.texto).toContain('De: eproc@trf4.jus.br')
    expect(f.texto).toContain(`Intimação eletrônica no processo ${P3.formatado}`)
  })
})

describe('IMAP somente leitura e importação para Publicações', () => {
  let srv: any
  let db: DB
  let conta: em.EmailConta
  const SENHA = 'senha-de-app-teste'
  const conector = (cfg: any) => abrirImap({ ...cfg, host: '127.0.0.1', porta: srv.porta, tls: false })

  beforeAll(async () => {
    srv = await iniciarImapFalso({ senha: SENHA })
    db = openDatabase(join(mkdtempSync(join(tmpdir(), 'juris-email-')), 'juris.db'))
    core.saveProfile(db, { oab_numero: '999001', oab_uf: 'SP', nome: 'Advogada Teste' })
    core.createProcess(db, { numero_cnj: P1.digitos })
    srv.adicionar({ de: 'Sistema PJe <naoresponda@trf3.jus.br>', assunto: 'Aviso de intimação', data: '2026-11-03T12:00:00Z', messageId: '<i1@trf3.jus.br>', texto: `Processo ${P1.formatado}\nFica a parte autora intimada para, no prazo de 15 (quinze) dias, manifestar-se sobre o laudo.` })
    srv.adicionar({ de: 'Cliente <cliente@gmail.com>', assunto: `Dúvida sobre ${P1.formatado}`, data: '2026-11-03T12:05:00Z', messageId: '<c1@gmail.com>', texto: 'Mensagem pessoal que não deve ser baixada.' })
    srv.adicionar({ de: 'AASP <recortes@aasp.org.br>', assunto: 'Recortes do dia', data: '2026-11-03T08:00:00Z', messageId: '<r1@aasp.org.br>', texto: `Processo ${P2.formatado}\nDespacho: digam as partes.\nProcesso ${P3.formatado}\nIntimação: audiência designada.` })
    srv.adicionar({ de: 'TJSP <noticias@tjsp.jus.br>', assunto: 'Boletim', data: '2026-11-03T09:00:00Z', messageId: '<n1@tjsp.jus.br>', texto: 'Boletim sem número de processo.' })
    srv.adicionar({ de: 'PJe <naoresponda@trf3.jus.br>', assunto: 'Aviso antigo', data: '2026-08-01T12:00:00Z', messageId: '<velho@trf3.jus.br>', texto: `Processo ${P1.formatado} antigo.` })
    conta = em.salvarConta(db, '', { email: 'advogado@exemplo.test', host: 'imap.exemplo.test', porta: 993 })
  })
  afterAll(async () => {
    await srv?.fechar()
    db?.close()
  })

  it('recusa conexão sem TLS fora do 127.0.0.1 e senha errada sem expor a senha', async () => {
    await expect(abrirImap({ host: 'imap.exemplo.test', porta: 143, usuario: 'x', senha: 'y', tls: false })).rejects.toThrow(/sem criptografia/)
    const r = await testarAcesso({ host: '127.0.0.1', porta: srv.porta, usuario: 'advogado@exemplo.test', senha: 'senha-errada', tls: false })
    expect(r.ok).toBe(false)
    expect(r.mensagem).toMatch(/recusados/)
    expect(r.mensagem).not.toContain('senha-errada')
    expect((await testarAcesso({ host: '127.0.0.1', porta: srv.porta, usuario: 'advogado@exemplo.test', senha: SENHA, tls: false })).mensagem).toMatch(/5 mensagem/)
  })

  it('lê só e-mails de tribunais desde 30 dias, cria publicações, movimentação e pendência, sem alterar a caixa', async () => {
    const r = await verificarConta(db, conta, SENHA, { conector, agora: new Date('2026-11-03T15:00:00Z') })
    expect(r).toMatchObject({ status: 'ok', lidos: 3, novas: 3, vinculadas: 1, movimentacoes: 1 })
    // Corpo baixado só dos 3 remetentes da lista (o e-mail do cliente e o aviso de agosto nunca foram baixados).
    expect(srv.baixados().sort()).toEqual([1, 3, 4])
    expect(srv.alteracoes()).toEqual([])
    expect(srv.comandos.some((c: string) => /^EXAMINE/i.test(c))).toBe(true)
    expect(srv.comandos.join('\n')).not.toContain(SENHA)

    const pubs = listPublications(db, {})
    expect(pubs.map((p) => p.numero_cnj).sort()).toEqual([P1.digitos, P2.digitos, P3.digitos].sort())
    const p1 = pubs.find((p) => p.numero_cnj === P1.digitos)!
    expect(p1).toMatchObject({ data_disponibilizacao: '2026-11-03', tipo: 'Intimação', tribunal: 'TRF3', fonte: 'email (advogado@exemplo.test)' })
    expect(p1.process_id).not.toBeNull()
    expect(p1.texto).toContain('Aviso recebido por e-mail em 03/11/2026')
    expect(semCabecalhoEmail(p1.texto)).toMatch(/^Aviso de intimação\nProcesso /)
    const p3 = pubs.find((p) => p.numero_cnj === P3.digitos)!
    expect(p3.texto).toContain('audiência designada')
    expect(p3.texto).not.toContain('digam as partes')

    const pend = pendenciasConferencia(db)
    expect(pend).toHaveLength(1)
    expect(pend[0]).toMatchObject({ fonte: 'email', numero_cnj: P1.digitos })
    expect(pend[0].sugestoes.some((s) => s.dias === 15 && s.marcoTipo === 'dia_do_comeco')).toBe(true)

    const c = em.getConta(db, '', conta.id)
    expect(c).toMatchObject({ ultimo_status: 'ok', uid_validity: '7', ultimo_uid: 5, total_avisos: 3 })
    expect(em.mensagensLidas(db, '', conta.id).map((m) => m.publicacoes).sort()).toEqual([0, 1, 2])
  })

  it('na próxima verificação lê só o que chegou depois e não duplica', async () => {
    const atual = em.getConta(db, '', conta.id)
    const antes = srv.baixados().length
    let r = await verificarConta(db, atual, SENHA, { conector, agora: new Date('2026-11-03T15:15:00Z') })
    expect(r).toMatchObject({ status: 'ok', lidos: 0, novas: 0 })
    expect(srv.baixados().length).toBe(antes)
    srv.adicionar({ de: 'PJe <naoresponda@trt15.jus.br>', assunto: 'Citação', data: '2026-11-03T16:00:00Z', messageId: '<i2@trt15.jus.br>', texto: `Processo ${P3.formatado}\nFica citada a reclamada.` })
    r = await verificarConta(db, em.getConta(db, '', conta.id), SENHA, { conector, agora: new Date('2026-11-03T16:30:00Z') })
    expect(r).toMatchObject({ status: 'ok', lidos: 1, novas: 1 })
    expect(all(db, 'SELECT COUNT(*) AS n FROM publications')).toEqual([{ n: 4 }])
    expect(srv.alteracoes()).toEqual([])
  })

  it('cada advogado vê só os seus e-mails; sem senha a verificação avisa', async () => {
    const outra = em.salvarConta(db, 'usuario-b', { email: 'b@exemplo.test', host: 'imap.exemplo.test' })
    expect(em.listarContas(db, '').map((c) => c.email)).toEqual(['advogado@exemplo.test'])
    expect(em.listarContas(db, 'usuario-b').map((c) => c.email)).toEqual(['b@exemplo.test'])
    expect(() => em.getConta(db, '', outra.id)).toThrow(/não encontrado/)
    expect(() => em.salvarConta(db, '', { email: 'advogado@exemplo.test', host: 'imap.exemplo.test' })).toThrow(/já está cadastrado/)
    const r = await verificarConta(db, outra, null, { conector })
    expect(r.status).toBe('erro')
    expect(r.mensagem).toMatch(/Senha do e-mail não encontrada/)
  })

  it('servidor sem AUTH=PLAIN usa LOGIN com aspas escapadas', async () => {
    const senha = 'se"nha\\dif'
    const s2 = await iniciarImapFalso({ senha, semAuthPlain: true })
    try {
      const r = await testarAcesso({ host: '127.0.0.1', porta: s2.porta, usuario: 'advogado@exemplo.test', senha, tls: false })
      expect(r.ok).toBe(true)
      expect(s2.comandos).toContain('LOGIN (oculto)')
    } finally {
      await s2.fechar()
    }
  })
})
