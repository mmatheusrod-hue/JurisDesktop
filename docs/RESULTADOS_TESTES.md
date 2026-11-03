# Resultados dos testes — Juris Desktop 0.1.0

Ambiente: Windows 11 Home Single Language (10.0.26300), Node 24.20, Electron 45.2.1 (Node 24.22.1, SQLite 3.53.4). Data: 02/11/2026. Todos os testes usaram **dados fictícios** em pasta temporária isolada (`JURIS_DATA_DIR`), sem tocar dados reais.

## 1. Verificações estáticas e unitárias

| Verificação | Comando | Resultado |
|---|---|---|
| Checagem de tipos (TypeScript 7) | `npm run typecheck` | sem erros |
| Testes unitários | `npm test` | **45/45 aprovados** (regras de prazo e calendário, CNJ, cálculos, alertas, sugestões, CSV, ICS, validações, mascaramento de logs, auditoria, banco — CRUD, duplicidade, histórico, sincronização, documentos, backup/restauração — e conectores DataJud/BCB/DJEN com respostas simuladas e falhas de rede) |

Casos de prazo conferidos manualmente (calendário de 2026): 5 dias úteis a partir de 03/11 → 10/11; 15 dias úteis a partir de 09/11 atravessando 20/11 → 01/12; 5 dias úteis a partir de 15/12 com suspensão 20/12–20/01 → 22/01/2027; disponibilização no DJe em 19/11 (20/11 feriado) → publicação 23/11, vencimento 30/11; marco em sábado → dia do começo protraído para segunda.

## 2. Testes ponta a ponta no aplicativo real

Roteiro: `tests/e2e/run-e2e.mjs` (Playwright `_electron`), que abre o aplicativo, usa a interface como um usuário e confere o banco pela ponte IPC. Resultado bruto: `tests/e2e/resultado-exe.json` e `tests/e2e/resultado-dev.json`.

**Execução final contra o executável empacotado** `dist/win-unpacked/JurisDesktop.exe` (mesmo conteúdo do instalador), com consultas online: **17/17 aprovados** (02/11/2026, 20:14 UTC). A mesma bateria (15 cenários offline) também passou no Electron de desenvolvimento.

| # | Critério do projeto | Cenário | Resultado |
|---|---|---|---|
| T01 | Primeira execução e cadastro da OAB | Tela inicial só com Número e UF da OAB (sem senha); validação de campo obrigatório; abre o painel com estado vazio | ✔ |
| T02 | Reinicialização e persistência | Fecha e reabre o app: vai direto ao painel com OAB 123456/SP | ✔ |
| T03 | Cadastro e edição de clientes | CPF inválido rejeitado; cliente criado; telefone editado; histórico do cadastro | ✔ |
| T04 | Inclusão e consulta de processos | Dígito verificador inválido rejeitado; processo criado (TJSP identificado pelo número); busca; duplicidade bloqueada | ✔ |
| T05 | Central Inteligente de Prazos | Movimentação "sentença" sugere apelação e embargos; marcar como analisada | ✔ |
| T06 | Prazos judiciais | Cálculo sugerido (marco em feriado protraído; 15 dias úteis → 25/11/2026); salvo como não confirmado; duplicidade bloqueada; confirmação exige fonte; histórico | ✔ |
| T07 | Funcionamento dos alertas | Prazo vencendo hoje → notificação do Windows emitida + faixa crítica persistente; nova verificação não duplica; simulação do dia seguinte gera alerta de "vencido"; faixa some após "Ciente" | ✔ |
| T08 | Evidência de conclusão | Cumprimento sem evidência é recusado; com protocolo é registrado | ✔ |
| T09 | Tarefas (separadas de prazos) | Criar, editar prioridade, concluir; não aparece entre prazos | ✔ |
| T10 | Agenda | Compromisso aparece na visão mensal; semana/dia; exportação `.ics` válida | ✔ |
| T11 | Documentos | Importação de arquivo; modelo "Procuração" preenchido com cliente e OAB; PDF (`%PDF-`) e DOCX (`PK`) gerados e salvos | ✔ |
| T12 | Calculadoras | R$ 1.000,00 com índices 1%, 2%, −0,5% → R$ 1.025,05; recusa calcular com índice faltante | ✔ |
| T13 | Auditoria da rotina | Pendências priorizadas e relatório PDF | ✔ |
| T14 | Backup e restauração | Backup verificado (integrity_check); arquivo falso rejeitado; restauração devolve o estado anterior | ✔ |
| T15 | Operação sem internet / APIs indisponíveis | App iniciado com proxy inválido: DataJud e DJEN retornam "indisponível" com mensagem clara; cadastro local continua funcionando; processo marcado "Fonte indisponível" | ✔ |
| T16 | Integração real DataJud | Processo público 0021535-29.2019.4.01.3500 (TRF1): "Apelação Cível", 75 movimentações importadas (graus G1 e G2), fonte "CNJ / DataJud"; resposta em ~32 s | ✔ |
| T17 | Integração real Banco Central | 6 meses de IPCA (SGS 433) gravados com fonte e data | ✔ |
| — | Abertura do executável no Windows | `JurisDesktop.exe` (pasta `win-unpacked`) aberto em todos os cenários acima; `JurisDesktop-Portable-0.1.0.exe` aberto em teste de fumaça (janela "Juris Desktop", banco criado) | ✔ |

