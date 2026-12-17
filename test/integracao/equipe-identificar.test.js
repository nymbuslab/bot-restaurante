// ---------------------------------------------------------------------------
// IDENTIFICAR POR PIN NO BANCO (D-01, D-14, D-28) — tentativa, bloqueio e
// auditoria na mesma transação; o token só existe no banco como SHA-256.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const db = require("../../src/db");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

async function eventos(emp) {
  const r = await db.query(
    "select evento, ator_id, detalhe from public.auditoria_operacional where empresa_id = $1 order by id",
    [emp.empresaId]
  );
  return r.rows;
}

test("cinco PINs errados bloqueiam, gravam 5 pin_incorreto e 1 pin_bloqueado, e o sexto certo devolve bloqueado", async () => {
  const emp = await equipe.criarEmpresa("identificar-bloqueio");
  await equipe.prepararEquipe(emp, { nome: "Ana", pin: "123456", papel: "Atendente" });
  const id = emp.equipe.usuarios.Ana.id;

  for (let i = 1; i <= 5; i++) {
    const r = await dominio.identificar(emp.empresaId, id, "000000");
    assert.equal(r.ok, false);
  }
  const linha = await db.query("select tentativas_pin, bloqueado_ate from public.equipe_usuarios where id = $1", [id]);
  assert.equal(linha.rows[0].tentativas_pin, 5);
  assert.ok(linha.rows[0].bloqueado_ate instanceof Date);

  const sexto = await dominio.identificar(emp.empresaId, id, "123456");
  assert.equal(sexto.ok, false);
  assert.equal(sexto.bloqueado, true);

  const ev = await eventos(emp);
  assert.equal(ev.filter((e) => e.evento === "pin_incorreto").length, 5);
  assert.equal(ev.filter((e) => e.evento === "pin_bloqueado").length, 1);
  for (const e of ev) {
    assert.equal(e.detalhe.funcionarioId, id);
    assert.ok(!JSON.stringify(e.detalhe).includes("000000") && !JSON.stringify(e.detalhe).includes("123456"), "PIN no detalhe");
  }
  const sessoes = await db.query("select count(*)::int as n from public.equipe_sessoes where usuario_id = $1", [id]);
  assert.equal(sessoes.rows[0].n, 0);
});

test("PIN certo cria sessão com o SHA-256 do token e expira_em 12 horas depois de criada_em", async () => {
  const emp = await equipe.criarEmpresa("identificar-ok");
  await equipe.prepararEquipe(emp, { nome: "Bia", pin: "654321", papel: "Supervisor" });
  const id = emp.equipe.usuarios.Bia.id;

  await dominio.identificar(emp.empresaId, id, "111111");
  const r = await dominio.identificar(emp.empresaId, id, "654321");
  assert.equal(r.ok, true);
  assert.equal(r.token.length, 43);

  const s = await db.query(
    `select token_hash, extract(epoch from (expira_em - criada_em))::int as duracao
       from public.equipe_sessoes where usuario_id = $1`,
    [id]
  );
  assert.equal(s.rows.length, 1);
  assert.equal(s.rows[0].token_hash, crypto.createHash("sha256").update(r.token).digest("hex"));
  assert.equal(s.rows[0].duracao, 12 * 3600);

  // O token não aparece em nenhuma coluna de texto das tabelas da Equipe nem na auditoria.
  const vazou = await db.query(
    `select (select count(*) from public.equipe_sessoes s where s.token_hash = $1)
          + (select count(*) from public.auditoria_operacional a where a.detalhe::text like '%' || $1 || '%') as n`,
    [r.token]
  );
  assert.equal(Number(vazou.rows[0].n), 0);

  const u = await db.query("select tentativas_pin from public.equipe_usuarios where id = $1", [id]);
  assert.equal(u.rows[0].tentativas_pin, 0, "o acerto zera a contagem");
});

test("pessoa desativada ou de outra empresa não se identifica", async () => {
  const A = await equipe.criarEmpresa("identificar-a");
  const B = await equipe.criarEmpresa("identificar-b");
  await equipe.prepararEquipe(A, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Caio", pin: "222222", papel: "Atendente" },
  ]);
  await assert.rejects(() => dominio.identificar(B.empresaId, A.equipe.usuarios.Caio.id, "222222"), (e) => e.status === 404);
  await dominio.desativarUsuario(A.empresaId, A.equipe.usuarios.Caio.id);
  await assert.rejects(() => dominio.identificar(A.empresaId, A.equipe.usuarios.Caio.id, "222222"), (e) => e.status === 404);
});
