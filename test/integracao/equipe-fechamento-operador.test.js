// ---------------------------------------------------------------------------
// Fechamento com total por pessoa (D-14, D-17): recebimentos de Ana e de Bruno
// no turno saem separados em porOperador e no relatório impresso. Com a Equipe
// desligada, porOperador é [] e o relatório não traz a seção.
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

test("recebimentos de Ana R$ 50 e Bruno R$ 30: o fechamento devolve porOperador com os dois totais", async () => {
  const emp = await lojaOperando("fechamento-operador");
  await vender(emp, emp.como.Ana(), { pago: true, qtd: 5 });
  await vender(emp, emp.como.Bruno(), { pago: true, qtd: 3 });
  const r = await app.pedir("/api/caixa/fechar", emp.como.Bruno({ corpo: { contado: { Dinheiro: 80 } } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.porOperador, [
    { id: emp.id.Ana, nome: "Ana", total: 50 },
    { id: emp.id.Bruno, nome: "Bruno", total: 30 },
  ]);
  assert.match(r.corpo.relatorio, /RECEBIDO POR PESSOA/);
  assert.match(r.corpo.relatorio, /^Ana +R\$ 50,00$/m);
});

test("Equipe desligada: porOperador é [] e o relatório não imprime a seção", async () => {
  const emp = await lojaOperando("fechamento-operador-desligada", { ligada: false });
  await vender(emp, emp.dono(), { pago: true, qtd: 2 });
  const r = await app.pedir("/api/caixa/fechar", emp.dono({ corpo: { contado: { Dinheiro: 20 } } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(r.corpo.porOperador, []);
  assert.doesNotMatch(r.corpo.relatorio, /RECEBIDO POR PESSOA/);
});
