// Lista "Quem autoriza" (P-04, relatório de testes da Equipe): com a ação, o
// servidor devolve só quem pode liberar aquela ação, pela mesma régua do
// autorizar. Banco trocado: nada aqui toca o Postgres.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../src/db");
const equipe = require("../src/equipe");

const EMPRESA = "11111111-1111-4111-8111-111111111111";
const PESSOAS = [
  { id: "a", nome: "Ana", bloqueado: false, admin: false, permissoes: ["pdv.operar"], desconto_max_pct: "5" },
  { id: "b", nome: "Bruno", bloqueado: false, admin: false, permissoes: ["pedidos.cancelar", "caixa.sangria"], desconto_max_pct: "20" },
  { id: "d", nome: "Dora", bloqueado: true, admin: true, permissoes: [], desconto_max_pct: null },
];

let original;
let sqls;
beforeEach(() => {
  original = db.query;
  sqls = [];
  db.query = async (sql, params) => { sqls.push({ sql, params }); return { rows: PESSOAS }; };
});
afterEach(() => { db.query = original; });

test("sem ação a lista segue com todos os ativos, só { id, nome, bloqueado }", async () => {
  const lista = await equipe.listarPessoas(EMPRESA);
  assert.deepEqual(lista.map((p) => p.nome), ["Ana", "Bruno", "Dora"]);
  for (const p of lista) assert.deepEqual(Object.keys(p).sort(), ["bloqueado", "id", "nome"]);
});

test("com a ação cancelar só vem quem tem a permissão ou é Admin", async () => {
  const lista = await equipe.listarPessoas(EMPRESA, { acao: "cancelar" });
  assert.deepEqual(lista, [{ id: "b", nome: "Bruno", bloqueado: false }, { id: "d", nome: "Dora", bloqueado: true }]);
  assert.match(sqls[0].sql, /\bativo\b/);
  assert.equal(sqls[0].params[0], EMPRESA);
});

test("desconto filtra por quem cobre o percentual pedido", async () => {
  assert.deepEqual((await equipe.listarPessoas(EMPRESA, { acao: "desconto", pct: 10 })).map((p) => p.nome), ["Bruno", "Dora"]);
  assert.deepEqual((await equipe.listarPessoas(EMPRESA, { acao: "desconto", pct: 30 })).map((p) => p.nome), ["Dora"]);
});

test("ação desconhecida é recusada com 400", async () => {
  await assert.rejects(equipe.listarPessoas(EMPRESA, { acao: "apagar_tudo" }), (e) => e.status === 400);
});
