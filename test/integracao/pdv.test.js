// ---------------------------------------------------------------------------
// PDV — venda no local, e o estoque que ela consome.
//
// O PDV é o caminho por onde o restaurante mais vende hoje. Ele encosta em três
// coisas ao mesmo tempo: cria pedido, lança movimento no caixa e baixa estoque.
// Uma dessas três falhar no meio é o tipo de defeito que não aparece na tela —
// aparece na contagem do fim do dia.
//
// Os casos rodam EM ORDEM e compartilham o turno de caixa, como no caixa.test.js.
//
// SOBRE "BAIXA ATÔMICA": a rota valida o estoque ANTES de abrir a transação
// (`estoque.validarEstoque` → 409) e só depois baixa dentro dela. Então o caso
// de estoque insuficiente aqui prova o GUARDA, não a atomicidade. Provar que uma
// falha no meio da transação desfaz a baixa exigiria forçar erro dentro do
// commit, o que não dá para fazer por HTTP. Isso fica registrado como limite
// deste arquivo, não como coisa coberta.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const db = require("../../src/db");

const PRECO = 10;
const ID_ITEM = 101;
const ESTOQUE_INICIAL = 8;

let loja;
let essencial;

before(async () => {
  loja = await tenant.criarEmpresa("pdv", { plano: "completo" });
  await tenant.prepararLoja(loja, {
    cardapio: {
      categorias: [
        {
          nome: "Categoria do Teste",
          ativo: true,
          itens: [
            {
              id: ID_ITEM,
              nome: "Prato da " + loja.marca,
              preco: PRECO,
              disponivel: true,
              // `estoque` presente = controle LIGADO (public/estoque.js: temControle).
              estoque: ESTOQUE_INICIAL,
            },
          ],
        },
      ],
      grupos: [],
    },
  });
  essencial = await tenant.criarEmpresa("essencial-pdv");
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

async function saldoDoItem() {
  const r = await app.pedir("/api/cardapio", { token: loja.token });
  assert.equal(r.status, 200, "GET /api/cardapio respondeu " + r.status);
  const cardapio = r.corpo && r.corpo.categorias ? r.corpo : r.corpo.cardapio;
  const item = cardapio.categorias[0].itens.find((i) => Number(i.id) === ID_ITEM);
  assert.ok(item, "o item de teste sumiu do cardápio");
  return Number(item.estoque);
}

async function pedidosDaLoja() {
  const r = await app.pedir("/api/pedidos", { token: loja.token });
  assert.equal(r.status, 200);
  return Array.isArray(r.corpo) ? r.corpo : r.corpo.pedidos || [];
}

function vendaBalcao(qtd = 1, extra = {}) {
  return Object.assign(
    {
      itens: [{ id: ID_ITEM, qtd }],
      tipoEntrega: "Balcão",
      pagamentos: [{ forma: "Dinheiro", valor: PRECO * qtd }],
    },
    extra
  );
}

test("sem caixa aberto, a venda de balcão é recusada", async () => {
  const r = await app.pedir("/api/pdv/vender", { token: loja.token, corpo: vendaBalcao(1) });
  assert.notEqual(r.status, 200, "vendeu no balcão sem caixa aberto");
  assert.match(String(r.corpo.erro || ""), /caixa/i, "o erro deveria falar do caixa: " + JSON.stringify(r.corpo));
});

// Correção nº 6 (2026-12-01): tipos a receber gravavam o pedido sem
// olhar o caixa. A tela já bloqueava; uma requisição direta, não. Decisão de
// 2026-11-29: a regra (caixa aberto e do dia) vale para todos os tipos do PDV.
const SEM_CAIXA = [
  { tipoEntrega: "Comanda", cliente: "Comanda 12" },
  { tipoEntrega: "Entrega", cliente: "Cliente Entrega", telefone: "11999990000", endereco: "Rua do Teste, 100" },
];
for (const extra of SEM_CAIXA) {
  test("sem caixa aberto, a venda " + extra.tipoEntrega + " é recusada e não cria pedido", async () => {
    const antes = (await pedidosDaLoja()).length;
    const r = await app.pedir("/api/pdv/vender", {
      token: loja.token,
      corpo: Object.assign({ itens: [{ id: ID_ITEM, qtd: 1 }] }, extra),
    });
    assert.equal(r.status, 400, extra.tipoEntrega + " vendeu sem caixa aberto: " + JSON.stringify(r.corpo));
    assert.match(String(r.corpo.erro || ""), /caixa/i, "o erro deveria falar do caixa: " + JSON.stringify(r.corpo));
    assert.equal((await pedidosDaLoja()).length, antes, "a venda recusada criou pedido");
  });
}

test("nada foi vendido, então o estoque não se mexeu", async () => {
  assert.equal(await saldoDoItem(), ESTOQUE_INICIAL, "a venda recusada não pode ter baixado estoque");
});

test("venda de balcão nasce recebida e lança movimento no caixa", async () => {
  const abrir = await app.pedir("/api/caixa/abrir", { token: loja.token, corpo: { fundoTroco: 0 } });
  assert.equal(abrir.status, 200, "falha ao abrir o caixa: " + JSON.stringify(abrir.corpo));

  const r = await app.pedir("/api/pdv/vender", { token: loja.token, corpo: vendaBalcao(2) });
  assert.equal(r.status, 200, "falha na venda: " + JSON.stringify(r.corpo));

  const caixa = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(caixa.status, 200);
  const movimento = caixa.corpo.movimentos.find((m) => m.forma === "Dinheiro" && m.valor === PRECO * 2);
  assert.ok(movimento, "a venda de balcão não virou movimento no caixa");
  assert.equal(caixa.corpo.pedidosAReceber, 0, "venda de balcão é paga na hora, não pode ficar a receber");
});

test("a venda de balcão baixou o estoque", async () => {
  assert.equal(
    await saldoDoItem(),
    ESTOQUE_INICIAL - 2,
    "vendi 2 de " + ESTOQUE_INICIAL + ", o saldo tinha que cair para " + (ESTOQUE_INICIAL - 2)
  );
});

test("venda acima do estoque é recusada, e o saldo fica intacto", async () => {
  const saldoAntes = await saldoDoItem();
  const r = await app.pedir("/api/pdv/vender", { token: loja.token, corpo: vendaBalcao(saldoAntes + 1) });
  assert.equal(r.status, 409, "aceitou vender mais do que existe (status " + r.status + ")");
  assert.equal(await saldoDoItem(), saldoAntes, "a venda recusada mexeu no estoque");
});

test("PDV recusa Retirada com caixa aberto sem gravar pedido, estoque ou caixa", async () => {
  const pedidosAntes = (await pedidosDaLoja()).length;
  const estoqueAntes = await saldoDoItem();
  const movimentosAntes = (await app.pedir("/api/caixa", { token: loja.token })).corpo.movimentos;
  const retirada = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: vendaBalcao(1, { tipoEntrega: "Retirada" }),
  });
  assert.equal(retirada.status, 400);
  assert.match(retirada.corpo.erro, /Retirada.*cardápio web/);
  assert.equal((await pedidosDaLoja()).length, pedidosAntes);
  assert.equal(await saldoDoItem(), estoqueAntes);
  assert.deepEqual((await app.pedir("/api/caixa", { token: loja.token })).corpo.movimentos, movimentosAntes);
});

