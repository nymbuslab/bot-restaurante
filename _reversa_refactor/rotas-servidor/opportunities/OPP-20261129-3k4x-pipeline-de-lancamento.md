---
schema_version: 1
id: OPP-20261129-3k4x
display_number: 2
context: rotas-servidor
verb: restructure
title: Pipeline de lançamento com baixa de estoque repetido em quatro rotas
target:
  files: [src/servidor.js]
  symbol: POST /api/c/:slug/pedido, POST /api/pdv/vender, acrescentarItensPedido, POST /api/mesas/:id/pedido
smell: Duplicação de lógica de negócio crítica (o próprio comentário de acrescentarItensPedido diz "Replica o pipeline de POST /api/mesas/:id/pedido")
roi:
  confidence: green
  impact: Hotpath. Toda venda do sistema (cardápio web, PDV, comanda, mesa) passa por aqui. Os comentários mostram que bugs de estoque já foram corrigidos rota a rota (baixa pelo payload cru, validação antes do recálculo), o que é o sintoma clássico da duplicação.
  cost: medium
  est_return: A próxima correção de estoque acontece em um lugar só, em vez de quatro, e a regra "recalcula, valida, baixa e amarra na mesma transação" fica escrita uma vez.
state: applied
traceability:
  soul: []
  specs:
    - _reversa_sdd/cardapio-web-publico/fazer-pedido-web/design.md
    - _reversa_sdd/pdv/vender-no-pdv/design.md
    - _reversa_sdd/mesas-e-comandas/atender-mesa/design.md
    - _reversa_sdd/mesas-e-comandas/comanda-aberta/design.md
    - _reversa_sdd/estoque-e-insumos/movimentar-estoque/design.md
---

## Antes observado

As quatro rotas fazem a mesma sequência:

1. `pdv.recalcularVenda(cardapio, b.itens)` → se `excedentes`, 400 com `cardapioWeb.mensagemExcedente`
2. `estoque.validarEstoque(cardapio, itens)` → se falha, erro
3. Transação: `store.baixarEstoqueTx` → gravar (pedido / acréscimo / rodada de mesa) → `store.amarrarPedidoTx` → `COMMIT`
4. `store.sincronizarCardapio` fora da transação

`caixa.venderLocal` (Balcão do PDV) faz o passo 3 por conta própria em `src/caixa.js`.

## Divergências que a extração precisa respeitar (comportamento atual)

| Rota | Falha em `validarEstoque` | `e.code === "ESTOQUE"` na transação |
|------|---------------------------|--------------------------------------|
| `/api/c/:slug/pedido` | **400** | 409 |
| `/api/pdv/vender` | 409 | 409 |
| `acrescentarItensPedido` | 409 | 409 |
| `/api/mesas/:id/pedido` | 409 | **400** (cai no catch externo) |

Uma extração que preserva comportamento mantém essas duas exceções, com o status passado pela rota. Unificar os status é **mudança de comportamento**: o lugar dela é o `/reversa-debugger`, não esta oportunidade.

## Transformação proposta

Depende da OPP 1. Criar uma função (ex.: `lancarComBaixa(dir, cardapio, itensPayload, gravar)`) que faz os passos 1 a 4 e recebe o callback `gravar(client, itens, subtotal)` que devolve `{ id, numero }`. Cada rota continua decidindo o status HTTP e o que acontece depois (impressão, confirmação pelo WhatsApp, cadastro de cliente).

## Preservação

- Rede existente: `test/integracao/pdv.test.js`, `mesas.test.js`, `pedido-web.test.js`, `comandas-abertas.test.js`, `pedidos-comanda.test.js` (todas contra Postgres real, exigem `.env.test`), `test/baixa-paridade.test.js`, `test/cardapio-web-rotas.test.js`.
- Caracterização a escrever antes: um caso por linha da tabela de divergências, para provar que os status 400/409 continuam onde estão.
- **Confiança 🟡** porque a rede principal é a bateria de integração, e não confirmei nesta sessão que o banco de teste está disponível.
