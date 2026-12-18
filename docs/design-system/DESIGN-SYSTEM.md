---
expx_schema: 1
expx_tool: designx
kind: design_system
nome: nymbus-pedidos-design-system
versao: 0.1.0
origem: cartografia_automatica
stack: [html, css-puro, js-vanilla]
tokens: public/style.css
auditavel: true
consistente: false
drift_detectado: 14
criado_em: 2026-12-11
atualizado_em: 2026-12-15
---

# Design system — Nymbus Pedidos

Para novas decisões de interface, comece pelo [padrão visual da Nymbus](../../design/PADRAO-VISUAL.md). O inventário abaixo registra o código existente, inclusive diferenças que a revisão por tela vai tratar.

Espelho do visual levantado do código em 2026-12-11. **A fonte da verdade é o CSS atual do
projeto**: use `public/style.css` para os tokens do painel, `public/site-base.css` para as
telas públicas e `public/dashboard.css` para a composição do dashboard publicado na v196.
Este inventário registra as medições da auditoria de 11/12; confira o código atual e os
guias `docs/arquitetura/design-system.md` e `design/UI.md` antes de implementar.

Regras de marca que prevalecem sobre qualquer sugestão do designx (skill
`regras-design` e `copy-nymbus`): cor sólida sem gradiente, sem emoji na UI,
ícone de biblioteca, sem travessão como conector no texto.

## Stack visual

- CSS puro, sem framework nem pré-processador. Folhas por contexto:
  - `public/style.css` (painel, cadastro, checkout, termos, privacidade e admin-master).
  - [Site e login](../arquitetura/site-e-login.md) usam `public/site-base.css`, Plus Jakarta Sans local (400 a 800) e `landing.css` ou `login.css` conforme a página.
  - `public/cardapio.css` (cardápio web público `/c/:slug`), **independente de propósito**
    (`cardapio.css:2-4`), com cópia do `:root`.
- No painel e no cardápio, **Plus Jakarta Sans** 400/500/600/700 do Google Fonts
  (`style.css:1`, `cardapio.css:7`), pilha `'Plus Jakarta Sans', -apple-system, sans-serif`
  (`style.css:261`). Mono por `--fonte-mono` (`style.css:44`).
- Ícones: SVG inline no desenho Lucide (viewBox 24, `stroke="currentColor"`,
  `aria-hidden`), em constantes por arquivo (`app.js:1886-1887`) ou no HTML. Não há
  pacote instalado. Tamanhos dominantes 16 e 18; `stroke-width` dominante 2.
- Tema **só escuro**, sem tema claro nem `prefers-color-scheme`
  (`cardapio.css:5`: "Tema escuro fixo"). Única superfície clara: impressão
  (`style.css:5238`).

## Tokens (`public/style.css:3-67`)

Sistema **achatado**: nomes semânticos com valor bruto direto, sem camada raw por
trás e sem `var()` dentro do `:root`.

