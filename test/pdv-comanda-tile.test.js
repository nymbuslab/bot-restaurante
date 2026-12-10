const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Fechamento da venda no próprio carrinho do PDV (padrão elprato, protótipo aprovado em
// 2026-12-09, design/canvas/pdv-elprato). Substitui o modal "Finalizar venda": o tipo de
// venda (Balcão/Entrega/Comanda) fica em tiles e o bloco de pagamento muda conforme o
// tipo. Harness: extrai do public/app.js REAL a seção do fechamento e a de envio
// (finalizarVendaPdv) e executa numa vm com stubs para o resto do painel.
function carregar(estado) {
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  const ini = app.indexOf("// ---- Fechamento da venda no próprio carrinho");
  const fim = app.indexOf("\n// ---- Venda A Prazo (modal", ini);
  const iniEnvio = app.indexOf("// Volta o PDV ao estado de venda nova");
  const fimEnvio = app.indexOf("\n/* ---- Modo PDV acrescentando", iniEnvio);
  assert.ok(ini > -1 && fim > ini, "seção do fechamento não encontrada em public/app.js");
  assert.ok(iniEnvio > -1 && fimEnvio > iniEnvio, "finalizarVendaPdv não encontrada em public/app.js");

  const box = { innerHTML: "", hidden: true, querySelector: () => null, querySelectorAll: () => [] };
  const cobrar = { textContent: "", disabled: false, focus() {} };
  const elemento = () => ({ textContent: "", value: "", hidden: false, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, focus() {}, querySelectorAll: () => [] });
  const elementos = { pdvCheckout: box, pdvCobrar: cobrar };
  const chamadas = { api: [], toasts: [], abrirEntrega: 0, abrirPrazo: 0 };
  const ctx = vm.createContext({
    window: {
      Pagamentos: { ehDinheiro: (f) => String(f || "").toLowerCase() === "dinheiro" },
      ContasReceber: {
        formasVenda: (lista) => [...lista, "A Prazo"],
        dadosPrazo: (id, pg) => (pg.some((p) => p.forma === "A Prazo") ? { clienteId: 7 } : undefined),
        reiniciarPrazo() {},
      },
    },
    $: (id) => elementos[id] || (elementos[id] = elemento()),
    CSS: { escape: (s) => s },
    document: { querySelector: () => null },
    Dinheiro: { mascarar() {}, setValor() {}, valor: () => 0 },
    pdvMoney: (n) => "R$ " + (Number(n) || 0).toFixed(2).replace(".", ","),
    pdvEsc: (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    cliFmtTelefone: (t) => t,
    cliMascaraDocumento: (v) => v,
    ICO_LIXEIRA: "<svg></svg>",
    mesaModoId: null,
    pedidoModoId: null,
    pdvFormasPg: ["Dinheiro", "PIX", "Crédito"],
    pdvCart: [{ id: 1, qtd: 1, nome: "Marmitex", composicao: [], opcionais: [], grupos: [], variacoes: [] }],
    pdvDesconto: null,
    pdvTotalCobrar: () => 42.5,
    pdvFreteValor: () => 0,
    renderPdvCarrinho() {},
    renderPdvProdutos() {},
    abrirComandaNaTela() {},
    abrirPdvEntrega() { chamadas.abrirEntrega++; },
    abrirPdvPrazo() { chamadas.abrirPrazo++; },
    abrirPdvDescModal() {},
    toast: (m, t) => chamadas.toasts.push({ m, t }),
    api: async (metodo, url, corpo) => { chamadas.api.push({ metodo, url, corpo }); return { ok: true, json: async () => ({ pedido: { id: 9, numero: 3 } }) }; },
  });
  vm.runInContext(app.slice(ini, fim), ctx);
  vm.runInContext(app.slice(iniEnvio, fimEnvio), ctx);
  elementos.pdvCarrinho = { classList: { remove() {} } };
  // Estado do PDV (let de topo da seção): atribuído no mesmo contexto.
  for (const [k, v] of Object.entries(estado || {})) {
    vm.runInContext(k + " = " + JSON.stringify(v), ctx);
  }
  return {
    ctx, chamadas, cobrar,
    checkout: () => { vm.runInContext("renderPdvCheckout()", ctx); return box; },
    run: (codigo) => vm.runInContext(codigo, ctx),
  };
}

function botaoTipoAtivo(html, tipo) {
  return new RegExp('<button[^>]*class="ativo"[^>]*data-tipo="' + tipo + '"[^>]*aria-pressed="true"').test(html);
}

test("tipo de venda: tiles Balcão, Entrega e Comanda, sem Retirada no PDV", () => {
  const html = carregar().run("pdvTipoHtml()");
  assert.match(html, /data-tipo="Balcão"/);
  assert.match(html, /data-tipo="Entrega"/);
  assert.match(html, /data-tipo="Comanda"/);
  assert.doesNotMatch(html, /Retirada/, "Retirada não existe no PDV (continua no cardápio web)");
  assert.match(html, /<svg/, "cada tipo tem ícone da biblioteca");
});

test("tipo de venda: só o tile escolhido fica ativo e com aria-pressed", () => {
  const html = carregar({ pdvTipoEntrega: "Comanda" }).run("pdvTipoHtml()");
  assert.ok(botaoTipoAtivo(html, "Comanda"), "o tipo escolhido (Comanda) precisa ficar ativo");
  assert.ok(!botaoTipoAtivo(html, "Balcão"));
  assert.ok(!botaoTipoAtivo(html, "Entrega"));
});

test("Entrega sem endereço abre os dados da entrega no mesmo clique", () => {
  const h = carregar();
  h.run('pdvEscolherTipo("Entrega")');
  assert.equal(h.chamadas.abrirEntrega, 1, "o clique em Entrega precisa abrir o formulário direto");
  assert.equal(h.run("pdvTipoEntrega"), "Entrega");
  assert.equal(h.run("pdvTipoAntesEntrega"), "Balcão", "cancelar o formulário volta para o tipo anterior");
});

test("Entrega com endereço já salvo só troca o tipo, sem reabrir o formulário", () => {
  const h = carregar({ pdvEntrega: { endereco: "Rua A, 1", nome: "Ana" } });
  h.run('pdvEscolherTipo("Entrega")');
  assert.equal(h.chamadas.abrirEntrega, 0);
  assert.equal(h.run("pdvTipoEntrega"), "Entrega");
});

test("Comanda: identificação opcional e nota, sem bloco de pagamento nem CPF", () => {
  const h = carregar({ pdvTipoEntrega: "Comanda" });
  const box = h.checkout();
  assert.equal(box.hidden, false);
  assert.match(box.innerHTML, /id="pdvComandaId"/);
  assert.match(box.innerHTML, /Identificação da comanda \(opcional\)/);
  assert.match(box.innerHTML, /fica aberta em Mesas \/ Comandas/);
  assert.doesNotMatch(box.innerHTML, /data-forma|pdv-formas/, "Comanda não cobra agora: sem formas de pagamento");
  assert.doesNotMatch(box.innerHTML, /pdvCpf/);
  assert.equal(h.run("pdvRotuloCobrar()"), "Abrir comanda");
  assert.equal(h.run("pdvPendenciaVenda()"), null, "Comanda registra sem pagamento");
});

test("Balcão: formas em tiles com A Prazo, CPF e sem identificação de comanda", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão" });
  const html = h.checkout().innerHTML;
  for (const f of ["Dinheiro", "PIX", "Crédito", "A Prazo"]) assert.match(html, new RegExp('data-forma="' + f + '"'));
  assert.match(html, /id="pdvCpf"/);
  assert.match(html, /Dividir pagamento/);
  assert.doesNotMatch(html, /pdvComandaId/);
  assert.equal(h.run("pdvRotuloCobrar()"), "Registrar venda");
  assert.equal(h.run("pdvPendenciaVenda()"), "Escolha a forma de pagamento.", "Balcão não registra sem forma escolhida");
});

test("Balcão em Dinheiro mostra o valor recebido; recebido acima do total vira troco", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão", pdvFormaSel: "Dinheiro", pdvRecebido: 50 });
  assert.match(h.checkout().innerHTML, /Valor recebido \(opcional\)/);
  const reg = h.run("montarPagamentosRegistrados(pdvPagamentosBrutos(), pdvTotalCobrar())");
  assert.deepEqual(JSON.parse(JSON.stringify(reg)), [{ forma: "Dinheiro", valor: 42.5, valorPago: 50, troco: 7.5 }]);
  assert.equal(h.run("pdvPendenciaVenda()"), null);
});

