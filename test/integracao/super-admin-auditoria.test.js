require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const db = require("../../src/db");
const empresas = require("../../src/empresas");
const plataforma = require("../../src/plataforma");

const emailMasterTeste = "auditoria@example.invalid";
process.env.SUPERADMIN_EMAIL = emailMasterTeste;
process.env.SUPERADMIN_MFA_OBRIGATORIO = "1";
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

let alvo;
after(async () => {
  await app.derrubar();
  if (alvo) await db.query("DELETE FROM auditoria WHERE slug = $1 AND evento LIKE 'admin_%'", [alvo.slug]);
  await tenant.limparTudo();
});

test("alterações do super-admin registram ator, restaurante e ação sem duplicar operações sem efeito", async (t) => {
  alvo = await tenant.criarEmpresa("auditoria-admin", { plano: "essencial" });
  const idMaster = randomUUID();
  t.mock.method(plataforma, "obterMaster", async () => null);
  t.mock.method(empresas, "emailDoToken", async (token) => {
    if (token === "master-ficticio") return { id: idMaster, email: emailMasterTeste, aal: "aal2" };
    if (token === "master-so-senha") return { id: idMaster, email: emailMasterTeste, aal: "aal1" };
    return { id: alvo.userId, email: "restaurante@example.invalid" };
  });

  const rota = "/api/admin/tenants/" + alvo.slug;
  const executar = (acao, corpo, token = "master-ficticio") => app.pedir(rota + "/" + acao, {
    token, metodo: "PATCH", corpo,
  });
  assert.equal((await executar("plano", { plano: "completo" }, "restaurante")).status, 401);
  const semMfa = await executar("plano", { plano: "completo" }, "master-so-senha");
  assert.equal(semMfa.status, 403);
  assert.equal(semMfa.corpo.codigo, "mfa_necessario");
  assert.equal((await executar("plano", { plano: "inválido" })).status, 400);
  assert.equal((await executar("plano", { plano: "completo" })).status, 200);
  assert.equal((await executar("plano", { plano: "completo" })).corpo.jaNoPlano, true);
  assert.equal((await executar("suspender", {})).status, 200);
  assert.equal((await executar("reativar", {})).status, 200);

  const { rows } = await db.query(
    "SELECT evento, detalhe FROM auditoria WHERE slug = $1 AND evento LIKE 'admin_%' ORDER BY criado_em",
    [alvo.slug],
  );
  assert.deepEqual(rows, [
    { evento: "admin_plano_alterado", detalhe: { adminUserId: idMaster, anterior: "essencial", plano: "completo" } },
    { evento: "admin_restaurante_suspenso", detalhe: { adminUserId: idMaster, ajusteCobrancaPendente: false } },
    { evento: "admin_restaurante_reativado", detalhe: { adminUserId: idMaster, ajusteCobrancaPendente: false } },
  ]);
});
