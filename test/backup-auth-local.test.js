const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ambienteAuthLocal, conferirDestinosLocais } = require("../scripts/backup-auth-local");

const local = {
  BANCO_DE_TESTE: "1",
  DATABASE_URL: "postgresql://postgres@127.0.0.1:54322/postgres",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_SERVICE_ROLE_KEY: "chave-ficticia",
};

test("o ensaio exige opt-in e endpoints locais sem redirecionamento na conexão", () => {
  assert.equal(ambienteAuthLocal(local).DATABASE_URL, local.DATABASE_URL);
  for (const campos of [
    { BANCO_DE_TESTE: undefined },
    { SUPABASE_SERVICE_ROLE_KEY: "" },
    { DATABASE_URL: "postgresql://postgres@db.exemplo.supabase.co:54322/postgres" },
    { DATABASE_URL: local.DATABASE_URL + "?hostaddr=203.0.113.2" },
    { DATABASE_URL: "postgresql://postgres@127.0.0.1/postgres" },
    { SUPABASE_URL: "https://exemplo.supabase.co" },
    { SUPABASE_URL: "http://127.0.0.1:54321@exemplo.supabase.co:54321" },
    { SUPABASE_URL: local.SUPABASE_URL + "/outro" },
  ]) {
    assert.throws(() => ambienteAuthLocal({ ...local, ...campos }), /127\.0\.0\.1/);
  }
});

test("o ensaio recusa reutilizar qualquer porta da origem no destino", () => {
  const origem = ambienteAuthLocal(local);
  const destino = ambienteAuthLocal({
    ...local,
    DATABASE_URL: local.DATABASE_URL.replace(":54322", ":54422"),
    SUPABASE_URL: local.SUPABASE_URL.replace(":54321", ":54421"),
  });
  assert.doesNotThrow(() => conferirDestinosLocais(origem, destino));
  assert.throws(() => conferirDestinosLocais(origem, { ...destino, DATABASE_URL: origem.DATABASE_URL }), /portas/);
  assert.throws(() => conferirDestinosLocais(origem, { ...destino, SUPABASE_URL: origem.SUPABASE_URL }), /portas/);
});
