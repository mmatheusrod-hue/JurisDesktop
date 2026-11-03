// Papéis e permissões dentro de um escritório. A checagem acontece SEMPRE no servidor.
export const PAPEIS = ['socio', 'advogado', 'assistente', 'recepcao', 'colaborador'] as const
export type Papel = (typeof PAPEIS)[number]

export const PAPEL_ROTULO: Record<Papel, string> = {
  socio: 'Sócio(a) / administrador(a)',
  advogado: 'Advogado(a)',
  assistente: 'Assistente',
  recepcao: 'Recepção',
  colaborador: 'Colaborador(a)'
}

export type Permissao =
  | 'escritorio.gerenciar'
  | 'equipe.ver'
  | 'equipe.gerenciar'
  | 'integracoes.ver'
  | 'integracoes.gerenciar'
  | 'google.conectar'
  | 'ia.configurar'
  | 'ia.usar'
  | 'consumo.ver'
  | 'auditoria.ver'

const TODAS: Permissao[] = [
  'escritorio.gerenciar',
  'equipe.ver',
  'equipe.gerenciar',
  'integracoes.ver',
  'integracoes.gerenciar',
  'google.conectar',
  'ia.configurar',
  'ia.usar',
  'consumo.ver',
  'auditoria.ver'
]

const MAPA: Record<Papel, Permissao[]> = {
  socio: TODAS,
  advogado: ['equipe.ver', 'integracoes.ver', 'google.conectar', 'ia.usar', 'consumo.ver'],
  assistente: ['equipe.ver', 'integracoes.ver', 'google.conectar', 'ia.usar'],
  recepcao: ['equipe.ver', 'google.conectar'],
  colaborador: []
}

export function isPapel(v: unknown): v is Papel {
  return typeof v === 'string' && (PAPEIS as readonly string[]).includes(v)
}

export function pode(papel: Papel, p: Permissao): boolean {
  return MAPA[papel]?.includes(p) ?? false
}

export function permissoes(papel: Papel): Permissao[] {
  return [...(MAPA[papel] ?? [])]
}
