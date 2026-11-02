# Análise técnica: projeto REA e mapa técnico público da Jusfy

**Data:** 02/11/2026
**Declaração de método:** não houve acesso ao código-fonte da Jusfy nem contorno de login, paywall ou bloqueio anti-robô. O comando `npx rea-agents setup` **não foi executado**, e nada foi instalado. Todas as informações vêm de páginas públicas, da API pública do GitHub e do registro público do npm, consultados por GET.

---

# Parte A: REA (Reverse Engineer Anything)

## A.1 O que é

Segundo o README, o REA é um servidor **MCP** com CLI que dá a agentes de código (Claude Code, Codex, Cursor e outros) ferramentas de **engenharia reversa**. Ele cobre binários nativos (via Hopper, Ghidra, IDA ou Kuna), apps JavaScript/Electron (ASAR, source maps, IPC), assemblies .NET, APKs Android (JADX), sites (observação via navegador Chrome-family), capturas de rede (HAR, SAZ), firmware, SQLite e outros formatos. A proposta declarada é ver um recurso num app, entender como ele funciona "até o nível binário" e construir uma versão no próprio projeto. O setup registra o servidor MCP no agente e instala uma *skill* de instruções de investigação.

Fontes: <https://github.com/morluto/rea>, README em <https://github.com/morluto/rea/blob/main/README.md>, site <https://rea.tools/>.

## A.2 Licença, mantenedores e atividade

| Item | Valor | Fonte |
|---|---|---|
| Licença | **MIT** para o código do REA. Componentes de terceiros mantêm licenças próprias (THIRD_PARTY_NOTICES.md). Ferramentas comerciais (IDA Pro/Hex-Rays, Hopper, JEB) exigem licença própria do usuário | API GitHub `license.spdx_id = MIT`; README, seção License |
| Proprietário / mantenedor principal | `morluto` (3.838 contribuições). Mais de 30 contribuidores (próximos: 620, 593 e 162 commits) | <https://api.github.com/repos/morluto/rea/contributors> |
| Estrelas / forks / issues abertas | **421.395** estrelas, 105.148 forks, 1.622 issues abertas | <https://api.github.com/repos/morluto/rea> (02/11/2026) |
| Criação / último push | Criado em 14/04/2026; último push em 02/11/2026 | idem |
| Última release | `rea-agents v6.8.0`, em 25/10/2026. Antes: 6.7.0 e 6.6.0 (18/10), 6.5.0 (14/10), 6.4.0 (11/10) | <https://api.github.com/repos/morluto/rea/releases> |
| Pacote npm | `rea-agents@6.8.0`, mantenedor `morluto`, publicado por **GitHub Actions com trusted publishing (OIDC)**, com atestado de proveniência **SLSA v1** e assinatura do registro. 49,3 MB descompactado, 2.398 arquivos | <https://registry.npmjs.org/rea-agents/latest> |
| Downloads npm | 516.213 na semana de 25 a 31/10/2026 | <https://api.npmjs.org/downloads/point/last-week/rea-agents> |
| Linguagem | TypeScript (com bridges em Python, Java e Swift) | API GitHub |

**Observação crítica:** mais de 400 mil estrelas num repositório de 6,5 meses é um número **atípico**. Não foi possível verificar se o crescimento é orgânico. Popularidade não deve servir como sinal de segurança. O próprio README alerta para cópias e repositórios com nomes parecidos e indica como canais oficiais só `morluto/rea`, `rea.tools` e o pacote npm `rea-agents`.

## A.3 Pré-requisitos

- **Node.js** 22.x (≥22.23.4), 24.x (≥24.22.1) ou ≥26.12.1, mais npm. Node 23, 25 e 26 anteriores a 26.12.1 não são suportados (README e docs/installation.md; `engines` no package.json).
- **Opcionais, conforme o alvo:** Hopper, Ghidra com JDK, IDA, Kuna (análise nativa); navegador Chrome-family (sites); JDK com JADX (APK); adb (dispositivos Android). No Linux, `ps` compatível com procps.
- **Ambiente local verificado em 02/11/2026:** Node **v24.20.0** e npm 11.19.0. **O Node instalado não atende ao mínimo** (24.22.1). Seria preciso atualizar o Node antes de qualquer uso.