### 2.1 Instalação pelo `JurisDesktop-Setup-0.1.0.exe` (02/11/2026)

| Verificação | Resultado |
|---|---|
| Hash do instalador antes de executar | igual ao registrado (`3102232d…5268`) |
| Instalação silenciosa (`/S`, por usuário, sem pedir administrador) | código de saída 0 |
| Pasta de instalação | `C:\Users\Matheus\AppData\Local\Programs\JurisDesktop` com `JurisDesktop.exe`, `Uninstall JurisDesktop.exe` e `resources\THIRD_PARTY_LICENSES.txt` |
| Atalhos | Área de Trabalho e Menu Iniciar apontando para o executável instalado |
| Registro de desinstalação | "Juris Desktop 0.1.0" em Aplicativos instalados (HKCU) |
| Ícone do executável | logotipo próprio do Juris Desktop |
| Bateria E2E no app **instalado** (com DataJud e Banco Central reais) | **17/17 aprovados** |
| Abertura pelo atalho da Área de Trabalho | janela "Juris Desktop" em 0,6 s; banco criado |
| Pasta de dados real do usuário (`%APPDATA%\Juris Desktop`) | não utilizada pelos testes (dados de teste em pastas temporárias, apagadas ao final) |

## 3. Artefatos

| Arquivo | Tamanho | SHA-256 |
|---|---|---|
| `dist/JurisDesktop-Setup-0.1.0.exe` | 121,5 MB | `3102232d57618ec75f4c7bda199ae76e41241a48d658d812996209ac58555268` |
| `dist/JurisDesktop-Portable-0.1.0.exe` | 110,6 MB | `25dc6838f24bff3e5855e63acb77157ddc27f078da37c4a40e95221c407a7846` |

Capturas de tela da execução em `docs/telas/`.

## 4. O que não foi testado

- **Desinstalação**: não executada, pois o aplicativo foi mantido instalado a pedido do usuário. O desinstalador está configurado para preservar os dados (`deleteAppDataOnUninstall: false`).
- **Consulta real ao DJEN por OAB**: não executada para não consultar a OAB de uma pessoa real; o endpoint, os parâmetros e o formato foram testados pelo levantamento de APIs (`docs/MAPA_APIS.md`) e o conector tem testes com respostas simuladas e de indisponibilidade.
- **Assistente de IA**: não testado com chave real (exige conta e cobrança do usuário); validações de configuração/consentimento cobertas pela interface.
- **Exibição visual da notificação do Windows**: a emissão é verificada (registro interno do teste); a aparência do aviso na Central de Ações não é capturável no teste automatizado.
- **Executáveis sem assinatura digital**: o SmartScreen pode alertar na primeira execução.

