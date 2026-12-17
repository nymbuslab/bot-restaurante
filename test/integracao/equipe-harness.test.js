// ---------------------------------------------------------------------------
// APOIO DA EQUIPE — empresa descartável com papéis, pessoas e sessão prontos.
//
// As baterias das sprints seguintes partem daqui: uma empresa com a Equipe
// ligada, os quatro papéis, pessoas com PIN conhecido e sessão criada direto no
// banco, sem passar pela rota de identificar e o seu limitador (D-36).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");

const db = require("../../src/db");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

const TABELAS = ["equipe_papeis", "equipe_usuarios", "equipe_sessoes"];

async function linhasDe(empresaIds) {
  const total = {};
  for (const t of TABELAS) {
    const r = await db.query(`select count(*)::int as n from public.${t} where empresa_id = any($1::uuid[])`, [empresaIds]);
    total[t] = r.rows[0].n;
  }
  return total;
}

test("prepararEquipe: o PIN fica só como hash bcrypt que aceita o PIN certo e recusa o errado", async () => {
  const emp = await equipe.criarEmpresa("harness-pin");
  await equipe.prepararEquipe(emp, { nome: "Ana", pin: "123456", papel: "Atendente" });

  const r = await db.query(
    "select u.pin_hash, p.nome as papel from public.equipe_usuarios u join public.equipe_papeis p on p.id = u.papel_id where u.id = $1",
    [emp.equipe.usuarios.Ana.id]
  );
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].papel, "Atendente");
  assert.notEqual(r.rows[0].pin_hash, "123456");
  assert.equal(await bcrypt.compare("123456", r.rows[0].pin_hash), true);
  assert.equal(await bcrypt.compare("654321", r.rows[0].pin_hash), false);
});

test("prepararEquipe: grava só na empresa A, liga a Equipe e a sessão existe pelo hash do cookie", async () => {
  const A = await equipe.criarEmpresa("harness-a");
  await equipe.prepararEquipe(A, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Bruno", pin: "222222", papel: "Supervisor" },
  ]);
  const B = await equipe.criarEmpresa("harness-b");

  assert.deepEqual(Object.keys(A.equipe.papeis).sort(), ["Admin", "Atendente", "Garçom", "Supervisor"]);
  assert.deepEqual(await linhasDe([A.empresaId]), { equipe_papeis: 4, equipe_usuarios: 2, equipe_sessoes: 0 });
  assert.deepEqual(await linhasDe([B.empresaId]), { equipe_papeis: 0, equipe_usuarios: 0, equipe_sessoes: 0 });

  const ligada = await db.query("select slug, equipe_ligada from public.empresas where id = any($1::uuid[])", [[A.empresaId, B.empresaId]]);
  const porSlug = Object.fromEntries(ligada.rows.map((l) => [l.slug, l.equipe_ligada]));
  assert.deepEqual(porSlug, { [A.slug]: true, [B.slug]: false });

  const sessao = await equipe.criarSessao(A, A.equipe.usuarios.Bruno.id);
  const token = sessao.cookie[equipe.COOKIE_EQUIPE];
  assert.equal(token.length, 43);
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const s = await db.query(
    "select empresa_id, usuario_id, expira_em > now() as vigente from public.equipe_sessoes where token_hash = $1",
    [hash]
  );
  assert.deepEqual(s.rows, [{ empresa_id: A.empresaId, usuario_id: A.equipe.usuarios.Bruno.id, vigente: true }]);
  assert.deepEqual(await linhasDe([B.empresaId]), { equipe_papeis: 0, equipe_usuarios: 0, equipe_sessoes: 0 });

  const ids = [A.empresaId, B.empresaId];
  await equipe.limparTudo();
  assert.deepEqual(await linhasDe(ids), { equipe_papeis: 0, equipe_usuarios: 0, equipe_sessoes: 0 });
  const restam = await db.query("select count(*)::int as n from public.empresas where id = any($1::uuid[])", [ids]);
  assert.equal(restam.rows[0].n, 0);
});
