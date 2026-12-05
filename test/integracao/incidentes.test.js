require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const db = require("../../src/db");
const incidentes = require("../../src/incidentes");

const tipo = "whatsapp_recusado";
const restauranteA = "teste-a-" + randomUUID();
const restauranteB = "teste-b-" + randomUUID();

after(async () => {
  await db.query("DELETE FROM incidentes WHERE tipo = $1 AND mensagem = ANY($2::text[])", [tipo, [restauranteA, restauranteB]]);
});

test("recusas repetidas do WhatsApp se agrupam sem misturar restaurantes", async () => {
  const opcoes = { agruparPorMensagem: true };
  await incidentes.registrar(tipo, restauranteA, opcoes);
  await incidentes.registrar(tipo, restauranteB, opcoes);
  await incidentes.registrar(tipo, restauranteA, opcoes);
  const { rows } = await db.query(
    "SELECT mensagem, ocorrencias FROM incidentes WHERE tipo = $1 AND mensagem = ANY($2::text[]) ORDER BY mensagem",
    [tipo, [restauranteA, restauranteB]],
  );
  assert.deepEqual(rows, [
    { mensagem: restauranteA, ocorrencias: 2 },
    { mensagem: restauranteB, ocorrencias: 1 },
  ]);
});
