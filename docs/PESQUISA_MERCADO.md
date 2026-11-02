# Pesquisa de mercado: dores dos usuários da Jusfy e requisitos para o Juris Desktop

**Data do levantamento:** 02/11/2026
**Objeto:** plataforma Jusfy (jusfy.com.br). Serviu de referência funcional para o Juris Desktop, um aplicativo Windows original (Electron + React + SQLite, dados locais, sem login nem assinatura).
**Método:** leitura de páginas públicas, da central de ajuda e das fichas nas lojas de apps, além de buscas na web. Não houve login, uso de cookies ou tokens, nem acesso à área autenticada (app.jusfy.com.br). Nenhum bloqueio anti-robô foi contornado.

---

## 0. Escopo, amostra e limitações (ler antes)

### 0.1 Fontes e grau de verificação

| Fonte | O que foi obtido | Grau de verificação |
|---|---|---|
| App Store (iOS), feed RSS público de avaliações: <https://itunes.apple.com/br/rss/customerreviews/page=1/id=6759737532/sortby=mostrecent/json> e API pública de consulta <https://itunes.apple.com/lookup?id=6759737532&country=br> | 7 avaliações escritas (05/2026 a 09/2026), nota média 4,15 com 13 avaliações, versão 1.0.2 (12/08/2026) com nota de versão "Novo módulo de gerenciamento de prazos" | **Verificado diretamente** (conteúdo aberto) |
| Google Play: <https://play.google.com/store/apps/details?id=br.com.jusfy.app&hl=pt_BR> | Nota 3,4 com 30 avaliações, mais de 5 mil downloads, atualizado em 07/08/2026. O HTML público não trouxe avaliações escritas | **Verificado diretamente** (só dados agregados) |
| Reclame Aqui: <https://www.reclameaqui.com.br/empresa/jusfy/lista-reclamacoes/> e páginas individuais | 33 URLs de reclamações com título; o conteúdo veio de **trechos indexados por mecanismos de busca** | **Não verificado diretamente.** O site devolveu HTTP 403 a todas as tentativas (WebFetch). Por regra, nenhum bloqueio foi contornado. Os títulos são confiáveis; resumos, datas e situação dependem de trechos de busca e podem estar desatualizados |
| Central de ajuda Jusfy: <https://help.jusfy.com.br/> | Comportamento documentado de processos, prazos, consultas e calculadoras | Verificado diretamente |
| CAAMG (Caixa de Assistência dos Advogados de MG), "Perguntas e respostas Jusfy", PDF modificado em 11/11/2025: <https://caamg.org.br/caa-informa-2025/perguntas-e-respostas-jusfy.pdf> | Limitações declaradas: sem integração com outros softwares jurídicos, suporte em horário comercial, e-mail desativado no cancelamento | Verificado diretamente (texto extraído do PDF) |
| Imprensa: Brazil Journal (16/12/2022) e Startups (22/07/2026) | Contexto de escala (mais de 60 mil advogados e cerca de 14 milhões de processos na base, segundo a empresa) | Verificado diretamente; os números são declarações da empresa |
| Avaliação da "Dra. Ayla Soares" (Google) | Ver 0.3 | **Avaliação fornecida pelo solicitante, não verificada externamente** |
| Trustpilot, Reddit, Google Maps | Buscas sem nenhum resultado sobre a Jusfy | Sem dados |

### 0.2 Tamanho da amostra

- **41 relatos individuais**: 7 da App Store (verificados), 33 reclamações do Reclame Aqui (título verificado no índice de busca, conteúdo não verificado) e 1 avaliação fornecida pelo solicitante (não verificada).
- **Dados agregados** (não somam à amostra): Play Store (30 notas), App Store (13 notas) e indicadores do Reclame Aqui. As capturas do Reclame Aqui nos índices de busca são **inconsistentes entre si**: 215, 281, 309, 361 e 1.211 reclamações; notas de 7,63 a 8,8; resolução entre 93,5% e 97,1%. Esses números não foram verificados e não devem ser citados como atuais.
- **Viés da amostra:** o Reclame Aqui reúne queixas por definição. A App Store traz 4 elogios em 7 avaliações. A amostra **não mede incidência** de falhas na base de mais de 60 mil usuários declarada pela empresa. Casos individuais **não** devem ser tratados como falhas generalizadas. O que a amostra mostra é **tipos de falha relatados** e sua **gravidade potencial**.

### 0.3 Avaliação "Dra. Ayla Soares"

- **Conteúdo informado pelo solicitante:** crítica à confiabilidade da gestão de prazos e à limitação a "tarefas".
- **Busca realizada (02/11/2026):** "Ayla Soares" Jusfy; "Ayla Soares" advogada; "Dra. Ayla Soares"; "Jusfy" avaliação "gestão de prazos" "tarefas". Nenhuma publicação foi encontrada. As avaliações do Google Maps não são acessíveis por coleta automatizada sem login ou JavaScript, e nenhum contorno foi tentado.
- **Status:** avaliação fornecida pelo solicitante, não verificada externamente. O tema é **coerente** com relatos públicos independentes sobre alertas de prazo e sincronização (RA05 e RA06, abaixo), mas isso não confirma a avaliação em si.

---

## 1. Diagnóstico crítico por categorias

Contagem multirrótulo: um relato pode cair em mais de uma categoria. "Menções" usam o título e o trecho disponível.

