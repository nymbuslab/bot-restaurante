// ---------------------------------------------------------------------------
// Cancelar com rastro (D-14, D-17): quem cancelou e quem autorizou ficam no
// pedido, gravados na mesma transação do cancelamento. Cancelar item vai para
// a auditoria operacional. Se o rastro falha, nada é cancelado.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const pedidos = require("../../src/pedidos");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender, ID_ITEM } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

async function rastro(emp, id) {
  const r = await db.query(
    `select status, cancelado_por_id, cancelado_por_nome, cancelamento_autorizado_por_id, cancelamento_autorizado_por_nome
       from public.pedidos where empresa_id = $1 and id = $2`,
    [emp.empresaId, id]
  );
  return r.rows[0];
}

test("pedido: Ana cancela com a autorização do Bruno e o pedido grava os dois nomes", async () => {
  const emp = await lojaOperando("cancelar-ped");
  const p = await vender(emp, emp.como.Ana());
  const r = await app.pedir("/api/pedidos/" + p.id + "/cancelar", emp.como.Ana({ corpo: { autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(await rastro(emp, p.id), {
    status: "cancelado",
    cancelado_por_id: emp.id.Ana, cancelado_por_nome: "Ana",
    cancelamento_autorizado_por_id: emp.id.Bruno, cancelamento_autorizado_por_nome: "Bruno",
  });
  // A hora do cancelamento vem junto, para a tela mostrar "às 21:14" (T-05.10).
  const quando = await db.query("select cancelado_em from public.pedidos where empresa_id = $1 and id = $2", [emp.empresaId, p.id]);
  assert.ok(quando.rows[0].cancelado_em instanceof Date, "cancelado_em gravado");
  const lido = await app.pedir("/api/pedidos?periodo=hoje", emp.como.Dora());
  assert.equal(lido.status, 200, JSON.stringify(lido.corpo));
  const noPainel = lido.corpo.find((x) => x.id === p.id);
  assert.ok(noPainel, "o pedido cancelado aparece na lista do painel");
  assert.equal(noPainel.canceladoPor.nome, "Ana");
  assert.equal(noPainel.cancelamentoAutorizadoPor.nome, "Bruno");
  assert.equal(noPainel.canceladoEm, quando.rows[0].cancelado_em.toISOString());

  // Quem tem a permissão cancela direto: sem autorizador gravado.
  const p2 = await vender(emp, emp.como.Ana());
  const r2 = await app.pedir("/api/pedidos/" + p2.id + "/cancelar", emp.como.Bruno({ corpo: { autorizacao: emp.autorizacaoDe("Dora") } }));
  assert.equal(r2.status, 200);
  const t2 = await rastro(emp, p2.id);
  assert.equal(t2.cancelado_por_nome, "Bruno");
  assert.equal(t2.cancelamento_autorizado_por_id, null);
});

test("pedido pago: o cancelamento com reflexo no caixa também grava o rastro", async () => {
  const emp = await lojaOperando("cancelar-pago");
  const p = await vender(emp, emp.como.Ana(), { pago: true });
  const r = await app.pedir("/api/pedidos/" + p.id + "/cancelar", emp.como.Ana({ corpo: { autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const t = await rastro(emp, p.id);
  assert.equal(t.status, "cancelado");
  assert.equal(t.cancelado_por_nome, "Ana");
  assert.equal(t.cancelamento_autorizado_por_nome, "Bruno");
});

test("item de pedido: Ana cancela um item com autorização e a auditoria registra item_cancelado", async () => {
  const emp = await lojaOperando("cancelar-item");
  const v = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: { itens: [{ id: ID_ITEM, qtd: 1 }, { id: ID_ITEM, qtd: 2 }], tipoEntrega: "Comanda", cliente: "Cliente Teste" },
  }));
  assert.equal(v.status, 200);
  const id = v.corpo.pedido.id;
  const sem = await app.pedir("/api/pedidos/" + id + "/cancelar-item", emp.como.Ana({ corpo: { itemIdx: 0 } }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  const r = await app.pedir("/api/pedidos/" + id + "/cancelar-item", emp.como.Ana({ corpo: { itemIdx: 0, autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const aud = await db.query(
    "select ator_tipo, ator_id, detalhe from public.auditoria_operacional where empresa_id = $1 and evento = 'item_cancelado'",
    [emp.empresaId]
  );
  assert.equal(aud.rows.length, 1);
  assert.equal(aud.rows[0].ator_id, emp.id.Ana);
  assert.equal(aud.rows[0].detalhe.itemIndice, 0);
  assert.equal(aud.rows[0].detalhe.autorizadoPorId, emp.id.Bruno);
  assert.equal(Number(aud.rows[0].detalhe.pedidoId), Number(id));
});

async function mesaComConsumo(emp, nome, qtds) {
  await app.pedir("/api/mesas/config", emp.como.Ana({ corpo: { nomes: [nome], taxaServico: 0 } }));
  const m = await db.query("select id from public.mesas where empresa_id = $1 and nome = $2", [emp.empresaId, nome]);
  const mesaId = m.rows[0].id;
  assert.equal((await app.pedir("/api/mesas/" + mesaId + "/abrir", emp.como.Ana({ corpo: { pessoas: 1 } }))).status, 200);
  const l = await app.pedir("/api/mesas/" + mesaId + "/pedido", emp.como.Ana({ corpo: { itens: qtds.map((q) => ({ id: ID_ITEM, qtd: q })) } }));
  assert.equal(l.status, 200, JSON.stringify(l.corpo));
  const p = await db.query("select id from public.pedidos where empresa_id = $1 and mesa_id = $2 order by id", [emp.empresaId, mesaId]);
  return { mesaId, pedidoIds: p.rows.map((x) => x.id) };
}

test("mesa: Ana cancela a mesa com autorização e os pedidos dela gravam o rastro", async () => {
  const emp = await lojaOperando("cancelar-mesa");
  const { mesaId, pedidoIds } = await mesaComConsumo(emp, "Mesa A", [1]);
  assert.equal((await app.pedir("/api/mesas/" + mesaId + "/cancelar", emp.como.Ana({ corpo: {} }))).status, 403);
  const r = await app.pedir("/api/mesas/" + mesaId + "/cancelar", emp.como.Ana({ corpo: { autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  for (const id of pedidoIds) {
    const t = await rastro(emp, id);
    assert.equal(t.status, "cancelado");
    assert.equal(t.cancelado_por_nome, "Ana");
    assert.equal(t.cancelamento_autorizado_por_nome, "Bruno");
  }
});

test("item de mesa: Ana cancela com autorização e a auditoria registra item_cancelado", async () => {
  const emp = await lojaOperando("cancelar-item-mesa");
  const { mesaId, pedidoIds } = await mesaComConsumo(emp, "Mesa B", [1, 2]);
  const r = await app.pedir("/api/mesas/" + mesaId + "/cancelar-item", emp.como.Ana({
    corpo: { pedidoId: pedidoIds[0], itemIdx: 1, autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const aud = await db.query(
    "select ator_id, detalhe from public.auditoria_operacional where empresa_id = $1 and evento = 'item_cancelado'",
    [emp.empresaId]
  );
  assert.equal(aud.rows.length, 1);
  assert.equal(aud.rows[0].ator_id, emp.id.Ana);
  assert.equal(aud.rows[0].detalhe.itemIndice, 1);
  assert.equal(aud.rows[0].detalhe.autorizadoPorId, emp.id.Bruno);
});

test("se a gravação do rastro falha, o pedido continua sem cancelar e o estoque não volta", async () => {
  const emp = await lojaOperando("cancelar-falha");
  const p = await vender(emp, emp.como.Ana());
  // Id que não é uuid derruba o UPDATE do rastro dentro da transação.
  await assert.rejects(() => pedidos.cancelarPedido(emp.dir, p.id, { rastro: { ator: { id: "nao-e-uuid", nome: "Ana" } } }));
  const t = await rastro(emp, p.id);
  assert.notEqual(t.status, "cancelado");
  assert.equal(t.cancelado_por_id, null);
  const mov = await db.query(
    "select count(*)::int as n from public.estoque_movimentos where empresa_id = $1 and pedido_id = $2 and tipo = 'devolucao'",
    [emp.empresaId, p.id]
  );
  assert.equal(mov.rows[0].n, 0, "nenhuma devolução ficou gravada");
});
