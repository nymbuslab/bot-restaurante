// ---------------------------------------------------------------------------
// Sair com a Equipe ligada encerra também a pessoa daquele aparelho (D-33) e
// expira o cookie dela. Sem o cookie, o logout segue como hoje.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

async function encerradaEm(token) {
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const r = await db.query("select encerrada_em from public.equipe_sessoes where token_hash = $1", [hash]);
  return r.rows[0].encerrada_em;
}

test("logout com o cookie da Equipe encerra a sessão da pessoa, expira o cookie e o mesmo cookie recebe 428", async () => {
  const emp = await equipe.criarEmpresa("logout-equipe");
  await equipe.prepararEquipe(emp, { nome: "Ana", pin: "246810", papel: "Atendente" });
  const s = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: s.cookie })).status, 200);

  const r = await app.pedir("/api/logout", { token: emp.token, cookie: s.cookie, corpo: {} });
  assert.equal(r.status, 200);
  assert.ok(await encerradaEm(s.token), "encerrada_em gravado");
  const linha = r.setCookie.find((c) => c.startsWith(equipe.COOKIE_EQUIPE + "="));
  assert.ok(linha, "Set-Cookie da Equipe ausente");
  assert.match(linha, /Expires=Thu, 01 Jan 1970/);
  assert.match(linha, /Path=\/api/);

  // O access token já emitido vale até o exp; a pessoa, não.
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: s.cookie })).status, 428);
});

test("logout sem o cookie da Equipe segue como hoje e não mexe na sessão de outro aparelho", async () => {
  const emp = await equipe.criarEmpresa("logout-sem");
  await equipe.prepararEquipe(emp, { nome: "Ana", pin: "246810", papel: "Atendente" });
  const outro = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);

  const r = await app.pedir("/api/logout", { token: emp.token, corpo: {} });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo, { ok: true });
  assert.equal(await encerradaEm(outro.token), null, "a pessoa do outro aparelho continua");
});