test("Entrega no PDV nasce a receber e não toca o caixa", async () => {
  const antes = await app.pedir("/api/caixa", { token: loja.token });
  const movimentosAntes = antes.corpo.movimentos.length;

  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: {
      itens: [{ id: ID_ITEM, qtd: 1 }],
      tipoEntrega: "Entrega",
      cliente: "Cliente Entrega",
      telefone: "11999990000",
      endereco: "Rua do Teste, 100",
    },
  });
  assert.equal(r.status, 200, "falha na venda de entrega: " + JSON.stringify(r.corpo));
  assert.equal(r.corpo.pedido.tipoEntrega, "Entrega");

  const depois = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(
    depois.corpo.movimentos.length,
    movimentosAntes,
    "Entrega não é paga na hora: não pode lançar movimento no caixa"
  );
  assert.equal(depois.corpo.pedidosAReceber, 1, "a entrega tinha que ficar a receber");
});

// PDV no padrão elprato (2026-12-09): a Entrega escolhe entre pagar agora (entra no
// caixa como o Balcão) e pagar na entrega (fica a receber com a forma prevista e o troco).
function vendaEntrega(extra) {
  return Object.assign({
    itens: [{ id: ID_ITEM, qtd: 1 }],
    tipoEntrega: "Entrega",
    cliente: "Cliente Entrega",
    telefone: "11999990000",
    endereco: "Rua do Teste, 100",
  }, extra);
}

