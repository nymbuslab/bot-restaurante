// ---------------------------------------------------------------------------
// Rotas de papéis da Equipe (D-07, D-08, D-25): o Admin lista, cria, edita e
// exclui. A permissão nova vale na requisição seguinte de quem já está
// identificado, sem identificar de novo (D-03).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

async function loja(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo, { plano: "completo" });
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "333333", papel: "Atendente" },
  ]);
  const dora = await equipe.criarSessao(emp, emp.equipe.usuarios.Dora.id);
  const ana = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  emp.comAdmin = (extra = {}) => Object.assign({ token: emp.token, cookie: dora.cookie }, extra);
  emp.comAna = (extra = {}) => Object.assign({ token: emp.token, cookie: ana.cookie }, extra);
  return emp;
}

test("Admin tira caixa.ver do Atendente e a Atendente já identificada recebe 403 na requisição seguinte", async () => {
  const emp = await loja("rotas-papel");
  assert.equal((await app.pedir("/api/caixa", emp.comAna())).status, 200);

  const lista = await app.pedir("/api/equipe/papeis", emp.comAdmin());
  assert.equal(lista.status, 200);
  const atendente = lista.corpo.papeis.find((p) => p.nome === "Atendente");
  assert.ok(atendente.permissoes.includes("caixa.ver"));
  assert.equal(atendente.descontoMaxPct, 5);

  const novas = atendente.permissoes.filter((p) => p !== "caixa.ver");
  const r = await app.pedir("/api/equipe/papeis/" + atendente.id, emp.comAdmin({ metodo: "PUT", corpo: { permissoes: novas } }));
  assert.equal(r.status, 200);
  assert.equal(r.corpo.papel.permissoes.includes("caixa.ver"), false);

  assert.equal((await app.pedir("/api/caixa", emp.comAna())).status, 403);
});

test("desconto de 120% devolve 400 e o papel continua como estava", async () => {
  const emp = await loja("rotas-papel-desc");
  const id = emp.equipe.papeis.Atendente.id;
  const r = await app.pedir("/api/equipe/papeis/" + id, emp.comAdmin({ metodo: "PUT", corpo: { descontoMaxPct: 120 } }));
  assert.equal(r.status, 400);
  const d = await db.query("select desconto_max_pct from public.equipe_papeis where id = $1", [id]);
  assert.equal(Number(d.rows[0].desconto_max_pct), 5);
});

test("Admin cria e exclui um papel; o Atendente recebe 403 nas rotas de papéis", async () => {
  const emp = await loja("rotas-papel-ciclo");
  const criado = await app.pedir("/api/equipe/papeis", emp.comAdmin({
    corpo: { nome: "Caixa", permissoes: ["caixa.ver", "caixa.receber"], descontoMaxPct: 10 },
  }));
  assert.equal(criado.status, 201);
  assert.deepEqual(criado.corpo.papel.permissoes, ["caixa.ver", "caixa.receber"]);
  const id = criado.corpo.papel.id;

  for (const [rota, extra] of [
    ["/api/equipe/papeis", {}],
    ["/api/equipe/papeis", { corpo: { nome: "Outro" } }],
    ["/api/equipe/papeis/" + id, { metodo: "PUT", corpo: { nome: "Y" } }],
    ["/api/equipe/papeis/" + id, { metodo: "DELETE" }],
  ]) {
    assert.equal((await app.pedir(rota, emp.comAna(extra))).status, 403, rota);
  }

  assert.equal((await app.pedir("/api/equipe/papeis/" + id, emp.comAdmin({ metodo: "DELETE" }))).status, 200);
  const n = await db.query("select count(*)::int as n from public.equipe_papeis where id = $1", [id]);
  assert.equal(n.rows[0].n, 0);
});
