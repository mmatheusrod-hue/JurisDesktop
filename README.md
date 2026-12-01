# Juris Desktop

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Gestão jurídica acessível, local e de código aberto.**

O JurisDesktop busca reduzir barreiras financeiras para profissionais e pequenos escritórios brasileiros, com ferramentas de organização processual e controle de prazos sem assinatura obrigatória. O projeto está em estágio inicial; contribuições e feedback são bem-vindos.

[English overview](README.en.md) · [Como contribuir](CONTRIBUTING.md) · [Segurança](SECURITY.md) · [Roadmap](ROADMAP.md)

Aplicativo jurídico para Windows 10/11, com dados salvos no próprio computador. **Sem login, sem senha e sem assinatura.** Na primeira execução pede apenas o número e a UF da OAB, que identificam o perfil local.

## O que faz (versão 0.1.0)

- **Central de Prazos**: prazos judiciais separados de tarefas, com processo vinculado, ato de origem, cálculo **sugerido** de vencimento (dias úteis, feriados, recesso, publicação no DJe) com memória de cálculo, confirmação humana com fonte, responsável, histórico de alterações e evidência de cumprimento.
- **Alertas**: notificações do Windows em D-5, D-3, D-1, no dia e após o vencimento, faixa vermelha persistente até a ciência e funcionamento em segundo plano pela bandeja.
- **Processos**: cadastro por número CNJ (dígito verificador conferido; tribunal identificado pelo número), movimentações, **Mapa do Processo** (linha do tempo com movimentações, prazos, tarefas, audiências e documentos), importação de planilha CSV e consulta opcional à API Pública do DataJud.
- **Publicações**: consulta ao Diário de Justiça Eletrônico Nacional (DJEN) pela OAB do perfil, com criação de prazo a partir da publicação.
- **Clientes**, **Tarefas**, **Agenda** (mês/semana/dia, exportação `.ics`), **Documentos** (arquivos dentro do banco + modelos próprios gerando PDF/DOCX).
- **Calculadoras**: atualização monetária com índices do Banco Central (SGS), juros, multa, honorários e contagem de prazos, sempre com memória de cálculo.
- **Auditoria da Rotina**: pendências priorizadas (prazos vencidos/não confirmados, tarefas esquecidas, falhas de sincronização, dados desatualizados, falta de backup) com relatório em PDF.
- **Backup e restauração** verificados, backup automático diário e exportação em JSON.
- **Assistente de IA opcional** (chave própria do usuário; nada é enviado sem configuração e consentimento).

## Instalação

- Instalador: `dist/JurisDesktop-Setup-0.1.0.exe` (instala para o usuário atual, cria atalhos).
- Portátil: `dist/JurisDesktop-Portable-0.1.0.exe` (não instala; os dados ficam no perfil do Windows).
- Os executáveis **não têm assinatura digital**; o Windows SmartScreen pode exibir "Fornecedor desconhecido" → "Mais informações" → "Executar assim mesmo".
- Dados: `%APPDATA%\Juris Desktop\juris.db` (backups em `...\backups`).

## Desenvolvimento

Requisitos: Windows 10/11, Node.js 24+, Git.

```bash
npm install
npm run dev          # interface com recarga + Electron
npm test             # 45 testes unitários
npm run test:e2e     # testes ponta a ponta no app real
npm run dist         # gera instalador e portátil em dist/
```

Testar o executável empacotado: `E2E_EXE=dist/win-unpacked/JurisDesktop.exe node tests/e2e/run-e2e.mjs` (acrescente `E2E_ONLINE=1` para incluir consultas reais ao DataJud e ao Banco Central).

## Documentação

- `docs/ARQUITETURA.md` — decisões técnicas, modelo de dados, segurança, integrações.
- `docs/RESULTADOS_TESTES.md` — testes executados e resultados.
- `docs/MAPA_APIS.md` — fontes de dados, permissões, custos, cobertura e testes reais.
- `docs/PESQUISA_MERCADO.md`, `docs/INVENTARIO_FUNCIONALIDADES.md` — pesquisa de mercado e requisitos.
- `docs/ANALISE_TECNICA_REA.md` — análise do REA (não instalado) e mapa técnico público.
- `LICENCAS.md` — licenças de terceiros e termos das fontes de dados.
- Continuidade entre agentes: `AGENTS.md`, `CLAUDE.md`, `ESTADO_ATUAL.md`, `PROXIMAS_TAREFAS.md`, `HANDOFF_CLAUDE.md`, `CHECKPOINT.json`.

## Limitações importantes

- Nenhuma fonte pública garante a lista completa de processos de uma OAB. O DataJud não busca por advogado e exclui processos sigilosos; o DJEN tem cobertura parcial e não inclui citações/intimações pelo Domicílio Judicial Eletrônico.
- O vencimento calculado é uma sugestão: feriados locais e portarias só são considerados se cadastrados.
- O sistema reduz o risco de perda de prazo, mas não o elimina; a conferência nos sistemas dos tribunais continua necessária.

Juris Desktop é um software independente. As dependências e integrações de terceiros estão documentadas em [LICENCAS.md](LICENCAS.md).

## Licença

O código próprio é distribuído sob a [licença MIT](LICENSE). As dependências e fontes externas de dados permanecem sujeitas aos respectivos termos. O armazenamento local não equivale a criptografia do banco; proteja o perfil do Windows e os backups.
