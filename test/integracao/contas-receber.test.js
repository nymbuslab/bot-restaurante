require("./ajuda/ambiente");
process.env.CONTAS_RECEBER_TENANTS = "*";

const { readFileSync } = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../../src/db");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

let loja, vizinha, cliente, clienteVizinha;
const req = (rota, corpo, token = loja.token, metodo) => app.pedir(rota, { corpo, token, metodo });
const ok = async (resposta, status = 200) => {
  const r = await resposta;
  assert.equal(r.status, status, JSON.stringify(r.corpo));
  return r.corpo;
};
const extrato = () => ok(req("/api/receber/clientes/" + cliente.id));
const prazo = (extra) => ({ clienteId: cliente.id, chave: randomUUID(), ...extra });

before(async () => {
  for (const arquivo of ["20261128120000_clientes_cadastro_painel.sql", "20261205160000_contas_receber.sql",
    "20261205193000_receber_avulsas_parceladas.sql"]) {
    await db.query(readFileSync(path.join(__dirname, "../../supabase/migrations", arquivo), "utf8"));
  }
  loja = await tenant.criarEmpresa("receber-a", { plano: "completo" });
  vizinha = await tenant.criarEmpresa("receber-b", { plano: "completo" });
  for (const empresa of [loja, vizinha]) {
    await tenant.prepararLoja(empresa, {
      config: { pagamentos: ["Dinheiro", "PIX"] },
      cardapio: tenant.cardapioDeUmItem({ idItem: 101, preco: 100, estoque: 20 }),
    });
    await ok(req("/api/caixa/abrir", { fundoTroco: 0 }, empresa.token));
  }
  cliente = await ok(req("/api/clientes", {
    nome: "Cliente de teste", telefone: "11999990215", permitePrazo: true, limiteCredito: 150,
    aoEstourar: "bloquear", vencimentoTipo: "dias_apos", vencimentoValor: 15,
  }), 201);
  clienteVizinha = await ok(req("/api/clientes", {
    nome: "Cliente visinhança", telefone: "11999990217", documento: "52998224725", permitePrazo: true,
  }, vizinha.token), 201);
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("busca de conta avulsa aceita documento e telefone formatados e isola cadastros", async () => {
  const rota = "/api/receber/avulsas/clientes";
  for (const termo of ["cliente VISINHANCA", "529.982.247-25", "(11) 99999-0217"]) {
    const caminho = rota + "?" + new URLSearchParams({ q: termo });
    const resultados = await ok(req(caminho, undefined, vizinha.token));
    assert.deepEqual(resultados.map((c) => c.id), [clienteVizinha.id]);
    assert.equal(resultados[0].documento, "52998224725");
    assert.deepEqual(await ok(req(caminho)), []);
  }
  await ok(req(rota + "?id=" + clienteVizinha.id), 404);
  assert.deepEqual(await ok(req(rota)), []);
  // O vencimento sugerido segue a regra do cadastro de cada cliente.
  const { vencimento } = require("../../src/contas-receber");
  const proprio = await ok(req(rota + "?id=" + cliente.id));
  assert.equal(proprio.vencimento, vencimento("dias_apos", 15));
  const daBusca = await ok(req(rota + "?" + new URLSearchParams({ q: "VISINHANCA" }), undefined, vizinha.token));
  assert.equal(daBusca[0].vencimento, vencimento("dia_fixo", 10));
  assert.equal(Object.hasOwn(proprio, "vencimento_tipo"), false);
  await ok(app.pedir(rota + "?q=cliente"), 401);
});

test("busca na venda a prazo encontra CPF formatado, mascara documento e omite clientes sem crédito", async () => {
  const caminho = "/api/receber/clientes?" + new URLSearchParams({ q: "529.982.247-25" });
  const resultados = await ok(req(caminho, undefined, vizinha.token));
  assert.deepEqual(resultados.map((c) => c.id), [clienteVizinha.id]);
  assert.equal(resultados[0].documentoFinal, "4725");
  assert.equal(Object.hasOwn(resultados[0], "documento"), false);
  assert.deepEqual(await ok(req(caminho)), []);
  await ok(req("/api/clientes", { nome: "Cliente sem prazo", telefone: "11999990218" }, vizinha.token), 201);
  const indisponiveis = "/api/receber/clientes?" + new URLSearchParams({ q: "99999-0218" });
  assert.deepEqual(await ok(req(indisponiveis, undefined, vizinha.token)), []);
});

test("parcelamento avulso mantém valores, vencimentos e caixa e aceita reenvio simultâneo", async () => {
  const rota = "/api/receber/avulsas";
  const body = { clienteId: clienteVizinha.id, chave: randomUUID(), referencia: "Saldo parcelado", valor: 10000,
    parcelas: [{ valor: 3333, vencimento: "2027-01-31" }, { valor: 3333, vencimento: "2027-02-28" },
      { valor: 3334, vencimento: "2027-04-03" }] };
  const enviar = (dados = body, token = vizinha.token) => req(rota, dados, token);
  await ok(enviar({ ...body, valor: 9999 }), 400);
  await ok(enviar(body, loja.token), 404);
  const [primeiro, repetido] = await Promise.all([ok(enviar()), ok(enviar())]);
  assert.deepEqual(primeiro, repetido);
  assert.equal(primeiro.ids.length, 3);
  await ok(enviar({ ...body, referencia: "mudou" }), 409);
  const extratoVizinha = () => ok(req("/api/receber/clientes/" + clienteVizinha.id, undefined, vizinha.token));
  const { contas } = await extratoVizinha();
  assert.deepEqual(contas.map((t) => [t.id, t.saldo, t.vencimento, t.parcela, t.totalParcelas]),
    body.parcelas.map((p, i) => [primeiro.ids[i], p.valor, p.vencimento, i + 1, 3]));
  const caixa = () => ok(req("/api/caixa", undefined, vizinha.token));
  assert.equal((await caixa()).resumo.totalRecebido, 0);
  await ok(req("/api/receber/baixas", { clienteId: clienteVizinha.id, titulos: [primeiro.ids[1]],
    valor: 3333, forma: "PIX", chave: randomUUID(), saldoEsperado: 3333 }, vizinha.token));
  assert.deepEqual((await extratoVizinha()).contas.map((t) => t.saldo), [3333, 0, 3334]);
  assert.equal((await caixa()).resumo.totalRecebido, 33.33);
});

test("falha na segunda parcela desfaz a primeira e permite reenviar a mesma chave", async (t) => {
  const executar = db.comTransacao;
  const referencia = "Falha simulada de transação";
  const mock = t.mock.method(db, "comTransacao", (fn) => executar((tx) => fn({
    query(sql, params) {
      if (sql.includes("insert into receber_titulos") && params[3] === referencia && params[10] === 2) {
        throw new Error("Falha simulada da segunda parcela");
      }
      return tx.query(sql, params);
    },
  })));
  const body = { clienteId: clienteVizinha.id, referencia, valor: 2000, chave: randomUUID(),
    parcelas: [{ valor: 1000, vencimento: "2027-01-15" }, { valor: 1000, vencimento: "2027-02-15" }] };
  const enviar = () => req("/api/receber/avulsas", body, vizinha.token);
  await ok(enviar(), 500);
  const consulta = () => db.query("select id from receber_titulos where avulsa_grupo=$1", [body.chave]);
  assert.equal((await consulta()).rowCount, 0);
  mock.mock.restore();
  assert.equal((await ok(enviar())).ids.length, 2);
  assert.equal((await consulta()).rowCount, 2);
});

test("PDV grava uma venda dividida, uma dívida e apenas a parte paga na conferência", async () => {
  const body = {
    tipoEntrega: "Balcão", itens: [{ id: 101, qtd: 1 }], prazo: prazo(),
    pagamentos: [{ forma: "PIX", valor: 30 }, { forma: "A Prazo", valor: 70 }],
  };
  const pedido = (await ok(req("/api/pdv/vender", body))).pedido;
  assert.equal((await ok(req("/api/pdv/vender", body))).pedido.id, pedido.id);
  const { contas } = await extrato();
  assert.equal(contas.length, 1);
  assert.equal(Number(contas[0].pedidos[0]), Number(pedido.id));
  assert.equal(contas[0].saldo, 7000);
  // O extrato traz o número da venda e o pedido pode ser aberto só pela própria empresa.
  assert.deepEqual(contas[0].vendas, [{ id: Number(pedido.id), numero: Number(pedido.numero) }]);
  const venda = await ok(req("/api/pedidos/" + pedido.id));
  assert.equal(Number(venda.numero), Number(pedido.numero));
  assert.equal(venda.itens.length, 1);
  await ok(req("/api/pedidos/" + pedido.id, undefined, vizinha.token), 404);
  await ok(req("/api/pedidos/abc"), 404);
  await ok(app.pedir("/api/pedidos/" + pedido.id), 401);
  const resumo = (await ok(req("/api/caixa"))).resumo;
  assert.equal(resumo.totalRecebido, 30);
  assert.equal(resumo.vendidoPrazo, 70);
  await ok(req("/api/pdv/vender", { ...body, prazo: prazo({ clienteId: clienteVizinha.id }) }), 404);
  await ok(req("/api/pdv/vender", { ...body, prazo: prazo(), pagamentos: [{ forma: "A Prazo", valor: 100 }] }), 409);
  assert.equal((await extrato()).contas.length, 1);
});

test("baixa parcial, reimpressão, ajuste e estorno preservam a trilha e o isolamento", async () => {
  const conta = (await extrato()).contas[0];
  const pagamento = { clienteId: cliente.id, titulos: [conta.id], valor: 4000, saldoEsperado: 7000, forma: "Dinheiro", chave: randomUUID() };
  const baixa = await ok(req("/api/receber/baixas", pagamento));
  assert.equal((await ok(req("/api/receber/baixas", pagamento))).id, baixa.id);
  assert.equal((await extrato()).contas[0].saldo, 3000);
  const caixa = (await ok(req("/api/caixa"))).resumo;
  assert.equal(caixa.recebidoContas, 40);
  assert.equal(caixa.totalRecebido, 70);
  await ok(req("/api/receber/baixas/" + baixa.id + "/imprimir", {}));
  await ok(req("/api/receber/baixas/" + baixa.id + "/imprimir", {}));
  await ok(req("/api/receber/baixas/" + baixa.id, undefined, vizinha.token), 404);
  await ok(req("/api/receber/baixas/" + baixa.id + "/imprimir", {}, vizinha.token), 404);
  await ok(req("/api/receber/titulos/" + conta.id, { valor: 6000, vencimento: conta.vencimento, motivo: "Teste" }, vizinha.token, "PATCH"), 404);
  await ok(req("/api/clientes/" + cliente.id, undefined, loja.token, "DELETE"), 409);
  await ok(req("/api/pedidos/" + conta.pedidos[0] + "/cancelar", {}), 400);
  await ok(req("/api/receber/titulos/" + conta.id, { valor: 3999, vencimento: conta.vencimento, motivo: "Teste" }, loja.token, "PATCH"), 409);
  await ok(req("/api/receber/titulos/" + conta.id, { valor: 6500, vencimento: conta.vencimento, motivo: "Ajuste de teste" }, loja.token, "PATCH"));
  await ok(req("/api/receber/baixas/" + baixa.id + "/estornar", { motivo: "Teste" }));
  await ok(req("/api/receber/baixas/" + baixa.id + "/estornar", { motivo: "Teste" }));
  assert.equal((await extrato()).contas[0].saldo, 6500);
  assert.equal((await ok(req("/api/caixa"))).resumo.estornadoContas, 40);
  assert.equal((await ok(req("/api/receber/baixas/" + baixa.id))).estornado, true);
  // O Histórico mostra as contas de cada recebimento e um único estorno com o motivo.
  const { baixas: pagamentos, eventos } = await extrato();
  assert.deepEqual(pagamentos.find((b) => Number(b.id) === Number(baixa.id)).titulos.map(Number), [conta.id]);
  const estornos = eventos.filter((e) => e.tipo === "estorno" && Number(e.baixa_id) === Number(baixa.id));
  assert.deepEqual(estornos.map((e) => [Number(e.titulo_id), Number(e.valor_centavos), e.motivo]), [[conta.id, 4000, "Teste"]]);
  await ok(req("/api/pedidos/" + conta.pedidos[0] + "/cancelar", {}));
  assert.equal((await extrato()).contas[0].cancelado, true);
  assert.equal((await ok(req("/api/receber"))).resumo.aberto, 0);
});

test("recebimento de comanda e fechamento de mesa com parcial anterior geram títulos", async () => {
  const comanda = (await ok(req("/api/pdv/vender", { tipoEntrega: "Comanda", itens: [{ id: 101, qtd: 1 }] }))).pedido;
  await ok(req("/api/caixa/receber/" + comanda.id, {
    pagamentos: [{ forma: "A Prazo", valor: 50 }, { forma: "PIX", valor: 50 }], prazo: prazo(),
  }));
  await ok(req("/api/mesas/config", { nomes: ["Mesa de teste"], taxaServico: 0 }));
  const lista = await ok(req("/api/mesas"));
  const id = (lista.mesas || lista)[0].id;
  await ok(req("/api/mesas/" + id + "/abrir", { pessoas: 1, taxaServico: 0 }));
  await ok(req("/api/mesas/" + id + "/pedido", { itens: [{ id: 101, qtd: 1 }] }));
  await ok(req("/api/mesas/" + id + "/fechar-conta", {}));
  await ok(req("/api/mesas/" + id + "/receber-parcial", { pagamentos: [{ forma: "Dinheiro", valor: 20 }] }));
  await ok(req("/api/mesas/" + id + "/pagar", {
    pagamentos: [{ forma: "A Prazo", valor: 80 }], prazo: prazo(),
  }));
  const contas = (await extrato()).contas.filter((t) => !t.cancelado);
  assert.deepEqual(contas.map((t) => [t.origem, t.saldo]), [["pedido", 5000], ["mesa", 8000]]);
  const corpo = { clienteId: cliente.id, todas: true, valor: 13000, saldoEsperado: 13000, forma: "PIX", chave: randomUUID() };
  const [primeira, segunda] = await Promise.all([req("/api/receber/baixas", corpo), req("/api/receber/baixas", corpo)]);
  assert.equal(primeira.status, 200, JSON.stringify(primeira.corpo));
  assert.equal(segunda.status, 200, JSON.stringify(segunda.corpo));
  assert.equal(primeira.corpo.id, segunda.corpo.id);
  assert.equal((await ok(req("/api/receber"))).resumo.aberto, 0);
});

test("pedidos de Entrega e Retirada e contas avulsas continuam baixáveis após downgrade", async () => {
  const entrega = (await ok(req("/api/pdv/vender", { tipoEntrega: "Entrega", cliente: "Cliente entrega",
    telefone: "11999990219", endereco: "Rua de teste, 15", itens: [{ id: 101, qtd: 1 }] }))).pedido;
  const novaRetirada = await ok(app.pedir("/api/c/" + loja.slug + "/pedido", {
    corpo: { cliente: "Cliente retirada", telefone: "11999990220", tipoEntrega: "Retirada", pagamento: "Dinheiro",
      itens: [{ id: 101, qtd: 1 }] },
  }));
  const lista = await ok(req("/api/pedidos"));
  const retirada = (lista.pedidos || lista).find((pedido) => Number(pedido.numero) === Number(novaRetirada.numero));
  assert.ok(retirada);
  for (const p of [entrega, retirada]) {
    const total = Number(p.total);
    await ok(req("/api/caixa/receber/" + p.id, {
      pagamentos: [{ forma: "A Prazo", valor: 30 }, { forma: "PIX", valor: total - 30 }], prazo: prazo(),
    }));
  }
  const vencimento = (await extrato()).data;
  const avulsa = await ok(req("/api/receber/avulsas", { clienteId: cliente.id, valor: 1000,
    vencimento, referencia: "Saldo inicial de teste", chave: randomUUID() }));
  const titulo = (await extrato()).contas.find((t) => t.id === avulsa.id);
  assert.equal(titulo.saldo, 1000);
  await db.query("update empresas set plano='essencial' where slug=$1", [loja.slug]);
  assert.deepEqual(await ok(req("/api/receber/status")), { visivel: true, novasVendas: false });
  await ok(req("/api/pdv/vender", { tipoEntrega: "Balcão", itens: [{ id: 101, qtd: 1 }] }), 403);
  const caixa = await ok(req("/api/caixa"));
  const fechar = await ok(req("/api/caixa/fechar", { contado: caixa.resumo.recebidoPorForma }));
  assert.ok(fechar.relatorio);
  await ok(req("/api/caixa/abrir", { fundoTroco: 0 }));
  await ok(req("/api/receber/baixas", { clienteId: cliente.id, todas: true, saldoEsperado: 7000,
    valor: 7000, forma: "PIX", chave: randomUUID() }));
  assert.equal((await ok(req("/api/receber"))).resumo.aberto, 0);
});


test("pedido em aberto troca a forma e pode vincular um cliente A Prazo depois, sem duplicar", async () => {
  const token = vizinha.token;
  const c = await ok(req("/api/clientes", { nome: "Cliente Pavão", telefone: "11998880661", permitePrazo: true, limiteCredito: 1000 }, token), 201);
  const pedido = (await ok(req("/api/pdv/vender", {
    tipoEntrega: "Comanda", itens: [{ id: 101, qtd: 1 }],
  }, token))).pedido;
  const caminho = "/api/pedidos/" + pedido.id + "/pagamento";
  const alterar = (body, sessao = token) => req(caminho, body, sessao, "PATCH");
  const extratoCliente = () => ok(req("/api/receber/clientes/" + c.id, undefined, token));
  assert.equal((await ok(alterar({ forma: "PIX" }))).pagamento, "PIX");
  await ok(alterar({ forma: "PIX" }, loja.token), 404);
  const pendente = await ok(alterar({ forma: "A Prazo" }));
  assert.equal(pendente.pagamento, "A Prazo");
  assert.equal(pendente.recebidoEm, null);
  assert.deepEqual((await extratoCliente()).contas, []);
  const antes = (await ok(req("/api/caixa", undefined, token))).resumo.totalRecebido;
  const body = { forma: "A Prazo", valor: 10000, prazo: { clienteId: c.id, chave: randomUUID(), vencimento: (await extratoCliente()).data } };
  assert.ok((await ok(alterar(body))).recebidoEm);
  assert.equal((await ok(alterar(body))).cliente, c.nome);
  const contas = (await extratoCliente()).contas;
  assert.equal(contas.length, 1);
  assert.equal(contas[0].saldo, 10000);
  assert.equal(Number(contas[0].pedidos[0]), Number(pedido.id));
  assert.equal((await ok(req("/api/caixa", undefined, token))).resumo.totalRecebido, antes);
});

test("pedido pago só muda para A Prazo após estorno explícito e parcelas vinculadas cancelam juntas", async () => {
  const token = vizinha.token;
  const c = await ok(req("/api/clientes", { nome: "Cliente Parcelas", telefone: "11998880662", permitePrazo: true, limiteCredito: 1000 }, token), 201);
  const pedido = (await ok(req("/api/pdv/vender", {
    tipoEntrega: "Balcão", itens: [{ id: 101, qtd: 1 }], pagamentos: [{ forma: "Dinheiro", valor: 100 }],
  }, token))).pedido;
  const detalhes = await ok(req("/api/receber/avulsas/pedido/" + pedido.numero, undefined, token));
  assert.equal(detalhes.recebido, true);
  assert.equal(detalhes.valor, 10000);
  const caminho = "/api/receber/avulsas/pedidos/" + pedido.id;
  const ex = () => ok(req("/api/receber/clientes/" + c.id, undefined, token));
  const vencimento = (await ex()).data;
  const body = { clienteId: c.id, valor: 10000, referencia: "Venda vinculada", chave: randomUUID(),
    parcelas: [{ valor: 4000, vencimento }, { valor: 6000, vencimento }] };
  await ok(req("/api/pedidos/" + pedido.id + "/pagamento", { forma: "A Prazo" }, token, "PATCH"), 409);
  await ok(req(caminho, body, token), 409);
  assert.equal((await ex()).contas.length, 0);
  await ok(req("/api/caixa/estornar/" + pedido.id, {}, token));
  const antes = (await ok(req("/api/caixa", undefined, token))).resumo.totalRecebido;
  await ok(req(caminho, { ...body, valor: 9000, parcelas: [{ valor: 4000, vencimento }, { valor: 5000, vencimento }] }, token), 409);
  const vinculado = await ok(req(caminho, body, token));
  assert.deepEqual(await ok(req(caminho, body, token)), vinculado);
  const contas = (await ex()).contas;
  assert.deepEqual(contas.map((t) => t.saldo), [4000, 6000]);
  assert.ok(contas.every(t => Number(t.pedidos[0]) === Number(pedido.id)));
  const confirmacao = await ok(req("/api/receber/avulsas/pedido/" + pedido.numero, undefined, token));
  assert.equal(confirmacao.pagamento, "A Prazo");
  assert.equal((await ok(req("/api/caixa", undefined, token))).resumo.totalRecebido, antes);
  await ok(req("/api/receber/titulos/" + contas[0].id + "/cancelar", { motivo: "Pedido vinculado" }, token), 404);
  await ok(req("/api/pedidos/" + pedido.id + "/cancelar", {}, token));
  assert.ok((await ex()).contas.every(t => t.cancelado));
});
