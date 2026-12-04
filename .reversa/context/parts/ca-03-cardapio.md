## Módulo 3: cardapio

**Arquivos:** `src/store.js` (297), `src/validacao.js` (117), `src/assets.js` (41), `public/grupos.js` (322), `public/variacoes.js` (110), `public/horario.js` (138), `public/pagamentos.js` (78), `public/texto.js` (92), rotas em `src/servidor.js:1726-1830` (config), `1950-2030` (cardápio), `2466-2506` (imagem); script `scripts/converter-complementos.js`.

**Propósito:** guarda config e cardápio de cada tenant como **jsonb na linha `empresas`**, com cache em memória; normaliza tudo no servidor ao salvar; define as regras puras compartilhadas entre servidor e navegador (grupos de opções, variações, horário, formas de pagamento).

### 3.1 Cache e persistência (`src/store.js`)

| Função | Retorno | Observação |
|--------|---------|------------|
| `ensure(dir)` | Promise | carrega `config` e `cardapio` do banco para `cache[slug]`, idempotente; lança se o tenant não existe 🟢 |
| `getConfig(dir)`, `getCardapio(dir)` | objeto | **síncronos**; lançam com cache frio (por isso `exigeAuth` sempre chama `ensure`) 🟢 |
| `setConfig(dir, dados)` | dados | `UPDATE empresas SET config` + cache 🟢 |
| `setCardapio(dir, dados)` | dados | transação: `SELECT ... FOR UPDATE`, `preservarSaldos`, `UPDATE`, movimentos de `ajuste` pelo diff, sincroniza `catalogo_alvos` 🟢 |
| `baixarEstoqueTx`, `devolverEstoqueTx`, `ajustarEstoqueTx`, `definirMinimoTx`, `pararControleTx`, `amarrarPedidoTx` | | operações de estoque sob a mesma trava (detalhe no módulo estoque) 🟢 |
| `sincronizarCardapio(dir, cardapio)` | void | atualiza o cache depois do COMMIT de uma baixa 🟢 |
| `itensDisponiveis(dir)` | `{id: item}` | só `disponivel`, com o nome da categoria 🟢 |
| `esquecer(slug)` | void | limpa cache (exclusão) 🟢 |

- 🟢 **Cache por processo, sem invalidação.** Coerente só com instância única.
- 🟢 **Proteção contra sobrescrita de saldo:** o painel manda o cardápio inteiro carregado quando abriu; `Estoque.preservarSaldos(doBanco, dados)` mantém o saldo do banco em todo item que o dono não editou, para uma venda concorrente não ser desfeita.

### 3.2 Normalização no servidor ao salvar

**`PUT /api/cardapio`** (`cardapio.editar`): `validarCardapio` → `normalizarConteudoCardapio` → `texto.padronizarNomesCardapio` → `store.setCardapio`.

- 🟢 Limites: 512 KB, 200 categorias, 500 itens por categoria, 100 variações por item.
- 🟢 `preco` ≥ 0, aceita vírgula decimal.
- 🟢 `estoque` vazio/nulo = ilimitado (remove `estoque` e `estoqueMinimo`); item `kg` aceita decimal, `un` inteiro.
- 🟢 Item com variações: normaliza cada variação, **gera id** `v` + 7 caracteres aleatórios se faltar, e apaga o estoque do pai (estoque é por variação).
- 🟢 Apaga os campos legados `composicao` e `opcionais` do item: as opções vêm só da biblioteca `cardapio.grupos`.
- 🟢 Biblioteca `grupos` regravada por `normalizarBiblioteca` (grava o `tipo` resolvido).
- 🟢 Nomes padronizados em "título pt-BR" (`texto.tituloPt`).

**`PUT /api/config`** (`configuracoes.editar`): `validarConfig` (256 KB) → `normalizarConfigServidor` → gate de frete → `store.setConfig`.

- 🟢 `pagamentos` passa por whitelist fixa: `Dinheiro`, `PIX`, `Cartão de Crédito`, `Cartão de Débito`. Strings legadas são mapeadas ("Cartão" genérico vira crédito e débito; "Outros" some).
- 🟢 `taxaEntrega` e valores de faixas ≥ 0; faixa de raio com `fim ≥ ini`; bairro com nome até 80 caracteres.
- 🟢 Mensagens cortadas em 4096 caracteres.
- 🟢 `impressao.caixa` vira três booleanos estritos (`suprimento`, `sangria`, `cancelamento`).
- 🟢 `restaurante.capa` / `logo` só aceitam URL `http(s)` sem aspas, parênteses ou espaços; senão viram `""`.
- 🟢 Frete `raio`/`bairro` sem Plano Completo cai para `fixo` **em silêncio**. Com `raio`, geocodifica o endereço da empresa só quando mudou; se a geocodificação falhar mantém as coordenadas antigas e devolve `avisoFrete`.

