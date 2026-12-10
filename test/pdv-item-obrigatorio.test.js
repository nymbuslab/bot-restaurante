const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const Grupos = require("../public/grupos");

const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const inicio = app.indexOf("function pdvItemRecalc");
const fim = app.indexOf("\n// Leva o operador", inicio);
assert.ok(inicio > -1 && fim > inicio, "pdvItemRecalc nao encontrado");

const guarnicoes = [{ id: "g1", nome: "Guarnições", tipo: "composicao", obrigatorio: true, min: 2, max: 2,
  opcoes: [{ id: "o1", nome: "Arroz", preco: 0 }, { id: "o2", nome: "Feijão", preco: 0 }] }];

// Roda o recálculo do modal do item com as escolhas dadas e devolve o botão.
function recalcular(escolhas, rotulo = "Adicionar") {
  const classes = new Set();
  const btn = { dataset: { rotulo }, classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  const txt = { textContent: rotulo };
  const tot = { textContent: "" };
  const ctx = {
    window: { Grupos },
    pdvItemCtx: { bib: guarnicoes, vars: [] },
    pdvMoney: (n) => "R$ " + n.toFixed(2),
    _pdvLerModalItem: () => ({ item: { preco: 15 }, qtd: 1, grupos: escolhas, variacoes: [] }),
    $: (id) => ({ pdvMadd: btn, pdvMaddTxt: txt, pdvMtot: tot })[id],
  };
  vm.runInNewContext(app.slice(inicio, fim), ctx);
  ctx.pdvItemRecalc();
  return { texto: txt.textContent, pendente: classes.has("pendente"), total: tot.textContent };
}

test("com obrigatorio pendente o botao diz o que falta", () => {
  const r = recalcular([{ grupo: "g1", opcoes: ["o1"] }]);
  assert.equal(r.texto, "Escolha os obrigatórios");
  assert.equal(r.pendente, true);
  assert.equal(r.total, "R$ 15.00");
});

test("com tudo escolhido o botao volta ao rotulo da acao", () => {
  assert.deepEqual(recalcular([{ grupo: "g1", opcoes: ["o1", "o2"] }]).texto, "Adicionar");
  assert.equal(recalcular([{ grupo: "g1", opcoes: ["o1", "o2"] }], "Salvar").texto, "Salvar");
  assert.equal(recalcular([{ grupo: "g1", opcoes: ["o1", "o2"] }]).pendente, false);
});
