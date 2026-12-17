// Conta vencida no A Prazo (D-09, D-30): título vencido há mais dias que o
// configurado em config.contasReceber.diasVencida, padrão 30.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const cr = require("../src/contas-receber");

test("diasContaVencida: 30 por padrão e o valor configurado quando existe", () => {
  assert.equal(cr.diasContaVencida({}), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: 45 } }), 45);
});

test("diasContaVencida: valor inválido volta para 30", () => {
  assert.equal(cr.diasContaVencida(null), 30);
  assert.equal(cr.diasContaVencida(undefined), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: {} }), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: -1 } }), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: "abc" } }), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: 2.5 } }), 30);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: "15" } }), 15);
  assert.equal(cr.diasContaVencida({ contasReceber: { diasVencida: 0 } }), 0);
});
