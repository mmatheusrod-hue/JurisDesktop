# Arquitetura — Juris Desktop 0.1.0

## 1. Decisões principais

| Decisão | Escolha | Motivo |
|---|---|---|
| Plataforma desktop | **Electron 45** | Ecossistema maduro para Windows, notificações nativas, bandeja, impressão para PDF, empacotamento NSIS/portátil e testes automatizados reais (Playwright). Tauri exigiria Rust/WebView2 e PySide6 uma segunda stack de UI; nenhum dos dois trazia ganho que compensasse o risco de prazo. |
| Interface | **React 19 + TypeScript + Vite 8** | Componentização, tipagem ponta a ponta com o processo principal. CSS próprio (sem framework), identidade visual original. |
| Banco | **SQLite nativo do Node (`node:sqlite`)** | Disponível no Electron 45 (Node 24.22, SQLite 3.53) sem módulo nativo externo — elimina recompilação (better-sqlite3/node-gyp) e problemas de ABI no empacotamento. WAL, chaves estrangeiras e migrações versionadas (`PRAGMA user_version`). |
| Processo principal | **esbuild** (bundle CJS) | Rápido e simples; todas as dependências ficam embutidas, então o instalador não carrega `node_modules`. |
| Empacotamento | **electron-builder 26** | `dist/JurisDesktop-Setup-<v>.exe` (NSIS, por usuário, pt-BR) e `dist/JurisDesktop-Portable-<v>.exe`. |
| Testes | **vitest** (unitários) + **playwright-core `_electron`** (E2E) | O E2E abre o app real (inclusive o `.exe` empacotado) e usa a interface como um usuário. |

## 2. Estrutura

```
src/
  shared/      Regras puras e tipos (sem Electron): CNJ, calendário forense e prazos, cálculos,
               alertas, sugestões de prazo, auditoria, CSV, ICS, validações, modelos, mascaramento.
  main/
    db.ts        Abertura do SQLite, migrações, transações reentrantes, binding seguro de parâmetros.
    store/       Repositórios: core (perfil, configurações, auditoria, clientes, processos, movimentações),
                 prazos (prazos, histórico, tarefas, agenda, alertas, calendário), extras (documentos, modelos,
                 publicações, índices, busca, painel, auditoria da rotina).
    services/    datajud, djen, bcb, http (tempo limite), backup, secrets (DPAPI), logger (mascarado),
                 exporter (PDF/DOCX), ai (opcional).
    api.ts       Tabela de comandos IPC — cada função executa uma operação real.
    scheduler.ts Serviço local de alertas (a cada 5 min, ao retomar do sono e ao alterar prazos).
    index.ts     Ciclo de vida, janela segura, instância única, bandeja, IPC com verificação de origem.
  preload/     Ponte mínima (`window.juris.call/on`) via contextBridge.
  renderer/    Interface React (páginas, formulários, componentes).
tests/unit     45 testes de regras, banco e conectores.
tests/e2e      Roteiro ponta a ponta (15 cenários + 2 online).
scripts/       build-main, dev, make-icon (ícone gerado em Node puro), licenses (avisos de terceiros).
```

## 3. Modelo de dados (SQLite, esquema v1)

`profile` (OAB/UF — identificação local, não autenticação) · `clients` (CPF/CNPJ únicos e validados) · `processes` (número CNJ único com dígito verificador, tribunal derivado do número, origem `fonte`, `sync_status`, `last_sync_at`, `last_source_update`) · `movements` (hash único por processo → sem duplicidade; `relevante`/`analisada`) · `deadlines` (**prazos judiciais**: processo, ato de origem, tipo, marco/ciência, dias, contagem, vencimento, regra, memória de cálculo, `vencimento_confirmado` + fonte, responsável, prioridade, status, evidência de cumprimento) · `deadline_history` · `tasks` (**separadas** dos prazos) · `events` (agenda) · `documents` + `document_blobs` (arquivos dentro do banco → backup único) · `templates` · `alerts` (chave única por estágio → sem notificação repetida) · `audit_log` · `sync_log` · `index_values` (cache de índices com fonte e data) · `calendar_days` / `suspensions` (calendário forense do usuário) · `publications` (DJEN) · `settings` / `secrets` (cifrados) · `meta`.

