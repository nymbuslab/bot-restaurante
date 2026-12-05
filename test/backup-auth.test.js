const { test } = require("node:test");
const assert = require("node:assert/strict");
const { urlParaLibpq, filtrarSumarioPublico } = require("../scripts/backup-auth");

test("ferramentas de backup removem a opção JavaScript e preservam destino e TLS", () => {
  const entrada = "postgresql://postgres.teste:senha%40ficticia@pooler.example.invalid:6543/postgres?pgbouncer=true&sslmode=require";
  assert.equal(
    urlParaLibpq(entrada),
    "postgresql://postgres.teste:senha%40ficticia@pooler.example.invalid:6543/postgres?sslmode=require"
  );
});

test("restauração preserva o schema e os privilégios padrão internos do Supabase", () => {
  const entradas = [
    "6; 2615 2200 SCHEMA - public postgres",
    "3336; 826 16547 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES supabase_admin",
    "3337; 826 16548 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES postgres",
    "3484; 0 0 ACL public TABLE restaurantes_ensaio postgres",
  ];
  const filtrado = filtrarSumarioPublico(entradas.join("\n"));
  assert.equal(filtrado, entradas.map((entrada, indice) => indice < 2 ? ";" + entrada : entrada).join("\n"));
});
