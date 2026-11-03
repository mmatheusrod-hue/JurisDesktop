# Juris Desktop V2 — plano SaaS multiescritórios (Fase 1: auditoria e decisões)

_Auditoria feita em 02–03/11/2026 sobre a branch `feature/v2-automacao-juridica` (commit `51f670f`) e o servidor `homeserver` (Ubuntu, 192.168.15.11). O servidor foi auditado pelo Desktop Commander, só com comandos de leitura: o SSH por chave não está configurado neste Windows e senhas não são pedidas nem digitadas._

## 1. O que foi auditado

| Item | Como | Resultado |
|---|---|---|
| Arquivos de estado, git, árvore `src/` | leitura local | V2 0.2.0 com 6 commits sobre a V1; os arquivos não commitados `docs/INTEGRACAO_AGENTES_UBUNTU.md` e `docs/PROMPT_MESTRE_SAAS_MULTI_ESCRITORIOS.md` foram preservados |
| Autenticação do app | código | não existe, por decisão da V1 ("sem login"); perfil OAB+UF local que não é credencial |
| Ponte interface ↔ processo principal | `src/preload`, `src/main/index.ts` | canal único `juris:call`, com origem do remetente verificada, `contextIsolation`, `sandbox` e sem Node na interface |
| Cofre de segredos do app | `services/secrets.ts` | DPAPI (`safeStorage`); a chave da IA nunca vai para a interface |
| Servidor: recursos | `nproc`, `free`, `df` | 4 threads, 15 GiB de RAM (10 GiB livres), 43 GB livres no disco |
| Servidor: contêineres | `docker ps` | 27 serviços. O sandbox jurídico `juris-orchestrator-sandbox` (python:3.12-alpine) escuta **somente em 127.0.0.1:8765** |
| Sandbox: endurecimento | `docker inspect`, `compose.yml` | `read_only`, `cap_drop: ALL`, `no-new-privileges`, `pids_limit 50`, 192 MiB, 0,5 CPU, usuário 1000, logs rotacionados. **Sem healthcheck de Docker** |
| Sandbox: API | `app/api.py` (122 linhas) | biblioteca padrão do Python; `GET /health`, `/v1/agentes`, `/v1/casos`, `POST /v1/casos`, `/v1/casos/:id/eventos`; aceita só referências `DEMO-` e exige consentimento |
| Sandbox: autenticação | `api.py` | **um único token Bearer compartilhado** (`JURIS_API_TOKEN` no `.env`, valor não lido), comparado com `hmac.compare_digest` |
| Sandbox: "gate humano" | `api.py` linhas 23–28 e 112 | **valida o `papel` enviado na própria requisição**: qualquer portador do token se declara "human" |
| Sandbox: dados | SQLite, somente leitura | tabelas `casos` e `eventos`, 0 registros |
| Ollama | `docker ps` | escuta em 127.0.0.1:11434 (não exposto) |
| Lavern (referência) | `LICENSE`, `git log` | Apache-2.0, `AnttiHero/lavern`, commit `526a3b8` (05/09/2026). Não executado. Reuso de texto exige atribuição e NOTICE; direito estrangeiro não se aplica automaticamente ao Brasil |
| Postgres no servidor | `docker ps` | `nextcloud-db-1` (Postgres 16) e `immich_postgres` (Postgres 14 + vetores) pertencem a outros sistemas e **não devem ser reutilizados para dados jurídicos** |

Observações do servidor que estão fora do escopo deste projeto e não foram alteradas: há painéis administrativos e serviços em `0.0.0.0` (Portainer 9443/8000, AdGuard 3000/8080, qBittorrent 8085, Open WebUI 3001, Nextcloud 8081, entre outros), além de Caddy em 80/443 e portas na interface Tailscale. Recomendação: revisar com o responsável se tudo isso precisa ficar visível na rede e **nunca** usar esse Caddy, Funnel ou NAT para o sandbox jurídico.

## 2. Matriz EXISTE / FALTA / QUEBRADO

