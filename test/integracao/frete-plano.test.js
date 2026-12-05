// ---------------------------------------------------------------------------
// FRETE POR PLANO (feature 001-downgrade-frete-avancado, correção nº 4).
//
// O plano só era conferido ao SALVAR a configuração: quem caía para o Essencial
// seguia cobrando por raio ou bairro no cardápio web. Agora o frete de cada
// cobrança é decidido pelo plano na hora (`freteEfetivo`), a configuração salva
// fica intacta e volta a valer no Completo, e taxa fixa zero com modo avançado
// salvo deixa a Entrega indisponível em vez de virar entrega grátis.
//
// Cobre os três pontos do cardápio web (vitrine, frete do checkout, pedido) e o
// salvar da configuração. O PDV fica de fora por construção (roadmap D-10;
// travado em test/frete-porteiros.test.js).
//
// O ambiente de teste não tem chave do serviço de mapa, então o Completo é
// exercitado com frete por BAIRRO (não precisa geocodificar).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const empresas = require("../../src/empresas");

const PRECO = 10;
const ID_ITEM = 101;

let rebaixada; // Essencial com raio salvo e taxa fixa R$ 7,00
let semTaxa;   // Essencial com bairro salvo e taxa fixa zero
let completa;  // Completo com bairro (sem mudança de comportamento)

const CFG_RAIO = {
  atendimento: { aberto: true, taxaEntrega: 7 },
  frete: { modo: "raio", raio: { coordEmpresa: { lat: -23.56, lon: -46.65 }, enderecoBase: "x", faixas: [{ ini: 0, fim: 5, valor: 8 }], foraDaArea: "bloqueia" } },
};
const CFG_BAIRRO = (taxa) => ({
  atendimento: { aberto: true, taxaEntrega: taxa },
  frete: { modo: "bairro", bairro: { faixas: [{ nome: "Centro", valor: 6 }], foraDaArea: "bloqueia" } },
});

async function loja(rotulo, plano, config) {
  const emp = await tenant.criarEmpresa(rotulo, { plano });
  await tenant.prepararLoja(emp, {
    cardapio: tenant.cardapioDeUmItem({ idItem: ID_ITEM, nome: "Prato da " + rotulo, preco: PRECO }),
    config,
  });
  return emp;
}

before(async () => {
  rebaixada = await loja("frete-rebaixada", "essencial", CFG_RAIO);
  semTaxa = await loja("frete-sem-taxa", "essencial", CFG_BAIRRO(0));
  completa = await loja("frete-completa", "completo", CFG_BAIRRO(0));
});

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

function pedido(tipoEntrega, extra = {}) {
  return Object.assign({
    cliente: "Cliente de Teste",
    telefone: "11999990000",
    tipoEntrega,
    pagamento: "Dinheiro",
    itens: [{ id: ID_ITEM, qtd: 1 }],
  }, tipoEntrega === "Entrega" ? { endereco: "Rua do Teste, 100", enderecoCampos: { numero: "100", bairro: "Centro" } } : {}, extra);
}

async function taxaGravada(emp, numero) {
  const r = await app.pedir("/api/pedidos", { token: emp.token });
  assert.equal(r.status, 200, "não consegui reler os pedidos (status " + r.status + ")");
  const lista = Array.isArray(r.corpo) ? r.corpo : r.corpo.pedidos || [];
  const p = lista.find((x) => Number(x.numero) === Number(numero));
  assert.ok(p, "pedido " + numero + " não apareceu no painel");
  return Number(p.taxaEntrega);
}

// ---- T009: rebaixado com raio salvo cobra a taxa fixa ----

test("rebaixado com raio salvo: a vitrine mostra frete fixo de R$ 7,00", async () => {
  const r = await app.pedir("/api/c/" + rebaixada.slug);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.frete, { modo: "fixo", taxaFixa: 7 });
});

test("rebaixado com raio salvo: o frete do checkout devolve R$ 7,00 sem calcular distância", async () => {
  const r = await app.pedir("/api/c/" + rebaixada.slug + "/frete", { corpo: { cep: "01001000", numero: "1" } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.entrega_disponivel, true);
  assert.equal(Number(r.corpo.valor_frete), 7);
  assert.equal(r.corpo.distancia_km, undefined, "no modo fixo não há distância");
});

test("rebaixado com raio salvo: pedido de Entrega a qualquer distância grava taxa de R$ 7,00", async () => {
  const r = await app.pedir("/api/c/" + rebaixada.slug + "/pedido", { corpo: pedido("Entrega") });
  assert.equal(r.status, 200, "pedido recusado: " + JSON.stringify(r.corpo));
  assert.equal(await taxaGravada(rebaixada, r.corpo.numero), 7);
});

// ---- T010: taxa zero desliga a Entrega; Completo não muda ----

test("rebaixado com bairro salvo e taxa zero: vitrine marca a Entrega como indisponível", async () => {
  const r = await app.pedir("/api/c/" + semTaxa.slug);
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.frete, { modo: "fixo", taxaFixa: 0, entregaIndisponivel: true });
});

