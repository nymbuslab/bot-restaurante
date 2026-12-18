# Design system da Nymbus Pedidos

Antes de compor uma tela, consulte o [padrão visual do projeto](../../design/PADRAO-VISUAL.md). Este documento detalha os tokens, componentes e restrições operacionais usados para implementar o desenho aprovado.

Consulte o [padrão do site e do login](site-e-login.md) para as duas telas que usam `public/site-base.css`. A fonte local é Plus Jakarta Sans de 400 a 800. A página inicial usa `landing.css` e o login usa `login.css`. As regras de densidade e escala fixa abaixo descrevem o painel em `public/style.css`. O dashboard publicado usa `public/dashboard.css`, com os mesmos tokens e a [composição aprovada](../../design/canvas/dashboard-nymbus/index.html). Use suas [capturas implementadas](../dashboard-lucratividade.md#etapa-4-painel-integrado) como referência de gestão, preservando os componentes de cada módulo.

Marca: **Nymbus Pedidos**. Tema escuro fixo. Fonte: **Plus Jakarta Sans** (Google Fonts), fallback `-apple-system`.
Base: 14px / line-height 1.5.

> Referência completa de UI por tela (o que manter e o que NÃO construir): **`design/UI.md`**.

## Tokens de cor (variáveis CSS)

| Token | Valor | Uso |
| --- | --- | --- |
| `--bg-primary` | `#0F1117` | fundo da página |
| `--bg-surface` | `#1A1D27` | cards, header, nav |
| `--bg-elevated` | `#222533` | inputs, cabeçalho de categoria, hover de linha |
| `--bg-overlay` | `#2A2E3F` | modal, input do simulador |
| `--border` | `#2E3247` | bordas padrão |
| `--border-subtle` | `#242738` | divisórias internas |
| `--text-primary` | `#F0F2FA` | texto principal |
| `--text-secondary` | `#8B92B3` | labels, subtítulos |
| `--text-disabled` | `#4A5068` | placeholders, desabilitado |
| `--accent` | `#6344BC` | roxo — PREENCHIMENTO: botão primário, aba ativa, foco (texto branco em cima) |
| `--accent-hover` | `#7150D0` | hover do botão primário |
| `--accent-fg` | `#A589EA` | roxo CLARO — TEXTO/ÍCONE roxo sobre fundo escuro (preserva contraste) |
| `--accent-subtle` | `rgba(99,68,188,0.16)` | fundo de destaque suave |
| `--secondary` | `#73D2E6` | ciano para links e detalhes secundários |
| `--secondary-hover` | `#5BC2D8` | hover do ciano (texto escuro em cima) |
| `--secondary-subtle` | `rgba(115,210,230,0.14)` | fundo ciano suave |
| `--success` | `#22C55E` | verde — status aberto, tag retirada |
| `--error` | `#EF4444` | vermelho — PREENCHIMENTO e ícone grande: status fechado, erros |
| `--error-fg` | `#F87171` | vermelho CLARO — TEXTO vermelho pequeno sobre fundo escuro (pill/selo) |
| `--warning` | `#EAB308` | amarelo — observação no pedido |
| `--info` | `#3B82F6` | azul — tag entrega |

Cada cor semântica tem variante `*-subtle` com `rgba(..., 0.12)` para fundos.

> **Contraste:** `--accent` (#6344BC) só como **preenchimento** (texto branco). Como
> **texto/ícone sobre fundo escuro**, usar sempre `--accent-fg` (#A589EA) — o roxo cheio
> perde contraste no escuro. No `style.css`, os 3 pontos que usam `--accent` como cor de
> texto passam a `--accent-fg`: `nav button.ativo`, `.btn-ver-pedido` e a pill do simulador.
>
> O vermelho tem a **mesma regra**: `--error` cheio em texto de 11px sobre `--error-subtle`
> fica em **4,0:1**, abaixo do mínimo AA (4,5:1). Pill/selo vermelho usa `--error-fg`
> (**5,4:1**) — hoje em `.selo-cancelado` (Pedidos) e `.selo-esgotado` (Controle de estoque).
>
> **Tags de status são semânticas, nunca de marca:** Entrega = `--info` (azul),
> Retirada = `--success` (verde). Sem laranja em lugar nenhum.

## Favicon (a marca na aba do navegador)

`public/favicon.svg` — o glifo de garfo e faca do cabeçalho da landing, branco sobre um
quadrado arredondado no roxo da marca (`#6344BC`). Todas as páginas HTML declaram
`<link rel="icon" type="image/svg+xml" href="/favicon.svg" />`; sem a tag o navegador
chuta `/favicon.ico` e sobra 404 em todo carregamento.

Três decisões que não são óbvias no arquivo:

- **Fundo sólido, não só o traço.** O glifo é `stroke` puro e sumiria na barra de abas
  escura. O quadrado roxo é o que torna a aba reconhecível de relance.
- **Enquadramento decidido a 16px, não no editor.** O ícone foi renderizado em 16, 32 e
  64px sobre fundo claro e escuro antes de ser aceito. Na primeira versão o glifo ocupava
  metade do quadrado: sobrava roxo e faltava desenho justamente no tamanho da aba. Ficou
  em ~60%, com o traço em `2.2` no espaço de 24.
- **A `/c/:slug` troca pelo logo do RESTAURANTE** (`public/cardapio.js`, no boot, quando
  `config.restaurante.logo` existe). Quem abre aquela página está pedindo comida do
  restaurante, não usando a plataforma. Sem logo cadastrado, fica o ícone da Nymbus.

**A saber:** navegador guarda favicon com força, e o cache-busting do `assets.js` cobre
CSS e JS, não o ícone. Trocar a marca não reflete na hora nas abas já abertas.

## Tokens de forma e sombra

| Token | Valor |
| --- | --- |
| `--radius-sm` | `6px` |
| `--radius` | `10px` |
| `--radius-lg` | `14px` |
| `--radius-xl` | `18px` |
| `--shadow-sm` | sombra discreta (cards) |
| `--shadow-md` | sombra média (login card, toast) |
| `--shadow-lg` | sombra forte (modal) |

Fora da escala de 4 passos, dois formatos fixos e literais (não têm variável própria,
mas são convenção real, não valor solto): **pill** (`border-radius: 999px`, dezenas de
usos — selo, chip, badge, toggle, input arredondado) e **tag** (`4px`, mais quadrada,
usada em etiqueta de item arquivado/destaque no Controle de estoque). Raio de elemento
circular pequeno (dot, avatar) normalmente usa `50%`, não um valor fixo.

## Componentes

| Classe | Descrição |
| --- | --- |
| `button` | botão primário roxo (padrão) |
| `button.secundario` | botão outline neutro |
| `button.perigo` | botão destructivo (vermelho, sem fundo) |
| `button.mini` | botão menor (padding reduzido) |
| `card` | container surface com borda e sombra |
| `campo` | wrapper de campo de formulário com label uppercase |
| `linha` | flex row para campos lado a lado |
| `barra-salvar` | barra sticky inferior para ações de salvar |
| `tag` | pill de status inline (`tag-entrega` = azul/info · `tag-retirada` = verde/success) |
| `selo-pag` | pill semântica ÚNICA do painel + modificador de cor (`selo-pago`, `selo-areceber`, `selo-cancelado`, `selo-esgotado`, `selo-baixo`). Selo novo = modificador novo aqui, **não** uma pill nova por tela |
| `badge-atendimento` | pill do header (`.aberto` verde / `.fechado` vermelho) |
| `nav-badge` | contador roxo na aba do nav |
| `bolinha` | dot de status (`.on` verde / `.off` vermelho / `.wait` amarelo) |
| `estado-vazio` | bloco centralizado para listas sem itens |
| `toast` | notificação flutuante (`.sucesso` / `.erro`) |
| `.aviso` / `.erro` | texto de feedback inline (verde / vermelho) |
| `modal-overlay` + `modal-caixa` | modal de confirmação com animação |
| `sim-wrapper` | container do simulador de chat |
| `sim-bubble-bot` / `sim-bubble-user` | balões do chat (bot esquerda / usuário direita roxo) |

## Tipografia

### Escala de tamanhos (fechada, 14 valores)

| Faixa | Valores | Onde vive |
| --- | --- | --- |
| Interface | 10 · 11 · 12 · 13 · 14 · 15 · 16 | rótulo, label, corpo, linha de tabela, botão, título de tela |
| Destaque | 18 · 20 · 24 · 32 · 40 · 48 · 56 | número de métrica, total, título de card grande |

> **Tamanho novo em tela sai desta lista.** Não existe meio pixel (13,5px), não existe
> `rem` e não existe valor intermediário "só nesta seção". De 24 para cima a escala é
> múltipla de 8, a mesma base do `--space-1..8`, então o próximo degrau se deduz sem
> consultar tabela. `public/cardapio.css` usa um subconjunto desta escala, nunca uma
> paralela.

**Tamanho fluido também sai da escala.** `clamp()` é permitido quando o elemento
precisa acompanhar a largura da tela, mas os dois extremos são valores da lista:
`clamp(24px, 4vw, 32px)`, nunca `clamp(1.5rem, 4vw, 2.2rem)`. Em `rem` o teto vira
35,2px, um tamanho fora da escala que nenhuma busca por `font-size: NNpx` encontra.

**Para auditar, não basta procurar `font-size: NNpx`.** O comando que pega tudo:

```bash
grep -nE "font-size:" public/*.css | grep -vE "font-size:\s*[0-9]+px"
```

Hoje ele devolve três linhas, todas propositais: `font-size: 0` no `.toggle` (truque de
layout, mata o espaço em branco, não é tipografia) e `2.5mm` no `.cupom-print` e
`.cupom-preview` (amarra a letra ao papel térmico de 80mm, mesma razão do `Courier New`).

Quando a tela tem versão para celular, o par desce um ou dois degraus **da mesma lista**,
nunca para um valor fora dela. Pares da escala fixa:

| Elemento | Desktop | Intermediário | Celular |
| --- | --- | --- | --- |
| Número em destaque (`.metrica-card.destaque .metrica-valor`) | 48 | 40 | 32 |
| Título do painel master (`.am-dash-topo .am-titulo`) | 24 | | 20 |
| Título dos [documentos públicos](site-e-login.md) (`.capa h1`) | 40 a 68 | 40 a 68 | 32 a 48 |

Ao mexer num desses, mexer no par junto: encostar os dois no mesmo degrau apaga a
diferença entre desktop e celular sem que nada quebre, então o erro passa despercebido.

- `h1` — 15 px, 700, tracking -0.3px (header do painel)
- `h2` — 15 px, 700 (títulos de seção)
- `h3` — 11 px, 700, uppercase, tracking 0.5px, cor secondary (rótulos de seção)
- `.sub` — 13 px, cor secondary (subtítulos)
- Labels de campo — 11 px, 700, uppercase, tracking 0.5px

### Numerais tabulares (obrigatório em número de coluna)

Em Plus Jakarta Sans o `1` tem quase **metade** da largura do `0` (medido em 20px:
`111` = 22,3px, `000` = 43,9px). Sem numeral tabular, a coluna de valores dança a cada
linha. Existe **uma regra única** no topo do `style.css` com a lista de classes que
recebem `font-variant-numeric: tabular-nums` (valor, total, preço, quantidade do painel).

> **Número novo em tela: acrescente a classe NAQUELA regra**, nunca repita a propriedade
> na classe do componente. Na página inicial, `landing.css` aplica numerais tabulares ao painel de demonstração, ao simulador e à comanda.

### Fonte monoespaçada

Token único **`--fonte-mono`** (código, slug, chave, número técnico). Antes cada lugar
declarava a sua pilha, e havia 5 diferentes no arquivo, então a mesma tela mudava de cara
conforme o computador do cliente. **Exceção proposital:** `.cupom-print` e `.cupom-preview`
seguem em `"Courier New"` para espelhar a métrica do papel térmico (48 colunas em 72mm).

## Regras ao criar nova UI

- Sempre usar as variáveis CSS — nunca valores hexadecimais fixos no HTML/JS inline.
- Tamanho de fonte sai da **escala fechada** (ver "Tipografia"); se o texto pede um valor
  que não está lá, o problema é o layout, não a escala.
- Inputs sempre com classe implícita (seletor `input, textarea, select` já estilizado).
- Novos modais seguem o padrão `modal-overlay > modal-caixa` com animação já definida.
- Placeholders usam texto genérico descritivo — sem nomes reais de restaurantes ou pessoas.
- Roxo cheio (`--accent`) só em preenchimento; texto/ícone roxo sobre escuro usa `--accent-fg`.
- Sem laranja: a marca é roxo (`--accent`) + ciano (`--secondary`); status em cores semânticas.
- Antes de redesenhar uma tela, consultar `design/UI.md` (referência visual + o que NÃO construir).

## Valores monetários (padrão único)

Toda tela com valor em R$ usa o util `public/dinheiro.js` (`window.Dinheiro`) — **não** rolar máscara nem formatação à mão. Formato BR único: **vírgula nos centavos, ponto no milhar** (`1.234,56`).

**Inputs (digitação de valor):**

- `<input type="text" inputmode="numeric">` + `Dinheiro.mascarar(campoOuId)` → máscara "centavos primeiro" (`1`→`0,01`, `1000`→`10,00`, `123456`→`1.234,56`).
- **Seleção ao focar é automática:** `Dinheiro.mascarar` já seleciona todo o conteúdo ao focar (clique/Tab/auto-foco). Sem isso o cursor cai antes do `0,00` e o 1º dígito entra pela esquerda (`5`→`50,00`); com a seleção o dígito substitui e a máscara preenche pela direita (`5`→`0,05`). **Não** escrever handler de `focus`/`select` à mão em campo de dinheiro — é retrabalho e duplica o util. (O único `select`-ao-focar manual que sobra é o campo de desconto no **modo %**, que não passa pela máscara.)
- Ler: `Dinheiro.valor(campo)` (número em reais). Preencher: `Dinheiro.setValor(campo, reais)`.
- **Nunca** `type=number` nem `parseFloat(value)` direto — quebram com vírgula/milhar.
- Carregar `<script src="dinheiro.js">` na página (já está em `admin.html`, `cadastro.html`, `cardapio.html`).

**Exibição (valor já calculado):**

- `Dinheiro.formatar(reais)` → `"1.234,56"` · `Dinheiro.comPrefixo(reais)` → `"R$ 1.234,56"`.
- Em `public/app.js` use os atalhos `moedaBR(v)` (= `Dinheiro.formatar`) e `fmtBRn(v)` (delega ao util, preserva o sinal) — ambos **com separador de milhar**. Não reintroduzir `toFixed(2).replace(".", ",")` (perde o milhar).

**Impressos (dual-mode Node/browser):** `comanda.js` e `relatorio-caixa.js` rodam **no servidor** (sem `window.Dinheiro`), então têm um `fmtBR` próprio que **espelha** o formato do util (milhar incluso). Ao mexer, manter o espelhamento.

**Exceções (não são dinheiro, ficam fora do `dinheiro.js`):** valores em **%** (taxa de serviço, desconto percentual) e **peso em kg** — campos numéricos comuns.

## Padrões de layout reutilizáveis (redesign Nymbus Pedidos)

Padrões consolidados no redesign do painel. Reaproveitar nas próximas telas — não reinventar.

### Cabeçalhos

- **Título de tela:** 20px / 700 / tracking -0.3px (`.cardapio-titulo`, `.cfg-titulo`, `.sim-titulo`, `.conexao-titulo`). Seguido de `.sub` (subtítulo).
- **Cabeçalho de seção:** ícone `--accent-fg` (18–20px) + `h3` 16px/700 (`.cfg-secao-cabeca`). Diferente do `h3` legado (11px uppercase) — usar este nas telas redesenhadas.
- **Cabeçalho de ação:** título à esquerda + botões à direita, `flex-wrap`, empilha no mobile (`.cardapio-topo`, `.sim-topo`).

### Componentes do redesign

- **Faixa de métricas:** `.metrica-card` (label + ícone no topo, número grande embaixo). Grids: cardápio `repeat(3,1fr)`, pedidos `1.6fr 1fr 1fr` (1º card domina).
- **Switch (toggle):** `.switch > input[type=checkbox]` — 40×22px, roxo quando on. Para status/flags (atendimento, fechado por dia). Não confundir com `.toggle .itDisp` (toggle do cardápio).
- **Pills removíveis:** `.pag-pill` (texto + ×) + botão tracejado `.pag-add` "Adicionar" com input inline. Para listas editáveis (formas de pagamento).
- **Moldura existente no QR da Conexão (legado, sem uso no site ou login)** `padding:4px; background: linear-gradient(135deg, var(--accent), var(--secondary))` envolvendo conteúdo (QR da Conexão).
- **Painel lateral de leitura:** card com título uppercase + linhas label/valor (`.sim-ctx-*`) — para dados de contexto reais.

### Grid responsivo de cards

- **3 col > 1024px · 2 col ≤ 1024px · 1 col ≤ 640px** (cardápio). No mobile, esconder a foto e empilhar.

### Espaçamentos

- Entre seções: **22–26px** de `margin-bottom`. Gap de grid: **16px**. Padding de card: **16–24px**. Gap interno de form: o do `.campo`.
- Barra de salvar sticky: `.barra-salvar` (pode levar "Descartar" + "Salvar" e um aviso, ver `.cfg-barra`). A `.cfg-barra` das Configurações nasce `hidden` e só aparece quando o formulário difere do carregado/salvo (`estadoFormConfig` em `app.js`); nunca na sub-aba Conexão. No celular (≤640px) toda `.barra-salvar` gruda em `bottom: calc(60px + safe-area)`, acima da navegação inferior fixa.
- **Nada de valor avulso em UI nova:** usar os tokens `--space-1..8` (4/8/12/16/20/24/32). Se você digitou `margin-top: 10px`, faltou token.
- **Botão "+ Adicionar ..." nunca cola no que vem antes.** A folga vem por **adjacência**, não por id: `table + .secundario.mini`, `.opc-builder + …`, `.var-builder + …`, `.eg-lista + …`, `.lista-dicas + …` recebem `margin-top: var(--space-3)`. Ao criar uma lista nova com botão de adicionar, **acrescente o seletor do container a essa regra** em vez de escrever margem no botão. Assim o padrão vale para o que vier depois, sem depender de auditoria visual.

### Texto de ajuda

Explicação de campo **não é parágrafo**. Três formas, nesta ordem de preferência:

- **`.campo-nota`** — nota curta presa ao campo, para a dúvida pontual (ex.: `0 = sem limite` sob o Máximo, `Em branco = ilimitado` sob o Estoque). Fica dentro do `.campo`, logo depois do input.
- **`.lista-dicas`** — quando há **mais de uma regra**, viram tópicos curtos, um por regra. Usado em Variações, Complementos do produto, item por kg e no aviso de exclusão de conta.
- **`.editor-dica`** — só para **uma** frase de contexto (ex.: um exemplo). Duas ou mais regras numa frase corrida é o sinal de que deveria ser `.lista-dicas`.
- Em ação destrutiva, listar o que será perdido é mais honesto que descrever em frase corrida.

### Breakpoints oficiais

- **1024px** (tablet — cards caem para 2 col) e **640px** (mobile — sidebar vira gaveta + barra inferior, grids 1 col, tabelas viram cards por linha com `data-label`). **Exceção:** as tabelas de Produtos → Itens (`.itens-tabela`, abaixo de 720px) e de Clientes (`.cli-tabela-wrap`, abaixo de 680px) decidem pela largura da PRÓPRIA tabela (`@container`), porque no tablet com o menu lateral aberto a tela passa de 640px mas a tabela não cabe.
- **Navegação mobile (≤640px):** o `.sidebar` vira uma **gaveta off-canvas** (`transform:translateX(-100%)` → `.aberta` = `translateX(0)`, sobre `.drawer-backdrop`) e uma **`.mobile-bar`** fixa embaixo traz 4 atalhos (`data-aba`) + o botão **Menu** (`#btnMenuMobile`) que abre a gaveta. `abrirDrawer`/`fecharDrawer` (em `app.js`) usam `inert` no `.conteudo`/`.mobile-bar` p/ prender o foco; Esc/backdrop/X fecham; navegar fecha. Estado ativo sincronizado entre barra e gaveta (o handler marca todos os `nav button[data-aba="X"]`); badge de Pedidos duplicado (`#badge-pedidos` + `#badge-pedidos-mob`). `.mobile-bar` é um `<nav>` → precisa forçar `flex-direction:row; padding:0` (o `nav` base é coluna).

### Sidebar aninhado (grupos acordeão)

O menu suporta grupos que expandem/recolhem no próprio sidebar (um aberto por vez). Padrão para agrupar telas de gestão (Financeiro, Relatórios).

**Profundidade máxima: 2 níveis.** O grupo "Cadastros" foi removido por criar pai → filho → neto (Cadastros → Produtos → Categorias), pesado de navegar. Hoje Produtos, Clientes e Fornecedores ficam no topo, e só Produtos tem filhos.

- **Grupo:** `<div class="nav-grupo-wrap">` com `<button class="nav-grupo" aria-expanded aria-controls="navsub-x">` (ícone + rótulo + `.nav-chevron` que gira via `[aria-expanded="true"]`) seguido de `<div class="nav-sub" id="navsub-x" hidden>` com os filhos (botões `nav button[data-aba]`). Filhos recuados com guia `border-left`.
- **Comportamento (em `app.js`):** grupos têm handler próprio (`alternarGrupo`); só `nav button[data-aba]` troca de tela. `abrirGrupoDaAba` abre o grupo do item ativo no boot (sem flash).
- **"Em breve":** telas ainda não construídas usam `<button class="nav-breve" disabled aria-disabled="true">` + selo `.nav-tag` — não navegam nem entram no tab order.
- **Grupo híbrido (rótulo + chevron):** quando o pai é ao mesmo tempo uma tela E um grupo (ex.: Produtos), usa `.nav-produtos-row` com um `nav button[data-aba]` (navega) + um `.nav-subtoggle` (só expande o próprio sub, sem mexer no acordeão de topo). `abrirGrupoDaAba` sobe por TODOS os `.nav-sub` ancestrais, abrindo cada nível (ex.: Cadastros → Produtos) no boot.
- **Mobile:** no bottom-nav os grupos são achatados (`display:contents`) e `nav-grupo`/`nav-breve` ficam ocultos; só os filhos reais (com `data-aba`) entram na fileira.

## Padrões de interação (padronização — auditoria visual)

Regras consolidadas na padronização visual da plataforma. Seguir em toda UI nova.

- **Ícones de ação (regra fixa):** **lixeira = excluir/remover** qualquer item (produto, categoria, faixa de frete, bairro, forma de pagamento, opcional/variação, item de carrinho/pedido, tenant); **X = só FECHAR** (modal/overlay/sheet). No painel, usar a constante única `ICO_LIXEIRA` (global em `app.js`); nunca um glifo `×`/`✕` para excluir.
- **Ação destrutiva = sempre `.perigo`** (vermelho), em todo lugar — inclusive no painel master (Suspender/Cancelar/Revogar). Ação neutra usa `.secundario`.
- **Confirmação destrutiva identifica o alvo:** ao excluir ou remover um registro, o título ou a mensagem do modal mostra o nome do item, categoria, grupo, mesa ou outro registro. Nunca pedir confirmação genérica quando o usuário escolheu uma linha de uma lista.
- **Estado "selecionado" — 2 variantes conscientes** (não inventar uma 3ª): **preenchido** (`--accent` + `#fff`) para controles segmentados/abas/chips/rail (`.filtro-chip`, `.cfg-subnav`, `.receber-abas`, `.pag-btn`, `.editor-tab`, `.pdv-cat`, toggle R$/%); **card suave** (borda `--accent` + fundo `--accent-subtle`) para grades de tiles/cartões (`.co-plano-opt`, `.cfg-frete-modo`, `.pdv-forma`, `.pdv-tve`). Exceções documentadas: `nav button` (pill suave persistente) e `.mesa-card` (outline, para não atropelar a cor de status da mesa).
- **Foco de teclado:** `:focus-visible` global (contorno `--accent-fg`); inputs mantêm o halo `--accent-subtle`. Nunca `outline:none` sem substituto (acessibilidade WCAG 2.4.7).
- **Foco de modal (automático):** `public/a11y.js` cuida do foco dos overlays. Ao **abrir** um modal, o foco entra sozinho no 1º campo focável visível; o Tab fica preso dentro (focus-trap). **Não** escrever `.focus()` na mão ao abrir modal, nem tratar o Tab — é retrabalho e conflita com o util. Só é preciso garantir que o overlay case com a lista `SEL` do `a11y.js` (as classes padrão `.modal-overlay`/`.pdv-modal`/`.cd-modal`/`.cd-sheet`/`.mesa-painel` já casam). Cuidado ao usar o **primeiro** foco-possível na mão: um botão de fechar `display:none` (os "X" removidos) não recebe foco.
- **Cores:** zero hex fora de token no CSS (exceções pontuais: `#fff`/`#000` em impressão/QR/preenchimento de marca, verde do WhatsApp `#25D366`). Sem laranja — a marca é roxo + ciano; status em cores semânticas.

### Tokens acrescentados na padronização

- `--error-hover` — vermelho do hover de botão destrutivo de confirmação (era `#DC2626` hardcoded).
- **Escala de espaçamento** `--space-1`(4) `--space-2`(8) `--space-3`(12) `--space-4`(16) `--space-5`(20) `--space-6`(24) `--space-8`(32) — usar no lugar de valores soltos (padding de card 16–24px = `--space-4`..`--space-6`, gap de grid 16px = `--space-4`).

> **Tokens FANTASMA já removidos** (eram usados sem existir no `:root`, quebrando estados): `--danger`→`--error`, `--bg-hover`→`--bg-elevated`, `--surface`→`--bg-surface`. Não reintroduzir.
