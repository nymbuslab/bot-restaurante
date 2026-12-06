const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

// ---------------------------------------------------------------------------
// Aviso de queda do WhatsApp: incidente no Monitoramento + estado persistido +
// e-mail ao dono, UMA vez por queda e só para quem tem acesso liberado.
// ---------------------------------------------------------------------------

const log = { incidentes: [], emails: [], desconectados: [] };
let empresa = null;
let avisoLivre = true;

function stub(modulo, exports) {
  require.cache[require.resolve("../src/" + modulo)] = { exports };
}
stub("incidentes", { registrar: async (tipo, mensagem) => { log.incidentes.push({ tipo, mensagem }); } });
stub("wa-estado", {
  marcarDesconectado: async (slug, motivo) => { log.desconectados.push({ slug, motivo }); return { primeiraVez: true, estado: { desconectadoEm: "2026-12-04T02:57:00.000Z" } }; },
  reivindicarAviso: async () => { const ok = avisoLivre; avisoLivre = false; return ok; },
});
stub("empresas", {
  buscarPorSlug: async () => empresa,
  acessoLiberado: (emp) => !!emp && emp.ativo && ["trialing", "active", "cortesia"].includes(emp.assinaturaStatus),
});
stub("email", { whatsappDesconectado: async (to, nome, desde, motivo) => { log.emails.push({ to, nome, desde, motivo }); } });

const { avisarQueda } = require("../src/wa-aviso");

beforeEach(() => {
  log.incidentes = []; log.emails = []; log.desconectados = [];
  avisoLivre = true;
  empresa = { slug: "loja", nome: "Loja", email: "dono@exemplo.invalid", ativo: true, assinaturaStatus: "cortesia" };
});

test("401: incidente whatsapp_desconectado, estado gravado e e-mail ao dono", async () => {
  await avisarQueda("loja", "sessao_encerrada", 401);
  assert.deepEqual(log.incidentes, [{ tipo: "whatsapp_desconectado", mensagem: "loja: sessao_encerrada (401)" }]);
  assert.deepEqual(log.desconectados, [{ slug: "loja", motivo: "sessao_encerrada" }]);
  assert.deepEqual(log.emails, [{ to: "dono@exemplo.invalid", nome: "Loja", desde: "2026-12-04T02:57:00.000Z", motivo: "sessao_encerrada" }]);
});

test("uma vez por queda: a segunda chamada não manda outro e-mail", async () => {
  await avisarQueda("loja", "conexao_substituida", 440);
  await avisarQueda("loja", "sessao_encerrada", 401);
  assert.equal(log.emails.length, 1);
  assert.equal(log.incidentes.length, 2, "o incidente continua registrando (o Monitoramento agrupa)");
});

test("403 mantém o tipo de incidente antigo e também manda e-mail", async () => {
  await avisarQueda("loja", "whatsapp_recusado", 403);
  assert.deepEqual(log.incidentes, [{ tipo: "whatsapp_recusado", mensagem: "loja" }]);
  assert.equal(log.emails.length, 1);
});

test("tenant suspenso ou sem assinatura: incidente sim, e-mail não", async () => {
  empresa.ativo = false;
  await avisarQueda("loja", "sessao_encerrada", 401);
  empresa.ativo = true; empresa.assinaturaStatus = "canceled";
  await avisarQueda("loja", "sessao_encerrada", 401);
  assert.equal(log.incidentes.length, 2);
  assert.deepEqual(log.emails, []);
  assert.equal(avisoLivre, true, "sem acesso liberado, a trava do e-mail nem é consumida");
});

test("falha ao mandar o e-mail não estoura no handler do socket", async () => {
  require.cache[require.resolve("../src/email")].exports.whatsappDesconectado = async () => { throw new Error("Resend fora"); };
  await assert.doesNotReject(avisarQueda("loja", "sessao_encerrada", 401));
});
