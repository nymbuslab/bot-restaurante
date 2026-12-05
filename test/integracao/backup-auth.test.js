require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const db = require("../../src/db");
const empresas = require("../../src/empresas");
const { exportarAuth, sqlRestaurarAuth } = require("../../scripts/backup-auth");

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

test("conta fictícia restaurada preserva UUID, login e vínculo com o restaurante", async () => {
  const loja = await tenant.criarEmpresa("auth-restaurado", { plano: "completo" });
  const vizinha = await tenant.criarEmpresa("auth-vizinha");
  await db.comTransacao(async (client) => {
    const { rows: [origem] } = await client.query(
      "SELECT user_id, to_jsonb(empresas) AS dados FROM empresas WHERE slug = $1", [loja.slug]
    );
    const pacote = await exportarAuth(client, [origem.user_id]);
    assert.equal(pacote.usuarios.length, 1);
    assert.equal(pacote.identidades.length, 1);
    assert.equal(pacote.usuarios[0].id, origem.user_id);
    assert.ok(pacote.usuarios[0].encrypted_password);
    assert.ok(!("recovery_token" in pacote.usuarios[0]));
    assert.ok(!("confirmation_token" in pacote.usuarios[0]));

    // Remove e repõe apenas a fixture. A exclusão em auth.users também remove
    // o restaurante pela FK, então recupera a linha pública com o mesmo UUID.
    await client.query("DELETE FROM auth.users WHERE id = $1", [origem.user_id]);
    await client.query(sqlRestaurarAuth(pacote));
    await client.query(
      "INSERT INTO public.empresas SELECT * FROM jsonb_populate_record(NULL::public.empresas, $1)",
      [origem.dados]
    );
  }).catch((erro) => {
    if (erro.code === "ERR_ASSERTION") throw erro;
    throw new Error("Falha na restauração da fixture de Auth. Código: " + (erro.code || "indisponível"));
  });

  const sessao = await empresas.autenticar(loja.email, loja.senha);
  assert.equal(sessao.slug, loja.slug);
  const config = await app.pedir("/api/config", { token: sessao.token });
  const configVizinha = await app.pedir("/api/config", { token: vizinha.token });
  assert.equal(config.status, 200);
  assert.equal(configVizinha.status, 200);
  assert.equal(config.corpo.restaurante.nome, loja.nome);
  assert.equal(configVizinha.corpo.restaurante.nome, vizinha.nome);
});
