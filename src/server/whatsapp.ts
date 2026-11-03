// WhatsApp do escritório pela WhatsApp Business Platform (Cloud API oficial da Meta), atendimento inicial
// com consentimento (LGPD) e funil jurídico com gates humanos validados no servidor.
//
// Regras:
//  • conexão SOMENTE pelo cadastro incorporado (Embedded Signup) oficial da Meta; QR/código, quando houver
//    (coexistência com o app WhatsApp Business), é exibido pela própria Meta — nunca gerado por este sistema;
//  • sem App ID/Config ID/segredo da Meta o estado é "aguardando configuração", jamais "conectado";
//  • webhook: assinatura X-Hub-Signature-256, roteamento pelo phone_number_id, número desconhecido descartado,
//    idempotência pelo ID da mensagem, proteção contra reenvio antigo e logs sem conteúdo;
//  • o assistente só conversa com quem escreveu primeiro, se identifica como automação, pede consentimento,
//    oferece atendimento humano e respeita SAIR (opt-out); nunca dá parecer jurídico;
//  • modo demonstração (contatos DEMO-) nunca envia nada para fora.
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import type { CPDB } from './cp-db'
import { get, all, run, tx } from '../main/db'
import { sha256, safeEqualHex, randomToken, type Vault } from './crypto'
import { pode, type Papel, type Permissao } from './rbac'
import { HttpError, type Ctx, type RouteDef, type AuditEntry } from './tipos'

export interface MetaConfig {
  appId: string
  appSecret: string
  configId: string
  verifyToken: string
  /** Base da Graph API (substituída só em testes automatizados). */
  graphBase?: string
  versao?: string
}

interface Deps {
  db: CPDB
  vault: Vault
  iso: (ms?: number) => string
  agora: () => number
  fetchFn: typeof fetch
  meta: MetaConfig | null
  publicUrl: string
  auditar: (e: AuditEntry) => void
  pagina: (res: ServerResponse, status: number, titulo: string, corpo: string) => void
  esc: (s: string) => string
  nomeEscritorio: (tenantId: string) => string
  googleConectado: (tenantId: string, userId: string) => boolean
}

export const MODOS_WA = {
  cloud_api: {
    rotulo: 'Número na API oficial (Cloud API)',
    suportado: true,
    descricao: 'Número novo ou já registrado na WhatsApp Business Platform. A conexão é feita pelo cadastro incorporado (Embedded Signup) da Meta.'
  },
  coexistencia: {
    rotulo: 'WhatsApp Business no celular (coexistência)',
    suportado: true,
    descricao:
      'Mantém o aplicativo WhatsApp Business no celular. Durante o cadastro, a própria Meta mostra o QR Code ou código oficial para confirmar no app. Disponibilidade sujeita às regras de elegibilidade da Meta.'
  },
  pessoal: {
    rotulo: 'WhatsApp pessoal',
    suportado: false,
    descricao: 'A Meta não oferece API oficial para contas pessoais do WhatsApp. Para atendimento com automação, use o WhatsApp Business (aplicativo com coexistência ou Cloud API).'
  }
} as const
type ModoWa = keyof typeof MODOS_WA

const ROTULO_ESTADO: Record<string, string> = {
  nao_configurado: 'Não conectado',
  aguardando_configuracao: 'Aguardando configuração Meta',
  aguardando_autenticacao: 'Aguardando autenticação na Meta',
  aguardando_verificacao: 'Aguardando verificação do número',
  ativo: 'Ativo',
  desconectado: 'Desconectado',
  expirado: 'Autorização expirada',
  erro: 'Erro na conexão'
}

const INSTRUCOES_META = [
  'Criar um app do tipo Business na Meta for Developers com o produto WhatsApp e o cadastro incorporado (Embedded Signup) configurado: App ID e Configuration ID.',
  'Ter o Meta Business do escritório verificado e o número (WABA) — ou o aplicativo WhatsApp Business no celular, para coexistência.',
  'Publicar o servidor do Juris Desktop em endereço HTTPS próprio (domínio cadastrado no app da Meta) e configurar o webhook em /v1/webhooks/whatsapp com token de verificação.',
  'Definir no servidor META_APP_ID, META_APP_SECRET, META_CONFIG_ID e META_WEBHOOK_VERIFY_TOKEN — nunca no aplicativo nem no Git.',
  'Enquanto isso, use o simulador em MODO DEMONSTRAÇÃO, que não conecta ao WhatsApp nem envia mensagens.'
]

// ── atendimento ───────────────────────────────────────────────────────────
const AREAS: Record<string, string> = { '1': 'Trabalhista', '2': 'Previdenciário', '3': 'Família', '4': 'Consumidor', '5': 'Outro' }
const PERGUNTAS = [
  'Para começarmos, qual é o seu nome?',
  'Sobre qual assunto você precisa de ajuda? Responda com o número: 1 Trabalhista · 2 Previdenciário (INSS) · 3 Família · 4 Consumidor · 5 Outro.',
  'Conte em poucas linhas o que aconteceu. Por enquanto, não envie documentos.',
  'Você tem documentos sobre isso (contrato, carta do INSS, holerites, prints)? Responda SIM ou NÃO.'
]
const CHECKLIST: Record<string, string[]> = {
  Trabalhista: ['Documento de identidade e CPF', 'Carteira de trabalho (CTPS)', 'Holerites', 'Termo de rescisão (TRCT), se houver', 'Comprovante de residência'],
  Previdenciário: ['Documento de identidade e CPF', 'Extrato CNIS', 'Carta ou decisão do INSS', 'Laudos e exames, se houver', 'Comprovante de residência'],
  Família: ['Documento de identidade e CPF', 'Certidão de casamento ou nascimento', 'Comprovantes de renda', 'Comprovante de residência'],
  Consumidor: ['Documento de identidade e CPF', 'Contrato ou nota fiscal', 'Protocolos de atendimento', 'Prints e conversas', 'Comprovante de residência'],
  Outro: ['Documento de identidade e CPF', 'Comprovante de residência', 'Documentos relacionados ao caso']
}

interface Transicao {
  de: string
  para: string
  perm: Permissao
  humano: boolean
  rotulo: string
}
/** Funil: contratação, conferência, aprovação e protocolo são decisões HUMANAS de advogado(a) — validadas pelo papel da sessão. */
export const TRANSICOES: Transicao[] = [
  { de: 'triagem_concluida', para: 'reuniao_solicitada', perm: 'leads.atender', humano: false, rotulo: 'Pedir agendamento de reunião' },
  { de: 'reuniao_solicitada', para: 'reuniao_realizada', perm: 'leads.atender', humano: true, rotulo: 'Registrar reunião realizada' },
  { de: 'reuniao_realizada', para: 'contratado', perm: 'leads.decidir', humano: true, rotulo: 'Decidir: contratar' },
  { de: 'reuniao_realizada', para: 'nao_contratado', perm: 'leads.decidir', humano: true, rotulo: 'Decidir: não contratar' },
  { de: 'contratado', para: 'conflitos_verificados', perm: 'leads.decidir', humano: true, rotulo: 'Confirmar checagem de conflito de interesses' },
  { de: 'conflitos_verificados', para: 'documentos_solicitados', perm: 'leads.atender', humano: false, rotulo: 'Solicitar documentos (checklist)' },
  { de: 'documentos_solicitados', para: 'documentos_conferidos', perm: 'leads.decidir', humano: true, rotulo: 'Conferir documentos (revisão humana)' },
  { de: 'documentos_conferidos', para: 'minuta_em_revisao', perm: 'leads.atender', humano: false, rotulo: 'Enviar minuta para revisão' },
  { de: 'minuta_em_revisao', para: 'minuta_aprovada', perm: 'leads.decidir', humano: true, rotulo: 'Aprovar minuta (advogado habilitado)' },
  { de: 'minuta_aprovada', para: 'protocolado', perm: 'leads.decidir', humano: true, rotulo: 'Registrar protocolo feito por advogado' }
]
const ROTULO_LEAD: Record<string, string> = {
  triagem_concluida: 'Triagem concluída',
  reuniao_solicitada: 'Reunião solicitada',
  reuniao_realizada: 'Reunião realizada',
  contratado: 'Contratado (decisão humana)',
  nao_contratado: 'Não contratado',
  conflitos_verificados: 'Conflito de interesses verificado',
  documentos_solicitados: 'Documentos solicitados',
  documentos_conferidos: 'Documentos conferidos',
  minuta_em_revisao: 'Minuta em revisão',
  minuta_aprovada: 'Minuta aprovada',
  protocolado: 'Protocolado (humano)'
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
    .toUpperCase()

export function verificarAssinaturaMeta(appSecret: string, raw: Buffer, header: string | undefined): boolean {
  if (!header || !/^sha256=[0-9a-f]{64}$/i.test(header)) return false
  const esperado = createHmac('sha256', appSecret).update(raw).digest()
  const recebido = Buffer.from(header.slice(7), 'hex')
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado)
}