| Capacidade | Estado | Detalhe |
|---|---|---|
| Login, cadastro e verificação de e-mail | **FALTA** | o app V1/V2 é local e sem login; o sandbox usa token único |
| Escritórios (tenants), vínculos (memberships) e papéis (RBAC) | **FALTA** | nenhum dos dois tem |
| `tenant_id` derivado da sessão (nunca do cliente) | **FALTA** | — |
| Gate humano com identidade validada no servidor | **QUEBRADO** (sandbox) | aceita `papel=human` vindo da requisição |
| Segredo do servidor | **QUEBRADO** para produção | token único em `.env`, servindo a todos |
| Isolamento de dados por escritório no desktop | **FALTA** | um único `juris.db` por instalação |
| Cofre local (DPAPI) | **EXISTE** | reutilizado para a sessão do desktop |
| IA BYOK Anthropic local | **EXISTE** | `services/ai.ts`, chave no DPAPI |
| OpenAI, ElevenLabs, Google OAuth, WhatsApp Cloud | **FALTA** | — |
| QR Code do WhatsApp (oficial da Meta) | **FALTA** | — |
| Auditoria de segurança (eventos) | **FALTA** | a "Auditoria da rotina" atual é de produtividade, não de segurança |
| Backups | **EXISTE** (desktop, por arquivo) | com um banco por escritório, o backup fica naturalmente separado |
| Contêiner endurecido | **EXISTE** (sandbox) | reaproveitar o padrão: read-only, cap_drop, limites e loopback |
| Healthcheck do contêiner | **FALTA** | — |
| Postgres dedicado com RLS | **FALTA** | será um contêiner próprio na Fase 5 |
| Fonte de dados DJEN, DataJud, BCB e BrasilAPI | **EXISTE** | inalterada |

## 3. Decisões técnicas (com justificativa)

1. **Control plane próprio em Node/TypeScript** (`server/control-plane`). É a mesma stack do app, zero módulos nativos e `node:sqlite` na Fase 2. O protótipo Python não é reaproveitado para autenticação, porque o modelo dele (token único e papel declarado) é justamente o que precisa ser substituído. Ele continua como sandbox de fluxo.
2. **Banco do control plane**:
   - Fase 2: SQLite, com `tenant_id NOT NULL` em toda tabela de escritório, índices compostos e um repositório que **só aceita o tenant da sessão**.
   - Fase 5: migração para **Postgres 16 dedicado com RLS** (`SET app.tenant_id` por transação), em contêiner próprio no Ubuntu e sem tocar nos bancos do Nextcloud ou do Immich.
   - Na Fase 2 o SQLite fica com o próprio processo, sem rede exposta.
3. **Desktop com um banco por escritório**:
   - Cada escritório tem `userData/tenants/<tenantId>/juris.db`, aberto **somente depois** que o servidor valida a sessão e o escritório escolhido.
   - Trocar de escritório fecha um arquivo e abre outro. Não existe consulta que cruze escritórios, e backup, exportação e logs ficam separados por construção.
   - Todo o código da V2 (prazos, DJEN, descoberta, documentos) roda sem alteração.
4. **Modo local preservado**. O modo da V1, sem login e com `userData/juris.db`, continua padrão para quem já usa o app. O "modo escritório" é escolhido explicitamente na primeira tela e, nele, nenhuma tela de dados abre sem login: o processo principal bloqueia todos os comandos fora `conta.*`.
5. **Sessão**:
   - Token opaco de 256 bits; o servidor guarda só o SHA-256.
   - Expira por inatividade (12 h) e por prazo absoluto (7 dias), com revogação no logout e na remoção do membro.
   - No desktop, o token fica no processo principal (memória + DPAPI) e **nunca vai para a interface**.
6. **Senhas e segundo fator**:
   - Senhas com `scrypt` e sal por usuário, mínimo de 10 caracteres.
   - Bloqueio progressivo após tentativas erradas.
   - TOTP (RFC 6238) opcional, que pode ser exigido pelo escritório.
7. **Segredos de integração** (chaves de IA, tokens Google):
   - Ficam no servidor com criptografia envelope AES-256-GCM.
   - Cada escritório tem uma chave derivada por HKDF-SHA256 da chave-mestra (`JURIS_CP_MASTER_KEY` ou arquivo local fora do Git).
   - A chave nunca volta ao cliente; ele vê só os 4 últimos caracteres. Também nunca vai para logs ou para a auditoria.
8. **Google**:
   - OAuth 2.0 Authorization Code + PKCE (S256), aberto no navegador do sistema.
   - `state` e `nonce` ficam guardados no servidor, ligados a escritório, usuário e validade de 10 min.
   - Os escopos são mínimos e incrementais: Agenda = `calendar.events`; Drive = `drive.file`.
   - O cliente OAuth é o do produto; cada escritório autoriza **a própria conta Google**.
