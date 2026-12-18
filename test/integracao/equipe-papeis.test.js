// ---------------------------------------------------------------------------
// PAPÉIS NO BANCO — os 4 papéis padrão nascem uma vez por empresa e cada
// empresa vê só os seus.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const P = require("../../public/equipe-permissoes");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

test("semearPapeis na empresa A cria 4 papéis e listarPapeis da empresa B devolve []", async () => {
  const A = await equipe.criarEmpresa("papeis-a");
  const B = await equipe.criarEmpresa("papeis-b");

  await dominio.semearPapeis(A.empresaId);

  const daA = await dominio.listarPapeis(A.empresaId);
  assert.deepEqual(daA.map((p) => p.nome), ["Admin", "Supervisor", "Atendente", "Garçom"]);
  for (const p of daA) {
    assert.deepEqual(p.permissoes, P.PADRAO[p.nome].permissoes, p.nome);
    assert.equal(p.descontoMaxPct, P.PADRAO[p.nome].desconto, p.nome);
    assert.equal(p.admin, P.PADRAO[p.nome].admin, p.nome);
  }
  assert.deepEqual(await dominio.listarPapeis(B.empresaId), []);
});

test("a empresa A fica com exatamente 4 papéis depois de duas chamadas", async () => {
  const A = await equipe.criarEmpresa("papeis-duas");
  await dominio.semearPapeis(A.empresaId);
  await dominio.semearPapeis(A.empresaId);
  const r = await db.query("select count(*)::int as n from public.equipe_papeis where empresa_id = $1", [A.empresaId]);
  assert.equal(r.rows[0].n, 4);
});
