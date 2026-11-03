# Módulo Consultas jurídicas — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` em `/jusfinder/query` (`ev_5012fa39…`, `ev_9b3fe32d…`); `observe-web-session` (`ev_916c9df4…`) · Interação: usuário, navegação CDP e Playwright. **Nenhuma consulta foi executada** (consomem créditos e envolvem dados de terceiros)._

## Estrutura observada (fatos)
- **Página "Consultas"**, abas **Consultas** e **Histórico**, contador de **"créditos disponíveis"** e botão **"Comprar créditos"**.
- **Ferramentas da página:** busca ("Pesquisa pelo título, descrição ou resultados obtidos na consulta"), Filtros, "Configuração de relatórios" e "Fazer sugestão".
- **"Múltiplas Consultas"** ("Realize várias consultas no mesmo documento de uma vez só").
- **Catálogo (cartões com "Ver exemplo" e "Consultar"):**
  - **Pessoas:** Localização por nome; Dados por telefone; Localização de pessoa; Dados profissionais; Relacionamentos.
  - **Veículos:** Débitos veiculares; Dados da CNH; Rastreamento de veículo; Propriedade veicular; Dados do veículo.
  - **Empresas:** Grupo econômico; Situação cadastral; Marcas e patentes; Participações societárias; Dados da empresa.
  - **Imóveis e crédito:** Imóveis financiados; Imóveis rurais; Restrição de crédito.
- **Tipos de entrada indicados nos cartões:** Nome, Telefone, CPF, CNPJ, Placa de veículo.
- **Uma rota de resultado** foi vista numa aba aberta pelo próprio usuário (`/resultado/...`); o conteúdo não foi inspecionado.

## Desconhecido
- Fornecedores de dados por trás de cada consulta (processados no servidor) e preço de cada uma em créditos.

## Consequências para o Juris Desktop (V2, item 6)
- **Não reproduzir** consultas de dados pessoais (localização, telefone, CNH, crédito, relacionamentos). Elas dependem de bases privadas e exigem base legal; o próprio V2 proíbe busca indiscriminada de dados pessoais.
- **Implementar com fontes públicas e legítimas:**
  - situação cadastral e dados da empresa por CNPJ (BrasilAPI/Receita), já usados no cadastro de clientes;
  - índices econômicos (BCB/SGS);
  - cotações e câmbio (BCB PTAX, fonte oficial).
- **Recursos de interface a adotar:** catálogo com busca, categorias e favoritos, **histórico de consultas**, relatório exportável, fonte e data da informação em cada resultado, e aviso de custo externo quando houver.
