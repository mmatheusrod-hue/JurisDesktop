# Próximas tarefas

| # | Prioridade | Objetivo | Arquivos | Critério de conclusão | Testes | Estado |
|---|---|---|---|---|---|---|
| 1 | P0 | Executar e corrigir testes E2E | tests/e2e/run-e2e.mjs, src/** | 15/15 aprovados | `npm run test:e2e` | em andamento |
| 2 | P0 | Gerar instalador e executável portátil | electron-builder.yml, build/ | `.exe` em dist/ abre e passa no E2E | `E2E_EXE=... node tests/e2e/run-e2e.mjs` | pendente |
| 3 | P0 | Documentação final | docs/*.md, README.md, LICENCAS.md | Arquivos completos e coerentes | revisão | pendente |