9. **QR Code — somente o oficial da Meta, para o WhatsApp** (decisão do usuário em 03/11/2026, conforme `docs/WHATSAPP_QR_MULTI_TENANT_CRITERIOS_TESTE.md`):
   - O Google usa apenas OAuth 2.0 + PKCE no navegador; o pareamento por QR do Google foi **removido** (rotas, tabela e tela).
   - O WhatsApp de cada escritório é conectado pelo **cadastro incorporado (Embedded Signup) oficial da Meta**, aberto no navegador do sistema a partir de uma página do servidor.
   - Na coexistência com o app WhatsApp Business, o QR ou código é exibido **pela própria Meta**. O Juris Desktop não gera QR de WhatsApp, não usa WhatsApp Web e não reaproveita sessão.
   - Sem App ID, Configuration ID, segredo e token de webhook da Meta, o estado é "Aguardando configuração Meta", nunca "Conectado".

10. **IA por escritório**:
    - Claude e GPT são independentes; "usar ambos" define primário e revisor.
    - O envio ao segundo provedor exige consentimento explícito do escritório.
    - Orçamento mensal em R$ com alertas em 50%, 80% e 100%, e bloqueio no teto.
    - Sem chave conectada, aparece "modo demonstração", nunca "IA ativa".
    - Assinatura de chat (ChatGPT Plus, Claude Pro) **não** é API; não há login por sessão ou cookie.
11. **E-mail**: não há SMTP configurado. Na Fase 2, os códigos de verificação, convite e recuperação vão para uma **caixa de saída de desenvolvimento** (arquivo local do control plane). Isso é **simulado** e aparece assim na interface e neste documento.

## 4. Modelo de dados do control plane (migração `cp-v1`)

| Tabela | Escopo | Observação |
|---|---|---|
| `users` | global | e-mail único, `scrypt`, `email_verified_at`, `mfa_secret_enc`, `failed_logins`, `locked_until` |
| `email_codes` | global | código com hash, finalidade (`verify`/`reset`/`invite`), validade e tentativas |
| `sessions` | global → tenant ativo | `token_hash`, `active_tenant_id`, `expires_at`, `idle_expires_at`, `revoked_at` |
| `tenants` | — | nome, CNPJ, OAB/UF, aceite de termos e privacidade (versão e data), `exige_mfa` |
| `memberships` | tenant | `(tenant_id, user_id)` único, papel, `removed_at` |
| `invites` | tenant | código com hash, e-mail, papel e validade |
| `provider_connections` | tenant | provedor, `secret_enc`, final da chave, estado, último teste, conta e escopos (Google) |
| `oauth_states` | tenant + usuário | `state_hash`, `code_verifier_enc`, nonce, escopos e validade |
| ~~`pairings`~~ | — | removida na migração `cp-v2` (QR do Google saiu do produto) |
| `ai_settings` | tenant | primário, revisor, "usar ambos", consentimento do segundo provedor, orçamento em R$ |
| `usage_ledger` | tenant | provedor, tarefa, modelo, tokens e custo estimado em R$ |
| `audit_events` | tenant (ou global) | ator, ação, alvo, IP, resultado; **sem segredos** |
| `approvals` (Fase 4) | tenant | gate humano com identidade e papel validados no servidor |

As tabelas `clients`, `cases`, `leads`, `conversations`, `files`, `calendar_events` e `jobs` continuam **no banco do escritório, no desktop**. Elas sobem para o servidor só na Fase 4, quando o atendimento 24/7 exigir, sempre com `tenant_id` e RLS.

Desktop: **nenhuma migração de esquema**. Entram o arquivo `conta.json` (modo e endereço do servidor, sem segredo) e a pasta `tenants/<id>/`.

## 5. Fases

| Fase | Entrega | Estado |
|---|---|---|
| 1 | Auditoria, matriz e decisões (este documento) | **concluída** |
| 2 | Control plane: cadastro, verificação, login, MFA, sessões, escritórios, vínculos, papéis, convites e auditoria; desktop com modo escritório, login, escolha/criação de escritório e banco por escritório; testes entre escritórios | **primeira fatia implementada e testada** (seção 7). O e-mail ainda é simulado (sem SMTP) |
| 3 | Painel de Integrações: chaves Claude, OpenAI e ElevenLabs cifradas por escritório, com teste real quando houver chave; Google OAuth PKCE; WhatsApp oficial (Embedded Signup + webhook + simulador DEMO) | **primeira fatia implementada**. Testada com provedores e Google **simulados**; falta teste real com chaves e cliente OAuth do usuário |
| 4 | Filas com idempotência e DLQ, CRM e leads, atendimento, Agenda (free/busy e criação após confirmação), Drive (pastas por escritório e cliente), gates humanos e consumo de IA via servidor | planejada |
| 5 | Postgres + RLS dedicado no Ubuntu, API HTTPS própria com rate limit, escopos e segredos em cofre, healthchecks e quotas; nunca expor `:8765`; checklist LGPD/DPA, backup/restore | planejada |

