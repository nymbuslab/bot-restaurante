const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

function trecho(inicioTxt, fimTxt) {
  const inicio = app.indexOf(inicioTxt);
  const fim = app.indexOf(fimTxt, inicio);
  assert.ok(inicio > -1 && fim > inicio, "trecho nao encontrado: " + inicioTxt);
  return app.slice(inicio, fim);
}

function elementoFalso() {
  return {
    value: "0,00", textContent: "", disabled: false,
    classList: { add() {}, remove() {} },
    addEventListener() {}, focus() {}, setAttribute() {},
  };
}

// Renderiza o modal de fechamento com um DOM mínimo e devolve o HTML do overlay.
function renderizarFechamento(data) {
  let overlay = null;
  const ctx = {
    ehFormaDinheiro: (f) => String(f || "").toLowerCase() === "dinheiro",
    escapar: (s) => String(s == null ? "" : s),
    fmtBRn: (n) => (Number(n) || 0).toFixed(2).replace(".", ","),
    SVG_OPERADOR: "",
    window: {},
    toast() {}, confirmar: async () => false, fecharCaixaFinal: async () => null,
    irParaPedidosAReceber() {}, carregarCaixa() {}, verRelatorio() {},
    $: () => elementoFalso(),
    document: {
      activeElement: null,
      getElementById: () => null,
      createElement: () => (overlay = { ...elementoFalso(), innerHTML: "", querySelectorAll: () => [] }),
      body: { appendChild() {} },
      addEventListener() {}, removeEventListener() {},
      querySelector: () => null,
    },
  };
  vm.runInNewContext(trecho("function renderFechamentoCaixa", "\n// Visualização read-only"), ctx);
  ctx.renderFechamentoCaixa(data);
  return overlay.innerHTML;
}

const base = { resumo: {}, formasPagamento: ["Dinheiro"], caixa: { operador: "Ana" } };

test("pedido antigo a receber trava o botao de fechar, como o servidor", () => {
  const html = renderizarFechamento({
    ...base,
    pedidosAReceberAntigos: { quantidade: 1, total: 6, maisAntigoEm: "2026-07-10T12:00:00Z" },
  });
  assert.match(html, /id="fcFechar" disabled/);
  assert.match(html, /1 pedido antigo a receber/);
  assert.match(html, /antes de fechar o caixa/);
  assert.doesNotMatch(html, /pode fechar/);
});

test("sem pendencia nenhuma o botao de fechar fica liberado", () => {
  const html = renderizarFechamento({ ...base });
  assert.match(html, /<button id="fcFechar">/);
});

test("erro do servidor ao fechar aparece como erro, nao como sucesso", async () => {
  const avisos = [];
  const ctx = {
    api: async () => ({ ok: false, json: async () => ({ erro: "Há 1 pedido(s) com pagamento a receber." }) }),
    toast: (msg, tipo) => avisos.push([msg, tipo]),
  };
  const ini = app.indexOf("async function fecharCaixaFinal");
  vm.runInNewContext(app.slice(ini, app.indexOf("\n}", ini) + 2), ctx);
  const res = await ctx.fecharCaixaFinal({ Dinheiro: 0 });
  assert.equal(res, null);
  assert.deepEqual(avisos, [["Há 1 pedido(s) com pagamento a receber.", "erro"]]);
});
