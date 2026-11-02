# Mapa de APIs e fontes de dados — Juris Desktop

> **Escopo.** Levantamento técnico das fontes de dados públicas ou autorizadas que o Juris Desktop (app Windows Electron + React + SQLite local, sem login, perfil local identificado por número/UF da OAB — que **não** é credencial) pode consumir.
>
> **Quando foi feito.** 02/11/2026 (segunda-feira, feriado nacional de Finados), das 11:31 às 12:02 (horário de Brasília, UTC−3), ou seja, 14:31–15:02 UTC. Os horários do registro de testes estão em **UTC**.
>
> **Como foi feito.** Requisições reais com `curl 8.21.0` (Git Bash, Windows 11). O JSON foi analisado localmente com Node.js. Nada foi instalado e nenhuma conta foi criada. Não usei credenciais privadas, cookies nem endpoints internos sem documentação. Captchas e desafios anti-robô foram apenas **registrados**, nunca contornados.
>
> **Dados pessoais.** As respostas do DJEN trazem nomes de partes e advogados. Este documento registra **só nomes de campos, contagens e metadados**. Os números de processo citados vêm de amostras aleatórias da API pública do DataJud.
>
> **Aviso.** Este é um parecer de engenharia, não jurídico. Antes de distribuir comercialmente qualquer conector baseado em DataJud, uma pessoa da área jurídica deve validar as conclusões sobre a Portaria CNJ 160/2020 e a Portaria CNJ 374/2026.

---

## 1. Tabela-resumo

| Fonte | URL / documentação | Autenticação | Custo | Cobertura (testada) | Classificação |
|---|---|---|---|---|---|
| **API Pública DataJud (CNJ)** | https://datajud-wiki.cnj.jus.br/api-publica/ · base `https://api-publica.datajud.cnj.jus.br/` | Header `Authorization: APIKey <chave pública>`; a chave fica publicada na wiki e pode mudar | Gratuita | 91 aliases na wiki. 90 respondem; `tre-dft` responde 404 e o correto é `tre-df`. **STF não existe** (404). Metadados de capa e movimentos, sem partes nem advogados. Defasagem de 7 a 27 dias medida | **permitida apenas para determinadas finalidades** (uso legal, **não comercial** e autorizado; citação obrigatória — Port. 374/2026) |
| **DJEN / Comunica PJe — API pública** | https://comunicaapi.pje.jus.br/swagger/index.html (spec `/swagger/djen.yml` v1.0.4) | Nenhuma nas consultas (GET); login só para tribunais | Gratuita | 93 siglas no endpoint `/tribunal`. **Ausentes: STF, TRE-PB e TRE-RR.** O histórico varia por tribunal (TJSP só a partir de ~05/2025) | **gratuita e utilizável dentro de suas condições** (rate limit de 20 req/janela por IP; uso abusivo leva a bloqueio; LGPD) |
| Cadastro Nacional dos Advogados (CNA/OAB) | https://cna.oab.org.br/ | — | — | Sem API pública. Integração só por acordo de cooperação (tribunais) | **não disponível ou incompatível** |
| Consultas públicas dos tribunais (e-SAJ, PJe, eproc) por OAB | ex.: https://esaj.tjsp.jus.br/cpopg/open.do | — | — | O e-SAJ/TJSP tem opção "OAB" no formulário. Não há API documentada, as páginas são SPA ou formulários e há captcha em vários portais | **não disponível ou incompatível** (para automação) |
| Portal Jus.br (PDPJ) | https://www.jus.br/ | gov.br nível ouro ou certificado digital | Gratuito | Consulta unificada por OAB **para o próprio advogado logado**. Não há API para terceiros | **exige credencial própria** (uso manual no navegador) |
| **BCB SGS (séries temporais)** | `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados` | Nenhuma | Gratuita (licença ODbL) | IPCA, INPC, IGP-M, IPCA-E, IPCA-15, Selic, TR e poupança testados (HTTP 200) | **gratuita e utilizável dentro de suas condições** (janela máxima de 10 anos em séries diárias; atribuição) |
| IBGE SIDRA (alternativa para IPCA/INPC/IPCA-15) | https://apisidra.ibge.gov.br/ | Nenhuma | Gratuita | Tabelas 7060, 7062 e 7063 testadas (200) | **gratuita e utilizável dentro de suas condições** (termos não revisados neste levantamento) |
| Tabela Prática TJSP / Manual CJF (SICOM) | https://www.tjsp.jus.br/PrimeiraInstancia/CalculosJudiciais · https://sicom.cjf.jus.br/sicomIndex.php | — | Gratuita | TJSP: PDF mensal. CJF: manual em PDF e sistema web. Nenhum dos dois tem API | **gratuita e utilizável dentro de suas condições** (só como referência e validação; não há formato de máquina) |
| **BrasilAPI — Feriados** | `https://brasilapi.com.br/api/feriados/v1/{ano}` | Nenhuma | Gratuita | Só feriados nacionais (2026 e 2027 testados), anos de 1900 a 2199 | **gratuita e utilizável dentro de suas condições** (beta; proibido crawling) |
| BrasilAPI CNPJ / minhareceita / ReceitaWS | `https://brasilapi.com.br/api/cnpj/v1/{cnpj}` · `https://minhareceita.org/{cnpj}` · `https://receitaws.com.br/v1/cnpj/{cnpj}` | Nenhuma (plano gratuito) | Gratuitas (ReceitaWS: 3 req/min; plano comercial pago) | Dados públicos da Receita Federal | **gratuita e utilizável dentro de suas condições** |
| Google Calendar API | https://developers.google.com/workspace/calendar | OAuth 2.0 com client ID próprio ("Desktop app") e PKCE | Sem custo de licença (cotas do projeto; cobrança não verificada) | — | **exige credencial própria** |
| Exportação .ics (RFC 5545) | RFC 5545 · importação: https://support.google.com/calendar/answer/37118 | Nenhuma | Gratuita | Importável no Google Agenda (computador), Outlook etc. | **gratuita e utilizável dentro de suas condições** |
| STJ — Portal de Dados Abertos | https://dadosabertos.web.stj.jus.br/ (CKAN) | Nenhuma | Gratuita (CC-BY) | Espelhos de acórdãos (JSON mensal), precedentes qualificados (CSV) | **gratuita e utilizável dentro de suas condições** (carga em lote; não é busca) |
| STF / TST / CJF Jurisprudência Unificada / STJ SCON / e-SAJ cjsg / LexML SRU | portais | — | — | Portais SPA, com captcha ou com desafio anti-robô. Nenhuma API pública de busca documentada foi localizada | **não disponível ou incompatível** |
| Provedores de IA (Anthropic, OpenAI) | consoles dos provedores | Chave de API do próprio usuário | Pago, por uso | — | **exige credencial própria** (com cobrança ao usuário) |
| Fornecedores licenciados (Escavador, Jusbrasil/Digesto, Judit, Codilo) | api.escavador.com/docs · api.jusbrasil.com.br/docs · docs.judit.io · docs.codilo.com.br | Token por contrato | Pago (créditos, contrato) | Prometem consulta por OAB, CPF/CNPJ e CNJ (alegação dos fornecedores, não verificada) | **exige licença ou contratação** |

---

## 2. API Pública do DataJud (CNJ)

### 2.1 Documentação oficial
- Wiki: https://datajud-wiki.cnj.jus.br/api-publica/ (páginas: Termo de Uso, Acesso, Endpoints, Exemplos 1 a 3, Glossário e Considerações Finais). O WebFetch levou HTTP 403; com `curl` e User-Agent de navegador, todas as páginas responderam 200.
- Página do CNJ: https://www.cnj.jus.br/sistemas/datajud/api-publica/
- Termo de Uso v1.2 (27/11/2023): https://formularios.cnj.jus.br/wp-content/uploads/2023/11/Termos-de-uso-api-publica-V1.2.pdf
- A wiki descreve a API como em "fase Beta", com suporte a "parâmetros de buscas e agregações no padrão do Elasticsearch".

### 2.2 Autenticação — APIKey pública vigente
- **Onde está publicada:** https://datajud-wiki.cnj.jus.br/api-publica/acesso (lida em 02/11/2026 às 14:31 UTC).
- **Valor publicado, copiado literalmente:**

