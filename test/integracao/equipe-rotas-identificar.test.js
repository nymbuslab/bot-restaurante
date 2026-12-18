// ---------------------------------------------------------------------------
// Rotas do modal de identificação (D-16, D-19, D-28, D-36): a lista de
// pessoas, a identificação por PIN, que grava o cookie da pessoa, e a troca de
// usuário, que encerra a sessão da pessoa sem derrubar o login do e-mail.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const PESSOAS = [
  { nome: "Ana", pin: "246810", papel: "Atendente" },
  { nome: "Gil", pin: "135791", papel: "Garçom" },
  { nome: "Rui", pin: "112233", papel: "Garçom" },
];

async function loja(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo);
  await equipe.prepararEquipe(emp, PESSOAS);
  return emp;
}

test("identificar com o PIN certo grava cookie httpOnly, Path=/api, SameSite=Lax e token de 43 caracteres", async () => {
  const emp = await loja("rotas-ident");
  const r = await app.pedir("/api/equipe/identificar", {
    token: emp.token, corpo: { usuarioId: emp.equipe.usuarios.Ana.id, pin: "246810" },
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.corpo.usuario, { id: emp.equipe.usuarios.Ana.id, nome: "Ana" });
  const linha = r.setCookie.find((c) => c.startsWith(equipe.COOKIE_EQUIPE + "="));
  assert.ok(linha, "sem cookie da Equipe");
  assert.match(linha, /HttpOnly/i);
  assert.match(linha, /Path=\/api(;|$)/);
  assert.match(linha, /SameSite=Lax/i);
  const valor = app.extrairCookies([linha])[equipe.COOKIE_EQUIPE];
  assert.equal(valor.length, 43);
  assert.ok(!JSON.stringify(r.corpo).includes(valor), "o token não volta no corpo");

  // O cookie identifica de verdade: rota que pede pessoa responde 200.
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: { [equipe.COOKIE_EQUIPE]: valor } })).status, 200);
});

test("PIN errado devolve 401 com as tentativas e o quinto erro bloqueia com 423", async () => {
  const emp = await loja("rotas-ident-erro");
  const corpo = { usuarioId: emp.equipe.usuarios.Gil.id, pin: "000000" };
  const primeira = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo });
  assert.equal(primeira.status, 401);
  assert.equal(primeira.corpo.tentativas, 1);
  assert.equal(primeira.setCookie.some((c) => c.startsWith(equipe.COOKIE_EQUIPE + "=") && !/Expires=Thu, 01 Jan 1970/.test(c)), false);
  let ultima;
  for (let i = 0; i < 4; i++) ultima = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo });
  assert.equal(ultima.status, 423);
  assert.ok(ultima.corpo.bloqueadoAte);
  const certo = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId: emp.equipe.usuarios.Gil.id, pin: "135791" } });
  assert.equal(certo.status, 423, "bloqueado recusa até o PIN certo");
});

test("trocar encerra a sessão no banco e o JWT do e-mail continua valendo", async () => {
  const emp = await loja("rotas-trocar");
  const s = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  const r = await app.pedir("/api/equipe/trocar", { token: emp.token, cookie: s.cookie, corpo: {} });
  assert.equal(r.status, 200);
  const linha = r.setCookie.find((c) => c.startsWith(equipe.COOKIE_EQUIPE + "="));
  assert.ok(linha && /Expires=Thu, 01 Jan 1970/.test(linha), "o cookie da pessoa expira");

  const hash = crypto.createHash("sha256").update(s.token).digest("hex");
  const sess = await db.query("select encerrada_em from public.equipe_sessoes where token_hash = $1", [hash]);
  assert.ok(sess.rows[0].encerrada_em, "sessão encerrada no banco");

  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: s.cookie })).status, 428);
  // O e-mail segue logado: a lista do modal responde com o mesmo JWT.
  assert.equal((await app.pedir("/api/equipe/pessoas", { token: emp.token })).status, 200);
});

test("pessoas lista só os ativos com { id, nome, bloqueado } e sem pin_hash", async () => {
  const emp = await loja("rotas-pessoas");
  await db.query("update public.equipe_usuarios set ativo = false where id = $1", [emp.equipe.usuarios.Rui.id]);
  await db.query("update public.equipe_usuarios set bloqueado_ate = now() + interval '5 minutes' where id = $1", [emp.equipe.usuarios.Gil.id]);

  const r = await app.pedir("/api/equipe/pessoas", { token: emp.token });
  assert.equal(r.status, 200);
  const lista = r.corpo.pessoas;
  assert.deepEqual(lista.map((p) => p.nome).sort(), ["Ana", "Gil"]);
  for (const p of lista) assert.deepEqual(Object.keys(p).sort(), ["bloqueado", "id", "nome"]);
  assert.equal(lista.find((p) => p.nome === "Gil").bloqueado, true);
  assert.equal(lista.find((p) => p.nome === "Ana").bloqueado, false);
  assert.ok(!r.texto.includes("pin"), "nada de pin na resposta");
});

test("o limitador de identificar é limitador(15, 30)", () => {
  const fonte = fs.readFileSync(path.join(__dirname, "..", "..", "src", "servidor.js"), "utf8");
  const def = fonte.match(/const (\w+)\s*=\s*limitador\(15, 30,/);
  assert.ok(def, "limitador(15, 30) não declarado");
  assert.match(fonte, new RegExp('app\\.post\\("/api/equipe/identificar", ' + def[1] + ", exigeAuth"));
});