test("Entrega com Pagar agora nasce recebida e lança movimento no caixa", async () => {
  const antes = await app.pedir("/api/caixa", { token: loja.token });
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: vendaEntrega({ pagarAgora: true, pagamentos: [{ forma: "Dinheiro", valor: PRECO, valorPago: 20, troco: 10 }] }),
  });
  assert.equal(r.status, 200, "falha na entrega paga agora: " + JSON.stringify(r.corpo));
  assert.equal(r.corpo.pedido.tipoEntrega, "Entrega");

  const depois = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(depois.corpo.movimentos.length, antes.corpo.movimentos.length + 1, "a entrega paga agora tinha que entrar no caixa");
  assert.ok(depois.corpo.movimentos.some((m) => m.forma === "Dinheiro" && m.valor === PRECO), "o movimento precisa ser do valor da venda, sem o troco");
  assert.equal(depois.corpo.pedidosAReceber, antes.corpo.pedidosAReceber, "entrega paga agora não pode ficar a receber");
});

test("Entrega com Pagar agora sem pagamento é recusada e não cria pedido", async () => {
  const pedidosAntes = (await pedidosDaLoja()).length;
  const estoqueAntes = await saldoDoItem();
  const r = await app.pedir("/api/pdv/vender", { token: loja.token, corpo: vendaEntrega({ pagarAgora: true, pagamentos: [] }) });
  assert.equal(r.status, 400, "aceitou entrega paga agora sem pagamento: " + JSON.stringify(r.corpo));
  assert.equal((await pedidosDaLoja()).length, pedidosAntes);
  assert.equal(await saldoDoItem(), estoqueAntes);
});

test("Entrega com Pagar na entrega guarda a forma prevista e o troco, sem tocar o caixa", async () => {
  const antes = await app.pedir("/api/caixa", { token: loja.token });
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: vendaEntrega({ pagarAgora: false, pagamentoPrevisto: "Dinheiro", trocoPara: 50, pagamentos: [{ forma: "Dinheiro", valor: PRECO }] }),
  });
  assert.equal(r.status, 200, "falha na entrega paga na entrega: " + JSON.stringify(r.corpo));
  assert.equal(r.corpo.pedido.pagamento, "Dinheiro", "a forma prevista precisa ficar no pedido para o entregador");
  assert.equal(r.corpo.pedido.trocoPara, 50);

  const depois = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(depois.corpo.movimentos.length, antes.corpo.movimentos.length, "pagar na entrega não lança movimento no caixa, mesmo com pagamentos no corpo");
  assert.equal(depois.corpo.pedidosAReceber, antes.corpo.pedidosAReceber + 1, "a entrega tinha que ficar a receber");
});

// Cliente da entrega (2026-12-11): o operador digita o telefone primeiro; cliente
// conhecido vem com nome e endereço, cliente novo fica cadastrado na venda.
const TEL_NOVO = "11988887777";

test("telefone sem cadastro: a busca do PDV não acha ninguém", async () => {
  const r = await app.pedir("/api/pdv/cliente", { token: loja.token, corpo: { telefone: TEL_NOVO } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.cliente, null);
});

test("telefone incompleto é recusado na busca", async () => {
  const r = await app.pedir("/api/pdv/cliente", { token: loja.token, corpo: { telefone: "1199" } });
  assert.equal(r.status, 400);
});

test("a venda de entrega cadastra o cliente e a busca seguinte traz nome e endereço", async () => {
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: vendaEntrega({
      cliente: "Cliente Novo PDV",
      telefone: TEL_NOVO,
      endereco: "Rua Nova, 45",
      enderecoCampos: { cep: "01001000", logradouro: "Rua Nova", numero: "45", complemento: "Apto 2", bairro: "Centro", cidade: "São Paulo", uf: "sp" },
    }),
  });
  assert.equal(r.status, 200, "falha na venda de entrega: " + JSON.stringify(r.corpo));

  const b = await app.pedir("/api/pdv/cliente", { token: loja.token, corpo: { telefone: "(11) 98888-7777" } });
  assert.equal(b.status, 200);
  assert.ok(b.corpo.cliente, "o cliente da venda de entrega tinha que ficar cadastrado");
  assert.equal(b.corpo.cliente.nome, "Cliente Novo PDV");
  assert.equal(b.corpo.cliente.endereco.logradouro, "Rua Nova");
  assert.equal(b.corpo.cliente.endereco.numero, "45");
  assert.equal(b.corpo.cliente.endereco.bairro, "Centro");
  assert.equal(b.corpo.cliente.endereco.uf, "SP");
});