| # | Categoria | Menções na amostra (n=41) | Gravidade | Diagnóstico |
|---|---|---|---|---|
| A | **Risco de perda de prazos e alertas insuficientes** | 2 RA + 1 não verificada | **Crítica** | Um relato diz que o alerta capta poucos prazos e que o processo continua "não lido" mesmo após lançamento manual (RA05). Outro, com mais de 500 processos, relata processos sem monitoramento; o usuário só evitou perder prazo porque conferiu as publicações à mão (RA06). A empresa respondeu não ter registro de falha sistêmica. Frequência baixa, impacto máximo: o erro pode causar preclusão e responsabilidade civil e ética do advogado |
| B | **Erros de sincronização processual** | 2 RA (as mesmas de A) | **Crítica/Alta** | A própria ajuda documenta o status "Com falha de sincronização" e diz que o monitoramento depende dos tribunais. Sincronizar uma OAB pode levar até 48 h. Processos em segredo de justiça ficam fora |
| C | **Consultas incompletas ou lentas** | 3 RA | Alta | Consultas JusFinder presas em "Processando" (RA24; a empresa diz ter normalizado). Consultas não captam processos sigilosos (RA07). A ajuda prevê fila de até 24 h e nova consulta sem custo depois disso |
| D | **Desempenho e indisponibilidade** | 6 RA + 1 App Store | Alta | Relatos de "fora do ar" e instabilidade (RA13, RA26, RA27, RA28, RA29). A empresa reconheceu uma instabilidade pontual em 21/04/2026 (RA28, trecho). Na App Store, a IA "fica pensando" sem responder (AS1) |
| E | **Falhas em geração de documentos, cálculos e IA** | 2 RA + 2 de associação incerta | Alta | Queixa de "IA limitada" (RA01). Problemas no JusGPT após atualização (RA28). Relato de erros na calculadora do PASEP, marcado como resolvido, com URL não identificada com segurança. Relato de cálculo não entregue no prazo prometido, também com URL incerta |
| F | **Cobranças, cancelamentos, teste grátis e oferta** | **14 RA** + FAQ | Média (alta para retenção) | **Maior categoria da amostra.** Cobrança após cancelamento, cobrança no período de teste, divergência entre plano anunciado e contratado (Master exibido como Starter), plano "3 meses" que valia 90 dias, multa de 10% no cancelamento do anual com estorno (FAQ). Uma captura do Reclame Aqui apontava "cobrança indevida" como cerca de 41% dos problemas (não verificado). Em vários casos a empresa estornou; em outros, o consumidor contestou |
| G | **Atendimento e suporte** | 9 RA (no título) | Média/Alta | Pela CAAMG, o atendimento vai das 9h às 18h, de segunda a sexta. Respostas da empresa no Reclame Aqui (trechos não verificados) citam 9h–18h, exceto feriados, com variação sobre os dias da semana. O site promete tempo médio de resposta "inferior a três minutos". Relatos de demora, respostas genéricas e falta de canal para cancelar |
| H | **Privacidade/LGPD** | 2 RA | Alta (jurídica) | Uma reclamação diz que dados de processos com reabilitação já concedida aparecem indexados publicamente (RA03). Outra pede relatório de quem consultou os dados do reclamante; a empresa respondeu que são dados públicos de fontes oficiais (RA20) |
| I | **Dificuldade de uso e paridade do app** | 2 App Store | Baixa/Média | Na busca por CPF, o teclado não fecha e impede concluir a ação (AS3). O app não tem as opções do site (AS6). O app é declaradamente um subconjunto da web (ficha da Play Store) |
| J | **Recursos pedidos e não atendidos ou ausentes** | Documental | Média | Sem integração com outros softwares jurídicos (CAAMG, item 12). E-mail profissional desativado no cancelamento (CAAMG, item 7). A ajuda não menciona exportação de dados. A contagem automática de prazos (dias úteis, feriados, suspensões) não é descrita no manual de prazos. Prazos são cadastrados manualmente, segundo o manual |
| K | **Marketplace de clientes (JusMatch)** | 1 RA | Média | "Advogado falso da Jusfy" (RA33). A empresa se declara só intermediária tecnológica |
| + | **Elogios** | 4 App Store | n/a | Usuário de longa data recomenda o app; uso "desde o primeiro dia"; capta clientes pela plataforma. O valor percebido está na amplitude (ferramentas em um só lugar) e na captação |

**Leitura crítica:**
1. A falha que mais destrói confiança (prazo) aparece pouco na amostra, mas é a mais grave. A empresa atribui atrasos aos tribunais, e a documentação confirma essa dependência.
2. A maior **massa** de reclamações é comercial (assinatura, teste e cancelamento), não técnica.
3. O modelo de **créditos por plano** (cálculos, consultas, assinaturas) e de **sincronização em nuvem** gera fricção (créditos "consumidos", fila de 24 h, limite de monitoramento).

---

## 2. Evidências e links

### 2.1 App Store: verificado diretamente (n=7)
Fonte: <https://itunes.apple.com/br/rss/customerreviews/page=1/id=6759737532/sortby=mostrecent/json>. Página do app: <https://apps.apple.com/br/app/jusfy/id6759737532>. Os nomes dos autores foram omitidos por privacidade.

