## Módulo 5: pedidos-e-clientes

**Arquivos:** `src/pedidos.js` (541), `src/clientes.js` (148), `public/paginacao-pedidos.js` (26, dual-mode); rotas em `src/servidor.js:2508-2523` (`GET /api/pedidos`), `2589-2598` (`/ultimo`), `2600-2636` (cancelar pedido/item), `2644-2710` (`acrescentarItensPedido`), `2754-2771` (reimprimir), `3585-3627` (`POST /api/pedido/avisar`); aba Pedidos em `public/app.js` (`checarPedidoNovo` 1740, `carregarPedidos` 5017, `seloPagamento` 5115, `canalPedido` 5128, `renderPedidos` 5363). Migrações: `20260612115133_init_schema`, `20260617130000_clientes_enderecos`, `20260630120000_pedido_origem`, `20260704120000_itens_venda`, `20260710120000_clientes_cadastro`, `20260821180000_pedido_troco`, `20260824190000_pedido_pagamento_resumo`, `20261128120000_clientes_cadastro_painel` (**não versionada ainda**).

**Propósito:** tabela única `pedidos` para todos os canais (web, PDV, mesa), isolada por `empresa_id`, com itens em jsonb e projeção relacional `itens_venda` por trigger. Cadastro automático do cliente final (`clientes` + `enderecos`) a partir do checkout, usado pelo bot para reconhecer quem volta.

### 5.1 Repositório de pedidos (`src/pedidos.js`)

| Função | Retorno | Observação |
|--------|---------|------------|
| `empresaId(dir)` | uuid | slug → id, cache por processo; lança se o tenant não existe 🟢 |
| `mapRow(r)` | Pedido camelCase | datas ISO, numéricos `Number`, `origem` padrão `web` 🟢 |
| `salvarPedido(dir, pedido, client?)` | Pedido | `numero = COALESCE(MAX(numero),0)+1` no próprio INSERT, `status='novo'`; com `client` roda na transação do chamador 🟢 |
| `intervaloDentroDoLimite(desde, ate, 366)` | boolean | só restringe com os dois lados 🟢 |
| `lerTodos(dir, filtro?)` | Pedido[] ASC | `hoje` / `7dias` / `desde`-`ate` no fuso `America/Sao_Paulo`; sem filtro = histórico inteiro 🟢 |
| `ultimo(dir, full)` | `{numero}` ou detalhe | só `origem='web'`; sem `full` não lê o jsonb 🟢 |
| `lerPorId(dir, id)` | Pedido \| null | sempre com `empresa_id` 🟢 |
| `listarComandasAbertas` / `lerComandaAberta` | | `origem='pdv'`, `tipo_entrega='Comanda'`, não recebida, não cancelada, sem filtro de data (detalhe no módulo mesas-e-comandas) 🟢 |
| `avisarPedido(dir, id)` | ISO | grava `avisado_em = now()` 🟢 |
| `pendentes(dir, agenteId)` | Pedido[] (≤ 50) | claim atômico para o agente de impressão: `FOR UPDATE SKIP LOCKED`, reserva expira em 30 s, só `origem='web'` não impresso e não cancelado (detalhe no módulo impressão) 🟢 |
| `marcarImpresso(dir, numero)` | boolean | idempotente (`impresso_em IS NULL`) 🟢 |
| `contarNoMes(dir, inicioISO)` | int | 🟢 |
| `anonimizarAntigos(meses=12)` | rowCount | global; limpa `cliente`→`'anonimizado'`, `telefone`, `endereco`, `chat_id`, `observacao` e a `observacao` de cada item; idempotente 🟢 |
| `cancelarPedido(dir, id, {devolver})` | void | transação: `FOR UPDATE` do pedido não recebido e não cancelado → `devolverEstoqueTx` → `status='cancelado'` 🟢 |
| `cancelarItemPedido(dir, id, idx, {devolver})` | void | remove 1 linha, devolve só ela; sem itens → cancela; senão recalcula total 🟢 |
| `contarVendasDoItem(dir, itemId)` | int | via `itens_venda` (índice), não `itens @> jsonb` 🟢 |
| `acrescentarItens(dir, id, {itens, subtotal}, client?)` | `{id,numero,itens,total}` | append no jsonb + soma no total, com `FOR UPDATE` 🟢 |
| `dashboardRaw(dir)` | agregados | ver módulo dashboard 🟢 |

### 5.2 Ciclo de vida do pedido

- 🟢 `status` só tem dois valores usados: `novo` e `cancelado`. O andamento (preparo/entrega) é de sistema externo.
- 🟢 Os demais estados são **carimbos de data**: `recebido_em` (pago, módulo caixa), `avisado_em` (cliente avisado que está pronto), `impresso_em` (agente imprimiu), `reservado_em/por` (claim de impressão).
- 🟢 `origem` ∈ `web` | `pdv` | `mesa` define o canal (WhatsApp, Balcão, Mesa no painel). Backfill da migração inferiu `mesa` por `mesa_id` e `pdv` por `tipo_entrega='Balcão'`.
- 🟢 `pagamento` guarda a **forma**; `pagamento_resumo` guarda como foi pago de fato, com valor por forma (nulo até receber). Venda dividida deixa `pagamento` vazio.

