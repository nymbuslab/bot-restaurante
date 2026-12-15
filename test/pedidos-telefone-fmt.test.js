const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// O PDV grava o telefone sem o 55 (11988887777); o WhatsApp e o cardápio web, com.
// A lista de Pedidos precisa mascarar os dois do mesmo jeito.
const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const ini = app.indexOf("function telefoneFmt(");
const ctx = {};
vm.runInNewContext(app.slice(ini, app.indexOf("\n}", ini) + 2), ctx);

test("telefoneFmt: celular com 55 continua mascarado", () => {
  assert.equal(ctx.telefoneFmt({ telefone: "5511999990000" }), "(11) 99999-0000");
});

test("telefoneFmt: celular do PDV sem 55 sai mascarado", () => {
  assert.equal(ctx.telefoneFmt({ telefone: "11988887777" }), "(11) 98888-7777");
});

test("telefoneFmt: fixo sem 55 sai mascarado", () => {
  assert.equal(ctx.telefoneFmt({ telefone: "1133334444" }), "(11) 3333-4444");
});

test("telefoneFmt: vazio vira travessão e número estranho sai como veio", () => {
  assert.equal(ctx.telefoneFmt({ telefone: "" }), "—");
  assert.equal(ctx.telefoneFmt({ telefone: "12345" }), "12345");
});
