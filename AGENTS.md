# AGENTS.md — Juris Desktop

Instruções válidas para qualquer agente de programação (ChatGPT Work/Codex, Claude Code, Cursor).

1. Antes de alterar qualquer coisa: leia `ESTADO_ATUAL.md`, `PROXIMAS_TAREFAS.md`, `HANDOFF_CLAUDE.md`, `CHECKPOINT.json`, `git log --oneline -20` e rode `npm test`.
2. Fonte da verdade: o código verificado + histórico Git + arquivos de estado. Nunca a memória de um agente.
3. Não reinicie o projeto nem substitua arquivos funcionais sem necessidade. Trabalhe de forma incremental.
4. Se dois agentes estiverem ativos, use branches ou `git worktree` separados; integre com merge controlado.
5. Regras de produto, segurança e dados: ver `CLAUDE.md` (mesmas regras para todos os agentes).
6. Ao terminar uma tarefa: testes, atualização de `ESTADO_ATUAL.md`, `PROXIMAS_TAREFAS.md` e `CHECKPOINT.json`, commit descritivo.
7. Não declare sincronização com GitHub, build ou teste sem ter executado e conferido.

Estrutura: `src/main` (Electron, banco, serviços, IPC) · `src/preload` · `src/renderer` (React) · `src/shared` (regras puras e tipos) · `tests/unit` · `tests/e2e` · `docs/`.