```
Authorization: APIKey cDZHYzlZa0JadVREZDJCendQbXY6SkJlTzNjLV9TRENyQk1RdnFKZGRQdw==
```

- **Aviso oficial, em resumo:** a chave é gerada pelo DPJ/CNJ, a vigente fica sempre nessa seção da wiki e "poderá ser alterada pelo CNJ a qualquer momento".
- **Para a implementação:** guardar a chave em configuração editável, nunca fixa no código. Quando vier `401 security_exception`, avisar o usuário que a chave pode ter mudado e apontar para a URL acima.
- Testes de erro: sem chave → `401` ("missing authentication credentials"); chave inválida → `401` ("API key: invalid ApiKey value").

### 2.3 URL base e padrão de endpoint
- Base: `https://api-publica.datajud.cnj.jus.br/`
- Endpoint: `POST https://api-publica.datajud.cnj.jus.br/api_publica_{alias}/_search`
- Headers: `Authorization: APIKey <chave>` e `Content-Type: application/json`
- O nome do índice retornado em `_index` é `api_publica_{alias}`.

### 2.4 Lista completa de aliases (wiki, conferida em 02/11/2026 com `size:0`)
Resultado: **90 respondem HTTP 200 e 1 responde HTTP 404.**

| Segmento | Aliases (sufixo de `api_publica_`) |
|---|---|
| Tribunais Superiores (4) | `tst`, `tse`, `stj`, `stm` — **não há `stf`** (testado: `404 index_not_found_exception`) |
| Justiça Federal (6) | `trf1`, `trf2`, `trf3`, `trf4`, `trf5`, `trf6` |
| Justiça Estadual (27) | `tjac`, `tjal`, `tjam`, `tjap`, `tjba`, `tjce`, `tjdft`, `tjes`, `tjgo`, `tjma`, `tjmg`, `tjms`, `tjmt`, `tjpa`, `tjpb`, `tjpe`, `tjpi`, `tjpr`, `tjrj`, `tjrn`, `tjro`, `tjrr`, `tjrs`, `tjsc`, `tjse`, `tjsp`, `tjto` |
| Justiça do Trabalho (24) | `trt1` … `trt24` |
| Justiça Eleitoral (27) | `tre-ac`, `tre-al`, `tre-am`, `tre-ap`, `tre-ba`, `tre-ce`, **`tre-df`** (a wiki publica `tre-dft`, que dá **404**; `tre-df` dá 200 com 6.478 docs), `tre-es`, `tre-go`, `tre-ma`, `tre-mg`, `tre-ms`, `tre-mt`, `tre-pa`, `tre-pb`, `tre-pe`, `tre-pi`, `tre-pr`, `tre-rj`, `tre-rn`, `tre-ro`, `tre-rr`, `tre-rs`, `tre-sc`, `tre-se`, `tre-sp`, `tre-to` |
| Justiça Militar estadual (3) | `tjmmg`, `tjmrs`, `tjmsp` |

Observação: na wiki, a linha de `tre-ba` aparece rotulada "Tribunal de Justiça da Bahia" (erro de rótulo), mas o alias é `tre-ba` e funciona.

### 2.5 Formato da consulta (Elasticsearch Query DSL)
- **Por número, que é o caso principal:** 20 dígitos **sem pontuação**.

```json
{ "query": { "match": { "numeroProcesso": "00215352920194013500" } } }
```

  - O número com máscara (`0021535-29.2019.4.01.3500`) devolveu **0 resultados**. É preciso remover tudo que não for dígito antes de consultar.
  - Um mesmo número pode trazer **vários documentos**, um por grau ou instância. Exemplo testado no TRF1: `TRF1_G1_…` (Execução Fiscal) e `TRF1_G2_…` (Apelação Cível).
- Outros exemplos oficiais: `bool.must` com `match` em `classe.codigo` e `orgaoJulgador.codigo`.
- Agregações funcionam. Testado: `terms` em `classe.nome.keyword`, com HTTP 200.
- O roteamento é por tribunal: não existe endpoint nacional único. Para um número CNJ `NNNNNNN-DD.AAAA.J.TR.OOOO`, o segmento `J` e o código `TR` indicam o alias. Exemplos: `8.26` → `tjsp`; `4.01` → `trf1`; `5.02` → `trt2`; `6.07` → `tre-df`. Esse mapeamento é inferência, vale validar.

### 2.6 Paginação e limites
- `size` vai de 10 (padrão) até **10.000**, e `from + size ≤ 10.000`. Testado: `size: 10001` → `400 illegal_argument_exception` ("Result window is too large").
- Para volumes maiores, usar **`search_after`** com `sort` em `@timestamp` (como na wiki). Testado e funcionando.
  - **Atenção:** há documentos com `@timestamp` idêntico; no teste vieram 2 documentos com o mesmo valor de `sort`. Use desempate: `"sort":[{"@timestamp":{"order":"asc"}},{"id.keyword":{"order":"asc"}}]`, testado com HTTP 200, em que `sort` volta como `[1735919145774,"TRE-DF_G1_…"]`.
- **Limite de taxa (Termo de Uso, cláusula 3.13):** "não realizar mais de **120 requisições por minuto**", salvo autorização escrita do CNJ. O CNJ pode limitar por usuário ou chave sem aviso (3.14). As respostas não trazem cabeçalhos de rate limit.
- **Latência medida:** de 7 a 55 s por consulta (TJSP: 37 a 54 s; TRF1: 14 a 52 s). O conector deve rodar no processo *main* do Electron, de forma assíncrona, com timeout de 90 a 120 s e indicação de progresso.

### 2.7 Campos da resposta (nomes exatos observados em 02/11/2026)
Envelope Elasticsearch: `took`, `timed_out`, `_shards{total,successful,skipped,failed}`, `hits.total{value,relation}`, `hits.max_score`, `hits.hits[]{_index,_id,_score,_source,sort?}`.

`_source`, como união dos campos de 50 documentos recentes de TJSP, TRF4, TRT15 e STJ mais os testes por número:

| Campo | Tipo observado | Observação |
|---|---|---|
| `id` | string | Ex.: `TRF1_G2_00215352920194013500`. O formato observado é `TRIBUNAL_GRAU_NUMERO`; a wiki mostra um formato antigo com classe e órgão |
| `tribunal` | string | Sigla, ex. `TJSP` |
| `grau` | string | `G1`, `G2`, `JE`, `SUP`… |
| `numeroProcesso` | string | 20 dígitos sem máscara |
| `dataAjuizamento` | string | **Observado `yyyyMMddHHmmss`** (ex.: `20260710124012`); a wiki mostra ISO-8601. O parser precisa aceitar os dois |
| `nivelSigilo` | number | Sempre 0 na amostra |
| `orgaoJulgador.codigo` | number | |
| `orgaoJulgador.nome` | string | |
| `orgaoJulgador.codigoMunicipioIBGE` | number | |
| `classe.codigo` / `classe.nome` | number / string | TPU |
| `sistema.codigo` / `sistema.nome` | number / string | **Pouco confiável:** veio `Projudi` em documentos do TJSP e do TRF4 e `Inválido` no STJ |
| `formato.codigo` / `formato.nome` | number / string | ex.: `1` / `Eletrônico` |
| `assuntos[].codigo` / `assuntos[].nome` | number / string | A wiki mostra casos de **array aninhado** (`[[{…}]]`); tratar os dois formatos |
| `movimentos[].codigo` | number | TPU |
| `movimentos[].nome` | string | |
| `movimentos[].dataHora` | string ISO | ex.: `2026-07-10T13:31:55.000Z` |
| `movimentos[].complementosTabelados[].codigo` | number | |
| `movimentos[].complementosTabelados[].descricao` | string | ex.: `tipo_de_distribuicao_redistribuicao` |
| `movimentos[].complementosTabelados[].valor` | number | |
| `movimentos[].complementosTabelados[].nome` | string | ex.: `sorteio` |
| `movimentos[].orgaoJulgador.codigo` | **string** | O glossário documenta `codigoOrgao`; o observado é `codigo` (string) |
| `movimentos[].orgaoJulgador.nome` | string | O glossário documenta `nomeOrgao`; o observado é `nome` |
| `dataHoraUltimaAtualizacao` | string ISO | Controle interno |
| `@timestamp` | string ISO | Controle interno; usado em `sort`/`search_after` |

