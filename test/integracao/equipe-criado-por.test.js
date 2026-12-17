// ---------------------------------------------------------------------------
// Quem fez o pedido (D-14, D-17): venda do PDV, comanda e rodada de mesa
// gravam criado_por com o nome do momento, e os detalhes devolvem criadoPor.
// O pedido do cardápio web não tem pessoa: segue com null.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender, ID_ITEM } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const criadoPorNoBanco = async (id) =>
  (await db.query("select criado_por_id, criado_por_nome from public.pedidos where id = $1", [id])).rows[0];

test("venda no PDV e comanda por Ana gravam criado_por e os detalhes devolvem criadoPor", async () => {
  const emp = await lojaOperando("criado-por");
  const balcao = await vender(emp, emp.como.Ana(), { pago: true });
  const comanda = await vender(emp, emp.como.Gil());

  assert.deepEqual(await criadoPorNoBanco(balcao.id), { criado_por_id: emp.id.Ana, criado_por_nome: "Ana" });
  const det = await app.pedir("/api/pedidos/" + balcao.id, emp.como.Ana());
  assert.equal(det.status, 200);
  assert.deepEqual(det.corpo.criadoPor, { id: emp.id.Ana, nome: "Ana" });

  const detComanda = await app.pedir("/api/comandas/" + comanda.id, emp.como.Ana());
  assert.equal(detComanda.status, 200, JSON.stringify(detComanda.corpo));
  assert.deepEqual(detComanda.corpo.comanda.criadoPor, { id: emp.id.Gil, nome: "Gil" });
});

test("rodada de mesa grava criado_por de quem lançou", async () => {
  const emp = await lojaOperando("criado-por-mesa");
  await app.pedir("/api/mesas/config", emp.como.Gil({ corpo: { nomes: ["Mesa C"], taxaServico: 0 } }));
  const mesa = (await db.query("select id from public.mesas where empresa_id = $1", [emp.empresaId])).rows[0].id;
  assert.equal((await app.pedir("/api/mesas/" + mesa + "/abrir", emp.como.Gil({ corpo: { pessoas: 1 } }))).status, 200);
  assert.equal((await app.pedir("/api/mesas/" + mesa + "/pedido", emp.como.Gil({ corpo: { itens: [{ id: ID_ITEM, qtd: 1 }] } }))).status, 200);
  const p = (await db.query("select id from public.pedidos where empresa_id = $1 and mesa_id = $2", [emp.empresaId, mesa])).rows[0];
  assert.deepEqual(await criadoPorNoBanco(p.id), { criado_por_id: emp.id.Gil, criado_por_nome: "Gil" });
});

test("pedido do cardápio web segue com criado_por null, mesmo com a Equipe ligada", async () => {
  const emp = await lojaOperando("criado-por-web");
  const r = await app.pedir("/api/c/" + emp.slug + "/pedido", {
    corpo: { itens: [{ id: ID_ITEM, qtd: 1 }], cliente: "Cliente Web", telefone: "11988887777",
      tipoEntrega: "Retirada", pagamento: "Dinheiro" },
  });
  assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.corpo));
  const p = (await db.query("select id from public.pedidos where empresa_id = $1 and origem = 'web'", [emp.empresaId])).rows[0];
  assert.ok(p, "pedido web gravado");
  assert.deepEqual(await criadoPorNoBanco(p.id), { criado_por_id: null, criado_por_nome: null });
  const det = await app.pedir("/api/pedidos/" + p.id, emp.como.Ana());
  assert.equal(det.corpo.criadoPor, null);
});
