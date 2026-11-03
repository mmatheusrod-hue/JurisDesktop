# Estado atual — Juris Desktop

_Atualizado em 02/11/2026 (V2 em andamento, versão 0.2.0 gerada e testada)._

## 1. Versões
| Versão | Onde | Situação |
|---|---|---|
| V1 0.1.0 | tag `v0.1.0`; executáveis em `C:\Users\Matheus\Desktop\Projetos\JurisDesktop-releases\v0.1.0\`; instalada no PC | Preservada, sem alterações |
| V2 0.2.0 | branch `feature/v2-automacao-juridica`; `dist/JurisDesktop-Setup-0.2.0.exe` e `dist/JurisDesktop-Portable-0.2.0.exe` | Testada (19/19 E2E no executável); **não instalada** sobre a V1 |

## 2. Implementado e testado na V2
- **Descoberta de processos pela OAB:**
  - varredura do DJEN dia a dia (30 dias a 12 meses), respeitando 20 req/min, com espera após 429, cancelamento e retomada;
  - deduplicação, reconhecimento de processos já cadastrados, revisão, importação com as comunicações virando movimentações, e lista de ignorados;
  - tela de sincronização com fontes declaradas e cobertura parcial explícita.
- **Monitoramento diário do DJEN (opcional):** publicações novas são registradas e vinculadas aos processos, com alerta e notificação; processos novos vão para revisão.
- **Registro de conectores** com cobertura, autenticação, licença e limites (DJEN, DataJud, CSV, fornecedor licenciado).
- **Migração v2 aditiva** com backup automático pré-migração, testada com um banco V1 populado.
- Endurecimento de interface: estado imediato de caixas de seleção e rótulos acessíveis.

## 3. REA (etapa obrigatória)
REA 6.8.0 instalado de forma isolada (Node portátil, sem scripts de instalação, sem setup global) e validado. Foram 65 evidências reais: 5 no nosso app e 60 na conta Jusfy do usuário. `REA_ANALISE_STATUS=CONCLUIDA_COM_LIMITES` (a fonte de dados do servidor da Jusfy e os iframes não são observáveis). Relatórios em `docs/REA/`.

## 4. Testes
56 unitários e 19 E2E no executável 0.2.0 (inclui DataJud e Banco Central reais). Detalhes em `docs/RESULTADOS_TESTES.md`.

## 5. Não testado / pendente
- Varredura real pela OAB do usuário contra o DJEN de produção (testada só com DJEN simulado, para não consultar dados de terceiros sem a decisão do usuário).
- Itens planejados da V2: ver `PROXIMAS_TAREFAS.md` e `docs/REA/COMPARATIVO_JUSFY_JURISDESKTOP.md`.

## 6. Ferramentas locais (fora do Git)
`C:\Users\Matheus\Desktop\Projetos\JurisDesktop-tools\`:
- `node\` (Node 24.22.2 portátil);
- `rea\` (REA 6.8.0);
- `chrome-perfil-jusfy\` (perfil isolado);
- `rea-evidencias\` (evidências brutas, contêm dados pessoais);
- scripts `cdp-nav.mjs`, `explorar-jusfy.mjs`, `rea-modulos.sh`, `gerar-evidencias.mjs`.

Referências clonadas em `C:\Users\Matheus\Desktop\Projetos\_referencias\`.

## 7. Último commit / remoto
Ver `git log -1`. Remoto privado: https://github.com/mmatheusrod-hue/JurisDesktop.

## 8. Próxima atividade
`PROXIMAS_TAREFAS.md`, item 1.
