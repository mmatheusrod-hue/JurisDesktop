# Módulo Processos / descoberta por OAB — Jusfy observada (PRIORIDADE MÁXIMA)

_Data: 02/11/2026 · Conta do usuário (plano Black) · Ferramentas REA: `inspect-web-page` (acessibilidade e formatos JSON), `observe-web-session`, `capture-web-screenshot` · Interação: usuário, navegação CDP e Playwright em aba própria. Evidências: ver `EVIDENCIAS.md` (estados "Processos", "processo-detalhe", "Dashboard")._

## 1. Rotas observadas
| Rota | Função | Evidência |
|---|---|---|
| `/jusprocessos-v2/meus-processos` | Lista "Meus processos" | `ev_0b5ea755…`, `ev_3a84c9c7…` |
| `/jusprocessos-v2/meus-processos/configuracoes` | "Gerenciar minhas OABs" | `ev_bc6b61e1…` |
| `/jusprocessos-v2/meus-processos/adicao-cnj` | "Adicionar Processos pelo CNJ" | `ev_a3520cf1…` |
| `/jusprocessos-v2/meus-processos/mapa/:id` | "Mapa do Caso" (detalhe) | `ev_d129d1d0…` e abas |

## 2. Fatos observados
**Como a OAB é informada**
- Página **"Gerenciar minhas OABs"**, com a seção **"OABs monitoradas"** e o botão **"Adicionar OAB"**. A conta aceita mais de uma OAB: a lista de processos tem o filtro "Todas as OABs" e um seletor por OAB.
- O menu "Adicionar processo" oferece dois caminhos: **"Adicionar nova OAB"** e **"Adicionar pelo CNJ"**.

**Descoberta e sincronização**
- Aviso na lista: **"Os processos das suas OABs foram adicionados"**. Para a OAB do usuário, a lista mostrava **161 processos** sem nenhum cadastro manual.
- Os processos vieram de vários tribunais e instâncias (TJ-SP 1ª instância, TRT-15 2ª instância e, segundo o Dashboard, também TRF3).
- O Dashboard anuncia **"Seus 50 processos mais recentes já monitorados"**.

**Descoberta é separada do monitoramento**
- Cada linha mostra o estado **"Monitorado"**.
- Há seleção em lote ("Selecionar todos os processos", "20 processos selecionados") com as ações **"Monitorar"** e **"Excluir"**, e o botão **"Monitorar mais processos"**.
- O plano exibe "Monitoramento ilimitado".

**Adição por CNJ**
- Formulário **"Adicionar CNJs"** (vários números) com o botão **"Monitorar processos"**, ou seja, adicionar já implica monitorar.

**Filtros**
- Modal com **Localização**, **Tipo** e **Andamento** e os botões Limpar/Aplicar.

**Listagem**
- Cada linha mostra o tribunal com a instância e as partes no formato "A X B". A lista é paginada.

**Detalhe ("Mapa do Caso")**
- Ações: copiar número, **pausar monitoramento**, excluir, **vincular cliente**.
- Abas: **Movimentações**, **Prazos/Tarefas** e **Documentos**. A aba Movimentações tem os filtros **Todos / Andamentos / Publicações**.
- Botão "+ Criar prazo".
- **Mapa visual** com "Layout automático", zoom e "Ajustar à tela".
- Aviso de "busca de publicações" sobre o processo.

**Clientes encontrados (Dashboard)**
- As partes dos processos aparecem como sugestão: "Adicionar *nome* aos meus clientes" ou "Ignorar", e há o botão "Adicionar todos".

**Tratamento de erros**
- Rota inexistente leva a `/error/error-v1` ("404 – OOPS! Something went wrong here").

## 3. Pontos não observáveis (desconhecidos)
- **Fonte dos dados da descoberta.** O navegador só fala com o próprio servidor da Jusfy. Na carga da lista, as 39 requisições observadas na origem da página eram recursos estáticos, e as chamadas de dados (outra origem) ficam fora da observação do REA. **Não é possível afirmar** se a Jusfy usa DJEN, tribunais, DataJud ou fornecedor licenciado.
- Frequência de atualização do monitoramento e critério dos "50 mais recentes".
- Cobertura real (tribunais sem publicação no DJEN, processos sigilosos).

## 4. Hipóteses (não confirmadas)
- O conjunto encontrado (vários tribunais e instâncias, inclusive 2º grau trabalhista) é **compatível** com descoberta a partir de comunicações publicadas para a OAB. É hipótese, sem evidência da fonte.

## 5. Consequências para o Juris Desktop (implementação independente)
| Comportamento de referência | Implementação própria na V2 | Situação |
|---|---|---|
| Descoberta automática pela OAB | Varredura do **DJEN** (API pública) dia a dia pela OAB do perfil, com cobertura declarada como parcial | **Implementado e testado** (unitários + E2E com DJEN simulado) |
| Separar "descoberto" de "monitorado" | Lista "Para revisar / Em Meus processos / Ignorados" e importação seletiva | Implementado |
| Monitoramento contínuo | Monitor diário do DJEN (opcional) que registra publicações e aponta processos novos | Implementado |
| Várias OABs por conta | Hoje 1 OAB por perfil | **Pendente** (próxima etapa) |
| Adição por vários CNJs de uma vez | Cadastro unitário + importação CSV | Pendente: colar vários CNJs |
| Filtros Localização/Tipo/Andamento | Filtros por situação/sincronização/busca | Ampliar |
| Movimentações com filtro Andamentos/Publicações | Movimentações com origem (manual, datajud, djen) | Ampliar: filtro por origem |
| Clientes encontrados a partir das partes | — | **Pendente** (o DJEN traz `destinatarios`; usar com consentimento) |
| Mapa visual do caso | "Mapa do processo" em linha do tempo | Existente (formato próprio) |
