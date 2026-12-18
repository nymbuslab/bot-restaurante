// ---------------------------------------------------------------------------
// Permissões da comanda no detalhe (T-05.11, D-44): com a Equipe ligada, quem
// opera o PDV vê Cancelar e pede autorização na hora; com ela desligada, vale
// pedidos.cancelar do ator, que é o dono do e-mail.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

test("Equipe ligada: Atendente e Garçom veem cancelar true; receber segue caixa.receber", async () => {
  const emp = await lojaOperando("comanda-perm");
  const p = await vender(emp, emp.como.Ana());
  const ana = await app.pedir("/api/comandas/" + p.id, emp.como.Ana());
  assert.equal(ana.status, 200, JSON.stringify(ana.corpo));
  assert.equal(ana.corpo.operacao.permissoes.cancelar, true);
  assert.equal(ana.corpo.operacao.permissoes.receber, true);
  const gil = await app.pedir("/api/comandas/" + p.id, emp.como.Gil());
  assert.equal(gil.status, 200, JSON.stringify(gil.corpo));
  assert.equal(gil.corpo.operacao.permissoes.cancelar, true);
  assert.equal(gil.corpo.operacao.permissoes.receber, false);
});

test("Equipe desligada: o dono vê cancelar pelo atorPode", async () => {
  const emp = await lojaOperando("comanda-perm-off", { ligada: false });
  const p = await vender(emp, emp.dono());
  const r = await app.pedir("/api/comandas/" + p.id, emp.dono());
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.operacao.permissoes.cancelar, true);
});
