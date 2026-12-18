// ---------------------------------------------------------------------------
// Dias de conta vencida na config (T-05.09, D-30): PUT /api/config grava o
// número sem mexer no resto da config e recusa fora de 1 a 365.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const db = require("../../src/db");

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

async function configNoBanco(slug) {
  const r = await db.query("select config from public.empresas where slug = $1", [slug]);
  return r.rows[0].config;
}

test("diasVencida 45 grava 45 e o resto da config fica igual; 0 devolve 400 sem gravar", async () => {
  const emp = await tenant.criarEmpresa("dias-vencida");
  await tenant.prepararLoja(emp, { config: { restaurante: { nome: "Loja dos Dias", telefone: "11999990000" }, contasReceber: { diasVencida: 30 } } });

  const lida = await app.pedir("/api/config", { token: emp.token });
  assert.equal(lida.status, 200, JSON.stringify(lida.corpo));
  const antes = await configNoBanco(emp.slug);

  const nova = Object.assign({}, lida.corpo, { contasReceber: Object.assign({}, lida.corpo.contasReceber, { diasVencida: 45 }) });
  const r = await app.pedir("/api/config", { token: emp.token, metodo: "PUT", corpo: nova });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));

  const depois = await configNoBanco(emp.slug);
  assert.equal(depois.contasReceber.diasVencida, 45);
  const semDias = (c) => Object.assign({}, c, { contasReceber: Object.assign({}, c.contasReceber, { diasVencida: null }) });
  assert.deepEqual(semDias(depois), semDias(antes));

  const zero = Object.assign({}, nova, { contasReceber: { diasVencida: 0 } });
  const r0 = await app.pedir("/api/config", { token: emp.token, metodo: "PUT", corpo: zero });
  assert.equal(r0.status, 400);
  assert.equal(r0.corpo.erro, "Os dias para conta vencida vão de 1 a 365.");
  assert.equal((await configNoBanco(emp.slug)).contasReceber.diasVencida, 45);
});
