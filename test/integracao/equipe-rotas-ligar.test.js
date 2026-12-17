// ---------------------------------------------------------------------------
// Estado, ligar e desligar a Equipe por HTTP (D-02, D-12, D-35, D-40). Ligar
// vale em qualquer plano; religar com Admin ativo não pede nome nem PIN e
// derruba as sessões de antes.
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

test("o dono liga com { nome, pin } numa loja Essencial, a próxima requisição sem cookie recebe 428 e desligar volta ao de hoje", async () => {
  const emp = await equipe.criarEmpresa("rotas-ligar"); // plano essencial
  const antes = await app.pedir("/api/equipe/estado", { token: emp.token });
  assert.equal(antes.status, 200);
  assert.deepEqual(antes.corpo, { ligada: false, eu: null });

  const ligou = await app.pedir("/api/equipe/ligar", { token: emp.token, corpo: { nome: "Dora", pin: "135790" } });
  assert.equal(ligou.status, 200);
  assert.equal(ligou.corpo.ligada, true);
  assert.equal(ligou.corpo.adminCriado, true);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token })).status, 428);

  const pessoas = await app.pedir("/api/equipe/pessoas", { token: emp.token });
  const dora = pessoas.corpo.pessoas.find((p) => p.nome === "Dora");
  const ident = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId: dora.id, pin: "135790" } });
  assert.equal(ident.status, 200);
  const cookie = app.extrairCookies(ident.setCookie);

  const estado = await app.pedir("/api/equipe/estado", { token: emp.token, cookie });
  assert.equal(estado.corpo.ligada, true);
  assert.equal(estado.corpo.eu.nome, "Dora");
  assert.equal(estado.corpo.eu.papel, "Admin");
  assert.equal(estado.corpo.eu.descontoMaxPct, null);
  assert.ok(estado.corpo.eu.permissoes.includes("equipe.gerenciar"));
  assert.deepEqual(Object.keys(estado.corpo.eu).sort(), ["descontoMaxPct", "nome", "papel", "permissoes"]);

  const desligou = await app.pedir("/api/equipe/desligar", { token: emp.token, cookie, corpo: {} });
  assert.equal(desligou.status, 200);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token })).status, 200);
  assert.deepEqual((await app.pedir("/api/equipe/estado", { token: emp.token, cookie })).corpo, { ligada: false, eu: null });
});

test("religar com Admin ativo aceita corpo vazio, não cria outro Admin e o cookie de antes recebe 428 (D-35, D-40)", async () => {
  const emp = await equipe.criarEmpresa("rotas-religar");
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "333333", papel: "Atendente" },
  ], { ligada: false });
  const ana = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);

  const r = await app.pedir("/api/equipe/ligar", { token: emp.token, corpo: {} });
  assert.equal(r.status, 200);
  assert.equal(r.corpo.adminCriado, false);
  const admins = await db.query(
    `select count(*)::int as n from public.equipe_usuarios u join public.equipe_papeis p on p.id = u.papel_id
      where u.empresa_id = $1 and p.admin`,
    [emp.empresaId]
  );
  assert.equal(admins.rows[0].n, 1);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: ana.cookie })).status, 428);
});

test("primeira ligação sem PIN devolve 400 e a Equipe continua desligada; Atendente não desliga", async () => {
  const emp = await equipe.criarEmpresa("rotas-ligar-sem-pin");
  const r = await app.pedir("/api/equipe/ligar", { token: emp.token, corpo: { nome: "Dora" } });
  assert.equal(r.status, 400);
  const e = await db.query("select equipe_ligada from public.empresas where id = $1", [emp.empresaId]);
  assert.equal(e.rows[0].equipe_ligada, false);

  const outra = await equipe.criarEmpresa("rotas-desligar-403");
  await equipe.prepararEquipe(outra, { nome: "Ana", pin: "333333", papel: "Atendente" });
  const ana = await equipe.criarSessao(outra, outra.equipe.usuarios.Ana.id);
  assert.equal((await app.pedir("/api/equipe/desligar", { token: outra.token, cookie: ana.cookie, corpo: {} })).status, 403);
  const eu = await app.pedir("/api/equipe/estado", { token: outra.token, cookie: ana.cookie });
  assert.equal(eu.corpo.eu.papel, "Atendente");
  assert.equal(eu.corpo.eu.descontoMaxPct, 5);
  assert.equal(eu.corpo.eu.permissoes.includes("equipe.gerenciar"), false);
});
