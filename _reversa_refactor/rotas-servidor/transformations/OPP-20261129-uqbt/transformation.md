---
schema_version: 1
id: OPP-20261129-uqbt
verb: restructure
state: applied
safety_net:
  kind: characterization
  green_before: true
  green_after: true
preservation:
  method: tests
  evidence:
    - safety-net/caixa-antes.txt
    - safety-net/unit-depois.txt
    - safety-net/integracao-antes.txt
    - safety-net/integracao-depois.txt
change_set:
  - chg: CHG-001
    file: test/db-transacao.test.js, test/caixa-transacao.test.js
    purpose: Caracterização do helper (7 casos) e da cerimônia das 6 transações do caixa (12 casos)
  - chg: CHG-002
    file: src/db.js
    purpose: Adiciona e exporta db.comTransacao(fn)
  - chg: CHG-003
    file: src/caixa.js
    purpose: receberPedido, venderLocal, estornarRecebimento, cancelarRecebido, registrarMovimento e fecharCaixa passam a usar db.comTransacao
  - chg: CHG-004
    file: src/servidor.js
    purpose: POST /api/c/:slug/pedido, acrescentarItensPedido, POST /api/pdv/vender (Entrega/Retirada/Comanda) e POST /api/mesas/:id/pedido passam a usar db.comTransacao
approval:
  by: user
  at: 2026-11-29T00:00:00Z
reversible_via: [CHG-004.diff, CHG-003.diff, CHG-002.diff, CHG-001.diff]
---

## O que foi feito

Refatorações Fowler: **Extract Function** (cerimônia de transação vira `db.comTransacao`) e **Replace Inline Code with Function Call** nos 10 pontos migrados.

1. **CHG-001** Caracterização escrita contra o código ANTIGO. `test/caixa-transacao.test.js` ficou 12/12 verde antes de qualquer mudança ([caixa-antes.txt](safety-net/caixa-antes.txt)). `test/db-transacao.test.js` falhou 7/7 antes do helper existir, o que prova que ele detecta a ausência.
2. **CHG-002** Helper em `src/db.js`. Lê `module.exports.pool` na hora da chamada, então os dublês dos testes e a trava do runner continuam valendo.
3. **CHG-003** Seis transações do caixa. O que rodava depois do COMMIT (`sincronizarCardapio` e a montagem do retorno em `venderLocal` e `cancelarRecebido`) saiu do callback e fica logo depois dele, na mesma ordem.
4. **CHG-004** Quatro rotas do servidor. O `e.code === "ESTOQUE"` → 409 continua no catch de cada rota. A rota de mesa continua sem esse tratamento (responde 400), de propósito.

## Prova

- `npm test`: 686/686 antes, **705/705 depois** (686 + 19 novos). `npm run test:ci`: 705/705. `npm run check`: 181 arquivos OK.
- `npm run test:integracao` (Postgres real, projeto de teste): **113/113 verde depois da mudança** ([integracao-depois.txt](safety-net/integracao-depois.txt)). A linha de base no código antigo não rodou: o projeto de teste estava saindo da pausa, e o DNS só estabilizou depois da migração ([integracao-antes.txt](safety-net/integracao-antes.txt)). Uma rodada intermediária deu 89/113, e as 24 falhas foram todas `fetch failed`/`ENOTFOUND` na criação do tenant. Nenhuma falhou em asserção.

## Diferenças observáveis conhecidas

- Depois do COMMIT, um erro em `sincronizarCardapio` não dispara mais um `ROLLBACK` sem efeito no banco. A resposta e o erro relançado são os mesmos.

## Fora do escopo (registrado)

- As três rotas de estoque (`/api/estoque/movimentos`, `/minimo`, `/controle`) ficaram inline. Elas chamam `db.pool.connect()` fora do `try`, então a falha de conexão deixa a requisição sem resposta. Migrar mudaria isso, e o dono escolheu manter o comportamento atual. O bug vai para o `/reversa-debugger`.
- 12 cópias da cerimônia em `mesas-db.js` (5), `pedidos.js` (3), `financeiro-db.js` (3) e `store.js` (1).
