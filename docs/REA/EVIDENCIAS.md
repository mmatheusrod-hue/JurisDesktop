# Evidências REA — análise funcional da Jusfy (conta do usuário, plano Black)

_Data: 02/11/2026 · REA 6.8.0 (CLI) · Navegador: Chrome 155, perfil isolado, CDP só em 127.0.0.1 · Total: **60 evidências**_

Cada linha é uma execução real do REA com `evidence_id` verificável. As evidências brutas (JSON/PNG) ficam **apenas neste computador**, em `JurisDesktop-tools\rea-evidencias\jusfy\`, porque contêm dados pessoais da carteira do usuário; elas **não** são versionadas no GitHub.

A coluna "Interação" diz quem levou a página ao estado observado. O REA apenas observa. Cliques e navegação foram feitos pelo usuário, por navegação CDP (`cdp-nav.mjs`) ou por Playwright conectado ao mesmo navegador (`explorar-jusfy.mjs`), sempre em aba própria e sem ações destrutivas, financeiras, de envio ou de consulta de terceiros.

| # | Módulo | Estado | Rota | Ferramenta REA | Interação | evidence_id |
|---|---|---|---|---|---|---|
| 1 | Sessão | alvos CDP do navegador | `—` | list-browser-targets | — | `ev_694ae1b65a3f81d0c33c96efd1aaf14bfb67daa38baf8934fe345aa84e51a81e` |
| 2 | Dashboard | estado inicial | `/dashboard` | inspect-web-page (+acessibilidade, formatos JSON) | usuário (login) | `ev_020450f9bf52a8b6dfb09b48027965b34fb075747f5a37775b5d6fd94d7e06b0` |
| 3 | Dashboard | captura | `/dashboard` | capture-web-screenshot | — | `ev_8ebd5dc163c7a429eca56bed26c5a04b7d8d51a9b3059100b2fb00f79d1f6c18` |
| 4 | Navegação | sessão de 5 min | `/jusfinder/query` | observe-web-session | usuário | `ev_916c9df45e2e544560833110c4f099f995e98872e78820efe5ef7c207b8b8e0f` |
| 5 | Processo (detalhe) | página aberta pelo usuário | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | usuário | `ev_c2ccdbf9538e176ebfb267ff4e84f39dbba1d8202ee90d3a2f51f2b0ab096db5` |
| 6 | Processos | carregamento da lista | `/jusprocessos-v2/meus-processos` | inspect-web-page (+formatos JSON) | navegação CDP | `ev_0b5ea7558ddb9eae485a5fdf284e6b4e7caf70ce060b9f862acb0d338ba40797` |
| 7 | Calculadoras | página | `/calculadoras` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_44ee04fb8cdeea75a2805e13dd859a4e59fa12a94074d80825df600e11053406` |
| 8 | Petições (rota do prompt → 404) | página | `/error/error-v1` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_c1343a78e703ad28f2c79f3fcc2558fcd896d1503c167f5717fbfbb953c308b9` |
| 9 | Clientes | página | `/clientes` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_39795836c355ae714db2cdf7c621118388094fd184d244b52f3684f6dc6faaec` |
| 10 | Jurisprudência | página | `/jurisprudencia` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_e61bc5277acafc6d7be1149206e207103998e646aceb01638a1c6bffd9e2b29a` |
| 11 | Petições | página | `/peticoes` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_b6f1c35364099d2965c1d5b5e4a31e226ef115044a6fa78612cbf5b248ad052b` |
| 12 | Prazos | página | `/jusprocessos/prazos/lista` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_20e2823bf202923e40e61efaeb6c1663608e52c925c02b68e9bc1f7b848f41c0` |
| 13 | Consultas | página | `/jusfinder/query` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_5012fa39e2695c1a547e8de0abc7bcb0d1ec6c4e6dabc55ae0c5cdb16fe9274b` |
| 14 | Jurisprudência | página | `/jurisprudencia` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_eec903f551ef13ee5998848a5afa1a6b980e51b2267aef2cb94c2c4de95769c2` |
| 15 | Assistente WhatsApp | página | `/assistente-whatsapp` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_e33a489ad49d06b678567eb343b0aac61198898ab3a8a99f6681dd95b43d8bff` |
| 16 | Jurisprudência | página | `/jurisprudencia` | inspect-web-page (+acessibilidade) | navegação CDP | `ev_cc2db35e1899afe91e92d6f8f18c49d2f843c5ae306619f755458eda9d8a75be` |
| 17 | Assistente WhatsApp | captura (conteúdo em iframe) | `/assistente-whatsapp` | capture-web-screenshot | navegação CDP | `ev_ca127fdd8b1b78f1d35530cd68fdf161a117c0fdca765708071976a14a391585` |
| 18 | Jurisprudência | captura (conteúdo em iframe) | `/jurisprudencia` | capture-web-screenshot | navegação CDP | `ev_55108c734816d21b0c89b433ccf87682f2dfb3ee99039604344e74a891dfc04a` |
| 19 | processos | lista | `/jusprocessos-v2/meus-processos` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_3a84c9c74bdfd6f6de7296764c67ca2e6195844100c0c1d7c8002a384ff42150` |
| 20 | processos | filtros | `/jusprocessos-v2/meus-processos` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_db34efa6dcd63425d8cf0a25df773c339a49c0d25daf1e83f3ed5948a8b8d0ed` |
| 21 | processos | menu-adicionar | `/jusprocessos-v2/meus-processos` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_39f62faa10ad4f4c4402a3133c3674b1b3bc52ec7ce2ade83ef5b34b69e33222` |
| 22 | processos | form-adicionar-cnj | `/jusprocessos-v2/meus-processos/adicao-cnj` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_a3520cf1f02190a2a270b871eb627aabb44c7100cb1a508538dab15289135771` |
| 23 | processos | menu-adicionar-2 | `/jusprocessos-v2/meus-processos` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_b86a0a02a0569efe66ea92af021ffd4d19004e96626e893aaf8726397b2efa27` |
| 24 | processos | form-nova-oab | `/jusprocessos-v2/meus-processos/configuracoes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_bc6b61e152b21a980c5396e60b7be4d7203e31bc5f193db526c825da5b67a6d1` |
| 25 | processos | detalhe | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_d129d1d001383e5365838b49ce2d9fa6c3fe080235e62e3c61bf2a25057ffbd1` |
| 26 | processo-detalhe | aba-Movimentações | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_13edf678af47ba1d0f95f82db9a74ad5089d51ba5541cf11efb84225313379ca` |
| 27 | processo-detalhe | aba-Andamentos | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_f4e98564b3053b36389f35b16e278b2c80abb2ba7d11292422b81f8d8782d34a` |
| 28 | processo-detalhe | aba-Publicações | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_3a0c4012722ebbcc75653e094a0cdc00cf066b26bdd2b6efedc14931275565a8` |
| 29 | processo-detalhe | aba-Documentos | `/jusprocessos-v2/meus-processos/mapa/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_c33ff3892bedcecbc121f5e3218ceeb416d538e1b4afb20d3d3f2ba586ab1ce6` |
| 30 | prazos | lista | `/jusprocessos/prazos/lista` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_16f8de08e29a6b65b21182278532f704bcef3e5d42a91cae7d5b03bd2f250f9d` |
| 31 | prazos | aba-Lista | `/jusprocessos/prazos/lista` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_2593a829e33607ee50a81842c439878ad806b71630665d4eea118780231522f5` |
| 32 | prazos | aba-Calendário | `/jusprocessos/prazos/calendario` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_d5c2af9073de41c9c35bf85c81875a3ac1576bad1d987bdaeaa12d2c7f2b0f64` |
| 33 | prazos | filtros | `/jusprocessos/prazos/calendario` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_5f890f38854610e725bcc2e756a0f8347e662a76bcac02d30a159280c1c15941` |
| 34 | clientes | lista | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_b7e0a69da2128ee910ce12fe05b31072ee3f3574b7d75c4a4d02d2cfc764a70c` |
| 35 | clientes | arquivados | `/clientes/arquivados` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_9e172f3b391acd60c6b476ee88538a3421bfd2bc66b1d296b87f52142cae9640` |
| 36 | clientes | ativos | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_c2f94638cadaaeb2b43404b6586e0e3ae245b7aa8d39e4d707afc907c776708c` |
| 37 | clientes | filtros | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_509638efef30a0b4253cea8f3c515c464da80f28d2c3b9f43409ad0ddc68ac93` |
| 38 | clientes | form-adicionar | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_e25b3587f94dd32e44a0250c02399bb8f722c7617e3aec0bff7be8170d03a245` |
| 39 | clientes | detalhe | `/clientes/:id` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_9553e13a8f9bbceb3cd5346fb1550e74b13febeee9d0397be525261609034f25` |
| 40 | calculadoras | catalogo | `/calculadoras` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_695b9b64e8c0d0fda3145f9e26d7da1f30c1c061652d13785e82cbdafc627271` |
| 41 | calculadoras | meus-calculos | `/calculos` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_fdb2f789718a44e531a61a43e6900df3cec9e99083901031d625145fe673df05` |
| 42 | calculadoras | form-JusCalc Fácil | `/atualizacao` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_cd4dc77c938307db50d68b29c8a068505fc3838471475cabe8226bc8919c1157` |
| 43 | calculadoras | form-JusCalc Completo | `/atualizacao_completo` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_cdfb2ac2897c00fcbefb125cdc59518178a0ac154f07da046ed2bb223eff0589` |
| 44 | calculadoras | form-JusTrabalhista | `/trabalhista` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_b683be6e72d3dae395d499ffc81d0804698c96e3f1a43e426524bb5b69d9caba` |
| 45 | calculadoras | form-JusCriminal Progressão de regime | `/progressao-regime` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_a80300b525f5962b56c9eebab7d6c85db3261d965e82f60a9d4ab01ec114debb` |
| 46 | calculadoras | form-JusCalc Aluguel | `/aluguel` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_6e43b464015b21ffcdd610ae2c6d00cd0bdda87081398e6261e1da34eab8d34a` |
| 47 | peticoes | biblioteca | `/peticoes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_0e6b056ce92b3dfefe1885e577fa79b7feffa9d879f49d24972bcb8f5aff12f4` |
| 48 | peticoes | busca-contestacao | `/peticoes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_540f572511f7ec8e1359e9d6a558d4381557c939ffde62f36e7b05103492a608` |
| 49 | jurisprudencia | inicial | `/jurisprudencia` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_375ca71bf70dcd869b24e12c27a993e9726824912c31d376e86bf7a4ab6d14b7` |
| 50 | consultas | catalogo | `/jusfinder/query` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_9b3fe32d8b35c6d846c238e560812024f8d0dfe8e19ddd383dea2d8d522fcd94` |
| 51 | dashboard | inicial | `/dashboard` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_90fea113e172291bc23ded5cf2fba3e2081dcf63114709c29ed14b9fbbf52dd0` |
| 52 | menu | IA Whatsapp Assistente | `/assistente-whatsapp` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_6a049ae2f67fc96057ae7be960a52c7ee86ffa85fdd7b750e592de1c58c36831` |
| 53 | menu | Prospecção de clientes | `/oportunidades` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_c30bfd750d8526e587c916afecdabf77605168a36729a097005a373cee554122` |
| 54 | menu | Diligências | `/oportunidades/diligencias` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_2807647445bff0d31f977ef24b523bfbac924eae9725ed2f89c6f500d4a781a9` |
| 55 | menu | Site do escritório | `/page` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_96ba7ed09c54720aebdca5a0990b25da4522edbb62c9eb0d078f030f8bb02c0a` |
| 56 | menu | Assinatura digital | `/assinaturas` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_67902668af17c0404c2016ae7460b325d57d8370c9e64627812b268ef819cb84` |
| 57 | menu | E-mail profissional | `/space/domain` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_462e18d3ec7921b063db8642f142d1c572eea6f502bd762b2f2dff58828fa6bf` |
| 58 | menu | Meu Drive | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_63d7c5ab895c3148d95e72e2fdd0b115692aa4f2ced50592fa4c652af870ba15` |
| 59 | menu | IA da Jusfy | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_fc49c533d5aa2d49cd71ff24ee4a0c871fdd00eb99a1310fc3d575e30488bc27` |
| 60 | menu | Jusfy Pay | `/clientes` | inspect-web-page (+acessibilidade) | Playwright (aba própria) | `ev_d739a59e3ad5e7b495a124d29082cc198dbb62279f32529c2548ff86dd0f8834` |

## Limites registrados pelo próprio REA
- A observação começa quando o REA se conecta; atividade anterior não é vista.
- Cabeçalhos, corpos, cookies, valores de armazenamento e payloads **nunca** são retidos. Com opção explícita, só os **formatos** (chaves e tipos) de respostas JSON.
- A rede observada é filtrada pela origem da página (`app.jusfy.com.br`); requisições a outras origens (API de dados) ficam fora por política.
- Conteúdo em iframe de outra origem (Jurisprudência, Assistente WhatsApp) não é inspecionável e foi registrado por captura de tela do REA.
- Páginas `file://` (Electron) exigem `inspect-electron-page`.