---

# V2 — versão 0.2.0 (02/11/2026, branch `feature/v2-automacao-juridica`)

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **56/56**: os 45 da V1, mais monitor DJEN (5), descoberta pela OAB (5) e migração V1→V2 com dados (1) |
| E2E no executável `dist/win-unpacked/JurisDesktop.exe` 0.2.0, com consultas online | **19/19** |

Novos cenários E2E:

| # | Cenário | Resultado |
|---|---|---|
| T18 | Monitor diário do DJEN (servidor simulado): ativação pela tela, consulta pela OAB do perfil, descarte de comunicação de outra OAB, publicação registrada como movimentação relevante, alerta e notificação, sem duplicar na repetição | ✔ |
| T19 | Descoberta pela OAB (servidor simulado): varredura de 30 dias pela tela (1 consulta por dia, OAB do perfil), 2 processos distintos (1 novo, 1 já cadastrado), importação para Meus processos com origem DJEN e movimentações | ✔ |

Migração no executável real: a versão 0.2.0 foi aberta sobre uma **cópia** do banco do usuário (esquema v1). Resultado: esquema v2, `integrity_check = ok` e backup `pre-migracao-v1-para-v2-*.jdbackup` criado (esquema 1, íntegro). O banco do usuário só tinha configurações, sem perfil concluído. A preservação de dados ricos (perfil, cliente, processo, prazo) é coberta pelo teste unitário de migração.

| Artefato V2 | SHA-256 |
|---|---|
| `dist/JurisDesktop-Setup-0.2.0.exe` | `934daa95d41372969bdef81d3fc9c81dfe13ba4a16de19fb7dd5832f1bf74cc0` |
| `dist/JurisDesktop-Portable-0.2.0.exe` | `4c606f95758a1e346a1de4609bc257de64bd027a92f03c24fb9fea02a975a2ce` |

**Não testado na V2:** instalação do 0.2.0 sobre a V1 instalada (a V1 continua instalada e intacta).

## V2 — incremento: pendências de conferência (commit `a694487`)

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **57/57** (novo: intimação com disponibilização em 03/11/2026 e prazo expresso de 15 dias → vencimento sugerido 26/11/2026, considerando o feriado de 20/11) |
| E2E em modo de desenvolvimento (`out/`), sem os cenários online T16/T17 | **18/18** |

| # | Cenário | Resultado |
|---|---|---|
| T20 | Pendências de conferência: a intimação do DJEN simulado aparece na Central de Prazos com a sugestão "Manifestação · 15 dias úteis" contada da disponibilização, e o alerta diário "conferência" é gerado. Nenhum prazo é criado sozinho. "Revisar e criar prazo" abre o formulário pré-preenchido (marco = disponibilização no DJE); o prazo salvo tem o vencimento sugerido, fica "não confirmado" e a pendência sai da lista | ✔ |

Os executáveis 0.2.0 listados acima **não** contêm esse incremento: ainda não foram reconstruídos depois do commit `a694487`.

## V2 — varredura real pela OAB no DJEN de produção (02/11/2026, autorizada pelo usuário)

Ambiente: executável 0.2.0 (`dist/win-unpacked`), com dados isolados em `JurisDesktop-tools/varredura-real/dados-app`, fora do Git. Período: 03/11/2025 a 02/11/2026, uma consulta por dia, intervalo de 3,2 s e duração aproximada de 30 min.