### 2.8 Partes, advogados e OAB
- **Não existe busca por advogado ou OAB.** Nenhum campo de advogado, OAB ou parte aparece nos documentos.
- Teste com `exists` no TRF1 (12.901.808 documentos): `partes` = 0, `advogados` = 0, `poloAtivo` = 0.
- A Portaria 374/2026 (art. 3º, XI) prevê "polo ativo e polo passivo, **quando pessoas jurídicas**", mas o campo **ainda não aparecia** em 02/11/2026. Mesmo quando for implementado, não incluirá advogados.

### 2.9 Sigilo e defasagem
- Processos em segredo de justiça ficam fora: a Portaria 160/2020, art. 4º, parágrafo único, previa a exclusão; a 374/2026 fala em "excluídos ou anonimizados". Teste com `nivelSigilo > 0`: **0 documentos** no TRF1 e no TJDFT.
- **Defasagem medida** pelo `@timestamp` mais recente em 02/11/2026: TJSP e STJ em 26/10 (cerca de 7 dias), TRE-SP em 24/10, TJRJ em 16/10, TRT2 em 15/10 e TJMMG em 06/10 (cerca de 27 dias).
- A Portaria 374/2026 manda os tribunais enviarem os dados **diariamente**, com prazo de **180 dias** a partir da publicação (DJe de 19/08/2026), ou seja, por volta de 15/02/2027 em contagem simples. Até lá valem as remessas mensais herdadas, o que explica a defasagem.
- O CNJ não garante precisão, integridade nem atualidade (Termo 3.6; Port. 374, art. 4º, §6º).

### 2.10 Restrições normativas e termos de uso
- **Portaria CNJ nº 160, de 09/09/2020:** https://atos.cnj.jus.br/atos/detalhar/3453 (situação: "Alterado"). Fixou o cronograma de saneamento e regulamentou o acesso público por API. O art. 4º original lista os dados da API e exclui os processos em segredo de justiça. Foi alterada pelas Portarias 91/2021, 217/2024 e 374/2026.
- **Portaria CNJ nº 374, de 14/08/2026: EXISTE e foi localizada em fonte oficial.** https://atos.cnj.jus.br/atos/detalhar/6972 (situação: "Vigente"; fonte: DJe/CNJ n. 196/2026, de 19/08/2026, p. 8-10; SEI 15707/2026; assinada pelo Min. Edson Fachin). Ela altera a 160/2020:
  - art. 1º: remessa **diária** (prazo de 180 dias);
  - art. 2º: saneamento contínuo;
  - art. 3º: conteúdo mínimo da API e das bases abertas, incluindo polos quando pessoas jurídicas; segredo de justiça excluído ou anonimizado;
  - **art. 4º, regras de uso:**
    - §1º: usar implica sujeição integral às regras;
    - **§2º: dados "exclusivamente para fins legais, não comerciais e autorizados";**
    - **§3º: "É vedada a modificação, distribuição, venda ou qualquer tipo de exploração comercial dos dados disponibilizados";**
    - §4º: a responsabilidade é de quem consome;
    - **§5º: é obrigatória a citação do CNJ e do DataJud como fontes "em quaisquer publicações, painéis, aplicativos ou estudos";**
    - §6º: os dados refletem as remessas dos tribunais;
  - revoga o art. 2º-B, o art. 5º e o Anexo da 160/2020.
- **Termo de Uso v1.2 (27/11/2023), pontos principais:**
  - aceitação tácita ao usar (1.1 e 1.2);
  - **uso não comercial (3.3);**
  - **proibição de modificar, distribuir, vender ou explorar comercialmente a API ou informação derivada (3.8);**
  - dar ciência ao CNJ de estudos e documentos publicados (3.9);
  - o CNJ pode interromper a API e revogar acesso sem aviso (3.4);
  - não coletar dados pessoais de terceiros (3.11);
  - **até 120 req/min (3.13);**
  - não contornar a segurança (3.17);
  - LGPD: não compartilhar dados pessoais, nem cruzá-los, salvo o que a LGPD permite (4.1 a 4.6);
  - foro de Brasília/DF.
- **Finalidades citadas como permitidas pelo CNJ** (wiki e página do CNJ): pesquisa acadêmica, "desenvolvimento de aplicativos que facilitem o acesso à informação jurídica" e análise de tendências, sempre "observando os critérios estabelecidos no Termo de Uso".

### 2.11 Recomendação para o Juris Desktop
- **Conector desacoplado, desativado por padrão.**
  - Se o Juris Desktop for distribuído **gratuitamente e sem exploração comercial**, o conector pode ser ativado pelo usuário, com aceite explícito do Termo e exibição de "Fonte: CNJ — DataJud" em toda tela, relatório ou exportação que use esses dados (§5º).
  - Se o produto for **comercial** (venda, assinatura ou publicidade), **não ativar** sem autorização escrita do CNJ/DPJ ou parecer jurídico. A Portaria 374/2026 transformou a vedação comercial do Termo em norma.
- Uso técnico: consultar **sob demanda** por número de processo (não varrer índices); limitar a no máximo 60 req/min por instalação; guardar cache local com `dataHoraUltimaAtualizacao`; exibir a defasagem ("dados podem estar até ~4 semanas desatualizados") e nunca usar o DataJud como fonte de prazo.

---

## 3. DJEN / Comunica PJe — comunicações processuais (fonte candidata para monitoramento por OAB)

