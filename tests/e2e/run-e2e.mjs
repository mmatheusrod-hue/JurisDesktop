// Testes ponta a ponta: abre o aplicativo Electron real e executa os fluxos de aceitação pela interface.
// Uso:  npm run test:e2e                         (Electron de desenvolvimento + build em out/)
//       E2E_EXE=dist/win-unpacked/JurisDesktop.exe node tests/e2e/run-e2e.mjs   (executável empacotado)
//       E2E_ONLINE=1 ...                         (inclui consultas reais ao DataJud e ao Banco Central)
import { _electron as electron } from 'playwright-core'
import electronPath from 'electron'
import { mkdtempSync, existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const ROOT = resolve(import.meta.dirname, '..', '..')
const SHOTS = join(ROOT, 'tests', 'e2e', 'screenshots')
mkdirSync(SHOTS, { recursive: true })
const DATA = mkdtempSync(join(tmpdir(), 'juris-e2e-'))
const EXE = process.env.E2E_EXE ? resolve(ROOT, process.env.E2E_EXE) : null
const ONLINE = process.env.E2E_ONLINE === '1'
const results = []
let app, page

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function cnj(seq, ano, j, tr, origem) {
  const base = BigInt(`${seq}${ano}${j}${tr}${origem}00`)
  const dv = (98n - (base % 97n)).toString().padStart(2, '0')
  return `${seq}-${dv}.${ano}.${j}.${tr}.${origem}`
}
const PROC = cnj('0001234', '2026', '8', '26', '0100')

async function launch(extraArgs = [], extraEnv = {}) {
  const opts = {
    env: { ...process.env, JURIS_TEST: '1', JURIS_DATA_DIR: DATA, ELECTRON_ENABLE_LOGGING: '0', ...extraEnv },
    timeout: 60000
  }
  app = EXE ? await electron.launch({ ...opts, executablePath: EXE, args: extraArgs }) : await electron.launch({ ...opts, executablePath: String(electronPath), args: [ROOT, ...extraArgs] })
  page = await app.firstWindow()
  page.setDefaultTimeout(20000)
  await page.waitForLoadState('domcontentloaded')
  await page.setViewportSize?.({ width: 1440, height: 900 }).catch(() => {})
}
async function close() {
  await app.close()
}
const callApi = (method, ...args) => page.evaluate(async ([m, a]) => window.juris.call(m, ...a), [method, args])
async function apiOk(method, ...args) {
  const r = await callApi(method, ...args)
  if (!r.ok) throw new Error(`${method}: ${r.error.code} ${r.error.message}`)
  return r.data
}
const nav = (label) => page.locator('aside.sidebar').getByRole('button', { name: label, exact: false }).first().click()
async function shot(name) {
  await page.waitForTimeout(300)
  await page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

async function closeDialogs() {
  for (let i = 0; i < 3 && (await page.locator('.backdrop').count()); i++) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(150)
  }
}

async function step(id, nome, fn) {
  const t0 = Date.now()
  await closeDialogs().catch(() => {})
  try {
    const detalhe = await fn()
    results.push({ id, nome, ok: true, ms: Date.now() - t0, detalhe: detalhe ?? '' })
    console.log(`✔ ${id} ${nome}${detalhe ? ' — ' + detalhe : ''}`)
  } catch (e) {
    results.push({ id, nome, ok: false, ms: Date.now() - t0, detalhe: String(e?.message ?? e).slice(0, 400) })
    console.log(`✘ ${id} ${nome} — ${e?.message ?? e}`)
    try {
      await shot(`FALHA-${id}`)
    } catch {}
  }
}

console.log(`Dados de teste em: ${DATA}\nAlvo: ${EXE ?? 'Electron de desenvolvimento'}\n`)

// 1 ─ Primeira execução
await launch()
await step('T01', 'Primeira execução exibe apenas OAB e UF e abre o painel', async () => {
  await page.getByText('Bem-vindo ao Juris Desktop').waitFor()
  const inputs = await page.locator('form[aria-label="Cadastro inicial"] input, form[aria-label="Cadastro inicial"] select').count()
  if (inputs !== 2) throw new Error(`esperados 2 campos, encontrados ${inputs}`)
  if (await page.locator('input[type=password]').count()) throw new Error('há campo de senha')
  await shot('01-boas-vindas')
  await page.getByRole('button', { name: 'Iniciar meu escritório' }).click()
  await page.getByText('Informe o número da OAB.').waitFor()
  await page.getByLabel('Número da OAB').fill('123456')
  await page.getByLabel('UF da OAB').selectOption('SP')
  await page.getByRole('button', { name: 'Iniciar meu escritório' }).click()
  await page.getByRole('heading', { name: /Bom trabalho/ }).waitFor()
  await page.getByText('Comece cadastrando seus dados').waitFor()
  await shot('02-painel-vazio')
  return 'sem login/senha; validação de campo obrigatório; painel com estado vazio'
})
await close()

// 2 ─ Reinicialização e persistência
await launch()
await step('T02', 'Reabertura vai direto ao painel com o perfil salvo', async () => {
  await page.getByRole('heading', { name: /Bom trabalho/ }).waitFor()
  await page.getByText('OAB 123456/SP').first().waitFor()
  return 'perfil persistido no SQLite local'
})

// 3 ─ Clientes
await step('T03', 'Cadastro, validação e edição de cliente', async () => {
  await nav('Clientes')
  await page.getByRole('button', { name: 'Novo cliente' }).click()
  await page.getByLabel('Nome / razão social').fill('Maria Fictícia de Teste')
  await page.getByLabel('CPF').fill('111.111.111-11')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText('CPF inválido').waitFor()
  await page.getByLabel('CPF').fill('529.982.247-25')
  await page.getByLabel('E-mail').fill('maria.ficticia@exemplo.com')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByRole('heading', { name: 'Maria Fictícia de Teste' }).waitFor()
  await page.getByRole('button', { name: 'Editar' }).click()
  await page.getByLabel('Telefone').fill('(11) 90000-0000')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText('(11) 90000-0000').waitFor()
  await shot('03-cliente')
  return 'CPF inválido rejeitado; cliente criado e editado'
})

// 4 ─ Processos
await step('T04', 'Cadastro de processo por número CNJ e consulta', async () => {
  await nav('Processos')
  // O botão do cabeçalho sempre existe; a lista vazia mostra um segundo igual quando termina de carregar.
  await page.getByRole('button', { name: 'Cadastrar processo' }).first().click()
  await page.getByLabel('Número CNJ').fill('0001234-00.2026.8.26.0100')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText(/Dígito verificador inválido/).waitFor()
  await page.getByLabel('Número CNJ').fill(PROC)
  await page.getByLabel('Cliente', { exact: true }).selectOption({ label: 'Maria Fictícia de Teste' })
  await page.getByLabel('Título / apelido').fill('Ação de cobrança — teste')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByRole('heading', { name: PROC }).waitFor()
  await page.getByText('TJSP').first().waitFor()
  await page.getByRole('button', { name: 'Processos', exact: true }).first().click()
  await page.getByPlaceholder(/Número, título/).fill('cobrança')
  await page.getByText(PROC).waitFor()
  // duplicidade
  const dup = await callApi('processes.create', { numero_cnj: PROC })
  if (dup.ok || dup.error.code !== 'DUPLICADO') throw new Error('duplicidade não bloqueada')
  await shot('04-processos')
  return `${PROC} → TJSP; dígito inválido rejeitado; duplicidade bloqueada`
})

await step('T05', 'Movimentação manual e sugestão de prazo (Central Inteligente)', async () => {
  await page.getByText(PROC).first().click()
  await page.getByRole('tab', { name: /Movimentações/ }).click()
  await page.getByRole('button', { name: 'Registrar movimentação' }).click()
  await page.getByLabel('Descrição').fill('Publicada sentença de procedência')
  await page.getByLabel('Teor / complemento').fill('Julgo procedente o pedido. Intimem-se.')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText('Publicada sentença de procedência').waitFor()
  await page.getByRole('button', { name: 'Prazo?' }).first().click()
  await page.getByText('Apelação').first().waitFor()
  await page.getByText('Embargos de declaração').first().waitFor()
  await shot('05-sugestao-prazo')
  await page.getByRole('button', { name: /Não abre prazo/ }).click()
  return 'sugestões: apelação e embargos; movimentação marcada como analisada'
})

// 6 ─ Prazos
await step('T06', 'Prazo judicial com cálculo sugerido, confirmação e histórico', async () => {
  await nav('Central de Prazos')
  await page.getByRole('button', { name: 'Novo prazo judicial' }).click()
  await page.getByLabel('Processo vinculado').selectOption({ index: 1 })
  await page.getByLabel('Tipo de prazo').selectOption('contestacao')
  await page.getByLabel('Marco inicial').fill(today())
  await page.getByRole('button', { name: 'Calcular', exact: true }).click()
  await page.getByText('Vencimento sugerido:').waitFor()
  await shot('06-calculo-prazo')
  await page.getByRole('button', { name: 'Usar este vencimento' }).click()
  await page.getByLabel('Responsável').fill('Dra. Teste')
  await page.getByRole('button', { name: 'Salvar prazo' }).click()
  await page.getByRole('cell', { name: /Contestação/ }).first().waitFor()
  await page.getByText('Não confirmado').first().waitFor()
  // duplicidade
  const list = await apiOk('deadlines.list', { status: 'pendente' })
  const d = list.find((x) => x.titulo === 'Contestação')
  const dup = await callApi('deadlines.create', { process_id: d.process_id, titulo: 'Contestação', tipo: 'contestacao', data_vencimento: d.data_vencimento })
  if (dup.ok || dup.error.code !== 'DUPLICADO') throw new Error('prazo duplicado não bloqueado')
  // confirmação
  await page.getByRole('cell', { name: /Contestação/ }).first().click()
  await page.getByRole('button', { name: 'Confirmar vencimento' }).first().click()
  await page.getByLabel('Fonte da conferência').fill('Intimação conferida no sistema do tribunal (teste)')
  await page.getByRole('button', { name: 'Confirmar vencimento' }).last().click()
  await page.getByText(/Confirmado em/).waitFor()
  await page.getByText('vencimento confirmado').first().waitFor()
  await shot('07-prazo-detalhe')
  await page.keyboard.press('Escape')
  return `vencimento sugerido ${d.data_vencimento} (15 dias úteis); duplicidade bloqueada; confirmação com fonte e histórico`
})

await step('T07', 'Alertas: prazo vencendo hoje gera alerta crítico persistente e notificação', async () => {
  const procs = await apiOk('processes.list', {})
  await apiOk('deadlines.create', { process_id: procs[0].id, titulo: 'Manifestação urgente', tipo: 'manifestacao', data_vencimento: today(), responsavel: 'Dra. Teste' })
  await page.getByText(/alerta\(s\) crítico\(s\)/).waitFor({ timeout: 15000 })
  const notifs = await apiOk('debug.notifications')
  if (!notifs.some((n) => /vence HOJE/i.test(n.title))) throw new Error('notificação não emitida: ' + JSON.stringify(notifs))
  // não duplica ao verificar de novo
  const again = await apiOk('alerts.check')
  if (again.novos !== 0) throw new Error('alerta duplicado')
  // simula passagem do tempo: no dia seguinte vira "vencido"
  const tomorrow = new Date(Date.now() + 86400000).toISOString()
  const r = await apiOk('debug.alertCheckAt', tomorrow)
  await shot('08-alerta-critico')
  await page.getByRole('button', { name: 'Ver alertas' }).click()
  await page.getByText('Prazo vence HOJE').first().waitFor()
  await shot('09-painel-alertas')
  await page.getByRole('button', { name: 'Ciente de todos' }).click()
  await page.getByText(/alerta\(s\) crítico\(s\)/).waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Fechar alertas' }).click()
  return `notificação do Windows emitida (${notifs.length}); sem duplicidade; D+1 gerou ${r.novos} alerta(s) de vencido; faixa some após ciência`
})

await step('T08', 'Cumprimento exige evidência', async () => {
  const list = await apiOk('deadlines.list', { status: 'pendente' })
  const d = list.find((x) => x.titulo === 'Manifestação urgente')
  const semEv = await callApi('deadlines.complete', d.id, '')
  if (semEv.ok) throw new Error('aceitou cumprimento sem evidência')
  await nav('Central de Prazos')
  await page.getByRole('cell', { name: /Manifestação urgente/ }).first().click()
  await page.getByRole('button', { name: 'Registrar cumprimento' }).click()
  await page.getByLabel('Evidência').fill('Protocolo nº TESTE-0001')
  await page.getByRole('button', { name: 'Marcar como cumprido' }).click()
  await page.getByText(/evidência: Protocolo nº TESTE-0001/).waitFor()
  await page.keyboard.press('Escape')
  return 'cumprimento registrado com evidência'
})

// 9 ─ Tarefas
await step('T09', 'Tarefas: criação, edição e conclusão (separadas dos prazos)', async () => {
  await nav('Tarefas')
  await page.getByRole('button', { name: 'Nova tarefa' }).click()
  await page.getByLabel('Título').fill('Separar documentos da cliente')
  await page.getByLabel('Data limite').fill(today())
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText('Separar documentos da cliente').waitFor()
  await page.getByRole('button', { name: 'Editar' }).first().click()
  await page.getByLabel('Prioridade').selectOption('alta')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.getByText('alta').first().waitFor()
  await page.getByRole('checkbox', { name: /Concluir Separar/ }).click()
  await page.getByText('Nenhuma tarefa').waitFor()
  await page.getByRole('button', { name: 'Concluídas' }).click()
  await page.getByText('Separar documentos da cliente').waitFor()
  const all = await apiOk('tasks.list', {})
  const prazos = await apiOk('deadlines.list', {})
  if (all.length !== 1 || all[0].status !== 'concluida') throw new Error('tarefa não concluída')
  if (prazos.some((p) => p.titulo === 'Separar documentos da cliente')) throw new Error('tarefa misturada com prazos')
  return 'tarefa criada, editada e concluída; não aparece entre prazos'
})

// 10 ─ Agenda
await step('T10', 'Agenda: compromisso, visão mensal e exportação .ics', async () => {
  await nav('Agenda')
  await page.getByRole('button', { name: 'Novo compromisso' }).click()
  await page.getByLabel('Título').fill('Audiência de conciliação (teste)')
  await page.getByLabel('Tipo').selectOption('audiencia')
  await page.getByLabel('Data').fill(today())
  await page.getByRole('button', { name: 'Salvar' }).click()
  await page.locator('.ev').filter({ hasText: 'Audiência de conciliação' }).first().waitFor()
  await shot('10-agenda')
  const f = join(DATA, 'agenda.ics')
  const r = await apiOk('agenda.exportIcs', today().slice(0, 8) + '01', today().slice(0, 8) + '28', f)
  const ics = readFileSync(f, 'utf8')
  if (!ics.includes('BEGIN:VCALENDAR') || !ics.includes('Audiência de conciliação')) throw new Error('ICS inválido')
  await page.getByRole('button', { name: 'Semana' }).click()
  await page.getByRole('button', { name: 'Dia' }).click()
  return `${r.itens} itens exportados para .ics`
})

// 11 ─ Documentos e modelos
await step('T11', 'Documentos: importação, geração por modelo (PDF e DOCX)', async () => {
  const src = join(DATA, 'peticao-teste.txt')
  writeFileSync(src, 'Arquivo de teste do Juris Desktop')
  const imp = await apiOk('documents.import', { categoria: 'Testes' }, [src])
  const tpl = (await apiOk('templates.list')).find((t) => t.nome === 'Procuração ad judicia')
  const clients = await apiOk('clients.list', {})
  const r = await apiOk('templates.render', tpl.id, { clientId: clients[0].id })
  if (!r.texto.includes('Maria Fictícia de Teste') || !r.texto.includes('123456')) throw new Error('modelo não preenchido')
  const pdf = await apiOk('documents.generate', { titulo: 'Procuração teste', texto: r.texto, formato: 'pdf', clientId: clients[0].id, salvarNoSistema: true, exportar: true, testPath: join(DATA, 'proc.pdf') })
  const docx = await apiOk('documents.generate', { titulo: 'Procuração teste', texto: r.texto, formato: 'docx', clientId: clients[0].id, salvarNoSistema: true, exportar: true, testPath: join(DATA, 'proc.docx') })
  const pdfHead = readFileSync(join(DATA, 'proc.pdf')).subarray(0, 5).toString()
  const docxHead = readFileSync(join(DATA, 'proc.docx')).subarray(0, 2).toString()
  if (pdfHead !== '%PDF-' || docxHead !== 'PK') throw new Error(`arquivos inválidos ${pdfHead} ${docxHead}`)
  await nav('Documentos')
  await page.getByText('Procuração teste').first().waitFor()
  await shot('11-documentos')
  return `${imp.importados} importado; PDF ${pdf.tamanho} B e DOCX ${docx.tamanho} B gerados e salvos`
})

// 12 ─ Calculadoras
await step('T12', 'Calculadora com índices informados (sem internet) e memória', async () => {
  await apiOk('indices.saveManual', 'IPCA', [{ mes: '2025-01', valor: 1 }, { mes: '2025-02', valor: 2 }, { mes: '2025-03', valor: -0.5 }])
  const r = await apiOk('calc.completo', { valor: 1000, serie: 'IPCA', buscarOnline: false, correcao: { valor: 1000, mesInicial: '2025-01', mesFinal: '2025-03', serie: [] } })
  if (r.resultado.valorCorrigido !== 1025.05) throw new Error('valor corrigido ' + r.resultado.valorCorrigido)
  const falta = await callApi('calc.completo', { valor: 1000, serie: 'IPCA', buscarOnline: false, correcao: { valor: 1000, mesInicial: '2025-01', mesFinal: '2025-06', serie: [] } })
  if (falta.ok) throw new Error('calculou com índice faltante')
  await nav('Calculadoras')
  await page.getByRole('tab', { name: 'Contagem de prazo' }).click()
  await page.getByRole('button', { name: 'Calcular' }).click()
  await page.getByText(/Vencimento SUGERIDO/).waitFor()
  await shot('12-calculadora')
  return 'R$ 1.000,00 → R$ 1.025,05; recusa calcular sem índice'
})

// 13 ─ Auditoria
await step('T13', 'Auditoria da rotina gera pendências priorizadas e PDF', async () => {
  const a = await apiOk('audit.routine')
  const pdf = await apiOk('audit.routinePdf', join(DATA, 'auditoria.pdf'))
  if (!existsSync(pdf.arquivo)) throw new Error('PDF não gerado')
  await nav('Auditoria da rotina')
  await page.getByText('Relatório de pendências').waitFor()
  await shot('13-auditoria')
  return `${a.achados.length} pendência(s): ${JSON.stringify(a.resumo)}`
})

// 14 ─ Backup e restauração
await step('T14', 'Backup íntegro e restauração', async () => {
  const f = join(DATA, 'teste.jdbackup')
  const b = await apiOk('backup.create', f)
  const insp = await apiOk('backup.inspect', f)
  if (!insp.ok) throw new Error('backup inválido: ' + insp.motivo)
  await apiOk('clients.create', { tipo: 'PF', nome: 'Cliente criado depois do backup' })
  const bad = join(DATA, 'falso.jdbackup')
  writeFileSync(bad, 'não é um banco')
  const rb = await callApi('backup.restore', bad)
  if (rb.ok) throw new Error('aceitou backup inválido')
  await apiOk('backup.restore', f)
  const names = (await apiOk('clients.list', {})).map((c) => c.nome)
  if (names.includes('Cliente criado depois do backup')) throw new Error('restauração não aplicada')
  if (!names.includes('Maria Fictícia de Teste')) throw new Error('dados perdidos na restauração')
  return `backup ${b.tamanho} B verificado; arquivo falso rejeitado; restauração devolveu o estado anterior`
})
await shot('14-painel-final')
await close()

// 18 ─ Monitoramento automático do DJEN contra servidor simulado (não consulta OAB real)
{
  const { createServer } = await import('node:http')
  const hits = []
  const digits = PROC.replace(/\D/g, '')
  const server = createServer((req, res) => {
    hits.push(req.url)
    const adv = [{ advogado: { numero_oab: '123456', uf_oab: 'SP' } }]
    const items = [
      { id: 9001, data_disponibilizacao: today(), siglaTribunal: 'TJSP', tipoComunicacao: 'Intimação', nomeOrgao: '1ª Vara Cível (simulada)', texto: 'Intime-se a parte autora para se manifestar sobre a contestação no prazo de 15 (quinze) dias.', numero_processo: digits, link: null, destinatarioadvogados: adv },
      { id: 9002, data_disponibilizacao: today(), siglaTribunal: 'TJSP', tipoComunicacao: 'Intimação', nomeOrgao: '2ª Vara Cível (simulada)', texto: 'Publicada sentença. Intimem-se.', numero_processo: cnj('0009876', '2025', '8', '26', '0100').replace(/\D/g, ''), link: null, destinatarioadvogados: adv },
      { id: 9003, data_disponibilizacao: today(), siglaTribunal: 'TJSP', tipoComunicacao: 'Intimação', nomeOrgao: 'Outra vara', texto: 'Comunicação de outro advogado.', numero_processo: digits, link: null, destinatarioadvogados: [{ advogado: { numero_oab: '654321', uf_oab: 'SP' } }] }
    ]
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: 'success', count: items.length, items }))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}/api/v1/comunicacao`
  await launch([], { JURIS_DJEN_BASE: base, JURIS_DISCOVERY_INTERVAL_MS: '0' })
  await step('T18', 'Monitoramento diário do DJEN: ativação, novas publicações, vínculo ao processo e alerta', async () => {
    await nav('Publicações')
    await page.getByText('Monitoramento automático diário').waitFor()
    await page.getByRole('checkbox', { name: 'Monitorar o DJEN diariamente' }).check()
    await page.locator('#monitor-status').getByText(/ok, 2 nova/).waitFor({ timeout: 20000 })
    if (!hits.length || !hits[0].includes('numeroOab=123456') || !hits[0].includes('ufOab=SP')) throw new Error('consulta não usou a OAB do perfil: ' + hits[0])
    const pubs = await apiOk('publications.list', { status: 'nova' })
    if (pubs.length !== 2) throw new Error(`esperadas 2 publicações (a de outra OAB descartada), obtidas ${pubs.length}`)
    const procs = await apiOk('processes.list', {})
    const p = procs.find((x) => x.numero_cnj === digits)
    const movs = await apiOk('movements.list', p.id)
    if (!movs.some((m) => m.fonte === 'djen' && m.relevante === 1)) throw new Error('publicação não registrada como movimentação relevante')
    const alerts = await apiOk('alerts.list', { naoLidos: true })
    if (!alerts.some((a) => a.ref_tipo === 'publicacao' && /2 nova/.test(a.titulo))) throw new Error('alerta de publicações não gerado')
    const notifs = await apiOk('debug.notifications')
    if (!notifs.some((n) => /publicaç/i.test(n.title))) throw new Error('notificação não emitida')
    await shot('15-monitor-djen')
    await page.getByRole('button', { name: 'Verificar agora' }).click()
    await page.getByText(/0 nova\(s\)/).first().waitFor()
    const movs2 = await apiOk('movements.list', p.id)
    if (movs2.length !== movs.length) throw new Error('verificação repetida duplicou movimentações')
    return `${hits.length} consulta(s) ao DJEN simulado; 2 novas (1 de outra OAB descartada); movimentação relevante no processo; alerta + notificação; sem duplicidade`
  })
  await step('T19', 'Descoberta pela OAB: varredura de 30 dias, deduplicação, revisão e importação', async () => {
    const antes = hits.length
    await nav('Descoberta por OAB')
    await page.getByRole('heading', { name: 'Descoberta de processos pela OAB' }).waitFor()
    await page.getByText('Cobertura parcial e declarada').waitFor()
    await page.getByRole('button', { name: '30 dias' }).click()
    await page.getByRole('button', { name: 'Iniciar varredura' }).click()
    await page.getByRole('cell', { name: /concluída/ }).first().waitFor({ timeout: 60000 })
    const consultas = hits.slice(antes)
    if (consultas.length < 30) throw new Error(`esperadas 30 consultas (1 por dia), feitas ${consultas.length}`)
    if (!consultas.every((u) => u.includes('numeroOab=123456') && /dataDisponibilizacaoInicio=(\d{4}-\d{2}-\d{2})&dataDisponibilizacaoFim=\1/.test(u))) throw new Error('consultas não foram por OAB e dia a dia')
    const runs = await apiOk('discovery.runs', 1)
    const r = runs[0]
    if (r.status !== 'concluida' || r.dias_ok !== 30 || r.encontrados !== 2 || r.novos !== 1 || r.existentes !== 1) throw new Error('resultado inesperado: ' + JSON.stringify(r))
    await page.getByRole('tab', { name: /Para revisar \(1\)/ }).waitFor()
    await shot('16-descoberta-oab')
    const novo = cnj('0009876', '2025', '8', '26', '0100')
    await page.getByRole('checkbox', { name: `Selecionar ${novo}` }).check()
    await page.getByRole('button', { name: /Importar selecionados \(1\)/ }).click()
    await page.getByRole('tab', { name: /Em Meus processos \(2\)/ }).waitFor()
    const procs = await apiOk('processes.list', {})
    const imp = procs.find((p) => p.numero_cnj === novo.replace(/\D/g, ''))
    if (!imp || imp.fonte !== 'djen') throw new Error('processo não importado com origem DJEN')
    const movs = await apiOk('movements.list', imp.id)
    if (!movs.length) throw new Error('comunicações não vinculadas ao processo importado')
    return `30 dias consultados (1 req/dia, OAB do perfil); ${r.encontrados} processos distintos (${r.novos} novo, ${r.existentes} já cadastrado); importado com ${movs.length} movimentação(ões) de origem DJEN`
  })
  await step('T20', 'Pendências de conferência: intimação do DJEN vira prazo sugerido só após revisão humana', async () => {
    const antes = await apiOk('deadlines.pendencias', 50)
    const alvo = antes.find((p) => p.fonte === 'djen' && p.sugestoes.some((s) => s.tipo === 'manifestacao' && s.dias === 15 && s.vencimento))
    if (!alvo) throw new Error('nenhuma pendência de manifestação sugerida: ' + JSON.stringify(antes.map((p) => p.descricao)))
    const sug = alvo.sugestoes.find((s) => s.tipo === 'manifestacao' && s.dias === 15)
    if (sug.marcoTipo !== 'disponibilizacao_dje' || sug.dias !== 15) throw new Error('sugestão inesperada ' + JSON.stringify(sug))
    const prazosAntes = (await apiOk('deadlines.list', { status: 'pendente' })).length
    await apiOk('alerts.check')
    // Um aviso por dia (chave conferencia:<data>); pode já ter sido gerado e lido em passos anteriores do mesmo dia.
    const alertas = await apiOk('alerts.list', { limit: 500 })
    if (!alertas.some((a) => a.chave === `conferencia:${today()}`)) throw new Error('alerta de intimações sem análise não gerado')
    await nav('Central de Prazos')
    await page.getByText('Pendências de conferência').waitFor()
    await shot('17-pendencias-conferencia')
    if ((await apiOk('deadlines.list', { status: 'pendente' })).length !== prazosAntes) throw new Error('pendência virou prazo sem confirmação')
    await page.locator('div.row').filter({ hasText: 'Manifestação · 15 dia' }).first().getByRole('button', { name: 'Revisar e criar prazo' }).click()
    await page.getByRole('dialog').getByText('Novo prazo judicial').waitFor()
    if ((await page.getByLabel('Tipo de marco').inputValue()) !== 'disponibilizacao_dje') throw new Error('marco não veio como disponibilização')
    await page.getByRole('button', { name: 'Calcular', exact: true }).click()
    await page.getByRole('button', { name: 'Usar este vencimento' }).click()
    await page.getByLabel('Responsável').fill('Dra. Teste')
    await page.getByRole('button', { name: 'Salvar prazo' }).click()
    await page.getByText(/Prazo cadastrado/).first().waitFor()
    const depois = await apiOk('deadlines.pendencias', 50)
    if (depois.some((p) => p.movement_id === alvo.movement_id)) throw new Error('pendência continuou após criar o prazo')
    const criado = (await apiOk('deadlines.list', { status: 'pendente' })).find((d) => d.movement_id === alvo.movement_id)
    if (!criado || criado.data_vencimento !== sug.vencimento || criado.vencimento_confirmado !== 0) throw new Error('prazo criado diferente do sugerido: ' + JSON.stringify(criado))
    return `${antes.length} pendência(s); sugestão Manifestação 15 dias úteis a partir da disponibilização → ${criado.data_vencimento}; alerta diário de conferência; prazo só criado após revisão (não confirmado)`
  })
  await step('T27', 'Resumo organizado da intimação: "em resumo", "o que fazer", prazos com vencimento sugerido e texto integral legível', async () => {
    // Texto FICTÍCIO longo (estrutura típica de decisão de perícia em JEF).
    const longo =
      'Vistos. Determino a realização de perícia médica, nomeando perito do juízo. Quesitos do juízo: 1. O periciando é portador de doença? 2. Há incapacidade para o trabalho? 3. A incapacidade é permanente? ' +
      'Faculto às partes, no prazo comum de 10 (dez) dias, a apresentação de quesitos complementares, bem como a indicação de assistentes técnicos. Fixo os honorários periciais em R$ 300,00 para clínico geral; R$ 400,00 para ortopedista. ' +
      'Com a apresentação dos laudos periciais, abra-se vista às partes para manifestação, no prazo de 15 dias úteis. Tudo cumprido, tornem conclusos para deliberação. Intimem-se. FULANA DE TAL EXEMPLO Juíza Federal Substituta'
    const r = await apiOk('textos.resumir', longo, { data: today(), fonte: 'djen', orgao: 'JEF (simulado)' })
    const [p10, p15] = r.prazos
    if (r.tipoAto.id !== 'decisao' || !r.emResumo.includes('Foi determinada perícia médica.')) throw new Error('resumo inesperado: ' + JSON.stringify(r.emResumo))
    if (p10.dias !== 10 || p10.destinatario !== 'as partes' || !p10.vencimento || p10.marcoTipo !== 'disponibilizacao_dje') throw new Error('prazo de 10 dias sem vencimento: ' + JSON.stringify(p10))
    if (p15.inicio !== 'evento_futuro' || p15.vencimento !== null) throw new Error('prazo condicionado recebeu vencimento: ' + JSON.stringify(p15))
    if (r.quesitos?.total !== 3 || r.assinatura !== 'FULANA DE TAL EXEMPLO — Juíza Federal Substituta') throw new Error('quesitos/assinatura')
    // Na tela: abre a intimação do DJEN simulado e confere a leitura organizada.
    await nav('Publicações')
    await page.locator('.segmented').getByRole('button', { name: 'Todas' }).click()
    await page.locator('tr.clickable', { hasText: '1ª Vara Cível (simulada)' }).first().click()
    const dlg = page.getByRole('dialog')
    await dlg.getByRole('heading', { name: 'Em resumo' }).waitFor()
    await dlg.getByRole('heading', { name: 'O que você precisa fazer' }).waitFor()
    await dlg.getByText('começa a contar desta intimação').waitFor()
    await dlg.getByText(/Vencimento sugerido/).waitFor()
    await dlg.getByText(/a parte autora/).first().waitFor()
    await dlg.getByText(/manifestar-se sobre a contestação/).first().waitFor()
    await shot('25-resumo-intimacao')
    await dlg.getByRole('button', { name: 'Revisar e criar este prazo' }).click()
    await page.getByRole('dialog').getByText('Novo prazo judicial').waitFor()
    if ((await page.getByLabel('Tipo de marco').inputValue()) !== 'disponibilizacao_dje') throw new Error('marco do prazo não veio da disponibilização')
    await closeDialogs()
    // Texto longo colado pela tela ("Resumir texto colado").
    await page.getByRole('button', { name: 'Resumir texto colado' }).click()
    await page.getByLabel('Texto da intimação').fill(longo)
    await page.getByRole('button', { name: 'Resumir', exact: true }).click()
    const dlg2 = page.getByRole('dialog')
    await dlg2.getByText('Foi determinada perícia médica.').waitFor()
    await dlg2.getByText('ainda não começou').waitFor()
    await dlg2.getByText('começa a contar desta intimação').waitFor()
    await dlg2.getByText('Ver os 3 quesitos do juízo').waitFor()
    await dlg2.getByText('FULANA DE TAL EXEMPLO — Juíza Federal Substituta').waitFor()
    await shot('26-resumo-texto-longo')
    await closeDialogs()
    return `decisão longa → ${r.emResumo.length} pontos "em resumo", prazo de 10 dias com vencimento sugerido ${p10.vencimento} e prazo de 15 dias marcado como "ainda não começou"; 3 quesitos; assinatura; na tela, intimação do DJEN com prazo, destinatário, vencimento e criação de prazo pré-preenchida; texto longo colado resumido pela tela`
  })
  await close()
  server.close()
}

// 15 ─ Operação sem internet / APIs indisponíveis
await launch(['--proxy-server=http://127.0.0.1:9'])
await step('T15', 'Sem internet: funções locais operam e integrações informam indisponibilidade', async () => {
  await page.getByRole('heading', { name: /Bom trabalho/ }).waitFor()
  await apiOk('datajud.setAtivo', true, true)
  const procs = await apiOk('processes.list', {})
  const s = await apiOk('processes.sync', procs[0].id)
  if (s.status !== 'indisponivel') throw new Error('status DataJud: ' + s.status + ' ' + s.mensagem)
  const p = await apiOk('publications.sync', today(), today())
  if (p.status !== 'indisponivel') throw new Error('status DJEN: ' + p.status)
  const c = await apiOk('clients.create', { tipo: 'PF', nome: 'Cliente cadastrado offline' })
  const proc = await apiOk('processes.get', procs[0].id)
  await apiOk('datajud.setAtivo', false, false)
  return `DataJud: "${s.mensagem.slice(0, 70)}…"; DJEN: indisponível; cadastro local ok (#${c.id}); processo marcado "${proc.sync_status}"`
})
await close()