## 6. Riscos e pendências que dependem de pessoas

- **Google**: o produto precisa de um projeto no Google Cloud com tela de consentimento. Agenda e Drive são escopos sensíveis: em produção exigem verificação do app pelo Google, e no modo teste o limite é de 100 usuários de teste. Para isso é preciso `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`, configurados no servidor e nunca no Git.
- **WhatsApp Cloud API**: exige Meta Business verificado, número e WABA por escritório, além de webhook HTTPS público. Isso fica para a Fase 5 e nunca vai pelo sandbox.
- **ElevenLabs, OpenAI e Anthropic**: cada escritório cria a própria chave no console oficial. Os testes de conexão são reais só quando houver chave informada pelo usuário.
- **SMTP** para e-mails reais (verificação, convite, recuperação): falta um provedor e as credenciais.
- **SSH por chave** para o Ubuntu: hoje o servidor só é acessível pelo Desktop Commander. O deploy da Fase 5 deve usar chave dedicada, sem senha em prompt.

## 7. Primeira fatia vertical: o que existe agora (03/11/2026)

### Arquivos
- **Servidor:** `src/server/app.ts` (rotas, autenticação, escritórios, integrações, PKCE e auditoria), `whatsapp.ts` (WhatsApp oficial, atendimento e funil), `tipos.ts`, `crypto.ts` (scrypt, cofre AES-GCM/HKDF, TOTP), `rbac.ts`, `cp-db.ts` (migrações `cp-v1` e `cp-v2`), `main.ts` (entrada que recusa sair do loopback).
- **Desktop:** `src/main/conta.ts` (sessão no processo principal e banco por escritório), `src/main/context.ts` (troca de banco), `src/main/index.ts` (bloqueio do IPC), `src/main/api.ts` (comandos `conta.*`, `equipe.*`, `integracoes.*`, `ia.*`, `consumo.*`, `escritorio.*`).
- **Interface:** `pages/Conta.tsx` (login, cadastro, verificação, recuperação, escolher/criar escritório, convite), `pages/Integracoes.tsx`, `pages/Equipe.tsx` (equipe, papéis, MFA, auditoria), `App.tsx` (portão de conta, escritório ativo sempre visível).
- **Testes:** `tests/unit/saas.test.ts` (15) e `tests/e2e/run-e2e.mjs` (T21–T24).