## A.4 Compatibilidade com Windows 11

| Aspecto | Situação documentada | Fonte |
|---|---|---|
| Setup de agentes no Windows | Suportado. As registrações usam caminhos absolutos do `node.exe` e do script do REA. Há exemplos em PowerShell | docs/installation.md |
| Binário nativo Windows | O pacote inclui `native/windows/build/rea-windows-x64.node` (controle de memória via Job Object) | package.json (`files`) |
| Ghidra no Windows | **Experimental** ("Windows Ghidra P0", só leitura) | docs/installation.md e docs/windows-ghidra-p0.md |
| Hopper no Windows | **Instalação indisponível no Windows** | docs/installation.md |
| `rea mcp add` | Pode falhar no Windows com `spawn npx ENOENT`. O caminho `rea setup` não é afetado | docs/installation.md |
| Claude Desktop (MSIX) | Lê a configuração em `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\` em vez de `%APPDATA%\Claude\`; o setup trata os dois casos | docs/client-configuration.md |
| Issues abertas que mencionam "windows" | 254 (busca da API GitHub em 02/11/2026; o número inclui menções incidentais) | API de busca do GitHub |

**Conclusão:** funciona no Windows 11 para análise estática de JavaScript/Electron e .NET e para registro em agentes. A análise nativa no Windows é limitada ou experimental.

## A.5 O que exatamente o `npx rea-agents setup` faz

Fontes: docs/installation.md, docs/client-configuration.md e o código `src/application/SupportedClients.ts`, todos no repositório.

### Etapa 1: download e execução de código (antes de qualquer aprovação do REA)
1. O `npx` pede confirmação do **npm** para baixar `rea-agents` (é uma aprovação separada da do REA) e instala o pacote no cache do npm (`%LOCALAPPDATA%\npm-cache\_npx\<hash>` no Windows).
2. Pacotes baixados: o `rea-agents` (cerca de 49 MB) e **42 dependências diretas**, entre elas `@modelcontextprotocol/client` e `@modelcontextprotocol/server`, `playwright-core`, `@lydell/node-pty` (com binário pré-compilado `@lydell/node-pty-win32-x64`), `isomorphic-git`, `openpgp`, `ws`, `@electron/asar`, `pino` e `zod`, mais as dependências transitivas.
3. **Dependência opcional `frida@17.23.2`**, cujo script `install` roda `prebuild-install` (baixa um binário nativo pré-compilado) e, se falhar, tenta `make`. Por padrão, o npm **executa scripts de ciclo de vida de dependências** durante a instalação. Isso acontece **antes** do plano de aprovação do REA. O próprio guia cita avisos de `prebuild-install` vindos do Frida.
4. O pacote publicado não tem `preinstall` nem `postinstall` próprios. O script `prepare` só age num checkout do código-fonte. O pacote inclui `npm-shrinkwrap.json`, que fixa as versões transitivas (ponto positivo para a reprodutibilidade).

### Etapa 2: plano interativo
- Seleção múltipla de agentes. Registrações REA existentes vêm marcadas; clientes **detectados mas novos ficam desmarcados**.
- Antes de gravar, o plano mostra caminhos exatos, destinos da *skill*, software externo, origens de rede e comandos de gerenciador de pacotes. Recusar ou pressionar Ctrl-C não altera nada.
- `--dry-run` gera o plano sem gravar.

### Etapa 3: arquivos e configurações alterados (após aprovação)

| Agente | Arquivo de configuração alterado | Alteração | *Skill* instalada em |
|---|---|---|---|
| **Claude Code** | `%USERPROFILE%\.claude.json` (ou `%CLAUDE_CONFIG_DIR%\.claude.json`) | Adiciona `mcpServers.rea` em **escopo de usuário**, visível em **todos os projetos**. O comando é o `node.exe` (caminho absoluto) mais o script do REA no cache do npx e `mcp`, com `env` (ex.: `REA_MCP_INPUT_SCHEMA_PROFILE`, `GHIDRA_INSTALL_DIR`, `JAVA_HOME`, se detectados) | `%USERPROFILE%\.claude\skills\reverse-engineer-anything\` (com `references/`) |
| **Codex** | `%USERPROFILE%\.codex\config.toml` (ou `%CODEX_HOME%`) | Adiciona `[mcp_servers.rea]` com `startup_timeout_sec = 30` e `tool_timeout_sec` derivado (ex.: 450 s com Ghidra padrão). Preserva políticas de aprovação existentes | `%USERPROFILE%\.agents\skills\reverse-engineer-anything\` (diretório compartilhado; o Codex não tem destino próprio no código) |
| **Cursor** | `%USERPROFILE%\.cursor\mcp.json` | Adiciona `mcpServers.rea` | `%USERPROFILE%\.agents\skills\` (compartilhado) |
| Claude Desktop (se selecionado) | `%APPDATA%\Claude\claude_desktop_config.json` ou a cópia MSIX em `%LOCALAPPDATA%\Packages\Claude_…\LocalCache\Roaming\Claude\` | `mcpServers.rea`. Exige fechar o app antes | — |
| Outros (Gemini CLI, VS Code, Windsurf etc.) | Ver a tabela "Supported agents" (25 clientes) | `mcpServers.rea` ou equivalente | Variável |

- **Backups:** ao lado de cada arquivo editado, `<arquivo>.rea.backup` (o primeiro instantâneo é mantido) e, se diferente, `<arquivo>.rea.backup.<sha256>.recovery`.
- **Vínculo com o cache:** a registração aponta para a cópia no **cache do npx**. Limpar o cache do npm (`npm cache clean`, `npm cache npx rm`) quebra a inicialização do servidor no agente.
- **Opcional:** instalação do Hopper (não disponível no Windows) e gravação dos caminhos de Ghidra e JDK na configuração do cliente.
- **Estado no PC local (só existência dos arquivos, sem ler conteúdo):** `~/.claude.json`, `~/.claude/skills`, `~/.codex/config.toml` e `%APPDATA%\Claude\claude_desktop_config.json` **existem** e seriam candidatos a alteração. `~/.cursor/mcp.json` e `~/.agents/skills` não existem e seriam criados se esses clientes fossem selecionados.

### Etapa 4: permissões
- **Windows:** grava só no perfil do usuário e não pede elevação (UAC) no fluxo documentado. No Linux, a instalação do Hopper pode usar `apt-get`, `dnf` ou `pacman` via `pkexec`; o REA declara que nunca usa `sudo`.
- **Em execução:** o servidor MCP roda **com as permissões do usuário**. O SECURITY.md afirma que o REA **não é sandbox** e não protege contra processos maliciosos do mesmo usuário. Fluxos de *runtime* podem executar o alvo, conectar a navegadores ou endpoints de depuração, capturar tráfego e operar dispositivos via adb (DISCLAIMER.md).
- **Remoção:** `rea uninstall` remove registrações e *skills* do REA; `--purge-data` também apaga cache e estado (`~/.rea`). Uma registração em escopo local precisa ser removida com `claude mcp remove --scope local rea`.

## A.6 Riscos de segurança

| Risco | Detalhe | Severidade |
|---|---|---|
| **Cadeia de suprimentos** | Árvore de dependências grande, binários nativos (frida, node-pty, addon Windows), lançamentos muito frequentes (5 releases em 14 dias) e recomendação de usar `@latest`. Scripts `install` de dependências rodam antes da revisão do plano | **Alta** |
| **Escopo global no Claude Code** | `mcpServers.rea` em `~/.claude.json` expõe cerca de 170 ferramentas de engenharia reversa a **todos** os projetos, inclusive os acadêmicos ou de clientes, sem relação com o REA | **Alta** |
| **Injeção de prompt a partir do alvo** | Conteúdo analisado (strings de binários, páginas, JS) entra no contexto do agente, que tem ferramentas capazes de executar o alvo, abrir navegador e capturar tráfego | **Alta** |
| **Ausência de sandbox** | O parsing de binários não confiáveis é delegado ao provedor (Ghidra etc.) com as permissões do usuário | Média/Alta |
| **Custo de contexto** | Quando a busca de ferramentas está desligada, o catálogo de 172 ferramentas ocupa cerca de 496 KB de esquema (docs/client-configuration.md, com base em DeepSeek), o que degrada sessões | Média |
| **Fragilidade operacional** | A registração depende do cache do npx; o Node local está fora da versão suportada | Média |
| **Sinais de popularidade anômalos** | O número de estrelas não é confiável como critério de confiança | Baixa (informativo) |
| **Jurídico (uso contra terceiros)** | O próprio DISCLAIMER **não apoia** copiar software proprietário, reproduzir código e ativos protegidos nem contornar autenticação ou controles de acesso. Analisar o app, o APK ou o tráfego autenticado da Jusfy para reproduzir funcionalidades pode violar os termos de uso da Jusfy e expor o projeto a alegações de violação de direitos sobre software (Lei 9.609/1998), segredo de negócio ou concorrência desleal (Lei 9.279/1996, art. 195) | **Crítica para este projeto** |

## A.7 Recomendação

**Não instalar o REA para o objetivo de mapear a Jusfy.** É desnecessário, porque as funcionalidades públicas já estão documentadas em `INVENTARIO_FUNCIONALIDADES.md`. É também juridicamente arriscado e contrário ao uso responsável declarado pelo próprio projeto.

**Uso aceitável (opcional):** auditar **o próprio build do Juris Desktop** (inspecionar o ASAR gerado, conferir exposição de IPC e preload, source maps vazados, dependências nativas). Se o time decidir por isso, seguir estes cuidados:
1. **Isolar:** usar uma VM (ex.: VirtualBox) ou um usuário Windows separado, nunca o perfil principal que guarda projetos acadêmicos, chaves e configurações. Esta máquina roda **Windows 11 Home**, que não inclui Windows Sandbox nem Hyper-V.
2. **Atualizar o Node** para ≥24.22.1 (LTS) **antes**, dentro do ambiente isolado.
3. **Fixar a versão** e começar sem gravar: `npx rea-agents@6.8.0 setup --client claude_code --skill=false --dry-run`. Revisar o plano e aplicar só depois.
4. **Evitar o escopo global:** perfil separado (`$env:CLAUDE_CONFIG_DIR = "$HOME\.claude-rea"`, conforme o guia em PowerShell) ou registro em escopo local do projeto (`claude mcp add --scope local …`). Nunca usar `--all-detected` nem `--scope project` (este grava `.mcp.json` no repositório).
5. **Fazer backup** de `~/.claude.json`, `~/.codex/config.toml` e `%APPDATA%\Claude\claude_desktop_config.json` antes, mesmo com o backup automático do REA.
6. **Reduzir a superfície:** selecionar só os clientes necessários; considerar `REA_MCP_TOOL_FAMILIES` (setup `--tool-families`) para limitar as ferramentas expostas; não habilitar fluxos de *runtime*, captura de rede ou adb sem necessidade.
7. **Scripts de instalação:** avaliar rodar a aquisição com `npm_config_ignore_scripts=true`. Isso impede o script do `frida` (dependência opcional; recursos que dependem dele ficam indisponíveis). Testar no ambiente isolado.
8. **Remover ao terminar:** `rea uninstall --purge-data` e conferir os arquivos da Etapa 3.

---

# Parte B: mapa técnico da Jusfy (somente evidências públicas)

## B.1 Domínios e tecnologias identificáveis por GET em páginas públicas

Os cabeçalhos HTTP e o HTML foram coletados com `curl` sem alterar o user-agent, em 02/11/2026.

| Domínio | Função | Tecnologias identificadas (evidência) |
|---|---|---|
| `jusfy.com.br` | Site institucional e preços | **WordPress** (`Link: /wp-json/`), **Elementor 4.2.4** e Elementor Pro (meta generator e caminhos `wp-content/plugins/elementor*`), tema `hello-elementor`, plugins performance-lab/webp-uploads, advanced-ads e safe-svg. CDN **AWS CloudFront** (POP GRU, `X-Amz-Cf-*`). HSTS e CSP em modo *report-only*. Scripts **HubSpot**, **Google Tag Manager** (GTM-TLTQGGL) e **VWO** (testes A/B) |
| `www.jusfy.com.br` | Redirecionamento | 301 para o domínio raiz via CloudFront Function |
| `page.jusfy.com.br` | Landing pages | WordPress/PHP-FPM (`Server-Timing: phpfpm`) atrás do CloudFront |
| `help.jusfy.com.br` | Central de ajuda | **HubSpot Knowledge Base** (`x-hs-*`, `X-HS-Hub-Id`) atrás de **Cloudflare** |
| `comunidade.jusfy.com.br` | Fórum | **Discourse** (nginx, CSP com `discourse-cdn`) |
| `app.jusfy.com.br` | Aplicação web | **Área autenticada: não acessada** |
| `jusmatch.com.br` | Marketplace de clientes | Sem resposta no teste (tempo esgotado); nada concluído |
| Apps | Android `br.com.jusfy.app`; iOS `id6759737532` | Vendedor "JUSFY SERVICOS DE INTERNET LTDA"; iOS ≥16; v1.0.2 (12/08/2026). Framework mobile **não identificado** (o binário não foi analisado) |

**Stack de backend (inferida de fonte pública datada):** uma vaga de "Tech Lead FullStack" publicada em 27/05/2024 (<https://github.com/backend-br/vagas/issues/11516>) cita **ReactJS**, APIs REST em **Node.js com Express**, **TypeScript** e **Docker/docker-compose**. Isso é indício, não confirmação da arquitetura atual.

## B.2 Organização de telas e navegação (descrita publicamente)

| Área | Telas e elementos citados | Fonte |
|---|---|---|
| Início | **Mural**: totais de processos encontrados e monitorados, movimentações dos últimos 15 dias, atualizações recentes. Notificação de novo processo distribuído no canto superior direito | Manual JusProcessos |
| Processos | **Meus Processos** (ordenar por Último Andamento ou Não Lidos; busca por parte ou CNJ; filtros por status de monitoramento); agrupamento por OAB a partir de 3 OABs | Manual JusProcessos; /jusprocessos |
| Ficha do processo | **Mapa do Caso**: cabeçalho (status, última atualização, nº de prazos e tarefas, valor em disputa, pausar e excluir), Prazos, Movimentações (Todos/Andamentos/Publicações), Últimas publicações, **Mapa de Relações** (grafo das partes com zoom). Botão **Ver ficha antiga** | Manual JusProcessos |
| Prazos | Web: lista com status e filtros. App: Hoje/Próximos/Concluídos e calendário | Manual de Prazos |
| Consultas | JusFinder → "Consultas realizadas" (histórico baixável sem novo crédito) | /jusfinder; artigo "Processando" |
| Calculadoras | Agrupadas por área (Generalista, Consumidor/Bancário/Imobiliário, Penal, Trabalhista, Familiar, Previdenciária) | Índice da ajuda |
| Financeiro | Jusfy Pay: Nova cobrança, Simular cobrança, Cobranças, Minha carteira, Minha conta | Índice da ajuda |
| Conta | Gestão da conta, contratar plano, recorrência automática, cancelamento, subusuários, conta principal; login com 2FA | Índice da ajuda |

## B.3 Fluxos principais

1. **Vincular OAB:** informar número e UF (sem validação) → sincronização com indicador até 100% (até 48 h) → processos listados → **iniciar monitoramento**, que consome limite → atualização diária e e-mail de resumo.
2. **Processo fora da OAB:** inclusão manual por CNJ, em lote separado por vírgulas, vinculada a uma OAB cadastrada.
3. **Prazo:** criado a partir de um andamento ou manualmente → responsável, lembretes → conclusão alimenta os indicadores do Dashboard.
4. **Consulta JusFinder:** consumo de crédito → resultado imediato ou "Processando" (fila de até 24 h) → refazer sem custo depois disso.
5. **Cálculo (JusCalc):** dados → índices e juros por período → multa e honorários → PDF de resumo ou detalhado.
6. **Assinatura (JusSign):** documento → signatários (nome e e-mail) → método → envio.
7. **Cobrança (Jusfy Pay):** link → Pix, boleto ou cartão → liquidação em 30 dias → saque após validação de titularidade.

## B.4 Tratamento de erros mencionado publicamente

- Status **"Com falha de sincronização"**, atribuído ao tribunal ou aos serviços de consulta, com filtro próprio.
- **"Processando"** declarado como "não indica erro", com fila de até 24 h e nova tentativa gratuita.
- **Segredo de justiça:** pode não aparecer e fica fora do monitoramento.
- **OAB inválida:** aceita sem validação (pode não retornar nada).
- **Exclusão:** irreversível e remove os prazos vinculados.
- **Limite de monitoramento** insuficiente: o sistema pede aumento do limite.

## B.5 Limitações conhecidas (públicas)

- Dependência dos tribunais e captura não garantida.
- Sem integração com outros softwares jurídicos (CAAMG, 11/2025).
- Suporte das 9h às 18h, de segunda a sexta (CAAMG; resposta no Reclame Aqui, não verificada).
- Modelo de créditos e limites por plano.
- O app é subconjunto da web.
- Exportação de dados não documentada.

## B.6 Classificação das informações

### Funcionalidades confirmadas (com fonte)
Monitoramento por OAB e CNJ com status de sincronização; Mural; Mapa do Caso; prazos manuais com responsável e lembretes; filtros de movimentações e publicações; JusFinder (tipos de consulta e créditos); JusCalc (índices, juros, multa, honorários, PDF); calculadoras por área (lista); JusGPT (tarefas, limites de mensagens, web e WhatsApp); JusSign (eletrônica, Lei 14.063/2020, créditos); Ju da Jusfy (transcrição pelo WhatsApp); Jusfy Pay (meios de pagamento e taxas); app iOS/Android (módulos da ficha; prazos na v1.0.2 iOS); subusuários; 2FA. As fontes estão no inventário.

### Inferidas (sem confirmação pública)
- Captura processual por fornecedores ou integrações (meio não divulgado).
- Origem das publicações (diários e DJEN).
- Stack Node/Express/React/TypeScript/Docker na aplicação atual (vaga de 2024).
- Provedor de LLM do JusGPT.
- Bureaus de dados por trás do JusFinder (só algumas fontes são declaradas).
- Instituição de pagamento do Jusfy Pay.

### Recursos não acessíveis
- `app.jusfy.com.br` (autenticado).
- APIs internas, backend e banco de dados.
- Código dos apps mobile.
- Reclame Aqui (HTTP 403, não contornado).
- Avaliações do Google Maps (exigem navegador interativo; nenhum contorno tentado).

### Possibilidades de reconstrução independente (com dados públicos ou do próprio usuário)
Cadastro de processos, prazos com contagem em dias úteis, agenda, tarefas, clientes, dashboard, relatórios, modelos DOCX próprios, atualização monetária com índices do BCB/IBGE, honorários locais, cofre de documentos, importação de publicações do DJEN (após validar os termos) e transcrição local. Ver as prioridades em `INVENTARIO_FUNCIONALIDADES.md`.

### Alternativas tecnológicas para o Juris Desktop (sugestões, não evidências sobre a Jusfy)

| Necessidade | Alternativa local |
|---|---|
| Banco | SQLite (ex.: `better-sqlite3`) com WAL, FTS5 para busca, migrações versionadas, API de backup online |
| Alertas | `Notification` do Electron e agendador interno, com reconciliação ao iniciar (alertas perdidos com o PC desligado) e ícone na bandeja |
| PDF | `webContents.printToPDF` (Chromium) ou biblioteca de PDF em JS |
| DOCX | Motor de modelos com variáveis (ex.: docxtemplater ou equivalente) |
| Índices | Cliente da API SGS/BCB com cache local versionado |
| Publicações | Cliente do DJEN (comunicaapi.pje.jus.br) com timeout alto e repetição, depois de validar os termos |
| Transcrição (P2) | Modelo de reconhecimento de fala local (ex.: whisper.cpp) |
| IA (P2) | Integração opcional com a chave do usuário ou modelo local; desligada por padrão |
| Segurança | `contextIsolation`, sem `nodeIntegration`, IPC validado (ex.: zod), CSP, atualizações assinadas, DPAPI para a chave de criptografia |
| Testes | Testes unitários do motor de prazos e cálculos (casos de referência); E2E com Playwright para Electron |
