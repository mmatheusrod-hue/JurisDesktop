// Tipos compartilhados entre processo principal (banco/serviços) e interface.

export type ISODate = string // 'AAAA-MM-DD'

export interface Profile {
  oab_numero: string
  oab_uf: string
  nome: string | null
  escritorio: string | null
  email: string | null
  cidade: string | null
  created_at: string
  updated_at: string
}

export interface Client {
  id: number
  tipo: 'PF' | 'PJ'
  nome: string
  documento: string | null
  email: string | null
  telefone: string | null
  endereco: string | null
  observacoes: string | null
  arquivado: number
  /** Pasta do cliente no computador (referência; os arquivos não são copiados). */
  pasta?: string | null
  created_at: string
  updated_at: string
  processos_count?: number
}
export type ClientInput = Pick<Client, 'tipo' | 'nome'> &
  Partial<Pick<Client, 'documento' | 'email' | 'telefone' | 'endereco' | 'observacoes' | 'arquivado'>>

export type ProcessStatus = 'ativo' | 'suspenso' | 'arquivado' | 'encerrado'
export type SyncStatus = 'nunca' | 'ok' | 'nao_encontrado' | 'erro' | 'indisponivel' | 'nao_suportado'
export type DataSource = 'manual' | 'datajud' | 'importacao' | 'djen'

export interface Process {
  id: number
  numero_cnj: string
  client_id: number | null
  cliente_nome?: string | null
  titulo: string | null
  polo: string | null
  parte_contraria: string | null
  tribunal: string | null
  segmento: string | null
  orgao_julgador: string | null
  classe: string | null
  assuntos: string | null
  valor_causa: number | null
  status: ProcessStatus
  observacoes: string | null
  fonte: DataSource
  sync_status: SyncStatus
  sync_message: string | null
  last_sync_at: string | null
  last_source_update: string | null
  created_at: string
  updated_at: string
  prazos_pendentes?: number
  proximo_prazo?: string | null
  movimentos_count?: number
}
export type ProcessInput = {
  numero_cnj: string
  client_id?: number | null
  titulo?: string | null
  polo?: string | null
  parte_contraria?: string | null
  orgao_julgador?: string | null
  classe?: string | null
  assuntos?: string | null
  valor_causa?: number | null
  status?: ProcessStatus
  observacoes?: string | null
  fonte?: DataSource
}

export interface Movement {
  id: number
  process_id: number
  data: string
  descricao: string
  codigo: number | null
  complemento: string | null
  fonte: DataSource
  relevante: number
  analisada: number
  created_at: string
}

export type DeadlineStatus = 'pendente' | 'cumprido' | 'cancelado'
export type Contagem = 'uteis' | 'corridos'

export interface Deadline {
  id: number
  process_id: number
  numero_cnj?: string
  processo_titulo?: string | null
  cliente_nome?: string | null
  movement_id: number | null
  titulo: string
  ato_origem: string | null
  tipo: string
  data_ciencia: string | null
  prazo_dias: number | null
  contagem: Contagem | null
  data_vencimento: string
  regra: string | null
  memoria: string | null
  vencimento_confirmado: number
  confirmado_em: string | null
  fonte_confirmacao: string | null
  responsavel: string | null
  prioridade: 'normal' | 'alta'
  status: DeadlineStatus
  cumprido_em: string | null
  evidencia_conclusao: string | null
  observacoes: string | null
  created_at: string
  updated_at: string
}
export type DeadlineInput = {
  process_id: number
  movement_id?: number | null
  titulo: string
  ato_origem?: string | null
  tipo: string
  data_ciencia?: string | null
  prazo_dias?: number | null
  contagem?: Contagem | null
  data_vencimento: string
  regra?: string | null
  memoria?: string | null
  responsavel?: string | null
  prioridade?: 'normal' | 'alta'
  observacoes?: string | null
}

export interface DeadlineHistory {
  id: number
  deadline_id: number
  at: string
  acao: string
  detalhes: string | null
}

