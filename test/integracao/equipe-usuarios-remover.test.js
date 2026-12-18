// ---------------------------------------------------------------------------
// DESATIVAR E EXCLUIR PESSOA (D-11) — quem tem histórico só desativa; quem não
// tem é apagado; a loja nunca fica sem Admin ativo.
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

const COM_HISTORICO = (e) => e.status === 409 && /histórico/.test(e.message);

// Cada origem grava o id da pessoa numa coluna de ator diferente.
const ORIGENS = {
  async pedidos(emp, id) {
    await db.query(
      "insert into public.pedidos (empresa_id, numero, criado_por_id, criado_por_nome) values ($1, 9001, $2, 'Ana')",
      [emp.empresaId, id]
    );
  },
  async caixa_movimentos(emp, id) {
    const cx = await db.query("insert into public.caixas (empresa_id, status) values ($1, 'fechado') returning id", [emp.empresaId]);
    await db.query(
      `insert into public.caixa_movimentos (caixa_id, empresa_id, tipo, valor, autorizado_por_id, autorizado_por_nome)
       values ($1, $2, 'sangria', 1, $3, 'Ana')`,
      [cx.rows[0].id, emp.empresaId, id]
    );
  },
  async caixas(emp, id) {
    await db.query(
      "insert into public.caixas (empresa_id, status, fechado_por_id, fechado_por_nome) values ($1, 'fechado', $2, 'Ana')",
      [emp.empresaId, id]
    );
  },
  async auditoria_operacional(emp, id) {
    await db.query(
      "insert into public.auditoria_operacional (empresa_id, ator_tipo, ator_id, evento) values ($1, 'funcionario', $2, 'teste')",
      [emp.empresaId, id]
    );
  },
  async receber_eventos(emp, id) {
    const cli = await db.query(
      "insert into public.clientes (empresa_id, nome, telefone) values ($1, 'Cliente', '11990000001') returning id",
      [emp.empresaId]
    );
    const t = await db.query(
      `insert into public.receber_titulos (empresa_id, cliente_id, origem, referencia, valor_centavos, vencimento)
       values ($1, $2, 'avulsa', 'teste', 100, current_date) returning id`,
      [emp.empresaId, cli.rows[0].id]
    );
    await db.query(
      "insert into public.receber_eventos (empresa_id, titulo_id, tipo, ator_id) values ($1, $2, 'limite_confirmado', $3)",
      [emp.empresaId, t.rows[0].id, id]
    );
  },
};

for (const [origem, gravar] of Object.entries(ORIGENS)) {
  test("excluir pessoa com histórico em " + origem + " devolve 409 e a linha fica", async () => {
    const emp = await equipe.criarEmpresa("remover-" + origem.replace(/_/g, "-"));
    await equipe.prepararEquipe(emp, [
      { nome: "Dora", pin: "111111", papel: "Admin" },
      { nome: "Ana", pin: "222222", papel: "Atendente" },
    ]);
    const id = emp.equipe.usuarios.Ana.id;
    await gravar(emp, id);

    await assert.rejects(() => dominio.excluirUsuario(emp.empresaId, id), COM_HISTORICO);
    const r = await db.query("select count(*)::int as n from public.equipe_usuarios where id = $1", [id]);
    assert.equal(r.rows[0].n, 1);
  });
}

test("desativar grava ativo = false e ativar de novo volta", async () => {
  const emp = await equipe.criarEmpresa("remover-desativar");
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "222222", papel: "Atendente" },
  ]);
  const id = emp.equipe.usuarios.Ana.id;

  const des = await dominio.desativarUsuario(emp.empresaId, id);
  assert.equal(des.ativo, false);
  assert.equal((await db.query("select ativo from public.equipe_usuarios where id = $1", [id])).rows[0].ativo, false);

  const at = await dominio.ativarUsuario(emp.empresaId, id);
  assert.equal(at.ativo, true);
});

test("a exclusão sem histórico apaga a linha", async () => {
  const emp = await equipe.criarEmpresa("remover-limpo");
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "222222", papel: "Atendente" },
  ]);
  const id = emp.equipe.usuarios.Ana.id;
  await equipe.criarSessao(emp, id);
  await dominio.excluirUsuario(emp.empresaId, id);
  assert.equal((await db.query("select count(*)::int as n from public.equipe_usuarios where id = $1", [id])).rows[0].n, 0);
});

test("o único Admin ativo não sai, mas com outro Admin ativo sai", async () => {
  const emp = await equipe.criarEmpresa("remover-admin");
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Eli", pin: "333333", papel: "Atendente" },
  ]);
  const dora = emp.equipe.usuarios.Dora.id;
  const msg = (e) => e.status === 409 && e.message === "A loja precisa de um Admin ativo.";
  await assert.rejects(() => dominio.desativarUsuario(emp.empresaId, dora), msg);
  await assert.rejects(() => dominio.editarUsuario(emp.empresaId, dora, { papelId: emp.equipe.papeis.Supervisor.id }), msg);
  await assert.rejects(() => dominio.excluirUsuario(emp.empresaId, dora), msg);

  await dominio.editarUsuario(emp.empresaId, emp.equipe.usuarios.Eli.id, { papelId: emp.equipe.papeis.Admin.id });
  const r = await dominio.desativarUsuario(emp.empresaId, dora);
  assert.equal(r.ativo, false);
});

test("pessoa de outra empresa devolve 404 em desativar e excluir", async () => {
  const A = await equipe.criarEmpresa("remover-a");
  const B = await equipe.criarEmpresa("remover-b");
  await equipe.prepararEquipe(A, { nome: "Ana", pin: "222222", papel: "Atendente" });
  await assert.rejects(() => dominio.desativarUsuario(B.empresaId, A.equipe.usuarios.Ana.id), (e) => e.status === 404);
  await assert.rejects(() => dominio.excluirUsuario(B.empresaId, A.equipe.usuarios.Ana.id), (e) => e.status === 404);
});
