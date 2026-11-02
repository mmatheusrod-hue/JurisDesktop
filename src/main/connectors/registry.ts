// Camada de fontes de processos: cada conector declara cobertura, autenticação, licença e limites (V2, item 4.3).
import type { DB } from '../db'
import { all, get } from '../db'
import { getSetting } from '../store/core'

export interface ConnectorInfo {
  id: string
  nome: string
  tribunais: string
  consultas: string[]
  buscaPorOab: 'sim' | 'parcial' | 'nao'
  consultaPorCnj: boolean
  autenticacao: string
  licenca: string
  limite: string
  estado: 'ativo' | 'desativado' | 'requer_contrato'
  ultimaSincronizacao: string | null
  ultimoErro: string | null
  observacoes: string
}

export function listConnectors(db: DB): ConnectorInfo[] {
  const ultimaVarredura = get<{ finished_at: string | null; status: string; mensagem: string | null }>(db, 'SELECT finished_at, status, mensagem FROM discovery_runs ORDER BY id DESC LIMIT 1')
  const djen = getSetting<{ at: string; status: string; mensagem: string } | null>(db, 'djen.ultimaConsulta', null)
  const datajud = get<{ at: string; status: string; mensagem: string }>(db, "SELECT at, status, mensagem FROM sync_log WHERE fonte = 'datajud' ORDER BY id DESC LIMIT 1")
  const datajudErro = all<{ mensagem: string }>(db, "SELECT mensagem FROM sync_log WHERE fonte = 'datajud' AND status <> 'ok' ORDER BY id DESC LIMIT 1")[0]
  return [
    {
      id: 'djen',
      nome: 'DJEN — Diário de Justiça Eletrônico Nacional (CNJ)',
      tribunais: 'Tribunais que publicam no DJEN (exceto STF, TRE-PB e TRE-RR; histórico do TJSP desde ~05/2025)',
      consultas: ['Comunicações por OAB/UF e período', 'Comunicações por número CNJ'],
      buscaPorOab: 'parcial',
      consultaPorCnj: true,
      autenticacao: 'Nenhuma (API pública)',
      licenca: 'Dados públicos; proibido contornar limites com múltiplos IPs',
      limite: '20 requisições/minuto por IP',
      estado: 'ativo',
      ultimaSincronizacao: djen?.at ?? ultimaVarredura?.finished_at ?? null,
      ultimoErro: djen && djen.status !== 'ok' ? djen.mensagem : null,
      observacoes:
        'Encontra processos em que a OAB recebeu comunicações no período consultado. Não cobre processos sem publicação, sigilosos nem citações/intimações pelo Domicílio Judicial Eletrônico.'
    },
    {
      id: 'datajud',
      nome: 'API Pública DataJud (CNJ)',
      tribunais: '91 endpoints (tribunais superiores, federais, estaduais, trabalho, eleitorais e militares; sem STF)',
      consultas: ['Metadados e movimentações por número CNJ'],
      buscaPorOab: 'nao',
      consultaPorCnj: true,
      autenticacao: 'Chave pública do CNJ (configurável)',
      licenca: 'Uso não comercial (Portaria CNJ 374/2026); citar "CNJ / DataJud"',
      limite: '120 requisições/minuto',
      estado: getSetting<boolean>(db, 'datajud.ativo', false) ? 'ativo' : 'desativado',
      ultimaSincronizacao: datajud?.at ?? null,
      ultimoErro: datajudErro?.mensagem ?? null,
      observacoes: 'Não há campo de advogado/OAB no esquema; serve para enriquecer processos já conhecidos.'
    },
    {
      id: 'importacao',
      nome: 'Importação de planilha do próprio advogado (CSV)',
      tribunais: 'Qualquer (dados fornecidos pelo usuário)',
      consultas: ['Lista de números CNJ'],
      buscaPorOab: 'nao',
      consultaPorCnj: true,
      autenticacao: '—',
      licenca: 'Dados do próprio usuário',
      limite: '—',
      estado: 'ativo',
      ultimaSincronizacao: null,
      ultimoErro: null,
      observacoes: 'Alternativa para completar a carteira quando a fonte pública não cobre tudo.'
    },
    {
      id: 'fornecedor-licenciado',
      nome: 'Fornecedor licenciado de dados processuais (ex.: Escavador, Judit, Codilo, Digesto)',
      tribunais: 'Conforme contrato',
      consultas: ['Processos por OAB', 'Monitoramento'],
      buscaPorOab: 'sim',
      consultaPorCnj: true,
      autenticacao: 'Credencial do contrato do escritório',
      licenca: 'Requer contratação com uso comercial',
      limite: 'Conforme contrato',
      estado: 'requer_contrato',
      ultimaSincronizacao: null,
      ultimoErro: null,
      observacoes: 'Ponto de extensão preparado; nenhum fornecedor contratado nesta versão.'
    }
  ]
}
