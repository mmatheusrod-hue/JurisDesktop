# Juris Desktop — instruções para agentes (Claude Code)

Leia primeiro: `HANDOFF_CLAUDE.md`, `ESTADO_ATUAL.md`, `PROXIMAS_TAREFAS.md`, `CHECKPOINT.json` e `docs/ARQUITETURA.md`.

## Regras do projeto
- Aplicativo Windows (Electron 45 + React 19 + TypeScript + SQLite nativo `node:sqlite`). Sem login, sem assinatura, dados locais.
- A OAB (número + UF) identifica o perfil local; **não é credencial** e não autentica acesso a dados de terceiros.
- Nunca inventar dados, resultados de API, índices ou prazos. Vencimento calculado é sempre **sugestão** até confirmação humana com fonte.
- Prazos judiciais ≠ tarefas (tabelas, telas e regras separadas).
- Integrações só com fontes públicas/autorizadas. DataJud: uso **não comercial** (Portaria CNJ 374/2026) — conector desligado por padrão, ativação com aceite de termos e citação "CNJ / DataJud".
- Não usar APIs privadas, tokens/cookies de terceiros, nem contornar login/paywall/captcha.
- Não versionar dados reais, `*.db`, `*.jdbackup`, chaves ou `.env`.
- Toda alteração relevante: testes (`npm test`, `npm run test:e2e`), atualizar `ESTADO_ATUAL.md`/`CHECKPOINT.json`, commit descritivo.

## Comandos
- `npm install` — dependências (todas em devDependencies; o app empacotado não leva node_modules).
- `npm run dev` — Vite + Electron com recarga.
- `npm test` — testes unitários (vitest).
- `npm run test:e2e` — testes ponta a ponta reais no Electron (playwright-core). `E2E_EXE=dist/win-unpacked/JurisDesktop.exe` testa o executável.
- `npm run dist` — gera `dist/JurisDesktop-Setup-<versão>.exe` (NSIS) e `dist/JurisDesktop-Portable-<versão>.exe`.
- `node scripts/make-icon.mjs` — regenera `build/icon.ico` e `build/icon.png`.

## Repositório
Privado em https://github.com/mmatheusrod-hue/JurisDesktop (branch `main`). Publicar após commit:
`git -c credential.helper= -c "credential.helper=!'C:/Program Files/GitHub CLI/gh.exe' auth git-credential" push`
(o Git global não está configurado para o GitHub CLI). Nunca publique `dist/`, bancos `*.db`, backups ou dados reais.