| Métrica | Resultado |
|---|---|
| Dias consultados | **365/365 ok**, 0 falhas, nenhum bloqueio 429 sem recuperação |
| Comunicações da OAB no período | 555 |
| Processos distintos encontrados | **118** |
| Por tribunal | TJSP 91 · TRF3 14 · TRT15 12 · TST 1 |
| Por mês da última comunicação | 2026-10: 37 · 09: 17 · 08: 11 · 07: 14 · 06: 8 · 05: 9 · 04: 5 · 03: 5 · 02: 2 · 01: 4 · 2025-12: 3 · 11: 3 |
| Conferência com a Jusfy | os **15/15** processos recentes do painel da Jusfy (evidência REA `ev_020450f9…`) foram encontrados pela varredura |

Limites da comparação:
- A comparação cobre só os 15 processos recentes que o painel da Jusfy exibe, não a carteira inteira dela.
- Processos sem nenhuma comunicação no DJEN durante o período não aparecem; a cobertura do DJEN é parcial.
- Este relatório traz apenas contagens. Números de processo, partes e textos ficam somente no banco local de teste.

## SaaS multiescritórios: primeira fatia (03/11/2026)

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **72/72**: os 57 anteriores mais 15 do control plane (`tests/unit/saas.test.ts`) |
| E2E em modo de desenvolvimento | **22/22**, em duas execuções seguidas: T01–T20 do modo local seguem aprovados, mais T21–T24 do modo escritório |

Testes do control plane: o servidor é real e os provedores são **simulados**.
- RFC 6238 (TOTP).
- Cofre por escopo: um segredo cifrado para o escritório A não decifra no B.
- scrypt e RBAC.
- **401 em todas as rotas protegidas**, sem token e com token falso.
- 404 quando B tenta escolher o escritório A ou alterar ou remover membro, pareamento ou convite de A. O `tenantId` enviado no corpo é ignorado.
- Chave de IA sem texto puro no arquivo do banco e nunca devolvida. O teste de conexão diferencia chave válida e recusada; a revogação desliga o provedor e impede novo uso.
- Claude e GPT ativos juntos, com "usar ambos" que exige consentimento.
- Orçamento de R$ 100 com alertas em 50/80/100% e bloqueio, que afetam só o escritório A.
- Convite, papel assistente barrado (403) e membro removido perdendo o acesso na sessão já aberta.
- QR: o QR do A não serve para B, expira em 5 min e é de uso único.
- PKCE S256: `state` de uso único, verificador errado recusado, tokens cifrados e revogação enviada ao Google simulado.
- Sessão: logout, expiração por inatividade, bloqueio após 5 erros e redefinição de senha encerrando as sessões.
- MFA obrigatório por escritório.
- Auditoria sem senha, token ou chave.

| # | Cenário E2E (app Electron real + control plane real em 127.0.0.1) | Resultado |
|---|---|---|
| T21 | Modo escritório: `clients.list`, `profile.get`, `processes.list` e `app.info` recusados sem login (`NAO_AUTENTICADO`); cadastro, código do e-mail (caixa simulada) e criação do escritório A pela tela; perfil OAB criado a partir do escritório | ✔ |
| T22 | Saída bloqueia os dados; B não consegue escolher A (`ESCRITORIO_NAO_ENCONTRADO`); cliente do A não aparece no B; bancos separados em `tenants/<id>/juris.db`; nenhum token em localStorage, sessionStorage, cookies ou no estado da interface | ✔ |
| T23 | Integrações: chave Claude salva (só os 4 últimos dígitos visíveis) e confirmada no provedor simulado; GPT recusado sem chave; Google indisponível sem cliente OAuth; QR com aviso de 127.0.0.1; WhatsApp "Aguardando configuração Meta"; a revogação desliga o Claude | ✔ |
| T24 | Reabrir o app retoma a sessão (cofre do Windows); "Trocar escritório" e "Sair" bloqueiam os dados; senha errada recusada | ✔ |

**Não testado com serviços reais:**
- Google: falta o cliente OAuth do produto.
- Anthropic, OpenAI e ElevenLabs: faltam as chaves do escritório.
- E-mail: falta SMTP.
- WhatsApp Cloud API: faltam a conta Meta e a WABA.

O executável 0.2.0 **não** contém esta fatia e ainda não foi reconstruído.