test("Balcão em Dinheiro com recebido menor que o total não registra", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão", pdvFormaSel: "Dinheiro", pdvRecebido: 20 });
  assert.equal(h.run("pdvPendenciaVenda()"), "O valor recebido é menor que o total.");
});

test("dividir pagamento: só registra quando as formas fecham o total", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão", pdvDividir: true, pdvPagamentos: [{ forma: "PIX", valor: 30 }, { forma: "Crédito", valor: 0 }] });
  assert.match(h.checkout().innerHTML, /Pagamento 2/);
  assert.equal(h.run("pdvPendenciaVenda()"), "Falta R$ 12,50 para fechar o total.");
  h.run("pdvPagamentos[1].valor = 12.5");
  assert.equal(h.run("pdvPendenciaVenda()"), null);
  h.run("pdvPagamentos[1].valor = 20");
  assert.equal(h.run("pdvPendenciaVenda()"), "Os pagamentos passam do total. Ajuste os valores.", "sem dinheiro não há troco");
});

test("A Prazo como forma única muda o rótulo do botão", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão", pdvFormaSel: "A Prazo", pdvPrazoInfo: { nome: "Ana", vencimento: "2026-12-20" } });
  assert.equal(h.run("pdvRotuloCobrar()"), "Registrar venda A Prazo");
  assert.match(h.checkout().innerHTML, /Vence em 20\/12\/2026/);
});

