// ---------------------------------------------------------------------------
// Caracterização: o que cada porta de lançamento responde ao recusar uma rodada.
//
// O mesmo fluxo (recalcular, conferir estoque, baixar, gravar) vive em quatro
// rotas, e elas NÃO respondem igual. Este arquivo fixa as respostas de hoje
// antes de o fluxo ser extraído para src/lancamento.js, para provar que a
// extração não mudou nada. Algumas diferenças parecem erro (o cardápio web
// responde 400 onde as outras respondem 409), e mesmo assim ficam fixadas como
// estão: igualar é mudança de comportamento, registrada à parte.
//
// Em todo caso recusado, o saldo do item tem que continuar o mesmo.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

const PRECO = 10;
const ID_CONTROLADO = 101; // com controle de estoque
const ID_LIVRE = 102;      // sem controle (para o teto de quantidade)
const ESTOQUE = 3;

let loja;
let mesaId;

before(async () => {
  loja = await tenant.criarEmpresa("lancamento", { plano: "completo" });
  await tenant.prepararLoja(loja, {
    cardapio: {
      categorias: [
        {
          nome: "Categoria do Teste",
          ativo: true,
          itens: [
            { id: ID_CONTROLADO, nome: "Controlado da " + loja.marca, preco: PRECO, disponivel: true, estoque: ESTOQUE },
            { id: ID_LIVRE, nome: "Livre da " + loja.marca, preco: PRECO, disponivel: true },
          ],
        },
      ],
      grupos: [],
    },
  });
  const cfg = await app.pedir("/api/mesas/config", {
    token: loja.token,
    corpo: { nomes: ["Mesa 1"], taxaServico: 0 },
  });
  assert.equal(cfg.status, 200, "falha ao criar a mesa: " + JSON.stringify(cfg.corpo));
  const lista = await app.pedir("/api/mesas", { token: loja.token });
  const mesas = Array.isArray(lista.corpo) ? lista.corpo : lista.corpo.mesas || [];
  mesaId = mesas[0].id;
  const abrir = await app.pedir("/api/mesas/" + mesaId + "/abrir", { token: loja.token, corpo: { pessoas: 1 } });
  assert.equal(abrir.status, 200, "falha ao abrir a mesa: " + JSON.stringify(abrir.corpo));
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

async function saldo() {
  const r = await app.pedir("/api/cardapio", { token: loja.token });
  assert.equal(r.status, 200, "GET /api/cardapio respondeu " + r.status);
  const cardapio = r.corpo && r.corpo.categorias ? r.corpo : r.corpo.cardapio;
  const item = cardapio.categorias[0].itens.find((i) => Number(i.id) === ID_CONTROLADO);
  return Number(item.estoque);
}

test("cardápio web: estoque insuficiente responde 400 e não baixa", async () => {
  const r = await app.pedir("/api/c/" + loja.slug + "/pedido", {
    corpo: {
      cliente: "Cliente de Teste",
      telefone: "11999990000",
      tipoEntrega: "Retirada",
      pagamento: "Dinheiro",
      itens: [{ id: ID_CONTROLADO, qtd: ESTOQUE + 1 }],
    },
  });
  assert.equal(r.status, 400, "status mudou: " + r.status + " " + JSON.stringify(r.corpo));
  assert.equal(await saldo(), ESTOQUE);
});

test("mesa: estoque insuficiente responde 409 e não baixa", async () => {
  const r = await app.pedir("/api/mesas/" + mesaId + "/pedido", {
    token: loja.token,
    corpo: { itens: [{ id: ID_CONTROLADO, qtd: ESTOQUE + 1 }] },
  });
  assert.equal(r.status, 409, "status mudou: " + r.status + " " + JSON.stringify(r.corpo));
  assert.equal(await saldo(), ESTOQUE);
});

test("mesa: acima do teto de quantidade responde 400 citando o máximo", async () => {
  const r = await app.pedir("/api/mesas/" + mesaId + "/pedido", {
    token: loja.token,
    corpo: { itens: [{ id: ID_LIVRE, qtd: 150 }] },
  });
  assert.equal(r.status, 400, "status mudou: " + r.status + " " + JSON.stringify(r.corpo));
  assert.match(String(r.corpo.erro), /99/);
});

test("PDV: acima do teto de quantidade responde 400 citando o máximo", async () => {
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: { itens: [{ id: ID_LIVRE, qtd: 150 }], tipoEntrega: "Retirada" },
  });
  assert.equal(r.status, 400, "status mudou: " + r.status + " " + JSON.stringify(r.corpo));
  assert.match(String(r.corpo.erro), /99/);
});

test("PDV: item fora do cardápio responde 400 (recálculo lança, catch da rota trata)", async () => {
  const r = await app.pedir("/api/pdv/vender", {
    token: loja.token,
    corpo: { itens: [{ id: 999999, qtd: 1 }], tipoEntrega: "Retirada" },
  });
  assert.equal(r.status, 400, "status mudou: " + r.status + " " + JSON.stringify(r.corpo));
  assert.match(String(r.corpo.erro), /indisponível/i);
});

test("mesa: lançamento válido baixa o estoque (caminho feliz pelo mesmo fluxo)", async () => {
  const r = await app.pedir("/api/mesas/" + mesaId + "/pedido", {
    token: loja.token,
    corpo: { itens: [{ id: ID_CONTROLADO, qtd: 1 }] },
  });
  assert.equal(r.status, 200, "falha ao lançar: " + JSON.stringify(r.corpo));
  assert.equal(await saldo(), ESTOQUE - 1);
});
