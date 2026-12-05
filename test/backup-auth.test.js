const { test } = require("node:test");
const assert = require("node:assert/strict");
const { urlParaLibpq } = require("../scripts/backup-auth");

test("ferramentas de backup removem a opção JavaScript e preservam destino e TLS", () => {
  const entrada = "postgresql://postgres.teste:senha%40ficticia@pooler.example.invalid:6543/postgres?pgbouncer=true&sslmode=require";
  assert.equal(
    urlParaLibpq(entrada),
    "postgresql://postgres.teste:senha%40ficticia@pooler.example.invalid:6543/postgres?sslmode=require"
  );
});
