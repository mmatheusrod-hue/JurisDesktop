# Módulo Calculadoras — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` no catálogo (`ev_44ee04fb…`, `ev_695b9b64…`), "Meus cálculos" (`ev_fdb2f789…`) e 5 formulários (`ev_cd4dc77c…`, `ev_cdfb2ac2…`, `ev_b683be6e…`, `ev_a80300b5…`, `ev_6e43b464…`) · Interação: Playwright. **Nenhum cálculo foi enviado.**_

## Catálogo observado (fatos)
**Categorias:** Previdenciário, Familiar, Bancário, Penal, Generalista, Consumidor, Trabalhista, Imobiliário.

| Calculadora | Categoria | Observação |
|---|---|---|
| Calculadora previdenciária / Planejamento previdenciário | Previdenciário | feitas "com a IA da Jusfy" |
| Previdenciária Acima do Teto (INSS) | Previdenciário | contribuições acima do teto |
| INSS (Restituição) | Bancário | — |
| RMC e RCC INSS | Consumidor | — |
| Divórcio, Pensão | Familiar | — |
| Progressão de regime, Dosimetria da pena | Penal | — |
| Fácil ("atualização e juros"), Completo ("índices e juros variados") | Generalista | — |
| Revisional ("contratos bancários com taxa BACEN") | Bancário | gera documentos |
| Superendividamento | Consumidor | — |
| Revisão do PASEP, Correção do FGTS | Trabalhista e outras | — |
| Trabalhista | Trabalhista | — |
| Aluguel | Imobiliário | reajuste trimestral, semestral ou anual |

Também há o botão "Sugerir uma nova calculadora" e o histórico **"Cálculos realizados"** (`/calculos`), com busca por cliente ou nome do cálculo, filtros, "Mostrar: 25" e "Ordenar por: Mais recentes".

## Padrões de formulário observados (fatos)
- **Fluxo em passos:**
  - Progressão de regime: Passo 1 a 4 (Informações gerais → Critérios de cálculo).
  - Fácil: Passo 1 e 2.
  - Completo, Trabalhista e Aluguel: botão "PRÓXIMO".
- **Identificação:** "Digite um nome para identificar o cálculo". O Completo pede ainda número do processo e nome da parte, ligando o cálculo ao processo.
- **Upload para extração automática:** "Arraste arquivos ou clique para selecionar PDF, Word, planilha ou imagem · até 5" e "O essencial para o cálculo".
- **Fácil:** detalhamento de itens com "ADICIONAR PARCELA(S)", descrição (ex.: aluguel, reforma) e datas.
- **Trabalhista:** cargo, parte e as opções "Empregado ainda ativo", "Solicitar reconhecimento de vínculo", "Limitar cálculo pelo tempo de prescrição" e "Usar jornada".
- **Progressão de regime:** "Formato de cumprimento de pena" com duas opções de desconto da pena cumprida (fração mais gravosa ou todos os crimes igualmente).

## Desconhecido
- Fórmulas, tabelas e índices usados, formato do relatório final e exportação. Não foram observados porque nenhum cálculo foi enviado.

## Consequências para o Juris Desktop (V2, item 7)
- A V1 tem atualização monetária (BCB/SGS), juros, multa, honorários e contagem de prazo, todos com memória de cálculo e testes.
- **V2:** catálogo por **categorias** e **histórico de cálculos**, salvos e ligados a cliente ou processo, com fluxo em passos. Prioridade para calculadoras com regra pública e verificável:
  - trabalhista (verbas rescisórias, férias, 13º, FGTS, horas extras);
  - penal (progressão de regime pela LEP art. 112, remição, detração);
  - aluguel (índice contratual);
  - juros e financiamento (Price/SAC).
- **Fórmulas próprias**, com fonte normativa citada e testes de valores conhecidos. Uma calculadora só vira "operacional" depois de testada.
- Extração automática a partir de documentos fica para depois, opcional e com consentimento (IA).
