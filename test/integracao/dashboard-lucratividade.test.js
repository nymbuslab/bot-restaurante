require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../../src/db");
const pedidos = require("../../src/pedidos");
const { montarLucratividade } = require("../../src/dashboard-calc");
const tenant = require("./ajuda/tenant");
const app = require("./ajuda/app");

let loja, outra;
const cardapio = (custo) => ({ categorias: [{ nome: "Teste", itens: [
  { id: 101, nome: "A", preco: 10, precoCusto: custo },
  { id: 102, nome: "Sem custo", preco: 10 },
  { id: 103, nome: "B", preco: 10, precoCusto: 4 },
] }], grupos: [] });

before(async () => {
  loja = await tenant.criarEmpresa("lucratividade", { plano: "completo" });
  outra = await tenant.criarEmpresa("lucratividade-outra", { plano: "completo" });
  await tenant.prepararLoja(loja, { cardapio: cardapio(3.5) });
  await tenant.prepararLoja(outra, { cardapio: cardapio(99) });
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

const a = { id: 101, nome: "A", qtd: 1, preco: 10 };
const b = { id: 103, nome: "B", qtd: 1, preco: 10 };
const semCusto = { id: 102, nome: "Sem custo", qtd: 1, preco: 10 };

async function venda(emp, data, dados, cancelada = false) {
  const p = await pedidos.salvarPedido(emp.dir, dados);
  await db.query("UPDATE pedidos SET criado_em=$1, status=$2 WHERE id=$3", [data, cancelada ? "cancelado" : "novo", p.id]);
  return p;
}

async function calcular(emp, inicio, fim) {
  return montarLucratividade(await pedidos.dashboardLucratividadeRaw(emp.dir, inicio, fim));
}

test("rateio reconcilia centavos, exclui frete, cancelados e vendas fora do período ou da empresa", async () => {
  const inicio = "2026-08-01T03:00:00Z";
  const fim = "2026-08-02T03:00:00Z";
  await venda(loja, inicio, { itens: [a, semCusto, b], total: 34.99, desconto: 0.01, taxaEntrega: 5 });
  await venda(loja, inicio, { itens: [a], total: 10 }, true);
  await venda(loja, "2026-08-01T02:59:59Z", { itens: [a], total: 10 });
  await venda(loja, fim, { itens: [a], total: 10 });
  await venda(outra, inicio, { itens: [a], total: 10 });

  const d = await calcular(loja, inicio, fim);
  assert.deepEqual(d, {
    vendas: 29.99, vendasComCusto: 20, vendasSemCusto: 9.99, coberturaCustos: 66.69,
    custoCompleto: false, itensComCusto: 2, itensSemCusto: 1, pedidosSemItens: 0,
    custoConhecido: 7.5, lucroBrutoConhecido: 12.5, margemBrutaConhecida: 62.5,
    custoTotal: null, lucroBruto: null, margemBruta: null,
  });
  const outro = await calcular(outra, inicio, fim);
  assert.equal(outro.custoTotal, 99);
  assert.equal(outro.lucroBruto, -89);
  assert.equal(outro.vendas, 10);
});

test("período completo, cortesia e histórico sem projeção reconciliam a receita", async () => {
  const inicio = "2026-08-03T03:00:00Z";
  const fim = "2026-08-04T03:00:00Z";
  await venda(loja, inicio, { itens: [a, b], total: 18, desconto: 5, taxaEntrega: 3 });
  await venda(loja, inicio, { itens: [a], total: 0, desconto: 10 });

  const d = await calcular(loja, inicio, fim);
  assert.equal(d.vendas, 15);
  assert.equal(d.custoTotal, 11);
  assert.equal(d.lucroBruto, 4);
  assert.equal(d.margemBruta, 26.67);
  assert.equal(d.coberturaCustos, 100);

  await venda(loja, inicio, { itens: [], total: 5 });
  const incompleto = await calcular(loja, inicio, fim);
  assert.equal(incompleto.vendas, 20);
  assert.equal(incompleto.vendasSemCusto, 5);
  assert.equal(incompleto.coberturaCustos, 75);
  assert.equal(incompleto.pedidosSemItens, 1);
  assert.equal(incompleto.lucroBrutoConhecido, 4);
  assert.equal(incompleto.lucroBruto, null);

  const vazio = await calcular(loja, fim, "2026-08-05T03:00:00Z");
  assert.equal(vazio.vendas, 0);
  assert.equal(vazio.custoTotal, 0);
  assert.equal(vazio.lucroBruto, 0);
  assert.equal(vazio.coberturaCustos, null);
});

test("a API atual ainda não fornece indicadores de lucratividade", async () => {
  const r = await app.pedir("/api/dashboard", { token: loja.token });
  assert.equal(r.status, 200);
  assert.doesNotMatch(JSON.stringify(r.corpo), /custoTotal|lucroBruto|margemBruta|coberturaCustos/);
  await assert.rejects(pedidos.dashboardLucratividadeRaw(loja.dir, "invalido", "2026-08-02T03:00:00Z"), /intervalo/i);
  await assert.rejects(pedidos.dashboardLucratividadeRaw(loja.dir, "2026-08-02T03:00:00Z", "2026-08-01T03:00:00Z"), /intervalo/i);
});
