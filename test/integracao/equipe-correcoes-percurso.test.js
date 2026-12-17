// ---------------------------------------------------------------------------
// Correções do percurso da Equipe (RELATORIO-TESTES, 2026-12-17), contra banco real:
// - B-01: o cancelamento desconta de quem RECEBEU a venda no total por pessoa;
// - P-04: a lista "Quem autoriza" traz só quem pode liberar a ação;
// - P-05: cada movimento do caixa diz quem fez e quem autorizou;
// - P-07: o relatório diz quem abriu e quem fechou;
// - P-08: o 403 da autorização traz o número do pedido.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

test("Ana vende duas, Bruno cancela uma: Ana fica com o líquido e a soma bate com as vendas", async () => {
  const emp = await lojaOperando("correcoes-liquido");
  const p1 = await vender(emp, emp.como.Ana(), { pago: true, qtd: 1 });
  await vender(emp, emp.como.Ana(), { pago: true, qtd: 1 });
  const canc = await app.pedir("/api/pedidos/" + p1.id + "/cancelar", emp.como.Bruno({ corpo: {} }));
  assert.equal(canc.status, 200, JSON.stringify(canc.corpo));

  const r = await app.pedir("/api/caixa/fechar", emp.como.Bruno({ corpo: { contado: { Dinheiro: 10 } } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.porOperador, [{ id: emp.id.Ana, nome: "Ana", total: 10 }]);
  assert.match(r.corpo.relatorio, /^Ana +R\$ 10,00$/m);
});

test("o relatório diz quem abriu e quem fechou quando são pessoas diferentes", async () => {
  const emp = await lojaOperando("correcoes-operadores", { caixa: false });
  const ab = await app.pedir("/api/caixa/abrir", emp.como.Bruno({ corpo: { fundoTroco: 0 } }));
  assert.equal(ab.status, 200, JSON.stringify(ab.corpo));
  const r = await app.pedir("/api/caixa/fechar", emp.como.Dora({ corpo: { contado: { Dinheiro: 0 } } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.match(r.corpo.relatorio, /Aberto por Bruno, fechado por Dora/);
});

test("cada movimento do extrato traz quem fez e quem autorizou", async () => {
  const emp = await lojaOperando("correcoes-movimento");
  await vender(emp, emp.como.Ana(), { pago: true, qtd: 1 });
  const sang = await app.pedir("/api/caixa/movimento", emp.como.Ana({
    corpo: { tipo: "sangria", valor: 1, descricao: "Troco", autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(sang.status, 200, JSON.stringify(sang.corpo));

  const cx = await app.pedir("/api/caixa", emp.como.Dora());
  assert.equal(cx.status, 200, JSON.stringify(cx.corpo));
  const venda = cx.corpo.movimentos.find((m) => m.tipo === "recebimento");
  const sangria = cx.corpo.movimentos.find((m) => m.tipo === "sangria");
  assert.equal(venda.atorNome, "Ana");
  assert.equal(venda.autorizadoPorNome, null);
  assert.equal(sangria.atorNome, "Ana");
  assert.equal(sangria.autorizadoPorNome, "Bruno");
});

test("a lista de quem autoriza traz só quem pode liberar a ação", async () => {
  const emp = await lojaOperando("correcoes-autorizadores");
  const todos = await app.pedir("/api/equipe/pessoas", { token: emp.token });
  assert.deepEqual(todos.corpo.pessoas.map((p) => p.nome), ["Ana", "Bruno", "Dora", "Gil"]);

  const cancelar = await app.pedir("/api/equipe/pessoas?acao=cancelar", { token: emp.token });
  assert.equal(cancelar.status, 200, JSON.stringify(cancelar.corpo));
  assert.deepEqual(cancelar.corpo.pessoas.map((p) => p.nome), ["Bruno", "Dora"]);
  for (const p of cancelar.corpo.pessoas) assert.deepEqual(Object.keys(p).sort(), ["bloqueado", "id", "nome"]);

  const invalida = await app.pedir("/api/equipe/pessoas?acao=apagar", { token: emp.token });
  assert.equal(invalida.status, 400);
});

test("o 403 de autorização traz o número do pedido", async () => {
  const emp = await lojaOperando("correcoes-alvo");
  const p = await vender(emp, emp.como.Ana(), { pago: true, qtd: 1 });
  const r = await app.pedir("/api/pedidos/" + p.id + "/cancelar", emp.como.Ana({ corpo: {} }));
  assert.equal(r.status, 403, JSON.stringify(r.corpo));
  assert.equal(r.corpo.codigo, "autorizacao_necessaria");
  assert.deepEqual(r.corpo.alvo, { tipo: "pedido", numero: p.numero });
});
