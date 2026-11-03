# Intimações por e-mail

Cada advogado cadastra no Juris Desktop o e-mail onde chegam os avisos dos tribunais (PJe, e-SAJ, eproc e serviços de recorte). O app lê esses avisos e cria a publicação com o resumo organizado e a pendência de prazo na Central de Prazos.

## Como usar
1. Abra **Publicações → Intimações por e-mail → Cadastrar e-mail**.
2. Digite o e-mail. O servidor é preenchido pelo domínio:
   - provedores conhecidos (Gmail, UOL, BOL, Terra, Yahoo, iCloud, Zoho);
   - para domínio próprio do escritório, pelo registro MX (Google Workspace, Locaweb, Hostinger, Titan, Zoho, KingHost, Umbler).
3. Informe a senha:
   - **Gmail, Yahoo e iCloud:** use uma **senha de app**, porque a senha normal é recusada. No Gmail, ela fica em myaccount.google.com/apppasswords e exige a verificação em duas etapas.
   - **Outros provedores:** a senha do e-mail.
4. Clique em **Testar e salvar**:
   - o app só salva depois de entrar na caixa em modo leitura;
   - em seguida, busca os avisos dos últimos 30 dias (prazo ajustável em "Mais opções").
5. Depois disso, com o app aberto, a verificação é automática a cada 15 minutos. O botão **Verificar** força uma verificação na hora.

**Outlook, Hotmail e Microsoft 365:** a Microsoft não aceita mais senha em leitores de e-mail e exige login pelo navegador, que ainda não foi implementado. A alternativa é uma regra no Outlook que encaminhe os e-mails dos tribunais para um e-mail Gmail ou do provedor do escritório, e cadastrar esse e-mail no app.

## O que o app faz e o que não faz
- **Lê só os remetentes da lista.**
  - Padrão: `jus.br` (todos os tribunais e o CNJ), `aasp.org.br`, `jusbrasil.com.br`, `jusfy.com.br` e `escavador.com`.
  - A busca é feita no próprio servidor, e o remetente é conferido de novo no app.
  - E-mails de outros remetentes (clientes, pessoais) **nunca são baixados**.
- **Somente leitura:**
  - abre a caixa com `EXAMINE` e baixa com `BODY.PEEK`, então nada é marcado como lido;
  - os comandos de alteração (`STORE`, `EXPUNGE`, `MOVE`, `COPY`, `APPEND`, `DELETE`, `SELECT`) são bloqueados no código;
  - não apaga e não envia e-mail.
- **Conexão cifrada:**
  - TLS na porta 993, com certificado conferido;
  - conexão sem TLS só é aceita em teste e só em 127.0.0.1.
- **Senha:**
  - fica na tabela `secrets`, cifrada pelo cofre do Windows (DPAPI), só neste computador;
  - não volta para a tela, não vai para logs e não aparece em mensagens de erro.
- **Cada advogado vê só os seus e-mails:** no modo escritório, as contas são separadas pelo usuário logado.
- **O que vira publicação:**
  - cada e-mail com número de processo válido (dígito verificador conferido);
  - um resumo diário com vários processos é dividido, um trecho por processo;
  - PDFs anexos e e-mails encaminhados também são lidos;
  - quando o processo está cadastrado, o aviso entra como movimentação ("Aviso por e-mail") e gera pendência de conferência.
- **Data:**
  - a data usada é a do e-mail, e a tela avisa que ela pode não ser a data oficial da intimação;
  - nada vira prazo sem a revisão do advogado.

## Testes
Os testes usam um servidor IMAP **falso** (`tests/imapFalso.mjs`) em 127.0.0.1, com e-mails fictícios. Ele registra cada comando recebido, o que prova que o app não altera a caixa.

- **Unitários:** `tests/unit/email.test.ts`.
- **Teste de tela:** T30, em `tests/e2e/run-e2e.mjs`.
