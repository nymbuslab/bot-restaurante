---
schema_version: 1
id: OPP-20261129-uqbt
display_number: 1
context: rotas-servidor
verb: restructure
title: Helper único de transação (BEGIN / COMMIT / ROLLBACK guardado / release)
target:
  files: [src/db.js, src/servidor.js, src/caixa.js]
  symbol: db.pool.connect + BEGIN/ROLLBACK/release repetidos
smell: Duplicação de cerimônia de transação (7 ocorrências em servidor.js, 6 em caixa.js)
roi:
  confidence: green
  impact: Pré-requisito da OPP 2; tira de cada rota o risco de esquecer o `ROLLBACK().catch` ou o `release()`, que já causou unhandledRejection (comentário em /api/estoque/movimentos)
  cost: low
  est_return: Uma função `db.comTransacao(async (client) => ...)` substitui ~10 linhas de cerimônia por rota, sem mudar o que cada rota responde.
state: applied
traceability:
  soul: []
  specs:
    - _reversa_sdd/infraestrutura/design.md
    - _reversa_sdd/architecture.md#DT-05
---

## Antes observado

Cada rota que grava com atomicidade repete:

```js
const client = await db.pool.connect();
try {
  await client.query("BEGIN");
  ...
  await client.query("COMMIT");
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  if (e.code === "ESTOQUE") return res.status(409)...   // varia por rota
  throw e;
} finally {
  client.release();
}
```

Locais: `src/servidor.js` linhas ~1086, 2131, 2179, 2214, 2669, 3119, 3310; `src/caixa.js` linhas ~165, 239, 306, 368, 449, 623.

## Transformação proposta

Adicionar em `src/db.js` uma função `comTransacao(fn)` que abre o client, roda `BEGIN`, chama `fn(client)`, faz `COMMIT`, e em erro faz `ROLLBACK` guardado e **relança o erro sem tratá-lo**. O tratamento de `e.code === "ESTOQUE"` e o status HTTP continuam na rota, iguais ao de hoje.

## Preservação

- O helper não decide status HTTP nem engole erro: só a cerimônia muda de lugar.
- `db.js` recusa banco no runner de teste; o helper usa o mesmo `pool`, então a trava continua valendo.
- Rede: `test/db-trava.test.js`, `test/caixa-trava.test.js`, `test/store-estoque.test.js` + caracterização nova do helper (commit, rollback, release em erro, rollback que falha não mascara o erro original).