## 4. Segurança e privacidade

- Janela com `contextIsolation`, `sandbox`, sem `nodeIntegration`; CSP restritiva no build (`connect-src 'none'` — a interface não acessa a rede; toda chamada externa passa pelo processo principal).
- IPC único (`juris:call`) com lista fechada de comandos e verificação da origem do remetente; configurações só por lista de chaves permitidas; caminhos de arquivo vindos da interface só são aceitos em modo de teste.
- Navegação e novas janelas bloqueadas; links externos apenas `https` no navegador padrão; permissões do Chromium negadas.
- Chaves de API cifradas com `safeStorage` (DPAPI). Logs com mascaramento de CPF, CNPJ, e-mail, telefone, número de processo e chaves.
- Instância única (evita dois processos gravando o mesmo banco). `PRAGMA integrity_check` ao iniciar, com aviso na interface.
- Limitação conhecida: o banco não é cifrado em disco (recomendação: BitLocker + conta do Windows com senha).

## 5. Prazos e alertas (núcleo do produto)

- `shared/prazos.ts`: calendário forense (feriados nacionais incl. 20/11, Carnaval, Sexta-feira Santa, Corpus Christi, Justiça Federal opcional, suspensão 20/12–20/01, feriados locais/suspensões do usuário, expediente reduzido) e cálculo **sugerido** com memória dia a dia (CPC arts. 219, 220, 224; Lei 11.419/06 art. 4º).
- Todo prazo nasce "não confirmado"; a confirmação exige fonte; alterar o vencimento reinicia a confirmação; cumprimento exige evidência; cancelamento exige motivo; tudo fica no histórico.
- `shared/alerts.ts` + `scheduler.ts`: estágios D-5, D-3, D-1, D0 e vencido (diário); lembrete semanal de prazos não confirmados; tarefas do dia/atrasadas; lembretes de compromissos. Notificação do Windows (crítica permanece até o clique) + faixa vermelha persistente na interface até "Ciente". Com a janela fechada o app permanece na bandeja.
- Central Inteligente de Prazos (`shared/sugestoes.ts`): regras transparentes por palavras-chave (sem IA) sugerem prazos a partir de movimentações/publicações; sempre exigem confirmação humana.

## 6. Integrações

| Fonte | Estado padrão | Observação |
|---|---|---|
| API Pública DataJud (CNJ) | **Desativada** | Ativação com aceite dos termos (uso não comercial — Portaria CNJ 374/2026); fonte "CNJ / DataJud" exibida; chave pública configurável; tempo limite de 90 s. |
| DJEN (comunicaapi.pje.jus.br) | Ativa sob demanda | Consulta por OAB/UF do perfil; refiltragem local pela OAB; janela máx. 31 dias; trata 429. Cobertura parcial declarada na interface. |
| BCB/SGS | Ativa sob demanda | IPCA, IPCA-15, INPC, IGP-M, IPCA-E, Selic; cache local; inserção manual com origem registrada. |
| BrasilAPI CNPJ | Ativa sob demanda | Preenchimento de cliente PJ. |
| Anthropic (Claude) | Desativada | Chave do usuário, consentimento explícito, modelo padrão `claude-opus-5-5`, fallback de recusa no servidor. |
| Google Agenda | Não configurada | Requer OAuth próprio; alternativa ativa: exportação `.ics`. |

Todos os conectores tratam falta de rede, tempo limite, 401/403, 429 e 5xx sem afetar as funções locais.

## 7. Backup

`VACUUM INTO` gera um `.jdbackup` (SQLite completo, incluindo documentos), verificado com `integrity_check` e assinatura `meta.app` antes de concluir. Backup automático diário (mantém 7). Restauração valida o arquivo, guarda cópia do estado atual em `backups/seguranca/` e reabre o banco. Exportação adicional de dados em JSON.

## 8. Preparação para versões futuras (sem cobrança ativa)

- Camada de comandos (`api.ts`) isolada da interface → permite adicionar sincronização/servidor sem reescrever telas.
- Conectores desacoplados em `services/` com resultado padronizado (`SyncApplyInput`) → fornecedores licenciados podem ser adicionados.
- Tabela `settings`/`meta` e migrações versionadas → licenciamento/planos poderão ser incluídos por migração, sem quebrar bancos existentes.
