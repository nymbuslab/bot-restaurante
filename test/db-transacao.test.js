const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";

const db = require("../src/db");

// ---------------------------------------------------------------------------
// `db.comTransacao(fn)` concentra a cerimônia que cada transação repetia:
// BEGIN, COMMIT, ROLLBACK guardado e release. O contrato que estes testes
// fixam é o mesmo que os blocos copiados já cumpriam:
//  - o erro de `fn` sai IGUAL (mesma instância, mesmo `code`), sem tradução;
//  - ROLLBACK que falha (conexão caída) não troca o erro original;
//  - a conexão volta ao pool em qualquer caminho;
//  - o pool é lido na hora da chamada, porque os testes trocam `db.pool`.
// ---------------------------------------------------------------------------

function clienteFalso({ falharEm = null, rollbackFalha = false } = {}) {
  const calls = [];
  let releases = 0;
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql === "ROLLBACK" && rollbackFalha) throw new Error("conexão caiu");
      if (falharEm && sql === falharEm) throw new Error("falhou em " + sql);
      return { rows: [], rowCount: 0 };
    },
    release() { releases++; },
  };
  return { client, calls, releases: () => releases };
}

function comPool(client, fn) {
  const antes = db.pool;
  db.pool = { connect: async () => client };
  return fn().finally(() => { db.pool = antes; });
}

test("comTransacao: sucesso faz BEGIN, roda fn, COMMIT, libera e devolve o valor", async () => {
  const f = clienteFalso();
  const r = await comPool(f.client, () => db.comTransacao(async (c) => {
    await c.query("SELECT 1");
    return { ok: 42 };
  }));
  assert.deepEqual(r, { ok: 42 });
  assert.deepEqual(f.calls, ["BEGIN", "SELECT 1", "COMMIT"]);
  assert.equal(f.releases(), 1);
});

test("comTransacao: erro de fn faz ROLLBACK, libera e relança a MESMA instância", async () => {
  const f = clienteFalso();
  const erro = Object.assign(new Error("Estoque insuficiente."), { code: "ESTOQUE" });
  await comPool(f.client, async () => {
    await assert.rejects(
      () => db.comTransacao(async () => { throw erro; }),
      (e) => e === erro && e.code === "ESTOQUE"
    );
  });
  assert.deepEqual(f.calls, ["BEGIN", "ROLLBACK"]);
  assert.equal(f.releases(), 1);
});

test("comTransacao: ROLLBACK que falha não mascara o erro original", async () => {
  const f = clienteFalso({ rollbackFalha: true });
  await comPool(f.client, async () => {
    await assert.rejects(
      () => db.comTransacao(async () => { throw new Error("erro de negócio"); }),
      /erro de negócio/
    );
  });
  assert.equal(f.releases(), 1);
});

test("comTransacao: COMMIT que falha faz ROLLBACK, libera e relança", async () => {
  const f = clienteFalso({ falharEm: "COMMIT" });
  await comPool(f.client, async () => {
    await assert.rejects(() => db.comTransacao(async () => "x"), /falhou em COMMIT/);
  });
  assert.deepEqual(f.calls, ["BEGIN", "COMMIT", "ROLLBACK"]);
  assert.equal(f.releases(), 1);
});

test("comTransacao: BEGIN que falha não roda fn e libera a conexão", async () => {
  const f = clienteFalso({ falharEm: "BEGIN" });
  let rodou = false;
  await comPool(f.client, async () => {
    await assert.rejects(() => db.comTransacao(async () => { rodou = true; }), /falhou em BEGIN/);
  });
  assert.equal(rodou, false);
  assert.equal(f.releases(), 1);
});

test("comTransacao: falha ao obter conexão rejeita sem chamar release", async () => {
  const antes = db.pool;
  db.pool = { connect: async () => { throw new Error("pool esgotado"); } };
  try {
    await assert.rejects(() => db.comTransacao(async () => {}), /pool esgotado/);
  } finally {
    db.pool = antes;
  }
});

test("comTransacao: dentro do runner, sem dublê, continua barrado pela trava de teste", async () => {
  await assert.rejects(() => db.comTransacao(async () => {}), /banco REAL|produção/i);
});
