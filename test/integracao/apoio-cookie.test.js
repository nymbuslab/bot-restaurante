// ---------------------------------------------------------------------------
// COOKIE NO APOIO HTTP — pedir() envia cookie e devolve os que a resposta grava.
//
// A pessoa identificada na Equipe viaja num cookie httpOnly (D-28), como o
// refresh token do login. Sem cookie no apoio, nenhuma bateria da Equipe
// conseguiria falar com o servidor como uma pessoa identificada.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("extrairCookies: lê nome e valor e ignora os atributos", () => {
  assert.deepEqual(app.extrairCookies(["rt=abc; Path=/api; HttpOnly"]), { rt: "abc" });
  assert.deepEqual(
    app.extrairCookies(["rt=abc; Path=/api", "sess=1; Path=/", "vazio=; Max-Age=0"]),
    { rt: "abc", sess: "1", vazio: "" }
  );
  assert.deepEqual(app.extrairCookies([]), {});
  assert.deepEqual(app.extrairCookies(undefined), {});
});

test("pedir: o login devolve setCookie com rt= e o pedido seguinte envia o header Cookie", async () => {
  const emp = await tenant.criarEmpresa("cookie");

  const login = await app.pedir("/api/login", { corpo: { email: emp.email, senha: emp.senha } });
  assert.equal(login.status, 200);
  assert.deepEqual(Object.keys(login).sort(), ["corpo", "setCookie", "status", "texto"]);
  assert.ok(login.setCookie.some((c) => /^rt=[^;]+/.test(c)), "login sem cookie rt");

  const cookies = app.extrairCookies(login.setCookie);
  assert.ok(cookies.rt, "rt vazio");

  // /api/refresh só renova a partir do cookie rt: sem ele recusa, com ele
  // devolve token novo. Prova que o header Cookie saiu do pedir().
  const sem = await app.pedir("/api/refresh", { corpo: {} });
  assert.notEqual(sem.status, 200);
  const com = await app.pedir("/api/refresh", { corpo: {}, cookie: { rt: cookies.rt, rtl: cookies.rtl } });
  assert.equal(com.status, 200);
  assert.ok(com.corpo.token, "refresh sem token com o cookie enviado");
});
