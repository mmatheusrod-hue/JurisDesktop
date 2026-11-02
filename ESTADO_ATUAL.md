# Estado atual — Juris Desktop

_Atualizado em 02/11/2026 (checkpoint intermediário, antes dos testes E2E)._

## Implementado (código presente)
- Perfil local por OAB/UF (sem senha), painel, processos (CNJ com dígito verificador), movimentações, prazos judiciais com histórico/confirmação/evidência, tarefas, agenda (mês/semana/dia, .ics), clientes, publicações (DJEN), documentos e modelos (PDF/DOCX), calculadoras (BCB/SGS), IA opcional (Anthropic), auditoria da rotina, configurações, backup/restauração, alertas com notificações do Windows e bandeja.

## Testado
- 45 testes unitários aprovados (`npm test`).
- Typecheck sem erros; build Vite + esbuild concluído.
- E2E e executável: **pendentes** neste checkpoint.

## Problemas conhecidos
- Janelas `offscreen`/transparentes do Electron falham neste ambiente; o ícone é gerado em Node puro (`scripts/make-icon.mjs`).

## Próxima atividade
Rodar `npm run test:e2e`, corrigir falhas, gerar o instalador.