| Grupo | Tokens | Linhas |
|---|---|---|
| Superfícies | `--bg-primary #0F1117` · `--bg-surface #1A1D27` · `--bg-elevated #222533` · `--bg-overlay #2A2E3F` | 4-7 |
| Bordas | `--border #2E3247` · `--border-subtle #242738` | 9-10 |
| Texto | `--text-primary #F0F2FA` · `--text-secondary #8B92B3` · `--text-disabled #4A5068` · `--text-secondary-fg #9AA1BF` (para fundo overlay) | 12-18 |
| Marca primária (roxo) | `--accent #6344BC` · `--accent-hover #7150D0` · `--accent-fg #A589EA` (texto roxo) · `--accent-subtle rgba(99,68,188,.16)` · `--accent-rgb` | 20-24 |
| Marca secundária (ciano) | `--secondary #73D2E6` · `--secondary-hover #5BC2D8` · `--secondary-subtle` | 26-28 |
| Estados | `--success #22C55E` · `--error #EF4444` · `--error-hover #DC2626` · `--error-fg #F87171` · `--warning #EAB308` · `--info #3B82F6`, cada um com `-subtle` | 30-48 |
| Raio | `--radius-sm 6px` · `--radius 10px` · `--radius-lg 14px` · `--radius-xl 18px` | 54-57 |
| Sombra | `--shadow-sm` · `--shadow-md` · `--shadow-lg` | 50-52 |
| Espaçamento | `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 20 · `-6` 24 · `-8` 32 (sem `-7`) | 60-66 |
| Componente | `--mesa-sz 110px` (`6263`) · `--mon-cor` por variante (`6842-6850`) | — |

**Sem token (valor solto no CSS):** escala de fonte (base 14px/1.5, `style.css:265-266`;
dominantes 13, 12, 11, 14, 15, 16, 20), pesos (700 e 600 dominam), altura de
controle, tamanho de ícone, z-index, duração e curva de movimento, raio pill.

## Componentes prontos

| Componente | Seletor | Linha em `style.css` |
|---|---|---|
| Botão primário (roxo) | `button` · `:hover` · `:active` · `:disabled` | 1137 · 1151 · 1152 · 1187 |
| Variantes de botão | `.secundario` · `.perigo` · `.mini` · `.mini-lista` (min-height 36) | 1154 · 1165 · 1177 · 1181 |
| Botão só ícone | `button.eq-icone-btn` 36×36 · `.btn-som` | 7381 · 1020 |
| Campo | `input/textarea/select`, foco com borda accent + halo 3px · `.campo` · `.campo-prefixo` | 1094-1117 · 1204 · 5257 |
| Card | `.card` · `.metrica-card` | 1194 · 2122 |
| Pill / selo | `.tag` (+`-entrega/-retirada/-local`) · `.selo-pag` (+pago/areceber/cancelado/esgotado/baixo) · `.filtro-chip` | 2322 · 5491 · 2210 |
| Modal | `.modal-overlay` (z 1000) · `.modal-caixa` · `.np-modal` · `<dialog>` `.receber-dialogo` | 2637 · 2680 · 2700 · 115 |
| Confirmação destrutiva | `confirmar()` / `confirmarComOpcao()` (Promise, devolve foco) | `app.js:188`, `app.js:250` |
| Toast | `.toast` `.sucesso` `.erro` | 2591-2624 |
| Tabela | `table/th/td`, th 11px uppercase, linha com barra accent no hover · `.tabela-scroll` | 2290-2320 · 2376 |
| Tile | `.pdv-tile` · `.mesa-card` | 5576 |
| Gaveta lateral | `.gaveta` = `.mesa-painel` (direita, `min(440px,100vw)`) | 6362-6393 |
| Abas segmentadas | `.cfg-subnav` · `.receber-abas` · `.editor-tabs` | 1791 · 161 · 3639 |
| Estado vazio | `.estado-vazio` (+ locais `.receber-vazio`, `.il-vazio`) | 2554 |
| Carregando | `.est-esqueleto` (só Estoque) · `.qr-spinner` | 7009 · 1624 |
| Topo de tela | `.tela-topo` · `.pedidos-topo` · `.cardapio-topo` · `.cfg-topo`, título 20px/700 | 2110 · 2096 · 1229 · 1703 |
| Navegação principal | `.sidebar` fixa 240px · `nav button` | 515 · 829 |

## Padrões de tela

- **Topo:** título 20px com subtítulo à esquerda e ações à direita, em flex com quebra.
  Há cinco variantes paralelas da mesma ideia (`.tela-topo`, `.pedidos-topo`,
  `.cardapio-topo`, `.cfg-topo`, `.conexao-topo`).
- **Lista:** `table` nativa; no celular (≤640px) vira card com `data-label`.
- **Detalhe:** modal para registro (pedido, estoque, cliente, equipe) e gaveta lateral
  para o que acompanha a operação (mesa, comanda, complementos).
- **Sub-navegação:** abas horizontais segmentadas; o rail vertical é só a navegação
  principal.
- **Estado vazio:** bloco `.estado-vazio` próprio.
- **Paginação:** "Carregar mais" com tamanho fixo (`LIMITE_INICIAL_PEDIDOS = 30`,
  `INCREMENTO_PEDIDOS = 20`, `app.js:5691-5692`).
- **Destrutivo:** sempre o modal `confirmar()`; zero `window.confirm`/`alert`.

## Tom estético

**`denso-operacional`** no painel: controles de 36-40px, corpo 14px com 13px
dominante, linha de tabela de ~40px, sidebar fixa, borda 1px e só sombra `-sm` nos
cards. O site e o login usam a composição pública aprovada. O cardápio do restaurante tem identidade própria.

## Contraste (WCAG, calculado dos tokens)

| Par | Razão | Situação |
|---|---|---|
| `--text-primary` sobre qualquer superfície | 12.0 a 16.9 | passa |
| `--text-secondary` sobre `--bg-overlay` | 4.39 | falha; usar `--text-secondary-fg` (5.27) |
| `--text-disabled` sobre surface/elevated | 2.11 / 1.91 | falha (57 usos, inclusive `.estado-vazio`) |
| branco sobre `--accent` | 6.81 | passa |
| `--error` sobre surface | 4.47 | falha por pouco em texto 13px; usar `--error-fg` (5.39) |
| branco sobre `--error` | 3.76 | falha; usar `--error-hover` (4.83) |
| `--info` sobre info-subtle | 3.95 | falha em `.tag-entrega` 11px |
| `--accent` como borda de foco sobre surface | 2.47 | abaixo de 3:1 para não-texto |
| branco sobre `--secondary` | 1.74 | nunca usar texto branco no ciano |

## Drift (14 categorias)

1. **Hex fora do `:root`:** 50 em `style.css` (44 são `#fff`, ex. `style.css:1144`), 17 em `cardapio.css`, 2 em `style=` (`admin.html:819`, `823`), 10 em JS de aparência do Stripe.
2. **`rgba()` solto:** 83 em `style.css`, 29 no cardápio, vários iguais a um token (`style.css:1470` = `--warning-subtle`, `2753` = `--accent-subtle`).
3. **Fallback hex dentro de `var()`:** 4 (`style.css:481`, `5218`, `1875`; `cardapio.css:401`).
4. **Token fantasma:** `--surface` (`style.css:3551`) e `--surface-subtle`, que não existem no `:root`; o doc diz que `--surface` foi removido.
5. **`:root` duplicado no cardápio:** 24 tokens copiados (`cardapio.css:9-35`), sem `--space-*`, `--warning`, `--info`.
6. **Espaçamento bruto:** 1198 padding/gap/margin brutos contra 165 com `var(--space-*)`; 10px e 14px nem estão na escala.
7. **Token faltando:** raio pill (`999px` 38×, `20px` 11×), backdrop (13×), bordas de estado (17×).
8. **z-index sem escala:** 29 valores distintos (1 a 9999).
9. **Escala de fonte sem token.**
10. **`outline: none` sem substituto claro:** `style.css:1390` (busca do cardápio) e `5642` (quantidade do PDV); no cardápio o substituto é borda de 2.47:1.
11. **Gradiente** (proibido pela marca): 10 declarações (`style.css:314` `.auth-marca`, glows da antiga landing `4639`, `4781`, `4816`; `cardapio.css:74`, `195`, `305`).
12. **Glifo como ícone:** `✕` em 6 botões de fechar (`admin.html:2252`, `2293`, `2314`, `2437`; `admin-master.html:320`; `style.css:4764`).
13. **Movimento:** `transition: all` 2× (`cardapio.css:159`, `333`); durações sem token; `prefers-reduced-motion` parcial, sem cobrir `modalIn` (`2689`), `toastIn` (`2603`) e a `.gaveta` (`6391`).
14. **Ícone inconsistente e fonte duplicada:** 9 valores de `stroke-width`; Plus Jakarta carregada duas vezes em 4 páginas (`@import` + `<link>`, ex. `admin.html:10`).

## Divergências com as boas práticas do designx

Não são drift do projeto: são escolhas existentes que batem de frente com regras do
designx e **precisam de decisão do dono** antes que o auditor as trate como violação.

| Regra designx | O projeto hoje | Evidência |
|---|---|---|
| B1 paginação adaptativa | "Carregar mais" fixo 30 + 20 | `app.js:5691-5692` |
| B2 detalhe em modal, nunca drawer | gaveta para mesa, comanda e complementos | `admin.html:1115`, `1147`, `1726` |
| B3 sub-navegação em rail, nunca abas | abas segmentadas em Configurações, Receber e editor | `style.css:1791`, `161`, `3639` |
| B5 destrutivo com o nome do item | `confirmar()` recebe título e mensagem do chamador | `app.js:188` |
| A6 contraste AA | 6 pares falham (tabela acima) | — |

## Provenance

- origem: cartografia_automatica
- data: 2026-12-11
- metodo: leitura de código em `public/` (grep/awk), evidência em arquivo:linha; contraste pela fórmula WCAG 2.x a partir dos tokens, subtle composto sobre a superfície
- apoio: `docs/arquitetura/design-system.md`, `design/UI.md` (só como pista)
