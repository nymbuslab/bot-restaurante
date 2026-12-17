// ---------------------------------------------------------------------------
// VAZAMENTO ENTRE EMPRESAS NA EQUIPE — sessão, pessoas e papéis de uma loja não
// valem nem aparecem em outra. Toda leitura e escrita da Equipe filtra por
// empresa_id; aqui isso é provado por HTTP, com duas lojas ligadas.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after, before } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

let A;
let B;

before(async () => {
  A = await equipe.criarEmpresa("iso-a");
  await equipe.prepararEquipe(A, [
    { nome: "Dora Alfa", pin: "111111", papel: "Admin" },
    { nome: "Ana Alfa", pin: "333333", papel: "Atendente" },
  ]);
  B = await equipe.criarEmpresa("iso-b");
  await equipe.prepararEquipe(B, [
    { nome: "Beto Beta", pin: "111111", papel: "Admin" },
    { nome: "Bia Beta", pin: "444444", papel: "Atendente" },
  ]);
  const doraA = await equipe.criarSessao(A, A.equipe.usuarios["Dora Alfa"].id);
  A.comAdmin = (extra = {}) => Object.assign({ token: A.token, cookie: doraA.cookie }, extra);
  A.cookieAdmin = doraA.cookie;
});

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

test("cookie de sessão da empresa A enviado com o JWT da empresa B devolve 428", async () => {
  assert.equal((await app.pedir("/api/pedidos", { token: A.token, cookie: A.cookieAdmin })).status, 200);
  const cruzado = await app.pedir("/api/pedidos", { token: B.token, cookie: A.cookieAdmin });
  assert.equal(cruzado.status, 428);
  assert.equal(cruzado.corpo.codigo, "identificacao_necessaria");
  const estado = await app.pedir("/api/equipe/estado", { token: B.token, cookie: A.cookieAdmin });
  assert.deepEqual(estado.corpo, { ligada: true, eu: null });
  assert.equal((await app.pedir("/api/equipe/trocar", { token: B.token, cookie: A.cookieAdmin, corpo: {} })).status, 428);
});

test("GET /api/equipe/pessoas e /usuarios da A não listam ninguém da B", async () => {
  const pessoas = await app.pedir("/api/equipe/pessoas", { token: A.token });
  assert.deepEqual(pessoas.corpo.pessoas.map((p) => p.nome).sort(), ["Ana Alfa", "Dora Alfa"]);
  assert.ok(!/Beta/.test(pessoas.texto));
  const usuarios = await app.pedir("/api/equipe/usuarios", A.comAdmin());
  assert.ok(!/Beta/.test(usuarios.texto));
  const papeis = await app.pedir("/api/equipe/papeis", A.comAdmin());
  const idsB = Object.values(B.equipe.papeis).map((p) => p.id);
  assert.ok(papeis.corpo.papeis.every((p) => !idsB.includes(p.id)));
});

test("o Admin da A recebe 404 ao ler, editar e apagar pessoa ou papel da B, e nada muda na B", async () => {
  const bia = B.equipe.usuarios["Bia Beta"].id;
  const papelB = B.equipe.papeis.Atendente.id;
  const casos = [
    ["/api/equipe/usuarios/" + bia, { metodo: "PUT", corpo: { nome: "Invadida" } }],
    ["/api/equipe/usuarios/" + bia + "/pin", { corpo: { pin: "989898" } }],
    ["/api/equipe/usuarios/" + bia + "/desativar", { corpo: {} }],
    ["/api/equipe/usuarios/" + bia + "/ativar", { corpo: {} }],
    ["/api/equipe/usuarios/" + bia + "/desbloquear", { corpo: {} }],
    ["/api/equipe/usuarios/" + bia, { metodo: "DELETE" }],
    ["/api/equipe/papeis/" + papelB, { metodo: "PUT", corpo: { permissoes: [] } }],
    ["/api/equipe/papeis/" + papelB, { metodo: "DELETE" }],
    ["/api/equipe/usuarios", { corpo: { nome: "Intrusa", pin: "676767", papelId: papelB } }],
  ];
  for (const [rota, extra] of casos) {
    const r = await app.pedir(rota, A.comAdmin(extra));
    assert.equal(r.status, 404, (extra.metodo || "POST") + " " + rota);
  }
  // Identificar uma pessoa da B com o JWT da A também não acha ninguém.
  const ident = await app.pedir("/api/equipe/identificar", { token: A.token, corpo: { usuarioId: bia, pin: "444444" } });
  assert.equal(ident.status, 404);
  const recup = await app.pedir("/api/equipe/recuperar-pin", {
    token: A.token, corpo: { usuarioId: B.equipe.usuarios["Beto Beta"].id, senha: A.senha, novoPin: "565656" },
  });
  assert.equal(recup.status, 404);

  const u = await db.query("select nome, ativo from public.equipe_usuarios where id = $1", [bia]);
  assert.deepEqual(u.rows[0], { nome: "Bia Beta", ativo: true });
  const p = await db.query("select permissoes from public.equipe_papeis where id = $1", [papelB]);
  assert.ok(p.rows[0].permissoes.includes("caixa.ver"));
  const intrusa = await db.query("select count(*)::int as n from public.equipe_usuarios where nome = 'Intrusa'");
  assert.equal(intrusa.rows[0].n, 0);
  assert.equal((await app.pedir("/api/equipe/identificar", { token: B.token, corpo: { usuarioId: bia, pin: "444444" } })).status, 200);
});
