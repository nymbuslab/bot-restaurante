// Tela Equipe (padrão elprato), por ora só na tela: lógica pura do equipe.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const E = require("../public/equipe");

test("PIN aceita só números e para em 6", () => {
  assert.equal(E.pinSoDigitos("12a"), "12");
  assert.equal(E.pinSoDigitos(" 1-2.3 4 "), "1234");
  assert.equal(E.pinSoDigitos("12345678"), "123456");
  assert.equal(E.pinSoDigitos(null), "");
});

test("adicionar vazio cobra nome e PIN", () => {
  assert.deepEqual(E.validarFuncionario({ nome: "  ", pin: "" }), {
    nome: "Informe o nome.",
    pin: "O PIN tem 6 números.",
  });
});

// PIN de exatamente 6 dígitos (D-01, docs/equipe.md).
test("PIN só passa com exatamente 6 dígitos", () => {
  ["1", "123", "1234", "12345", "1234567", "12345a", "abcdef"].forEach((pin) => {
    assert.equal(E.validarFuncionario({ nome: "Ana", pin }).pin, "O PIN tem 6 números.", "aceitou " + pin);
  });
  assert.equal(E.validarFuncionario({ nome: "Ana", pin: "123456" }).pin, undefined);
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "123456" }), {});
  assert.equal(E.PIN_MIN, 6);
  assert.equal(E.PIN_MAX, 6);
});

test("carregado por vm como no admin.html, o formulário recusa PIN de 4 números", () => {
  const janela = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "public", "equipe.js"), "utf8"), { window: janela });
  const N = janela.Equipe;
  assert.ok(N, "window.Equipe existe");
  assert.equal(N.validarFuncionario({ nome: "Ana", pin: "1234" }).pin, "O PIN tem 6 números.");
  assert.deepEqual(Object.keys(N.validarFuncionario({ nome: "Ana", pin: "123456" })), []);
});

test("nome repetido é recusado, sem diferenciar maiúscula, exceto o próprio na edição", () => {
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "Ana", pin: "123456" });
  const id = est.funcionarios[0].id;
  assert.equal(E.validarFuncionario({ nome: "ana", pin: "999999" }, { lista: est.funcionarios }).nome, "Já tem um funcionário com esse nome.");
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "" }, { lista: est.funcionarios, ignorarId: id, pinOpcional: true }), {});
});

test("na edição o PIN vazio mantém o atual e o preenchido troca", () => {
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "Ana", pin: "123456" });
  const id = est.funcionarios[0].id;
  est = E.editarFuncionario(est, id, { nome: "  Ana   Paula ", pin: "" });
  assert.equal(est.funcionarios[0].nome, "Ana Paula");
  assert.equal(est.funcionarios[0].pin, "123456");
  est = E.editarFuncionario(est, id, { nome: "Ana Paula", pin: "876543" });
  assert.equal(est.funcionarios[0].pin, "876543");
});

test("adicionar entra ativo, a chave alterna e excluir tira da lista sem mexer no estado anterior", () => {
  const inicial = E.novoEstado();
  const com = E.adicionarFuncionario(inicial, { nome: "Bruno", pin: "432100" });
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
  let est = E.adicionarFuncionario(E.novoEstado(), { nome: "A", pin: "111111" });
  est = E.excluirFuncionario(est, est.funcionarios[0].id);
  est = E.adicionarFuncionario(est, { nome: "B", pin: "222222" });
  est = E.adicionarFuncionario(est, { nome: "C", pin: "333333" });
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
