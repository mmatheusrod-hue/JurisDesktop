# Módulo Clientes (CRM) — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` em `/clientes` (`ev_39795836…`, `ev_b7e0a69d…`), arquivados (`ev_9e172f3b…`), filtros (`ev_509638ef…`), "Novo cliente" (`ev_e25b3587…`), detalhe (`ev_9553e13a…`), Prospecção (`ev_c30bfd75…`), Diligências (`ev_28076474…`), Assistente WhatsApp (`ev_6a049ae2…`, `ev_e33a489a…`, captura `ev_ca127fdd…`) · Interação: Playwright. Formulários abertos e fechados **sem salvar**. Nomes de clientes não são reproduzidos aqui._

## Estrutura observada (fatos)
- **Lista:** abas **Ativos / Arquivados**; busca "Pesquisa pelo nome ou documento"; ordenação ("Ordem: Alfabética (A-Z)"); visualização "Lista"; paginação.
- **Colunas:** Cliente, **Status** (valor visto: "Potencial", que funciona como lead), Última atualização, **Documentos Essenciais**, Responsável ("Cliente sem responsável") e Ações ("Abrir ações do cliente").
- **Filtros avançados:** Status, Usuário responsável, Área principal, Estado (UF) e intervalo de datas.
- **Novo cliente:** começa pelo **CPF/CNPJ*** (obrigatório) ou pela opção "Não tenho o CPF/CNPJ ainda"; botões Voltar e Salvar.
- **Detalhe do cliente:** botão "Editar". As abas internas não foram expostas na acessibilidade.
- **Prospecção de Clientes** (`/oportunidades`):
  - oportunidades listadas só pelo primeiro nome, com o botão "DESBLOQUEAR" e um saldo de créditos ("Quero mais créditos!");
  - opções "Ver desbloqueadas", "Exibir apenas disponíveis" e "Configurar atualização automática";
  - cerca de 1.600 páginas.
- **Diligências** (`/oportunidades/diligencias`): marketplace de correspondentes (Audiência, Diligência em órgão público, Cópia/retirada de documento), com desbloqueio por crédito e o botão "Quero contratar um correspondente".
- **Assistente WhatsApp** (`/assistente-whatsapp`): página de **venda** ("Atenda todo lead do WhatsApp 24h, no automático. O Assistente da Jusfy responde, tria e encaminha cada conversa pra pessoa certa"), com "Quero o assistente" e "Ver como funciona". **Não está ativo nesta conta**, então não há telas de configuração para observar.
- **Outras áreas:**
  - Assinatura digital "JusSign" (`/assinaturas`, "NOVO DOCUMENTO");
  - E-mail profissional (`/space/domain`, escolha de domínio);
  - Site do escritório (`/page`, assistente "O seu novo site").

## Desconhecido
- Funil completo de status (só "Potencial" foi visto).
- Conteúdo do detalhe (abas) e configuração real do assistente WhatsApp.

## Consequências para o Juris Desktop (V2, itens 10 e 11)
- **CRM:** adicionar **status de atendimento** em funil (lead → entrevista → agendado → aguardando documentos → em análise → contratado → encerrado), responsável, área principal, **checklist de documentos essenciais**, filtros avançados e aba Arquivados (já há "arquivar").
- **Assistente WhatsApp:** a Jusfy só confirma o **posicionamento** do produto ("responde, tria e encaminha 24h"). A implementação seguirá a especificação do V2: WhatsApp Cloud API **oficial**, backend de webhooks separado, entrevista por roteiro e transferência para atendimento humano. Depende de **credenciais da Meta e hospedagem** (custos externos) e fica **planejada/bloqueada** até haver essas credenciais.
- Prospecção paga, marketplace de diligências, e-mail, site e assinatura digital ficam **fora do escopo** da V2 por não serem gestão jurídica local. Prospecção de dados de terceiros também tem risco de LGPD e ética (Provimento OAB 205/2021).
