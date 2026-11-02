# Próximas tarefas

Concluídas nesta rodada: testes E2E (17/17), instalador e portátil, documentação (arquitetura, testes, licenças, README).

| # | Prioridade | Objetivo | Arquivos envolvidos | Critério de conclusão | Dependências | Testes necessários | Estado |
|---|---|---|---|---|---|---|---|
| 1 | P0 | Validar a instalação pelo `Setup.exe` | dist/, electron-builder.yml | Instala, cria atalhos, abre, desinstala mantendo dados | — | E2E com o exe instalado | **concluído** em 02/11/2026 (17/17 no app instalado); desinstalação não testada (app mantido instalado) |
| 2 | P0 | Publicar repositório privado no GitHub | .git | `git push` confirmado | — | `git ls-remote` | **concluído** (https://github.com/mmatheusrod-hue/JurisDesktop, privado) |
| 3 | P1 | Assinatura digital do executável | electron-builder.yml | SmartScreen sem alerta de fornecedor desconhecido | Certificado de assinatura de código | Instalação em máquina limpa | pendente |
| 4 | P1 | Monitoramento automático do DJEN (agendado, por dia) | src/main/scheduler.ts, services/djen.ts | Consulta diária respeitando 20 req/min, alerta de novas publicações | — | Unitários + E2E com DJEN simulado | pendente |
| 5 | P1 | Lixeira (exclusão reversível) para processos/clientes/documentos | src/main/store/*, telas | Exclusões vão para lixeira com restauração | — | Unitários + E2E | pendente |
| 6 | P1 | Calendários forenses por tribunal (importação de feriados/portarias) | src/shared/prazos.ts, Configurações | Importar lista de feriados por tribunal com fonte | Fonte oficial por tribunal | Unitários | pendente |
| 7 | P2 | Integração Google Agenda (OAuth) | services/, Configurações | Envio de eventos com consentimento | Client ID próprio e verificação Google | E2E com conta de teste | pendente |
| 8 | P2 | Cifra do banco em disco (SQLCipher ou similar) | src/main/db.ts | Banco cifrado com chave protegida por DPAPI | Avaliar módulo nativo | Unitários + E2E | pendente |
| 9 | P2 | Financeiro/honorários | novo módulo | Lançamentos por cliente/processo e relatórios | — | Unitários + E2E | pendente |
| 10 | P2 | Fornecedor licenciado de consulta processual por OAB | services/ | Conector desacoplado com contrato | Contratação | Testes com sandbox do fornecedor | pendente |
