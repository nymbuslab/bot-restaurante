// ---------------------------------------------------------------------------
// BLOQUEIO DO PIN NO BANCO (D-01) — cinco falhas seguidas na linha real de
// equipe_usuarios deixam bloqueado_ate 5 minutos à frente do relógio do banco.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const PIN = require("../../src/equipe-pin");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

async function tentar(emp, usuarioId, acertou) {
  return db.comTransacao((client) => PIN.registrarTentativa(client, emp.empresaId, usuarioId, acertou));
}

test("cinco falhas seguidas gravam bloqueado_ate entre 299 e 301 segundos à frente de now() do banco", async () => {
  const emp = await equipe.criarEmpresa("pin-bloqueio");
  await equipe.prepararEquipe(emp, { nome: "Ana", pin: "123456", papel: "Atendente" });
  const id = emp.equipe.usuarios.Ana.id;

  for (let i = 1; i <= 4; i++) {
    const r = await tentar(emp, id, false);
    assert.equal(r.tentativas, i);
    assert.equal(r.bloqueadoAte, null);
  }
  const quinta = await tentar(emp, id, false);
  assert.equal(quinta.tentativas, 5);
  assert.ok(quinta.bloqueadoAte instanceof Date);

  const linha = await db.query(
    `select tentativas_pin, extract(epoch from (bloqueado_ate - now()))::float as falta
       from public.equipe_usuarios where id = $1`,
    [id]
  );
  assert.equal(linha.rows[0].tentativas_pin, 5);
  assert.ok(linha.rows[0].falta >= 299 && linha.rows[0].falta <= 301, "falta " + linha.rows[0].falta + " s");

  // Com o bloqueio vigente, até o acerto é recusado e a linha não muda.
  const acerto = await tentar(emp, id, true);
  assert.equal(acerto.bloqueado, true);
  const depois = await db.query("select tentativas_pin from public.equipe_usuarios where id = $1", [id]);
  assert.equal(depois.rows[0].tentativas_pin, 5);
});

test("o acerto antes do bloqueio zera a contagem na linha", async () => {
  const emp = await equipe.criarEmpresa("pin-zera");
  await equipe.prepararEquipe(emp, { nome: "Bia", pin: "123456", papel: "Atendente" });
  const id = emp.equipe.usuarios.Bia.id;

  await tentar(emp, id, false);
  await tentar(emp, id, false);
  const r = await tentar(emp, id, true);
  assert.deepEqual(r, { tentativas: 0, bloqueadoAte: null });
  const linha = await db.query("select tentativas_pin, bloqueado_ate from public.equipe_usuarios where id = $1", [id]);
  assert.equal(linha.rows[0].tentativas_pin, 0);
  assert.equal(linha.rows[0].bloqueado_ate, null);
});

test("pessoa de outra empresa não é alcançada", async () => {
  const A = await equipe.criarEmpresa("pin-a");
  await equipe.prepararEquipe(A, { nome: "Caio", pin: "123456", papel: "Atendente" });
  const B = await equipe.criarEmpresa("pin-b");

  const r = await tentar(B, A.equipe.usuarios.Caio.id, false);
  assert.equal(r, null);
  const linha = await db.query("select tentativas_pin from public.equipe_usuarios where id = $1", [A.equipe.usuarios.Caio.id]);
  assert.equal(linha.rows[0].tentativas_pin, 0);
});
