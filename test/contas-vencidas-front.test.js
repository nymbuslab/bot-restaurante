// Dias de conta vencida (T-05.09, D-09, D-21, D-30): o servidor recusa fora de
// 1 a 365 e a tela lê o campo como número inteiro.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { validarConfig } = require("../src/validacao");
const { valorDiasVencida } = require("../public/contas-receber");

test("validarConfig aceita de 1 a 365 dias e recusa o resto", () => {
  assert.equal(validarConfig({ contasReceber: { diasVencida: 45 } }), null);
  assert.equal(validarConfig({ contasReceber: { diasVencida: 1 } }), null);
  assert.equal(validarConfig({ contasReceber: { diasVencida: 365 } }), null);
  const msg = "Os dias para conta vencida vão de 1 a 365.";
  assert.equal(validarConfig({ contasReceber: { diasVencida: 366 } }), msg);
  assert.equal(validarConfig({ contasReceber: { diasVencida: 0 } }), msg);
  assert.equal(validarConfig({ contasReceber: { diasVencida: 4.5 } }), msg);
  assert.equal(validarConfig({ contasReceber: { diasVencida: "45" } }), msg);
  assert.equal(validarConfig({ contasReceber: "x" }), "Configuração de Contas a Receber inválida.");
  // Sem a chave, nada muda: a regra segue o padrão de 30 dias.
  assert.equal(validarConfig({ restaurante: { nome: "Loja" } }), null);
});

test("valorDiasVencida lê só inteiro de 1 a 365", () => {
  assert.equal(valorDiasVencida("45"), 45);
  assert.equal(valorDiasVencida(" 7 "), 7);
  assert.equal(valorDiasVencida("365"), 365);
  assert.equal(valorDiasVencida("0"), null);
  assert.equal(valorDiasVencida("366"), null);
  assert.equal(valorDiasVencida("4,5"), null);
  assert.equal(valorDiasVencida(""), null);
});

test("admin.html tem o botão da regra no Receber e o modal dos dias", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
  ["btnReceberRegra", "receberRegraOverlay", "receberRegraForm", "receberRegraDias", "receberRegraErro", "receberRegraSalvar"]
    .forEach((id) => assert.ok(html.includes('id="' + id + '"'), id));
});