| ID | Data | Versão | Nota | Contexto (paráfrase) | Categoria | Gravidade | Resolução |
|---|---|---|---|---|---|---|---|
| AS1 | 28/09/2026 | 1.0.2 | 1 | A IA demora e muitas vezes não responde ("fica pensando") | D/E | Média | Sem resposta pública no feed |
| AS2 | 26/08/2026 | 1.0.2 | 5 | Assinante há mais de 2 anos; recomenda o app | Elogio | n/a | n/a |
| AS3 | 10/07/2026 | 1.0 | 1 | Na busca por CPF, o teclado não some e a busca não conclui | I | Média | n/d |
| AS4 | 15/05/2026 | 1.0 | 5 | Advogado trabalhista elogia o uso desde o início | Elogio | n/a | n/a |
| AS5 | 14/05/2026 | 1.0 | 5 | "Melhor plataforma jurídica" | Elogio | n/a | n/a |
| AS6 | 07/05/2026 | 1.0 | 2 | Bom app, mas sem as opções do site | I/J | Baixa | n/d |
| AS7 | 04/05/2026 | 1.0 | 5 | Consegue clientes por meio da plataforma | Elogio | n/a | n/a |

### 2.2 Reclame Aqui: títulos indexados, conteúdo **não verificado** (n=33)
Acesso direto bloqueado (HTTP 403). Resumos e situações vêm de trechos de busca (WebSearch, 02/11/2026). **Confiança:** M = trecho associado ao título; B = associação incerta ou sem detalhe. "n/d" = não disponível.

