const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Migração da Equipe lida como TEXTO (D-23, D-39).
//
// O banco de verdade é conferido em test/integracao/equipe-schema.test.js. Aqui
// fica a guarda que roda sem segredo: toda tabela criada leva o bloco de
// hardening, e nada em tabela existente quebra numa segunda aplicação.
// ---------------------------------------------------------------------------

const ARQUIVO = path.join(__dirname, "..", "supabase", "migrations", "20261211120000_equipe.sql");

function lerSql(texto) {
  // Comentários fora: uma linha comentada não protege nada.
  return (texto === undefined ? fs.readFileSync(ARQUIVO, "utf8") : texto)
    .split(/\r?\n/)
    .map((l) => l.replace(/--.*$/, ""))
    .join("\n")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function tabelasCriadas(sql) {
  return [...sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/g)].map((m) => m[1]);
}

function problemasDeHardening(sql) {
  const problemas = [];
  for (const t of tabelasCriadas(sql)) {
    const rls = new RegExp("alter table (?:public\\.)?" + t + " enable row level security");
    const revoke = new RegExp("revoke all on table (?:public\\.)?" + t + " from anon, authenticated");
    if (!rls.test(sql)) problemas.push(t + " sem enable row level security");
    if (!revoke.test(sql)) problemas.push(t + " sem revoke all from anon, authenticated");
  }
  return problemas;
}

function colunasSemIfNotExists(sql) {
  return [...sql.matchAll(/alter table (?:public\.)?\w+ add column (?!if not exists)(\w+)/g)].map((m) => m[1]);
}

test("equipe-migracao: cria as três tabelas da Equipe com if not exists", () => {
  const sql = lerSql();
  assert.deepEqual(tabelasCriadas(sql).sort(), ["equipe_papeis", "equipe_sessoes", "equipe_usuarios"]);
  assert.equal(/create table (?!if not exists)/.test(sql), false);
});

test("equipe-migracao: toda tabela criada tem RLS ligado e revoke de anon e authenticated", () => {
  assert.deepEqual(problemasDeHardening(lerSql()), []);
});

test("equipe-migracao: toda coluna em tabela existente usa add column if not exists", () => {
  const sql = lerSql();
  assert.ok(/add column if not exists equipe_ligada/.test(sql));
  assert.deepEqual(colunasSemIfNotExists(sql), []);
});

test("equipe-migracao: a guarda reprova SQL sem hardening ou sem if not exists", () => {
  // Sem este caso, uma regex que nunca casa deixaria os testes acima verdes.
  const ruim = lerSql(
    "create table if not exists public.equipe_x (id uuid);\n" +
      "alter table public.equipe_x enable row level security;\n" +
      "alter table public.pedidos add column criado_por_id uuid;"
  );
  assert.deepEqual(problemasDeHardening(ruim), ["equipe_x sem revoke all from anon, authenticated"]);
  assert.deepEqual(colunasSemIfNotExists(ruim), ["criado_por_id"]);
});
