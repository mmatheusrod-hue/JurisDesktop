# Próximas tarefas (V2)

Concluído: V1 preservada; REA validado e Jusfy investigada (docs/REA); descoberta por OAB; monitor DJEN; build 0.2.0 testado; build 0.3.0 com tudo testado (27/27 E2E no .exe).

| # | Prioridade | Objetivo | Arquivos | Critério de conclusão | Dependências | Testes | Estado |
|---|---|---|---|---|---|---|---|
| 1 | P0 | Varredura real pela OAB do usuário (DJEN de produção) e validação dos números encontrados | — | Usuário autoriza e confere a lista contra a Jusfy | Decisão do usuário | Execução real registrada | **concluído**: 365/365 dias, 118 processos, 15/15 recentes da Jusfy encontrados (docs/RESULTADOS_TESTES.md) |
| 2 | P0 | Várias OABs por perfil | store/core, Descoberta, Configurações | Cada OAB varrida e monitorada | — | unit + E2E | pendente |
| 3 | P0 | Pendência de conferência automática de prazos a partir de publicações e movimentações relevantes | store/conferencia, scheduler, Prazos | Pendência criada com fundamento e confiança; nunca vira prazo sem confirmação | — | unit + E2E (T20) | **concluído** (`a694487`), incluído no executável 0.3.0 |
| 4 | P1 | Adicionar vários CNJs de uma vez | Processos | Colar lista e cadastrar com validação | — | E2E | **concluído** em 03/11/2026 (PJe, e-SAJ, eproc, PJe-JT; 70 processos reais cadastrados) |
| 5 | P1 | Motor de prazos CPP/CLT/JEC/JEF e calendários por tribunal | shared/prazos | Regras parametrizadas com testes por rito | Fontes normativas | unit | pendente |
| 6 | P1 | Catálogo de calculadoras (trabalhista, penal/LEP, aluguel, Price/SAC) com histórico | shared/calculos, Calculadoras | Valores conhecidos em testes | — | unit + E2E | pendente |
| 7 | P1 | Painel de consultas públicas (CNPJ, índices, câmbio PTAX) com histórico | services, nova tela | Dados reais com fonte e data | — | E2E online | pendente |
| 8 | P1 | CRM com funil de atendimento e checklist de documentos | store/core, Clientes | Status persistidos e filtros | — | E2E | pendente |
| 9 | P2 | Biblioteca de petições própria (áreas e tipos), favoritos, importação | modelos, Documentos | Biblioteca original utilizável | — | E2E | pendente |
| 10 | P2 | Jurisprudência em fontes oficiais com verificação | services | Resultados reais com link oficial | Viabilidade por fonte | E2E online | pendente |
| 11 | P2 | Endurecer fusíveis do Electron no build de distribuição (achado REA) | electron-builder.yml | `inspect-electron-fuses` mostra fusíveis restritos | Build de teste separado para E2E | REA + E2E | pendente |
| 12 | Bloqueado | Assistente WhatsApp (Cloud API) + Google Agenda (OAuth) | backend separado | Sandbox oficial testado | Credenciais Meta/Google, hospedagem | Integração | **bloqueado** |

## SaaS multiescritórios (docs/SAAS_MULTI_TENANT_PLANO.md)

| # | Prioridade | Objetivo | Estado |
|---|---|---|---|
| S1 | P0 | QR para o WhatsApp (Embedded Signup oficial) em vez do Google | **concluído** em 03/11/2026: QR do Google removido; WhatsApp oficial, atendimento, simulador DEMO e funil implementados (82 unitários, 24 E2E) |
| S2 | P0 | Teste real do Google: cliente OAuth do produto no Google Cloud | bloqueado (credencial) |
| S3 | P0 | Teste real das chaves Claude, OpenAI e ElevenLabs com chaves do escritório | bloqueado (credencial) |
| S4 | P1 | SMTP para verificação, convite e recuperação | bloqueado (provedor) |
| S5 | P1 | Fase 4: proxy de IA no servidor com registro de consumo, filas idempotentes, CRM/leads, Agenda (free/busy), Drive por escritório e gates humanos com identidade validada | planejado |
| S6 | P1 | Fase 5: Postgres + RLS dedicado no Ubuntu, API HTTPS própria, healthchecks e SSH por chave; nunca expor `:8765` | planejado |
| S8 | P0 | Teste real do WhatsApp: app Meta (App ID, Configuration ID, segredo, token do webhook), WABA e HTTPS público com o domínio cadastrado na Meta | bloqueado (credencial + Fase 5) |
| S7 | P2 | Reconstruir o executável com a fatia SaaS e testar E2E no .exe | **concluído** em 03/11/2026 (0.3.0, 27/27) |

## Pedidos do usuário em fila (02/11/2026)
- ~~Resumo organizado e explicativo das intimações~~ — **concluído** em 03/11/2026 (regras + IA opcional; 89 unitários, 25 E2E).
- ~~Importar a pasta "Serviços Matheus"~~ — **implementado** em 03/11/2026 (análise de teste na pasta real: 63 clientes, 120 processos pré-marcados, 26/30 linhas da planilha, 18 modelos, em 16 s, origem intacta). **Falta o usuário revisar e confirmar a importação na tela.**
- Calculadoras próprias equivalentes ao catálogo observado: previdenciária, divórcio/partilha, INSS restituição, progressão de regime, dosimetria, atualização simples e completa, revisional bancária (taxa média do BACEN), superendividamento, RMC/RCC, PASEP, trabalhista, FGTS, pensão e aluguel.
- REA: registrar os campos e resultados de cada calculadora da Jusfy enquanto a assinatura estiver ativa (especificação funcional, sem copiar conteúdo).
- Conector Jusbrasil com a chave do usuário (precisa da documentação do produto contratado).
- **Fora de escopo, por decisão registrada:** copiar em massa o banco de modelos ou as APIs internas da Jusfy.

## Pendências de revisão do usuário (03/11/2026)
- Vincular cliente aos 26 processos sem cliente: 25 do e-SAJ (a lista não traz partes) e 1 com duas empresas.
- Conferir os clientes sugeridos onde o escritório pode estar no polo passivo; hoje só a ação penal do MPF está nesse polo.
- Revisar e importar a pasta "Serviços Matheus" na tela "Importar pasta". Ela reaproveita os clientes de mesmo nome, sem duplicar.
- Decidir quando instalar o 0.4.0 (substitui a V1 instalada; os dados e backups ficam). A versão portátil 0.4.0 pode ser usada antes.
- Cadastrar o e-mail de intimações em Publicações → "Intimações por e-mail". No Gmail, com senha de app.
- WhatsApp com agentes, que depende do usuário:
  - número no app WhatsApp Business;
  - conta Meta Business;
  - app na Meta com Embedded Signup (informar App ID e ID de configuração, nunca o App Secret no chat);
  - decisão sobre o servidor HTTPS público para os webhooks.

## Próximas tarefas técnicas (03/11/2026)
- Login Microsoft (OAuth) para Outlook/Hotmail/Microsoft 365 no e-mail de intimações. Exige registrar um app no Azure.
- Login Google (OAuth) como alternativa à senha de app do Gmail.
