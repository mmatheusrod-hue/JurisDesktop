# HANDOFF — Juris Desktop V2

Leia, nesta ordem: `CHECKPOINT.json` → `ESTADO_ATUAL.md` → `PROXIMAS_TAREFAS.md` → `AUDITORIA_V1.md` → `docs/REA/COMPARATIVO_JUSFY_JURISDESKTOP.md` → `CLAUDE.md`/`AGENTS.md`. O roteiro geral de transferência continua em `HANDOFF_CLAUDE.md`.

- **Branch de trabalho:** `feature/v2-automacao-juridica`. Não altere `main` nem a tag `v0.1.0`.
- **Antes de alterar:** `npm install`, `npm test`, `npm run test:e2e`.
- **Migrações:** somente aditivas. O app faz backup automático antes de migrar. Nunca apagar o banco do usuário.
- **REA:** `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-tools\node\node.exe C:\Users\Matheus\Desktop\Projetos\JurisDesktop-tools\rea\node_modules\rea-agents\scripts\rea.mjs <comando>`. Evidências brutas da Jusfy ficam fora do Git, porque contêm dados pessoais.
- **Regras do V2:** sem código, modelos, bases ou APIs internas da Jusfy; DataJud só não comercial e opt-in; nenhuma consulta de dados pessoais de terceiros; nada declarado concluído sem teste.
