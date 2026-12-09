// Custo da entrada avulsa: preço da embalagem, custo médio ponderado (D-P1-01),
// precisão (D-P1-02) e o caminho até o banco (ajustarEstoqueTx + trilha).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const Estoque = require("../public/estoque");
const Variacoes = require("../public/variacoes");
const store = require("../src/store");
const cardapioWeb = require("../src/cardapio-web");

// ---- calcularEntrada -------------------------------------------------------

test("calcularEntrada: exemplo da D-P1-01 (10 kg a R$ 5 + 4 × 5 kg por R$ 120) dá 30 kg a 5,666667", () => {
  const r = Estoque.calcularEntrada({ unidade: "kg", saldoAnterior: 10, custoAnterior: 5, quantidade: 4, porEmbalagem: 5, precoEmbalagem: 30 });
  assert.equal(r.entram, 20, "4 × 5 kg = 20 kg no estoque");
  assert.equal(r.saldoDepois, 30);
  assert.equal(r.totalPago, 120);
  assert.equal(r.custoEntrada, 6);
  assert.equal(r.custoDepois, 5.666667, "seis casas, sem arredondar antes");
  assert.equal(r.regra, "media");
});

test("calcularEntrada: saldo zero, o custo passa a ser o da entrada (D-P1-01 caso 3)", () => {
  const r = Estoque.calcularEntrada({ unidade: "kg", saldoAnterior: 0, custoAnterior: 9, quantidade: 1, porEmbalagem: 20, precoEmbalagem: 120 });
  assert.equal(r.custoDepois, 6);
  assert.equal(r.regra, "zerado");
});

test("calcularEntrada: saldo negativo não contamina o lote novo (D-P1-01 caso 4)", () => {
  const r = Estoque.calcularEntrada({ unidade: "kg", saldoAnterior: -3, custoAnterior: 50, quantidade: 1, porEmbalagem: 20, precoEmbalagem: 120 });
  assert.equal(r.saldoDepois, 17);
  assert.equal(r.custoDepois, 6);
});

test("calcularEntrada: fardo de 12 por R$ 39,90 tem custo 3,325, exibido como R$ 3,33", () => {
  const r = Estoque.calcularEntrada({ saldoAnterior: 0, quantidade: 1, porEmbalagem: 12, precoEmbalagem: 39.9 });
  assert.equal(r.entram, 12);
  assert.equal(r.custoEntrada, 3.325);
  assert.equal(Estoque.arredondar2(r.custoEntrada), 3.33, "3,325 não pode virar 3,32 pelo binário");
});

test("calcularEntrada: média com 17 un a R$ 3,17 + 12 por R$ 39,90", () => {
  const r = Estoque.calcularEntrada({ saldoAnterior: 17, custoAnterior: 3.17, quantidade: 1, porEmbalagem: 12, precoEmbalagem: 39.9 });
  assert.equal(r.saldoDepois, 29);
  assert.equal(r.custoDepois, Math.round(((17 * 3.17 + 39.9) / 29) * 1e6) / 1e6);
});

test("calcularEntrada: sem preço, soma ao saldo e mantém o custo", () => {
  const r = Estoque.calcularEntrada({ saldoAnterior: 5, custoAnterior: 2.5, quantidade: 2, porEmbalagem: 6, precoEmbalagem: 0 });
  assert.equal(r.entram, 12);
  assert.equal(r.totalPago, null);
  assert.equal(r.custoEntrada, null);
  assert.equal(r.custoDepois, 2.5);
  assert.equal(r.regra, "sem-preco");
});

test("calcularEntrada: total pago é quantidade × preço da embalagem, em centavos", () => {
  const r = Estoque.calcularEntrada({ saldoAnterior: 0, quantidade: 3, porEmbalagem: 1, precoEmbalagem: 19.99 });
  assert.equal(r.totalPago, 59.97);
});

test("calcularEntrada: produto por kg aceita 0,001 sem virar zero (D-P1-02)", () => {
  const r = Estoque.calcularEntrada({ unidade: "kg", saldoAnterior: 0, quantidade: 1, porEmbalagem: 0.001, precoEmbalagem: 0.05 });
  assert.equal(r.entram, 0.001);
  assert.equal(r.custoEntrada, 50);
});

test("calcularEntrada: estoque positivo sem custo conhecido assume o custo da entrada", () => {
  const r = Estoque.calcularEntrada({ saldoAnterior: 8, custoAnterior: null, quantidade: 1, porEmbalagem: 10, precoEmbalagem: 25 });
  assert.equal(r.custoDepois, 2.5);
  assert.equal(r.regra, "sem-custo-anterior");
});

// ---- aplicarAjuste com custo ----------------------------------------------

