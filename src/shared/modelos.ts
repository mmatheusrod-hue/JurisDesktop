// Modelos de documentos originais do Juris Desktop (texto próprio, livre para reutilização pelo usuário).
// São pontos de partida: o advogado deve revisar e adaptar ao caso concreto.

export const PLACEHOLDERS: { chave: string; descricao: string }[] = [
  { chave: 'cliente.nome', descricao: 'Nome do cliente' },
  { chave: 'cliente.documento', descricao: 'CPF/CNPJ do cliente' },
  { chave: 'cliente.endereco', descricao: 'Endereço do cliente' },
  { chave: 'cliente.email', descricao: 'E-mail do cliente' },
  { chave: 'cliente.telefone', descricao: 'Telefone do cliente' },
  { chave: 'advogado.nome', descricao: 'Nome do advogado (perfil)' },
  { chave: 'advogado.oab', descricao: 'Número da OAB' },
  { chave: 'advogado.uf', descricao: 'UF da OAB' },
  { chave: 'escritorio.nome', descricao: 'Nome do escritório' },
  { chave: 'escritorio.cidade', descricao: 'Cidade do escritório' },
  { chave: 'processo.numero', descricao: 'Número CNJ do processo' },
  { chave: 'processo.tribunal', descricao: 'Tribunal' },
  { chave: 'processo.orgao', descricao: 'Órgão julgador / vara' },
  { chave: 'processo.parte_contraria', descricao: 'Parte contrária' },
  { chave: 'processo.classe', descricao: 'Classe processual' },
  { chave: 'data.hoje', descricao: 'Data de hoje (dd/mm/aaaa)' },
  { chave: 'data.extenso', descricao: 'Data de hoje por extenso' }
]

export function preencherModelo(conteudo: string, dados: Record<string, string | null | undefined>): { texto: string; faltantes: string[] } {
  const faltantes = new Set<string>()
  const texto = conteudo.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, chave: string) => {
    const v = dados[chave]
    if (v === undefined || v === null || v === '') {
      faltantes.add(chave)
      return `[${chave.toUpperCase()}]`
    }
    return v
  })
  return { texto, faltantes: [...faltantes] }
}