### 5.3 Recálculo do total ao cancelar item

```
novoTotal = round2( max(0, Σ (preco + Σopcionais.preco·qtd + Σvariacoes.preco·qtd) · qtd + taxa_entrega − desconto) )
```
🟢 Frete não pertence a item e fica; desconto do PDV é abatido (correção registrada no código: antes cobrava a mais). Composição é grátis e não entra.

### 5.4 Rotas do painel

| Rota | Permissão | Regra |
|------|-----------|-------|
| `GET /api/pedidos` | `pedidos.ver` | aceita `periodo=hoje\|7dias` ou `desde/ate` (`YYYY-MM-DD`), intervalo ≤ 366 dias; devolve **mais recentes primeiro** 🟢 |
| `GET /api/pedidos/ultimo[?full=1]` | `pedidos.ver` | poll de 6 s do painel; `{numero:0}` sem pedido 🟢 |
| `POST /api/pedidos/:id/cancelar` | `pedidos.cancelar` | não recebido → `cancelarPedido`; **recebido** → exige Plano Completo (`exigeCaixa`) e vai por `caixa.cancelarRecebido` + comprovante de cancelamento na fila 🟢 |
| `POST /api/pedidos/:id/cancelar-item` | `pedidos.cancelar` | `itemIdx` obrigatório; só pedido não recebido; devolve o pedido atualizado 🟢 |
| `POST /api/pedidos/:id/itens` | `pedidos.editar` | `acrescentarItensPedido`: `pdv.recalcularVenda` → teto → `validarEstoque` (409) → transação baixa + append + amarração → via da cozinha só da rodada nova (best-effort) 🟢 |
| `POST /api/pedidos/:id/reimprimir` | `pedidos.ver` + impressão | `via` = `cozinha` \| `cupom` \| `ambas` (padrão); enfileira tipo `reimpressao` 🟢 |
| `POST /api/pedido/avisar` | `pedidos.editar` | template `mensagens.pedidoPronto.{entrega,retirada}` com `{cliente}`, `{numero}`; destino JID ou telefone com 55; grava `avisado_em` só depois do envio 🟢 |

### 5.5 Clientes (`src/clientes.js`)

- 🟢 `registrarDoPedido`: sem telefone não grava; `upsertCliente` por `(empresa_id, telefone)` com índice único **parcial** `WHERE telefone <> ''`; atualiza `nome` e `chat_id` só quando chegam preenchidos.
- 🟢 `salvarEndereco` só na entrega, sem duplicar `(cliente, cep, logradouro, numero)`.
- 🟢 `buscarCliente({chatId, telefone})`: chave forte `chat_id`, reserva telefone; ignora nome vazio ou `anonimizado`; erro de banco vira `null` (bot nunca quebra).
- 🟢 `exportar`: clientes + endereços, sem `chat_id` (LGPD).
- 🟢 `removerInativos(12)`: **apaga** cliente com `atualizado_em` antigo (cascata nos endereços). Diferente do pedido, que anonimiza.

### 5.6 Painel (aba Pedidos)

- 🟢 Poll de 6 s só com a aba do navegador visível; 1ª leitura fixa a base sem alertar; número maior → som, destaque "NOVO" e modal com o detalhe (`?full=1`) quando fora da aba Pedidos.
- 🟢 Período recortado no servidor; tipo, canal, busca e pagamento filtrados no cliente; "Carregar mais" por `PaginacaoPedidos`.
- 🟢 Selo: "Cancelado" para todos; "Recebido"/"A receber" só no Plano Completo.

### 5.7 Pontos de atenção

- 🟡 **Número sequencial sem trava própria:** `MAX(numero)+1` só é seguro quando o chamador segura a trava do tenant (cardápio web e caminhos com `baixarEstoqueTx`). Um INSERT concorrente fora dessa trava bate no índice único `(empresa_id, numero)` e vira erro 500, não número duplicado.
- 🟡 **`GET /api/pedidos` sem parâmetro devolve o histórico inteiro.** O painel sempre manda período, mas a rota não exige.
- 🟡 **`POST /api/pedidos/:id/itens` não tem gate de plano nem de caixa**, enquanto `POST /api/comandas/:id/itens` exige PDV e caixa aberto do dia. Pela rota de pedidos dá para acrescentar item a um pedido web ou de entrega ainda a receber.
- 🟡 **Aviso de pronto não confere `status`:** pedido cancelado ainda pode receber "seu pedido está pronto".
- 🔴 **Migração `20261128120000_clientes_cadastro_painel` não versionada e ainda sem efeito no código:** ela define que o checkout não sobrescreve o nome de cliente editado no painel e que a retenção só apaga cliente automático (`editado_painel_em IS NULL`), mas `upsertCliente` e `removerInativos` ainda não leem essa coluna. Se a migração subir antes do código, a retenção de 12 meses apagaria cadastros feitos à mão. Trabalho em andamento (etapa 1 de `docs/sprintx/features/clientes-contas-receber/PLANO.md`).
- 🟢 Hoje `clientes` só tem as colunas base (`nome`, `telefone`, `chat_id`, datas): as de cadastro e crédito de 2026-07-10 foram removidas por `20260713120000_drop_fiado`, e a migração nova as recria.

---

