// Entrada de estoque com preço e custo médio, contra Postgres REAL (.env.test).
// Cobre a rota POST /api/estoque/movimentos com embalagem e preço, o custo que
// fica no cardápio, as colunas novas da trilha, a aba "Entradas e custo"
// (comCusto=1), a projeção pública sem custo e o isolamento entre empresas.
require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

const ITEM = 501;      // produto simples, por unidade
const REFRI = 502;     // produto com variações
const KG = 503;        // produto por quilo

let loja;
let outra;

function cardapio() {
  return {
    categorias: [{ nome: "Bebidas", ativo: true, itens: [
      { id: ITEM, nome: "Agua", preco: 5, disponivel: true, estoque: 17, precoCusto: 3.17 },
      { id: REFRI, nome: "Refri", preco: 0, disponivel: true, variacoes: [
        { id: "coca", nome: "Coca", preco: 7, estoque: 0 },
        { id: "guar", nome: "Guarana", preco: 6, estoque: 4, precoCusto: 2.8 },
      ] },
      { id: KG, nome: "Picanha", preco: 90, disponivel: true, unidade: "kg", estoque: 10, precoCusto: 5 },
    ] }],
    grupos: [],
  };
}

async function itemDoBanco(emp, id) {
  const r = await db.query("SELECT cardapio FROM empresas WHERE slug = $1", [emp.slug]);
  return r.rows[0].cardapio.categorias[0].itens.find((i) => String(i.id) === String(id));
}

before(async () => {
  loja = await tenant.criarEmpresa("entrada-custo", { plano: "completo" });
  outra = await tenant.criarEmpresa("entrada-custo-outra", { plano: "completo" });
  await tenant.prepararLoja(loja, { cardapio: cardapio() });
  await tenant.prepararLoja(outra, { cardapio: cardapio() });
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("entrada com preço: 1 fardo de 12 por R$ 39,90 sobre 17 un a R$ 3,17 grava saldo, custo médio e trilha", async () => {
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(ITEM), tipo: "entrada", quantidade: 1, porEmbalagem: 12, precoEmbalagem: 39.9 },
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const esperado = Math.round(((17 * 3.17 + 39.9) / 29) * 1e6) / 1e6;
  assert.equal(r.corpo.quantidade, 29);
  assert.equal(r.corpo.custo, esperado);

  const item = await itemDoBanco(loja, ITEM);
  assert.equal(item.estoque, 29, "saldo no cardápio");
  assert.equal(item.precoCusto, esperado, "custo médio no cardápio, 6 casas");

  const mov = await db.query(
    `SELECT tipo, quantidade, saldo_depois, embalagem_unidades, total_pago, custo_unitario, custo_anterior, custo_depois
       FROM estoque_movimentos m JOIN empresas e ON e.id = m.empresa_id
      WHERE e.slug = $1 AND m.item_id = $2 ORDER BY m.id DESC LIMIT 1`,
    [loja.slug, String(ITEM)]
  );
  const m = mov.rows[0];
  assert.equal(m.tipo, "entrada");
  assert.equal(Number(m.quantidade), 12);
  assert.equal(Number(m.saldo_depois), 29);
  assert.equal(Number(m.embalagem_unidades), 12);
  assert.equal(m.total_pago, "39.90", "numeric(12,2)");
  assert.equal(m.custo_unitario, "3.325000", "numeric(14,6), sem arredondar para 3,33");
  assert.equal(Number(m.custo_anterior), 3.17);
  assert.equal(Number(m.custo_depois), esperado);
});

test("entrada em variação com estoque zerado: o custo passa a ser o da entrada", async () => {
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(REFRI), variacaoId: "coca", tipo: "entrada", quantidade: 2, porEmbalagem: 6, precoEmbalagem: 18 },
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.quantidade, 12);
  assert.equal(r.corpo.custo, 3, "36 ÷ 12");
  const item = await itemDoBanco(loja, REFRI);
  const coca = item.variacoes.find((v) => v.id === "coca");
  const guar = item.variacoes.find((v) => v.id === "guar");
  assert.equal(coca.estoque, 12);
  assert.equal(coca.precoCusto, 3);
  assert.equal(guar.precoCusto, 2.8, "a outra opção não muda");
});

test("entrada sem preço soma ao saldo e mantém o custo, sem total na trilha", async () => {
  const antes = await itemDoBanco(loja, ITEM);
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(ITEM), tipo: "entrada", quantidade: 1, porEmbalagem: 6 },
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const item = await itemDoBanco(loja, ITEM);
  assert.equal(item.estoque, antes.estoque + 6);
  assert.equal(item.precoCusto, antes.precoCusto);
});

test("produto por kg: 0,001 kg entra sem virar zero", async () => {
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(KG), tipo: "entrada", quantidade: 1, porEmbalagem: "0,001", precoEmbalagem: 0.05 },
  });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.quantidade, 10.001);
  const item = await itemDoBanco(loja, KG);
  assert.equal(item.estoque, 10.001);
});

test("unidades na embalagem zero é recusado e nada muda", async () => {
  const antes = await itemDoBanco(loja, ITEM);
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(ITEM), tipo: "entrada", quantidade: 1, porEmbalagem: 0, precoEmbalagem: 10 },
  });
  assert.equal(r.status, 400);
  const depois = await itemDoBanco(loja, ITEM);
  assert.equal(depois.estoque, antes.estoque);
  assert.equal(depois.precoCusto, antes.precoCusto);
});