## WhatsApp oficial por escritório + atendimento + funil (03/11/2026)

Decisão do usuário: o QR é do WhatsApp, e só o oficial da Meta. O pareamento por QR do Google foi removido.

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **82/82**: 57 da V2, 15 do control plane e 10 do WhatsApp (`tests/unit/whatsapp.test.ts`, com a Meta e a ElevenLabs **simuladas**) |
| E2E em modo de desenvolvimento | **24/24** na primeira execução: T01–T20 (modo local), T21–T24 (conta e escritórios), T25 (WhatsApp) e T26 (funil e isolamento) |

| # | Cenário E2E | Resultado |
|---|---|---|
| T23 | Integrações: Google sem nenhum QR (só OAuth) e cartão do WhatsApp levando à aba própria | ✔ |
| T25 | WhatsApp: "Não conectado" → "Conectar número" → "Aguardando configuração Meta" com instruções e **sem QR**; "WhatsApp pessoal" indisponível; simulador DEMO com aviso de automação e consentimento antes da triagem; lead "Previdenciário" criado; ID repetido não duplica; HUMANO pausa; SAIR bloqueia automação e resposta humana; número real recusado no simulador | ✔ |
| T26 | Funil: agendamento marcado como SIMULADO (Google não conectado); contratação, conferência, aprovação e protocolo registrados como decisões humanas do sócio; checklist incompleto bloqueia a conferência; o escritório A não vê nem abre conversa ou lead do B e o estado do WhatsApp é separado | ✔ |

Testes unitários do WhatsApp (Graph API simulada):
- **Sem Meta:** estado "aguardando configuração" sem URL, token ou QR; webhook 503.
- **Embedded Signup:**
  - página com CSP restrita ao SDK oficial e sem o segredo do app;
  - sessão de uso único;
  - troca do código no servidor e prova da conexão por chamadas oficiais;
  - token cifrado no banco.
- **Número em uso** por outro escritório → 409. Cadastro cancelado não conecta.
- **Webhook:**
  - handshake;
  - assinatura inválida ou ausente → 401;
  - roteamento pelo número; número desconhecido descartado;
  - reentrega não duplica; mensagem de 8 dias atrás recusada.
- **Envio:** só com número ativo e dentro da janela de 24 h. Uma falha temporária gera 3 tentativas e depois vai para a DLQ. Resposta humana fora da janela é bloqueada.
- **Token revogado** → "Autorização expirada" com orientação, recuperável ao reverificar.
- **Atendimento:** consentimento, HUMANO, SAIR e opt-out; o modo demonstração faz zero chamadas à Meta; mensagens cifradas no banco.
- **Funil:** o assistente que declara `papel: socio` no corpo recebe 403. Checklist, histórico com identidade e papel.
- **ElevenLabs:** áudio de teste só com consentimento.
- **Auditoria e métricas** sem conteúdo, token ou segredo.

**Não testado com serviços reais:**
- Meta: faltam app, WABA e HTTPS público.
- Coexistência: depende da Meta.
- Google, Anthropic, OpenAI, ElevenLabs e SMTP: faltam as credenciais.

Executável ainda não reconstruído com esta fatia.

## Resumo organizado das intimações (03/11/2026)

O texto longo da intimação vira uma leitura organizada. Ela é feita por **regras** (sem IA e sem internet), com explicação por IA opcional.

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **89/89**, sendo 7 novos em `tests/unit/resumo.test.ts` com intimações **fictícias** |
| E2E em modo de desenvolvimento | **25/25**, com o novo T27 |

Testes unitários:
- **Decisão longa de perícia (JEF):** a regra identifica:
  - o tipo "Decisão" e a perícia médica;
  - 6 quesitos e os honorários periciais com a especialidade de cada valor;
  - o prazo comum de 10 dias para "as partes" apresentarem quesitos e indicarem assistentes, que **começa a contar desta intimação**;
  - o prazo de 15 dias úteis para se manifestar sobre os laudos, que **ainda não começou** porque depende da apresentação dos laudos;
  - a volta dos autos para deliberação, a assinatura e os fundamentos (Lei nº 10.259/2001, arts. 25 e 28, Resolução n. 305/2014 do CJF);
  - o aviso de Juizado Especial.