### Endpoints do control plane (`/v1`)
| Acesso | Rotas |
|---|---|
| Público | `GET /health` · `POST /auth/register`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/login`, `/auth/password-reset/request`, `/auth/password-reset/confirm` · `GET /oauth/google/callback` · `GET /whatsapp/cadastro/:id` (página do Embedded Signup) e `POST /whatsapp/cadastro/:id/concluir` · `GET`/`POST /webhooks/whatsapp` (verificação e assinatura) |
| Conta (sessão) | `POST /auth/logout` · `GET /me` · `POST /me/mfa/setup`, `/me/mfa/enable` · `POST /tenants` · `POST /session/tenant` · `POST /invites/accept` |
| Escritório ativo (tenant da sessão + permissão) | `GET`/`PATCH /tenant` · `GET /tenant/members`, `PATCH`/`DELETE /tenant/members/:userId` · `GET`/`POST /tenant/invites`, `DELETE /tenant/invites/:id` · `GET /tenant/integrations`, `PUT /tenant/integrations/:provider/key`, `POST /tenant/integrations/:provider/test`, `DELETE /tenant/integrations/:provider`, `POST /tenant/integrations/google/start` · `POST /tenant/integrations/elevenlabs/audio-teste` · `GET /tenant/whatsapp`, `POST /tenant/whatsapp/connect`, `/verify`, `DELETE /tenant/whatsapp`, `POST /tenant/whatsapp/simular`, `GET /tenant/whatsapp/conversas[/:id]`, `POST …/assumir`, `…/responder`, `GET /tenant/whatsapp/metricas` · `GET /tenant/leads[/:id]`, `POST /tenant/leads/:id/transicao`, `PATCH /tenant/leads/:id/checklist/:itemId` · `GET`/`PUT /tenant/ai-settings` · `GET /tenant/usage` · `GET /tenant/audit` |

### Status real
| Item | Status |
|---|---|
| Login, cadastro, verificação, recuperação, MFA, sessão, bloqueio | **EXECUTADO/TESTADO** (unitário + E2E). O e-mail é **simulado** (caixa de saída de desenvolvimento) |
| Escritórios, vínculos, papéis, convites, remoção imediata | **EXECUTADO/TESTADO** |
| Isolamento entre escritórios (servidor: 401/403/404; desktop: banco por escritório) | **EXECUTADO/TESTADO**: 401 em todas as rotas protegidas, 404 cruzado, 403 por papel |
| Chaves Claude/OpenAI/ElevenLabs cifradas, teste e revogação | **EXECUTADO/TESTADO com provedores simulados**; teste real pendente de chave do usuário |
| Google OAuth Authorization Code + PKCE | **IMPLEMENTADO/TESTADO com Google simulado**; real **BLOQUEADO** (falta cliente OAuth no Google Cloud) |
| WhatsApp oficial (Embedded Signup, webhook, envio) | **IMPLEMENTADO/TESTADO com a Meta simulada**; real **BLOQUEADO** (faltam o app da Meta, a WABA e o HTTPS público). Ver seção 8 |
| Atendimento com consentimento, simulador DEMO e funil com gates humanos | **EXECUTADO/TESTADO** |
| Consumo e orçamento de IA | **IMPLEMENTADO** (registro, alertas 50/80/100% e bloqueio testados); o proxy que registra o uso real é da Fase 4 |
| Postgres + RLS, HTTPS público, worker 24/7, filas, gates humanos | **PLANEJADO** (Fases 4–5) |

### Como reproduzir
```
npm run build
npm run control-plane        # sobe em http://127.0.0.1:8790 (dados em %APPDATA%\JurisDesktop-ControlPlane)
npm start                    # no app: "Usar conta de escritório" → Criar conta → código em caixa-saida-dev\emails.jsonl
npx vitest run tests/unit/saas.test.ts
node tests/e2e/run-e2e.mjs   # T21–T24 sobem um control plane próprio em porta aleatória
```
Para o Google real, defina no servidor `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`, com o redirect `http://127.0.0.1:8790/v1/oauth/google/callback` cadastrado no Google Cloud.

### Suposições registradas
- O cliente OAuth do Google é **do produto**; cada escritório autoriza a **própria** conta.
- Até existir o SMTP, o e-mail não sai do servidor. Em `JURIS_CP_AMBIENTE=producao`, o cadastro falha de forma explícita.
- O modo local da V1 continua disponível. No mesmo computador, quem tem acesso ao Windows também tem acesso ao banco do modo local. O modo escritório não exibe esse banco.

## 8. WhatsApp por escritório (decisão de 03/11/2026: o QR é do WhatsApp, e só o oficial da Meta)

**Como funciona:**
1. Em **WhatsApp e atendimento → Conexão do número**, o sócio escolhe o tipo de WhatsApp:
   - **Cloud API**: número na API oficial.
   - **Coexistência**: o app WhatsApp Business continua no celular, sujeito à elegibilidade da Meta.
   - **WhatsApp pessoal**: indisponível, porque não existe API oficial para ele.
2. Sem as credenciais Meta no servidor, o estado vai para "Aguardando configuração Meta" e a tela mostra as instruções. Nenhum token, URL ou QR é criado.
3. Com as credenciais, o servidor cria uma sessão de cadastro de uso único (15 min) e o app abre `/whatsapp/cadastro/:id` no navegador do sistema.
   - A página carrega o SDK oficial da Meta e chama o Embedded Signup.
   - Na coexistência, a Meta mostra o QR ou código dela.
4. O código de autorização volta ao servidor, que o troca pelo token usando o segredo do app (no servidor). A conexão só é dada como certa depois de chamadas oficiais:
   - o número pertence à WABA;
   - o app foi inscrito no webhook;
   - o número responde.
   Só então o estado fica **Ativo**, ou **Aguardando verificação**.
