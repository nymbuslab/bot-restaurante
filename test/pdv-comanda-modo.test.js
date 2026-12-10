const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// T-03.02 — Modo PDV acrescentando à comanda existente (pedidoModoId).
// Harness: extrai a seção REAL "Modo PDV acrescentando" de public/app.js (estado
// pedidoModo*/funções pedidoModoAtivar/pedidoModoDesativar/pdvTituloModoPedido/
// pedidoLancarDoPdv/abrirComandaNaTela) e a linha de wiring de #pdvCobrar, e executa
// tudo numa vm com stubs (api, $, finalizarVendaPdv).

function itemCarrinho(patch) {
  return Object.assign({ id: 201, qtd: 2, nome: "Pizza", composicao: [], opcionais: [], grupos: [], variacoes: [], observacao: "" }, patch || {});
}

function carregarHarness() {
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

  const iniModo = app.indexOf("/* ---- Modo PDV acrescentando");
  const fimModo = app.indexOf("\n// ---- Wiring do PDV", iniModo);
  assert.ok(iniModo > -1 && fimModo > iniModo, "secao 'Modo PDV acrescentando' nao encontrada em public/app.js");

  const padraoWiring = 'if ($("pdvCobrar")) $("pdvCobrar").addEventListener("click", function ()';
  const iniWiring = app.indexOf(padraoWiring);
  const fimWiring = app.indexOf("});", iniWiring) + "});".length;
  assert.ok(iniWiring > -1 && fimWiring > iniWiring, "wiring de #pdvCobrar nao encontrado em public/app.js");

  const apiCalls = [];
  const navClicks = [];
  const chamadas = { mesaLancar: 0, finalizarVenda: 0 };
  const cobrar = {
    disabled: false, textContent: "", querySelectorAll: () => [],
    addEventListener: (evt, fn) => { if (evt === "click") cobrar._click = fn; },
  };
  const fakeElemento = {
    disabled: false, textContent: "", hidden: false, value: "", innerHTML: "",
    remove() {}, addEventListener() {}, insertBefore() {}, appendChild() {},
    querySelector: () => null, querySelectorAll: () => [],
    classList: { add() {}, remove() {}, toggle() {} }, style: {},
  };

  const ctx = {
    api: async (m, u, b) => { apiCalls.push({ m, u, b }); return { ok: true, json: async () => ({}) }; },
    toast: () => {},
    $: (id) => (id === "pdvCobrar" ? cobrar : fakeElemento),
    document: { querySelector: (sel) => ({ click: () => navClicks.push(sel) }) },
    comandaState: {},
    mesaModoId: null,
    mesaLancarDoPdv: () => { chamadas.mesaLancar++; },
    finalizarVendaPdv: () => { chamadas.finalizarVenda++; },
    pdvCart: [],
    renderPdvCarrinho: () => {},
    pdvLimparBusca: () => {},
    pdvMostrarTipoVenda: () => {},
    pdvOcultarTipoVenda: () => {},
    carregarPedidos: undefined,
    pdvEsc: (s) => String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"),
  };

  vm.runInNewContext(app.slice(iniModo, fimModo), ctx);
  vm.runInNewContext(app.slice(iniWiring, fimWiring), ctx);
  return { ctx, apiCalls, chamadas, cobrar, navClicks };
}

test("T-03.02 com pedidoModoId setado, o clique em #pdvCobrar posta em /api/pedidos/:id/itens e não registra venda normal", async () => {
  const h = carregarHarness();
  h.ctx.pedidoModoId = 42;
  h.ctx.pedidoModoNumero = "7";
  h.ctx.pdvCart = [itemCarrinho()];
  h.cobrar._click();
  await new Promise((r) => setImmediate(r));

  assert.equal(h.apiCalls.length, 1, "exatamente uma chamada de api");
  assert.equal(h.apiCalls[0].m, "POST");
  assert.equal(h.apiCalls[0].u, "/api/pedidos/42/itens");
  const corpo = h.apiCalls[0].b;
  assert.deepEqual(Object.keys(corpo), ["itens"]);
  assert.equal(corpo.itens.length, 1);
  assert.equal(corpo.itens[0].id, 201);
  assert.equal(corpo.itens[0].qtd, 2);
  assert.equal(h.chamadas.finalizarVenda, 0, "finalizarVendaPdv (venda normal) nao pode ser chamada no modo comanda");
  assert.equal(h.chamadas.mesaLancar, 0, "o modo mesa nao pode roubar o clique");
});

