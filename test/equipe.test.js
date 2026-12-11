// Tela Equipe (padrão elprato), por ora só na tela: lógica pura do equipe.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const E = require("../public/equipe");

test("PIN aceita só números e para em 6", () => {
  assert.equal(E.pinSoDigitos("12a"), "12");
  assert.equal(E.pinSoDigitos(" 1-2.3 4 "), "1234");
  assert.equal(E.pinSoDigitos("12345678"), "123456");
  assert.equal(E.pinSoDigitos(null), "");
});

test("adicionar vazio cobra nome e PIN com as frases do elprato", () => {
  assert.deepEqual(E.validarFuncionario({ nome: "  ", pin: "" }), {
    nome: "Informe o nome.",
    pin: "O PIN tem de 4 a 6 números.",
  });
});

test("PIN com 3 ou 7 dígitos é recusado; 4 e 6 passam", () => {
  assert.equal(E.validarFuncionario({ nome: "Ana", pin: "123" }).pin, "O PIN tem de 4 a 6 números.");
  assert.equal(E.validarFuncionario({ nome: "Ana", pin: "1234567" }).pin, "O PIN tem de 4 a 6 números.");
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "1234" }), {});
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "123456" }), {});
});

test("nome repetido é recusado, sem diferenciar maiúscula, exceto o próprio na edição", () => {
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "Ana", pin: "1234" });
  const id = est.funcionarios[0].id;
  assert.equal(E.validarFuncionario({ nome: "ana", pin: "9999" }, { lista: est.funcionarios }).nome, "Já tem um funcionário com esse nome.");
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "" }, { lista: est.funcionarios, ignorarId: id, pinOpcional: true }), {});
});

test("na edição o PIN vazio mantém o atual e o preenchido troca", () => {
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "Ana", pin: "1234" });
  const id = est.funcionarios[0].id;
  est = E.editarFuncionario(est, id, { nome: "  Ana   Paula ", pin: "" });
  assert.equal(est.funcionarios[0].nome, "Ana Paula");
  assert.equal(est.funcionarios[0].pin, "1234");
  est = E.editarFuncionario(est, id, { nome: "Ana Paula", pin: "8765" });
  assert.equal(est.funcionarios[0].pin, "8765");
});

test("adicionar entra ativo, a chave alterna e excluir tira da lista sem mexer no estado anterior", () => {
  const inicial = E.novoEstado();
  const com = E.adicionarFuncionario(inicial, { nome: "Bruno", pin: "4321" });
  assert.equal(inicial.funcionarios.length, 0, "não muta o estado anterior");
  assert.equal(com.funcionarios[0].ativo, true);
  const id = com.funcionarios[0].id;
  const inativo = E.alternarAtivo(com, id);
  assert.equal(inativo.funcionarios[0].ativo, false);
  assert.equal(com.funcionarios[0].ativo, true, "não muta o estado anterior");
  assert.equal(E.alternarAtivo(inativo, id).funcionarios[0].ativo, true);
  assert.equal(E.excluirFuncionario(com, id).funcionarios.length, 0);
});

test("ids não se repetem depois de excluir", () => {
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "A", pin: "1111" });
  est = E.excluirFuncionario(est, est.funcionarios[0].id);
  est = E.adicionarFuncionario(est, { nome: "B", pin: "2222" });
  est = E.adicionarFuncionario(est, { nome: "C", pin: "3333" });
  const ids = est.funcionarios.map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes("f1"));
});

test("aparelho de exemplo: renomear troca o nome e desconectar remove", () => {
  const est = E.novoEstado();
  const id = est.aparelhos[0].id;
  assert.equal(est.aparelhos[0].nome, "Android 34");
  assert.equal(E.renomearAparelho(est, id, "  Salão 1 ").aparelhos[0].nome, "Salão 1");
  assert.equal(E.desconectarAparelho(est, id).aparelhos.length, 0);
});

test("código de conexão tem 8 caracteres sem 0, O, 1 e I, e a contagem formata mm:ss", () => {
  const cod = E.gerarCodigo();
  assert.match(cod, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(E.formatarContagem(600), "10:00");
  assert.equal(E.formatarContagem(59), "00:59");
  assert.equal(E.formatarContagem(-3), "00:00");
});

test("a tela tem os ganchos que o equipe.js usa e carrega o script", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
  ["aba-equipe", "eqFuncLista", "eqFuncVazio", "eqFuncForm", "eqFuncNome", "eqFuncPin", "eqFuncPinVer",
    "eqApLista", "eqApVazio", "btnEqConectar", "eqEditarOverlay", "eqEditForm", "eqRenomearOverlay",
    "eqRenForm", "eqConectarOverlay", "eqConCodigo", "eqConValidade"].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), "falta #" + id);
  });
  assert.ok(html.includes('<script src="equipe.js" defer></script>'));
  assert.ok(html.includes('data-aba="equipe"'));
});
