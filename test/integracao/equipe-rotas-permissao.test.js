// ---------------------------------------------------------------------------
// Mapa rota → permissão da D-32 por HTTP, com pessoas identificadas: o
// Atendente vê o caixa mas não estorna nem mexe em título; o Garçom não
// vincula pagamento. O texto das rotas é conferido em test/permissoes-rotas.test.js.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const QUALQUER_UUID = "00000000-0000-4000-8000-000000000001";

test("Atendente: 200 em GET /api/caixa, 403 no estorno do caixa e no ajuste de título; Garçom: 403 ao vincular pagamento", async () => {
  const emp = await equipe.criarEmpresa("rotas-perm", { plano: "completo" });
  await equipe.prepararEquipe(emp, [
    { nome: "Ana", pin: "246810", papel: "Atendente" },
    { nome: "Gil", pin: "135791", papel: "Garçom" },
  ]);
  const ana = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  const gil = await equipe.criarSessao(emp, emp.equipe.usuarios.Gil.id);
  const comAna = { token: emp.token, cookie: ana.cookie };
  const comGil = { token: emp.token, cookie: gil.cookie };

  assert.equal((await app.pedir("/api/caixa", comAna)).status, 200);
  assert.equal((await app.pedir("/api/caixa/estornar/1", Object.assign({ corpo: {} }, comAna))).status, 403);
  assert.equal(
    (await app.pedir("/api/receber/titulos/" + QUALQUER_UUID, Object.assign({ metodo: "PATCH", corpo: {} }, comAna))).status,
    403
  );
  assert.equal(
    (await app.pedir("/api/pedidos/1/pagamento", Object.assign({ metodo: "PATCH", corpo: {} }, comGil))).status,
    403
  );
  // O Atendente recebe no Contas a Receber (receber.ver).
  assert.equal((await app.pedir("/api/receber/status", comAna)).status, 200);
});
