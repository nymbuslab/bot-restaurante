const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const TEST_DIR = path.join(os.tmpdir(), "nymbus-clientes-test-" + Date.now());
process.env.DATA_DIR = TEST_DIR;
fs.mkdirSync(TEST_DIR, { recursive: true });

const clientes = require("../src/clientes");

test("normalizarClienteEntrada: PF padrao, mascara removida e limites aplicados", () => {
  const c = clientes.normalizarClienteEntrada({
    nome: " Maria ",
    telefone: "(19) 98765-4321",
    documento: "529.982.247-25",
    tipo: "pf",
    limiteCredito: "300,50",
    vencimentoTipo: "dia_fixo",
    vencimentoValor: 99,
  });
  assert.equal(c.nome, "Maria");
  assert.equal(c.telefone, "19987654321");
  assert.equal(c.documento, "52998224725");
  assert.equal(c.tipo, "PF");
  assert.equal(c.limite_credito, 300.5);
  assert.equal(c.vencimento_tipo, "dia_fixo");
  assert.equal(c.vencimento_valor, 31);
});

test("normalizarClienteEntrada: PJ dias apos compra com teto 365", () => {
  const c = clientes.normalizarClienteEntrada({
    tipo: "PJ",
    nome: "Empresa",
    telefone: "19 3232-1010",
    documento: "11.222.333/0001-81",
    vencimentoTipo: "dias_apos",
    vencimentoValor: 999,
  });
  assert.equal(c.tipo, "PJ");
  assert.equal(c.vencimento_tipo, "dias_apos");
  assert.equal(c.vencimento_valor, 365);
});
