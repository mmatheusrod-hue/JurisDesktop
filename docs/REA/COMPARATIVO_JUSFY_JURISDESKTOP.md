# Comparativo funcional — Jusfy observada × Juris Desktop V1 × V2 independente

_Atualizado em 02/11/2026. "Jusfy observada" vem das evidências REA (`EVIDENCIAS.md`). As ações da V2 usam apenas fontes públicas, licenciadas ou fornecidas pelo usuário; nenhum código, modelo, base ou API interna da Jusfy é reutilizado._

Legenda de situação: **EXECUTADO/TESTADO** · **IMPLEMENTADO/NÃO TESTADO** · **PARCIAL** · **BLOQUEADO** · **PLANEJADO**

| Funcionalidade | Jusfy observada | Nossa V1 (auditada) | Ação V2 | Situação V2 |
|---|---|---|---|---|
| **Descoberta por OAB** | Automática: "processos das suas OABs foram adicionados" (161 processos); fonte não observável | Inexistente (cadastro manual, CSV) | Varredura do **DJEN** pela OAB, dia a dia, com cobertura parcial declarada, revisão e importação | **EXECUTADO/TESTADO** (unitários e E2E com DJEN simulado; não testado contra a OAB real) |
| Várias OABs por conta | Sim ("Gerenciar minhas OABs") | 1 OAB por perfil | OABs adicionais no perfil, cada uma varrida | PLANEJADO |
| Monitoramento contínuo | "Monitorado" por processo, pausar, monitorar em lote | DataJud por processo (opt-in) | Monitor diário do DJEN que registra publicações e aponta processos novos | **EXECUTADO/TESTADO** (DJEN simulado) |
| Adição por CNJ | Vários CNJs de uma vez | Um por vez + CSV | Colar vários CNJs | PLANEJADO |
| Detalhe do processo | Mapa do caso, filtro andamentos/publicações, vincular cliente | Mapa do processo (linha do tempo), movimentações com origem, vínculo a cliente | Filtro por origem (andamento/publicação) | PLANEJADO |
| **Prazos** | Lista + calendário, criar prazo, filtros | Central de Prazos com cálculo CPC sugerido, confirmação, evidência, alertas | Pendência de conferência automática para movimentações relevantes; motor CPP/CLT/JEC | PARCIAL (sugestão por regras já existe; motor ampliado pendente) |
| **Consultas** | Catálogo pago (créditos), majoritariamente dados pessoais | CNPJ (BrasilAPI) no cadastro; índices BCB | Painel de consultas só com fontes públicas: CNPJ, índices, **câmbio PTAX** | PLANEJADO |
| **Calculadoras** | 8 categorias, cerca de 17 calculadoras, passos, histórico | Atualização monetária, juros, multa, honorários, prazo | Catálogo por categoria, histórico, trabalhista, penal (LEP), aluguel, Price/SAC com testes | PLANEJADO |
| **Petições** | Acervo grande (origem não verificada), busca, filtros, JusGPT | 5 modelos originais, DOCX/PDF | Biblioteca própria por área e tipo, favoritos, importação dos modelos do advogado | PLANEJADO |
| **Clientes / CRM** | Status (lead), documentos essenciais, responsável, filtros | Cadastro, arquivamento, histórico, processos vinculados | Funil de atendimento, checklist de documentos, responsável, filtros | PLANEJADO |
| **Jurisprudência** | Busca por tema e "pela sua peça" (iframe) | Inexistente | Busca em fontes oficiais com link e verificação; nunca gerar precedentes | PLANEJADO |
| **Assistente WhatsApp** | Página de venda (não ativo na conta) | Inexistente | Cloud API oficial + backend de webhooks + roteiros + Google Agenda | **BLOQUEADO** (depende de credenciais Meta/Google e hospedagem) |
| Google Agenda | — | Exportação .ics | OAuth oficial | BLOQUEADO (client ID próprio) |
| Segurança do executável | — | Fusíveis Electron no padrão (achado REA) | Endurecer fusíveis no build de distribuição | PLANEJADO |

## Prioridade de implementação (V2)
1. Descoberta por OAB (**feito**) → várias OABs → vários CNJs de uma vez.
2. Pendência automática de conferência de prazos a partir de publicações e movimentações.
3. Calculadoras (catálogo + trabalhista + penal) e painel de consultas públicas (câmbio).
4. CRM com funil; biblioteca de petições própria; jurisprudência oficial.
5. WhatsApp/Google Agenda quando houver credenciais (arquitetura e custos documentados antes).
