// ---------------------------------------------------------------------------
// EDITAR E EXCLUIR PAPEL NO BANCO — preso à empresa e sem apagar papel em uso.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

test("editar papel da A com id de papel da B devolve 404 e nada muda na B", async () => {
  const A = await equipe.criarEmpresa("papel-editar-a");
  const B = await equipe.criarEmpresa("papel-editar-b");
  await equipe.prepararEquipe(A, []);
  await equipe.prepararEquipe(B, []);
  const idDaB = B.equipe.papeis.Atendente.id;

  await assert.rejects(() => dominio.editarPapel(A.empresaId, idDaB, { nome: "Invadido", descontoMaxPct: 50 }), (e) => e.status === 404);
  await assert.rejects(() => dominio.excluirPapel(A.empresaId, idDaB), (e) => e.status === 404);
  const r = await db.query("select nome, desconto_max_pct from public.equipe_papeis where id = $1", [idDaB]);
  assert.equal(r.rows[0].nome, "Atendente");
  assert.equal(Number(r.rows[0].desconto_max_pct), 5);
});

test("excluir papel com pessoa devolve 409 e sem pessoa apaga", async () => {
  const A = await equipe.criarEmpresa("papel-excluir");
  await equipe.prepararEquipe(A, { nome: "Ana", pin: "123456", papel: "Atendente" });

  await assert.rejects(() => dominio.excluirPapel(A.empresaId, A.equipe.papeis.Atendente.id), (e) => e.status === 409);
  await dominio.excluirPapel(A.empresaId, A.equipe.papeis["Garçom"].id);
  const r = await db.query("select nome from public.equipe_papeis where empresa_id = $1 order by nome", [A.empresaId]);
  assert.deepEqual(r.rows.map((l) => l.nome), ["Admin", "Atendente", "Supervisor"]);
});

test("o papel Admin não pode ser excluído", async () => {
  const A = await equipe.criarEmpresa("papel-admin");
  await equipe.prepararEquipe(A, []);
  await assert.rejects(() => dominio.excluirPapel(A.empresaId, A.equipe.papeis.Admin.id), (e) => e.status === 400);
});

test("criar papel com nome repetido sem distinguir maiúscula devolve 409, e editar grava no banco", async () => {
  const A = await equipe.criarEmpresa("papel-criar");
  await equipe.prepararEquipe(A, []);
  await assert.rejects(() => dominio.criarPapel(A.empresaId, { nome: "atendente" }), (e) => e.status === 409);

  const novo = await dominio.criarPapel(A.empresaId, { nome: "Caixa", permissoes: ["caixa.ver", "caixa.receber"], descontoMaxPct: null });
  const editado = await dominio.editarPapel(A.empresaId, novo.id, { permissoes: ["caixa.ver", "equipe.gerenciar"], descontoMaxPct: 7.5 });
  assert.deepEqual(editado.permissoes, ["caixa.ver"]);
  assert.equal(editado.descontoMaxPct, 7.5);
  await assert.rejects(() => dominio.editarPapel(A.empresaId, novo.id, { nome: "SUPERVISOR" }), (e) => e.status === 409);
});