- **Sentença:** resultado, valor da condenação e lembrete de recurso.
- **Audiência:** data e hora.
- **Destinatários:** "a parte autora" e "a parte ré"; contagem em dias corridos.
- **Sem prazo expresso:** lembrete do CPC, art. 218, §3º.
- **Divisão de frases** sem quebrar em "art.", "n." ou milhares.
- **Regressão:** publicação com a fonte "DJEN (comunicaapi.pje.jus.br)" usa a disponibilização como marco. Exemplo: disponibilizada em 03/11/2026 → vencimento sugerido em 26/11/2026, com o feriado de 20/11.

| # | Cenário E2E | Resultado |
|---|---|---|
| T27 | O resumo pela API traz os prazos com vencimento sugerido só para o que já corre. Na tela, a intimação do DJEN mostra "Em resumo" e "O que você precisa fazer", com destinatário, vencimento sugerido e "começa a contar desta intimação". "Revisar e criar este prazo" abre o formulário com o marco de disponibilização. "Resumir texto colado" organiza uma decisão longa com quesitos, assinatura e um prazo condicionado | ✔ |

**Erro encontrado e corrigido:** nas publicações do DJEN, o campo `fonte` vem como "DJEN (comunicaapi.pje.jus.br)". A primeira versão do resumo esperava "djen" e teria contado o prazo sem a regra da publicação. A detecção agora usa `/djen/i`.

**Não testado:** "Explicar com IA" com provedor real; exige chave e consentimento.

## Importar pasta do escritório (03/11/2026)

O app lê a pasta de trabalho (ex.: "Serviços") **somente para leitura** e propõe clientes, áreas, processos (números CNJ achados nos arquivos) e modelos (.docx). O usuário revisa e só entra o que marcar. Os arquivos não são copiados: o cliente guarda só a referência à pasta, com o botão "Abrir pasta".

| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários | **94/94**, sendo 5 novos em `tests/unit/importacao.test.ts` com pasta **fictícia** |
| E2E em modo de desenvolvimento | **26/26**, com o novo T28 |

Os testes unitários cobrem:
- **Leitores:** ZIP (comprimido e armazenado), DOCX, XLSX, PDF com fluxo compactado e CNJ com dígito conferido.
- **PDF hostil:** 3 MB de "[(" sem fechar, imagem e fonte. Termina em menos de 5 s.
- **Nomes de pasta reais típicos:** "- Feito", "RT", "Aposentadoria X", "X-aposentadoria", "(FLAGRANTEADO)", "x Empresa", "Processo Nome", "nome + banco", "MPF", "menor".
- **Análise:** atalhos ignorados, número dentro do PDF compactado, planilha casada pelo número do processo, cliente só na planilha, número de jurisprudência citado em três pastas desmarcado, MPF desmarcado.
- **Importação:** só o que foi marcado, sem duplicar na segunda vez, e **pasta de origem idêntica** antes e depois (lista, tamanhos e datas).

| # | Cenário E2E | Resultado |
|---|---|---|
| T28 | Pela tela: analisar uma pasta fictícia; preencher o nome do cliente "Ação Banco Teste SA"; pasta do MPF desmarcada; importar. Resultado: 3 clientes, 2 processos do cliente, precedente citado fora; pasta vinculada; origem intacta | ✔ |

