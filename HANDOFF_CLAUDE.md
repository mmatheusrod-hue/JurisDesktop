# HANDOFF — Juris Desktop

**MISSÃO:** continuar o desenvolvimento do aplicativo Juris Desktop (Windows), entregando executável funcional sem login obrigatório, com cadastro local por OAB, gestão de processos, prazos, clientes, agenda e demais módulos priorizados.

**CONTEXTO:** Electron 45 + React 19 + TypeScript + SQLite nativo (`node:sqlite`, sem módulos nativos externos). Build com Vite (interface) e esbuild (processo principal). Empacotamento com electron-builder (NSIS + portátil). Banco em `%APPDATA%\Juris Desktop\juris.db` (ou `JURIS_DATA_DIR`). Detalhes em `docs/ARQUITETURA.md`.

**TRABALHO CONCLUÍDO:** ver `ESTADO_ATUAL.md` (lista verificada) e `CHECKPOINT.json`.

**TRABALHO EM ANDAMENTO:** ver campo `emAndamento` de `CHECKPOINT.json`.

**PROBLEMAS CONHECIDOS:** ver seção "Problemas conhecidos" de `ESTADO_ATUAL.md`.

**PRÓXIMA AÇÃO:** primeira tarefa pendente em `PROXIMAS_TAREFAS.md`.

**CRITÉRIOS DE ACEITAÇÃO:** `npm test` e `npm run test:e2e` aprovados; `npm run dist` gera instalador; `E2E_EXE=dist/win-unpacked/JurisDesktop.exe node tests/e2e/run-e2e.mjs` aprovado; documentação atualizada.

**REGRAS:** preservar o código existente; não inventar integrações nem resultados; não usar APIs privadas, cookies ou credenciais sem autorização; respeitar os termos do DataJud (uso não comercial) e do DJEN (20 req/min); não apagar arquivos sem necessidade; não versionar dados reais; não instalar o REA sem autorização explícita do responsável (ver `docs/ANALISE_TECNICA_REA.md`).

### Primeira instrução sugerida para o agente que assumir
"Leia AGENTS.md, CLAUDE.md, ESTADO_ATUAL.md, PROXIMAS_TAREFAS.md, HANDOFF_CLAUDE.md e docs/. Inspecione `git log`, rode `npm install` e `npm test`. Identifique o que está concluído e continue pela primeira tarefa pendente, testando e atualizando os checkpoints."