test("perda guarda o motivo e não mexe no custo", async () => {
  const antes = await itemDoBanco(loja, ITEM);
  const r = await app.pedir("/api/estoque/movimentos", {
    token: loja.token,
    corpo: { itemId: String(ITEM), tipo: "perda", quantidade: 1, obs: "Garrafa quebrou" },
  });
  assert.equal(r.status, 200);
  const item = await itemDoBanco(loja, ITEM);
  assert.equal(item.estoque, antes.estoque - 1);
  assert.equal(item.precoCusto, antes.precoCusto);
  const lista = await app.pedir("/api/estoque/movimentos?itemId=" + ITEM + "&tipo=perda", { token: loja.token });
  assert.equal(lista.corpo.movimentos[0].obs, "Garrafa quebrou");
  assert.ok(lista.corpo.movimentos.every((m) => m.tipo === "perda"), "filtro por tipo");
});

test("extrato com comCusto=1 traz só entradas com preço, com as colunas de custo", async () => {
  const r = await app.pedir("/api/estoque/movimentos?itemId=" + ITEM + "&comCusto=1", { token: loja.token });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.movimentos.length, 1, "a entrada sem preço e a perda ficam de fora");
  const m = r.corpo.movimentos[0];
  assert.equal(m.totalPago, 39.9);
  assert.equal(m.custoUnitario, 3.325);
  assert.equal(m.custoAnterior, 3.17);
  assert.equal(m.embalagemUnidades, 12);
});

test("GET /api/estoque devolve o custo de cada saldo", async () => {
  const r = await app.pedir("/api/estoque", { token: loja.token });
  assert.equal(r.status, 200);
  const coca = r.corpo.linhas.find((l) => l.variacaoId === "coca");
  assert.equal(coca.custo, 3);
});

test("cardápio público não expõe o custo", async () => {
  const r = await app.pedir("/api/c/" + loja.slug);
  assert.equal(r.status, 200);
  assert.equal(/precoCusto/.test(r.texto), false);
});

test("salvar o cardápio pelo editor sem mexer no custo não desfaz o custo da entrada", async () => {
  // O editor carregou o cardápio ANTES da entrada: custo 3,17 e a Coca sem custo.
  const velho = cardapio();
  const r = await app.pedir("/api/cardapio", { token: loja.token, metodo: "PUT", corpo: velho });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const item = await itemDoBanco(loja, ITEM);
  const esperado = Math.round(((17 * 3.17 + 39.9) / 29) * 1e6) / 1e6;
  assert.equal(item.precoCusto, esperado, "custo do banco preservado");
  const coca = (await itemDoBanco(loja, REFRI)).variacoes.find((v) => v.id === "coca");
  assert.equal(coca.precoCusto, 3);
});

test("salvar com _custoEditado grava o custo digitado no editor", async () => {
  const novo = cardapio();
  novo.categorias[0].itens[1].variacoes[0].precoCusto = 4.5;
  novo.categorias[0].itens[1]._custoEditado = true;
  const r = await app.pedir("/api/cardapio", { token: loja.token, metodo: "PUT", corpo: novo });
  assert.equal(r.status, 200);
  const item = await itemDoBanco(loja, REFRI);
  assert.equal(item.variacoes.find((v) => v.id === "coca").precoCusto, 4.5);
  assert.equal(item._custoEditado, undefined, "a marca não é gravada");
});

test("isolamento: uma empresa não lança nem lê o extrato de custo da outra", async () => {
  const antes = await itemDoBanco(outra, ITEM);
  // O token da loja só enxerga o tenant da sessão: o mesmo itemId mexe no cardápio DELA.
  const lista = await app.pedir("/api/estoque/movimentos?itemId=" + ITEM + "&comCusto=1", { token: outra.token });
  assert.equal(lista.status, 200);
  assert.equal(lista.corpo.movimentos.length, 0, "a outra empresa não vê as entradas da loja");
  const depois = await itemDoBanco(outra, ITEM);
  assert.equal(depois.precoCusto, antes.precoCusto);
  assert.equal(depois.estoque, antes.estoque);
});

test("sem login a rota recusa", async () => {
  const r = await app.pedir("/api/estoque/movimentos", {
    corpo: { itemId: String(ITEM), tipo: "entrada", quantidade: 1, porEmbalagem: 1, precoEmbalagem: 1 },
  });
  assert.equal(r.status, 401);
});

test("plano Essencial não lança entrada (Controle de estoque é do Completo)", async () => {
  const essencial = await tenant.criarEmpresa("entrada-custo-essencial");
  await tenant.prepararLoja(essencial, { cardapio: cardapio() });
  const r = await app.pedir("/api/estoque/movimentos", {
    token: essencial.token,
    corpo: { itemId: String(ITEM), tipo: "entrada", quantidade: 1, porEmbalagem: 12, precoEmbalagem: 39.9 },
  });
  assert.equal(r.status, 403);
  const item = await itemDoBanco(essencial, ITEM);
  assert.equal(item.estoque, 17);
});
