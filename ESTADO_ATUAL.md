# Estado atual — Juris Desktop

_Atualizado em 02/11/2026, após a geração e o teste do executável 0.1.0._

## 1. Funcionalidades implementadas
Perfil local por OAB/UF (sem senha) · Painel com dados reais · Processos por número CNJ (dígito verificador, tribunal pelo número, importação CSV, consulta DataJud opcional) · Movimentações e Mapa do Processo · Central de Prazos (cálculo sugerido com memória, confirmação com fonte, histórico, evidência, duplicidade bloqueada) · Alertas (Windows + faixa persistente + bandeja) · Central Inteligente de Prazos (sugestões por regras) · Tarefas · Agenda (mês/semana/dia, .ics) · Clientes (CPF/CNPJ validados, consulta CNPJ) · Publicações DJEN por OAB · Documentos (no banco) e modelos (PDF/DOCX) · Calculadoras (BCB/SGS, juros, multa, honorários, prazo) · Auditoria da rotina (PDF) e registro de alterações · Backup/restauração verificados, backup automático diário, exportação JSON · Configurações (perfil, alertas, calendário forense, integrações, IA, backup, privacidade) · Assistente de IA opcional (Anthropic).

## 2. Funcionalidades testadas
45 testes unitários + 17 cenários ponta a ponta aprovados no executável empacotado e no aplicativo **instalado** pelo `Setup.exe` (instalado em `%LOCALAPPDATA%\Programs\JurisDesktop`, com atalhos). Detalhes em `docs/RESULTADOS_TESTES.md`.

## 3. Recursos com erro conhecido
Nenhum erro aberto nos cenários testados.

## 4. APIs integradas e limitações
DataJud (desligado por padrão; uso não comercial; sem busca por OAB; sem sigilosos; defasagem) · DJEN (cobertura parcial; 20 req/min) · BCB/SGS (ODbL) · BrasilAPI CNPJ · Anthropic (chave do usuário). Google Agenda via OAuth não implementado (alternativa: .ics). Ver `docs/MAPA_APIS.md`.

## 5. Decisões de arquitetura
Electron 45 + React 19 + TypeScript + `node:sqlite` (sem módulos nativos) + esbuild/Vite + electron-builder. Ver `docs/ARQUITETURA.md`.

## 6. Dependências
Todas em `devDependencies` (o bundle embute o necessário). Lista e licenças em `LICENCAS.md` e `build/THIRD_PARTY_LICENSES.txt`.

## 7. Arquivos principais
`src/main/api.ts` (comandos), `src/main/store/*` (dados), `src/shared/prazos.ts` (calendário e prazos), `src/shared/alerts.ts` + `src/main/scheduler.ts` (alertas), `src/renderer/src/pages/*` (telas), `tests/e2e/run-e2e.mjs`.

## 8. Último build
02/11/2026 — `dist/JurisDesktop-Setup-0.1.0.exe` (SHA-256 3102232d…5268) e `dist/JurisDesktop-Portable-0.1.0.exe` (SHA-256 25dc6838…7846). Sem assinatura digital.

## 9. Último commit
Ver `git log -1`. Remoto: repositório **privado** https://github.com/mmatheusrod-hue/JurisDesktop (`main` sincronizada em 02/11/2026). Autor dos commits configurado só neste repositório (`git config` local): `mmatheusrod-hue` com e-mail privado `noreply` do GitHub.

## 10. Próxima atividade prioritária
Ver `PROXIMAS_TAREFAS.md` — item 1.

## Problemas conhecidos do ambiente de desenvolvimento
- Janelas `offscreen`/transparentes do Electron não carregam páginas neste computador; por isso o ícone é gerado em Node puro (`scripts/make-icon.mjs`).
- GitHub CLI 2.103.3 instalado em `C:\Program Files\GitHub CLI\gh.exe` (login no cofre do Windows). O Git global não foi configurado para usar o `gh`; para publicar, use o comando de push registrado em `CHECKPOINT.json` (`remotoGit.comandoPush`) ou rode `gh auth setup-git` uma vez.
