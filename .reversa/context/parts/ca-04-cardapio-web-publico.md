## Módulo 4: cardapio-web-publico

**Arquivos:** `src/cardapio-web.js` (171, puro), rotas públicas em `src/servidor.js:722-768` (`GET /api/c/:slug`), `771` (`GET /c/:slug`), `869-913` (`POST /api/c/:slug/frete`), `921-937` (`confirmarPedidoWeb`), `942-954` (`sanitizarEnderecoCampos`), `980-1124` (`POST /api/c/:slug/pedido`); front `public/cardapio.html` (107), `public/cardapio.js` (1163), `public/cardapio.css`; dependências dual-mode `public/estoque.js`, `public/grupos.js`, `public/variacoes.js`, `public/pagamentos.js`. Testes: `test/cardapio-web.test.js`, `test/cardapio-web-rotas.test.js`, `test/integracao/pedido-web.test.js`.

**Propósito:** canal de pedido sem login. O cliente abre `/c/:slug` (link mandado pelo bot), monta o carrinho no navegador e envia; o servidor recalcula tudo a partir do cardápio, baixa estoque e grava o pedido numa transação única, e o bot confirma pelo WhatsApp.

### 4.1 Helpers puros (`src/cardapio-web.js`)

| Função | Retorno | Observação |
|--------|---------|------------|
| `projetarCardapio(cardapio)` | `{categorias}` | **whitelist**: só `id, nome, preco, desc, imagem, grupos (resolvidos), variacoes {id,nome,preco,esgotado}, precoAPartir, apenasLocal, esgotado, unidade, destaque`. Pula categoria `ativo === false`, item `disponivel === false` ou `arquivado === true`; categoria sem item visível some 🟢 |
| `recalcularItens(cardapio, itensPayload)` | `{itens, subtotal, excedentes}` | fonte de verdade dos preços; **lança** se o item não existe/indisponível ou se a escolha de grupo/variação é inválida 🟢 |
| `mensagemExcedente(excedentes)` | string | texto de recusa quando o teto por linha foi passado 🟢 |
| `itensSoLocal(cardapio, itensPayload)` | `string[]` | nomes sem repetição dos itens `apenasLocal` 🟢 |
| `assinarToken(secret, slug, chatId, agoraMs?)` | string | HMAC-SHA256, `base64url(JSON{slug,chatId,exp}).sig`, TTL 6h 🟢 |
| `verificarToken(secret, token, slug, agoraMs?)` | `{chatId}` \| null | `timingSafeEqual`, confere slug e validade 🟢 |

Constantes: `TOKEN_TTL_MS = 6h`, `LIMITE_QTD = 50` (teto de unidades por linha) 🟢.

### 4.2 Recálculo do pedido (`recalcularItens`)

- 🟢 Mapa de itens pedíveis: categoria ativa, item disponível, não arquivado e **unidade diferente de `kg`**. Item por kg aparece no cardápio ("Pesado no balcão") mas não pode ser pedido pela web.
- 🟢 `qtd = max(1, parseInt)`, cortada em 50; o corte é registrado em `excedentes` e a rota **recusa** o pedido (não grava a quantidade cortada).
- 🟢 Opções só pela biblioteca: `grupos.resolverGrupos(base, cardapio.grupos)` + `avaliarEscolhas(resolvidos, p.grupos)`. Os campos `composicao`/`opcionais` que o front também envia são **ignorados**.
- 🟢 Variações por `variacoes.avaliarVariacoes(base, p.variacoes)` (id desconhecido ignorado).
- 🟢 Preço unitário = `preco base + addUnit dos complementos + addUnit das variações`; composição é grátis. Subtotal arredondado a centavos (paridade com `pdv.recalcularVenda`).
- 🟢 Observação por linha cortada em 200 caracteres.

### 4.3 Rotas públicas (todas com `publicoLimiter` = 60 req / 15 min por IP, chave `Fly-Client-IP`)

**`GET /api/c/:slug`**
- 🟢 Tenant inexistente ou sem `acessoLiberado` → **200** `{disponivel:false, motivo:"indisponivel"}` (não 4xx).
- 🟢 Devolve `aberto` (`fluxo.estaAberto` → `horario.abertoAgora`), dados do restaurante (`nome, telefone, endereco, horario, logo, capa`), frete resumido, `taxaEntrega` (compat), `limites.qtd`, `pagamentos` **normalizados** e o cardápio projetado.
- 🟢 Frete no modo `raio` não expõe faixas nem coordenadas: só `modo`, `foraDaArea` e `configurado`. Modo `bairro` idem (`configurado = faixas > 0`). Modo `fixo` expõe `taxaFixa`.

**`GET /c/:slug`** — casca estática `cardapio.html` via `enviarHtml` (cache-busting) 🟢.

**`POST /api/c/:slug/frete`** — prévia do frete para o checkout.
- 🟢 `bairro`: `resolverBairroDoFrete` usa o bairro da base do CEP primeiro e o digitado como reserva; sem casamento → `entrega_disponivel:false, "Não atendemos seu bairro."`.
- 🟢 `raio`: exige CEP com 8 dígitos e número; CEP → `cep.buscarCep` → `frete.geocodificar` → `calcularFreteRaio` (Haversine + faixa). Devolve `distancia_km`, `valor_frete`, endereço resolvido.
- 🟢 Modo `fixo` → 400 "Cálculo de frete não está ativo." (o front não chama nesse modo).