export const MODELOS_PADRAO: { nome: string; categoria: string; conteudo: string }[] = [
  {
    nome: 'Procuração ad judicia',
    categoria: 'Procurações',
    conteudo: `PROCURAÇÃO AD JUDICIA ET EXTRA

OUTORGANTE: {{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.documento}}, com endereço em {{cliente.endereco}}.

OUTORGADO(A): {{advogado.nome}}, advogado(a) inscrito(a) na Ordem dos Advogados do Brasil, Seccional {{advogado.uf}}, sob o nº {{advogado.oab}}, integrante de {{escritorio.nome}}.

PODERES: pelo presente instrumento, o(a) outorgante nomeia e constitui o(a) outorgado(a) seu(sua) procurador(a), conferindo-lhe os poderes da cláusula ad judicia et extra para o foro em geral, nos termos do art. 105 do Código de Processo Civil, podendo propor ações, contestar, recorrer, acompanhar processos em qualquer juízo, instância ou tribunal, requerer, juntar e retirar documentos, substabelecer com ou sem reserva de poderes e praticar todos os atos necessários ao fiel cumprimento deste mandato.

PODERES ESPECIAIS (manter apenas os efetivamente outorgados): receber citação, confessar, reconhecer a procedência do pedido, transigir, desistir, renunciar ao direito sobre o qual se funda a ação, receber, dar quitação, firmar compromisso e assinar declaração de hipossuficiência econômica.

FINALIDADE ESPECÍFICA: ____________________________________________.

{{escritorio.cidade}}, {{data.extenso}}.



______________________________________
{{cliente.nome}}`
  },
  {
    nome: 'Contrato de honorários advocatícios',
    categoria: 'Contratos',
    conteudo: `CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS E HONORÁRIOS

CONTRATANTE: {{cliente.nome}}, CPF/CNPJ nº {{cliente.documento}}, com endereço em {{cliente.endereco}}, e-mail {{cliente.email}}.

CONTRATADO(A): {{advogado.nome}}, OAB/{{advogado.uf}} nº {{advogado.oab}}, {{escritorio.nome}}.

CLÁUSULA 1ª — OBJETO. O(A) CONTRATADO(A) prestará serviços advocatícios ao(à) CONTRATANTE consistentes em: ____________________________________________ (descrever o escopo, a instância e eventuais exclusões).

CLÁUSULA 2ª — HONORÁRIOS. Pelos serviços, o(a) CONTRATANTE pagará: (a) honorários iniciais de R$ __________, na forma __________; e/ou (b) honorários de êxito correspondentes a ____% do proveito econômico obtido. Os honorários de sucumbência pertencem ao(à) advogado(a), nos termos do art. 23 da Lei nº 8.906/1994.

CLÁUSULA 3ª — DESPESAS. Custas, emolumentos, perícias, deslocamentos e demais despesas processuais correm por conta do(a) CONTRATANTE, mediante comprovação.

CLÁUSULA 4ª — OBRIGAÇÕES DO(A) CONTRATANTE. Fornecer informações e documentos verdadeiros e tempestivos e manter seus dados de contato atualizados.

CLÁUSULA 5ª — SIGILO E DADOS PESSOAIS. As partes observarão o sigilo profissional e a Lei nº 13.709/2018 (LGPD) no tratamento das informações deste contrato.

CLÁUSULA 6ª — RESCISÃO. O contrato poderá ser rescindido por qualquer das partes mediante comunicação escrita, assegurados os honorários proporcionais aos serviços já prestados.

CLÁUSULA 7ª — FORO. Fica eleito o foro da comarca de {{escritorio.cidade}}.

{{escritorio.cidade}}, {{data.extenso}}.



______________________________________          ______________________________________
CONTRATANTE                                                      CONTRATADO(A)`
  },
  {
    nome: 'Declaração de hipossuficiência',
    categoria: 'Declarações',
    conteudo: `DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA

Eu, {{cliente.nome}}, inscrito(a) no CPF sob o nº {{cliente.documento}}, residente em {{cliente.endereco}}, declaro, para os fins do art. 99 do Código de Processo Civil, que não possuo condições de arcar com as custas e despesas do processo sem prejuízo do meu sustento e de minha família, requerendo os benefícios da gratuidade da justiça.

Declaro estar ciente de que a falsidade desta declaração pode sujeitar o(a) declarante às sanções civis, administrativas e penais cabíveis.

{{escritorio.cidade}}, {{data.extenso}}.



______________________________________
{{cliente.nome}}`
  },
  {
    nome: 'Recibo de honorários',
    categoria: 'Financeiro',
    conteudo: `RECIBO DE HONORÁRIOS ADVOCATÍCIOS

Recebi de {{cliente.nome}}, CPF/CNPJ nº {{cliente.documento}}, a importância de R$ __________ (__________________________), referente a honorários advocatícios relativos a ____________________________________________ (processo nº {{processo.numero}}, quando houver).

Para clareza, firmo o presente recibo.

{{escritorio.cidade}}, {{data.extenso}}.



______________________________________
{{advogado.nome}} — OAB/{{advogado.uf}} {{advogado.oab}}`
  },
  {
    nome: 'Petição simples de juntada',
    categoria: 'Petições',
    conteudo: `EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) DE DIREITO — {{processo.orgao}}

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos do processo em epígrafe, movido em face de/por {{processo.parte_contraria}}, por seu(sua) advogado(a) que esta subscreve, vem, respeitosamente, à presença de Vossa Excelência, requerer a juntada do(s) documento(s) anexo(s), consistente(s) em ____________________________________________, para os devidos fins.

Termos em que,
pede deferimento.

{{escritorio.cidade}}, {{data.extenso}}.



______________________________________
{{advogado.nome}}
OAB/{{advogado.uf}} nº {{advogado.oab}}`
  }
]
