# Módulo Jurisprudência — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` em `/jurisprudencia` (`ev_e61bc527…`, `ev_eec903f5…`, `ev_375ca71b…`, `ev_cc2db35e…`) e `capture-web-screenshot` (`ev_55108c73…`) · Interação: navegação CDP e Playwright._

## Limite técnico registrado
O conteúdo da página fica num **iframe de outra origem**: a árvore de acessibilidade do REA só trouxe o menu. A estrutura abaixo vem da **captura de tela feita pelo REA**. A busca automatizada não foi executada (a caixa de busca fica dentro do iframe).

## Estrutura observada na captura (fatos)
- Título **"Pesquisa de jurisprudência"** e banner "IA que não alucina! Mais de 50 milhões de jurisprudências reais disponíveis na IA da Jusfy" (afirmação da própria Jusfy, não verificada).
- Abas **"Pesquisa por tema"** e **"Busca pela sua peça"** (esta marcada como "Novidade").
- Campo de busca "Pesquise por tese, tema, palavra-chave ou número do processo" e botão "Buscar".
- Filtros: **Tipo de julgado**, **Tribunal**, **Período** e o botão "Filtros".
- "Fazer sugestão".

## Desconhecido
- Fontes do acervo, campos de cada resultado, exportação e favoritos (não observados).

## Consequências para o Juris Desktop (V2, item 9)
- **Busca em fontes oficiais e reutilizáveis**, com cada resultado trazendo tribunal, processo, relator, datas, órgão, ementa, **link oficial** e situação de verificação. A viabilidade de cada fonte está levantada em `docs/MAPA_APIS.md` (seção Jurisprudência): STJ dados abertos, LexML e outras.
- **"Busca pela sua peça":** extrair temas da petição (localmente, ou por IA só com consentimento) e montar termos de busca nas fontes oficiais. A inclusão de precedentes na peça depende de confirmação.
- **Nunca gerar jurisprudência.** O repositório `garimpo-mcp` (cliente **não oficial** de serviço de terceiros) não será usado.
- **Legislação:** o acervo `ctresb/leis` (textos oficiais com link da fonte e código MIT) é candidato a uma busca local de normas.