// 28 ─ Importar pasta do escritório (pasta FICTÍCIA com a mesma organização da pasta real)
{
  const { readdirSync, statSync } = await import('node:fs')
  const IMP = mkdtempSync(join(tmpdir(), 'servicos-e2e-'))
  const C1 = cnj('0020001', '2025', '5', '15', '0001')
  const C2 = cnj('5000777', '2026', '4', '03', '6325')
  const C3 = cnj('0099991', '2019', '8', '26', '0100')
  const arq = (rel, txt) => {
    mkdirSync(join(IMP, rel, '..'), { recursive: true })
    writeFileSync(join(IMP, rel), txt)
  }
  arq(`01 - TRABALHISTA/ANA TESTE DE OLIVEIRA - RT/inicial ${C1}.txt`, 'Petição inicial (fictícia).')
  arq('01 - TRABALHISTA/ANA TESTE DE OLIVEIRA - RT/andamento.txt', `Processo nº ${C1} — audiência designada.`)
  arq('02 - PREVIDENCIARIO/Aposentadoria Bento Teste/peticao.txt', `Processo nº ${C2}. Requer a concessão do benefício.`)
  arq('03 - CIVEL E CONSUMIDOR/Ação Banco Teste SA/contrato.txt', `Precedente citado: ${C3}.`)
  arq('04 - PENAL E ADMINISTRATIVO/Denuncia MPF/nota.txt', 'material que não deve entrar')
  const foto = () => {
    const out = []
    const andar = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const abs = join(d, e.name)
        if (e.isDirectory()) andar(abs)
        else out.push(`${abs} ${statSync(abs).size} ${statSync(abs).mtimeMs}`)
      }
    }
    andar(IMP)
    return out.sort().join('\n')
  }
  const antes = foto()
  await launch()
  await step('T28', 'Importar pasta do escritório: análise somente leitura, revisão (nome preenchido, MPF fora) e cadastro sem duplicar', async () => {
    await nav('Importar pasta')
    await page.getByRole('heading', { name: 'Importar pasta do escritório' }).waitFor()
    await page.getByLabel('Pasta de trabalho').fill(IMP)
    await page.getByRole('button', { name: 'Analisar pasta' }).click()
    await page.getByRole('table', { name: 'Clientes propostos' }).waitFor({ timeout: 60000 })
    if (!(await page.getByRole('button', { name: 'Marcar Denuncia MPF' }).count())) throw new Error('pasta do MPF deveria vir desmarcada')
    await page.getByLabel('Nome do cliente — Ação Banco Teste SA').fill('Cliente Banco Teste')
    await page.getByRole('button', { name: /^1 de 1 marcado/ }).first().click()
    await page.getByText('provável processo do cliente').first().waitFor()
    await shot('27-importar-pasta-revisao')
    await page.getByRole('button', { name: 'Importar selecionados' }).click()
    await page.getByLabel('Resultado da importação').waitFor()
    await shot('28-importar-pasta-resultado')
    const clientes = (await apiOk('clients.list', {})).map((c) => c.nome)
    for (const n of ['Ana Teste de Oliveira', 'Bento Teste', 'Cliente Banco Teste']) if (!clientes.includes(n)) throw new Error('cliente não importado: ' + n)
    if (clientes.some((n) => /MPF|Denuncia/.test(n))) throw new Error('pasta do MPF importada')
    const procs = (await apiOk('processes.list', {})).map((p) => p.numero_cnj)
    const d = (c) => c.replace(/\D/g, '')
    if (!procs.includes(d(C1)) || !procs.includes(d(C2))) throw new Error('processos do cliente não importados')
    if (procs.includes(d(C3))) throw new Error('precedente citado virou processo')
    const ana = (await apiOk('clients.list', {})).find((c) => c.nome === 'Ana Teste de Oliveira')
    if (!(await apiOk('clients.get', ana.id)).pasta?.endsWith('ANA TESTE DE OLIVEIRA - RT')) throw new Error('pasta do cliente não vinculada')
    if (foto() !== antes) throw new Error('a pasta de origem foi alterada')
    return '3 clientes cadastrados (um com nome preenchido na revisão), 2 processos do cliente, precedente citado e pasta do MPF fora; pasta do cliente vinculada; origem intacta'
  })
  await step('T29', 'Colar lista de processos (PJe, e-SAJ, PJe-JT): leitura, revisão do cliente, audiência na agenda e sem duplicar', async () => {
    const L1 = cnj('5007001', '2026', '4', '03', '6325')
    const L2 = cnj('1007002', '2025', '8', '26', '0453')
    const L3 = cnj('0017003', '2025', '5', '15', '0090')
    const lista = `${L1}\t\t\n1ª Vara Gabinete JEF Fictícia\n21/10/2026\nPROCEDIMENTO DO JUIZADO ESPECIAL CÍVEL\nROSA LISTA FICTICIA\nINSTITUTO NACIONAL DO SEGURO SOCIAL - INSS\nConclusos para despacho\nForo de Cidade Fictícia\n\n* [${L2}](https://esaj.exemplo/x)\nUsucapião\nUsucapião Extraordinária\nRecebido em:\n10/09/2025 - 2ª Vara\n\nProcesso ATOrd ${L3} ATOrd ${L3} \npartes:TOMAS LISTA FICTICIO x EMPRESA LISTA FICTICIA LTDA\nAudiência em: 15/02/2099 10:45\nÓrgão Julgador Colegiado CON1 - FictíciaCON1 - Fictícia\tData da Audiência --\tData da Autuação 12/08/202512/08/2025\tAbrir o Peticionar, processo ${L3}`
    await nav('Processos')
    await page.getByRole('button', { name: 'Colar lista de processos' }).click()
    await page.getByLabel('Lista de processos').fill(lista)
    await page.getByRole('button', { name: 'Ler lista' }).click()
    await page.getByRole('table', { name: 'Processos da lista' }).waitFor()
    if ((await page.getByLabel(`Cliente de ${L1}`).inputValue()) !== 'Rosa Lista Ficticia') throw new Error('cliente sugerido errado')
    await page.getByLabel(`Cliente de ${L2}`).fill('Cliente Usucapiao Ficticio')
    await shot('29-colar-lista-revisao')
    await page.getByRole('button', { name: 'Cadastrar 3 processo(s)' }).click()
    await page.getByLabel('Resultado do cadastro em lote').waitFor()
    const procs = await apiOk('processes.list', {})
    const d = (c) => c.replace(/\D/g, '')
    for (const c of [L1, L2, L3]) if (!procs.some((p) => p.numero_cnj === d(c))) throw new Error('processo não cadastrado ' + c)
    const p3 = procs.find((p) => p.numero_cnj === d(L3))
    if (p3.cliente_nome !== 'Tomas Lista Ficticio' || p3.parte_contraria !== 'Empresa Lista Ficticia Ltda') throw new Error('partes do PJe-JT erradas: ' + JSON.stringify(p3))
    const eventos = await apiOk('agenda.items', '2099-02-01', '2099-02-28')
    if (!JSON.stringify(eventos).includes(L3)) throw new Error('audiência não foi para a agenda')
    // Colar de novo não duplica.
    await page.getByRole('button', { name: 'Fechar' }).last().click()
    const antesN = (await apiOk('processes.list', {})).length
    const r2 = await apiOk('processos.lerLista', lista)
    if (r2.itens.filter((i) => i.processoId).length !== 3) throw new Error('não reconheceu processos já cadastrados')
    await apiOk('processos.importarLista', r2.itens.map((i) => ({ numero: i.numero, cliente: i.clienteSugerido, lado: i.ladoSugerido })))
    if ((await apiOk('processes.list', {})).length !== antesN) throw new Error('duplicou processos')
    return '3 processos de 3 formatos cadastrados; cliente sugerido pela parte e preenchido na revisão; parte contrária e audiência na agenda; colar de novo não duplica'
  })
  await close()
  try {
    rmSync(IMP, { recursive: true, force: true })
  } catch {}
}

