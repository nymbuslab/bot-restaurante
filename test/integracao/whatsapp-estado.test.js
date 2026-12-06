// ---------------------------------------------------------------------------
// ESTADO DO WHATSAPP NO BANCO — "desconectado desde", motivo, trava do e-mail e
// pausa do dono, contra o Postgres real (migração 20261206180000_whatsapp_estado).
//
// O WhatsApp de verdade não entra aqui (ver bot.test.js): a queda é simulada pelo
// mesmo caminho que o handler do socket usa, `waAviso.avisarQueda`. O e-mail é
// substituído por um espião: o .env.test pode ter chave do Resend e e-mail não
// pode sair de teste.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const db = require("../../src/db");
const waEstado = require("../../src/wa-estado");
const waAviso = require("../../src/wa-aviso");
const email = require("../../src/email");

const enviados = [];
const emailOriginal = email.whatsappDesconectado;
let A;
let B;

before(async () => {
  email.whatsappDesconectado = async (to, nome, desde, motivo) => { enviados.push({ to, desde, motivo }); };
  A = await tenant.criarEmpresa("wa-a");
  B = await tenant.criarEmpresa("wa-b");
});

after(async () => {
  email.whatsappDesconectado = emailOriginal;
  await db.query("DELETE FROM incidentes WHERE tipo = 'whatsapp_desconectado' AND mensagem LIKE ANY($1::text[])", [[A.slug + ":%", B.slug + ":%"]]);
  await app.derrubar();
  await tenant.limparTudo();
});

const status = async (loja) => (await app.pedir("/api/status", { token: loja.token })).corpo;

test("restaurante novo: não configurado, sem motivo (convite neutro no painel)", async () => {
  const s = await status(A);
  assert.equal(s.status, "desligado");
  assert.equal(s.configurado, false);
  assert.equal(s.motivo, undefined);
});

test("queda: incidente, estado gravado e UM e-mail, mesmo com quedas repetidas", async () => {
  await waAviso.avisarQueda(A.slug, "conexao_substituida", 440);
  const { rows: [antes] } = await db.query("SELECT whatsapp_desconectado_em FROM empresas WHERE slug = $1", [A.slug]);
  await waAviso.avisarQueda(A.slug, "sessao_encerrada", 401);
  const { rows: [depois] } = await db.query(
    "SELECT whatsapp_status, whatsapp_motivo, whatsapp_desconectado_em, whatsapp_aviso_em FROM empresas WHERE slug = $1", [A.slug]);

  assert.equal(depois.whatsapp_status, "desconectado");
  assert.equal(depois.whatsapp_motivo, "sessao_encerrada", "o motivo mais recente vale (o painel mostra Gerar novo QR)");
  assert.equal(depois.whatsapp_desconectado_em.getTime(), antes.whatsapp_desconectado_em.getTime(), "o 'desde' é o início da queda");
  assert.ok(depois.whatsapp_aviso_em, "trava do e-mail gravada");
  assert.deepEqual(enviados.map((e) => [e.to, e.motivo]), [[A.email, "conexao_substituida"]], "um e-mail por queda");

  const { rows: inc } = await db.query("SELECT mensagem FROM incidentes WHERE tipo = 'whatsapp_desconectado' AND mensagem LIKE $1 ORDER BY mensagem", [A.slug + ":%"]);
  assert.deepEqual(inc.map((r) => r.mensagem), [`${A.slug}: conexao_substituida (440)`, `${A.slug}: sessao_encerrada (401)`]);
});

test("o aviso sobrevive ao restart: com o cache limpo, o painel lê do banco", async () => {
  waEstado._limparCache();
  const s = await status(A);
  assert.equal(s.motivo, "sessao_encerrada");
  assert.ok(s.desconectadoEm);
  assert.equal(s.configurado, true);
});

test("a queda de um restaurante não aparece para o outro", async () => {
  const s = await status(B);
  assert.equal(s.motivo, undefined);
  assert.equal(s.desconectadoEm, null);
});

test("reconectar zera a queda; a próxima queda manda e-mail de novo", async () => {
  await waEstado.marcarConectado(A.slug);
  waEstado._limparCache();
  const s = await status(A);
  assert.equal(s.desconectadoEm, null);
  assert.equal(s.configurado, true);

  await waAviso.avisarQueda(A.slug, "reconexao_esgotada", 428);
  assert.equal(enviados.length, 2);
  assert.equal(enviados[1].motivo, "reconexao_esgotada");
});

test("sem acesso liberado: incidente sim, e-mail não", async () => {
  await db.query("UPDATE empresas SET assinatura_status = 'canceled' WHERE slug = $1", [B.slug]);
  await waAviso.avisarQueda(B.slug, "sessao_encerrada", 401);
  assert.equal(enviados.filter((e) => e.to === B.email).length, 0);
  const { rows } = await db.query("SELECT whatsapp_status, whatsapp_aviso_em FROM empresas WHERE slug = $1", [B.slug]);
  assert.equal(rows[0].whatsapp_status, "desconectado");
  assert.equal(rows[0].whatsapp_aviso_em, null);
});

test("Desconectar pelo painel pausa: sem queda, e o boot pula esse restaurante", async () => {
  const r = await app.pedir("/api/bot/desconectar", { token: A.token, corpo: {} });
  assert.equal(r.status, 200);
  const s = await status(A);
  assert.equal(s.motivo, "pausado");
  assert.equal(s.desconectadoEm, null);
  assert.ok((await waEstado.slugsPausados()).includes(A.slug));
  assert.ok(!(await waEstado.slugsPausados()).includes(B.slug));
});

test("motivo fora da lista é barrado também pelo banco (CHECK)", async () => {
  await assert.rejects(db.query("UPDATE empresas SET whatsapp_motivo = 'qualquer' WHERE slug = $1", [A.slug]));
});
