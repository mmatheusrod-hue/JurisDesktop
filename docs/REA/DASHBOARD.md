# Módulo Dashboard — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` (`ev_020450f9…`, `ev_90fea113…`), `capture-web-screenshot` (`ev_8ebd5dc1…`) · Interação: usuário (login) e Playwright._

## Estrutura observada (fatos)
- **Menu principal (barra esquerda):** Início, Processos, Clientes, Jusfy Pay, IA da Jusfy, Jurisprudência, Meu Drive.
- **Submenu de Processos:** Consultas jurídicas, Calculadoras, Modelos de petição, Processos, Prazos.
- **Submenu de Clientes:** Assinatura digital, IA WhatsApp Assistente, E-mail profissional, Prospecção de clientes, Diligências, Site do escritório, Criador de conteúdo, Comunidade, Cursos.
- **Blocos do Dashboard:**
  - "Últimas movimentações mais recentes": lista com o botão "Ver o processo".
  - "Seus clientes" com sugestões "Adicionar *nome* aos meus clientes" / "Ignorar" e "Adicionar todos".
  - "Próximas atividades".
  - "Desafios" (gamificação).
  - Caixa "Pergunte à IA da Jusfy", com atalhos para Jurisprudência, Resumo de caso, Geração de documentos e Análise de documentos.
  - Carrossel de campanhas: taxas do Jusfy Pay, IA personalizada, contabilidade, drive e "Seus 50 processos mais recentes já monitorados".
  - Atalhos de onboarding: consulta de CPF/CNPJ/placa, primeiro cálculo, coletar assinaturas, convidar pessoas do escritório.
- **Erros:** rota inexistente leva a `/error/error-v1` (404).

## Desconhecido
- Critério de ordenação das "últimas movimentações" e frequência de atualização.

## Consequências para o Juris Desktop
- O Painel do Juris Desktop já reúne prazos, tarefas, agenda, movimentações e backup a partir dos dados locais.
- **V2:** incluir o bloco "processos encontrados aguardando revisão" (descoberta por OAB) e o de "publicações novas". Clientes sugeridos a partir das partes ficam pendentes.
- Recursos comerciais da Jusfy (pagamentos, contabilidade, cursos, comunidade) **não fazem parte** do escopo do Juris Desktop.