// 30–31 ─ Intimações por e-mail (servidor IMAP FALSO em 127.0.0.1, sem TLS só em teste, e-mails fictícios) e WhatsApp no modo local
{
  const { iniciarImapFalso } = await import('../imapFalso.mjs')
  const { DatabaseSync } = await import('node:sqlite')
  const SENHA_IMAP = 'senha-de-app-ficticia-e2e'
  const imap = await iniciarImapFalso({ usuario: 'advogado.teste@exemplo.test', senha: SENHA_IMAP })
  const P_EMAIL = cnj('5004321', '2026', '4', '03', '6112')
  const agoraIso = new Date().toISOString()
  imap.adicionar({ de: 'Sistema PJe <naoresponda@trf3.jus.br>', assunto: 'Aviso de intimação', data: agoraIso, messageId: '<e2e-1@trf3.jus.br>', texto: `Processo ${P_EMAIL}
Fica a parte autora intimada para, no prazo de 15 (quinze) dias, manifestar-se sobre o laudo pericial.` })
  imap.adicionar({ de: 'Cliente <cliente@exemplo.test>', assunto: `Pergunta sobre ${P_EMAIL}`, data: agoraIso, messageId: '<e2e-2@exemplo.test>', texto: 'E-mail pessoal: não deve ser baixado.' })
  await launch([], { JURIS_IMAP_SEM_TLS: '1' })
  await step('T30', 'Intimações por e-mail: senha cifrada, leitura só de remetentes de tribunais sem alterar a caixa, publicação com resumo e pendência, sem duplicar', async () => {
    await apiOk('processes.create', { numero_cnj: P_EMAIL })
    await nav('Publicações')
    await page.getByRole('button', { name: 'Cadastrar e-mail' }).click()
    await page.locator('#email-conta').fill('advogado.teste@exemplo.test')
    await page.locator('#email-senha').click()
    await page.getByLabel('Orientação do provedor').waitFor()
    await page.locator('#email-senha').fill(SENHA_IMAP)
    await page.locator('#email-host').fill('127.0.0.1')
    await page.getByLabel('Porta').fill(String(imap.porta))
    await page.getByRole('button', { name: 'Testar e salvar' }).click()
    await page.getByText('1 e-mail(s) de tribunais lido(s): 1 aviso(s) novo(s), 1 em processos cadastrados', { exact: false }).first().waitFor({ timeout: 30000 })
    if (JSON.stringify(imap.baixados()) !== '[1]') throw new Error('baixou e-mails fora da lista: ' + JSON.stringify(imap.baixados()))
    if (imap.alteracoes().length) throw new Error('alterou a caixa: ' + imap.alteracoes().join(', '))
    if (!imap.comandos.some((c) => /^EXAMINE/i.test(c))) throw new Error('não abriu em modo leitura')
    // Senha: não volta para a tela nem fica em texto puro no banco.
    const contas = await apiOk('email.contas')
    const visivel = JSON.stringify(contas) + (await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.body.innerText))
    if (visivel.includes(SENHA_IMAP)) throw new Error('senha visível na interface')
    const bd = new DatabaseSync(join(DATA, 'juris.db'), { readOnly: true })
    const seg = bd.prepare("SELECT value FROM secrets WHERE key LIKE 'email.senha.%'").all()
    bd.close()
    if (seg.length !== 1 || seg[0].value.includes(SENHA_IMAP) || Buffer.from(seg[0].value, 'base64').toString('latin1').includes(SENHA_IMAP)) throw new Error('senha não cifrada')
    // Publicação com selo "e-mail", resumo organizado e aviso sobre a data.
    const linha = page.locator('tr', { hasText: P_EMAIL }).first()
    await linha.getByText('e-mail', { exact: true }).waitFor()
    await linha.click()
    await page.getByLabel('Resumo da intimação').waitFor()
    await page.getByText('Aviso recebido por e-mail: a data mostrada é a do e-mail').waitFor()
    await shot('30-intimacao-por-email')
    await closeDialogs()
    const pend = await apiOk('deadlines.pendencias')
    const p = pend.find((x) => x.fonte === 'email')
    if (!p || !p.sugestoes.some((s) => s.dias === 15)) throw new Error('pendência de conferência não criada: ' + JSON.stringify(pend.map((x) => x.fonte)))
    // Verificar de novo não duplica nem baixa nada.
    await page.locator('[aria-label="E-mail advogado.teste@exemplo.test"]').getByRole('button', { name: 'Verificar', exact: true }).click()
    await page.getByText('Nenhum e-mail novo dos remetentes da lista.').first().waitFor({ timeout: 30000 })
    const pubs = (await apiOk('publications.list', {})).filter((x) => x.fonte.startsWith('email'))
    if (pubs.length !== 1 || imap.baixados().length !== 1) throw new Error(`duplicou: ${pubs.length} publicação(ões), ${imap.baixados().length} download(s)`)
    return `caixa aberta com EXAMINE; 1 de 2 e-mails baixado (o do cliente não); ${imap.comandos.length} comandos, nenhum de alteração; senha cifrada (DPAPI) e fora da interface; publicação "e-mail" com resumo, aviso de data e pendência de 15 dias; 2ª verificação sem duplicar`
  })
  await step('T31', 'WhatsApp no modo local: mostra onde fica o QR oficial da Meta e o que falta, sem QR falso', async () => {
    await nav('WhatsApp e agentes')
    await page.getByRole('heading', { name: 'WhatsApp e agentes' }).waitFor()
    await page.getByText('é o da própria Meta', { exact: false }).first().waitFor()
    const passos = await page.getByLabel('Passos para conectar o WhatsApp').locator('li').count()
    if (passos !== 5) throw new Error('passos: ' + passos)
    const qr = await page.locator('main canvas, main img[alt*="QR" i], main svg[aria-label*="QR" i]').count()
    if (qr) throw new Error('QR exibido no modo local')
    await shot('31-whatsapp-modo-local')
    return '5 passos (WhatsApp Business, Meta Business, app da Meta, servidor HTTPS, conectar) e nenhum QR gerado pelo app'
  })
  await close()
  await imap.fechar()
}