const cardapioBase = () => ({
  categorias: [{ nome: "Bebidas", itens: [
    { id: "i1", nome: "Água", estoque: 4, precoCusto: 1.2 },
    { id: "i2", nome: "Refri", variacoes: [
      { id: "v1", nome: "Coca", preco: 7, estoque: 17, precoCusto: 3.17 },
      { id: "v2", nome: "Guaraná", preco: 6, estoque: 2 },
    ] },
  ] }],
});

test("aplicarAjuste: com `custo` grava o precoCusto da variação junto com o saldo", () => {
  const r = Estoque.aplicarAjuste(cardapioBase(), { itemId: "i2", variacaoId: "v1", delta: 12, custo: 3.234138 });
  const v = r.cardapio.categorias[0].itens[1].variacoes[0];
  assert.equal(v.estoque, 29);
  assert.equal(v.precoCusto, 3.234138);
  assert.equal(r.cardapio.categorias[0].itens[1].variacoes[1].precoCusto, undefined, "a outra opção não muda");
});

test("aplicarAjuste: sem `custo` o precoCusto do alvo fica intacto", () => {
  const r = Estoque.aplicarAjuste(cardapioBase(), { itemId: "i1", delta: 2 });
  assert.equal(r.cardapio.categorias[0].itens[0].precoCusto, 1.2);
  assert.equal(r.cardapio.categorias[0].itens[0].estoque, 6);
});

test("linhasDeEstoque e acharSaldo trazem o custo do item e da variação", () => {
  const linhas = Estoque.linhasDeEstoque(cardapioBase());
  assert.equal(linhas.find((l) => l.itemId === "i1").custo, 1.2);
  assert.equal(linhas.find((l) => l.variacaoId === "v1").custo, 3.17);
  assert.equal(linhas.find((l) => l.variacaoId === "v2").custo, null);
  assert.equal(Estoque.acharSaldo(cardapioBase(), "i2", "v1").custo, 3.17);
});

// ---- Editor x entrada: o custo do banco vence quando o editor não mexeu ----

test("preservarSaldos: sem _custoEditado, o custo volta do banco (item e variação)", () => {
  const banco = cardapioBase();
  banco.categorias[0].itens[0].precoCusto = 1.333333;               // entrada recalculou
  banco.categorias[0].itens[1].variacoes[0].precoCusto = 3.234138;
  const editor = cardapioBase();                                     // cópia velha do navegador
  const final = Estoque.preservarSaldos(banco, editor);
  assert.equal(final.categorias[0].itens[0].precoCusto, 1.333333);
  assert.equal(final.categorias[0].itens[1].variacoes[0].precoCusto, 3.234138);
});

test("preservarSaldos: com _custoEditado vale o custo digitado, e a marca não é gravada", () => {
  const banco = cardapioBase();
  banco.categorias[0].itens[1].variacoes[0].precoCusto = 3.234138;
  const editor = cardapioBase();
  editor.categorias[0].itens[1].variacoes[0].precoCusto = 4;
  editor.categorias[0].itens[1][Estoque.MARCA_CUSTO] = true;
  const final = Estoque.preservarSaldos(banco, editor);
  assert.equal(final.categorias[0].itens[1].variacoes[0].precoCusto, 4);
  assert.equal(final.categorias[0].itens[1][Estoque.MARCA_CUSTO], undefined);
});

test("preservarSaldos: variação nova fica com o custo digitado mesmo sem marca", () => {
  const editor = cardapioBase();
  editor.categorias[0].itens[1].variacoes.push({ id: "v3", nome: "Zero", preco: 7, precoCusto: 3 });
  const final = Estoque.preservarSaldos(cardapioBase(), editor);
  assert.equal(final.categorias[0].itens[1].variacoes[2].precoCusto, 3);
});

test("custoMudou: compara em centavos (3,166667 no banco e 3,17 no campo não é mudança)", () => {
  const antes = { id: "x", precoCusto: 3.166667, variacoes: [{ id: "v1", precoCusto: 2.123456 }] };
  assert.equal(Estoque.custoMudou(antes, { id: "x", precoCusto: 3.17, variacoes: [{ id: "v1", precoCusto: 2.12 }] }), false);
  assert.equal(Estoque.custoMudou(antes, { id: "x", precoCusto: 3.5, variacoes: [{ id: "v1", precoCusto: 2.12 }] }), true);
  assert.equal(Estoque.custoMudou(antes, { id: "x", precoCusto: 3.17, variacoes: [{ id: "v1", precoCusto: 2.5 }] }), true);
  assert.equal(Estoque.custoMudou(antes, { id: "x", variacoes: [{ id: "v1", precoCusto: 2.12 }] }), true, "apagar o custo é mudança");
});

// ---- Variações e projeção pública -----------------------------------------

