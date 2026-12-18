require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const db = require("../../src/db");
const pedidos = require("../../src/pedidos");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const equipe = require("./ajuda/equipe");
const permissao = require("../../public/equipe-permissoes");
const clientes = require("../../src/clientes");
const receber = require("../../src/contas-receber");

const DATA = "2026-08-01T03:00:00Z";
const ROTA = "/api/dashboard/indicadores?periodo=personalizado&desde=2026-08-01&ate=2026-08-01";
let loja, outra;
function cardapio(custo) {
  return { categorias: [{ nome: "Teste", itens: [
    { id: 101, nome: "A", preco: 10, precoCusto: custo, estoque: 10, estoqueMinimo: 10, disponivel: true, imagem: "/assets/acesso/lanche.webp" },
    { id: 102, nome: "B", preco: 10, disponivel: true },
    { id: 103, nome: "C", preco: 10, precoCusto: 9, disponivel: true },
  ] }], grupos: [] };
}
const a = { id: 101, nome: "A", qtd: 1, preco: 10 };
const b = { id: 102, nome: "B", qtd: 1, preco: 10 };

async function venda(emp, data, itens, total, status = "novo") {
  const p = await pedidos.salvarPedido(emp.dir, { itens, total, origem: "web" });
  await db.query("UPDATE pedidos SET criado_em=$1,status=$2 WHERE id=$3", [data, status, p.id]);
}

async function post(rota, corpo) {
  const r = await app.pedir(rota, { token: loja.token, corpo });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  return r.corpo;
}

