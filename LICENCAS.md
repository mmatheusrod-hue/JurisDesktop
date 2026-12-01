# Licenças e termos de uso

## Código do Juris Desktop
O código-fonte próprio do JurisDesktop é disponibilizado sob a licença MIT, conforme o arquivo [LICENSE](LICENSE). Componentes de terceiros e dados provenientes de APIs continuam sujeitos às respectivas licenças e termos de uso. A licença MIT não concede direitos sobre dados de terceiros nem dispensa o cumprimento desses termos.

## Componentes de terceiros embutidos no aplicativo
Gerado por `npm run licenses` (lista completa com os textos em `build/THIRD_PARTY_LICENSES.txt`, que também é instalado junto do aplicativo em `resources/THIRD_PARTY_LICENSES.txt`).

| Pacote | Versão | Licença |
|---|---|---|
| react / react-dom / scheduler | 19.3.1 / 19.3.1 / 0.28.0 | MIT |
| lucide-react (ícones) | 1.66.0 | ISC |
| docx (+ fflate, nanoid) | 9.15.1 | MIT |
| @anthropic-ai/sdk (+ dependências) | 1.3.0 | Apache-2.0 (dependências: MIT, Apache-2.0, Unlicense) |
| Electron / Chromium / Node.js | 45.2.1 | MIT + licenças do Chromium (`LICENSES.chromium.html` na pasta de instalação) |

## Ferramentas de desenvolvimento (não distribuídas no instalador)
electron-builder (MIT), Vite (MIT), @vitejs/plugin-react (MIT), esbuild (MIT), Vitest (MIT), TypeScript (Apache-2.0), playwright-core (Apache-2.0).

## Fontes de dados e seus termos
| Fonte | Termos relevantes |
|---|---|
| API Pública DataJud (CNJ) | Portaria CNJ 160/2020, alterada pela Portaria 374/2026, e Termo de Uso v1.2: uso apenas para fins legais, **não comerciais** e autorizados; proibido modificar, distribuir, vender ou explorar comercialmente os dados; citar "CNJ / DataJud"; limite de 120 req/min. No app o conector fica desligado até o usuário aceitar os termos. **Se o produto passar a ser comercializado, é necessária autorização do CNJ ou parecer jurídico antes de manter esse conector.** |
| DJEN / Comunica PJe (CNJ) | API pública; limite de 20 req/min por IP; proibido usar múltiplos IPs para contornar limites. |
| Banco Central — SGS | Dados abertos sob licença ODbL; atribuição "Banco Central do Brasil — SGS" exibida na memória de cálculo. |
| BrasilAPI | Serviço comunitário; uso sob demanda, sem varredura. |
| Provedores de IA | Contratados diretamente pelo usuário, com chave própria e cobrança na conta do usuário. |

Detalhes e evidências: `docs/MAPA_APIS.md`.