test("outra empresa não enxerga o cliente pela busca do PDV", async () => {
  const outra = await tenant.criarEmpresa("pdv-outra", { plano: "completo" });
  const r = await app.pedir("/api/pdv/cliente", { token: outra.token, corpo: { telefone: TEL_NOVO } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.cliente, null, "vazamento: o cliente de uma loja apareceu na outra");
});

test("os pedidos do PDV são marcados com origem pdv", async () => {
  const lista = await pedidosDaLoja();
  assert.ok(lista.length >= 2, "esperava ao menos as duas vendas do PDV");
  assert.ok(
    lista.every((p) => p.origem === "pdv"),
    "toda venda deste arquivo veio do PDV; origem diferente significa que o alerta de pedido novo vai disparar no balcão"
  );
});

test("cortesia de balcão só é registrada sem pagamento", async () => {
  const desconto = { tipo: "pct", valor: 100 };
  const pedidosAntes = (await pedidosDaLoja()).length;
  const estoqueAntes = await saldoDoItem();
  const caixaAntes = await app.pedir("/api/caixa", { token: loja.token });

  const recusada = await app.pedir("/api/pdv/vender", { token: loja.token, corpo: vendaBalcao(1, { desconto }) });
  assert.equal(recusada.status, 400);
  assert.match(recusada.corpo.erro, /total zero/);
  assert.equal((await pedidosDaLoja()).length, pedidosAntes);
  assert.equal(await saldoDoItem(), estoqueAntes);
  const caixaAposRecusa = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(caixaAposRecusa.corpo.movimentos.length, caixaAntes.corpo.movimentos.length);

  const cortesia = await app.pedir("/api/pdv/vender", {
    token: loja.token, corpo: vendaBalcao(1, { desconto, pagamentos: [] }),
  });
  assert.equal(cortesia.status, 200);
  assert.equal(cortesia.corpo.pedido.total, 0);
  assert.equal((await pedidosDaLoja()).length, pedidosAntes + 1);
  assert.equal(await saldoDoItem(), estoqueAntes - 1);
  const caixaDepois = await app.pedir("/api/caixa", { token: loja.token });
  assert.equal(caixaDepois.corpo.movimentos.length, caixaAntes.corpo.movimentos.length);
});

test("o PDV é do Plano Completo: quem está no Essencial não entra", async () => {
  const r = await app.pedir("/api/pdv/vender", { token: essencial.token, corpo: vendaBalcao(1) });
  assert.equal(r.status, 403, "plano essencial conseguiu vender no PDV (status " + r.status + ")");
});

// Correção nº 6: caixa aberto em dia anterior (vencido) também barra os tipos
// que não pagam na hora. Envelhece o caixa direto no banco, como em
// comandas-abertas (T-02.02), porque não há como fazer isso pela API.
test("com o caixa vencido, Entrega é recusada e o estoque fica intacto", async () => {
  const emp = await db.query("SELECT id FROM empresas WHERE slug = $1", [loja.slug]);
  await db.query(
    "UPDATE caixas SET aberto_em = now() - interval '2 days' WHERE empresa_id = $1 AND status = 'aberto'",
    [emp.rows[0].id]
  );
  const saldoAntes = await saldoDoItem();
  const pedidosAntes = (await pedidosDaLoja()).length;
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: { itens: [{ id: ID_ITEM, qtd: 1 }], tipoEntrega: "Entrega", cliente: "Cliente Entrega", telefone: "11999990000", endereco: "Rua do Teste, 100" },
  });
  assert.equal(r.status, 400, "vendeu com caixa vencido: " + JSON.stringify(r.corpo));
  assert.match(String(r.corpo.erro || ""), /precisa ser fechado/i);
  assert.equal(await saldoDoItem(), saldoAntes, "a venda recusada mexeu no estoque");
  assert.equal((await pedidosDaLoja()).length, pedidosAntes, "a venda recusada criou pedido");
});