**Pasta real "Serviços Matheus"** (análise de teste, só leitura, só contagens):
- **Volume:** 3.828 arquivos (3,9 GB) em **16 s**; 67 atalhos ignorados.
- **Clientes:** 63 pastas de cliente; 51 sugeridos; 11 sem nome identificável, a preencher na revisão (são nomes de empresa ou de ação); 1 pasta do MPF fora por padrão.
- **Processos:** 120 números pré-marcados como processo do cliente, em 37 clientes; 1.035 números citados ficam desmarcados.
- **Planilha `Clientes.xlsx`:** 26 das 30 linhas ligadas às pastas.
- **Modelos:** 18 `.docx` importáveis.
- **Integridade:** a pasta ficou idêntica.
- A importação real ainda **não** foi feita: depende da revisão do usuário na tela.

**Erros encontrados e corrigidos nesta etapa:**
1. A leitura de PDF por expressão regular estourava a pilha e ficava minutos em arquivos com imagens e fontes. O texto era perdido sem aviso. A nova leitura é linear e pula fluxos que não são texto: de 333 s para 16 s na pasta real, e 96 PDFs a mais com texto lido.
2. Com o primeiro critério, 1.161 números seriam pré-marcados, porque petições citam muita jurisprudência. Agora a pré-marcação usa planilha, nome de arquivo e frequência relativa na pasta: 120 números.
3. Linhas repetidas na planilha, de um cliente com vários processos, eram descartadas. Agora somam.
4. "MPF" era sugerido como nome do cliente na pasta do MPF.

## Colar lista de processos (03/11/2026)

Lê listas copiadas da tela pelo próprio advogado: painel do PJe (TRF), consulta por OAB do e-SAJ, tabela do eproc e PJe-JT de 1º e 2º grau. Nenhum sistema do tribunal é acessado.

| Suite | Resultado |
|---|---|
| Unitários | **101/101**, sendo 7 novos em `tests/unit/listaProcessos.test.ts` com listas fictícias nos 5 formatos |
| E2E em modo de desenvolvimento | **27/27**, com o novo T29: colar, revisar o cliente, cadastrar, audiência na agenda e colar de novo sem duplicar |

**Lista real do usuário (só contagens):**
- **Leitura:** 70 processos lidos por inteiro (13 PJe/TRF3, 25 e-SAJ, 21 eproc, 11 PJe-JT); nenhum número inválido; todos com classe e órgão.
- **Cadastro** no banco do Juris Desktop instalado (`%APPDATA%\Juris Desktop\juris.db`), em 03/11/2026, com a mesma rotina do app:
  - 70 processos;
  - 33 clientes, 11 deles com mais de um processo;
  - 3 audiências futuras na agenda;
  - 26 processos sem cliente: 25 do e-SAJ, cuja lista não traz partes, e 1 em que as duas partes são empresas;
  - 0 erros.
- **Cópias de segurança antes da gravação:**
  - manual: `JurisDesktop-backups\antes-lista-processos-<data>`;
  - automática da migração: `backups\pre-migracao-v1-para-v3-*.jdbackup`.
- **Compatibilidade:** a versão 1 instalada (0.1.0) abriu uma **cópia** do banco já migrado e mostrou 70 processos e 33 clientes.
- **Arquivos temporários** com os dados foram apagados.

# V2 — versão 0.3.0 (03/11/2026, branch `feature/v2-automacao-juridica`)

Executáveis reconstruídos com tudo o que está no código: pendências de conferência, SaaS multiescritórios, WhatsApp oficial, resumo da intimação, importar pasta e colar lista. A versão foi elevada de 0.2.0 para 0.3.0, e os arquivos da 0.2.0 continuam em `dist/`.

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| Unitários | **101/101** |
| `npm run dist` (instalador NSIS e portátil) | sem avisos nem erros; sem certificado de assinatura (o Windows pode exibir o SmartScreen) |
| E2E no executável `dist/win-unpacked/JurisDesktop.exe` 0.3.0, com dados fictícios em pasta isolada | **27/27** (T01–T15, T18–T20, T27–T29 no modo local; T21–T26 no modo escritório) |
| Executável 0.3.0 sobre uma **cópia** do banco real do usuário | versão 0.3.0, esquema v3 sem migração, 70 processos e 33 clientes, `integrity_check = ok`; painel e menu "Importar pasta" exibidos; cópia apagada em seguida |

