// ---------------------------------------------------------------------------
// resolverPorToken devolve equipeLigada lido do banco (D-38): é o que o
// exigeAuth usa para decidir se pede a pessoa identificada.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const empresas = require("../../src/empresas");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

test("resolverPorToken: empresa com equipe_ligada true devolve true e a outra devolve false", async () => {
  const A = await equipe.criarEmpresa("ligada-a");
  const B = await equipe.criarEmpresa("ligada-b");
  await db.query("update public.empresas set equipe_ligada = true where id = $1", [A.empresaId]);

  const ea = await empresas.resolverPorToken(A.token);
  const eb = await empresas.resolverPorToken(B.token);
  assert.equal(ea.slug, A.slug);
  assert.equal(ea.equipeLigada, true);
  assert.equal(eb.slug, B.slug);
  assert.equal(eb.equipeLigada, false);
});
