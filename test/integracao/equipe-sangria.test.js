// ---------------------------------------------------------------------------
// Sangria com autorização na hora e ator em todo movimento do caixa (D-05,
// D-17). Só a sangria aceita o PIN de quem pode; o suprimento sem permissão é
// recusado sem oferecer autorização. Com a Equipe ligada, todo movimento sai
// com o nome de quem fez.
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

// O Atendente padrão não tem caixa.sangria; o Supervisor tem.
test("sangria sem caixa.sangria: 403 autorizacao_necessaria; com a autorização do Bruno grava ator e autorizador", async () => {
  const emp = await lojaOperando("sangria");
  await vender(emp, emp.como.Ana(), { pago: true, qtd: 3 }); // R$ 30 em dinheiro na gaveta

  const sem = await app.pedir("/api/caixa/movimento", emp.como.Ana({ corpo: { tipo: "sangria", valor: 10, descricao: "Banco" } }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.permissao, "caixa.sangria");

  const com = await app.pedir("/api/caixa/movimento", emp.como.Ana({
    corpo: { tipo: "sangria", valor: 10, descricao: "Banco", autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  const m = await db.query(
    "select ator_id, ator_nome, autorizado_por_nome from public.caixa_movimentos where empresa_id = $1 and tipo = 'sangria'",
    [emp.empresaId]
  );
  assert.deepEqual(m.rows, [{ ator_id: emp.id.Ana, ator_nome: "Ana", autorizado_por_nome: "Bruno" }]);
});

test("suprimento sem caixa.sangria: 403 sem oferecer autorização, mesmo com PIN no corpo; quem tem grava o ator", async () => {
  const emp = await lojaOperando("suprimento");
  const sem = await app.pedir("/api/caixa/movimento", emp.como.Ana({
    corpo: { tipo: "suprimento", valor: 5, descricao: "Troco", autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(sem.status, 403);
  assert.notEqual(sem.corpo.codigo, "autorizacao_necessaria");

  const ok = await app.pedir("/api/caixa/movimento", emp.como.Bruno({ corpo: { tipo: "suprimento", valor: 5, descricao: "Troco" } }));
  assert.equal(ok.status, 200, JSON.stringify(ok.corpo));
  const m = await db.query(
    "select ator_id, ator_nome, autorizado_por_id from public.caixa_movimentos where empresa_id = $1 and tipo = 'suprimento'",
    [emp.empresaId]
  );
  assert.deepEqual(m.rows, [{ ator_id: emp.id.Bruno, ator_nome: "Bruno", autorizado_por_id: null }]);
});

test("todo movimento criado com a Equipe ligada tem ator_id: venda, recebimento, mesa, cancelamento e estorno", async () => {
  const emp = await lojaOperando("movimentos-ator");
  // Venda paga no PDV (venderLocal).
  await vender(emp, emp.como.Ana(), { pago: true });
  // Comanda recebida depois no caixa (receberPedido).
  const comanda = await vender(emp, emp.como.Ana());
  const rec = await app.pedir("/api/caixa/receber/" + comanda.id, emp.como.Ana({ corpo: { pagamentos: [{ forma: "Dinheiro", valor: 10 }] } }));
  assert.equal(rec.status, 200, JSON.stringify(rec.corpo));
  // Mesa: parcial e fechamento.
  await app.pedir("/api/mesas/config", emp.como.Ana({ corpo: { nomes: ["Mesa M"], taxaServico: 0 } }));
  const mesa = (await db.query("select id from public.mesas where empresa_id = $1", [emp.empresaId])).rows[0].id;
  assert.equal((await app.pedir("/api/mesas/" + mesa + "/abrir", emp.como.Ana({ corpo: { pessoas: 1 } }))).status, 200);
  assert.equal((await app.pedir("/api/mesas/" + mesa + "/pedido", emp.como.Ana({ corpo: { itens: [{ id: ID_ITEM, qtd: 2 }] } }))).status, 200);
  const parcial = await app.pedir("/api/mesas/" + mesa + "/receber-parcial", emp.como.Ana({ corpo: { pagamentos: [{ forma: "Dinheiro", valor: 5 }] } }));
  assert.equal(parcial.status, 200, JSON.stringify(parcial.corpo));
  assert.equal((await app.pedir("/api/mesas/" + mesa + "/fechar-conta", emp.como.Ana({ corpo: {} }))).status, 200);
  const pagar = await app.pedir("/api/mesas/" + mesa + "/pagar", emp.como.Ana({ corpo: { pagamentos: [{ forma: "Dinheiro", valor: 15 }] } }));
  assert.equal(pagar.status, 200, JSON.stringify(pagar.corpo));
  // Cancelamento de pedido pago e estorno, pelo Supervisor.
  const paga = await vender(emp, emp.como.Ana(), { pago: true });
  assert.equal((await app.pedir("/api/pedidos/" + paga.id + "/cancelar", emp.como.Bruno({ corpo: {} }))).status, 200);
  const outra = await vender(emp, emp.como.Ana(), { pago: true });
  assert.equal((await app.pedir("/api/caixa/estornar/" + outra.id, emp.como.Bruno({ corpo: {} }))).status, 200);

  const tipos = await db.query(
    "select tipo, count(*)::int as n, count(ator_id)::int as com_ator from public.caixa_movimentos where empresa_id = $1 group by tipo order by tipo",
    [emp.empresaId]
  );
  assert.ok(tipos.rows.length >= 3, JSON.stringify(tipos.rows));
  for (const t of tipos.rows) assert.equal(t.com_ator, t.n, "movimento sem ator: " + t.tipo);
  const nomes = await db.query("select distinct ator_nome from public.caixa_movimentos where empresa_id = $1 order by 1", [emp.empresaId]);
  assert.deepEqual(nomes.rows.map((r) => r.ator_nome), ["Ana", "Bruno"]);
});