before(async () => {
  process.env.DASHBOARD_LUCRATIVIDADE_TENANTS = "*";
  loja = await tenant.criarEmpresa("dashboard-api", { plano: "completo" });
  outra = await tenant.criarEmpresa("dashboard-api-outra");
  await tenant.prepararLoja(loja, { cardapio: cardapio(3.5), config: { pagamentos: ["Dinheiro", "PIX"] } });
  await tenant.prepararLoja(outra, { cardapio: cardapio(99) });
  await post("/api/caixa/abrir", { fundoTroco: 0 });
  const { pedido } = await post("/api/pdv/vender", {
    itens: [{ id: 101, qtd: 2 }], tipoEntrega: "Balcão",
    pagamentos: [{ forma: "Dinheiro", valor: 12 }, { forma: "PIX", valor: 8 }],
  });
  await post(`/api/caixa/estornar/${pedido.id}`, {});
  await db.query("UPDATE pedidos SET criado_em=$1 WHERE id=$2", [DATA, pedido.id]);
  await db.query("UPDATE caixa_movimentos SET criado_em=$1 WHERE pedido_id=$2", [DATA, pedido.id]);
  await db.query(
    `INSERT INTO caixa_movimentos (empresa_id, caixa_id, tipo, forma_pagamento, valor, criado_em)
     SELECT empresa_id, caixa_id, tipo, 'PIX', valor, $2::timestamptz
       FROM (SELECT DISTINCT empresa_id, caixa_id FROM caixa_movimentos WHERE pedido_id=$1) c
       CROSS JOIN (VALUES ('recebimento_conta',5),('estorno_conta',2)) v(tipo,valor)`, [pedido.id, DATA]
  );
  await venda(loja, "2026-08-01T05:00:00Z", [b], 10);
  await venda(loja, "2026-08-01T02:59:59Z", [a], 10);
  await venda(loja, "2026-08-02T03:00:00Z", [a], 10);
  await venda(loja, DATA, [a], 10, "cancelado");
  await venda(outra, DATA, [a], 10);
  const empresaId = (await db.query("SELECT id FROM empresas WHERE slug=$1", [loja.slug])).rows[0].id;
  const cliente = await clientes.criar(loja.dir, { nome: "Cliente teste", telefone: "11999990001", permitePrazo: true });
  const avulsa = (vencimento) => receber.avulsa(empresaId, {
    clienteId: cliente.id, valor: 1000, vencimento, referencia: "Teste", chave: randomUUID(),
  });
  await avulsa("2026-08-01");
  const cancelada = await avulsa("2026-08-02");
  await receber.cancelarAvulsa(empresaId, cancelada.id, { motivo: "Teste" });
  await avulsa("2027-08-03");
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("liberação por empresa preserva o dashboard anterior e restringe os indicadores novos", async () => {
  process.env.DASHBOARD_LUCRATIVIDADE_TENANTS = loja.slug;
  try {
    const bloqueado = await app.pedir(ROTA, { token: outra.token });
    assert.equal(bloqueado.status, 200);
    assert.equal(bloqueado.corpo.legado, true);
    assert.ok(bloqueado.corpo.vendas);
    assert.equal(bloqueado.corpo.atual, undefined);
    assert.equal(bloqueado.corpo.podeVerLucratividade, undefined);
    const liberado = await app.pedir(ROTA, { token: loja.token });
    assert.equal(liberado.status, 200);
    assert.equal(liberado.corpo.podeVerLucratividade, true);
    assert.equal(liberado.corpo.legado, undefined);
  } finally {
    process.env.DASHBOARD_LUCRATIVIDADE_TENANTS = "*";
  }
});

test("indicadores por período conciliam vendas, ranking, comparação, horários e recebimentos", async () => {
  const r = await app.pedir(ROTA, { token: loja.token });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  const { atual, anterior, alertas } = r.corpo;
  assert.equal(r.corpo.podeVerLucratividade, true);
  assert.equal(atual.indicadores.vendas, 30);
  assert.equal(atual.indicadores.pedidos, 2);
  assert.equal(atual.indicadores.cancelados, 1);
  assert.equal(atual.indicadores.ticketMedio, 15);
  assert.equal(atual.indicadores.taxaCancelamento, 33.33);
  assert.equal(atual.indicadores.lucratividade.coberturaCustos, 66.67);
  assert.equal(atual.indicadores.lucratividade.custoConhecido, 7);
  assert.equal(atual.indicadores.lucratividade.lucroBrutoConhecido, 13);
  assert.equal(atual.indicadores.lucratividade.lucroBruto, null);
  assert.equal(anterior.indicadores.vendas, 10);
  assert.equal(anterior.indicadores.lucratividade.lucroBruto, 6.5);
  assert.equal(atual.serie.length, 12);
  assert.equal(atual.serie[0].vendas, 20);
  assert.equal(atual.serie[1].vendas, 10);
  assert.equal(atual.serie[0].lucratividade.lucroBruto, 13);
  assert.equal(atual.serie[1].lucratividade.lucroBruto, null);
  assert.equal(atual.serie[2].vendas, 0);
  assert.deepEqual(atual.produtos.map(p => [p.itemId, p.vendas, p.unidades]), [["101", 20, 2], ["102", 10, 1]]);
  assert.equal(atual.produtos[0].imagem, "/assets/acesso/lanche.webp");
  assert.equal(atual.produtos[1].imagem, null);
  assert.deepEqual(atual.canais, [{ nome: "Balcão", valor: 20, pct: 66.67 }, { nome: "WhatsApp / digital", valor: 10, pct: 33.33 }]);
  assert.equal(atual.horarios[5][0], 1);
  assert.equal(atual.horarios[5][1], 1);
  assert.deepEqual(atual.pagamentos, [
    { nome: "PIX", recebido: 13, deducoes: 10, liquido: 3, pct: 52 },
    { nome: "Dinheiro", recebido: 12, deducoes: 12, liquido: 0, pct: 48 },
  ]);
  assert.equal(alertas.pedidosAReceber, 4);
  assert.equal(alertas.pedidosAReceberDesde, "2026-08-01T02:59:59.000Z");
  assert.equal(alertas.estoqueBaixo, 1);
  assert.equal(alertas.contasVencidas, 1);
});

test("período vazio, filtros inválidos, plano e isolamento", async () => {
  const r = await app.pedir(ROTA + `&empresa_id=${loja.slug}`, { token: outra.token });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.atual.indicadores.vendas, 10);
  assert.equal(r.corpo.atual.indicadores.lucratividade.custoTotal, 99);
  assert.equal(r.corpo.atual.pagamentos, null);
  assert.equal(r.corpo.alertas.estoqueBaixo, null);
  const vazio = await app.pedir("/api/dashboard/indicadores?periodo=personalizado&desde=2026-08-03&ate=2026-08-04", { token: loja.token });
  assert.equal(vazio.status, 200);
  assert.equal(vazio.corpo.atual.indicadores.vendas, 0);
  assert.equal(vazio.corpo.atual.indicadores.ticketMedio, null);
  assert.equal(vazio.corpo.atual.serie.length, 2);
  for (const query of ["periodo=personalizado&desde=2026-02-30&ate=2026-03-01", "periodo=errado", "ordenar=xxx"]) {
    assert.equal((await app.pedir("/api/dashboard/indicadores?" + query, { token: loja.token })).status, 400);
  }
  assert.equal((await app.pedir(ROTA)).status, 401);
});

test("rankings por lucro, margem, vendas e unidades agrupam o mesmo produto após renomear", async () => {
  const dia = "2026-08-06T03:00:00Z";
  await venda(loja, dia, [a], 10);
  await venda(loja, "2026-08-06T04:00:00Z", [{ ...a, nome: "A renomeado" }], 10);
  await venda(loja, dia, [{ id: 103, nome: "C", qtd: 3, preco: 10 }], 30);
  const rota = "/api/dashboard/indicadores?periodo=personalizado&desde=2026-08-06&ate=2026-08-06";
  for (const [ordenar, ids] of [["lucro", ["101", "103"]], ["margem", ["101", "103"]],
    ["vendas", ["103", "101"]], ["unidades", ["103", "101"]]]) {
    const r = await app.pedir(`${rota}&ordenar=${ordenar}`, { token: loja.token });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
    assert.deepEqual(r.corpo.atual.produtos.map(p => p.itemId), ids);
    const produto = r.corpo.atual.produtos.find(p => p.itemId === "101");
    assert.equal(produto.descricao, "A renomeado");
    assert.equal(produto.vendas, 20);
    assert.equal(produto.lucratividade.lucroBruto, 13);
  }
  const ano = await app.pedir("/api/dashboard/indicadores?periodo=12meses&ordenar=vendas", { token: loja.token });
  assert.equal(ano.status, 200, JSON.stringify(ano.corpo));
  assert.equal(ano.corpo.atual.serie.length, 12);
  assert.equal(ano.corpo.atual.granularidade, "mes");
});

test("Supervisor só recebe custos após autorização explícita e perde acesso com a mesma sessão ao revogar", async () => {
  await equipe.prepararEquipe(loja, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Bia", pin: "222222", papel: "Supervisor" },
    { nome: "Gil", pin: "333333", papel: "Garçom" },
  ]);
  const sessao = async nome => ({ token: loja.token, cookie: (await equipe.criarSessao(loja, loja.equipe.usuarios[nome].id)).cookie });
  const bia = await sessao("Bia"), dora = await sessao("Dora"), gil = await sessao("Gil");
  assert.equal((await app.pedir(ROTA, gil)).status, 403);
  let r = await app.pedir(ROTA, bia);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.podeVerLucratividade, false);
  assert.doesNotMatch(JSON.stringify([r.corpo.atual, r.corpo.anterior]), /"lucratividade"|"custoTotal"|"lucroBruto"/);
  assert.equal((await app.pedir(ROTA + "&ordenar=lucro", bia)).status, 403);
  const papel = `/api/equipe/papeis/${loja.equipe.papeis.Supervisor.id}`;
  const base = permissao.PADRAO.Supervisor.permissoes;
  const editar = async permissoes => {
    const r = await app.pedir(papel, { ...dora, metodo: "PUT", corpo: { permissoes } });
    assert.equal(r.status, 200, JSON.stringify(r.corpo));
  };
  await editar([...base, "dashboard.lucratividade"]);
  r = await app.pedir(ROTA + "&ordenar=margem", bia);
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.atual.indicadores.lucratividade.custoConhecido, 7);
  await editar(base);
  r = await app.pedir(ROTA, bia);
  assert.equal(r.status, 200);
  assert.equal(r.corpo.podeVerLucratividade, false);
  assert.equal(r.corpo.atual.indicadores.lucratividade, undefined);
  assert.equal((await app.pedir(ROTA, dora)).corpo.podeVerLucratividade, true);
});