**`POST /api/c/:slug/pedido`** — ver fluxograma. Ordem das barreiras:
1. 🟢 Tenant liberado (404) → restaurante aberto agora (409 "fechado").
2. 🟢 Sanitização: `cliente` 120, `telefone` só dígitos, `tipoEntrega` ∈ {Entrega, Retirada} (qualquer outro vira Entrega), `endereco` 300 (só na entrega), `pagamento` 60, `observacao` 300.
3. 🟢 Validação: nome ≥ 2, telefone ≥ 10 dígitos, carrinho não vazio, endereço ≥ 4 na entrega.
4. 🟢 Forma de pagamento contra a **mesma lista normalizada** do GET (`formaPermitida`).
5. 🟢 Troco só com dinheiro; arredondado a centavos; gravado só se `0 < t ≤ 100000` (acima disso é ignorado, não cortado, para não estourar `numeric(10,2)`).
6. 🟢 `recalcularItens` (erro → 409 com a mensagem); `excedentes` → 400 com `mensagemExcedente`.
7. 🟢 Entrega com item `apenasLocal` → 400 listando os itens.
8. 🟢 `estoque.validarEstoque` sobre os itens **recalculados** (não o payload cru).
9. 🟢 Frete no servidor: `bairro` (409 se fora), `raio` (409 sem configuração ou fora da área; 400 sem CEP/número), `fixo` = `taxaFixa`. `total = subtotal + taxaEntrega`.
10. 🟢 `chatId` do token legado `?p=` se válido; senão vazio.
11. 🟢 Transação: `BEGIN` → `store.baixarEstoqueTx` (trava o tenant `FOR UPDATE`, revalida e decrementa) → `pedidos.salvarPedido(..., clientTx)` (o lock também serializa `MAX(numero)+1`) → `store.amarrarPedidoTx` (liga os movimentos de estoque ao pedido) → `COMMIT`. Erro `code === "ESTOQUE"` → 409.
12. 🟢 Pós-commit, sem bloquear a resposta: `store.sincronizarCardapio` (cache), `confirmarPedidoWeb` (fire-and-forget), `clientes.registrarDoPedido` (best-effort). Resposta `{numero}`.

### 4.4 Confirmação pelo WhatsApp (`confirmarPedidoWeb`)

- 🟢 Template `config.mensagens.pedidoConfirmado` ou padrão; variáveis `{numero}`, `{tempo}` (`atendimento.tempoEstimado`), `{cliente}`.
- 🟢 Destino: `chatId` se já for JID (`@s.whatsapp.net` ou `@lid`); senão telefone do checkout, prefixando `55` quando tem até 11 dígitos. Menos de 10 dígitos → não envia.
- 🟢 Nunca lança para o fluxo do pedido: bot offline não perde a venda.
- 🟢 O bot atual manda o link **limpo** `/c/:slug` (`fluxo.js:58-67`, depende de `PUBLIC_URL`), sem token; `CARDAPIO_LINK_SECRET` só serve para links antigos.

### 4.5 Front (`public/cardapio.js`)

- 🟢 Slug de `location.pathname`, token de `?p=`; carrinho em `localStorage` sob `cd-cart:<slug>`.
- 🟢 Linhas iguais (mesmo id, composição, opcionais, variações e observação) se somam por uma "assinatura" textual.
- 🟢 `LIMITE_QTD` lido de `limites.qtd` (fallback 50); o "+" para no teto e o carrinho salvo é cortado ao carregar (`aplicarTetoCarrinho`).
- 🟢 Card: item esgotado ou `kg` não abre modal; `apenasLocal` abre mas não tem "Adicionar". Selos: Esgotado, Destaque, Só no local, Pesado no balcão. Carrossel de destaques; busca por nome, variação e nome de opção.
- 🟢 Checkout: Entrega/Retirada, endereço via `EnderecoCep`, frete chamado no blur do CEP/número (raio) ou do bairro (bairro); taxa mostrada só quando o cálculo diz que entrega; bloqueia envio sem frete válido no raio/bairro; troco com `Dinheiro.valor`. Envio desabilita o botão; erro do servidor aparece em `cdErrGeral`.
- 🟢 Aba do navegador usa o logo do restaurante quando existe.
- 🟢 Sem `<script>` inline (CSP).

### 4.6 Pontos de atenção

- 🟡 **Limite compartilhado:** GET do cardápio, prévia de frete, pedido e `/api/cep` usam o mesmo `publicoLimiter` (60 em 15 min por IP). Cada blur de CEP/bairro gasta uma chamada; uma rede com NAT (praça de alimentação, Wi-Fi do restaurante) divide o balde.
- 🟡 **Item por kg** é visível e não pedível pela web; se o front antigo mandar, o servidor responde "Item indisponível no cardápio." (mensagem genérica).
- 🟡 **`aberto` é foto do carregamento:** o front bloqueia envio só pelo valor lido no GET; se o restaurante fechar depois, o servidor recusa (409), mas a tela continua mostrando "Aberto".
- 🟡 Pedido web não registra o aceite de pagamento nem cria movimento de caixa: nasce **a receber** (tratado nos módulos pedidos e caixa).
- 🟡 Frete no `POST /pedido` recalcula geocodificação de novo (custo Geoapify por pedido; mitigado pelo `geo_cache` do módulo frete).
- 🔴 `projetarCardapio` publica `restaurante.telefone`/`endereco` do tenant: intencional (página pública), mas não há opção de ocultar.

---