test("rebaixado com taxa zero: o frete do checkout responde sem_taxa", async () => {
  const r = await app.pedir("/api/c/" + semTaxa.slug + "/frete", { corpo: { bairro: "Centro" } });
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.entrega_disponivel, false);
  assert.equal(r.corpo.motivo, "sem_taxa");
  assert.match(String(r.corpo.mensagem), /não está fazendo entregas/);
});

test("rebaixado com taxa zero: pedido de Entrega é recusado (409) sem gravar", async () => {
  const antes = await app.pedir("/api/pedidos", { token: semTaxa.token });
  const qtdAntes = (Array.isArray(antes.corpo) ? antes.corpo : antes.corpo.pedidos || []).length;
  const r = await app.pedir("/api/c/" + semTaxa.slug + "/pedido", { corpo: pedido("Entrega") });
  assert.equal(r.status, 409, "aceitou Entrega sem taxa: " + JSON.stringify(r.corpo));
  assert.match(String(r.corpo.erro), /não está fazendo entregas/);
  const depois = await app.pedir("/api/pedidos", { token: semTaxa.token });
  assert.equal((Array.isArray(depois.corpo) ? depois.corpo : depois.corpo.pedidos || []).length, qtdAntes);
});

test("rebaixado com taxa zero: pedido de Retirada continua aceito", async () => {
  const r = await app.pedir("/api/c/" + semTaxa.slug + "/pedido", { corpo: pedido("Retirada") });
  assert.equal(r.status, 200, "recusou Retirada: " + JSON.stringify(r.corpo));
});

test("Completo com bairro: cobra a taxa do bairro, mesmo com taxa fixa zero", async () => {
  const r = await app.pedir("/api/c/" + completa.slug + "/pedido", { corpo: pedido("Entrega") });
  assert.equal(r.status, 200, "pedido recusado: " + JSON.stringify(r.corpo));
  assert.equal(await taxaGravada(completa, r.corpo.numero), 6);
});

test("Completo com bairro: bairro não atendido continua recusado como fora da área", async () => {
  const r = await app.pedir("/api/c/" + completa.slug + "/pedido", {
    corpo: pedido("Entrega", { enderecoCampos: { numero: "1", bairro: "Bairro Que Nao Existe" } }),
  });
  assert.equal(r.status, 409, JSON.stringify(r.corpo));
  assert.doesNotMatch(String(r.corpo.erro), /não está fazendo entregas/);
});

// ---- T011: salvar no Essencial guarda o modo; voltar ao Completo restaura ----

test("salvar a configuração no Essencial guarda o modo raio (sem trocar para fixo em silêncio)", async () => {
  const atual = await app.pedir("/api/config", { token: rebaixada.token });
  assert.equal(atual.status, 200);
  const cfg = atual.corpo;
  cfg.frete = Object.assign({}, cfg.frete, { modo: "raio" });
  const r = await app.pedir("/api/config", { token: rebaixada.token, metodo: "PUT", corpo: cfg });
  assert.equal(r.status, 200, "falha ao salvar: " + JSON.stringify(r.corpo));
  const depois = await app.pedir("/api/config", { token: rebaixada.token });
  assert.equal(depois.corpo.frete.modo, "raio", "o modo salvo virou " + depois.corpo.frete.modo);
  assert.equal(depois.corpo.frete.raio.faixas.length, 1, "as faixas salvas sumiram");
});

test("voltar ao Completo restaura o frete avançado sem nova edição", async () => {
  await empresas.atualizarAssinatura(semTaxa.slug, { status: "cortesia", plano: "completo" });
  const r = await app.pedir("/api/c/" + semTaxa.slug + "/pedido", { corpo: pedido("Entrega") });
  assert.equal(r.status, 200, "pedido recusado: " + JSON.stringify(r.corpo));
  assert.equal(await taxaGravada(semTaxa, r.corpo.numero), 6, "tinha que cobrar a taxa do bairro salvo");
});