### 3.1 Documentação oficial
- Swagger: https://comunicaapi.pje.jus.br/swagger/index.html. Spec OpenAPI 3.0.1 em `https://comunicaapi.pje.jus.br/swagger/djen.yml`, título "Diário de Justiça Eletrônico Nacional e Plataforma de Editais (DJEN)", **versão 1.0.4**, "Última atualização em 04-03-2026". O campo de licença aponta para a Resolução CNJ 455/2022.
- A spec diz: "Endpoints sem cadeado não exigem autenticação. Endpoints autenticados e de login são de uso exclusivo pelos Tribunais. Uso abusivo está sujeito a bloqueios."
- Interface web: https://comunica.pje.jus.br/ (SPA Angular).
- Normas:
  - **Resolução CNJ 455/2022** (https://atos.cnj.jus.br/atos/detalhar/4509), arts. 11 a 14:
    - art. 11, §2º: o DJEN substitui qualquer outro meio oficial de intimação, **exceto vista ou intimação pessoal, que vai para o Domicílio Judicial Eletrônico**;
    - art. 12, §1º: a publicação deve conter tribunal, órgão, número único, partes, advogados e **números de OAB**;
    - art. 13: o que é publicado;
    - **art. 27: as normas "não alcançam o Supremo Tribunal Federal".**
  - **Resolução CNJ 569/2024** (https://atos.cnj.jus.br/atos/detalhar/5691; DJe 186/2024, de 15/08/2024): prazos contados a partir da publicação no DJEN (art. 224, §§1º e 2º, CPC). Segundo notícia do TRT-3 de 09/05/2025, essa regra vale desde **16/05/2025**.
  - Resolução 624/2025: altera a 455/2022.

### 3.2 Endpoint de consulta
`GET https://comunicaapi.pje.jus.br/api/v1/comunicacao?{parâmetros}` — sem autenticação.

| Parâmetro (spec) | Formato | Observações dos testes |
|---|---|---|
| `numeroOab` | string | Filtro **exato** combinado com `ufOab` (ver 3.6) |
| `ufOab` | string | ex.: `SP` |
| `nomeAdvogado` | string | Busca textual (limite de 10.000 resultados) |
| `nomeParte` | string | Busca textual |
| `numeroProcesso` | string | Aceita **com ou sem máscara** (os dois testes devolveram os mesmos 3 itens) |
| `dataDisponibilizacaoInicio` / `dataDisponibilizacaoFim` | `yyyy-mm-dd` | Data em `dd/mm/aaaa` devolveu **HTTP 500** com a mensagem enganosa "O sistema está muito ocupado. Tente novamente mais tarde." |
| `siglaTribunal` | string | ex.: `TJSP`, `TRF1` |
| `numeroComunicacao` | number | |
| `pagina` | number | 1-based |
| `itensPorPagina` | number | Spec: "valores válidos: 5 e 100". Nos testes, `50` também funcionou |
| `orgaoId` | number | "Identificador interno do órgão" |
| `meio` | `E` \| `D` | Edital ou Diário |

A descrição da spec menciona ainda `texto` (busca textual), mas ele não aparece na lista formal de parâmetros.

Regras da spec:
- A pesquisa deve ter pelo menos um entre `siglaTribunal`, `texto`, `nomeParte`, `nomeAdvogado`, `numeroOab` e `numeroProcesso`, ou estar limitada a 5 `itensPorPagina`.
- Ficam **limitadas a 10.000 resultados**: buscas textuais ou por OAB, buscas com 5 ou menos itens por página, buscas com data inicial diferente da final e buscas por número de processo.

### 3.3 Campos de cada comunicação (nomes exatos)
Envelope: `status` (`"success"`), `message` (`"Sucesso"`), `count`, `items[]`.

| Campo | Na spec? | Exemplo ou tipo (sem dado pessoal) |
|---|---|---|
| `id` | sim | number, ex. `679078631` |
| `data_disponibilizacao` | sim | `2026-07-27` |
| `datadisponibilizacao` | sim | `27/07/2026` |
| `siglaTribunal` | sim | `TRF1` |
| `tipoComunicacao` | sim | `Intimação`, `Edital`, … |
| `nomeOrgao` | sim | Nome do órgão julgador (pode conter nome de magistrado) |
| `idOrgao` | **não** (observado) | number |
| `texto` | sim | Teor integral (HTML/texto, com nomes de partes e advogados) |
| `numero_processo` | sim | 20 dígitos |
| `numeroprocessocommascara` | sim | `0021535-29.2019.4.01.3500` |
| `meio` | sim | `D` ou `E` |
| `meiocompleto` | sim | `Diário de Justiça Eletrônico Nacional` |
| `link` | sim | URL do inteiro teor no sistema do tribunal (ex.: PJe 2º grau do TRF1) |
| `tipoDocumento` | sim | `Intimação`, `Intimação de pauta`, `Sentença`, `Outros`… |
| `nomeClasse` | sim | `APELAçãO CíVEL` (atenção a problemas de caixa e acentuação) |
| `codigoClasse` | sim | string, ex. `198` |
| `numeroComunicacao` | sim | number |
| `ativo` | sim | boolean |
| `hash` | sim | string (usada em `/comunicacao/{hash}/certidao`) |
| `status` | **não** (observado) | ex. `P` |
| `motivo_cancelamento` / `data_cancelamento` | **não** (observado) | `null` quando ativo |
| `destinatarios[]` | sim | `{ nome, polo, comunicacao_id }`. `polo`: `A` ativo, `P` passivo, `T` terceiro, `D` outros |
| `destinatarioadvogados[]` | sim | `{ id, comunicacao_id, advogado_id, created_at, updated_at, advogado: { id, nome, numero_oab, uf_oab } }` |

### 3.4 Paginação, contagem e limites de taxa
- Paginação por `pagina` e `itensPorPagina`. As páginas 1, 2 e 101 (100 itens cada; TJSP; 30/10/2026) vieram **sem sobreposição de `id`**.
- **`count` não é confiável como total.** Com 5 itens por página veio 10000 (teto); com 100 itens, 100; com 50 itens, 72871. Itere até `items.length < itensPorPagina`.
- **Rate limit por IP:** cabeçalhos `X-RateLimit-Limit: 20` e `X-RateLimit-Remaining`. A janela se recompôs em menos de 60 s nos testes (de 13 restantes às 14:44:06Z para 19 às 14:44:38Z).
  - A spec manda, ao receber 429, "aguardar 1 minuto".
  - "A utilização de múltiplos IPs por um mesmo cliente para contornar o controle da taxa de requisições é considerado uso abusivo e poderá resultar em bloqueios."
  - Não provoquei 429 de propósito.
- Respostas trazem `Access-Control-Allow-Origin: *` e `Cache-Control: max-age=120, private`, servidas via CloudFront (GRU).

### 3.5 Outros endpoints públicos
- `GET /api/v1/comunicacao/tribunal`: lista por UF com `uf`, `nomeEstado` e `instituicoes[]{sigla, nome, dataUltimoEnvio ("dd/mm/aaaa"), active?}`. Testado: 200.
- `GET /api/v1/comunicacao/{hash}/certidao`: certidão da comunicação. Não testado.
- `GET /api/v1/caderno/{sigla_tribunal}/{data}/{meio}`: metadados e **URL temporária (5 min)** do caderno compactado. Os cadernos do dia ficam disponíveis a partir das 03:00.
  - Testado `TRF1/2026-10-30/D`: `{tribunal, sigla_tribunal, meio, status:"Processado", versao:1, data, total_comunicacoes:45324, numero_paginas:46, tamanho_bytes:46989566, hash (SHA-256), url}`. O arquivo não foi baixado.

### 3.6 Testes do parâmetro OAB (só para verificar o formato; sem dados pessoais registrados)
- `numeroOab=999999&ufOab=SP` (período 26 a 30/10/2026) → 200, `count` 1478. **Todos os 100 itens da página** tinham um advogado com `numero_oab = "999999"` e `uf_oab = "SP"` (115 ocorrências, todas do TJSP). Conclusões:
  - (a) o filtro é **exato** em número e UF;
  - (b) existe **valor aparentemente genérico ("999999")** em registros de OAB do TJSP, um problema de qualidade de dados.
- `numeroOab=00000000&ufOab=SP` → 1 comunicação (TJRJ) com advogados de `numero_oab` **vazio** e `uf_oab` SP. Isso sugere normalização de zeros à esquerda (inferência, não documentada).
- **Para a implementação:** depois da consulta, **refiltrar localmente** e só aceitar comunicações em que `destinatarioadvogados[].advogado.numero_oab` (normalizado) e `uf_oab` batem com o perfil. Descartar números vazios ou genéricos.

### 3.7 Cobertura (avaliação honesta)
- O endpoint `/tribunal` listou 93 siglas, entre elas CJF, CNJ, PJeCor e SEEU.
  - **Ausentes:** **STF** (fora da Res. 455, art. 27), **TRE-PB** e **TRE-RR**.
  - Vários TREs tinham `dataUltimoEnvio` antigo: TRE-SC 16/12/2024, TRE-MS 18/06/2025, TRE-GO 31/07/2025, TRE-TO 21/08/2025, TRE-AL 23/01/2026.
- **O histórico varia por tribunal** (amostras de 1 dia, `itensPorPagina=5`):
  - **TJSP:** zero em 02/12/2024 e em 10/03/2025; com dados a partir de 15/05/2025;
  - **TJMG:** zero em 01/06/2021; com dados em 01/06/2023;
  - **TRF1:** com dados desde 01/06/2021, mas em volume baixo antes de 2025.
- **O que o DJEN não cobre:**
  - processos sem nenhuma publicação desde a adesão do tribunal;
  - intimações pessoais, citações e vistas (vão pelo **Domicílio Judicial Eletrônico**, que exige autenticação por CPF/CNPJ);
  - processos sigilosos (Res. 121/2010);
  - atos de tribunais que não publicam ou que pararam de enviar;
  - eventuais erros de cadastro de OAB nos sistemas dos tribunais.

### 3.8 Recomendação para o Juris Desktop
**Conector ativo**, que é o núcleo do "monitoramento de publicações e intimações por OAB":
- Consulta diária por `numeroOab` + `ufOab` com `dataDisponibilizacaoInicio = dataDisponibilizacaoFim` = dia útil (um dia por requisição), `itensPorPagina=100`, paginando até esgotar.
- Throttle de **no máximo 15 req/min por instalação**, com backoff de 60 s em 429 e de forma alguma rotação de IP.
- Deduplicação por `id`/`hash`; refiltro local da OAB; guardar `link` e `hash` (para a certidão).
- Para cada processo descoberto, oferecer acompanhamento por `numeroProcesso` no próprio DJEN.
- Avisar o usuário que o resultado **não substitui** a conferência no Domicílio Judicial Eletrônico e nos sistemas dos tribunais.
- LGPD: o teor traz dados pessoais de terceiros; guardar só localmente (SQLite), com opção de expurgo, sem enviar a terceiros nem a provedores de IA sem consentimento explícito.

---

## 4. Outras buscas por OAB

| Fonte | Achado | Automação | Recomendação |
|---|---|---|---|
| **CNA/OAB** (https://cna.oab.org.br/) | SPA Angular. **Nenhuma API pública documentada foi localizada.** O Provimento CFOAB 95/2000 (art. 4º, §1º, conforme busca) proíbe fornecer o cadastro a terceiros. Tribunais acessam por acordo de cooperação (ex.: ACT CNJ–OAB 50/2009) com chave individual, vedado repasse | Incompatível | **Não usar.** Só link para consulta manual do usuário |
| **e-SAJ TJSP — consulta processual 1º grau** (https://esaj.tjsp.jus.br/cpopg/open.do) | O formulário tem a opção **"OAB" (`NUMOAB`)**, além de número, parte, documento e nome do advogado. Não há API documentada. O HTML estático não tinha captcha, mas a página de jurisprudência (`cjsg`) tem **reCAPTCHA** | Raspagem não autorizada e frágil | **Não usar** automação; oferecer link "abrir no navegador" |
| **PJe — consulta pública** (ex.: https://pje1g.trf1.jus.br/consultapublica/…) | Hoje é SPA; a presença de captcha não pôde ser verificada sem executar JavaScript. Cada tribunal tem sua instância | Não documentado | **Não usar** automação |
| **eproc** (TRF4 e outros) | A consulta pública não respondeu no teste (timeout, HTTP 000) | — | **Não usar** |
| **Portal Jus.br** | Consulta unificada por OAB para **advogado autenticado** (gov.br ouro ou certificado). Não há API para aplicativos de terceiros | Exigiria credencial (proibido manipular senha) | Link "abrir no Jus.br"; o usuário faz login no navegador |

---

## 5. Índices econômicos — Banco Central (SGS)

### 5.1 Endpoint e formatos
- `GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json&dataInicial=dd/MM/aaaa&dataFinal=dd/MM/aaaa`
- Últimos N valores: `…/bcdata.sgs.{codigo}/dados/ultimos/{N}?formato=json`. O portal informa um limite de 20; testei N=3, com resposta 200.
- **JSON:** array de `{"data":"dd/MM/aaaa","valor":"0.82"}`. **`valor` é string** com ponto decimal. Séries de "período" trazem também `dataFim`.
- **CSV** (`formato=csv`): `"data";"valor"` com vírgula decimal, `text/csv`.
- Séries mensais usam `data` = 1º dia do mês de referência.
- **Limite:** desde 26/03/2025, séries **diárias** exigem `dataInicial` e uma janela de **no máximo 10 anos**. Sem datas ou com 11 anos → **HTTP 406** com a mensagem "O sistema aceita uma janela de consulta de, no máximo, 10 anos em séries de periodicidade diária". Séries mensais sem datas devolvem o histórico completo (IPCA desde 01/01/1980).
- Licença: **ODbL** (Open Data Commons Open Database License), conforme o portal de dados abertos (página da série 11). Exige atribuição: "Fonte: Banco Central do Brasil — SGS".
- No momento do teste, o portal de metadados `dadosabertos.bcb.gov.br` respondeu **502** a `curl` e ao WebFetch nas páginas de busca e em várias de dataset. A página de metadados do SGS (`www3.bcb.gov.br/sgspub/…`) devolveu "Requisição inválida" (bloqueio anti-robô), e não insisti. Por isso as descrições de algumas séries abaixo foram **inferidas pelo comportamento e por comparação com o IBGE**.

### 5.2 Códigos testados (período 01/01/2026 a 31/10/2026; todos HTTP 200)

| Código | Série | Unidade | Confirmação | Último valor observado |
|---|---|---|---|---|
| **433** | IPCA — variação mensal | % a.m. | **Confirmado**: igual ao SIDRA 7060/v63 (jul a set/2026) | 01/09/2026 = 0.82 |
| **188** | INPC — variação mensal | % a.m. | **Confirmado**: igual ao SIDRA 7063/v44 | 01/09/2026 = 0.82 |
| **189** | IGP-M — variação mensal (FGV) | % a.m. | Comportamento mensal coerente; metadado oficial não consultado (portal fora do ar) | 01/10/2026 = 1.47 |
| **10764** | IPCA-E — variação mensal | % a.m. | Valores **idênticos ao IPCA-15** (SGS 7478 e SIDRA 7062/v355) de jan a set/2026, mas **publicado com atraso** (out/2026 ausente em 02/11) | 01/09/2026 = 0.70 |
| 7478 | IPCA-15 — variação mensal | % a.m. | **Confirmado**: igual ao SIDRA 7062/v355 | 01/10/2026 = 0.32 |
| **4390** | Selic acumulada no mês | % a.m. | Título confirmado no portal de dados abertos | 01/10/2026 = 1.07 |
| 4189 | Selic acumulada no mês anualizada base 252 | % a.a. | Título confirmado | 01/10/2026 = 13.65 |
| **11** | Selic diária | **% a.d.** | **Confirmado** (página do dataset 11: "Percentual ao dia", fonte BCB/Demab) | 30/10/2026 = 0.050788 |
| 1178 | Selic anualizada base 252 (diária) | % a.a. | Título confirmado | 30/10/2026 = 13.65 |
| **226** | TR — por período iniciado em cada dia (traz `data` e `dataFim`) | % no período (mensal) | Inferido: 308 registros diários com `dataFim` = data + 1 mês | 29/10/2026→29/11/2026 = 0.1500 |
| **7811** | TR — período iniciado no 1º dia do mês | % a.m. | Inferido: 10 registros mensais, com valor igual ao do 226 na data 01/MM | 01/10/2026 = 0.1616 |
| **195** | Poupança — rentabilidade no período, regra a partir de 04/05/2012 (`data`/`dataFim`) | % no período | Inferido (nome conhecido, não confirmado no portal) | 28/10/2026 = 0.6700 |
| 25 | Poupança — rentabilidade no período, regra até 03/05/2012 | % no período | Inferido. **Valores iguais aos do 195 em 2026**, coerente com Selic acima de 8,5% a.a. (0,5% a.m. + TR) | 28/10/2026 = 0.6700 |
| **7828** | Poupança — período iniciado no 1º dia do mês | % a.m. | Inferido: 10 registros mensais, igual ao 195 em 01/MM | 01/10/2026 = 0.6624 |

**Recomendação:** conector **ativo**. Guardar as séries em SQLite com a data da última sincronização; atualizar uma vez por dia; usar janelas de no máximo 10 anos para as séries diárias; citar a fonte. Na primeira execução, conferir os metadados de 226, 7811, 195, 25, 7828 e 189 no portal do BCB quando ele voltar a responder.

### 5.3 Tabela Prática do TJSP e Manual do CJF
- **TJSP:** página oficial https://www.tjsp.jus.br/PrimeiraInstancia/CalculosJudiciais, comunicado "Tabelas Práticas para Atualização Monetária (Publicado DJE)", atualizado em 01/11/2026.
  - Arquivos: "Tabela Prática - Lei nº 14.905/2024 - Cálculos cíveis em geral" (`https://api.tjsp.jus.br/Handlers/Handler/FileFetch.ashx?codigo=204679`, **PDF**, 218.528 bytes, 3 páginas), "Tabela IPCA-E (desde jan/92)" e "Antiga Tabela Prática - INPC".
  - O PDF informa: "Set/24 em diante: **IPCA-15** do IBGE" (Lei 14.905/2024); "Ago/95 a ago/24: INPC"; fator de nov/2026 = 106,208350.
  - **Não há API nem CSV.** O PDF é extraível com `pdftotext`, mas o layout é frágil.
  - **Recomendação:** calcular os fatores a partir do IPCA-15 (SGS 7478 ou SIDRA 7062) e do INPC (SGS 188) e **validar** contra o PDF mensal, com teste automatizado comparando o fator do mês. Mostrar ao usuário que se trata de "cálculo próprio baseado na metodologia da Tabela Prática", nunca de "tabela oficial".
- **CJF:** Manual de Cálculos, **edição de julho/2026** (PDF), alterado pela **Resolução CJF 990, de 03/07/2026** (a mais recente listada) e pela 963/2025. A tabela de correção fica no sistema web **SICOM** (https://sicom.cjf.jus.br/sicomIndex.php). **Não há API.** Usar só como referência, sem raspagem.

---

## 6. BrasilAPI (feriados e CNPJ), minhareceita e ReceitaWS

### 6.1 Feriados nacionais
- `GET https://brasilapi.com.br/api/feriados/v1/{ano}` → array de `{ "date":"YYYY-MM-DD", "name":"…", "type":"national", "weekday":"…" }`.
- **2026 (HTTP 200, 14 itens):** 01/01 Confraternização mundial; 16/02 e 17/02 Carnaval; 03/04 Sexta-feira Santa; 05/04 Páscoa; 21/04 Tiradentes; 01/05 Dia do trabalho; 04/06 Corpus Christi; 07/09 Independência; 12/10 N. Sra. Aparecida; 02/11 Finados; 15/11 Proclamação da República; 20/11 Dia da consciência negra; 25/12 Natal.
- **2027 (HTTP 200, 14 itens):** 01/01; 08/02 e 09/02 Carnaval; 26/03 Sexta-feira Santa; 28/03 Páscoa; 21/04; 01/05; 27/05 Corpus Christi; 07/09; 12/10; 02/11; 15/11; 20/11; 25/12.
- Fora do intervalo: 1899 e 2200 → 404 `feriados_range_error` ("Ano fora do intervalo suportado entre 1900 e 2199").
- **Atenção para o cálculo de prazos:**
  - a lista mistura feriados legais com pontos facultativos (Carnaval, Corpus Christi) e inclui um domingo (Páscoa);
  - **não traz** feriados estaduais ou municipais, feriados forenses (ex.: Lei 5.010/1966, art. 62, na Justiça Federal: 20/12 a 06/01, Semana Santa de quarta a domingo, 11/08, 01/11 e 08/12), a suspensão de prazos de 20/12 a 20/01 (CPC, art. 220) nem as suspensões de expediente de cada tribunal.
  - O Juris Desktop precisa de um **calendário forense local e editável** por tribunal ou comarca. A BrasilAPI serve só como semente.
- **Termos** (README do GitHub, seção "Termos de Uso"): projeto em **beta**, "por favor não utilize formas automatizadas para fazer 'crawling' dos dados"; o volume deve ter "a natureza de uma pessoa real". O código é MIT, e não há SLA. Os cabeçalhos indicam Vercel e Cloudflare, sem rate limit explícito.
- **Recomendação:** conector **ativo**, buscando no máximo uma vez por ano e por ano consultado, com cache local e uma tabela embutida de fallback.

### 6.2 CNPJ (cadastro de clientes pessoa jurídica)
Testado com o CNPJ do próprio CNJ (07.421.906/0001-29), um dado público institucional.

| Serviço | Resultado | Campos | Termos e limites |
|---|---|---|---|
| BrasilAPI `/api/cnpj/v1/{cnpj}` | 200 (0,48 s) | `cnpj`, `razao_social`, `nome_fantasia`, `descricao_situacao_cadastral`, `natureza_juridica`, `cnae_fiscal`, `qsa`, endereço, `email`, `ddd_telefone_1`… (48 chaves) | Mesmas regras de 6.1 (beta, sem crawling) |
| minhareceita.org `/{cnpj}` | 200 (0,42 s) | Mesmas 48 chaves da BrasilAPI | Instância pública gratuita e **sem SLA**; a documentação recomenda hospedagem própria. Dados abertos da Receita Federal |
| ReceitaWS `/v1/cnpj/{cnpj}` | 200 (0,28 s) | `nome`, `fantasia`, `situacao`, `atividade_principal`, `qsa`, `billing`… | **`X-RateLimit-Limit: 3`** (3 req/min por IP na API pública). Há API comercial paga com token |

**Recomendação:** conector **opcional e ativo sob demanda** (botão "preencher pelo CNPJ"), com BrasilAPI como primária e minhareceita como fallback, sem consultas em lote. O QSA traz nomes de sócios, o que exige cuidado com a LGPD.

---

## 7. Google Calendar

### 7.1 Integração por OAuth (Google Calendar API)
- O tipo de cliente é **"Desktop app"**, criado no Google Cloud Console com um **client ID próprio** do distribuidor do Juris Desktop, ou do usuário no modelo "traga seu client".
- Redirecionamento por **loopback IP** (`http://127.0.0.1:{porta aleatória}`). O **PKCE (S256) é obrigatório na prática**. O `client_secret` de app desktop **não é segredo** ("public clients").
- Fluxos **OOB (copiar e colar) e esquema de URI personalizado não são mais suportados** (fonte: https://developers.google.com/identity/protocols/oauth2/native-app).
- Escopos possíveis: `calendar`, `calendar.events`, `calendar.events.owned`, `calendar.app.created` (cria agendas secundárias e gerencia só os eventos delas) e `calendar.readonly`.
  - **Recomendação de escopo mínimo:** `calendar.app.created`, ou `calendar.events.owned`.
  - `calendar.events` é escopo **sensível**. A classificação oficial de `calendar.app.created` **não foi confirmada** em fonte oficial; confira no seletor de escopos do Console.
- **Tela de consentimento e verificação:**
  - apps públicos com escopos sensíveis precisam de **verificação** (justificativa, vídeo de demonstração e escopo mínimo);
  - apps não verificados mostram o aviso "app não verificado" e ficam limitados a **100 novos usuários** (https://support.google.com/cloud/answer/7454865);
  - em status **"Testing"**, os refresh tokens **expiram em 7 dias**;
  - o limite é de 100 refresh tokens por conta e por client ID (https://developers.google.com/identity/protocols/oauth2).
- Armazenamento: o refresh token deve ficar no cofre do sistema (Windows Credential Manager, via `safeStorage` do Electron), nunca em texto no SQLite.
- **Recomendação:** **conector desacoplado, desativado por padrão.** Ativar só quando houver client ID verificado ou quando o usuário trouxer o próprio.

### 7.2 Alternativa sem credencial: arquivo .ics (RFC 5545)
- O Google Agenda importa **.ics** e .csv no **computador**, em Configurações > Importar e exportar (https://support.google.com/calendar/answer/37118).
- Eventos importados **não sincronizam** depois da importação. Para atualizar, é preciso reimportar com o mesmo `UID`, cujo comportamento varia conforme o cliente.
- Requisitos mínimos de RFC 5545:
  - `BEGIN:VCALENDAR` / `VERSION:2.0` / `PRODID:-//Juris Desktop//PT-BR`;
  - `BEGIN:VEVENT` com `UID` estável (ex.: `prazo-{id}@jurisdesktop.local`), `DTSTAMP`, `DTSTART;VALUE=DATE` para prazos de dia inteiro (ou `DTSTART;TZID=America/Sao_Paulo` para audiências), `SUMMARY`, `DESCRIPTION` e `VALARM` opcional;
  - linhas terminadas em CRLF, *folding* a 75 octetos, UTF-8 e escape de `,` `;` `\`.
- Privacidade: por padrão, evitar nomes de partes no `SUMMARY`; preferir o número do processo e o tipo de prazo.
- **Recomendação:** **conector ativo** (exportar .ics).

---

## 8. Jurisprudência

| Fonte | Teste (02/11/2026) | Conclusão |
|---|---|---|
| **STJ — Portal de Dados Abertos** (CKAN) | `GET https://dadosabertos.web.stj.jus.br/api/3/action/package_list` → 200 (22 datasets, entre eles `espelhos-de-acordaos-*` por órgão, `precedentes-qualificados`, `integras-de-decisoes-terminativas-e-acordaos-*` e `atas-de-distribuicao`). O pacote `espelhos-de-acordaos-terceira-turma` tem licença **"Creative Commons Atribuição"**, 55 recursos JSON mensais e o último é `20260930.json` (atualizado em 29/10/2026) | **API utilizável** para carga em lote (download), **não para busca**. Pode alimentar um índice local opcional (FTS5 do SQLite) com atribuição |
| STJ — SCON (pesquisa de jurisprudência) | `https://scon.stj.jus.br/SCON/` → **403** com página de desafio | Não automatizar; só link |
| STF — jurisprudência | `https://jurisprudencia.stf.jus.br/pages/search` → 200, SPA. Nenhuma API pública documentada localizada (o programa "Corte Aberta" oferece estatísticas em CSV, sem verificação técnica aqui) | Não automatizar; só link |
| TST — jurisprudência | `https://jurisprudencia.tst.jus.br/` → 200, SPA (1 KB). Nenhuma API pública documentada localizada | Não automatizar; só link |
| CJF — Jurisprudência Unificada | `https://www2.cjf.jus.br/jurisprudencia/unificada/` → 200; o HTML tem **captcha** (16 ocorrências de "captcha") | Não automatizar |
| TJSP — e-SAJ cjsg | `https://esaj.tjsp.jus.br/cjsg/consultaCompleta.do` → 200 com **reCAPTCHA** | Não automatizar |
| **LexML (Senado) — SRU** | `…/busca/SRU?operation=searchRetrieve…` → **400** com CQL composto. Com CQL simples e com `operation=explain`, devolveu a página **"Verificação de segurança — Senado Federal"** (desafio JavaScript "Verificando sua conexão") | **Indisponível para automação** no momento; não contornar |

**Recomendação:** STJ Dados Abertos como **conector desacoplado desativado** (download opcional e pesado); os demais como **não usar**, oferecendo apenas links "pesquisar no site oficial".

---

## 9. Provedores de IA (opcional, pagos — não testados)
- **Anthropic (Claude API)** e **OpenAI (API)**: exigem **chave de API do próprio usuário**, e a cobrança por uso (tokens) vai para a conta do usuário. Não testados, por instrução.
- **Recomendação:** **conector desacoplado, desativado por padrão**, no modelo "traga sua chave":
  - chave guardada com `safeStorage`;
  - aviso explícito antes de enviar qualquer teor de publicação, porque o texto tem dados pessoais de terceiros (LGPD e sigilo profissional);
  - nenhum envio automático.

---

## 10. Fornecedores licenciados de consulta processual (sem contratação)

| Fornecedor | O que foi verificado | Modelo |
|---|---|---|
| **Escavador** | Documentação "Escavador Business API" (https://api.escavador.com/docs/) com autenticação por **Personal Access Token (Bearer)**, "Limite de requisições", callbacks e **"Saldo da API"**. A central de ajuda descreve a cobrança da rota v2 `GET api/v2/advogado/processos` (processos por OAB) com valores de exemplo. A página pública de preços lista planos para pessoa física (ex.: "Básico R$ 9,90/mês", conforme a busca) | Pré-pago (créditos) ou contrato |
| **Jusbrasil** (incorpora a antiga **Digesto**, aquisição em 2021 segundo fontes de terceiros) | https://api.jusbrasil.com.br/docs/index.html (200) tem a seção **"Como contratar"**. As funcionalidades anunciadas incluem consulta por CNJ, nome, CPF/CNPJ e OAB, monitoramento, diários e webhooks | Contrato |
| **Judit** | https://docs.judit.io/ (200). O fornecedor anuncia consulta por CPF, CNPJ, OAB, nome e CNJ, monitoramento com webhooks e rate limit padrão de 500 req/min (alegações do próprio fornecedor) | Contrato |
| **Codilo** | https://docs.codilo.com.br/ (200, SPA com título "Codilo API"); o conteúdo não foi legível sem JavaScript. Preços públicos não localizados | Contrato (presumido; não verificado) |

- Nenhum desses fornecedores garante cobertura de 100% dos processos de uma OAB, porque também dependem dos sistemas dos tribunais.
- **Recomendação:** **conector desacoplado, desativado por padrão**, com token do próprio escritório e contrato firmado por ele.

---

## 11. Cadastro pela OAB: o que é possível

**O número e a UF da OAB no perfil local servem como filtro de busca, não como credencial.** Com fontes públicas, dá para fazer o seguinte:

1. **Descobrir comunicações publicadas no DJEN** que citem a OAB do usuário (`numeroOab` + `ufOab`), incluindo intimações, pautas, editais e listas de distribuição, nos tribunais que publicam no DJEN e a partir da data em que cada um aderiu.
2. **Extrair dessas comunicações os números de processo** e montar a carteira inicial de forma **sugerida**, que o advogado confirma manualmente.
3. **Acompanhar cada processo**:
   - pelo próprio DJEN, consultando por `numeroProcesso`;
   - opcionalmente, pelo DataJud, que traz metadados e movimentos com atraso de semanas e está sujeito à restrição não comercial.

**O que NÃO dá para garantir:**
- **Cobertura nacional de todos os processos de uma OAB.** Nenhuma fonte pública oficial lista "todos os processos de um advogado":
  - o DataJud não tem campo de advogado nem de OAB;
  - o CNA não tem API;
  - as consultas por OAB dos tribunais e do Jus.br são manuais, exigem login ou têm captcha.
- Processos **sem publicação no DJEN** (recém-distribuídos sem ato publicado, parados, ou anteriores à adesão do tribunal — ex.: TJSP antes de ~05/2025).
- **STF** (fora do DJEN e do DataJud) e tribunais ausentes ou atrasados no DJEN (TRE-PB, TRE-RR e TREs com último envio antigo).
- **Intimações pessoais e citações** via Domicílio Judicial Eletrônico (exigem CPF/CNPJ autenticado).
- **Processos sigilosos.**
- **Erros de cadastro de OAB** nos sistemas dos tribunais: números genéricos como "999999", campo vazio ou UF trocada. Advogados com **inscrições suplementares** em outras UFs precisam cadastrar cada número e UF.
- Completude dentro do limite de **10.000 resultados** por busca de OAB. Por isso a varredura deve ser feita dia a dia.
- Pontualidade: o DJEN reflete o envio de cada tribunal, e o DataJud tem defasagem de 1 a 4 semanas.

A interface do Juris Desktop deve dizer de forma explícita: *"Monitoramento baseado em publicações do DJEN. Não substitui a consulta aos sistemas dos tribunais nem ao Domicílio Judicial Eletrônico."*

---

## 12. Registro de testes (UTC; horário local = UTC−3)

| # | Data/hora (UTC) | Comando (resumido) | Resultado |
|---|---|---|---|
| 1 | 2026-11-02 14:31:51 | `curl` nas páginas da wiki DataJud (`/api-publica/`, `/acesso/`, `/endpoints/`, `/exemplos/`, `/glossario/`, `/termo-uso`, `/consideracoes_finais`, `exemplo1..3`) | Todas 200 (WebFetch recebeu 403) |
| 2 | 14:32:37 | `POST api_publica_tjsp/_search` `{"size":1,"query":{"match_all":{}}}` | 200 em 37,5 s; `hits.total` = {10000, gte}; `_id` `TJSP_G1_40108695120268260451` |
| 3 | 14:32:37 | o mesmo em `api_publica_trf1` | 200 em 44,6 s; `_id` `TRF1_G2_00215352920194013500` |
| 4 | 14:34:32 | `match numeroProcesso "00215352920194013500"` (TRF1) | 200 em 51,8 s; total 2 (G1 Execução Fiscal, G2 Apelação Cível; 49 e 26 movimentos) |
| 5 | 14:35:24 | `match numeroProcesso "40108695120268260451"` (TJSP) | 200 em 44,2 s; total 1 (19 movimentos) |
| 6 | 14:36:19 | número com máscara; `exists` em `partes`, `advogados` e `poloAtivo`; chave inválida; sem chave (TRF1) | 0 hits; 0; 0; 0; **401**; **401** |
| 7 | 14:36:51 | `sort @timestamp desc` em stj, trt2, tjmmg, tre-sp, tjsp, tjrj e **stf** | 200 (`@timestamp` máximo de 06/10 a 26/10/2026); **stf → 404 index_not_found** |
| 8 | 14:37:33–14:40:08 | `size:0` nos 91 aliases da wiki | 90 com 200; `tre-dft` com **404** |
| 9 | 14:40:16 | `size:0` em `api_publica_tre-df` | 200; 6.478 docs |
| 10 | 14:41:35 | `size:50 sort @timestamp desc` em tjsp, trf4, trt15 e stj | 200; lista de campos da seção 2.7 |
| 11 | 14:42:43 | Sondagem da documentação do DJEN; `GET /swagger/djen.yml` | 200 (27.587 B, v1.0.4) |
| 12 | 14:43:19 | `GET comunicaapi…/api/v1/comunicacao/tribunal` | 200; 28 grupos de UF, 93 siglas |
| 13 | 14:43:37 | `GET /api/v1/comunicacao?numeroProcesso=00215352920194013500` | 200 em 0,21 s; `count` 3 (TRF1, intimações de 27/07 e 28/08/2026); `X-RateLimit-Limit: 20` |
| 14 | 14:43:37 | `…?numeroProcesso=40108695120268260451` | 200; `count` 2 (TJSP, 13/07 e 03/09/2026) |
| 15 | 14:44:02–14:44:06 | número com máscara; TJSP 30/10 com 5, 100 e 50 itens; `numeroOab=999999&ufOab=SP`, com e sem datas; sem parâmetros | 200 em todos; `count` 3 / 10000 / 100 / 72871 / 1478 / 10000 / 100 itens |
| 16 | 14:44:38–14:44:41 | `numeroOab=00000000&ufOab=SP`; páginas 2 e 101; data em `dd/mm/aaaa` | 200 (1 item); 200 e 200 (sem sobreposição); **500** ("O sistema está muito ocupado…") |
| 17 | 14:45:03 | `GET /api/v1/caderno/TRF1/2026-10-30/D` | 200; 45.324 comunicações; URL temporária |
| 18 | 14:48:05 | SGS 433, 188, 189, 10764, 4390, 11, 226, 7811, 195, 25, 7828, 1178 e 4189 (01/01–31/10/2026) | Todos 200 (valores na seção 5.2) |
| 19 | 14:48:41 | CKAN `dadosabertos.bcb.gov.br/api/3/action/package_search` | Resposta HTML/502 (portal indisponível) |
| 20 | 14:49:28 | SGS 11 sem datas; 11 anos; 9 anos e 10 meses; 433 sem datas; `ultimos/3`; CSV | **406**; **406**; 200 (21 s); 200 (desde 1980); 200; 200 `text/csv` |
| 21 | 14:51:14–14:51:37 | Página de Cálculos Judiciais do TJSP; HEAD do PDF da Tabela Prática | 200; PDF de 218.528 B |
| 22 | 14:51:54 | SGS 7478; SIDRA `t/7062/n1/all/v/355/p/last 3` | 200; 200 (IPCA-15 = SGS 7478 = SGS 10764) |
| 23 | 14:52:12 | BrasilAPI feriados 2026, 2027, 1899 e 2200 | 200, 200, 404, 404 |
| 24 | 14:52:24 | CNPJ 07421906000129 em BrasilAPI, minhareceita e ReceitaWS | 200, 200, 200 (`X-RateLimit-Limit: 3`) |
| 25 | 14:54:01–14:54:09 | LexML SRU (CQL composto; CQL simples; explain) | **400**; página de "Verificação de segurança" |
| 26 | 14:54:22 | STJ CKAN `package_list` e `package_show` | 200 |
| 27 | 14:54:56 | GET nos portais STF, TST, CJF, SCON, e-SAJ (cjsg e cpopg), PJe TRF1, eproc TRF4 e CNA | Ver seções 4 e 8 (SCON 403; captcha em CJF e cjsg; eproc em timeout) |
| 28 | 14:56:20 | Páginas públicas de documentação: Codilo, Escavador, Jusbrasil e Judit | 200 (sem cadastro) |
| 29 | 14:56:56 | DataJud tre-df: `search_after` (2 páginas); `size:10001`; agregação `terms` | 200 / 200; **400** ("Result window is too large"); 200 |
| 30 | 14:58:20 | DataJud tre-df: sort com desempate `id.keyword` | 200 |
| 31 | 14:59:15 | DataJud `range nivelSigilo > 0` e total em trf1 e tjdft | 0 e 12.901.808; 0 e 746.996 |
| 32 | 14:59:43–15:00:08 | DJEN `siglaTribunal` com 1 dia de datas históricas (TJSP, TRF1, TJMG) | Ver seção 3.7 |
| 33 | 15:01:48 | SIDRA 7060/v63 (IPCA) e 7063/v44 (INPC) × SGS 433 e 188 | Valores idênticos (jul a set/2026) |

Atos normativos consultados (HTTP 200): `atos.cnj.jus.br/atos/detalhar/3453` (Port. 160/2020, texto compilado), `/6972` (Port. 374/2026), `/4509` (Res. 455/2022) e `/5691` (Res. 569/2024). As tentativas em `/6150` e `/6201` (atos correlatos de 2025) retornaram **503** e não foram usadas.

---

## 13. Referências
- DataJud: https://datajud-wiki.cnj.jus.br/api-publica/ · https://datajud-wiki.cnj.jus.br/api-publica/acesso · https://datajud-wiki.cnj.jus.br/api-publica/endpoints · https://datajud-wiki.cnj.jus.br/api-publica/glossario · https://datajud-wiki.cnj.jus.br/api-publica/termo-uso · https://www.cnj.jus.br/sistemas/datajud/api-publica/
- Portaria CNJ 160/2020: https://atos.cnj.jus.br/atos/detalhar/3453 · Portaria CNJ 374/2026: https://atos.cnj.jus.br/atos/detalhar/6972
- Termo de Uso v1.2: https://formularios.cnj.jus.br/wp-content/uploads/2023/11/Termos-de-uso-api-publica-V1.2.pdf
- DJEN: https://comunicaapi.pje.jus.br/swagger/index.html · https://comunica.pje.jus.br/ · Res. 455/2022: https://atos.cnj.jus.br/atos/detalhar/4509 · Res. 569/2024: https://atos.cnj.jus.br/atos/detalhar/5691 · Notícia do TRT-3 (09/05/2025) sobre 16/05/2025: https://portal.trt3.jus.br/internet/conheca-o-trt/comunicacao/noticias-institucionais/cnj-alerta-tribunais-sobre-novas-regras-de-contagem-de-prazos-processuais
- BCB SGS: https://dadosabertos.bcb.gov.br/dataset/11-taxa-de-juros---selic · IBGE SIDRA: https://apisidra.ibge.gov.br/
- TJSP Cálculos Judiciais: https://www.tjsp.jus.br/PrimeiraInstancia/CalculosJudiciais · CJF Manual de Cálculos: https://www.cjf.jus.br/cjf/corregedoria-da-justica-federal/corregedoria-geral-da-justica-federal/comissao_manual_de_calculos
- BrasilAPI: https://brasilapi.com.br/ · https://github.com/BrasilAPI/BrasilAPI (README, "Termos de Uso") · minhareceita: https://docs.minhareceita.org/ · ReceitaWS: https://receitaws.com.br/
- Google: https://developers.google.com/identity/protocols/oauth2/native-app · https://developers.google.com/identity/protocols/oauth2 · https://support.google.com/cloud/answer/7454865 · https://support.google.com/cloud/answer/13464321 · https://developers.google.com/workspace/calendar/api/auth · https://support.google.com/calendar/answer/37118 · RFC 5545: https://www.rfc-editor.org/rfc/rfc5545
- STJ Dados Abertos: https://dadosabertos.web.stj.jus.br/
- Jus.br: https://www.cnj.jus.br/jus-br-conheca-as-funcionalidades-do-novo-portal-da-justica-brasileira/
- CNA/OAB (LGPD e Provimento 95/2000): https://www.oab.org.br/servicos/lgpd_sistemas
- Fornecedores: https://api.escavador.com/docs/ · https://api.jusbrasil.com.br/docs/index.html · https://docs.judit.io/ · https://docs.codilo.com.br/
