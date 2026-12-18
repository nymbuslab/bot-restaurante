// ---------------------------------------------------------------------------
// Rotas de usuários da Equipe (D-11, D-20): só quem tem equipe.gerenciar (o
// Admin) lista, cria, edita, ativa, desativa, exclui, desbloqueia e redefine
// PIN. Desativar derruba a pessoa na hora (D-03). PIN nunca sai na resposta.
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

const PESSOAS = [
  { nome: "Dora", pin: "111111", papel: "Admin" },
  { nome: "Bia", pin: "222222", papel: "Supervisor" },
  { nome: "Ana", pin: "333333", papel: "Atendente" },
];

async function loja(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo);
  await equipe.prepararEquipe(emp, PESSOAS);
  const dora = await equipe.criarSessao(emp, emp.equipe.usuarios.Dora.id);
  emp.comAdmin = (extra = {}) => Object.assign({ token: emp.token, cookie: dora.cookie }, extra);
  return emp;
}

test("Admin cria e desativa por HTTP, o desativado recebe 428 e a lista traz ativos e inativos com o formato combinado", async () => {
  const emp = await loja("rotas-usu");
  const criado = await app.pedir("/api/equipe/usuarios", emp.comAdmin({
    corpo: { nome: "Caio", pin: "444444", papelId: emp.equipe.papeis["Garçom"].id },
  }));
  assert.equal(criado.status, 201);
  assert.equal(criado.corpo.usuario.nome, "Caio");
  assert.ok(!/pin/i.test(JSON.stringify(criado.corpo)), "nada de pin nem pin_hash na resposta");
  const caioId = criado.corpo.usuario.id;

  const caio = await equipe.criarSessao(emp, caioId);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: caio.cookie })).status, 200);

  const desativado = await app.pedir("/api/equipe/usuarios/" + caioId + "/desativar", emp.comAdmin({ corpo: {} }));
  assert.equal(desativado.status, 200);
  assert.equal(desativado.corpo.usuario.ativo, false);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: caio.cookie })).status, 428);

  await db.query("update public.equipe_usuarios set bloqueado_ate = now() + interval '5 minutes' where id = $1", [emp.equipe.usuarios.Ana.id]);
  const lista = await app.pedir("/api/equipe/usuarios", emp.comAdmin());
  assert.equal(lista.status, 200);
  const porNome = Object.fromEntries(lista.corpo.usuarios.map((u) => [u.nome, u]));
  assert.deepEqual(Object.keys(porNome).sort(), ["Ana", "Bia", "Caio", "Dora"]);
  for (const u of lista.corpo.usuarios) {
    assert.deepEqual(Object.keys(u).sort(), ["ativo", "bloqueado", "id", "nome", "papelId", "temHistorico"]);
  }
  assert.equal(porNome.Caio.ativo, false);
  assert.equal(porNome.Ana.bloqueado, true);
  assert.equal(porNome.Dora.bloqueado, false);
  assert.equal(porNome.Caio.papelId, emp.equipe.papeis["Garçom"].id);
  assert.ok(!/pin/i.test(lista.texto));
});

test("PIN de 5 dígitos devolve 400 e nada é criado", async () => {
  const emp = await loja("rotas-usu-pin");
  const r = await app.pedir("/api/equipe/usuarios", emp.comAdmin({
    corpo: { nome: "Caio", pin: "12345", papelId: emp.equipe.papeis["Garçom"].id },
  }));
  assert.equal(r.status, 400);
  const n = await db.query("select count(*)::int as n from public.equipe_usuarios where empresa_id = $1 and nome = 'Caio'", [emp.empresaId]);
  assert.equal(n.rows[0].n, 0);
});

test("editar, redefinir PIN, desbloquear, ativar e excluir funcionam para o Admin", async () => {
  const emp = await loja("rotas-usu-ciclo");
  const anaId = emp.equipe.usuarios.Ana.id;

  const edit = await app.pedir("/api/equipe/usuarios/" + anaId, emp.comAdmin({ metodo: "PUT", corpo: { nome: "Ana Paula" } }));
  assert.equal(edit.status, 200);
  assert.equal(edit.corpo.usuario.nome, "Ana Paula");

  const pin = await app.pedir("/api/equipe/usuarios/" + anaId + "/pin", emp.comAdmin({ corpo: { pin: "909090" } }));
  assert.equal(pin.status, 200);
  assert.ok(!/pin_hash|909090/.test(pin.texto));
  const ident = await app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId: anaId, pin: "909090" } });
  assert.equal(ident.status, 200, "o PIN novo identifica");

  await db.query("update public.equipe_usuarios set tentativas_pin = 5, bloqueado_ate = now() + interval '5 minutes' where id = $1", [anaId]);
  assert.equal((await app.pedir("/api/equipe/usuarios/" + anaId + "/desbloquear", emp.comAdmin({ corpo: {} }))).status, 200);
  const st = await db.query("select tentativas_pin, bloqueado_ate from public.equipe_usuarios where id = $1", [anaId]);
  assert.deepEqual(st.rows[0], { tentativas_pin: 0, bloqueado_ate: null });

  assert.equal((await app.pedir("/api/equipe/usuarios/" + anaId + "/desativar", emp.comAdmin({ corpo: {} }))).status, 200);
  const at = await app.pedir("/api/equipe/usuarios/" + anaId + "/ativar", emp.comAdmin({ corpo: {} }));
  assert.equal(at.status, 200);
  assert.equal(at.corpo.usuario.ativo, true);

  const del = await app.pedir("/api/equipe/usuarios/" + anaId, emp.comAdmin({ metodo: "DELETE" }));
  assert.equal(del.status, 200);
  const resta = await db.query("select count(*)::int as n from public.equipe_usuarios where id = $1", [anaId]);
  assert.equal(resta.rows[0].n, 0);
});

test("Atendente e Supervisor recebem 403 em todas as rotas de usuários", async () => {
  const emp = await loja("rotas-usu-403");
  const alvo = emp.equipe.usuarios.Dora.id;
  const rotas = [
    ["/api/equipe/usuarios", {}],
    ["/api/equipe/usuarios", { corpo: { nome: "X", pin: "565656", papelId: emp.equipe.papeis.Admin.id } }],
    ["/api/equipe/usuarios/" + alvo, { metodo: "PUT", corpo: { nome: "Y" } }],
    ["/api/equipe/usuarios/" + alvo, { metodo: "DELETE" }],
    ["/api/equipe/usuarios/" + alvo + "/ativar", { corpo: {} }],
    ["/api/equipe/usuarios/" + alvo + "/desativar", { corpo: {} }],
    ["/api/equipe/usuarios/" + alvo + "/desbloquear", { corpo: {} }],
    ["/api/equipe/usuarios/" + alvo + "/pin", { corpo: { pin: "565656" } }],
  ];
  for (const nome of ["Ana", "Bia"]) {
    const s = await equipe.criarSessao(emp, emp.equipe.usuarios[nome].id);
    for (const [rota, extra] of rotas) {
      const r = await app.pedir(rota, Object.assign({ token: emp.token, cookie: s.cookie }, extra));
      assert.equal(r.status, 403, nome + " " + (extra.metodo || (extra.corpo ? "POST" : "GET")) + " " + rota);
    }
  }
  const dora = await db.query("select nome, ativo from public.equipe_usuarios where id = $1", [alvo]);
  assert.deepEqual(dora.rows[0], { nome: "Dora", ativo: true });
});
