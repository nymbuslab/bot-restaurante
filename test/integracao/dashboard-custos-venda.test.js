require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../../src/db");
const pedidos = require("../../src/pedidos");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

let loja, outra;
function cardapio(custo) {
  return { categorias: [{ nome: "Teste", itens: [
    { id: 101, nome: "Prato", preco: 10, precoCusto: custo },
    { id: 102, nome: "Bebida", preco: 0, variacoes: [
      { id: "a", nome: "A", preco: 5, precoCusto: 2.25 },
      { id: "b", nome: "B", preco: 5 },
    ] },
    { id: 103, nome: "Sem custo", preco: 8 },
  ] }], grupos: [] };
}

before(async () => {
  loja = await tenant.criarEmpresa("dashboard-custo", { plano: "completo" });
  outra = await tenant.criarEmpresa("dashboard-custo-outra", { plano: "completo" });
  await tenant.prepararLoja(loja, { cardapio: cardapio(3.5) });
  await tenant.prepararLoja(outra, { cardapio: cardapio(99) });
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

const prato = { id: 101, nome: "Prato", preco: 10, qtd: 2 };
const bebida = { id: 102, nome: "Bebida", preco: 0, qtd: 2, variacoes: [{ id: "a", preco: 5, qtd: 3 }] };
async function custos(id) {
  const r = await db.query("SELECT custo_unitario, custo_total FROM itens_venda WHERE pedido_id = $1 ORDER BY id", [id]);
  return r.rows.map(r => [r.custo_unitario == null ? null : Number(r.custo_unitario), r.custo_total == null ? null : Number(r.custo_total)]);
}

test("fotografia por empresa, variações, inclusão e cancelamento preservam custos anteriores", async () => {
  const p = await pedidos.salvarPedido(loja.dir, {
    itens: [prato, bebida, { id: 103, preco: 8, qtd: 1 }, { ...prato, opcionais: [{ preco: 2 }] }], total: 82,
  });
  assert.deepEqual(await custos(p.id), [[3.5, 7], [6.75, 13.5], [null, null], [null, null]]);

  const q = await pedidos.salvarPedido(outra.dir, { itens: [prato], total: 20 });
  assert.deepEqual(await custos(q.id), [[99, 198]]);
  assert.equal(await pedidos.lerPorId(outra.dir, p.id), null);
  assert.doesNotMatch(JSON.stringify(await pedidos.lerPorId(loja.dir, p.id)), /custos_venda|custo_unitario|custo_total/);

  await db.query("UPDATE empresas SET cardapio=$1 WHERE slug=$2", [JSON.stringify(cardapio(4)), loja.slug]);
  await pedidos.acrescentarItens(loja.dir, p.id, { itens: [prato], subtotal: 20 });
  assert.deepEqual(await custos(p.id), [[3.5, 7], [6.75, 13.5], [null, null], [null, null], [4, 8]]);
  await pedidos.cancelarItemPedido(loja.dir, p.id, 0, { devolver: false });
  assert.deepEqual(await custos(p.id), [[6.75, 13.5], [null, null], [null, null], [4, 8]]);
});

test("venda antiga continua desconhecida e desconto e frete preservam o custo", async () => {
  await db.query("UPDATE empresas SET cardapio=$1 WHERE slug=$2", [JSON.stringify(cardapio(4)), loja.slug]);
  const p = await pedidos.salvarPedido(loja.dir, {
    itens: [prato], total: 18, desconto: 5, taxaEntrega: 3,
  });
  assert.deepEqual(await custos(p.id), [[4, 8]]);
  // Reproduz o estado de um pedido anterior à migração e da sua projeção.
  await db.comTransacao(async client => {
    await client.query("UPDATE pedidos SET custos_venda=NULL WHERE id=$1", [p.id]);
    await client.query("UPDATE itens_venda SET custo_unitario=NULL, custo_total=NULL WHERE pedido_id=$1", [p.id]);
  });
  await pedidos.acrescentarItens(loja.dir, p.id, { itens: [prato], subtotal: 20 });
  assert.deepEqual(await custos(p.id), [[null, null], [4, 8]]);

  const incompleto = await pedidos.salvarPedido(loja.dir, {
    itens: [{ ...bebida, variacoes: [...bebida.variacoes, { id: "b", preco: 5, qtd: 1 }] }], total: 40,
  });
  assert.deepEqual(await custos(incompleto.id), [[null, null]]);
});

test("PDV recebido e mesas registram custos, inclusive ao juntar comandas", async () => {
  await tenant.prepararLoja(loja, { cardapio: cardapio(4) });
  const post = async (rota, corpo) => {
    const r = await app.pedir(rota, { token: loja.token, corpo });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    return r.corpo;
  };
  await post("/api/caixa/abrir", { fundoTroco: 0 });
  const venda = await post("/api/pdv/vender", {
    itens: [{ id: 101, qtd: 2 }], tipoEntrega: "Balcão",
    pagamentos: [{ forma: "Dinheiro", valor: 20 }],
  });
  assert.deepEqual(await custos(venda.pedido.id), [[4, 8]]);
  assert.doesNotMatch(JSON.stringify(venda), /custos_venda|custo_unitario|custo_total/);

  await post("/api/mesas/config", { nomes: ["Mesa 1", "Mesa 2"], taxaServico: 0 });
  const lista = await app.pedir("/api/mesas", { token: loja.token });
  assert.equal(lista.status, 200);
  const [origem, destino] = lista.corpo.mesas || lista.corpo;
  await post(`/api/mesas/${origem.id}/abrir`, { pessoas: 1 });
  await post(`/api/mesas/${destino.id}/abrir`, { pessoas: 1 });
  await post(`/api/mesas/${origem.id}/pedido`, { itens: [{ id: 101, qtd: 1 }] });
  const novoCardapio = cardapio(5);
  novoCardapio.categorias[0].itens[0]._custoEditado = true;
  await tenant.prepararLoja(loja, { cardapio: novoCardapio });
  await post(`/api/mesas/${destino.id}/pedido`, { itens: [{ id: 101, qtd: 2 }] });
  await post(`/api/mesas/${destino.id}/pedido`, { itens: [{ id: 101, qtd: 1 }] });
  await post(`/api/mesas/${origem.id}/transferir/${destino.id}`, {});
  const detalhe = await app.pedir(`/api/mesas/${destino.id}`, { token: loja.token });
  assert.equal(detalhe.status, 200);
  assert.equal(detalhe.corpo.pedidos.length, 1);
  assert.deepEqual(await custos(detalhe.corpo.pedidos[0].id), [[5, 10], [5, 5], [4, 4]]);
});