| Arquivo | SHA-256 |
|---|---|
| `dist/JurisDesktop-Setup-0.3.0.exe` | `75efd4b4efade8f18944f2cc395af4411a09de66eebf8753c0b57c17298b4954` |
| `dist/JurisDesktop-Portable-0.3.0.exe` | `549aa0feca685330384427461bb335fa75d21fb0ffbe4a31901192dc335cf055` |

**Não executado:** instalação do 0.3.0 sobre a V1 instalada. O instalador usa o mesmo `appId` da V1, por isso **substitui** a V1 instalada quando é executado. A decisão de instalar fica com o usuário. Os dados não são apagados (`deleteAppDataOnUninstall: false`), e o banco do usuário já está no esquema v3 com backups. A versão portátil roda sem instalar e usa os mesmos dados.

# V2 — versão 0.4.0 (03/11/2026): intimações por e-mail e WhatsApp no modo local

**Intimações por e-mail:** cada advogado cadastra o próprio e-mail, e o app lê só os avisos de tribunais, sem alterar a caixa. Detalhes em `docs/EMAIL_INTIMACOES.md`.

**WhatsApp e agentes no modo local:** a tela mostra onde fica o QR **oficial** da Meta e os 5 passos que faltam. O app não gera QR.

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | sem erros |
| Unitários | **111/111**, sendo 10 novos em `tests/unit/email.test.ts` |
| E2E no Electron de desenvolvimento | **29/29** (novos: T30 e-mail, T31 WhatsApp local) |
| E2E no executável `dist/win-unpacked/JurisDesktop.exe` 0.4.0 | **29/29** |
| Executável 0.4.0 sobre uma **cópia** do banco real | esquema v3 → v4 com backup automático pre-migracao-v3-para-v4; 70 processos e 33 clientes preservados; integrity_check ok; cópia apagada |

**O que os testes de e-mail provam** (servidor IMAP falso em 127.0.0.1, e-mails fictícios):
- **Caixa só lida:** aberta com `EXAMINE`, sem nenhum comando de alteração (`SELECT`, `STORE`, `EXPUNGE`, `MOVE`, `COPY`, `APPEND`, `DELETE`).
- **Só tribunais:** o corpo é baixado apenas dos remetentes da lista; e-mail de cliente e aviso fora do período nunca são baixados.
- **Senha protegida:** cifrada pelo cofre do Windows (DPAPI), fora da interface e fora dos comandos registrados. Senha errada é recusada sem aparecer na mensagem.
- **Separação por processo:** um resumo diário com 2 processos vira 2 publicações, cada uma com o seu trecho. Número com dígito verificador errado é ignorado.
- **Leitura completa:** PDF anexo e e-mail encaminhado também são lidos.
- **Processo cadastrado:** gera movimentação "Aviso por e-mail" e pendência de conferência de 15 dias úteis, contada da data do e-mail, com aviso para conferir a data oficial.
- **Sem duplicar:** a segunda verificação não baixa nem duplica nada; um e-mail novo entra.
- **Separação entre advogados:** cada um vê só os seus e-mails.
- **Conexão:** sem TLS é recusada fora do 127.0.0.1; servidor sem AUTH=PLAIN usa LOGIN com aspas escapadas.

| Arquivo | SHA-256 |
|---|---|
| `dist/JurisDesktop-Setup-0.4.0.exe` | `ec454e5c6ddc77312575c83ea74697acb1fbd03a18a5c8b70b508765aa88fd9d` |
| `dist/JurisDesktop-Portable-0.4.0.exe` | `ba741e2501408a523d76b188028c90176148487ab1b613bb28fea2cfb80fa5ae` |

**Não testado com servidor real:** leitura de uma caixa de e-mail real. Depende de o usuário cadastrar o e-mail e a senha de app na tela; a senha nunca passa pelo chat.
