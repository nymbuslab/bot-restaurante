# Interface: cardápio web público, frete

> Feature: `001-downgrade-frete-avancado`
> Rotas: `GET /api/c/:slug`, `POST /api/c/:slug/frete`, `POST /api/c/:slug/pedido` (`src/servidor.js`)
> Autenticação: nenhuma (públicas, `publicoLimiter`). Restaurante sem acesso liberado continua respondendo 404, como hoje.

Todas as três passam a decidir o frete por `freteEfetivo(config, empresas.temFreteRaio(emp))`. Com acesso ao frete avançado, nada muda.

## `GET /api/c/:slug`, campo `frete`

Mudança aditiva: campo novo `entregaIndisponivel`, só presente quando `true`.

| Situação | `frete` devolvido |
|----------|-------------------|
| Com acesso, modo raio | `{ modo: "raio", foraDaArea, configurado }` (igual a hoje) |
| Com acesso, modo bairro | `{ modo: "bairro", foraDaArea, configurado }` (igual a hoje) |
| Modo efetivo fixo | `{ modo: "fixo", taxaFixa }` (igual a hoje) |
| Sem acesso, avançado salvo, taxa zero | `{ modo: "fixo", taxaFixa: 0, entregaIndisponivel: true }` |

O campo legado `taxaEntrega` segue igual a `taxaFixa` efetiva. Cliente antigo que ignore `entregaIndisponivel` é barrado na gravação do pedido (abaixo).

## `POST /api/c/:slug/frete`

Request: sem mudança (`{ cep, numero, bairro }`).

| Situação | Response 200 |
|----------|--------------|
| Modo efetivo fixo | `{ entrega_disponivel: true, valor_frete: <taxaFixa> }`, sem consultar CEP nem geocodificar |
| Entrega indisponível | `{ entrega_disponivel: false, motivo: "sem_taxa", mensagem: "<texto da etapa de protótipo>" }` |
| Com acesso | igual a hoje |

## `POST /api/c/:slug/pedido`

Request: sem mudança.

| Situação | Resultado |
|----------|-----------|
| Entrega, modo efetivo fixo | 200; `taxa_entrega` gravada = taxa fixa |
| Entrega indisponível | 409 `{ erro: "<texto da etapa de protótipo>" }`, nada gravado |
| Retirada com Entrega indisponível | 200, igual a hoje |
| Com acesso | igual a hoje |

## Idempotência e tempo de resposta

Sem mudança. No modo efetivo fixo, as rotas deixam de chamar os provedores externos de CEP e mapa, o que só reduz tempo de resposta.
