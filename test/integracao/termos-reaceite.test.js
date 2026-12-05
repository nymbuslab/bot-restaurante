require("./ajuda/ambiente");
process.env.TERMO_REACEITE_OBRIGATORIO = "1";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../../src/db");
const { TERMOS_VERSAO } = require("../../src/empresas");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

let antiga;
after(async () => {
  await app.derrubar();
  if (antiga) await db.query("DELETE FROM auditoria WHERE evento = 'termos_aceitos' AND slug = $1", [antiga.slug]);
  await tenant.limparTudo();
});

test("o reaceite exige a versão vigente e grava apenas uma vez para a empresa da sessão", async () => {
  antiga = await tenant.criarEmpresa("termos-antigos");
  const nova = await tenant.criarEmpresa("termos-atuais");
  await db.query("UPDATE empresas SET termos_versao = $1 WHERE slug = $2", ["2000-01-01", antiga.slug]);

  const caminho = "/api/conta/termos";
  const consultar = (emp) => app.pedir(caminho, { token: emp.token });
  const registrar = (corpo, token) => app.pedir(caminho, { corpo, token });
  assert.equal((await consultar(nova)).corpo.reaceiteNecessario, false);
  assert.equal((await consultar(antiga)).corpo.reaceiteNecessario, true);
  const sessao = await app.pedir("/api/login", { corpo: { email: antiga.email, senha: antiga.senha } });
  assert.equal(sessao.status, 200);
  assert.equal(sessao.corpo.onboardingConcluido, false);
  assert.equal(sessao.corpo.reaceiteNecessario, true);
  assert.equal((await app.pedir("/api/config", { token: antiga.token })).status, 428);
  assert.equal((await app.pedir("/api/config", { token: nova.token })).status, 200);
  assert.equal((await registrar({ aceito: true, versao: TERMOS_VERSAO })).status, 401);
  assert.equal((await registrar({ aceito: "sim", versao: TERMOS_VERSAO }, antiga.token)).status, 400);
  assert.equal((await registrar({ aceito: true, versao: "2000-01-01" }, antiga.token)).status, 409);

  const corpo = { aceito: true, versao: TERMOS_VERSAO, slug: nova.slug };
  const [aceite, repeticao] = await Promise.all([registrar(corpo, antiga.token), registrar(corpo, antiga.token)]);
  assert.equal(aceite.status, 200);
  assert.equal(repeticao.status, 200);
  assert.equal(aceite.corpo.reaceiteNecessario, false);
  assert.equal(aceite.corpo.versaoAceita, TERMOS_VERSAO);
  assert.ok(aceite.corpo.aceitoEm);
  assert.equal(repeticao.corpo.aceitoEm, aceite.corpo.aceitoEm);
  assert.equal((await app.pedir("/api/config", { token: antiga.token })).status, 200);

  const { rows } = await db.query(
    "SELECT slug, detalhe FROM auditoria WHERE evento = 'termos_aceitos' AND slug = ANY($1::text[])",
    [[antiga.slug, nova.slug]],
  );
  assert.deepEqual(rows, [{ slug: antiga.slug, detalhe: { versao: TERMOS_VERSAO } }]);
});
