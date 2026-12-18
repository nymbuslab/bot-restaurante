// ---------------------------------------------------------------------------
// PESSOAS NO BANCO — PIN só em bcrypt, PIN único entre os ativos da loja e nome
// único sem distinguir maiúscula. Nada de PIN no console.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

const db = require("../../src/db");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

// Tudo que passar pelo console durante o teste fica guardado aqui.
const METODOS = ["log", "info", "warn", "error", "debug"];
let capturado;
let originais;
beforeEach(() => {
  capturado = [];
  originais = {};
  for (const m of METODOS) {
    originais[m] = console[m];
    console[m] = (...args) => { capturado.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ")); };
  }
});
afterEach(() => {
  for (const m of METODOS) console[m] = originais[m];
});

function semPin(...pins) {
  for (const linha of capturado) for (const pin of pins) assert.ok(!linha.includes(pin), "PIN no console: " + linha);
}

test("PIN de outro ativo da A devolve 409 na A e o mesmo PIN na B grava", async () => {
  const A = await equipe.criarEmpresa("usuarios-a");
  const B = await equipe.criarEmpresa("usuarios-b");
  await equipe.prepararEquipe(A, { nome: "Ana", pin: "246810", papel: "Atendente" });
  await equipe.prepararEquipe(B, []);

  await assert.rejects(
    () => dominio.criarUsuario(A.empresaId, { nome: "Bia", pin: "246810", papelId: A.equipe.papeis.Atendente.id }),
    (e) => e.status === 409
  );
  const naB = await dominio.criarUsuario(B.empresaId, { nome: "Bia", pin: "246810", papelId: B.equipe.papeis.Atendente.id });
  assert.deepEqual(Object.keys(naB).sort(), ["ativo", "id", "nome", "papelId"]);

  const r = await db.query("select empresa_id, pin_hash from public.equipe_usuarios where id = $1", [naB.id]);
  assert.equal(r.rows[0].empresa_id, B.empresaId);
  assert.notEqual(r.rows[0].pin_hash, "246810");
  assert.equal(await bcrypt.compare("246810", r.rows[0].pin_hash), true);
  semPin("246810");
});

test("nome repetido sem distinguir maiúscula ('ana' contra 'Ana') devolve 409", async () => {
  const A = await equipe.criarEmpresa("usuarios-nome");
  await equipe.prepararEquipe(A, { nome: "Ana", pin: "135791", papel: "Atendente" });

  await assert.rejects(
    () => dominio.criarUsuario(A.empresaId, { nome: "ana", pin: "975319", papelId: A.equipe.papeis["Garçom"].id }),
    (e) => e.status === 409
  );
  const bia = await dominio.criarUsuario(A.empresaId, { nome: "Bia", pin: "975319", papelId: A.equipe.papeis["Garçom"].id });
  await assert.rejects(() => dominio.editarUsuario(A.empresaId, bia.id, { nome: "ANA" }), (e) => e.status === 409);
  semPin("135791", "975319");
});

test("editar troca o PIN só quando ele vem preenchido, e papel de outra empresa é recusado", async () => {
  const A = await equipe.criarEmpresa("usuarios-editar");
  const B = await equipe.criarEmpresa("usuarios-editar-b");
  await equipe.prepararEquipe(A, { nome: "Caio", pin: "112233", papel: "Atendente" });
  await equipe.prepararEquipe(B, []);
  const id = A.equipe.usuarios.Caio.id;
  const antes = (await db.query("select pin_hash from public.equipe_usuarios where id = $1", [id])).rows[0].pin_hash;

  await dominio.editarUsuario(A.empresaId, id, { nome: "Caio Silva", pin: "" });
  const meio = (await db.query("select nome, pin_hash from public.equipe_usuarios where id = $1", [id])).rows[0];
  assert.equal(meio.nome, "Caio Silva");
  assert.equal(meio.pin_hash, antes);

  await dominio.editarUsuario(A.empresaId, id, { pin: "445566" });
  const depois = (await db.query("select pin_hash from public.equipe_usuarios where id = $1", [id])).rows[0].pin_hash;
  assert.equal(await bcrypt.compare("445566", depois), true);

  await assert.rejects(() => dominio.editarUsuario(A.empresaId, id, { papelId: B.equipe.papeis.Supervisor.id }), (e) => e.status === 404);
  await assert.rejects(() => dominio.criarUsuario(A.empresaId, { nome: "Duda", pin: "778899", papelId: B.equipe.papeis.Supervisor.id }), (e) => e.status === 404);
  semPin("112233", "445566", "778899");
});

test("PIN de pessoa desativada pode ser reaproveitado", async () => {
  const A = await equipe.criarEmpresa("usuarios-inativo");
  await equipe.prepararEquipe(A, { nome: "Eva", pin: "999000", papel: "Atendente" });
  await db.query("update public.equipe_usuarios set ativo = false where id = $1", [A.equipe.usuarios.Eva.id]);
  const novo = await dominio.criarUsuario(A.empresaId, { nome: "Fábio", pin: "999000", papelId: A.equipe.papeis.Atendente.id });
  assert.ok(novo.id);
});
