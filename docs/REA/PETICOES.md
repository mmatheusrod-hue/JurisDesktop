# Módulo Modelos de petição — Jusfy observada

_Data: 02/11/2026 · REA: `inspect-web-page` em `/peticoes` (`ev_b6f1c353…`, `ev_0e6b056c…`) e após busca por "contestação" (`ev_540f5725…`) · Interação: navegação CDP e Playwright (busca digitada). A rota indicada no prompt (`/modelos-de-peticao`) retorna 404 (`ev_c1343a78…`)._

## Estrutura observada (fatos)
- Página **"Petições — Veja as nossas petições"** com **busca** ("Digite aqui..", botão Buscar) e filtros **"Tipo de petição"** (ex.: Inicial, Recursos) e **"Área do Direito"** (ex.: Família – Infância e Juventude, Tributário).
- **Acervo grande e paginado:** cerca de 1.000 páginas sem filtro e cerca de 500 com a busca "contestação".
- **Títulos sem padronização** (ex.: "cont. auxilio a filha", "44- MODELO DE AÇÃO DE DIVÓRCIO LITIGIOSO"). Isso sugere acervo **enviado por usuários** ou coletado, mas é hipótese.
- Botão **"Acessar JusGPT"** (redação com IA).
- A prévia de um modelo **não foi aberta** pela automação (o seletor não encontrou o cartão). O texto dos modelos não foi capturado nem será usado.

## Desconhecido
- Editor, campos variáveis, exportação, favoritos e histórico (não observados).
- Licença e origem dos modelos do acervo.

## Consequências para o Juris Desktop (V2, item 8)
- **Não extrair nem redistribuir** modelos da Jusfy.
- A V1 já tem modelos **originais** com campos variáveis e exportação DOCX/PDF.
- **V2:**
  - ampliar a **biblioteca própria** (redação original), organizada por **área do Direito** e **tipo de peça** (inicial, contestação, recurso, manifestação), com busca textual, favoritos e histórico;
  - permitir **importar os modelos do próprio advogado**;
  - assistente de petição opcional (IA com chave do usuário) que **sinaliza o que não foi verificado** e nunca inventa jurisprudência.
