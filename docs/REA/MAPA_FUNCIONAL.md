# Mapa funcional da Jusfy (observado com REA em 02/11/2026)

Somente o que foi **observado** na conta do usuário. Detalhes e evidências: relatórios por módulo e `EVIDENCIAS.md`.

```text
Jusfy (app.jusfy.com.br)
├── Início (/dashboard) — movimentações recentes, clientes sugeridos, próximas atividades, IA, campanhas
├── Processos
│   ├── Meus processos (/jusprocessos-v2/meus-processos) — descoberta pela OAB, estado "Monitorado", ações em lote, filtros
│   │   ├── Gerenciar minhas OABs (/…/configuracoes) — OABs monitoradas, adicionar OAB
│   │   ├── Adicionar pelo CNJ (/…/adicao-cnj) — vários CNJs → monitorar
│   │   └── Mapa do Caso (/…/mapa/:id) — movimentações (andamentos/publicações), prazos/tarefas, documentos, vincular cliente, pausar monitoramento
│   ├── Prazos (/jusprocessos/prazos/lista | /calendario) — lista e calendário, criar prazo, busca, filtros
│   ├── Consultas jurídicas (/jusfinder/query) — catálogo pago por créditos (pessoas, veículos, empresas, imóveis), histórico, relatórios
│   ├── Calculadoras (/calculadoras) — 8 categorias, cerca de 17 calculadoras, fluxo em passos, upload para extração, histórico (/calculos)
│   └── Modelos de petição (/peticoes) — acervo paginado com busca e filtros por tipo e área, JusGPT
├── Clientes (/clientes) — ativos/arquivados, status (lead "Potencial"), documentos essenciais, responsável, filtros avançados
│   ├── Assinatura digital (/assinaturas — JusSign)
│   ├── IA WhatsApp Assistente (/assistente-whatsapp — página de venda nesta conta)
│   ├── E-mail profissional (/space/domain) · Site do escritório (/page)
│   ├── Prospecção de clientes (/oportunidades) · Diligências (/oportunidades/diligencias) — créditos
│   └── Criador de conteúdo · Comunidade · Cursos (não abertos)
├── Jusfy Pay · IA da Jusfy · Meu Drive (não abertos pela automação)
└── Jurisprudência (/jurisprudencia) — pesquisa por tema e busca pela peça; filtros por tipo de julgado, tribunal e período (iframe)
```

## Padrões transversais observados
- Menu em dois níveis (barra de ícones e submenu) que pode ser recolhido.
- Estados vazios com chamada para ação ("Você ainda não criou nenhum prazo" → "Criar meu primeiro prazo").
- Filtros em modal com "Limpar/Aplicar"; paginação numérica; busca textual em cada módulo.
- Monetização por créditos (consultas, prospecção, diligências) e IA embutida em vários módulos.
- Página de erro genérica `/error/error-v1` para rotas inexistentes.
- Divulgação do app de celular (QR Code) em Prazos.

## Limites da investigação
- Fontes de dados do servidor (descoberta por OAB, consultas, jurisprudência) **não são observáveis** pelo cliente.
- Conteúdo em iframe (Jurisprudência, Assistente WhatsApp) foi registrado só por captura de tela.
- Nenhuma ação com efeito na conta foi executada: nenhum cálculo enviado, nenhuma consulta, nenhum cadastro salvo, nenhum monitoramento alterado.
