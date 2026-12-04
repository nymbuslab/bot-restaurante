---
schema_version: 1
id: OPP-20261129-syxy
display_number: 4
context: rotas-servidor
verb: restructure
title: Enfileirar a via da cozinha (best-effort) repetido em três rotas
target:
  files: [src/servidor.js]
  symbol: blocos try/catch com itensDeCozinha + Comanda.montarCozinha + impressaoFila.enfileirar
smell: Duplicação de bloco best-effort com pequenas variações
roi:
  confidence: yellow
  impact: Médio. Roda a cada lançamento com item marcado "Imprime na cozinha".
  cost: low
  est_return: Uma função `enfileirarViaCozinha(dir, cardapio, itens, cabecalho, rotuloFila)` deixa explícito o que cada rota muda (número, tipo de entrega, rótulo da fila).
state: proposed
traceability:
  soul: []
  specs:
    - _reversa_sdd/impressao/imprimir-pela-fila/design.md
---

## Antes observado

| Rota | `numero` | `tipoEntrega` | rótulo da fila | vias |
|------|----------|---------------|----------------|------|
| `acrescentarItensPedido` | `pedidoAtual.numero` | `pedidoAtual.tipoEntrega \|\| "Balcão"` | `pdv` | só cozinha |
| `/api/mesas/:id/pedido` | `mesa.nome` | `"Balcão"` | `mesa-cozinha` | só cozinha |
| `/api/pdv/vender` | do pedido salvo | do pedido salvo | `pdv` | cozinha + cupom conforme o tipo |

## Transformação proposta

Extrair só a montagem da via de cozinha das duas primeiras rotas. O PDV monta cozinha **e** cupom numa só chamada à fila. Forçá-lo no mesmo helper mudaria o número de entradas na fila, então ele fica de fora, a menos que o helper devolva a via em vez de enfileirar.

## Preservação

- Continua best-effort: erro vai para `console.error` com o mesmo texto e nunca derruba a resposta.
- Rede: `test/comanda.test.js`, `test/integracao/cozinha-observacao.test.js`, `test/integracao/mesas.test.js`.
- Encadeamento: aplicar depois da OPP 2, porque as duas mexem nos mesmos blocos.
