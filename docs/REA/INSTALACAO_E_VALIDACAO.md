# REA — instalação e validação operacional

_Data: 02/11/2026 · Executado por: Claude Code · Status: **REA OPERACIONAL (CLI)** · `REA_ANALISE_STATUS=CONCLUIDA_COM_LIMITES` (ver seção 5)_

## 1. Origem verificada
| Item | Valor |
|---|---|
| Pacote | `rea-agents@6.8.0` (npm), binário `rea` → `scripts/rea.mjs` |
| Repositório | `git+https://github.com/morluto/rea.git` (canal oficial indicado no README) |
| Mantenedor npm | `morluto` |
| Proveniência | `npm audit signatures`: 176 pacotes com assinatura do registro verificada; 39 com atestado verificado, **incluindo `rea-agents`** (publicação por GitHub Actions/OIDC) |
| Licença | MIT |

## 2. Ambiente (sem alterar o sistema)
| Item | Decisão |
|---|---|
| Node exigido | `^22.23.4 \|\| ^24.22.1 \|\| >=26.12.1`. O Node do sistema (24.20.0) não atende. |
| Node usado | **Portátil** v24.22.2 LTS, oficial do nodejs.org, SHA-256 `ca1bff5d…99e2` conferido com o `SHASUMS256.txt` oficial. Pasta `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-tools\node` (o Node do sistema não foi trocado). |
| Instalação do REA | Local em `...\JurisDesktop-tools\rea`, com `--ignore-scripts`: nenhum script de instalação de dependência executado. O binário nativo opcional do `frida`, desnecessário para observação web, não foi baixado. |
| `npx rea-agents setup` | **Não executado.** Ele registraria o REA em escopo global (`~/.claude.json`, Codex, Cursor, Claude Desktop). O registro como servidor MCP só deste projeto depende de aprovação do usuário (pendente). |
| Execução | `JurisDesktop-tools\node\node.exe JurisDesktop-tools\rea\node_modules\rea-agents\scripts\rea.mjs <comando>` |

## 3. Operações reais executadas (prova operacional)
Alvo autorizado: **o próprio Juris Desktop** (executável instalado e instância de teste com dados temporários). As evidências brutas ficam fora do Git, em `JurisDesktop-tools\rea-evidencias\juris-desktop\`.

| # | Comando REA | Resultado | Evidência |
|---|---|---|---|
| 1 | `rea --version` | `6.8.0` | — |
| 2 | `inspect-electron-fuses <JurisDesktop.exe>` | Fusíveis lidos do executável PE x86_64 (SHA-256 `aae3f4fc…f088`): `RunAsNode` **ativado**, `EnableNodeOptionsEnvironmentVariable` **ativado**, `EnableNodeCliInspectArguments` **ativado**, `EnableCookieEncryption` **desativado** | `ev_a9a7eaa105a2ab8afe64d25aabdbcf426c0af8a007acebdc98e49506b816ea9f` |
| 3 | `list-browser-targets http://127.0.0.1:9333` | Conectou ao CDP do app (Electron 45.2.1 / Chrome 156). Excluiu a página `file://` (`unsupported_url: 1`): a inspeção web do REA só aceita HTTP(S). | `ev_f6f334e3a8d3d6aed06c2e7be043709794b853659502f5781e0a1e093a3eed9d` |
| 4 | `list-electron-targets http://127.0.0.1:9333` | 1 alvo Electron ("Juris Desktop") | `ev_bfebb7ad10825cedbfee01f20fcf864868976936b17c51bb8e3457f0f470ec66` |
| 5 | `inspect-electron-page … --observation-ms 1500` | Inspeção passiva: DOM (título "Juris Desktop"), 1 script, 2 recursos, frames; código-fonte retido apenas mediante opção explícita (não usada) | `ev_d2c6fb6939fc61550d6b75c04b4e85c627288d75811b01ee8c5445ddd914701d` |

### Consequência imediata para a V2 (achado do REA)
Os fusíveis do Electron no nosso executável vêm no padrão permissivo. Na V2 vamos endurecer o build (`electronFuses`: desativar `RunAsNode`, `EnableNodeOptionsEnvironmentVariable` e `EnableNodeCliInspectArguments`; ativar `EnableCookieEncryption`, `EnableEmbeddedAsarIntegrityValidation` e `OnlyLoadAppFromAsar`). O pacote de teste E2E (Playwright, que usa `--inspect`) continuará sendo um build separado.

## 4. Navegador para a sessão Jusfy
- Chrome 155, **perfil separado e temporário**: `...\JurisDesktop-tools\chrome-perfil-jusfy` (sem relação com o perfil pessoal).
- Porta de depuração `9222` **somente em 127.0.0.1** (conferido: `LocalAddress 127.0.0.1`).
- Login feito **pelo próprio usuário** no navegador. Nenhuma senha, cookie ou token é lido, copiado ou registrado.

## 5. Checklist 3A.8
- [x] Versão do REA anotada e origem verificada.
- [x] CLI do REA operacional (registro MCP do projeto pendente de aprovação).
- [x] Chamadas reais do REA com resultados verificáveis e sem segredos.
- [x] Sessão Jusfy observada com login feito pelo usuário, sem extração de credenciais (60 evidências; ver EVIDENCIAS.md).
- [x] Módulo Processos/OAB investigado primeiro (PROCESSOS_OAB.md). A fonte do servidor não é observável; limite registrado.
- [x] Dashboard, consultas, calculadoras, petições, clientes, jurisprudência e áreas extras investigados até onde foi permitido (iframes só por captura).
- [x] Relatórios por módulo e MAPA_FUNCIONAL.md.
- [x] COMPARATIVO_JUSFY_JURISDESKTOP.md com o plano independente.
- [x] Nenhuma cópia de código protegido nem integração com APIs internas.
