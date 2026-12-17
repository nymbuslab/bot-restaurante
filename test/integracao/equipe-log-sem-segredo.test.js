// ---------------------------------------------------------------------------
// PIN e token fora do log (T-06.01, D-20): identificar (certo e errado),
// cancelar com autorização e recuperar o PIN com senha errada, com o console e
// a saída do processo capturados. Nenhuma linha pode ter o PIN nem o token.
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

function capturar() {
  const linhas = [];
  const originais = {};
  for (const n of ["log", "warn", "error", "info", "debug"]) {
    originais[n] = console[n];
    console[n] = (...a) => { linhas.push(a.map((x) => (x instanceof Error ? x.stack : typeof x === "string" ? x : JSON.stringify(x))).join(" ")); };
  }
  const escritas = { out: process.stdout.write, err: process.stderr.write };
  process.stdout.write = function (c, ...r) { linhas.push(String(c)); return escritas.out.call(process.stdout, c, ...r); };
  process.stderr.write = function (c, ...r) { linhas.push(String(c)); return escritas.err.call(process.stderr, c, ...r); };
  return {
    linhas,
    parar() {
      Object.assign(console, originais);
      process.stdout.write = escritas.out;
      process.stderr.write = escritas.err;
    },
  };
}

test("identificar, cancelar com autorização e recuperar PIN não deixam PIN nem token no log", async () => {
  const emp = await lojaOperando("log-sem-segredo");
  const p = await vender(emp, emp.como.Ana());
  const cap = capturar();
  let cookies = [];
  try {
    const errado = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId: emp.id.Gil, pin: "999999" } });
    assert.equal(errado.status, 401);
    const certo = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId: emp.id.Ana, pin: emp.pin.Ana } });
    assert.equal(certo.status, 200, JSON.stringify(certo.corpo));
    cookies = certo.setCookie;
    const cancelar = await app.pedir("/api/pedidos/" + p.id + "/cancelar",
      emp.como.Ana({ corpo: { autorizacao: emp.autorizacaoDe("Bruno") } }));
    assert.equal(cancelar.status, 200, JSON.stringify(cancelar.corpo));
    const rec = await app.pedir("/api/equipe/recuperar-pin",
      emp.como.Dora({ corpo: { usuarioId: emp.id.Dora, senha: "senha-errada-do-teste", novoPin: "565656" } }));
    assert.equal(rec.status, 401);
  } finally {
    cap.parar();
  }
  const tokenSessao = (cookies.join(";").match(/equipe=([^;]+)/) || [])[1];
  assert.ok(tokenSessao, "a identificação devolveu o cookie da pessoa");
  const segredos = [emp.pin.Ana, emp.pin.Bruno, "999999", "565656", "senha-errada-do-teste", tokenSessao, emp.token];
  const texto = cap.linhas.join("\n");
  for (const s of segredos) assert.ok(!texto.includes(s), "o log tem um segredo (" + s.length + " caracteres)");
});