test("T-03.02 pedidoLancarDoPdv monta o corpo {itens:[...]} e posta na rota certa", async () => {
  const h = carregarHarness();
  h.ctx.pedidoModoId = 42;
  h.ctx.pedidoModoNumero = "7";
  h.ctx.pdvCart = [
    itemCarrinho(),
    itemCarrinho({ id: 202, qtd: 1, nome: "Refri", observacao: "gelada", variacoes: [{ id: 9, qtd: 1, nome: "Lata" }] }),
  ];
  await h.ctx.pedidoLancarDoPdv();

  assert.equal(h.apiCalls.length, 1);
  assert.equal(h.apiCalls[0].m, "POST");
  assert.equal(h.apiCalls[0].u, "/api/pedidos/42/itens");
  const corpo = h.apiCalls[0].b;
  assert.deepEqual(Object.keys(corpo), ["itens"]);
  assert.equal(corpo.itens.length, 2);
  const linha = corpo.itens[1];
  assert.equal(linha.id, 202);
  assert.equal(linha.qtd, 1);
  assert.deepEqual(linha.variacoes.map((v) => [v.id, v.qtd]), [[9, 1]]);
  assert.equal(linha.observacao, "gelada");
  assert.equal(linha.opcionais.length, 0);
  assert.equal(linha.composicao.length, 0);
  assert.equal(h.chamadas.finalizarVenda, 0);
});

test("T-03.02 na via da Comanda o acréscimo posta em /api/comandas/:id/itens (pdv.operar + caixa)", async () => {
  const h = carregarHarness();
  h.ctx.pedidoModoId = 42;
  h.ctx.pedidoModoNumero = "7";
  h.ctx.pedidoModoViaComanda = true;
  h.ctx.pdvCart = [itemCarrinho()];
  await h.ctx.pedidoLancarDoPdv();

  assert.equal(h.apiCalls.length, 1);
  assert.equal(h.apiCalls[0].m, "POST");
  assert.equal(h.apiCalls[0].u, "/api/comandas/42/itens", "a via da comanda não pode usar a rota de Pedidos (pedidos.editar)");
  assert.deepEqual(Object.keys(h.apiCalls[0].b), ["itens"]);
  assert.ok(!h.navClicks.some((s) => s.includes("data-aba='pedidos'")), "não volta para a aba Pedidos no meio do fluxo");
});

test("T-03.02 na via da Comanda, depois de acrescentar volta para Mesas com a comanda destacada", async () => {
  const h = carregarHarness();
  h.ctx.pedidoModoId = 42;
  h.ctx.pedidoModoNumero = "7";
  h.ctx.pedidoModoViaComanda = true;
  h.ctx.pdvCart = [itemCarrinho()];
  await h.ctx.pedidoLancarDoPdv();

  assert.equal(h.ctx.comandaState.destaqueId, 42, "o card da comanda fica destacado");
  assert.equal(h.ctx.comandaState.abrirAposCarregar, 42, "o detalhe abre quando a lista carregar");
  assert.equal(h.ctx.comandaState.falhaAbertura, undefined, "não antecipa o aviso de falha antes de tentar abrir (carregarComandasAbertas é quem seta, só se a abertura falhar de fato)");
  assert.ok(h.navClicks.some((s) => s.includes("data-aba='mesas'")), "navega para a aba Mesas");
});

test("T-03.02 na via da Comanda, um POST que falha não muda de aba nem destaca nada", async () => {
  const h = carregarHarness();
  h.ctx.api = async (m, u, b) => { h.apiCalls.push({ m, u, b }); return { ok: false, json: async () => ({ erro: "Plano não permite" }) }; };
  h.ctx.pedidoModoId = 42;
  h.ctx.pedidoModoNumero = "7";
  h.ctx.pedidoModoViaComanda = true;
  h.ctx.pdvCart = [itemCarrinho()];
  await h.ctx.pedidoLancarDoPdv();

  assert.equal(h.apiCalls[0].u, "/api/comandas/42/itens");
  assert.equal(h.ctx.comandaState.destaqueId, undefined);
  assert.deepEqual(h.navClicks, []);
  assert.equal(h.ctx.pedidoModoId, 42, "o modo continua ativo para o atendente tentar de novo");
});

test("T-03.02 carrinho vazio não dispara a chamada", async () => {
  const h = carregarHarness();
  h.ctx.pedidoModoId = 42;
  await h.ctx.pedidoLancarDoPdv();
  assert.deepEqual(h.apiCalls, []);
  assert.equal(h.chamadas.finalizarVenda, 0);
});

test("T-03.02 o banner do modo acréscimo mostra a identificação da comanda quando existe", () => {
  const h = carregarHarness();
  const com = h.ctx.pedidoModoBannerSpan("7", "Maria");
  assert.match(com, /#7/, "o número da comanda aparece sempre");
  assert.match(com, / · Maria/, "a identificação aparece depois do número");
  const sem = h.ctx.pedidoModoBannerSpan("7", "");
  assert.match(sem, /#7/);
  assert.doesNotMatch(sem, / · /, "sem identificação não aparece o separador solto");
});

test("T-03.02 a identificação do banner é escapada como o resto da tela", () => {
  const h = carregarHarness();
  const com = h.ctx.pedidoModoBannerSpan("7", '<b>Maria</b>');
  assert.ok(com.includes("&lt;b&gt;Maria&lt;/b&gt;"), "HTML precisa ser escapado");
  assert.ok(!com.includes("<b>"), "não pode injetar tag no banner");
});