export function criarModuloWhatsApp(d: Deps) {
  const { db, vault, iso, agora, meta } = d
  const escopo = (t: string) => `tenant:${t}`
  const graph = () => `${(meta?.graphBase ?? 'https://graph.facebook.com').replace(/\/+$/, '')}/${meta?.versao ?? 'v23.0'}`

  interface ConnRow {
    id: string
    tenant_id: string
    modo: ModoWa
    estado: string
    waba_id: string | null
    phone_number_id: string | null
    numero_exibicao: string | null
    nome_verificado: string | null
    token_enc: string | null
    ultimo_erro: string | null
    verificado_em: string | null
    updated_at: string
  }
  const conexao = (t: string) => get<ConnRow>(db, 'SELECT * FROM wa_connections WHERE tenant_id = :t', { t })

  function salvarConexao(t: string, campos: Partial<ConnRow>, userId: string | null) {
    const atual = conexao(t)
    const now = iso()
    if (!atual) {
      run(
        db,
        `INSERT INTO wa_connections(id, tenant_id, modo, estado, waba_id, phone_number_id, numero_exibicao, nome_verificado, token_enc, ultimo_erro, verificado_em, conectado_por, created_at, updated_at)
         VALUES (:id,:t,:modo,:estado,:waba,:phone,:num,:nome,:tok,:err,:ver,:u,:now,:now)`,
        {
          id: randomUUID(),
          t,
          modo: campos.modo ?? 'cloud_api',
          estado: campos.estado ?? 'nao_configurado',
          waba: campos.waba_id ?? null,
          phone: campos.phone_number_id ?? null,
          num: campos.numero_exibicao ?? null,
          nome: campos.nome_verificado ?? null,
          tok: campos.token_enc ?? null,
          err: campos.ultimo_erro ?? null,
          ver: campos.verificado_em ?? null,
          u: userId,
          now
        }
      )
    } else {
      const m = { ...atual, ...campos }
      run(
        db,
        `UPDATE wa_connections SET modo=:modo, estado=:estado, waba_id=:waba, phone_number_id=:phone, numero_exibicao=:num, nome_verificado=:nome, token_enc=:tok,
         ultimo_erro=:err, verificado_em=:ver, conectado_por=COALESCE(:u, conectado_por), updated_at=:now WHERE tenant_id=:t`,
        { modo: m.modo, estado: m.estado, waba: m.waba_id, phone: m.phone_number_id, num: m.numero_exibicao, nome: m.nome_verificado, tok: m.token_enc, err: m.ultimo_erro, ver: m.verificado_em, u: userId, now, t }
      )
    }
    return conexao(t)!
  }

  function conexaoView(t: string) {
    const c = conexao(t)
    const estado = c?.estado ?? 'nao_configurado'
    return {
      estado,
      rotuloEstado: ROTULO_ESTADO[estado] ?? estado,
      modo: c?.modo ?? null,
      numero: c?.numero_exibicao ?? null,
      nomeVerificado: c?.nome_verificado ?? null,
      wabaId: c?.waba_id ?? null,
      ultimoErro: c?.ultimo_erro ?? null,
      verificadoEm: c?.verificado_em ?? null,
      metaConfigurada: !!meta,
      modoDemonstracao: estado !== 'ativo',
      instrucoes: !meta ? INSTRUCOES_META : [],
      modos: Object.entries(MODOS_WA).map(([id, m]) => ({ id, ...m }))
    }
  }

  async function graphReq(method: string, path: string, token: string, body?: unknown) {
    let r: Response
    try {
      r = await d.fetchFn(`${graph()}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000)
      })
    } catch {
      return { status: 0, j: null as any }
    }
    return { status: r.status, j: (await r.json().catch(() => null)) as any }
  }

  /** Classifica a resposta da Graph API em um estado real e uma orientação recuperável. */
  function falhaGraph(status: number, j: any): { estado: string; mensagem: string } {
    if (status === 0) return { estado: 'erro', mensagem: 'Sem conexão com a Meta. Tente "Verificar conexão" novamente em alguns minutos.' }
    if (status === 401 || j?.error?.code === 190) return { estado: 'expirado', mensagem: 'A autorização foi revogada ou expirou na Meta. Clique em "Conectar número" para refazer o cadastro.' }
    return { estado: 'erro', mensagem: `A Meta respondeu HTTP ${status}${j?.error?.message ? ` (${String(j.error.message).slice(0, 120)})` : ''}.` }
  }

  // ── contatos, conversas e mensagens (sempre com tenant_id da sessão/roteamento) ─
  interface ContatoRow {
    id: string
    wa_id_enc: string
    nome_enc: string | null
    demo: number
    consentimento: string
    opt_out: number
  }
  interface ConvRow {
    id: string
    tenant_id: string
    contact_id: string
    estado: string
    etapa_triagem: number
    respostas_enc: string | null
    demo: number
    janela_ate: string | null
    lead_id: string | null
    ultima_mensagem_em: string | null
    created_at: string
  }

  function enfileirarEnvio(t: string, msgId: string) {
    run(db, "INSERT OR IGNORE INTO jobs(tenant_id, tipo, chave_idempotencia, ref, estado, proxima_em, created_at, updated_at) VALUES (:t,'wa.enviar',:k,:ref,'pendente',:now,:now,:now)", {
      t,
      k: `envio:${msgId}`,
      ref: msgId,
      now: iso()
    })
  }

  /** Registra a mensagem de saída. Em demonstração ela NUNCA sai do sistema; no modo real vai para a fila de envio. */
  function registrarSaida(t: string, conv: ConvRow, texto: string, autor: 'assistente' | 'humano') {
    const id = `out:${randomUUID()}`
    run(
      db,
      'INSERT INTO wa_messages(tenant_id, conversation_id, wa_message_id, direcao, autor, texto_enc, status, demo, created_at) VALUES (:t,:c,:id,\'saida\',:a,:txt,:s,:demo,:now)',
      { t, c: conv.id, id, a: autor, txt: vault.encrypt(escopo(t), texto), s: conv.demo ? 'nao_enviada_demo' : 'na_fila', demo: conv.demo, now: iso() }
    )
    if (!conv.demo) enfileirarEnvio(t, id)
    return id
  }

  function atualizarConv(conv: ConvRow, campos: Partial<ConvRow>) {
    const m = { ...conv, ...campos }
    run(db, 'UPDATE wa_conversations SET estado=:e, etapa_triagem=:et, respostas_enc=:r, lead_id=:l, janela_ate=:j, ultima_mensagem_em=:u, updated_at=:now WHERE id=:id AND tenant_id=:t', {
      e: m.estado,
      et: m.etapa_triagem,
      r: m.respostas_enc,
      l: m.lead_id,
      j: m.janela_ate,
      u: m.ultima_mensagem_em,
      now: iso(),
      id: conv.id,
      t: conv.tenant_id
    })
    Object.assign(conv, m)
  }

  function criarLead(t: string, conv: ConvRow, contato: ContatoRow, respostas: Record<string, string>) {
    const id = randomUUID()
    const area = AREAS[respostas.area?.trim()] ?? 'Outro'
    const dados = { nome: respostas.nome ?? null, area, relato: respostas.relato ?? null, documentos: respostas.documentos ?? null }
    run(db, "INSERT INTO leads(id, tenant_id, origem, contact_id, conversation_id, area, dados_enc, estado, demo, created_at, updated_at) VALUES (:id,:t,'whatsapp',:ct,:cv,:area,:d,'triagem_concluida',:demo,:now,:now)", {
      id,
      t,
      ct: contato.id,
      cv: conv.id,
      area,
      d: vault.encrypt(escopo(t), JSON.stringify(dados)),
      demo: conv.demo,
      now: iso()
    })
    run(db, "INSERT INTO lead_events(tenant_id, lead_id, de, para, humano, nota, created_at) VALUES (:t,:l,NULL,'triagem_concluida',0,'Triagem automática concluída com consentimento do contato',:now)", {
      t,
      l: id,
      now: iso()
    })
    return id
  }

  /**
   * Processa uma mensagem recebida (webhook oficial ou simulador DEMO) dentro do escritório indicado.
   * Idempotente pelo ID da mensagem: reentregas do webhook não duplicam nada.
   */
  function processarEntrada(t: string, m: { waMessageId: string; waId: string; nome?: string | null; texto: string; demo: boolean; tsMs: number }) {
    return tx(db, () => {
      if (get(db, 'SELECT 1 AS x FROM wa_messages WHERE tenant_id = :t AND wa_message_id = :id', { t, id: m.waMessageId })) return { duplicada: true, conversaId: null as string | null, respostas: [] as string[] }
      const hash = sha256(`${t}:${m.waId}`)
      let contato = get<ContatoRow>(db, 'SELECT * FROM wa_contacts WHERE tenant_id = :t AND wa_id_hash = :h', { t, h: hash })
      if (!contato) {
        const id = randomUUID()
        run(db, 'INSERT INTO wa_contacts(id, tenant_id, wa_id_hash, wa_id_enc, nome_enc, demo, created_at) VALUES (:id,:t,:h,:w,:n,:demo,:now)', {
          id,
          t,
          h: hash,
          w: vault.encrypt(escopo(t), m.waId),
          n: m.nome ? vault.encrypt(escopo(t), m.nome) : null,
          demo: m.demo,
          now: iso()
        })
        contato = get<ContatoRow>(db, 'SELECT * FROM wa_contacts WHERE id = :id', { id })!
      }
      let conv = get<ConvRow>(db, "SELECT * FROM wa_conversations WHERE tenant_id = :t AND contact_id = :c AND estado <> 'encerrada' ORDER BY created_at DESC LIMIT 1", { t, c: contato.id })
      if (!conv) {
        const id = randomUUID()
        run(db, "INSERT INTO wa_conversations(id, tenant_id, contact_id, estado, demo, created_at, updated_at) VALUES (:id,:t,:c,'aguardando_consentimento',:demo,:now,:now)", {
          id,
          t,
          c: contato.id,
          demo: m.demo,
          now: iso()
        })
        conv = get<ConvRow>(db, 'SELECT * FROM wa_conversations WHERE id = :id', { id })!
      }
      run(
        db,
        "INSERT INTO wa_messages(tenant_id, conversation_id, wa_message_id, direcao, autor, texto_enc, status, demo, created_at) VALUES (:t,:c,:id,'entrada','contato',:txt,'recebida',:demo,:now)",
        { t, c: conv.id, id: m.waMessageId, txt: vault.encrypt(escopo(t), m.texto.slice(0, 4000)), demo: m.demo, now: iso() }
      )
      // Janela de atendimento de 24 h aberta pela mensagem do próprio contato.
      atualizarConv(conv, { janela_ate: iso(m.tsMs + 24 * 3600_000), ultima_mensagem_em: iso(m.tsMs) })

      const respostas: string[] = []
      const responder = (txt: string) => {
        registrarSaida(t, conv!, txt, 'assistente')
        respostas.push(txt)
      }
      const cmd = normalizar(m.texto)
      const escritorio = d.nomeEscritorio(t)

      if (['SAIR', 'PARAR', 'STOP', 'CANCELAR', 'DESCADASTRAR'].includes(cmd)) {
        run(db, 'UPDATE wa_contacts SET opt_out = 1, opt_out_em = :now WHERE id = :id AND tenant_id = :t', { now: iso(), id: contato.id, t })
        responder('Pronto. Você não receberá mais mensagens automáticas deste escritório. Se quiser voltar a falar conosco, é só escrever.')
        atualizarConv(conv, { estado: 'encerrada' })
        return { duplicada: false, conversaId: conv.id, respostas }
      }
      if (contato.opt_out) {
        // Contato pediu para sair antes: nova mensagem dele reabre só para atendimento humano, sem automação.
        atualizarConv(conv, { estado: 'atendimento_humano' })
        return { duplicada: false, conversaId: conv.id, respostas }
      }
      if (['HUMANO', 'ATENDENTE', 'PESSOA', 'ADVOGADO'].includes(cmd) && conv.estado !== 'atendimento_humano') {
        responder('Certo! Uma pessoa da equipe do escritório vai continuar este atendimento assim que possível. O assistente automático foi pausado.')
        atualizarConv(conv, { estado: 'atendimento_humano' })
        return { duplicada: false, conversaId: conv.id, respostas }
      }
      if (conv.estado === 'atendimento_humano' || conv.estado === 'encerrada') return { duplicada: false, conversaId: conv.id, respostas }

      if (conv.estado === 'aguardando_consentimento') {
        if (cmd === 'SIM' || cmd === 'ACEITO' || cmd === 'CONCORDO') {
          run(db, "UPDATE wa_contacts SET consentimento = 'concedido', consentimento_em = :now WHERE id = :id AND tenant_id = :t", { now: iso(), id: contato.id, t })
          atualizarConv(conv, { estado: 'triagem', etapa_triagem: 0, respostas_enc: vault.encrypt(escopo(t), '{}') })
          responder(`Obrigado! ${PERGUNTAS[0]}`)
        } else if (cmd === 'NAO' || cmd === 'NAO ACEITO') {
          run(db, "UPDATE wa_contacts SET consentimento = 'recusado' WHERE id = :id AND tenant_id = :t", { id: contato.id, t })
          responder('Tudo bem, não vamos tratar seus dados pelo assistente. Se preferir, responda HUMANO para falar com uma pessoa da equipe.')
          atualizarConv(conv, { estado: 'encerrada' })
        } else {
          responder(
            `Olá! Aqui é o assistente automático do escritório ${escritorio}. Sou um sistema automatizado, não um advogado, e faço apenas uma triagem inicial — não damos parecer jurídico por aqui.\n\n` +
              'Para continuar, precisamos do seu consentimento para usar os dados desta conversa somente neste atendimento (LGPD).\n' +
              'Responda SIM para concordar, HUMANO para falar com uma pessoa da equipe ou SAIR para encerrar e não receber mais mensagens.'
          )
        }
        return { duplicada: false, conversaId: conv.id, respostas }
      }

      // Triagem estruturada (somente após consentimento).
      const resp: Record<string, string> = conv.respostas_enc ? JSON.parse(vault.decrypt(escopo(t), conv.respostas_enc)) : {}
      const chaves = ['nome', 'area', 'relato', 'documentos']
      const etapa = conv.etapa_triagem
      if (etapa === 1 && !AREAS[cmd]) {
        responder('Não entendi. ' + PERGUNTAS[1])
        return { duplicada: false, conversaId: conv.id, respostas }
      }
      resp[chaves[etapa]] = m.texto.trim().slice(0, 1500)
      const proxima = etapa + 1
      if (proxima < PERGUNTAS.length) {
        atualizarConv(conv, { etapa_triagem: proxima, respostas_enc: vault.encrypt(escopo(t), JSON.stringify(resp)) })
        responder(PERGUNTAS[proxima])
      } else {
        const leadId = criarLead(t, conv, contato, resp)
        atualizarConv(conv, { etapa_triagem: proxima, respostas_enc: vault.encrypt(escopo(t), JSON.stringify(resp)), lead_id: leadId, estado: 'atendimento_humano' })
        responder('Obrigado! Registramos o seu relato. Um(a) advogado(a) do escritório vai analisar e entrar em contato para combinar uma conversa. Não enviamos parecer jurídico por mensagem automática.')
      }
      return { duplicada: false, conversaId: conv.id, respostas }
    })
  }

  // ── fila de envio (tentativas limitadas, DLQ, concorrência por escritório) ─
  async function processarFila(limitePorEscritorio = 5) {
    const jobs = all<{ id: number; tenant_id: string; ref: string; tentativas: number }>(
      db,
      "SELECT id, tenant_id, ref, tentativas FROM jobs WHERE tipo = 'wa.enviar' AND estado = 'pendente' AND proxima_em <= :now ORDER BY id LIMIT 200",
      { now: iso() }
    )
    const porEscritorio = new Map<string, number>()
    let enviados = 0
    for (const j of jobs) {
      const n = porEscritorio.get(j.tenant_id) ?? 0
      if (n >= limitePorEscritorio) continue
      porEscritorio.set(j.tenant_id, n + 1)
      const fim = (estado: string, erro: string | null, statusMsg: string) => {
        run(db, 'UPDATE jobs SET estado = :e, ultimo_erro = :err, updated_at = :now WHERE id = :id', { e: estado, err: erro, now: iso(), id: j.id })
        run(db, 'UPDATE wa_messages SET status = :s WHERE tenant_id = :t AND wa_message_id = :m', { s: statusMsg, t: j.tenant_id, m: j.ref })
      }
      const msg = get<{ conversation_id: string; texto_enc: string; demo: number; autor: string }>(db, 'SELECT conversation_id, texto_enc, demo, autor FROM wa_messages WHERE tenant_id = :t AND wa_message_id = :m', {
        t: j.tenant_id,
        m: j.ref
      })
      const conv = msg && get<ConvRow>(db, 'SELECT * FROM wa_conversations WHERE id = :c AND tenant_id = :t', { c: msg.conversation_id, t: j.tenant_id })
      const contato = conv && get<ContatoRow & { opt_out_em: string | null }>(db, 'SELECT * FROM wa_contacts WHERE id = :c AND tenant_id = :t', { c: conv.contact_id, t: j.tenant_id })
      const cx = conexao(j.tenant_id)
      if (!msg || !conv || !contato || msg.demo) {
        fim('falhou', 'mensagem de demonstração ou inexistente', 'nao_enviada')
        continue
      }
      if (!cx || cx.estado !== 'ativo' || !cx.token_enc || !cx.phone_number_id) {
        fim('falhou', 'número não está ativo', 'nao_enviada')
        continue
      }
      if (!conv.janela_ate || conv.janela_ate < iso()) {
        fim('falhou', 'fora da janela de 24 h', 'bloqueada_janela')
        continue
      }
      const ehConfirmacaoSaida = contato.opt_out && contato.opt_out_em && msg.autor === 'assistente'
      if (contato.opt_out && !ehConfirmacaoSaida) {
        fim('falhou', 'contato pediu para sair (opt-out)', 'bloqueada_optout')
        continue
      }
      const r = await graphReq('POST', `/${cx.phone_number_id}/messages`, vault.decrypt(escopo(j.tenant_id), cx.token_enc), {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: vault.decrypt(escopo(j.tenant_id), contato.wa_id_enc),
        type: 'text',
        text: { body: vault.decrypt(escopo(j.tenant_id), msg.texto_enc) }
      })
      if (r.status >= 200 && r.status < 300) {
        fim('ok', null, 'enviada')
        enviados++
      } else if (r.status === 401 || r.j?.error?.code === 190) {
        salvarConexao(j.tenant_id, { estado: 'expirado', ultimo_erro: falhaGraph(r.status, r.j).mensagem }, null)
        fim('dlq', 'autorização expirada', 'falhou')
      } else if (j.tentativas + 1 >= 3) {
        fim('dlq', `HTTP ${r.status}`, 'falhou')
      } else {
        run(db, 'UPDATE jobs SET tentativas = tentativas + 1, proxima_em = :p, ultimo_erro = :e, updated_at = :now WHERE id = :id', {
          p: iso(agora() + 30_000 * 2 ** j.tentativas),
          e: `HTTP ${r.status}`,
          now: iso(),
          id: j.id
        })
      }
    }
    return { processados: jobs.length, enviados }
  }

  // ── visões ────────────────────────────────────────────────────────────────
  function mascarar(waId: string, demo: boolean) {
    if (demo) return waId
    const dig = waId.replace(/\D/g, '')
    return `+${dig.slice(0, 2)} •••• ${dig.slice(-4)}`
  }

  const ROTULO_CONV: Record<string, string> = {
    aguardando_consentimento: 'Aguardando consentimento',
    triagem: 'Triagem em andamento',
    atendimento_humano: 'Com a equipe (assistente pausado)',
    encerrada: 'Encerrada'
  }

  function convView(t: string, c: ConvRow) {
    const ct = get<ContatoRow>(db, 'SELECT * FROM wa_contacts WHERE id = :id AND tenant_id = :t', { id: c.contact_id, t })!
    const waId = vault.decrypt(escopo(t), ct.wa_id_enc)
    const nome = ct.nome_enc ? vault.decrypt(escopo(t), ct.nome_enc) : null
    const lead = c.lead_id ? get<{ area: string; estado: string }>(db, 'SELECT area, estado FROM leads WHERE id = :id AND tenant_id = :t', { id: c.lead_id, t }) : undefined
    const partes: string[] = []
    if (ct.opt_out) partes.push('Contato pediu para sair: sem mensagens automáticas.')
    else if (ct.consentimento === 'pendente') partes.push('Assistente se identificou como automação e aguarda o consentimento (SIM/HUMANO/SAIR).')
    else if (ct.consentimento === 'recusado') partes.push('Contato recusou o tratamento pelo assistente.')
    else partes.push('Consentimento concedido.')
    if (c.estado === 'triagem') partes.push(`Triagem: pergunta ${c.etapa_triagem + 1} de ${PERGUNTAS.length}.`)
    if (lead) partes.push(`Lead criado (${lead.area}) — próximo passo humano: ${ROTULO_LEAD[lead.estado] ?? lead.estado}.`)
    else if (c.estado === 'atendimento_humano') partes.push('Aguardando resposta de uma pessoa da equipe.')
    return {
      id: c.id,
      contato: mascarar(waId, !!ct.demo),
      nome,
      estado: c.estado,
      rotuloEstado: ROTULO_CONV[c.estado] ?? c.estado,
      demo: !!c.demo,
      consentimento: ct.consentimento,
      optOut: !!ct.opt_out,
      janelaAte: c.janela_ate,
      leadId: c.lead_id,
      ultimaMensagemEm: c.ultima_mensagem_em,
      resumoAtendente: partes.join(' ')
    }
  }

  function convDoEscritorio(c: Ctx) {
    const conv = get<ConvRow>(db, 'SELECT * FROM wa_conversations WHERE id = :id AND tenant_id = :t', { id: c.params.id, t: c.tenantId })
    if (!conv) throw new HttpError(404, 'CONVERSA_NAO_ENCONTRADA', 'Conversa não encontrada neste escritório.')
    return conv
  }

  function leadDoEscritorio(c: Ctx) {
    const l = get<{ id: string; area: string; estado: string; dados_enc: string; demo: number; created_at: string; updated_at: string; conversation_id: string | null }>(
      db,
      'SELECT * FROM leads WHERE id = :id AND tenant_id = :t',
      { id: c.params.id, t: c.tenantId }
    )
    if (!l) throw new HttpError(404, 'LEAD_NAO_ENCONTRADO', 'Lead não encontrado neste escritório.')
    return l
  }

  function leadView(c: Ctx, l: ReturnType<typeof leadDoEscritorio>, detalhado = false) {
    const t = c.tenantId!
    const dados = JSON.parse(vault.decrypt(escopo(t), l.dados_enc))
    const checklist = all<{ id: number; item: string; recebido: number; conferido_em: string | null }>(db, 'SELECT id, item, recebido, conferido_em FROM lead_checklist WHERE lead_id = :l AND tenant_id = :t ORDER BY id', {
      l: l.id,
      t
    }).map((i) => ({ id: i.id, item: i.item, recebido: !!i.recebido }))
    const transicoes = TRANSICOES.filter((x) => x.de === l.estado).map((x) => ({ para: x.para, rotulo: x.rotulo, humano: x.humano, permitido: pode(c.papel!, x.perm) }))
    return {
      id: l.id,
      nome: dados.nome,
      area: l.area,
      relato: detalhado ? dados.relato : undefined,
      documentosInformados: dados.documentos,
      estado: l.estado,
      rotuloEstado: ROTULO_LEAD[l.estado] ?? l.estado,
      demo: !!l.demo,
      criadoEm: l.created_at,
      atualizadoEm: l.updated_at,
      checklist,
      transicoes,
      ...(detalhado
        ? {
            eventos: all<{ de: string | null; para: string; humano: number; papel: string | null; nota: string | null; created_at: string; nome: string | null }>(
              db,
              'SELECT e.de, e.para, e.humano, e.papel, e.nota, e.created_at, u.nome FROM lead_events e LEFT JOIN users u ON u.id = e.user_id WHERE e.lead_id = :l AND e.tenant_id = :t ORDER BY e.id',
              { l: l.id, t }
            ).map((e) => ({ de: e.de, para: e.para, rotulo: ROTULO_LEAD[e.para] ?? e.para, humano: !!e.humano, papel: e.papel, por: e.nome, nota: e.nota, em: e.created_at }))
          }
        : {})
    }
  }

  // ── rotas ─────────────────────────────────────────────────────────────────
  const rotas: RouteDef[] = []
  const rota = (method: string, path: string, acesso: RouteDef['acesso'], h: RouteDef['h'], extra: Partial<RouteDef> = {}) => rotas.push({ method, path, acesso, h, ...extra })

  rota('GET', '/v1/tenant/whatsapp', 'escritorio', (c) => conexaoView(c.tenantId!), { perm: 'whatsapp.atender' })

  rota(
    'POST',
    '/v1/tenant/whatsapp/connect',
    'escritorio',
    (c) => {
      const t = c.tenantId!
      const modo = c.body.modo as ModoWa
      if (!(modo in MODOS_WA)) throw new HttpError(400, 'MODO_INVALIDO', 'Escolha o tipo de WhatsApp.')
      if (!MODOS_WA[modo].suportado) throw new HttpError(400, 'MODO_NAO_SUPORTADO', MODOS_WA[modo].descricao)
      const atual = conexao(t)
      if (atual?.estado === 'ativo') throw new HttpError(409, 'JA_CONECTADO', 'Já existe um número ativo. Desconecte-o antes de conectar outro.')
      if (!meta) {
        salvarConexao(t, { modo, estado: 'aguardando_configuracao', ultimo_erro: null }, c.user!.id)
        d.auditar({ tenantId: t, userId: c.user!.id, acao: 'whatsapp.conectar', resultado: 'falha', ip: c.ip, detalhes: { motivo: 'meta_nao_configurada', modo } })
        return { ...conexaoView(t), url: null }
      }
      const id = randomUUID()
      const nonce = randomToken(24)
      run(db, "INSERT INTO wa_signup_sessions(id, tenant_id, user_id, modo, nonce_hash, estado, expires_at, created_at) VALUES (:id,:t,:u,:m,:h,'pending',:exp,:now)", {
        id,
        t,
        u: c.user!.id,
        m: modo,
        h: sha256(nonce),
        exp: iso(agora() + 15 * 60_000),
        now: iso()
      })
      salvarConexao(t, { modo, estado: 'aguardando_autenticacao', ultimo_erro: null }, c.user!.id)
      d.auditar({ tenantId: t, userId: c.user!.id, acao: 'whatsapp.cadastro_iniciado', resultado: 'ok', ip: c.ip, detalhes: { modo } })
      return { ...conexaoView(t), url: `${d.publicUrl}/whatsapp/cadastro/${id}?n=${nonce}`, sessaoId: id }
    },
    { perm: 'whatsapp.gerenciar' }
  )

  function sessaoValida(id: string, nonce: string) {
    const s = get<{ id: string; tenant_id: string; user_id: string; modo: ModoWa; nonce_hash: string; estado: string; expires_at: string }>(db, 'SELECT * FROM wa_signup_sessions WHERE id = :id', { id })
    if (!s || typeof nonce !== 'string' || !nonce || !safeEqualHex(sha256(nonce), s.nonce_hash)) return null
    if (s.estado !== 'pending' || s.expires_at < iso()) {
      if (s.estado === 'pending') run(db, "UPDATE wa_signup_sessions SET estado = 'expired' WHERE id = :id", { id })
      return null
    }
    return s
  }

  rota(
    'GET',
    '/whatsapp/cadastro/:id',
    'publico',
    (c) => {
      const n = c.url.searchParams.get('n') ?? ''
      const s = sessaoValida(c.params.id, n)
      if (!s || !meta) return d.pagina(c.res, 410, 'Link expirado', '<p>Este link de cadastro expirou. Volte ao Juris Desktop e clique em <b>Conectar número</b> de novo.</p>')
      const cspNonce = randomToken(16)
      const cfg = JSON.stringify({ id: s.id, n, appId: meta.appId, configId: meta.configId, versao: meta.versao ?? 'v23.0', coexistencia: s.modo === 'coexistencia' }).replace(/</g, '\\u003c')
      c.res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'content-security-policy': `default-src 'none'; script-src 'nonce-${cspNonce}' https://connect.facebook.net; connect-src 'self' https://*.facebook.com; frame-src https://*.facebook.com; img-src https://*.facebook.com https://*.fbcdn.net data:; style-src 'unsafe-inline'; base-uri 'none'`
      })
      c.res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar WhatsApp — Juris Desktop</title>
<style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;background:#f4f5f7;margin:0;padding:24px;color:#1f2937}main{max-width:460px;margin:auto;background:#fff;border-radius:12px;padding:24px;box-shadow:0 1px 3px #0002}button{margin-top:16px;width:100%;padding:12px;border:0;border-radius:8px;background:#1877f2;color:#fff;font-size:16px}.muted{color:#64748b;font-size:13px}</style></head>
<body><main><h1>Conectar o WhatsApp do escritório</h1>
<p>Escritório: <b>${d.esc(d.nomeEscritorio(s.tenant_id))}</b></p>
<p>${d.esc(MODOS_WA[s.modo].descricao)}</p>
<button id="continuar" type="button">Continuar com a Meta (cadastro oficial)</button>
<p id="status" role="status"></p>
<p class="muted">Se aparecer um QR Code ou código, ele é da Meta e deve ser confirmado no aplicativo WhatsApp Business. O Juris Desktop não gera QR de WhatsApp e não guarda sua senha da Meta.</p>
</main>
<script nonce="${cspNonce}">
const CFG = ${cfg};
let info = null;
window.addEventListener('message', function (ev) {
  try { if (!/(^|\\.)facebook\\.com$/.test(new URL(ev.origin).hostname)) return; const d = JSON.parse(ev.data); if (d && d.type === 'WA_EMBEDDED_SIGNUP') info = d; } catch (e) {}
});
window.fbAsyncInit = function () { FB.init({ appId: CFG.appId, autoLogAppEvents: true, xfbml: false, version: CFG.versao }); };
function concluir(code) {
  fetch('/whatsapp/cadastro/' + CFG.id + '/concluir', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ n: CFG.n, code: code || null, evento: info && info.event || null, wabaId: info && info.data && info.data.waba_id || null, phoneNumberId: info && info.data && info.data.phone_number_id || null }) })
    .then(function (r) { return r.json(); }).then(function (j) { document.getElementById('status').textContent = j.mensagem || (j.erro && j.erro.mensagem) || 'Concluído.'; });
}
document.getElementById('continuar').onclick = function () {
  document.getElementById('status').textContent = 'Abrindo a janela oficial da Meta…';
  FB.login(function (resp) { const code = resp && resp.authResponse && resp.authResponse.code; setTimeout(function () { concluir(code); }, 1500); },
    { config_id: CFG.configId, response_type: 'code', override_default_response_type: true, extras: { setup: {}, featureType: CFG.coexistencia ? 'whatsapp_business_app_onboarding' : '', sessionInfoVersion: '3' } });
};
</script>
<!-- SDK oficial da Meta: não publica hash fixo (SRI); mitigado por CSP restrita a connect.facebook.net e página sem nenhum token do Juris Desktop. -->
<script nonce="${cspNonce}" async defer crossorigin="anonymous" src="https://connect.facebook.net/pt_BR/sdk.js"></script>
</body></html>`)
    },
    { html: true }
  )

  rota('POST', '/whatsapp/cadastro/:id/concluir', 'publico', async (c) => {
    const s = sessaoValida(c.params.id, String(c.body.n ?? ''))
    if (!s || !meta) throw new HttpError(410, 'CADASTRO_EXPIRADO', 'Este cadastro expirou. Volte ao Juris Desktop e clique em "Conectar número" de novo.')
    run(db, "UPDATE wa_signup_sessions SET estado = 'used' WHERE id = :id", { id: s.id }) // uso único
    const t = s.tenant_id
    const erro = (estado: string, mensagem: string, status = 400): never => {
      salvarConexao(t, { estado, ultimo_erro: mensagem }, s.user_id)
      d.auditar({ tenantId: t, userId: s.user_id, acao: 'whatsapp.cadastro', resultado: 'falha', ip: c.ip, detalhes: { estado } })
      throw new HttpError(status, estado === 'expirado' ? 'AUTORIZACAO_EXPIRADA' : 'CADASTRO_FALHOU', mensagem)
    }
    if (!c.body.code || c.body.evento === 'CANCEL') erro('desconectado', 'O cadastro foi cancelado na janela da Meta. Nada foi conectado.')
    const wabaId = String(c.body.wabaId ?? '')
    const phoneId = String(c.body.phoneNumberId ?? '')
    if (!/^\d{5,25}$/.test(wabaId) || !/^\d{5,25}$/.test(phoneId)) erro('erro', 'A Meta não informou a conta e o número. Refaça o cadastro escolhendo o número do escritório.')
    const emUso = get<{ tenant_id: string }>(db, "SELECT tenant_id FROM wa_connections WHERE phone_number_id = :p AND tenant_id <> :t AND estado IN ('ativo','aguardando_verificacao')", { p: phoneId, t })
    if (emUso) erro('erro', 'Este número já está conectado a outro escritório no Juris Desktop.', 409)
    // Troca do código (válido por poucos segundos) pelo token de negócio — sempre no servidor, com o segredo do app.
    let token = ''
    try {
      const u = new URL(`${graph()}/oauth/access_token`)
      u.searchParams.set('client_id', meta.appId)
      u.searchParams.set('client_secret', meta.appSecret)
      u.searchParams.set('code', String(c.body.code))
      const r = await d.fetchFn(u, { signal: AbortSignal.timeout(20000) })
      const j: any = await r.json().catch(() => null)
      if (!r.ok || !j?.access_token) erro('erro', 'A Meta recusou o código de autorização (ele vale por poucos segundos). Refaça o cadastro.')
      token = j.access_token
    } catch (e) {
      if (e instanceof HttpError) throw e
      erro('erro', 'Sem conexão com a Meta para concluir o cadastro.')
    }
    // Prova de conexão por chamadas oficiais: o número pertence à WABA, o app é inscrito no webhook e o número responde.
    const lista = await graphReq('GET', `/${wabaId}/phone_numbers`, token)
    if (lista.status !== 200) {
      const f = falhaGraph(lista.status, lista.j)
      erro(f.estado, f.mensagem)
    }
    if (!Array.isArray(lista.j?.data) || !lista.j.data.some((p: any) => String(p.id) === phoneId)) erro('erro', 'O número informado não pertence à conta WhatsApp Business autorizada.')
    const insc = await graphReq('POST', `/${wabaId}/subscribed_apps`, token)
    if (insc.status !== 200) {
      const f = falhaGraph(insc.status, insc.j)
      erro(f.estado, f.mensagem)
    }
    const num = await graphReq('GET', `/${phoneId}?fields=display_phone_number,verified_name,code_verification_status`, token)
    if (num.status !== 200) {
      const f = falhaGraph(num.status, num.j)
      erro(f.estado, f.mensagem)
    }
    const verificado = num.j?.code_verification_status === 'VERIFIED' || s.modo === 'coexistencia'
    salvarConexao(
      t,
      {
        modo: s.modo,
        estado: verificado ? 'ativo' : 'aguardando_verificacao',
        waba_id: wabaId,
        phone_number_id: phoneId,
        numero_exibicao: num.j?.display_phone_number ?? null,
        nome_verificado: num.j?.verified_name ?? null,
        token_enc: vault.encrypt(escopo(t), token),
        ultimo_erro: verificado ? null : 'Número ainda não verificado na Meta. Conclua a verificação e clique em "Verificar conexão".',
        verificado_em: iso()
      },
      s.user_id
    )
    d.auditar({ tenantId: t, userId: s.user_id, acao: 'whatsapp.conectado', resultado: 'ok', ip: c.ip, detalhes: { modo: s.modo, verificado } })
    return { conectado: verificado, mensagem: verificado ? 'WhatsApp conectado ao escritório. Pode fechar esta janela e voltar ao Juris Desktop.' : 'Número vinculado; falta concluir a verificação na Meta.' }
  })

  rota(
    'POST',
    '/v1/tenant/whatsapp/verify',
    'escritorio',
    async (c) => {
      const t = c.tenantId!
      const cx = conexao(t)
      if (!cx?.token_enc || !cx.phone_number_id) throw new HttpError(409, 'NAO_CONECTADO', 'Nenhum número conectado. Use "Conectar número".')
      const r = await graphReq('GET', `/${cx.phone_number_id}?fields=display_phone_number,verified_name,code_verification_status`, vault.decrypt(escopo(t), cx.token_enc))
      if (r.status === 200) {
        const ok = r.j?.code_verification_status === 'VERIFIED' || cx.modo === 'coexistencia'
        salvarConexao(t, { estado: ok ? 'ativo' : 'aguardando_verificacao', numero_exibicao: r.j?.display_phone_number ?? cx.numero_exibicao, nome_verificado: r.j?.verified_name ?? cx.nome_verificado, ultimo_erro: null, verificado_em: iso() }, c.user!.id)
      } else {
        const f = falhaGraph(r.status, r.j)
        salvarConexao(t, { estado: f.estado, ultimo_erro: f.mensagem }, c.user!.id)
      }
      d.auditar({ tenantId: t, userId: c.user!.id, acao: 'whatsapp.verificar', resultado: r.status === 200 ? 'ok' : 'falha', ip: c.ip })
      return conexaoView(t)
    },
    { perm: 'whatsapp.gerenciar' }
  )

  rota(
    'DELETE',
    '/v1/tenant/whatsapp',
    'escritorio',
    async (c) => {
      const t = c.tenantId!
      const cx = conexao(t)
      if (!cx) throw new HttpError(404, 'NAO_CONECTADO', 'Nenhum número para desconectar.')
      if (cx.token_enc && cx.waba_id) await graphReq('DELETE', `/${cx.waba_id}/subscribed_apps`, vault.decrypt(escopo(t), cx.token_enc))
      salvarConexao(t, { estado: 'desconectado', token_enc: null, phone_number_id: null, ultimo_erro: null }, c.user!.id)
      d.auditar({ tenantId: t, userId: c.user!.id, acao: 'whatsapp.desconectado', resultado: 'ok', ip: c.ip })
      return conexaoView(t)
    },
    { perm: 'whatsapp.gerenciar' }
  )

  // Webhook oficial (um endereço para o app; roteamento pelo número de cada escritório).
  rota(
    'GET',
    '/v1/webhooks/whatsapp',
    'publico',
    (c) => {
      const q = c.url.searchParams
      const tok = q.get('hub.verify_token') ?? ''
      const ok = !!meta && q.get('hub.mode') === 'subscribe' && tok.length === meta.verifyToken.length && timingSafeEqual(Buffer.from(tok), Buffer.from(meta.verifyToken))
      if (!ok) throw new HttpError(403, 'VERIFICACAO_RECUSADA', 'Verificação do webhook recusada.')
      c.res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      c.res.end(q.get('hub.challenge') ?? '')
    }
  )

  rota(
    'POST',
    '/v1/webhooks/whatsapp',
    'publico',
    (c) => {
      const registrar = (tenantId: string | null, assinatura: boolean, resultado: string) =>
        run(db, 'INSERT INTO webhook_events(tenant_id, assinatura_ok, resultado, created_at) VALUES (:t,:a,:r,:now)', { t: tenantId, a: assinatura, r: resultado, now: iso() })
      if (!meta) throw new HttpError(503, 'META_NAO_CONFIGURADA', 'Webhook indisponível: a integração com a Meta não está configurada.')
      if (!verificarAssinaturaMeta(meta.appSecret, c.raw, c.req.headers['x-hub-signature-256'] as string | undefined)) {
        registrar(null, false, 'assinatura_invalida')
        throw new HttpError(401, 'ASSINATURA_INVALIDA', 'Assinatura inválida.')
      }
      let processadas = 0
      let ignoradas = 0
      for (const entry of Array.isArray(c.body?.entry) ? c.body.entry : []) {
        for (const ch of Array.isArray(entry?.changes) ? entry.changes : []) {
          if (ch?.field !== 'messages') continue
          const v = ch.value ?? {}
          const phoneId = String(v?.metadata?.phone_number_id ?? '')
          const cx = phoneId ? get<{ tenant_id: string; estado: string }>(db, 'SELECT tenant_id, estado FROM wa_connections WHERE phone_number_id = :p', { p: phoneId }) : undefined
          if (!cx || !['ativo', 'aguardando_verificacao'].includes(cx.estado)) {
            registrar(null, true, 'numero_desconhecido')
            ignoradas++
            continue
          }
          const nomes = new Map<string, string>()
          for (const ct of Array.isArray(v.contacts) ? v.contacts : []) if (ct?.wa_id) nomes.set(String(ct.wa_id), String(ct?.profile?.name ?? ''))
          for (const msg of Array.isArray(v.messages) ? v.messages : []) {
            const ts = Number(msg?.timestamp) * 1000
            if (!msg?.id || !msg?.from || !Number.isFinite(ts) || ts < agora() - 7 * 24 * 3600_000 || ts > agora() + 5 * 60_000) {
              registrar(cx.tenant_id, true, 'mensagem_fora_do_prazo_ou_invalida')
              ignoradas++
              continue
            }
            const texto = msg.type === 'text' ? String(msg.text?.body ?? '') : `[${String(msg.type ?? 'mensagem')} recebida — mídia não processada automaticamente]`
            const r = processarEntrada(cx.tenant_id, { waMessageId: String(msg.id), waId: String(msg.from), nome: nomes.get(String(msg.from)) || null, texto, demo: false, tsMs: ts })
            registrar(cx.tenant_id, true, r.duplicada ? 'duplicada' : 'processada')
            if (!r.duplicada) processadas++
          }
          for (const st of Array.isArray(v.statuses) ? v.statuses : []) registrar(cx.tenant_id, true, `status_${String(st?.status ?? 'desconhecido').slice(0, 20)}`)
        }
      }
      return { recebido: true, processadas, ignoradas }
    },
    { limiteCorpo: 1024 * 1024 }
  )

  // Simulador local (DEMO-): mesmo fluxo de atendimento, sem Meta e sem envio externo.
  rota(
    'POST',
    '/v1/tenant/whatsapp/simular',
    'escritorio',
    (c) => {
      const contato = String(c.body.contato ?? '')
      if (!/^DEMO-[A-Za-z0-9_-]{3,40}$/.test(contato)) throw new HttpError(400, 'SOMENTE_DEMO', 'O simulador aceita apenas contatos fictícios começando com DEMO-.')
      const texto = typeof c.body.texto === 'string' ? c.body.texto.trim() : ''
      if (!texto || texto.length > 2000) throw new HttpError(400, 'TEXTO_INVALIDO', 'Escreva a mensagem simulada (até 2.000 caracteres).')
      const idMsg = c.body.idMensagem === undefined ? `DEMO-${randomUUID()}` : String(c.body.idMensagem)
      if (!/^DEMO-[A-Za-z0-9_-]{3,80}$/.test(idMsg)) throw new HttpError(400, 'SOMENTE_DEMO', 'O ID da mensagem simulada deve começar com DEMO-.')
      const r = processarEntrada(c.tenantId!, { waMessageId: idMsg, waId: contato, nome: typeof c.body.nome === 'string' ? c.body.nome.slice(0, 80) : null, texto, demo: true, tsMs: agora() })
      const conv = r.conversaId ? get<ConvRow>(db, 'SELECT * FROM wa_conversations WHERE id = :id AND tenant_id = :t', { id: r.conversaId, t: c.tenantId }) : undefined
      return { ...r, modo: 'MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP', enviadoExternamente: false, conversa: conv ? convView(c.tenantId!, conv) : null }
    },
    { perm: 'whatsapp.atender' }
  )

  rota(
    'GET',
    '/v1/tenant/whatsapp/conversas',
    'escritorio',
    (c) => all<ConvRow>(db, 'SELECT * FROM wa_conversations WHERE tenant_id = :t ORDER BY updated_at DESC LIMIT 100', { t: c.tenantId }).map((cv) => convView(c.tenantId!, cv)),
    { perm: 'whatsapp.atender' }
  )

  rota(
    'GET',
    '/v1/tenant/whatsapp/conversas/:id',
    'escritorio',
    (c) => {
      const conv = convDoEscritorio(c)
      const t = c.tenantId!
      const mensagens = all<{ id: number; direcao: string; autor: string; texto_enc: string; status: string; demo: number; created_at: string }>(
        db,
        'SELECT id, direcao, autor, texto_enc, status, demo, created_at FROM wa_messages WHERE conversation_id = :c AND tenant_id = :t ORDER BY id',
        { c: conv.id, t }
      ).map((m) => ({ id: m.id, direcao: m.direcao, autor: m.autor, texto: vault.decrypt(escopo(t), m.texto_enc), status: m.status, demo: !!m.demo, em: m.created_at }))
      return { ...convView(t, conv), mensagens }
    },
    { perm: 'whatsapp.atender' }
  )

  rota(
    'POST',
    '/v1/tenant/whatsapp/conversas/:id/assumir',
    'escritorio',
    (c) => {
      const conv = convDoEscritorio(c)
      atualizarConv(conv, { estado: 'atendimento_humano' })
      d.auditar({ tenantId: c.tenantId, userId: c.user!.id, acao: 'whatsapp.atendimento_assumido', alvo: conv.id, resultado: 'ok', ip: c.ip })
      return convView(c.tenantId!, conv)
    },
    { perm: 'whatsapp.atender' }
  )

  rota(
    'POST',
    '/v1/tenant/whatsapp/conversas/:id/responder',
    'escritorio',
    (c) => {
      const conv = convDoEscritorio(c)
      const t = c.tenantId!
      const texto = typeof c.body.texto === 'string' ? c.body.texto.trim() : ''
      if (!texto || texto.length > 4000) throw new HttpError(400, 'TEXTO_INVALIDO', 'Escreva a resposta.')
      const ct = get<ContatoRow>(db, 'SELECT * FROM wa_contacts WHERE id = :id AND tenant_id = :t', { id: conv.contact_id, t })!
      if (ct.opt_out) throw new HttpError(409, 'OPT_OUT', 'O contato pediu para não receber mensagens. Envio bloqueado.')
      if (ct.consentimento !== 'concedido') throw new HttpError(409, 'SEM_CONSENTIMENTO', 'O contato ainda não deu consentimento. Aguarde a resposta dele.')
      if (!conv.demo && (!conv.janela_ate || conv.janela_ate < iso()))
        throw new HttpError(409, 'FORA_DA_JANELA', 'Passaram 24 h desde a última mensagem do contato. Pelas regras da Meta, só um modelo aprovado pode ser enviado agora; envio livre bloqueado.')
      atualizarConv(conv, { estado: 'atendimento_humano' })
      const id = registrarSaida(t, conv, texto, 'humano')
      d.auditar({ tenantId: t, userId: c.user!.id, acao: 'whatsapp.resposta_humana', alvo: conv.id, resultado: 'ok', ip: c.ip, detalhes: { demo: !!conv.demo } })
      return { id, enviadoExternamente: false, naFila: !conv.demo, aviso: conv.demo ? 'MODO DEMONSTRAÇÃO — mensagem registrada, nada foi enviado.' : 'Mensagem na fila de envio oficial.' }
    },
    { perm: 'whatsapp.atender' }
  )

  rota(
    'GET',
    '/v1/tenant/whatsapp/metricas',
    'escritorio',
    (c) => {
      const t = c.tenantId
      const n = (sql: string) => get<{ n: number }>(db, sql, { t })!.n
      return {
        conversas: n('SELECT COUNT(*) AS n FROM wa_conversations WHERE tenant_id = :t'),
        mensagensRecebidas: n("SELECT COUNT(*) AS n FROM wa_messages WHERE tenant_id = :t AND direcao = 'entrada'"),
        mensagensEnviadas: n("SELECT COUNT(*) AS n FROM wa_messages WHERE tenant_id = :t AND direcao = 'saida' AND status = 'enviada'"),
        leads: n('SELECT COUNT(*) AS n FROM leads WHERE tenant_id = :t'),
        webhooks: n('SELECT COUNT(*) AS n FROM webhook_events WHERE tenant_id = :t'),
        filaComFalha: n("SELECT COUNT(*) AS n FROM jobs WHERE tenant_id = :t AND estado IN ('falhou','dlq')")
      }
    },
    { perm: 'whatsapp.gerenciar' }
  )

  // ── funil com gates humanos ───────────────────────────────────────────────
  rota(
    'GET',
    '/v1/tenant/leads',
    'escritorio',
    (c) =>
      all<any>(db, 'SELECT * FROM leads WHERE tenant_id = :t ORDER BY updated_at DESC LIMIT 200', { t: c.tenantId }).map((l) => leadView(c, l)),
    { perm: 'leads.ver' }
  )

  rota('GET', '/v1/tenant/leads/:id', 'escritorio', (c) => leadView(c, leadDoEscritorio(c), true), { perm: 'leads.ver' })

  rota(
    'POST',
    '/v1/tenant/leads/:id/transicao',
    'escritorio',
    (c) => {
      const l = leadDoEscritorio(c)
      const t = c.tenantId!
      const tr = TRANSICOES.find((x) => x.de === l.estado && x.para === c.body.para)
      if (!tr) throw new HttpError(409, 'TRANSICAO_INVALIDA', `De "${ROTULO_LEAD[l.estado] ?? l.estado}" não é possível ir para "${String(c.body.para)}".`)
      // O papel vem do vínculo validado na sessão — campos como "papel" ou "humano" no corpo são ignorados.
      if (!pode(c.papel!, tr.perm)) {
        d.auditar({ tenantId: t, userId: c.user!.id, acao: 'lead.transicao', alvo: l.id, resultado: 'negado', ip: c.ip, detalhes: { para: tr.para, papel: c.papel } })
        throw new HttpError(403, 'GATE_HUMANO', tr.humano ? 'Esta decisão é exclusiva de advogado(a) ou sócio(a) do escritório.' : 'Seu papel não permite esta etapa.')
      }
      let nota = typeof c.body.nota === 'string' ? c.body.nota.trim().slice(0, 500) : ''
      if (tr.para === 'documentos_conferidos') {
        const faltam = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM lead_checklist WHERE lead_id = :l AND tenant_id = :t AND recebido = 0', { l: l.id, t })!.n
        if (faltam > 0) throw new HttpError(409, 'CHECKLIST_INCOMPLETO', `Faltam ${faltam} documento(s) do checklist antes da conferência humana.`)
      }
      if (tr.para === 'reuniao_solicitada') {
        nota = [
          nota,
          d.googleConectado(t, c.user!.id)
            ? 'Pedido de reunião registrado. A criação do evento no Google Agenda exige confirmação (Fase 4).'
            : 'Agendamento SIMULADO: Google Agenda não conectado — combine o horário manualmente.'
        ]
          .filter(Boolean)
          .join(' ')
      }
      tx(db, () => {
        run(db, 'UPDATE leads SET estado = :e, updated_at = :now WHERE id = :id AND tenant_id = :t', { e: tr.para, now: iso(), id: l.id, t })
        run(db, 'INSERT INTO lead_events(tenant_id, lead_id, de, para, user_id, papel, humano, nota, created_at) VALUES (:t,:l,:de,:para,:u,:p,:h,:nota,:now)', {
          t,
          l: l.id,
          de: l.estado,
          para: tr.para,
          u: c.user!.id,
          p: c.papel,
          h: tr.humano,
          nota: nota || null,
          now: iso()
        })
        if (tr.para === 'documentos_solicitados') {
          for (const item of CHECKLIST[l.area] ?? CHECKLIST.Outro) run(db, 'INSERT INTO lead_checklist(tenant_id, lead_id, item) VALUES (:t,:l,:i)', { t, l: l.id, i: item })
        }
      })
      d.auditar({ tenantId: t, userId: c.user!.id, acao: 'lead.transicao', alvo: l.id, resultado: 'ok', ip: c.ip, detalhes: { de: l.estado, para: tr.para, humano: tr.humano } })
      return leadView(c, leadDoEscritorio(c), true)
    },
    { perm: 'leads.ver' }
  )

  rota(
    'PATCH',
    '/v1/tenant/leads/:id/checklist/:itemId',
    'escritorio',
    (c) => {
      const l = leadDoEscritorio(c)
      const r = run(db, 'UPDATE lead_checklist SET recebido = :r, conferido_por = :u, conferido_em = :now WHERE id = :i AND lead_id = :l AND tenant_id = :t', {
        r: !!c.body.recebido,
        u: c.user!.id,
        now: iso(),
        i: Number(c.params.itemId),
        l: l.id,
        t: c.tenantId
      })
      if (!r.changes) throw new HttpError(404, 'ITEM_NAO_ENCONTRADO', 'Item do checklist não encontrado.')
      return leadView(c, leadDoEscritorio(c), true)
    },
    { perm: 'leads.atender' }
  )

  return { rotas, processarFila, processarEntrada, conexaoView }
}

export type ModuloWhatsApp = ReturnType<typeof criarModuloWhatsApp>
