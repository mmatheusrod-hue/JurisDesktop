# Próximas tarefas (V2)

Concluído: V1 preservada; REA validado e Jusfy investigada (docs/REA); descoberta por OAB; monitor DJEN; build 0.2.0 testado.

| # | Prioridade | Objetivo | Arquivos | Critério de conclusão | Dependências | Testes | Estado |
|---|---|---|---|---|---|---|---|
| 1 | P0 | Varredura real pela OAB do usuário (DJEN de produção) e validação dos números encontrados | — | Usuário autoriza e confere a lista contra a Jusfy | Decisão do usuário | Execução real registrada | **concluído**: 365/365 dias, 118 processos, 15/15 recentes da Jusfy encontrados (docs/RESULTADOS_TESTES.md) |
| 2 | P0 | Várias OABs por perfil | store/core, Descoberta, Configurações | Cada OAB varrida e monitorada | — | unit + E2E | pendente |
| 3 | P0 | Pendência de conferência automática de prazos a partir de publicações e movimentações relevantes | store/conferencia, scheduler, Prazos | Pendência criada com fundamento e confiança; nunca vira prazo sem confirmação | — | unit + E2E (T20) | **concluído** no código (`a694487`); falta reconstruir o executável |
| 4 | P1 | Adicionar vários CNJs de uma vez | Processos | Colar lista e cadastrar com validação | — | E2E | pendente |
| 5 | P1 | Motor de prazos CPP/CLT/JEC/JEF e calendários por tribunal | shared/prazos | Regras parametrizadas com testes por rito | Fontes normativas | unit | pendente |
| 6 | P1 | Catálogo de calculadoras (trabalhista, penal/LEP, aluguel, Price/SAC) com histórico | shared/calculos, Calculadoras | Valores conhecidos em testes | — | unit + E2E | pendente |
| 7 | P1 | Painel de consultas públicas (CNPJ, índices, câmbio PTAX) com histórico | services, nova tela | Dados reais com fonte e data | — | E2E online | pendente |
| 8 | P1 | CRM com funil de atendimento e checklist de documentos | store/core, Clientes | Status persistidos e filtros | — | E2E | pendente |
| 9 | P2 | Biblioteca de petições própria (áreas e tipos), favoritos, importação | modelos, Documentos | Biblioteca original utilizável | — | E2E | pendente |
| 10 | P2 | Jurisprudência em fontes oficiais com verificação | services | Resultados reais com link oficial | Viabilidade por fonte | E2E online | pendente |
| 11 | P2 | Endurecer fusíveis do Electron no build de distribuição (achado REA) | electron-builder.yml | `inspect-electron-fuses` mostra fusíveis restritos | Build de teste separado para E2E | REA + E2E | pendente |
| 12 | Bloqueado | Assistente WhatsApp (Cloud API) + Google Agenda (OAuth) | backend separado | Sandbox oficial testado | Credenciais Meta/Google, hospedagem | Integração | **bloqueado** |