5. Estados: não conectado, aguardando configuração, aguardando autenticação, aguardando verificação, ativo, desconectado, autorização expirada e erro. Cada um vem com uma orientação recuperável. Número já usado por outro escritório é recusado.

**Webhook** (`/v1/webhooks/whatsapp`):
- handshake com `hub.verify_token`;
- assinatura `X-Hub-Signature-256` conferida em tempo constante;
- roteamento pelo `phone_number_id` de cada escritório; número desconhecido é descartado;
- idempotência pelo ID da mensagem;
- mensagens com mais de 7 dias ou no futuro são recusadas;
- métricas sem conteúdo.

**Atendimento:**
- O assistente só responde a quem escreveu primeiro.
- Ele se identifica como automação, pede consentimento (LGPD) antes de qualquer triagem e oferece **HUMANO** a qualquer momento.
- **SAIR** registra opt-out e bloqueia automação e respostas.
- Não dá parecer jurídico.
- Mensagens, nomes e números ficam cifrados por escritório.
- O envio real passa por uma fila com idempotência, 3 tentativas e DLQ, com limite por escritório, e só dentro da janela de 24 h da Meta.

**Simulador:** só aceita contatos `DEMO-`. Mostra "MODO DEMONSTRAÇÃO — NÃO CONECTADO AO WHATSAPP" e nunca chama a Meta.

**Funil:**
- Etapas: triagem → reunião (agenda **simulada** até o Google ser conectado) → contratação → conflito de interesses → checklist de documentos por área → conferência → minuta em revisão → aprovação → protocolo.
- Contratação, conferência, aprovação e protocolo são **decisões humanas** de advogado ou sócio. O papel vem da sessão validada; `papel`/`humano` no corpo da requisição é ignorado.
- O histórico registra quem decidiu e com qual papel.

**SDK da Meta e SRI:** a Meta não publica hash fixo do SDK, então não há `integrity`. A mitigação é uma CSP restrita a `connect.facebook.net`, com nonce, numa página que não contém nenhum token do Juris Desktop.

### Matriz dos casos de `docs/WHATSAPP_QR_MULTI_TENANT_CRITERIOS_TESTE.md`
| Caso | Status | Onde |
|---|---|---|
| 1. Login → escritório → WhatsApp "Não conectado" | **EXECUTADO/TESTADO** | unit + E2E T25 |
| 2. Sem credenciais Meta → "Aguardando configuração", sem token nem QR | **EXECUTADO/TESTADO** | unit + E2E T25 |
| 3. Embedded Signup com prova por chamada oficial | **TESTADO com a Meta simulada**; real **BLOQUEADO** (credenciais Meta) | unit |
| 4. Coexistência com QR/código da Meta | **IMPLEMENTADO** (`featureType` de coexistência); depende da Meta e da elegibilidade; **não testado** | — |
| 5. Isolamento A/B: webhook, mensagens, métricas, logs, chaves | **EXECUTADO/TESTADO** | unit + E2E T26 |
| 6. Mensagem DEMO gera lead só no escritório; duplicada não duplica | **EXECUTADO/TESTADO** | unit + E2E T25 |
| 7. Consentimento, passagem para humano, nada externo sem autorização | **EXECUTADO/TESTADO** | unit + E2E T25 |
| 8. Funil: agenda (simulada), contratação humana, checklist, minuta revisada | **EXECUTADO/TESTADO**. A minuta em si (DOCX/IA) é da Fase 4 | unit + E2E T26 |
| 9. Token revogado, número em uso, cancelamento, falha de envio e reconexão | **EXECUTADO/TESTADO com a Meta simulada** | unit |
| 10. Claude + GPT juntos; áudio de teste ElevenLabs autorizado | **EXECUTADO/TESTADO** (ElevenLabs simulada) | unit + E2E T23 |
| 11. Build, typecheck, unitários, E2E e telas | ver `docs/RESULTADOS_TESTES.md` | — |
| 12. `:8765` nunca publicado; nenhum token único reaproveitado | **MANTIDO**: o control plane recusa sair do loopback; o sandbox não foi alterado | — |

**Variáveis do servidor para o WhatsApp real:** `META_APP_ID`, `META_APP_SECRET`, `META_CONFIG_ID`, `META_WEBHOOK_VERIFY_TOKEN` e, opcional, `META_GRAPH_VERSION` (padrão `v23.0`; confira a versão vigente na Meta). Também é preciso o domínio HTTPS do servidor cadastrado no app da Meta.
