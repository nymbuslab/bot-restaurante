// resolverPorToken expõe equipeLigada e aguenta a coluna ausente (D-38).
// Banco e Auth trocados: nada aqui toca rede nem Postgres.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "anon-dummy";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-dummy";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";
const db = require("../src/db");
const { supabaseAdmin } = require("../src/supabase");
const empresas = require("../src/empresas");

const USER = "99999999-9999-4999-8999-999999999999";
const LINHA = { id: "e1", userId: USER, slug: "loja", ativo: true, plano: "completo" };

let originais;
let consultas;

beforeEach(() => {
  originais = { query: db.query, getUser: supabaseAdmin.auth.getUser };
  consultas = [];
  // Token que não é JWT cai no getUser; aqui ele confirma o usuário.
  supabaseAdmin.auth.getUser = async () => ({ data: { user: { id: USER } }, error: null });
});
afterEach(() => {
  db.query = originais.query;
  supabaseAdmin.auth.getUser = originais.getUser;
});

test("coluna equipe_ligada ausente (42703): tenta de novo sem ela e devolve equipeLigada false", async () => {
  db.query = async (sql, params) => {
    consultas.push(sql);
    if (/equipe_ligada/.test(sql)) throw Object.assign(new Error('column "equipe_ligada" does not exist'), { code: "42703" });
    return { rows: [Object.assign({}, LINHA)] };
  };
  const emp = await empresas.resolverPorToken("nao-e-jwt");
  assert.equal(consultas.length, 2);
  assert.match(consultas[0], /equipe_ligada/);
  assert.doesNotMatch(consultas[1], /equipe_ligada/);
  assert.equal(emp.slug, "loja");
  assert.equal(emp.equipeLigada, false);
});

test("com a coluna presente, equipeLigada vem do banco em uma consulta só", async () => {
  db.query = async (sql) => {
    consultas.push(sql);
    // Só quem pede a coluna recebe o valor dela.
    return { rows: [Object.assign({}, LINHA, /equipe_ligada AS "equipeLigada"/.test(sql) ? { equipeLigada: true } : {})] };
  };
  const emp = await empresas.resolverPorToken("nao-e-jwt");
  assert.equal(consultas.length, 1);
  assert.match(consultas[0], /equipe_ligada/);
  assert.equal(emp.equipeLigada, true);
});

test("outro erro do banco não é engolido", async () => {
  db.query = async () => { throw Object.assign(new Error("conexão caiu"), { code: "57P01" }); };
  await assert.rejects(() => empresas.resolverPorToken("nao-e-jwt"), /conexão caiu/);
});
