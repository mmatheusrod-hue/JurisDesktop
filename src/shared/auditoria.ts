// Auditoria da Rotina do Escritório: identifica pendências e riscos operacionais (função pura).
import type { ISODate } from './types'
import { daysUntil } from './prazos'
import { formatBR } from './dates'

export type Severidade = 'critica' | 'alta' | 'media' | 'baixa'

export interface Achado {
  severidade: Severidade
  categoria: string
  titulo: string
  detalhe: string
  ref: { tipo: 'prazo' | 'tarefa' | 'processo' | 'movimento' | 'cliente' | 'sistema'; id: number | null; process_id?: number | null }
}

export interface AuditInput {
  today: ISODate
  staleDays: number
  deadlines: { id: number; titulo: string; numero_cnj: string; process_id: number; data_vencimento: string; vencimento_confirmado: number; status: string; responsavel: string | null; evidencia_conclusao: string | null }[]
  tasks: { id: number; titulo: string; data_limite: string | null; status: string; responsavel: string | null }[]
  processes: { id: number; numero_cnj: string; titulo: string | null; status: string; sync_status: string; sync_message: string | null; last_sync_at: string | null; updated_at: string; pendencias: number; client_id: number | null }[]
  movements: { id: number; process_id: number; numero_cnj: string; data: string; descricao: string; relevante: number; analisada: number }[]
  lastBackup: string | null
}

const ORDER: Record<Severidade, number> = { critica: 0, alta: 1, media: 2, baixa: 3 }

export function auditarRotina(input: AuditInput): { achados: Achado[]; resumo: Record<Severidade, number> } {
  const a: Achado[] = []
  const { today } = input

  for (const d of input.deadlines) {
    if (d.status === 'pendente') {
      const n = daysUntil(today, d.data_vencimento)
      if (n < 0) {
        a.push({ severidade: 'critica', categoria: 'Prazos', titulo: 'Prazo vencido sem cumprimento registrado', detalhe: `${d.titulo} — ${d.numero_cnj} — venceu em ${formatBR(d.data_vencimento)}`, ref: { tipo: 'prazo', id: d.id, process_id: d.process_id } })
      } else if (!d.vencimento_confirmado) {
        a.push({ severidade: n <= 3 ? 'critica' : 'alta', categoria: 'Prazos', titulo: 'Vencimento não confirmado', detalhe: `${d.titulo} — ${d.numero_cnj} — sugerido ${formatBR(d.data_vencimento)} (${n} dia(s))`, ref: { tipo: 'prazo', id: d.id, process_id: d.process_id } })
      } else if (n <= 5) {
        a.push({ severidade: 'alta', categoria: 'Prazos', titulo: 'Prazo próximo do vencimento', detalhe: `${d.titulo} — ${d.numero_cnj} — ${formatBR(d.data_vencimento)} (${n} dia(s))`, ref: { tipo: 'prazo', id: d.id, process_id: d.process_id } })
      }
      if (!d.responsavel) {
        a.push({ severidade: 'media', categoria: 'Prazos', titulo: 'Prazo sem responsável', detalhe: `${d.titulo} — ${d.numero_cnj}`, ref: { tipo: 'prazo', id: d.id, process_id: d.process_id } })
      }
    } else if (d.status === 'cumprido' && !d.evidencia_conclusao) {
      a.push({ severidade: 'baixa', categoria: 'Prazos', titulo: 'Prazo cumprido sem evidência registrada', detalhe: `${d.titulo} — ${d.numero_cnj}`, ref: { tipo: 'prazo', id: d.id, process_id: d.process_id } })
    }
  }

  for (const t of input.tasks) {
    if (t.status === 'concluida' || t.status === 'cancelada') continue
    if (t.data_limite && daysUntil(today, t.data_limite) < 0) {
      a.push({ severidade: 'media', categoria: 'Tarefas', titulo: 'Tarefa esquecida/atrasada', detalhe: `${t.titulo} — limite ${formatBR(t.data_limite)}`, ref: { tipo: 'tarefa', id: t.id } })
    } else if (!t.data_limite) {
      a.push({ severidade: 'baixa', categoria: 'Tarefas', titulo: 'Tarefa aberta sem data limite', detalhe: t.titulo, ref: { tipo: 'tarefa', id: t.id } })
    }
  }

  for (const p of input.processes) {
    if (p.status !== 'ativo') continue
    if (p.sync_status === 'erro' || p.sync_status === 'indisponivel') {
      a.push({ severidade: 'media', categoria: 'Sincronização', titulo: 'Falha na última consulta processual', detalhe: `${p.numero_cnj}${p.titulo ? ' — ' + p.titulo : ''}: ${p.sync_message ?? p.sync_status}`, ref: { tipo: 'processo', id: p.id, process_id: p.id } })
    }
    const ref = p.last_sync_at ?? p.updated_at
    const age = daysUntil(ref.slice(0, 10), today)
    if (age > input.staleDays) {
      a.push({ severidade: 'baixa', categoria: 'Informações desatualizadas', titulo: `Processo sem atualização há ${age} dias`, detalhe: `${p.numero_cnj}${p.titulo ? ' — ' + p.titulo : ''}`, ref: { tipo: 'processo', id: p.id, process_id: p.id } })
    }
    if (p.pendencias === 0) {
      a.push({ severidade: 'baixa', categoria: 'Processos', titulo: 'Processo ativo sem próxima ação', detalhe: `${p.numero_cnj} não tem prazo nem tarefa pendente`, ref: { tipo: 'processo', id: p.id, process_id: p.id } })
    }
    if (!p.client_id) {
      a.push({ severidade: 'baixa', categoria: 'Processos', titulo: 'Processo sem cliente vinculado', detalhe: p.numero_cnj, ref: { tipo: 'processo', id: p.id, process_id: p.id } })
    }
  }

  for (const m of input.movements) {
    if (m.relevante && !m.analisada) {
      a.push({ severidade: 'alta', categoria: 'Movimentações', titulo: 'Movimentação relevante não analisada', detalhe: `${m.numero_cnj} — ${formatBR(m.data)} — ${m.descricao.slice(0, 120)}`, ref: { tipo: 'movimento', id: m.id, process_id: m.process_id } })
    }
  }

  if (!input.lastBackup) {
    a.push({ severidade: 'alta', categoria: 'Segurança dos dados', titulo: 'Nenhum backup realizado', detalhe: 'Faça um backup em Configurações → Backup.', ref: { tipo: 'sistema', id: null } })
  } else if (daysUntil(input.lastBackup.slice(0, 10), today) > 7) {
    a.push({ severidade: 'media', categoria: 'Segurança dos dados', titulo: 'Último backup com mais de 7 dias', detalhe: `Último backup: ${formatBR(input.lastBackup)}`, ref: { tipo: 'sistema', id: null } })
  }

  a.sort((x, y) => ORDER[x.severidade] - ORDER[y.severidade])
  const resumo: Record<Severidade, number> = { critica: 0, alta: 0, media: 0, baixa: 0 }
  for (const x of a) resumo[x.severidade]++
  return { achados: a, resumo }
}