test("Entrega pagar agora: cartão do endereço, escolha de quando paga e A Prazo disponível", () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvEntrega: { endereco: "Rua A, 1", nome: "Ana", telefone: "11999990000" } });
  const html = h.checkout().innerHTML;
  assert.match(html, /Rua A, 1/);
  assert.match(html, /id="pdvEntEditar"/);
  assert.match(html, /data-pagar="agora" aria-pressed="true" class="ativo"/);
  assert.match(html, /data-forma="A Prazo"/);
  assert.equal(h.run("pdvRotuloCobrar()"), "Registrar entrega");
  assert.equal(h.run("pdvPagaAgora()"), true);
});

test("Entrega pagar na entrega: sem A Prazo, sem dividir e com troco para em Dinheiro", () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvPagarAgora: false, pdvFormaSel: "Dinheiro", pdvEntrega: { endereco: "Rua A, 1" } });
  const html = h.checkout().innerHTML;
  assert.match(html, /Como vai pagar na entrega/);
  assert.doesNotMatch(html, /data-forma="A Prazo"/, "A Prazo não existe quando o pagamento fica para a entrega");
  assert.doesNotMatch(html, /Dividir pagamento/);
  assert.match(html, /Troco para \(opcional\)/);
  assert.equal(h.run("pdvPendenciaVenda()"), null, "a forma prevista é opcional");
});

test("Entrega sem endereço não registra", () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvFormaSel: "PIX" });
  assert.equal(h.run("pdvPendenciaVenda()"), "Informe os dados da entrega.");
});

test("trocar para pagar na entrega descarta A Prazo e o modo dividir", () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvFormaSel: "A Prazo", pdvDividir: true, pdvPagarAgora: false });
  h.run("pdvAjustarFormaAoTipo()");
  assert.equal(h.run("pdvFormaSel"), null);
  assert.equal(h.run("pdvDividir"), false);
});

test("o fechamento some nos modos Mesa e Acrescentar à Comanda", () => {
  const h = carregar({ pdvTipoEntrega: "Balcão" });
  h.run("mesaModoId = 5");
  assert.equal(h.checkout().hidden, true);
  h.run("mesaModoId = null; pedidoModoId = 8");
  assert.equal(h.checkout().hidden, true);
});

test("envio: Entrega paga agora manda pagarAgora true e os pagamentos", async () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvFormaSel: "PIX", pdvEntrega: { endereco: "Rua A, 1", nome: "Ana", telefone: "11999990000", enderecoCampos: { numero: "1" } } });
  await h.run("finalizarVendaPdv()");
  const venda = h.chamadas.api.find((c) => c.url === "/api/pdv/vender");
  assert.ok(venda, "a venda precisa ser postada");
  assert.equal(venda.corpo.pagarAgora, true);
  assert.equal(venda.corpo.pagamentoPrevisto, "");
  assert.deepEqual(JSON.parse(JSON.stringify(venda.corpo.pagamentos)), [{ forma: "PIX", valor: 42.5, valorPago: 42.5, troco: 0 }]);
  assert.equal(venda.corpo.cliente, "Ana");
  assert.equal(venda.corpo.telefone, "11999990000");
});

test("envio: pagar na entrega manda a forma prevista e o troco, sem pagamentos", async () => {
  const h = carregar({ pdvTipoEntrega: "Entrega", pdvPagarAgora: false, pdvFormaSel: "Dinheiro", pdvTrocoPara: 100, pdvEntrega: { endereco: "Rua A, 1", nome: "Ana" } });
  await h.run("finalizarVendaPdv()");
  const venda = h.chamadas.api.find((c) => c.url === "/api/pdv/vender");
  assert.equal(venda.corpo.pagarAgora, false);
  assert.equal(venda.corpo.pagamentoPrevisto, "Dinheiro");
  assert.equal(venda.corpo.trocoPara, 100);
  assert.deepEqual(JSON.parse(JSON.stringify(venda.corpo.pagamentos)), []);
  assert.equal(venda.corpo.prazo, undefined);
});

test("envio: com pendência não posta nada e avisa o operador", async () => {
  const h = carregar({ pdvTipoEntrega: "Balcão" });
  await h.run("finalizarVendaPdv()");
  assert.equal(h.chamadas.api.length, 0);
  assert.deepEqual(h.chamadas.toasts[0], { m: "Escolha a forma de pagamento.", t: "erro" });
});

test("envio: depois de registrar, o PDV volta para uma venda nova em Balcão", async () => {
  const h = carregar({ pdvTipoEntrega: "Comanda", pdvComandaId: "Mesa 4" });
  await h.run("finalizarVendaPdv()");
  const venda = h.chamadas.api.find((c) => c.url === "/api/pdv/vender");
  assert.equal(venda.corpo.cliente, "Mesa 4");
  assert.equal(venda.corpo.pagarAgora, undefined, "pagarAgora só existe na Entrega");
  assert.equal(h.run("pdvTipoEntrega"), "Balcão");
  assert.equal(h.run("pdvComandaId"), "");
  assert.equal(h.run("pdvCart.length"), 0);
});
