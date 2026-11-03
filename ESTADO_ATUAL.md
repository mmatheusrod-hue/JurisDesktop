# Estado atual — Juris Desktop

_Atualizado em 03/11/2026 (V2 em andamento + SaaS multiescritórios; executável 0.4.0 com intimações por e-mail)._

## 1. Versões
| Versão | Onde | Situação |
|---|---|---|
| V1 0.1.0 | tag `v0.1.0`; executáveis em `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-releases\v0.1.0\`; instalada no PC | Preservada, sem alterações |
| V2 0.2.0 | branch `feature/v2-automacao-juridica`; `dist/JurisDesktop-Setup-0.2.0.exe` e `dist/JurisDesktop-Portable-0.2.0.exe` | Testada (19/19 E2E no executável); **não instalada** sobre a V1; superada pela 0.3.0 |
| V2 0.3.0 | branch `feature/v2-automacao-juridica`; `dist/JurisDesktop-Setup-0.3.0.exe` e `dist/JurisDesktop-Portable-0.3.0.exe` | Testada (27/27 E2E no executável; abre a cópia do banco real com 70 processos); **não instalada**: o instalador substitui a V1, e a decisão é do usuário; portátil em uso pelo usuário; superada pela 0.4.0 |
| V2 0.4.0 | branch `feature/v2-automacao-juridica`; `dist/JurisDesktop-Setup-0.4.0.exe` e `dist/JurisDesktop-Portable-0.4.0.exe`; portátil em `JurisDesktop-releases\v0.4.0\` | Testada (29/29 E2E no executável). Banco v4 (só tabelas novas; a V1 continua abrindo). **Não instalada** |

## 2. Implementado e testado na V2
- **Descoberta de processos pela OAB:**
  - varredura do DJEN dia a dia (30 dias a 12 meses), respeitando 20 req/min, com espera após 429, cancelamento e retomada;
  - deduplicação, reconhecimento de processos já cadastrados, revisão, importação com as comunicações virando movimentações, e lista de ignorados;
  - tela de sincronização com fontes declaradas e cobertura parcial explícita.
- **Monitoramento diário do DJEN (opcional):** publicações novas são registradas e vinculadas aos processos, com alerta e notificação; processos novos vão para revisão.
- **Pendências de conferência de prazos** (no código, commit `a694487`; ainda fora do executável 0.2.0): intimações e movimentações relevantes ainda não analisadas aparecem na Central de Prazos, com sugestão por regra (sem IA), fundamento, confiança e vencimento **sugerido** (contado da disponibilização no DJEN). Há também um alerta diário. Nada vira prazo sem revisão humana.
- **Resumo organizado das intimações** (regras, sem IA), em quatro lugares:
  - no modal da publicação;
  - em "Resumir texto colado";
  - nas pendências de conferência (manchete + "Ver resumo");
  - nas movimentações longas do processo.
  Mostra "Em resumo", "O que você precisa fazer" (prazos com destinatário, quem age, vencimento sugerido e se já começou), valores, datas, quesitos, quem assinou, fundamentos e o texto integral em parágrafos com destaques. "Explicar com IA" é opcional.
- **Importar pasta do escritório** (menu "Importar pasta" e botão em Clientes):
  - leitura somente leitura da pasta de trabalho;
  - proposta de clientes por pasta, área, assunto, situação e parte contrária;
  - processos pelos números CNJ, com motivo e pré-marcação só dos prováveis processos do cliente;
  - planilha de clientes e modelos .docx; MPF fora por padrão.
  Revisão antes de cadastrar, sem duplicar. O cliente guarda a referência da pasta ("Abrir pasta"). Migração v3 aditiva (`clients.pasta`, `importacoes`).
- **Intimações por e-mail** (Publicações → "Intimações por e-mail"):
  - cada advogado cadastra o próprio e-mail; o servidor é sugerido pelo domínio ou pelo MX;
  - lê só os remetentes da lista (`jus.br` e serviços de recorte), em modo somente leitura e com conexão cifrada;
  - a senha fica cifrada pelo Windows;
  - cada aviso vira publicação com resumo e pendência de prazo;
  - verificação automática a cada 15 minutos. Ver `docs/EMAIL_INTIMACOES.md`.
- **WhatsApp e agentes no modo local:** a tela mostra onde fica o QR oficial da Meta e os passos que faltam (WhatsApp Business, Meta Business, app da Meta, servidor HTTPS). O app não gera QR.
- **Colar lista de processos** (Processos → "Colar lista de processos"):
  - lê PJe/TRF, e-SAJ, eproc e PJe-JT;
  - revisão do lado e do nome do cliente;
  - cadastro em lote sem duplicar;
  - audiências futuras na agenda.
  - Os **70 processos do usuário** já estão cadastrados no app instalado (33 clientes, 3 audiências).
- **Registro de conectores** com cobertura, autenticação, licença e limites (DJEN, DataJud, CSV, fornecedor licenciado).
- **Migração v2 aditiva** com backup automático pré-migração, testada com um banco V1 populado.
- Endurecimento de interface: estado imediato de caixas de seleção e rótulos acessíveis.

## 2.1 SaaS multiescritórios (primeira fatia — ver docs/SAAS_MULTI_TENANT_PLANO.md)
- **Control plane** (`src/server`, `npm run control-plane`), escutando só em 127.0.0.1:
  - cadastro com e-mail verificado (e-mail **simulado**, sem SMTP), login, MFA TOTP, sessões revogáveis e bloqueio por tentativas;
  - escritórios, papéis conferidos no servidor, convites e auditoria sem segredos.
- **Integrações por escritório**:
  - chaves Claude, OpenAI e ElevenLabs cifradas, com teste e revogação, e áudio de teste ElevenLabs só com autorização;
  - Google apenas por OAuth + PKCE (sem QR), testado com Google **simulado**.
- **WhatsApp oficial (aba "WhatsApp e atendimento")**:
  - conexão pelo Embedded Signup da Meta; o QR ou código, quando existe, é o da própria Meta;
  - webhook assinado, fila com DLQ, atendimento com consentimento, HUMANO e SAIR;
  - simulador DEMO e funil com decisões humanas.
  - Testado com a Meta **simulada**; o real depende das credenciais Meta e de HTTPS.
- **Desktop**:
  - modo escritório opcional, com login → escolher/criar escritório → painel;
  - banco separado por escritório e token só no processo principal;
  - novas páginas Integrações e Equipe e segurança.
  - O modo local da V1 segue intacto.

## 3. REA (etapa obrigatória)
REA 6.8.0 instalado de forma isolada (Node portátil, sem scripts de instalação, sem setup global) e validado. Foram 65 evidências reais: 5 no nosso app e 60 na conta Jusfy do usuário. `REA_ANALISE_STATUS=CONCLUIDA_COM_LIMITES` (a fonte de dados do servidor da Jusfy e os iframes não são observáveis). Relatórios em `docs/REA/`.

## 4. Testes
Código atual: **111 unitários** e **29 E2E** (T01–T20, T27–T31 no modo local; T21–T26 no modo escritório). O executável 0.4.0 passou em 29/29 E2E (0.3.0: 27; 0.2.0: 19). Detalhes em `docs/RESULTADOS_TESTES.md`.

## 5. Não testado / pendente
- Varredura real pela OAB 411056/SP no DJEN de produção: **executada** em 02/11/2026, com 365/365 dias, 118 processos e 15/15 dos recentes da Jusfy encontrados. A cobertura continua limitada ao DJEN.
- Instalação do 0.4.0 sobre a V1 instalada (substitui a V1; os dados ficam). Até lá, a versão portátil 0.4.0 roda sem instalar.
- Leitura de uma caixa de e-mail real (depende do cadastro pelo usuário). Outlook/Hotmail/Microsoft 365 exigem login pelo navegador (OAuth), ainda não implementado.
- Itens planejados da V2: ver `PROXIMAS_TAREFAS.md` e `docs/REA/COMPARATIVO_JUSFY_JURISDESKTOP.md`.

## 6. Ferramentas locais (fora do Git)
`C:\Users\Matheus\Desktop\Projetos\JurisDesktop-tools\`:
- `node\` (Node 24.22.2 portátil);
- `rea\` (REA 6.8.0);
- `chrome-perfil-jusfy\` (perfil isolado);
- `rea-evidencias\` (evidências brutas, contêm dados pessoais);
- scripts `cdp-nav.mjs`, `explorar-jusfy.mjs`, `rea-modulos.sh`, `gerar-evidencias.mjs`.

Referências clonadas em `C:\Users\Matheus\Desktop\Projetos\_referencias\`.

## 7. Último commit / remoto
Ver `git log -1`. Remoto privado: https://github.com/mmatheusrod-hue/JurisDesktop.

## 8. Próxima atividade
`PROXIMAS_TAREFAS.md`, item 1.