// 21–24 ─ Modo escritório (SaaS): control plane real em 127.0.0.1, e-mail e provedor de IA SIMULADOS, dados DEMO
{
  const { spawn } = await import('node:child_process')
  const { createServer } = await import('node:http')
  const CP_DIR = mkdtempSync(join(tmpdir(), 'juris-cp-e2e-'))
  const SAAS_DATA = mkdtempSync(join(tmpdir(), 'juris-saas-e2e-'))
  const CHAVE = 'sk-demo-valida-0123456789abcdef'
  const provedor = createServer((req, res) => {
    const ok = req.headers['x-api-key'] === CHAVE || req.headers.authorization === `Bearer ${CHAVE}` || req.headers['xi-api-key'] === CHAVE
    res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' })
    res.end(JSON.stringify(ok ? { data: [{ id: 'modelo-demo' }], voices: [] } : { error: 'invalid' }))
  })
  await new Promise((r) => provedor.listen(0, '127.0.0.1', r))
  const cpProc = spawn(process.execPath, [join(ROOT, 'out', 'server', 'control-plane.js')], {
    env: { ...process.env, JURIS_CP_DATA_DIR: CP_DIR, JURIS_CP_PORT: '0', JURIS_CP_AMBIENTE: 'teste', JURIS_CP_PROVEDORES_BASE: `http://127.0.0.1:${provedor.address().port}` },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const cpUrl = await new Promise((resolveUrl, reject) => {
    let buf = ''
    const t = setTimeout(() => reject(new Error('control plane não iniciou')), 20000)
    cpProc.stdout.on('data', (d) => {
      buf += d
      const m = /\{"pronto":true,"url":"([^"]+)"/.exec(buf)
      if (m) {
        clearTimeout(t)
        resolveUrl(m[1])
      }
    })
  })
  const codigo = (email, finalidade = 'verify') => {
    const f = join(CP_DIR, 'caixa-saida-dev', 'emails.jsonl')
    const linhas = readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    return linhas.filter((e) => e.para === email && e.finalidade === finalidade).at(-1).codigo
  }
  const SENHA = 'frase longa de demonstração 2026'
  const env = { JURIS_DATA_DIR: SAAS_DATA, JURIS_CONTROL_PLANE_URL: cpUrl }
  let escA = ''

  await launch([], env)
  await step('T21', 'Modo escritório: dados bloqueados sem login; cadastro com e-mail verificado; criação do escritório A', async () => {
    await page.getByRole('button', { name: /Usar conta de escritório/ }).click()
    await page.getByRole('heading', { name: 'Entrar no escritório' }).waitFor()
    for (const m of ['clients.list', 'profile.get', 'processes.list', 'app.info']) {
      const r = await callApi(m, ...(m === 'clients.list' || m === 'processes.list' ? [{}] : []))
      if (r.ok || r.error.code !== 'NAO_AUTENTICADO') throw new Error(`${m} respondeu sem login: ${JSON.stringify(r)}`)
    }
    await shot('18-saas-login')
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.getByLabel('Nome completo').fill('Ana Demo')
    await page.getByLabel('E-mail').fill('ana@alfa-demo.test')
    await page.getByLabel('Senha', { exact: true }).fill(SENHA)
    await page.getByLabel('Repita a senha').fill(SENHA)
    await page.getByLabel(/Li e aceito os termos/).check()
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.getByRole('heading', { name: 'Confirme seu e-mail' }).waitFor()
    await page.getByLabel('Código de 6 dígitos').fill(codigo('ana@alfa-demo.test'))
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click()
    await page.getByRole('heading', { name: /Olá, Ana/ }).waitFor()
    await page.locator('#e-nome').fill('Escritório Alfa DEMO')
    await page.locator('#e-oab').fill('999001')
    await page.locator('form[aria-label="Criar escritório"] select').selectOption('SP')
    await page.getByLabel(/Aceito os termos de uso/).check()
    await page.getByLabel(/Li o aviso de privacidade/).check()
    await page.getByRole('button', { name: 'Criar e entrar' }).click()
    await page.getByLabel('Escritório ativo: Escritório Alfa DEMO').waitFor({ timeout: 30000 })
    const est = await apiOk('conta.estado')
    escA = est.escritorioAtivo.id
    const perfil = await apiOk('profile.get')
    if (perfil?.oab_numero !== '999001') throw new Error('perfil do escritório não criado a partir da OAB')
    await apiOk('clients.create', { tipo: 'PF', nome: 'Cliente DEMO-A Exclusivo' })
    await shot('19-saas-escritorio-a')
    return `4 comandos de dados recusados sem login (NAO_AUTENTICADO); conta criada e e-mail confirmado (caixa de saída simulada); escritório A ativo com papel "${est.escritorioAtivo.papelRotulo}"`
  })

  await step('T22', 'Isolamento: escritório B não vê dados nem escolhe o escritório A; nenhum token na interface', async () => {
    await page.locator('aside.sidebar').getByRole('button', { name: 'Sair' }).click()
    await page.getByRole('heading', { name: 'Entrar no escritório' }).waitFor()
    const bloqueado = await callApi('clients.list', {})
    if (bloqueado.ok) throw new Error('dados acessíveis depois de sair')
    await apiOk('conta.cadastrar', { nome: 'Bruno Demo', email: 'bruno@beta-demo.test', senha: SENHA, aceiteTermos: true })
    await apiOk('conta.verificarEmail', { email: 'bruno@beta-demo.test', codigo: codigo('bruno@beta-demo.test') })
    await apiOk('conta.entrar', { email: 'bruno@beta-demo.test', senha: SENHA })
    const tentativa = await callApi('conta.selecionarEscritorio', escA)
    if (tentativa.ok || tentativa.error.code !== 'ESCRITORIO_NAO_ENCONTRADO') throw new Error('B conseguiu escolher o escritório A: ' + JSON.stringify(tentativa))
    await apiOk('conta.criarEscritorio', { nome: 'Escritório Beta DEMO', oabNumero: '999002', oabUf: 'RJ', aceiteTermos: true, aceitePrivacidade: true })
    await page.getByLabel('Escritório ativo: Escritório Beta DEMO').waitFor({ timeout: 30000 })
    const clientes = await apiOk('clients.list', {})
    if (clientes.some((c) => c.nome.includes('DEMO-A'))) throw new Error('vazamento: cliente do escritório A visível no B')
    const est = await apiOk('conta.estado')
    const visivel = await page.evaluate(() => JSON.stringify({ ls: { ...localStorage }, ss: { ...sessionStorage }, cookie: document.cookie, ponte: Object.keys(window.juris) }))
    const tudo = visivel + JSON.stringify(est)
    if (/token/i.test(JSON.stringify(est)) || /[A-Za-z0-9_-]{43}/.test(tudo)) throw new Error('possível token exposto na interface: ' + tudo.slice(0, 200))
    const dirs = readFileSync(join(SAAS_DATA, 'tenants', escA, 'juris.db')).includes(Buffer.from('Cliente DEMO-A Exclusivo'))
    const dirB = readFileSync(join(SAAS_DATA, 'tenants', est.escritorioAtivo.id, 'juris.db')).includes(Buffer.from('Cliente DEMO-A Exclusivo'))
    if (!dirs || dirB) throw new Error('bancos por escritório não estão separados')
    return `B recebeu ESCRITORIO_NAO_ENCONTRADO ao tentar abrir A; lista de clientes do B sem dados do A; bancos separados em tenants/<id>/juris.db; nenhum token em localStorage/sessionStorage/cookies/estado`
  })

  await step('T23', 'Integrações do escritório: chave de IA cifrada e testada, revogação, Google sem cliente OAuth e WhatsApp oficial pendente', async () => {
    await nav('Integrações')
    await page.getByRole('heading', { name: 'Integrações' }).waitFor()
    await page.getByRole('button', { name: 'Abrir WhatsApp e atendimento' }).waitFor()
    await page.locator('#k-anthropic').fill(CHAVE)
    await page.locator('#k-anthropic').locator('xpath=ancestor::form').getByRole('button', { name: 'Salvar chave' }).click()
    await page.getByText(/terminada em/).first().waitFor()
    const card = page.locator('.card', { has: page.locator('#k-anthropic') })
    await card.getByRole('button', { name: 'Testar conexão' }).click()
    await card.getByText(/Conexão confirmada/).waitFor()
    const lista = await apiOk('integracoes.listar')
    if (JSON.stringify(lista).includes(CHAVE)) throw new Error('a chave voltou para a interface')
    if (lista.googleConfigurado) throw new Error('Google aparece configurado sem cliente OAuth')
    if (!(await page.getByRole('button', { name: 'Conectar Google Agenda' }).isDisabled())) throw new Error('botão Google habilitado sem configuração')
    // Google usa só OAuth + PKCE: nenhum QR nesta tela.
    if ((await page.getByRole('button', { name: /celular/i }).count()) || (await page.getByRole('img', { name: /QR/ }).count())) throw new Error('QR do Google ainda presente')
    const ia = await apiOk('ia.salvarEscritorio', { claudeAtivo: true, orcamentoMensalBRL: 100 })
    if (!ia.claudeAtivo || ia.modoDemonstracao) throw new Error('Claude não ativou com chave conectada')
    const semGpt = await callApi('ia.salvarEscritorio', { openaiAtivo: true })
    if (semGpt.ok) throw new Error('GPT ativado sem chave')
    await shot('20-saas-integracoes')
    await card.getByRole('button', { name: 'Revogar' }).click()
    await card.getByText('Revogado').waitFor()
    const pos = await callApi('integracoes.testar', 'anthropic')
    if (pos.ok || pos.error.code !== 'NAO_CONECTADO') throw new Error('chave revogada continuou utilizável')
    if ((await apiOk('ia.escritorio')).claudeAtivo) throw new Error('Claude seguiu ativo após revogar')
    return 'chave salva (só os 4 últimos dígitos visíveis) e confirmada no provedor simulado; GPT recusado sem chave; Google sem QR (só OAuth); revogação desligou o Claude e bloqueou novo uso'
  })

  await step('T25', 'WhatsApp (casos 1, 2, 6 e 7): "Não conectado" → "Aguardando configuração Meta" sem QR; simulador DEMO com consentimento, HUMANO, SAIR e sem duplicar', async () => {
    await nav('WhatsApp e atendimento')
    await page.getByRole('heading', { name: 'WhatsApp e atendimento' }).waitFor()
    await page.getByText('MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP').first().waitFor()
    await page.getByText('Não conectado', { exact: true }).waitFor()
    if (!(await page.getByRole('radio', { name: /WhatsApp pessoal/ }).isDisabled())) throw new Error('WhatsApp pessoal deveria estar indisponível')
    await page.getByRole('button', { name: 'Conectar número' }).click()
    await page.getByText('Aguardando configuração Meta', { exact: true }).waitFor()
    await page.getByText('Para conectar de verdade, falta configurar').waitFor()
    if (await page.locator('svg[role="img"]').count()) throw new Error('QR exibido sem fluxo oficial da Meta')
    const est = await apiOk('whatsapp.estado')
    if (est.estado !== 'aguardando_configuracao' || est.metaConfigurada) throw new Error('estado inesperado ' + est.estado)
    await shot('22-whatsapp-aguardando-meta')
    // Simulador: primeiro contato → aviso de automação e pedido de consentimento.
    await page.getByRole('tab', { name: 'Atendimento' }).or(page.getByRole('button', { name: 'Atendimento', exact: true })).first().click()
    await page.getByLabel('Mensagem do contato').fill('Boa tarde, preciso de ajuda com o INSS')
    await page.getByRole('button', { name: 'Simular mensagem' }).click()
    await page.getByText(/assistente automático do escritório Escritório Beta DEMO/).waitFor()
    await page.getByLabel('Resumo para o atendente').getByText(/aguarda o consentimento/).waitFor()
    for (const t of ['SIM', 'Bruno Cliente DEMO', '2', 'Tive o benefício negado sem explicação.', 'NÃO']) {
      const r = await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000001', texto: t })
      if (r.enviadoExternamente) throw new Error('simulador enviou mensagem externa')
    }
    const dup = await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000001', texto: 'repetida', idMensagem: 'DEMO-msg-fixa' })
    const dup2 = await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000001', texto: 'repetida', idMensagem: 'DEMO-msg-fixa' })
    if (dup.duplicada || !dup2.duplicada) throw new Error('idempotência falhou')
    await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000002', texto: 'HUMANO' })
    await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000003', texto: 'SAIR' })
    const fora = await apiOk('whatsapp.simular', { contato: 'DEMO-5514900000003', texto: 'oi de novo' })
    if (fora.respostas.length || !fora.conversa.optOut) throw new Error('opt-out não respeitado')
    const bloqueio = await callApi('whatsapp.responder', fora.conversaId, 'Olá!')
    if (bloqueio.ok || bloqueio.error.code !== 'OPT_OUT') throw new Error('resposta humana enviada após SAIR')
    const real = await callApi('whatsapp.simular', { contato: '5514999999999', texto: 'oi' })
    if (real.ok || real.error.code !== 'SOMENTE_DEMO') throw new Error('simulador aceitou número real')
    await page.getByRole('button', { name: 'SIM', exact: true }).waitFor()
    await page.locator('[role="list"][aria-label="Conversas"] [role="listitem"]').first().click()
    await shot('23-whatsapp-atendimento-demo')
    const leads = await apiOk('leads.listar')
    if (leads.length !== 1 || leads[0].area !== 'Previdenciário' || !leads[0].demo) throw new Error('lead da triagem não criado corretamente: ' + JSON.stringify(leads))
    return 'aguardando configuração Meta com instruções e sem QR; aviso de automação + consentimento antes da triagem; lead Previdenciário (DEMO) criado; ID repetido não duplicou; HUMANO pausa; SAIR bloqueia automação e resposta humana; número real recusado no simulador'
  })

  await step('T26', 'Funil (caso 8) com decisões humanas e checklist; isolamento do WhatsApp e dos leads entre escritórios (caso 5)', async () => {
    const lead = (await apiOk('leads.listar'))[0]
    await page.getByRole('tab', { name: 'Leads e funil' }).or(page.getByRole('button', { name: 'Leads e funil', exact: true })).first().click()
    await page.getByRole('button', { name: /Pedir agendamento de reunião/ }).click()
    await page.getByText(/Agendamento SIMULADO: Google Agenda não conectado/).waitFor()
    for (const para of ['reuniao_realizada', 'contratado', 'conflitos_verificados', 'documentos_solicitados']) await apiOk('leads.transicao', lead.id, para)
    const incompleto = await callApi('leads.transicao', lead.id, 'documentos_conferidos')
    if (incompleto.ok || incompleto.error.code !== 'CHECKLIST_INCOMPLETO') throw new Error('conferência sem checklist completo')
    const det = await apiOk('leads.detalhe', lead.id)
    for (const i of det.checklist) await apiOk('leads.checklist', lead.id, i.id, true)
    for (const para of ['documentos_conferidos', 'minuta_em_revisao', 'minuta_aprovada', 'protocolado']) await apiOk('leads.transicao', lead.id, para)
    const fim = await apiOk('leads.detalhe', lead.id)
    if (fim.estado !== 'protocolado' || !fim.eventos.filter((e) => e.humano).every((e) => e.por === 'Bruno Demo' && e.papel === 'socio')) throw new Error('histórico sem identidade/papel validados')
    await nav('Equipe e segurança')
    await nav('WhatsApp e atendimento')
    await page.getByRole('tab', { name: 'Leads e funil' }).or(page.getByRole('button', { name: 'Leads e funil', exact: true })).first().click()
    await page.getByText('Protocolado (humano)').first().waitFor()
    await shot('24-funil-gates-humanos')
    // Isolamento: entra como Ana (escritório A) e não vê conversas nem leads do B.
    const convB = (await apiOk('whatsapp.conversas'))[0].id
    await apiOk('conta.sair')
    await apiOk('conta.entrar', { email: 'ana@alfa-demo.test', senha: SENHA })
    await apiOk('conta.selecionarEscritorio', escA)
    await page.getByLabel('Escritório ativo: Escritório Alfa DEMO').waitFor({ timeout: 30000 })
    if ((await apiOk('whatsapp.conversas')).length || (await apiOk('leads.listar')).length) throw new Error('vazamento de conversas/leads do B para o A')
    const c1 = await callApi('whatsapp.conversa', convB)
    const c2 = await callApi('leads.detalhe', lead.id)
    if (c1.ok || c2.ok || c1.error.code !== 'CONVERSA_NAO_ENCONTRADA' || c2.error.code !== 'LEAD_NAO_ENCONTRADO') throw new Error('A acessou recurso do B')
    if ((await apiOk('whatsapp.estado')).estado !== 'nao_configurado') throw new Error('estado do WhatsApp vazou entre escritórios')
    // Volta ao B para o próximo cenário.
    await apiOk('conta.sair')
    await apiOk('conta.entrar', { email: 'bruno@beta-demo.test', senha: SENHA })
    await apiOk('conta.selecionarEscritorio', (await apiOk('conta.estado')).escritorios.find((e) => e.nome === 'Escritório Beta DEMO').id)
    await page.getByLabel('Escritório ativo: Escritório Beta DEMO').waitFor({ timeout: 30000 })
    return 'agendamento marcado como SIMULADO; contratação, conferência, aprovação e protocolo registrados como decisões humanas do sócio; checklist incompleto bloqueou a conferência; A não vê nem abre conversa/lead do B (404) e o estado do WhatsApp é separado'
  })
  await close()

  await launch([], env)
  await step('T24', 'Sessão: reabrir o app retoma o escritório; trocar escritório e sair voltam a bloquear os dados', async () => {
    await page.getByLabel('Escritório ativo: Escritório Beta DEMO').waitFor({ timeout: 30000 })
    await page.locator('aside.sidebar').getByRole('button', { name: 'Trocar escritório' }).click()
    await page.getByRole('heading', { name: /Olá, Bruno/ }).waitFor()
    if ((await callApi('clients.list', {})).ok) throw new Error('dados acessíveis sem escritório escolhido')
    await page.getByRole('button', { name: 'Sair' }).click()
    await page.getByRole('heading', { name: 'Entrar no escritório' }).waitFor()
    await page.getByLabel('E-mail').fill('bruno@beta-demo.test')
    await page.getByLabel('Senha', { exact: true }).fill('senha errada qualquer')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await page.getByText('E-mail ou senha incorretos.').waitFor()
    await shot('21-saas-login-erro')
    return 'sessão retomada com o cofre do Windows ao reabrir; "Trocar escritório" e "Sair" bloqueiam os dados; senha errada recusada'
  })
  await close()
  cpProc.kill()
  provedor.close()
  try {
    rmSync(SAAS_DATA, { recursive: true, force: true })
    rmSync(CP_DIR, { recursive: true, force: true })
  } catch {}
}

// 16 ─ Integrações reais (opcional)
if (ONLINE) {
  await launch()
  await step('T16', 'Consulta real à API Pública DataJud (processo público TRF1)', async () => {
    await apiOk('datajud.setAtivo', true, true)
    const r = await apiOk('processes.create', { numero_cnj: '00215352920194013500' }, { consultar: true })
    if (r.sync?.status !== 'ok') throw new Error(JSON.stringify(r.sync))
    const movs = await apiOk('movements.list', r.processo.id)
    return `${r.processo.classe ?? '?'} — ${movs.length} movimentações importadas; ${r.sync.mensagem}`
  })
  await step('T17', 'Consulta real de índices no Banco Central (SGS)', async () => {
    const r = await apiOk('indices.update', 'IPCA', '2026-01', '2026-06')
    return `${r.meses} meses de IPCA — ${r.fonte}`
  })
  await close()
}

const ok = results.filter((r) => r.ok).length
const summary = { quando: new Date().toISOString(), alvo: EXE ?? 'electron-dev', online: ONLINE, total: results.length, aprovados: ok, resultados: results }
writeFileSync(join(ROOT, 'tests', 'e2e', `resultado-${EXE ? 'exe' : 'dev'}.json`), JSON.stringify(summary, null, 2))
console.log(`\n${ok}/${results.length} testes aprovados.`)
try {
  rmSync(DATA, { recursive: true, force: true })
} catch {}
process.exit(ok === results.length ? 0 : 1)
