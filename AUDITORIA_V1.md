# Auditoria da V1 — Juris Desktop 0.1.0

_Data: 02/11/2026 · Auditor: Claude Code (Opus 5.5) · Base: tag `v0.1.0` (commit `680752a`)_

## 1. Localização e estado
| Item | Valor |
|---|---|
| Projeto | `C:\Users\Matheus\Desktop\Projetos\JurisDesktop` |
| Repositório | https://github.com/mmatheusrod-hue/JurisDesktop (privado) |
| Versão preservada | tag `v0.1.0` → `680752a` (branch `main` intocada) |
| Branch de desenvolvimento V2 | `feature/v2-automacao-juridica` |
| Executáveis V1 arquivados | `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-releases\v0.1.0\` (SHA-256 iguais aos registrados em `docs/RESULTADOS_TESTES.md`) |
| App instalado | `%LOCALAPPDATA%\Programs\JurisDesktop` (0.1.0) |
| Dados reais do usuário | `%APPDATA%\Juris Desktop\juris.db` — contém apenas o perfil (0 clientes/processos/prazos em 02/11/2026) |
| Backup dos dados antes da V2 | `%APPDATA%\Juris Desktop\backups\pre-v2-20261102T203827.jdbackup` e cópia em `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-backups\` (integrity_check = ok) |

## 2. Arquitetura (resumo; detalhes em `docs/ARQUITETURA.md`)
Electron 45 + React 19 + TypeScript; SQLite nativo `node:sqlite` com migrações por `PRAGMA user_version` (esquema v1); esbuild (processo principal) + Vite (interface); electron-builder (NSIS + portátil). Camadas: `src/shared` (regras puras), `src/main/store` (repositórios), `src/main/services` (conectores), `src/main/api.ts` (IPC), `src/renderer` (telas).

## 3. Testes executados nesta auditoria
| Suite | Resultado |
|---|---|
| Checagem de tipos | sem erros |
| Unitários (`npm test`) | **50/50** (45 da V1 + 5 do monitor DJEN) |
| E2E no Electron (`npm run test:e2e`) | **16/16** (15 da V1 + monitor DJEN com servidor simulado) |
| E2E no app instalado (V1, mesmo dia) | 17/17, com DataJud e Banco Central reais |

## 4. Funcionalidades efetivamente operantes na V1
Perfil local por OAB/UF · painel · processos por número CNJ (validação, tribunal pelo número, CSV) · DataJud por número (opt-in) · movimentações e Mapa do Processo · Central de Prazos (cálculo sugerido CPC, confirmação com fonte, histórico, evidência) · alertas Windows/bandeja · sugestões de prazo por regras · tarefas · agenda + .ics · clientes (CPF/CNPJ, BrasilAPI) · publicações DJEN por OAB (manual) · documentos e 5 modelos (PDF/DOCX) · calculadora de atualização monetária (BCB/SGS) e de prazo · auditoria da rotina · backup/restauração · IA opcional.

## 5. Falhas e limitações encontradas
| # | Severidade | Achado | Situação |
|---|---|---|---|
| 1 | **Crítica (produto)** | Dependência de cadastro manual de processos: não há descoberta automática por OAB. O DJEN só é consultado quando o usuário clica. | Em correção na V2 (monitor diário já implementado nesta branch; descoberta por OAB é a prioridade) |
| 2 | Alta | Motor de prazos cobre só o CPC (dias úteis). Não há regras de CPP, CLT, Juizados, JEF nem calendários estaduais/municipais por tribunal. | Pendente (V2, etapa 4) |
| 3 | Alta | Movimentações e publicações novas não geram pendência de conferência automática. Só há sugestão sob demanda. | Pendente (V2, etapa 4) |
| 4 | Média | Calculadoras limitadas a atualização monetária/juros e contagem de prazo; faltam as áreas previdenciária, penal, trabalhista, bancária, família e imobiliária. | Pendente (V2, etapa 5) |
| 5 | Média | Biblioteca de modelos pequena (5 modelos), sem favoritos, histórico ou importação. | Pendente (V2, etapa 6) |
| 6 | Média | Não há pesquisa de jurisprudência. | Pendente (V2, etapa 6) |
| 7 | Média | Painel de consultas jurídicas inexistente (só CNPJ no cadastro e índices na calculadora). Não há câmbio. | Pendente (V2, etapa 5) |
| 8 | Média | Google Agenda só por exportação .ics (sem OAuth). | Pendente (V2, etapa 7) |
| 9 | Média | CRM sem funil de atendimento (lead → contratado) e sem integração com WhatsApp. | Pendente (V2, etapa 7) |
| 10 | Baixa | Banco não cifrado em disco; não há lixeira para exclusões. | Pendente |
| 11 | Corrigido | Caixa "Monitorar diariamente" não refletia o clique até recarregar (detectado pelo E2E). | Corrigido nesta branch |
| 12 | Corrigido na V1 | Rótulo do diálogo de confirmação sem associação ao campo (acessibilidade). | Corrigido |

## 6. Decisões de preservação
1. `main` e a tag `v0.1.0` não serão alteradas até a V2 ser validada. Todo o trabalho segue em `feature/v2-automacao-juridica`.
2. Migrações de banco somente **aditivas** (novas tabelas/colunas). Nunca apagar nem recriar o banco do usuário para corrigir erro de migração; antes de migrar, o app faz backup automático.
3. Executáveis V1 arquivados fora de `dist/`. A V2 terá versão 0.2.0 e nomes de arquivo próprios, sem sobrescrever a V1.
4. Funcionalidades da V1 continuam cobertas pelo E2E. Toda entrega da V2 roda a bateria inteira antes do build.
5. Regras inegociáveis mantidas: sem login/assinatura, OAB como identificação local (não autenticação), DataJud desligado por padrão (Portaria CNJ 374/2026), nenhuma API privada de terceiros.
