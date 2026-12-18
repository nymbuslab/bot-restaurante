// ---------------------------------------------------------------------------
// exigePermissaoOuAutorizacao (D-26): quem não tem a permissão da ação sensível
// recebe 403 autorizacao_necessaria e passa mandando no corpo o
// { usuarioId, pin } de quem pode liberar. Com a Equipe desligada, nada muda.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

async function status(emp, id) {
  const r = await db.query("select status from public.pedidos where empresa_id = $1 and id = $2", [emp.empresaId, id]);
  return r.rows[0] && r.rows[0].status;
}

test("Atendente cancela só com o PIN do Supervisor no corpo", async () => {
  const emp = await lojaOperando("porteiro-aut");
  const pedido = await vender(emp, emp.como.Ana());

  const sem = await app.pedir("/api/pedidos/" + pedido.id + "/cancelar", emp.como.Ana({ corpo: {} }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.permissao, "pedidos.cancelar");
  const errado = await app.pedir("/api/pedidos/" + pedido.id + "/cancelar", emp.como.Ana({
    corpo: { autorizacao: { usuarioId: emp.id.Bruno, pin: "000000" } },
  }));
  assert.equal(errado.status, 401);
  const semPoder = await app.pedir("/api/pedidos/" + pedido.id + "/cancelar", emp.como.Ana({
    corpo: { autorizacao: emp.autorizacaoDe("Gil") },
  }));
  assert.equal(semPoder.status, 403);
  assert.equal(semPoder.corpo.erro, "Essa pessoa não pode autorizar.");
  assert.notEqual(await status(emp, pedido.id), "cancelado");

  const com = await app.pedir("/api/pedidos/" + pedido.id + "/cancelar", emp.como.Ana({
    corpo: { autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  assert.equal(await status(emp, pedido.id), "cancelado");
});

test("com a Equipe desligada o dono cancela sem autorização, como hoje", async () => {
  const emp = await lojaOperando("porteiro-aut-off", { ligada: false });
  const pedido = await vender(emp, emp.dono());
  const r = await app.pedir("/api/pedidos/" + pedido.id + "/cancelar", emp.dono({ corpo: {} }));
  assert.equal(r.status, 200);
  assert.equal(await status(emp, pedido.id), "cancelado");
});

test("a 31ª tentativa de autorizar do mesmo IP em 15 minutos recebe 429", async () => {
  const emp = await lojaOperando("porteiro-aut-429", { caixa: false });
  const ip = { "Fly-Client-IP": "203.0.113.77" };
  for (let i = 1; i <= 30; i++) {
    const r = await app.pedir("/api/pedidos/999999/cancelar", emp.como.Ana({ cabecalhos: ip, corpo: { autorizacao: { usuarioId: "x", pin: "x" } } }));
    assert.notEqual(r.status, 429, "tentativa " + i);
  }
  const r31 = await app.pedir("/api/pedidos/999999/cancelar", emp.como.Ana({ cabecalhos: ip, corpo: { autorizacao: { usuarioId: "x", pin: "x" } } }));
  assert.equal(r31.status, 429);
  // Outro IP segue livre, e cancelar sem autorização não conta no balde.
  const outro = await app.pedir("/api/pedidos/999999/cancelar", emp.como.Ana({ cabecalhos: { "Fly-Client-IP": "203.0.113.78" }, corpo: {} }));
  assert.equal(outro.status, 403);
});