export type TaskStatus = 'aberta' | 'em_andamento' | 'concluida' | 'cancelada'
export interface Task {
  id: number
  titulo: string
  descricao: string | null
  process_id: number | null
  client_id: number | null
  numero_cnj?: string | null
  cliente_nome?: string | null
  responsavel: string | null
  data_limite: string | null
  prioridade: 'baixa' | 'normal' | 'alta'
  status: TaskStatus
  concluida_em: string | null
  created_at: string
  updated_at: string
}
export type TaskInput = {
  titulo: string
  descricao?: string | null
  process_id?: number | null
  client_id?: number | null
  responsavel?: string | null
  data_limite?: string | null
  prioridade?: 'baixa' | 'normal' | 'alta'
  status?: TaskStatus
}

export type EventType = 'audiencia' | 'reuniao' | 'compromisso' | 'outro'
export interface AgendaEvent {
  id: number
  titulo: string
  tipo: EventType
  inicio: string // 'AAAA-MM-DDTHH:mm'
  fim: string | null
  dia_inteiro: number
  local: string | null
  process_id: number | null
  client_id: number | null
  numero_cnj?: string | null
  cliente_nome?: string | null
  descricao: string | null
  lembrete_min: number | null
  created_at: string
  updated_at: string
}
export type EventInput = {
  titulo: string
  tipo: EventType
  inicio: string
  fim?: string | null
  dia_inteiro?: number
  local?: string | null
  process_id?: number | null
  client_id?: number | null
  descricao?: string | null
  lembrete_min?: number | null
}

/** Item unificado exibido na agenda (compromissos, prazos e tarefas). */
export interface AgendaItem {
  key: string
  kind: 'evento' | 'prazo' | 'tarefa'
  id: number
  titulo: string
  subtipo: string
  inicio: string
  fim: string | null
  dia_inteiro: boolean
  status?: string
  confirmado?: boolean
  numero_cnj?: string | null
}

export interface DocumentRec {
  id: number
  titulo: string
  categoria: string | null
  client_id: number | null
  process_id: number | null
  cliente_nome?: string | null
  numero_cnj?: string | null
  arquivo_nome: string
  tamanho: number
  sha256: string
  mime: string | null
  origem: 'importado' | 'gerado'
  observacoes: string | null
  created_at: string
  updated_at: string
}

export interface Template {
  id: number
  nome: string
  categoria: string | null
  conteudo: string
  builtin: number
  created_at: string
  updated_at: string
}

export type AlertLevel = 'info' | 'aviso' | 'critico'
export interface AlertRec {
  id: number
  chave: string
  ref_tipo: 'prazo' | 'tarefa' | 'evento' | 'publicacao' | 'sistema'
  ref_id: number | null
  nivel: AlertLevel
  titulo: string
  mensagem: string
  created_at: string
  lido: number
  lido_em: string | null
  notificado: number
}

export interface AuditEntry {
  id: number
  at: string
  entidade: string
  entidade_id: number | null
  acao: string
  resumo: string | null
}

export interface Suspension {
  id: number
  data_inicio: string
  data_fim: string
  descricao: string
  abrangencia: string | null
  fonte: string | null
  created_at: string
}

export interface Publication {
  id: number
  external_id: string
  data_disponibilizacao: string
  tribunal: string | null
  numero_cnj: string | null
  tipo: string | null
  orgao: string | null
  texto: string
  link: string | null
  process_id: number | null
  status: 'nova' | 'analisada' | 'descartada'
  fonte: string
  created_at: string
}

export interface DashboardData {
  counts: {
    clientes: number
    processos_ativos: number
    prazos_pendentes: number
    prazos_vencidos: number
    prazos_nao_confirmados: number
    prazos_7dias: number
    tarefas_abertas: number
    tarefas_atrasadas: number
    eventos_hoje: number
    alertas_nao_lidos: number
    publicacoes_novas: number
  }
  proximosPrazos: Deadline[]
  tarefas: Task[]
  eventosHoje: AgendaEvent[]
  movimentosRecentes: (Movement & { numero_cnj: string; processo_titulo: string | null })[]
  ultimoBackup: string | null
}

export interface SearchResult {
  tipo: 'cliente' | 'processo' | 'prazo' | 'tarefa' | 'documento' | 'evento'
  id: number
  titulo: string
  detalhe: string | null
  process_id?: number | null
  client_id?: number | null
}

export interface AppInfo {
  version: string
  dataDir: string
  dbPath: string
  testMode: boolean
  safeStorage: boolean
  electron: string
  sqlite: string
}