test("normalizarVariacoes preserva o precoCusto positivo e descarta zero", () => {
  const vs = Variacoes.normalizarVariacoes([
    { id: "a", nome: "A", preco: 5, precoCusto: "2,5" },
    { id: "b", nome: "B", preco: 5, precoCusto: 0 },
  ]);
  assert.equal(vs[0].precoCusto, 2.5);
  assert.equal("precoCusto" in vs[1], false);
});

test("cardápio público nunca devolve precoCusto (item e variação)", () => {
  const c = cardapioBase();
  c.categorias[0].itens.forEach((it) => { it.disponivel = true; it.preco = 5; });
  const json = JSON.stringify(cardapioWeb.projetarCardapio(c));
  assert.equal(/precoCusto/.test(json), false);
  assert.equal(/3\.17|1\.2\b/.test(json), false, "nenhum valor de custo vaza");
});

// ---- ajustarEstoqueTx: custo gravado na mesma transação --------------------

function fakeClient(cardapio) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (/SELECT id, cardapio/i.test(sql)) return { rows: [{ id: "emp-uuid", cardapio }] };
      if (/INSERT INTO estoque_movimentos/i.test(sql)) return { rows: [{ id: 1 }] };
      return { rows: [] };
    },
  };
}

test("ajustarEstoqueTx entrada com preço: grava saldo, custo médio e as colunas de custo", async () => {
  const c = fakeClient(cardapioBase());
  const r = await store.ajustarEstoqueTx(c, "/x/slug-custo", {
    itemId: "i2", variacaoId: "v1", tipo: "entrada", quantidade: 1, porEmbalagem: 12, precoEmbalagem: 39.9,
  });
  const esperado = Math.round(((17 * 3.17 + 39.9) / 29) * 1e6) / 1e6;
  const upd = c.calls.find((q) => /UPDATE empresas SET cardapio/i.test(q.sql));
  const gravado = JSON.parse(upd.params[0]).categorias[0].itens[1].variacoes[0];
  assert.equal(gravado.estoque, 29);
  assert.equal(gravado.precoCusto, esperado);
  const ins = c.calls.find((q) => /INSERT INTO estoque_movimentos/i.test(q.sql));
  assert.match(ins.sql, /total_pago, custo_unitario, custo_anterior, custo_depois/);
  assert.equal(ins.params[3], "entrada");
  assert.equal(ins.params[4], 12);
  assert.equal(ins.params[12], 12, "unidades na embalagem");
  assert.equal(ins.params[13], 39.9, "total pago");
  assert.equal(ins.params[14], 3.325, "custo da entrada");
  assert.equal(ins.params[15], 3.17, "custo anterior");
  assert.equal(ins.params[16], esperado, "custo depois");
  assert.equal(r.movimento.custoDepois, esperado);
});

test("ajustarEstoqueTx entrada sem preço: soma 2 × 6 e não mexe no custo", async () => {
  const c = fakeClient(cardapioBase());
  await store.ajustarEstoqueTx(c, "/x/slug-custo", { itemId: "i1", tipo: "entrada", quantidade: 2, porEmbalagem: 6 });
  const gravado = JSON.parse(c.calls.find((q) => /UPDATE empresas/i.test(q.sql)).params[0]).categorias[0].itens[0];
  assert.equal(gravado.estoque, 16);
  assert.equal(gravado.precoCusto, 1.2);
  const ins = c.calls.find((q) => /INSERT INTO estoque_movimentos/i.test(q.sql));
  assert.equal(ins.params[13], null, "sem total pago");
  assert.equal(ins.params[16], null, "sem custo depois");
});

test("ajustarEstoqueTx entrada no formato antigo (sem embalagem) continua somando a quantidade", async () => {
  const c = fakeClient(cardapioBase());
  await store.ajustarEstoqueTx(c, "/x/slug-custo", { itemId: "i1", tipo: "entrada", quantidade: 3 });
  const gravado = JSON.parse(c.calls.find((q) => /UPDATE empresas/i.test(q.sql)).params[0]).categorias[0].itens[0];
  assert.equal(gravado.estoque, 7);
});

test("ajustarEstoqueTx perda não toca no custo nem preenche as colunas de custo", async () => {
  const c = fakeClient(cardapioBase());
  await store.ajustarEstoqueTx(c, "/x/slug-custo", { itemId: "i1", tipo: "perda", quantidade: 1, obs: "Quebrou" });
  const gravado = JSON.parse(c.calls.find((q) => /UPDATE empresas/i.test(q.sql)).params[0]).categorias[0].itens[0];
  assert.equal(gravado.precoCusto, 1.2);
  const ins = c.calls.find((q) => /INSERT INTO estoque_movimentos/i.test(q.sql));
  assert.deepEqual(ins.params.slice(12), [null, null, null, null, null]);
  assert.equal(ins.params[10], "Quebrou");
});