### 3.3 Biblioteca de grupos (`public/grupos.js`, dual-mode)

- 🟢 Grupo: `{ id, nome, tipo, padrao:{obrigatorio,min,max}, opcoes:[{id,nome,preco}] }`. O `id` é estável (âncora da ficha técnica).
- 🟢 Dois tipos: **`composicao`** (o que vai dentro do prato, escolha sem preço, 1 por opção) e **`complemento`** (acréscimo pago com quantidade). Sem `tipo`, infere: alguma opção com preço > 0 → complemento.
- 🟢 Composição sempre tem preço zerado ao normalizar.
- 🟢 Regra: `max < min` sobe `max` para `min`; `max = 0` = sem limite; `obrigatorio` força `min ≥ 1` na avaliação.
- 🟢 O item guarda só vínculos `item.grupos = [{id, obrigatorio?, min?, max?}]`. A regra do vínculo vence o `padrao` do grupo (Marmitex P/M/G usando a mesma lista com 1, 2 e 3 escolhas). Vínculo órfão é ignorado.
- 🟢 `avaliarEscolhas(resolvidos, escolhas)`: ignora id de outro grupo, inexistente ou repetido; complemento limita `qtd` a 99; devolve `{valido, pendencias, addUnit, composicao, opcionais}` no **formato legado** (comanda, relatórios e `itens_venda` não mudam). O `id` da opção viaja junto do nome.
- 🟢 `converterCardapio(cardapio, novoId)`: migra `composicao`/`opcionais` em texto (`"Nome | 3,00"`) para a biblioteca, deduplicando grupos idênticos (nome + regra + opções e preços na ordem); nomes repetidos ganham sufixo numérico. Não apaga o legado (reversível).

### 3.4 Variações (`public/variacoes.js`, dual-mode)

- 🟢 Variação = `{id, nome, preco, estoque?, estoqueMinimo?}`, sempre unidade `un`.
- 🟢 `precoAPartir`: menor preço entre as não esgotadas (ou de todas, se todas esgotadas).
- 🟢 `todasEsgotadas`: só verdadeiro se **todas** forem controladas e zeradas.
- 🟢 `avaliarVariacoes`: ignora id desconhecido (anti-fraude), soma por id, `qtd` 1 a 99; item com variações exige ao menos uma escolha.

### 3.5 Horário (`public/horario.js`, dual-mode)

- 🟢 Hora sempre em `America/Sao_Paulo` (o servidor roda em UTC).
- 🟢 `atendimento.aberto === false` fecha tudo; sem `horarios` = sempre aberto; dia marcado aberto sem horário = aberto.
- 🟢 Fechamento `00:00` vale 1440 (meia-noite do fim do dia); `00:00–00:00` = 24h.
- 🟢 Janela que vira a noite (fecha ≤ abre) vale a partir da abertura e cobre a madrugada do dia seguinte.
- 🟢 `textoHorario` agrupa dias seguidos com o mesmo horário, semana começando na segunda; `proximaAbertura` varre 7 dias ("hoje às", "amanhã (sexta) às", "sábado às").
- 🟢 Unificação registrada no cabeçalho: o painel tinha versão própria que errava em quatro casos.

### 3.6 Imagens (`POST /api/imagem`)

- 🟢 `multer` em memória, limite 2 MB; MIME do header precisa ser JPEG/PNG/WebP **e** os magic bytes precisam confirmar (`tipoImagemPorAssinatura`).
- 🟢 Nome `<16 bytes hex>-<timestamp>.<ext>` em `cardapio/{slug}/` (bucket público), `upsert:false`; devolve a URL pública.
- 🟡 Imagens substituídas ou de itens apagados não são removidas do Storage (só na exclusão da conta).

### 3.7 Outras rotas

`GET /api/config` (pagamentos normalizados na leitura) · `GET /api/cardapio` · `GET /api/cardapio/link` (URL a partir do host da requisição + QR 512px) · `GET /api/cardapio/item/:id/vendas` (decide o modal de exclusão).

### 3.8 Cache-busting (`src/assets.js`)

- 🟢 Versão = hash do conteúdo de todo CSS/JS de `public/`, injetada como `?v=` nos assets das páginas HTML, que saem com `Cache-Control: no-cache`; assets com `maxAge 1h`.

### 3.9 Pontos de atenção

- 🟡 Inconsistência de link: o bot usa `PUBLIC_URL` e `/api/cardapio/link` usa o host da requisição. Atrás de proxy ou domínio alternativo podem divergir.
- 🟡 `PUT /api/cardapio` sem `exigePlano`: estoque e variações são editáveis no Essencial, embora a tela de estoque exija PDV.
- 🔴 Downgrade silencioso do frete para `fixo` não avisa o dono no retorno.

---

