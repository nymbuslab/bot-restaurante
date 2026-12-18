// ---------------------------------------------------------------------------
// SESSÃO DA PESSOA NO BANCO (D-03) — vale a cada uso: desativar derruba na hora
// e trocar de papel muda as permissões na requisição seguinte.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const P = require("../../public/equipe-permissoes");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

async function preparar(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo);
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "222222", papel: "Atendente" },
  ]);
  return emp;
}

test("sessão de pessoa desativada depois de criada devolve null", async () => {
  const emp = await preparar("sessao-desativada");
  const id = emp.equipe.usuarios.Ana.id;
  const { token } = await equipe.criarSessao(emp, id);

  const antes = await dominio.resolverSessao(emp.empresaId, token);
  assert.equal(antes.usuario.nome, "Ana");
  await db.query("update public.equipe_usuarios set ativo = false where id = $1", [id]);
  assert.equal(await dominio.resolverSessao(emp.empresaId, token), null);
});

test("pessoa que trocou de papel recebe as permissões do papel novo no resolverSessao seguinte", async () => {
  const emp = await preparar("sessao-papel");
  const id = emp.equipe.usuarios.Ana.id;
  const { token } = await equipe.criarSessao(emp, id);

  const antes = await dominio.resolverSessao(emp.empresaId, token);
  assert.deepEqual(antes.permissoes, P.PADRAO.Atendente.permissoes);
  assert.equal(antes.descontoMaxPct, 5);

  await dominio.editarUsuario(emp.empresaId, id, { papelId: emp.equipe.papeis.Supervisor.id });
  const depois = await dominio.resolverSessao(emp.empresaId, token);
  assert.deepEqual(depois.permissoes, P.PADRAO.Supervisor.permissoes);
  assert.equal(depois.descontoMaxPct, 20);
  assert.deepEqual(depois.papel, { id: emp.equipe.papeis.Supervisor.id, nome: "Supervisor" });
});

test("encerrarSessao grava encerrada_em e a sessão deixa de resolver", async () => {
  const emp = await preparar("sessao-encerrar");
  const { token, sessaoId } = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);

  assert.equal(await dominio.encerrarSessao(emp.empresaId, token), true);
  const r = await db.query("select encerrada_em from public.equipe_sessoes where id = $1", [sessaoId]);
  assert.ok(r.rows[0].encerrada_em instanceof Date);
  assert.equal(await dominio.resolverSessao(emp.empresaId, token), null);
  assert.equal(await dominio.encerrarSessao(emp.empresaId, token), false, "encerrar de novo não faz nada");
});

test("sessão vencida não resolve e sessão da A não vale na B", async () => {
  const A = await preparar("sessao-a");
  const B = await preparar("sessao-b");
  const { token } = await equipe.criarSessao(A, A.equipe.usuarios.Ana.id);
  assert.equal(await dominio.resolverSessao(B.empresaId, token), null);
  assert.equal(await dominio.encerrarSessao(B.empresaId, token), false);
  assert.ok(await dominio.resolverSessao(A.empresaId, token), "a B não encerrou a sessão da A");

  const vencida = await equipe.criarSessao(A, A.equipe.usuarios.Ana.id, { horas: -1 });
  assert.equal(await dominio.resolverSessao(A.empresaId, vencida.token), null);
});
