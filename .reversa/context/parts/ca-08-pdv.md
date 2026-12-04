## Módulo 8: pdv

**Arquivos:** `src/pdv.js` (187, puro); orquestração em `POST /api/pdv/vender` (`src/servidor.js:3043-3155`) e `POST /api/pdv/frete` (`3015-3032`); gate `exigePdv` (`2982`); venda Balcão em `caixa.venderLocal` (`src/caixa.js:220-295`); baixa de estoque `store.baixarEstoqueTx`/`amarrarPedidoTx`; front `carregarPdv` … `finalizarVendaPdv` em `public/app.js` (`~6027-7145`), modos "lançar em pedido" (`pedidoLancarDoPdv`, `7075`) e "lançar em mesa" (`ativarMesaModoPdv`/`mesaLancarDoPdv`, `8340-8420`). Testes `test/pdv*.test.js`.

**Propósito:** venda no local (Plano Completo). Grade de produtos + carrinho com opcionais, variações e itens por kg; tela de pagamento com desconto, split e troco; quatro tipos de venda com comportamento financeiro diferente.

### 8.1 Funções puras (`src/pdv.js`)

| Função | Regra | Conf. |
|--------|-------|-------|
| `recalcularVenda(cardapio, itens)` | preço **sempre do cardápio**; vende item disponível e não arquivado, inclusive "só no local" e por kg; teto `LIMITE_QTD = 99` un e `LIMITE_KG = 100` kg, devolvendo `excedentes` em vez de cortar em silêncio; opcionais validados pela biblioteca de grupos (`grupos.resolverGrupos`/`avaliarEscolhas`) e variações por `variacoes.avaliarVariacoes`; composição grátis, opcionais e variações somam no unitário; observação ≤ 200 | 🟢 |
| `aplicarDesconto(subtotal, {tipo:'valor'\|'pct', valor})` | pct limitado a 100; abatimento preso em `[0, subtotal]` | 🟢 |
| `normalizarPagamentos(pags)` | troco só no dinheiro (`valorPago = max(valor, valorPago)`, `troco = valorPago − valor`); outras formas `valorPago = valor`, `troco = 0` | 🟢 |
| `validarPagamentos(total, pags)` | total ≤ 0 → aceita sem pagamento; senão forma não vazia, valor > 0, soma = total ±0,01 | 🟢 |
| `freteEfetivo(cliente, calculado)` | do cliente só aceita 0 (cortesia, botão lixeira); qualquer outro valor vira o calculado | 🟢 |
| `totalComFrete`, `calcularTroco` | ≥ 0, a centavos | 🟢 |
| `resumoPagamento(pags)` | `"Dinheiro R$ 30,00 · PIX R$ 15,00"` com milhar (espelha `fmtBR`) | 🟢 |
| `formaUnica(pags)` | uma forma só → ela; split entre formas diferentes → `""` (não inventa forma num registro financeiro) | 🟢 |

### 8.2 `POST /api/pdv/vender` (ordem real)

1. 🟢 `exigeAuth` + `pdv.operar` + `exigePdv` (`temPdv`).
2. 🟢 `recalcularVenda`; excedente → 400 com o limite dito.
3. 🟢 `estoque.validarEstoque` sobre os itens recalculados → 409.
4. 🟢 Tipo: `Entrega` \| `Retirada` \| `Comanda`, qualquer outro vira `Balcão`. Cliente ≤ 120.
5. 🟢 Entrega: endereço ≥ 4 caracteres; recusa itens "só no local"; `calcularFretePdv` (incompleto ou fora da área → 400, não cobra 0 em silêncio); taxa por `freteEfetivo`.
6. 🟢 Telefone só dígitos, ≤ 20, fora do Balcão.
7. 🟢 `aplicarDesconto` → `totalComFrete`.
8. Por tipo:

| Tipo | Pagamento | Caixa | Gravação | Vias impressas |
|------|-----------|-------|----------|----------------|
| Balcão | na hora; formas conferidas com `formaPermitida` (lista normalizada) + `validarPagamentos` | exige aberto e não vencido (`venderLocal`, com `FOR UPDATE`) | pedido **recebido** + 1 movimento por forma | cozinha (se houver item `cozinha`) + cupom |
| Entrega | não cobra | **não confere no servidor** 🟡 | pedido a receber (`salvarPedido`, `origem='pdv'`) | cozinha + cupom |
| Retirada | não cobra | idem 🟡 | idem | só cozinha |
| Comanda | não cobra | idem 🟡 | idem; acréscimos depois por `/api/pedidos/:id/itens` ou `/api/comandas/:id/itens` | só cozinha |

9. 🟢 Estoque: baixa **atômica** dentro da transação (`store.baixarEstoqueTx` trava o tenant, revalida e decrementa; falta → `code 'ESTOQUE'` → 409 e nada é gravado). O mesmo lock serializa `MAX(numero)+1`. Movimentos de estoque amarrados ao pedido (`amarrarPedidoTx`).
10. 🟢 Impressão best-effort em `impressao_fila` tipo `pdv`; falha não derruba a venda já gravada.
11. 🟢 O PDV nunca dispara o modal de "novo pedido": o alerta do painel filtra `origem='web'` no servidor.

### 8.3 Front

- 🟢 `carregarPdv` lê `/api/caixa`: sem caixa → tela "abra o caixa"; caixa vencido → tela de bloqueio com atalho para o Caixa; erro de rede → tela própria.
- 🟢 Overlays: item (grupos/variações/observação/kg), pagamento (split, troco do dinheiro), desconto R$/%, entrega (CEP com `EnderecoCep`, frete por `POST /api/pdv/frete`, lixeira zera o frete).
- 🟢 Tipos sem cobrança escondem o pagamento: botão "Enviar para Pedidos".
- 🟢 Modos especiais: o PDV abre como "lançar em pedido" (acréscimo de comanda/pedido) ou "lançar em mesa", reaproveitando grade e carrinho.

### 8.4 Pontos de atenção

- 🟡 **Caixa só é exigido no Balcão, no servidor.** Entrega, Retirada e Comanda passam pelo ramo `salvarPedido` sem conferir caixa aberto nem vencido. A tela bloqueia, mas uma requisição direta cria pedido a receber sem caixa ou com caixa de ontem. A regra documentada ("PDV exige caixa aberto do dia") vale só pela UI nesses três tipos.
- 🟡 **Venda Balcão com total 0 aceita pagamentos.** `validarPagamentos` retorna cedo quando o total é ≤ 0 e não olha a lista; se vier `pagamentos` com valor (requisição direta), `venderLocal` grava recebimentos acima do total e infla o caixa.
- 🟢 Preço, frete, desconto, troco e forma de pagamento são todos decididos no servidor.

---

