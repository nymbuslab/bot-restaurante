// ---------------------------------------------------------------------------
// Caixa aberto e fechado por quem (D-14, D-17). Com a Equipe ligada, quem abre
// vira o operador (o texto do corpo é ignorado) e quem fecha fica gravado; o
// detalhe do caixa devolve abertoPor e fechadoPor. Desligada, o operador segue
// sendo o texto digitado na abertura.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

test("Ana abre e Bruno fecha: aberto_por e operador Ana, fechado_por Bruno, e o detalhe devolve abertoPor e fechadoPor", async () => {
  const emp = await lojaOperando("caixa-operador", { caixa: false });
  const abrir = await app.pedir("/api/caixa/abrir", emp.como.Ana({ corpo: { fundoTroco: 0, operador: "Outro nome" } }));
  assert.equal(abrir.status, 200, JSON.stringify(abrir.corpo));
  const fechar = await app.pedir("/api/caixa/fechar", emp.como.Bruno({ corpo: { contado: 0, eletronico: 0 } }));
  assert.equal(fechar.status, 200, JSON.stringify(fechar.corpo));

  const c = (await db.query(
    "select id, operador, aberto_por_id, aberto_por_nome, fechado_por_id, fechado_por_nome from public.caixas where empresa_id = $1",
    [emp.empresaId]
  )).rows[0];
  assert.deepEqual({ ...c, id: undefined }, {
    id: undefined, operador: "Ana", aberto_por_id: emp.id.Ana, aberto_por_nome: "Ana",
    fechado_por_id: emp.id.Bruno, fechado_por_nome: "Bruno",
  });

  const det = await app.pedir("/api/caixa/" + c.id, emp.como.Bruno());
  assert.equal(det.status, 200, JSON.stringify(det.corpo));
  assert.deepEqual(det.corpo.caixa.abertoPor, { id: emp.id.Ana, nome: "Ana" });
  assert.deepEqual(det.corpo.caixa.fechadoPor, { id: emp.id.Bruno, nome: "Bruno" });
});

test("Equipe desligada: o operador continua sendo o texto digitado e não há pessoa gravada", async () => {
  const emp = await lojaOperando("caixa-operador-desligada", { caixa: false, ligada: false });
  assert.equal((await app.pedir("/api/caixa/abrir", emp.dono({ corpo: { fundoTroco: 0, operador: "Maria" } }))).status, 200);
  assert.equal((await app.pedir("/api/caixa/fechar", emp.dono({ corpo: { contado: 0, eletronico: 0 } }))).status, 200);
  const c = (await db.query(
    "select id, operador, aberto_por_id, fechado_por_id from public.caixas where empresa_id = $1", [emp.empresaId]
  )).rows[0];
  assert.equal(c.operador, "Maria");
  assert.equal(c.aberto_por_id, null);
  assert.equal(c.fechado_por_id, null);
  const det = await app.pedir("/api/caixa/" + c.id, emp.dono());
  assert.equal(det.corpo.caixa.abertoPor, null);
  assert.equal(det.corpo.caixa.fechadoPor, null);
});
