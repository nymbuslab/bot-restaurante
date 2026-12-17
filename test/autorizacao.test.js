// Regras de autorização na hora (D-05, D-06, D-08, D-09, D-10, D-26).
// Lógica pura: quem tem a permissão faz direto; quem não tem pede o PIN de quem
// tem. Suprimento não oferece autorização (D-05).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const A = require("../src/autorizacao");
const P = require("../public/equipe-permissoes");

const atendente = { admin: false, permissoes: P.PADRAO.Atendente.permissoes, descontoMaxPct: 5 };
const supervisor = { admin: false, permissoes: P.PADRAO.Supervisor.permissoes, descontoMaxPct: 20 };
const admin = { admin: true, permissoes: [], descontoMaxPct: null };
const garcom = { admin: false, permissoes: P.PADRAO["Garçom"].permissoes, descontoMaxPct: 0 };

test("lê o catálogo do public/equipe-permissoes.js e lança com permissão fora dele", () => {
  assert.equal(A.tem(supervisor, "caixa.sangria"), true);
  assert.throws(() => A.tem(supervisor, "xpto"), /fora do catálogo/);
  assert.throws(() => A.tem(supervisor, "caixa.movimentar"), /fora do catálogo/);
  assert.throws(() => A.precisaAutorizacao("acao-inventada", supervisor), /ação desconhecida/);
  Object.values(A.ACOES).forEach((a) => {
    if (a.permissao) assert.equal(P.ehPermissao(a.permissao), true, a.permissao);
  });
});

test("sangria pede autorização a quem não tem caixa.sangria; suprimento é negado sem oferecer (D-05)", () => {
  assert.deepEqual(A.precisaAutorizacao("sangria", atendente), { precisa: true, permissao: "caixa.sangria" });
  assert.deepEqual(A.precisaAutorizacao("suprimento", atendente), { precisa: false, negado: true });
  assert.deepEqual(A.precisaAutorizacao("sangria", supervisor), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("suprimento", supervisor), { precisa: false });
});

test("cancelar pede pedidos.cancelar", () => {
  assert.deepEqual(A.precisaAutorizacao("cancelar", atendente), { precisa: true, permissao: "pedidos.cancelar" });
  assert.deepEqual(A.precisaAutorizacao("cancelar", supervisor), { precisa: false });
});

test("estornar no caixa pede caixa.estornar e o estorno do Receber pede receber.estornar (D-06)", () => {
  assert.deepEqual(A.precisaAutorizacao("estornar", atendente), { precisa: true, permissao: "caixa.estornar" });
  assert.deepEqual(A.precisaAutorizacao("estornar_receber", atendente), { precisa: true, permissao: "receber.estornar" });
  assert.deepEqual(A.precisaAutorizacao("estornar", supervisor), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("estornar_receber", supervisor), { precisa: false });
});

test("desconto acima do limite do papel pede autorização; dentro dele, não (D-08)", () => {
  assert.deepEqual(A.precisaAutorizacao("desconto", atendente, { pct: 5 }), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("desconto", atendente, { pct: 8 }), { precisa: true, permissao: null, pct: 8 });
  assert.deepEqual(A.precisaAutorizacao("desconto", garcom, { pct: 0 }), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("desconto", garcom, { pct: 0.5 }), { precisa: true, permissao: null, pct: 0.5 });
  assert.deepEqual(A.precisaAutorizacao("desconto", admin, { pct: 100 }), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("desconto", supervisor, { pct: 20 }), { precisa: false });
  assert.deepEqual(A.precisaAutorizacao("desconto", supervisor, {}), { precisa: false }, "sem desconto não pede nada");
});

test("A Prazo com conta vencida pede receber.liberar_credito (D-09)", () => {
  assert.deepEqual(A.precisaAutorizacao("aprazo_vencido", atendente), { precisa: true, permissao: "receber.liberar_credito" });
  assert.deepEqual(A.precisaAutorizacao("aprazo_vencido", supervisor), { precisa: false });
});

test("A Prazo acima do limite pede receber.liberar_credito", () => {
  assert.deepEqual(A.precisaAutorizacao("aprazo_limite", atendente), { precisa: true, permissao: "receber.liberar_credito" });
  assert.deepEqual(A.precisaAutorizacao("aprazo_limite", supervisor), { precisa: false });
});

test("Admin faz tudo direto", () => {
  Object.keys(A.ACOES).forEach((acao) => {
    assert.deepEqual(A.precisaAutorizacao(acao, admin, { pct: 50 }), { precisa: false }, acao);
  });
});

test("podeAutorizar: quem tem a permissão autoriza (D-10); no desconto, quem cobre o percentual", () => {
  assert.equal(A.podeAutorizar("sangria", supervisor), true);
  assert.equal(A.podeAutorizar("sangria", atendente), false);
  assert.equal(A.podeAutorizar("suprimento", supervisor), false, "suprimento não tem autorização");
  assert.equal(A.podeAutorizar("desconto", supervisor, { pct: 20 }), true);
  assert.equal(A.podeAutorizar("desconto", supervisor, { pct: 21 }), false);
  assert.equal(A.podeAutorizar("desconto", admin, { pct: 100 }), true);
  assert.equal(A.podeAutorizar("aprazo_vencido", atendente), false);
  assert.equal(A.podeAutorizar("aprazo_vencido", admin), true);
});

test("ator sem dados não ganha nada", () => {
  assert.deepEqual(A.precisaAutorizacao("sangria", null), { precisa: true, permissao: "caixa.sangria" });
  assert.deepEqual(A.precisaAutorizacao("desconto", {}, { pct: 1 }), { precisa: true, permissao: null, pct: 1 });
  assert.equal(A.podeAutorizar("sangria", null), false);
});