| ID | Título (URL) | Data | Contexto (paráfrase do trecho) | Categoria | Gravidade | Situação (trecho) | Conf. |
|---|---|---|---|---|---|---|---|
| RA01 | [Cancelamento e estorno de plano jurídico com IA limitada e propaganda enganosa](https://www.reclameaqui.com.br/jusfy/cancelamento-e-estorno-de-plano-juridico-com-ia-limitada-e-propaganda-enganosa_N7Zzc6DkuZBnxgXo/) | n/d | IA abaixo do anunciado; pedido de estorno | E/F | Média | n/d | B |
| RA02 | [Experiência Decepcionante com a Jusfy](https://www.reclameaqui.com.br/jusfy/experiencia-decepcionante-com-a-jusfy_NJ0BCNtHYcWwRq1S/) | n/d | Sem detalhe confiável | — | n/d | n/d | B |
| RA03 | [Jusfy é notificada por expor dados de processos reabilitados e violar LGPD](https://www.reclameaqui.com.br/jusfy/jusfy-e-notificada-por-expor-dados-de-processos-reabilitados-e-violar-lgpd_rqhgMHA96miPh7ng/) | n/d | Dados pessoais ligados a processos indexados publicamente, inclusive com reabilitação concedida | H | Alta | n/d | M |
| RA04 | [7 DIAS GRATIS](https://www.reclameaqui.com.br/jusfy/7-dias-gratis_JvMwCK1eiC-0isiu/) | n/d | Cobrança ligada ao teste grátis; segundo o trecho, a empresa disse não oferecer teste naquele momento | F | Média | n/d | B |
| RA05 | [Plataforma e suporte nao funciona..](https://www.reclameaqui.com.br/jusfy/plataforma-e-suporte-nao-funciona_UCjBgAxa45ZJ0iPr/) | ~265 dias antes da indexação | Alerta capta poucos prazos; movimentações dias sem atualizar; processo segue "não lido" após lançamento manual de prazo, o que gera retrabalho | **A/B**/G | **Crítica** | Sem resposta da empresa no trecho | M |
| RA06 | [Plataforma Jusprocessos não funciona](https://www.reclameaqui.com.br/jusfy/plataforma-jusprocessos-nao-funciona_Yu_KDVNBV8tbu94G/) | n/d | Mais de 500 processos; falhas de sincronização e processos sem monitoramento; prazo salvo por conferência manual das publicações | **A/B** | **Crítica** | A empresa diz que não há falha sistêmica e encaminhou o caso ao desenvolvimento | M |
| RA07 | [Péssimo atendimento](https://www.reclameaqui.com.br/jusfy/pessimo-atendimento_mLlCqbnWIj31EU2y/) | n/d | Consultas não captam processos em sigilo; atendimento | C/G | Média | n/d | M |
| RA08 | [Divergência do plano contratado](https://www.reclameaqui.com.br/jusfy/divergencia-do-plano-contratado_BJXSs9Ad6JW_lWcz/) | n/d | Plano Master aparece como Starter | F | Média | n/d | M |
| RA09 | [SEM SUPORTE. ERRO DO SISTEMA.](https://www.reclameaqui.com.br/jusfy/sem-suporte-erro-do-sistema_Abq3Nna9JcaQYgMu/) | n/d | Erro de sistema sem suporte | D/G | Média | n/d | B |
| RA10 | [Acesso bloqueado e falta de suporte após recontratação da Jusfy](https://www.reclameaqui.com.br/jusfy/acesso-bloqueado-e-falta-de-suporte-apos-recontratacao-da-jusfy_xHXW-9GcNWevzegR/) | n/d | Acesso não liberado após pagamento; divergência sobre estorno do mês | F/G | Média | Empresa cancelou cobranças futuras; consumidor contesta | M |
| RA11 | [Propaganda enganosa](https://www.reclameaqui.com.br/jusfy/propaganda-enganosa_Bt6jY9DTsxv_i3pF/) | n/d | Sem detalhe confiável | F | n/d | n/d | B |
| RA12 | [Dificuldade para cancelar assinatura e suporte ineficiente](https://www.reclameaqui.com.br/jusfy/dificuldade-para-cancelar-assinatura-e-suporte-ineficiente_MEqOYqUOQw1LP1r7/) | n/d | Sem opção de cancelar na área da conta; estorno em até 10 dias úteis | F/G | Média | Estorno informado | M |
| RA13 | [Instabilidade da plataforma e suporte ineficiente da JusFy](https://www.reclameaqui.com.br/jusfy/instabilidade-da-plataforma-e-suporte-ineficiente-da-jusfy_jwxA686lieWX6LRt/) | ~out/2025 | Plataforma "mais fora do ar do que funcionando" | D/G | Alta | Empresa: solucionado | M |
| RA14 | [reclamação jusfy](https://www.reclameaqui.com.br/jusfy/reclamacao-jusfy_zov2EXyFCu80ZH4W/) | n/d | Sem detalhe confiável | — | n/d | n/d | B |
| RA15 | [Solicitação de cancelamento e reembolso da assinatura dentro do prazo de arrependimento](https://www.reclameaqui.com.br/jusfy/solicitacao-de-cancelamento-e-reembolso-da-assinatura-dentro-do-prazo-de-arrependimento_hucpgrHpAcht56EF/) | resposta em 12/03/2026 | Pedido de reembolso integral no prazo de 7 dias | F | Média | **Resolvido**: estorno | M |
| RA16 | [Cobrança indevida após cancelamento da assinatura na plataforma Jusfy](https://www.reclameaqui.com.br/jusfy/cobranca-indevida-apos-cancelamento-da-assinatura-na-plataforma-jusfy_gtX0G8CvmI6iTGLM/) | cobranças em set e out/2025 | Cobranças após cancelamento confirmado, sem estorno | F | Média | A empresa diz não ter achado cobrança posterior; consumidor diverge | M |
| RA17 | [Dificuldade para cancelar contrato e falta de atendimento na Jusfy](https://www.reclameaqui.com.br/jusfy/dificuldade-para-cancelar-contrato-e-falta-de-atendimento-na-jusfy_T6xq5r92qjH20Hu5/) | n/d | Cancelamento por e-mail no prazo de 7 dias sem resposta; cobranças continuaram | F/G | Média | Relato posterior diz que o estorno foi pago | M |
| RA18 | [Cobrança indevida](https://www.reclameaqui.com.br/jusfy/cobranca-indevida_-pSBWg7j_ziPPBn3/) | n/d | Possível divergência de valor após Pix (associação incerta) | F | Média | Estorno "em processamento" (trecho) | B |
| RA19 | [Cobrança indevida durante período gratuito](https://www.reclameaqui.com.br/jusfy/cobranca-indevida-durante-periodo-gratuito_MHsU06C93aHHIjfq/) | n/d | Cobrança imediata em plano de teste | F | Média | Estorno em até 4 dias; consumidor achou rápido | M |
| RA20 | [vazamento de dados](https://www.reclameaqui.com.br/jusfy/vazamento-de-dados_4fev1ukGNoW2CRnN/) | n/d | Pedido de relatório de quem consultou os dados do reclamante | H | Alta | Empresa: dados públicos de fontes oficiais | M |
| RA21 | [Cobrança [Editado pelo Reclame Aqui] e Publicidade Enganosa da Jusfy](https://www.reclameaqui.com.br/jusfy/cobranca-editado-pelo-reclame-aqui-e-publicidade-enganosa-da-jusfy_vEIJa7He31Q0u_WF/) | n/d | Cobrança não esperada (possivelmente R$ 227 ou renovação de plano promocional; associação incerta) | F | Média | n/d | B |
| RA22 | [Mal feito, site se importa apenas com ganhos próprios.](https://www.reclameaqui.com.br/jusfy/mal-feito-site-se-importa-apenas-com-ganhos-proprios_UIw9Ls3SGTNO1zyk/) | n/d | Possivelmente créditos gratuitos do buscador processual contados sem uso (associação incerta) | C/F | Baixa | n/d | B |
| RA23 | [Propaganda Enganosa da Jusfy - consumidor pode ser induzido a erro](https://www.reclameaqui.com.br/jusfy/propaganda-enganosa-da-jusfy-consumidor-pode-ser-induzido-a-erro_dhLpTA31POSbFzhn/) | n/d | Plano anunciado como "3 meses" valia 90 dias; renovação antecipada | F | Média | A empresa admite equívoco na divulgação | M |
| RA24 | [Erro no JUSFINDER (Consultas) e Status 'Processando' sem conclusão](https://www.reclameaqui.com.br/jusfy/erro-no-jusfinder-consultas-e-status-processando-sem-conclusao_pcBIgm-wPmbDboPU/) | ~ago/2025 | Consultas de empresa nunca concluem | C | Alta | Empresa: serviço normalizado | M |
| RA25 | [Consulta de Veículos](https://www.reclameaqui.com.br/jusfy/consulta-de-veiculos_yhqLx4hhOWsDrQN1/) | n/d | Sem detalhe | C | n/d | n/d | B |
| RA26 | [Sistema fora do ar há uma semana](https://www.reclameaqui.com.br/jusfy/sistema-fora-do-ar-ha-uma-semana_jMN2AGFM8LMqOGbW/) | n/d | Indisponibilidade prolongada | D | Alta | n/d | M |
| RA27 | [Site da Jusfy fora do ar e impossibilidade de contato](https://www.reclameaqui.com.br/jusfy/site-da-jusfy-fora-do-ar-e-impossibilidade-de-contato_3jO3bq5gxLWixJ9n/) | n/d | Site e contato indisponíveis | D/G | Média | Empresa: ajuste no acesso do cliente | M |
| RA28 | [Problemas de acesso e funcionalidades na plataforma JusGPT após atualização](https://www.reclameaqui.com.br/jusfy/problemas-de-acesso-e-funcionalidades-na-plataforma-jusgpt-apos-atualizacao_iF0HVghSqYcTP_qA/) | 21/04/2026 | Regressão após atualização | D/E | Média | Empresa reconhece instabilidade pontual, já tratada | M |
| RA29 | [Site e canais de comunicação da Jusfy indisponíveis, impossibilitando acesso aos serviços e suporte.](https://www.reclameaqui.com.br/jusfy/site-e-canais-de-comunicacao-da-jusfy-indisponiveis-impossibilitando-acesso-aos-servicos-e-suporte_96wyO7xSEknHLQf2/) | n/d | Indisponibilidade com perda de canal de suporte | D/G | Alta | n/d | M |
| RA30 | [Promoção enganosa](https://www.reclameaqui.com.br/jusfy/promocao-enganosa_kqHgT62OTwFJ4kRM/) | n/d | Plano promocional de R$ 19,90 com acesso muito limitado | F/J | Média | Respondida (suporte por WhatsApp de 9h às 18h) | M |
| RA31 | [Empresa inidônea e plataforma [Editado pelo Reclame Aqui]!](https://www.reclameaqui.com.br/jusfy/empresa-inidonea-e-plataforma_hytrzvu5D1ths7px/) | n/d | Sem detalhe | — | n/d | n/d | B |
| RA32 | [Cobrança dentro do prazo de teste grátis](https://www.reclameaqui.com.br/jusfy/cobranca-dentro-do-prazo-de-teste-gratis_tcKdBSoER6iY6mDZ/) | n/d | Cobrança no teste; consumidor contesta a resposta da empresa | F | Média | **Não resolvido** (trecho) | M |
| RA33 | [Advogado falso da Jusfy](https://www.reclameaqui.com.br/jusfy/advogado-falso-da-jusfy_DgdpbgMdp3k2rgmM/) | n/d | Problema com profissional contatado pela plataforma | K | Média | Empresa: só intermedia tecnologicamente | M |

**Páginas institucionais no Reclame Aqui (não verificadas):**
- FAQ de cancelamento: <https://www.reclameaqui.com.br/empresa/jusfy/faq/posso-cancelar-minha-assinatura-a-qualquer-momento__cKdn4nFaSJxwqg_/>. Mensal sem fidelidade; trimestral e anual com compromisso; no anual, o estorno dos meses restantes tem multa de 10% sobre o proporcional.
- FAQ de atendimento: <https://www.reclameaqui.com.br/empresa/jusfy/faq/como-posso-falar-com-o-atendimento-da-jusfy_5dSh8WiHBwF3N-sy/>.

### 2.3 Documentação oficial: limitações que explicam as dores (verificado)

| Fato documentado | Fonte |
|---|---|
| O monitoramento depende dos tribunais; existe o status "Com falha de sincronização"; segredo de justiça fica fora; a OAB não é validada; cada processo monitorado consome limite da conta; excluir um processo apaga os prazos vinculados de forma irreversível | <https://help.jusfy.com.br/manual-de-uso-jusprocessos> |
| Prazos são cadastrados manualmente (título, cliente, processo, vencimento, lembretes, responsável); a página não descreve dias úteis, feriados, suspensões nem canais de alerta | <https://help.jusfy.com.br/manual-de-uso-prazos> |
| Liberação de acesso aos processos da OAB em até 48 h; "alertas diários" de prazos | <https://jusfy.com.br/jusprocessos> |
| Consultas podem ficar "Processando" por até 24 h; depois disso, nova consulta sem custo | <https://help.jusfy.com.br/jusfinder-por-que-minha-consulta-aparece-como-processando-e-o-que-fazer> |
| Sem integração com CPJ/ProJuris; suporte das 9h às 18h, de segunda a sexta; e-mail desativado no cancelamento; na época, sem pesquisa de jurisprudência (o site atual anuncia "jurisprudências ilimitadas") | CAAMG, PDF de 11/11/2025 (link em 0.1) |
| Créditos por plano: cálculos 5/20/ilimitado; consultas 5/20/60; assinaturas 5/20/60; IA 50/150/ilimitada; drive 5/15/100 GB | <https://jusfy.com.br/> (preços de campanha em 02/11/2026) |

---

## 3. Impacto potencial na retenção

Não há dados públicos de churn da Jusfy. A análise é qualitativa e vale como hipótese.

| Dor | Mecanismo de abandono | Impacto estimado | Por quê |
|---|---|---|---|
| A/B: prazos e sincronização | Quebra de confiança no núcleo do produto. O usuário passa a conferir tudo à mão (RA06) e a ferramenta perde valor | **Muito alto** | Um único prazo perdido pode bastar para o abandono e para dano reputacional ("não confio") |
| F: cobrança e cancelamento | Atrito na saída vira reclamação pública e contestação. Prejudica mais a aquisição (reputação) do que a retenção | Alto (aquisição) | Maior volume relativo na amostra |
| D: instabilidade | Indisponibilidade em horário crítico (protocolo e audiência) leva a buscar um sistema de backup | Alto | Dependência total de nuvem e de um único fornecedor |
| G: suporte em horário comercial | Problemas à noite ou no fim de semana ficam sem solução | Médio | Advogados trabalham fora do horário comercial |
| C: consultas e créditos | Sensação de pagar e não receber | Médio | Modelo de créditos |
| E: IA e cálculos | Retrabalho; risco de peça ou cálculo errado | Médio/Alto | Erros técnicos têm consequência processual |
| J: sem integração ou exportação | Lock-in: retém no curto prazo, mas gera ressentimento e barreira de entrada para concorrentes | Ambíguo | Para o Juris Desktop, **a importação/exportação aberta é uma alavanca de aquisição** |
| Elogios (amplitude, captação) | Retêm pelo ecossistema (JusMatch, IA, calculadoras) | Positivo | O Juris Desktop não terá marketplace nem nuvem: precisa vencer em confiabilidade, privacidade e custo |

---

## 4. Riscos classificados (crítico / médio / baixo)

Riscos observados no mercado e o que significam para o Juris Desktop.

| Risco | Evidência | Classe | Implicação para o Juris Desktop |
|---|---|---|---|
| Prazo não alertado ou mal calculado | RA05, RA06; manual de prazos sem regra de contagem | **Crítico** | O motor de prazos precisa de testes automatizados (dias úteis, feriados, recesso) e de alertas que não dependam de rede |
| Perda ou corrupção do banco local (SQLite) | Inerente ao modelo local-first | **Crítico** | Backup automático, verificação de integridade e restauração testada são obrigatórios |
| Dados processuais desatualizados ou incompletos vindos de fonte externa | Manual JusProcessos (tribunais, sigilo); termos do DataJud (o CNJ não garante atualidade) | **Crítico/Médio** | Mostrar "última atualização" e a fonte; nunca dar a entender que a captura é completa |
| Erro de cálculo (índice, juros, termo inicial) | Relato do PASEP (não verificado); peso processual do cálculo | **Médio/Crítico** | Memória de cálculo transparente, índices com fonte e data, casos de referência |
| Exclusão em cascata irreversível | Manual JusProcessos (excluir processo apaga prazos) | **Médio** | Lixeira e confirmação explícita; prazos órfãos são preservados |
| LGPD e sigilo profissional | RA03, RA20 | **Médio** | Dados ficam locais, criptografia opcional, sem telemetria por padrão, exportação e exclusão a pedido do titular |
| Indisponibilidade | RA13, RA26, RA29 | **Médio** (baixo para o Juris Desktop) | Offline-first elimina essa dor; as integrações online são opcionais |
| Atrito comercial | Categoria F | **Baixo** para o Juris Desktop | Sem assinatura nem cobrança recorrente; se houver licença paga no futuro, regras claras de reembolso |
| UX e paridade de plataformas | AS3, AS6 | **Baixo** | Uma única plataforma (Windows); testes de usabilidade nos fluxos críticos |
| Uso de dados licenciados ou sensíveis (consultas de CPF, CNH, crédito) | Página JusFinder | **Médio** (jurídico) | **Não replicar** sem base legal e fornecedor licenciado |

---

## 5. Quick Wins (baixo esforço, alto impacto)

1. **Painel "Hoje / Próximos 7 dias / Atrasados"** na tela inicial, com contagem e cores; um clique leva ao processo.
2. **Notificações nativas do Windows** (API de Notification do Electron), com lembretes em D-5, D-2, D-1 e D-0 configuráveis, que disparam sem internet e com o app na bandeja.
3. **Calculadora de prazo processual** em dias úteis, com feriados nacionais pré-carregados e feriados locais editáveis, mostrando a contagem dia a dia.
4. **Backup automático diário** do SQLite com retenção (7 diários e 4 semanais) e botão "Restaurar".
5. **Exportação total** (CSV/JSON) de processos, prazos, clientes e agenda, mais exportação ICS da agenda.
6. **"Marcar como lido" consistente:** lançar um prazo marca o andamento como tratado (corrige a dor do RA05).
7. **Lixeira** para processos, prazos e clientes, sem exclusão em cascata silenciosa.
8. **Indicador de origem e atualização** em cada dado ("inserido manualmente em…", "importado de… em…").
9. **Busca global instantânea** (FTS5 do SQLite) por CNJ, parte, cliente e texto de andamento.
10. **Modo de verificação diária:** checklist "conferi as publicações hoje", com registro de data e hora (uma rede de segurança que o usuário do RA06 fazia à mão).

## 6. Melhorias estruturais

1. **Motor de prazos determinístico e testado:** regras do CPC (art. 219, dias úteis; art. 220, suspensão de 20/12 a 20/01; art. 224, exclusão do dia do começo e publicação no primeiro dia útil após a disponibilização). Calendário de feriados versionado por tribunal e comarca. Suíte de casos de referência ("golden tests").
2. **Camada de fontes de dados plugável** (manual, importação de arquivo e, opcionalmente, conectores públicos como DJEN e DataJud), com registro de quando e de onde veio cada dado e tratamento explícito de falhas: nada de "sucesso silencioso".
3. **Robustez do SQLite:** WAL, transações, migrações versionadas, `PRAGMA integrity_check` na inicialização, backup online (API de backup do SQLite) e testes de restauração.
4. **Trilha de auditoria** (append-only) para criação, alteração e conclusão de prazos e cálculos.
5. **Motor de cálculo com memória de cálculo:** índices oficiais (BCB/SGS, IBGE) em tabela local versionada, atualizável e com hash; relatório em PDF que mostra cada parcela, índice, juros e termo.
6. **Segurança local:** criptografia opcional do banco (chave protegida pelo DPAPI do Windows ou senha local), sem telemetria por padrão e com logs sem dados pessoais.
7. **Arquitetura Electron segura:** `contextIsolation` ativo, `nodeIntegration` desativado no renderer, IPC tipado e validado, CSP restrita, atualização assinada.
8. **Desempenho:** índices no SQLite, consultas paginadas e metas medidas em CI (base sintética de 10 mil processos).

## 7. Diferenciais competitivos do Juris Desktop

| Diferencial | Dor que ataca | Observação honesta |
|---|---|---|
| **Local-first e offline** | D (instabilidade), G (suporte fora de hora) | Em troca, não há monitoramento automático "na nuvem" sem conector externo |
| **Sem login, sem assinatura, sem créditos** | F (maior categoria de queixas), C (créditos) | É preciso definir o modelo de sustentabilidade, se houver |
| **Privacidade por padrão** (dados na máquina do advogado) | H (LGPD), sigilo profissional | A responsabilidade pelo backup passa ao usuário, daí o backup automático (P0) |
| **Transparência de prazos e cálculos** (regra visível, memória de cálculo) | A, E | Exige curadoria de feriados e índices |
| **Portabilidade total** (exportação aberta) | J (lock-in) | Facilita entrada e saída de usuários |
| **Alertas que não dependem de servidor** | A | Só funcionam com o PC ligado; mitigar com exportação ICS para o celular |
| **Sem limites artificiais** (processos, cálculos) | C, F | — |

Limitações assumidas: sem app mobile, sem multiusuário em tempo real, sem consultas a bases privadas (CPF, crédito, veículos), sem marketplace de clientes.

## 8. Matriz de funcionalidades e prioridades

Legenda de esforço: B = baixo, M = médio, A = alto. "Dep. externa" = depende de dado ou serviço de terceiros.

| Funcionalidade | Dores atacadas | Jusfy (público) | Prioridade JD | Esforço | Dep. externa |
|---|---|---|---|---|---|
| Cadastro de processos (CNJ validado, partes, vara, cliente) | A, J | Sim (por OAB ou CNJ) | **P0** | B | Não |
| Prazos com motor de contagem e alertas locais | A | Sim (manual, lembretes) | **P0** | M | Feriados (curadoria) |
| Painel Hoje/Próximos/Atrasados | A | "Próximos prazos" e Mural | **P0** | B | Não |
| Clientes e vínculo com processos | — | Sim | **P0** | B | Não |
| Tarefas e agenda (com exportação ICS) | A | Agenda Google citada | **P0** (local) / P1 (ICS) | B/M | Não |
| Backup, restauração e exportação | J, risco crítico | Não documentado | **P0** | B | Não |
| Atualização monetária e juros com memória de cálculo | E | JusCalc | **P0** | M | Índices BCB/IBGE |
| Lançamento manual de andamentos e publicações | A/B | Automático (nuvem) | **P0** | B | Não |
| Importação de publicações (DJEN) | A/B | Monitoramento | P1 | M/A | API pública CNJ (termos a confirmar) |
| Movimentações via DataJud | B | Monitoramento | P1 (uso não comercial) | M | CNJ (termos restritivos) |
| Modelos de documentos com variáveis (DOCX) | E | JusFile e JusGPT | P1 | M | Não (modelos próprios) |
| Honorários e financeiro local (contas a receber) | — | Jusfy Pay | P1 | M | Não |
| Relatórios (PDF/CSV) | — | Só no plano empresarial | P1 | M | Não |
| Calculadoras trabalhista e previdenciária | E | Sim | P1/P2 | A | Regras e tabelas oficiais |
| IA (resumo, minuta) opcional, com chave própria ou modelo local | E | JusGPT | P2 | M | Provedor LLM ou modelo local |
| Transcrição de áudio local | — | Ju da Jusfy | P2 | M | Modelo local (ex.: whisper.cpp) |
| Assinatura eletrônica | — | JusSign | P2 | A | Prestador/ICP-Brasil |
| Consultas CPF/CNPJ/veículos | — | JusFinder | **Não fazer** | — | Bases licenciadas, risco LGPD |
| Marketplace de clientes, sites, e-mail | K | JusMatch, JusPage | **Fora de escopo** | — | Regras da OAB sobre publicidade |

---

## Requisitos derivados para o Juris Desktop

Cada requisito tem critério de aceite testável. "P0" é obrigatório para a primeira versão.

**Prazos e alertas**
- **RQ-01 (P0):** calcular prazos em dias úteis, excluindo sábados, domingos, feriados nacionais pré-carregados e feriados ou suspensões cadastrados pelo usuário por tribunal ou comarca. Aceite: com disponibilização numa sexta-feira e prazo de 15 dias úteis, o vencimento calculado é igual ao de um caso de referência revisado manualmente, e o sistema mostra a lista de dias contados.
- **RQ-02 (P0):** tratar o período de 20/12 a 20/01 como suspensão (CPC, art. 220), com opção de desativar por tribunal. Aceite: no teste automatizado, um prazo em curso em 18/12 fica suspenso e volta a correr no primeiro dia útil a partir de 21/01, com a contagem restante preservada.
- **RQ-03 (P0):** dada a data de disponibilização da publicação, considerar como publicação o primeiro dia útil seguinte e iniciar a contagem no primeiro dia útil após a publicação (CPC, art. 224). Aceite: testes unitários cobrem feriado na véspera e no dia seguinte.
- **RQ-04 (P0):** disparar notificação nativa do Windows em D-5, D-2, D-1 e D-0 (configurável) com o app minimizado na bandeja e **sem conexão de rede**. Aceite: em teste com relógio simulado e rede desligada, as quatro notificações disparam; ao reabrir após ficar desligado, alertas vencidos aparecem em "Atrasados".
- **RQ-05 (P0):** um alerta só deixa de aparecer após confirmação explícita do usuário ("ciente" ou "concluído"), registrada com data e hora na trilha de auditoria.
- **RQ-06 (P0):** a tela inicial mostra Hoje, Próximos 7 dias e Atrasados com contadores. Aceite: com 1.000 prazos, a tela carrega em menos de 500 ms em hardware de referência.
- **RQ-07 (P0):** lançar um prazo a partir de um andamento marca o andamento como "tratado". Aceite: o andamento não volta a aparecer como "não lido".

**Integridade e dados**
- **RQ-08 (P0):** excluir um processo **não** apaga prazos sem confirmação específica. Todo item excluído vai para a lixeira por 30 dias, com restauração. Aceite: excluir e restaurar devolve o processo e os prazos idênticos (mesmo hash dos registros).
- **RQ-09 (P0):** backup automático diário do banco, com retenção configurável (padrão: 7 diários e 4 semanais), e restauração pela interface. Aceite: o backup restaurado passa em `PRAGMA integrity_check` e as contagens de registros batem.
- **RQ-10 (P0):** na inicialização, rodar verificação de integridade. Se houver falha, oferecer restaurar o último backup íntegro, sem sobrescrever o arquivo corrompido (que fica em quarentena).
- **RQ-11 (P0):** exportar todos os dados (processos, partes, andamentos, prazos, tarefas, clientes, agenda e cálculos) em JSON e CSV, e a agenda em ICS. Aceite: exportar e reimportar num banco vazio reproduz os mesmos registros.
- **RQ-12 (P0):** cada andamento, publicação ou prazo guarda a origem (manual, importação ou conector) e a data e hora de criação e alteração, visíveis na interface.
- **RQ-13 (P0):** validar o número CNJ (dígito verificador, Resolução CNJ 65/2008) e recusar ou alertar números inválidos. A OAB do usuário é campo opcional, com validação de formato e UF.

**Cálculos**
- **RQ-14 (P0):** a atualização monetária usa índices de tabela local com fonte (ex.: série BCB/SGS), data de atualização e hash. O relatório PDF mostra, por parcela, índice, fator, juros (simples ou compostos, com período), multa e honorários. Aceite: três casos de referência conferidos manualmente batem ao centavo.
- **RQ-15 (P1):** atualizar índices em um clique a partir de fontes públicas, com prévia das mudanças antes de gravar. Sem rede, o app usa a última tabela e avisa a data.

**Privacidade e segurança**
- **RQ-16 (P0):** nenhum dado sai da máquina sem ação explícita do usuário. A telemetria vem desligada por padrão. Aceite: um teste de rede com o app em uso normal não registra conexões de saída além da checagem de atualização, que é desativável.
- **RQ-17 (P1):** criptografia opcional do banco em repouso, com a chave protegida pelo DPAPI do Windows ou por senha local.
- **RQ-18 (P0):** a configuração do Electron segue boas práticas (contextIsolation, sem nodeIntegration no renderer, IPC com validação de esquema, CSP restrita). Aceite: checklist automatizado no CI.

**Desempenho e usabilidade**
- **RQ-19 (P0):** a busca global (CNJ, parte, cliente, texto) responde em menos de 300 ms numa base sintética de 10 mil processos e 200 mil andamentos.
- **RQ-20 (P0):** a inicialização a frio leva menos de 3 s em hardware de referência (SSD, 8 GB de RAM).
- **RQ-21 (P0):** os fluxos críticos (cadastrar processo, lançar prazo, concluir prazo) podem ser feitos só pelo teclado e completados em no máximo 5 interações. Aceite: teste E2E (ex.: Playwright para Electron).

**Integrações opcionais (pós-P0)**
- **RQ-22 (P1):** conector de publicações do DJEN (comunica.pje.jus.br) por OAB e UF, com execução manual ou agendada, registro de falhas visível e aviso permanente de que a captura pode ser incompleta. **Pré-requisito:** validar os termos de uso da API.
- **RQ-23 (P1):** conector DataJud **somente** se o uso respeitar o termo de uso (finalidade não comercial; o CNJ não garante atualidade), com aviso na interface.
- **RQ-24 (P2):** IA opcional (resumo de andamentos, minuta) desativada por padrão, com aviso de envio de dados a terceiros e opção de modelo local.

---

### Fontes consultadas (abertas diretamente, salvo indicação)

- <https://jusfy.com.br/>, <https://jusfy.com.br/jusprocessos>, <https://jusfy.com.br/jusgpt/>, <https://jusfy.com.br/jusfinder>, <https://jusfy.com.br/juscalc>, <https://jusfy.com.br/jussign>, <https://jusfy.com.br/ju-da-jusfy>, <https://jusfy.com.br/jusfypay/>
- <https://help.jusfy.com.br/>, <https://help.jusfy.com.br/manual-de-uso-jusprocessos>, <https://help.jusfy.com.br/manual-de-uso-prazos>, <https://help.jusfy.com.br/jusfinder-por-que-minha-consulta-aparece-como-processando-e-o-que-fazer>, <https://help.jusfy.com.br/tudo-o-que-voc%C3%AA-encontra-na-jusfy?hsLang=pt-br>
- App Store (feed RSS e lookup) e Google Play: links na seção 0.1
- CAAMG, PDF de perguntas e respostas (11/11/2025)
- Brazil Journal (16/12/2022): <https://braziljournal.com/a-jusfy-quer-ser-o-sistema-operacional-do-advogado/>; Startups (22/07/2026): <https://startups.com.br/negocios/legaltech/jusfy-levanta-serie-a-de-us-15m-liderada-pela-quona/>
- CNJ, comunicações processuais e DJEN: <https://www.cnj.jus.br/programas-e-acoes/processo-judicial-eletronico-pje/comunicacoes-processuais/>; DataJud, termo de uso: <https://datajud-wiki.cnj.jus.br/api-publica/termo-uso/>
- Reclame Aqui: **não aberto** (HTTP 403); só títulos e trechos de busca, como indicado na seção 2.2
