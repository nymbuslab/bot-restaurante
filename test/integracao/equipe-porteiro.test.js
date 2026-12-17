// ---------------------------------------------------------------------------
// exigePermissao e atorPode com a pessoa identificada: o papel Admin passa em
// tudo, as 4 exclusivas (equipe.gerenciar, assinatura.gerenciar,
// conta.credenciais, conta.excluir) são só do Admin e o resto segue as
// permissões do papel (D-25, D-29). A negação fica na auditoria.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const P = require("../../public/equipe-permissoes");
const { atorTem } = require("../../src/servidor");
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const PESSOAS = [
  { nome: "Dora", pin: "111111", papel: "Admin" },
  { nome: "Bia", pin: "222222", papel: "Supervisor" },
  { nome: "Gil", pin: "444444", papel: "Garçom" },
];

test("Garçom recebe 403 em GET /api/caixa com permissao_negada na auditoria e o Admin que não é o dono salva o cardápio", async () => {
  const emp = await equipe.criarEmpresa("porteiro", { plano: "completo" });
  await equipe.prepararEquipe(emp, PESSOAS);

  const gil = await equipe.criarSessao(emp, emp.equipe.usuarios.Gil.id);
  const negado = await app.pedir("/api/caixa", { token: emp.token, cookie: gil.cookie });
  assert.equal(negado.status, 403);
  const aud = await db.query(
    `select ator_tipo, ator_id, detalhe from public.auditoria_operacional
      where empresa_id = $1 and evento = 'permissao_negada'`,
    [emp.empresaId]
  );
  assert.equal(aud.rows.length, 1);
  assert.equal(aud.rows[0].ator_tipo, "funcionario");
  assert.equal(aud.rows[0].ator_id, emp.equipe.usuarios.Gil.id);

  const dora = await equipe.criarSessao(emp, emp.equipe.usuarios.Dora.id);
  const salvou = await app.pedir("/api/cardapio", {
    token: emp.token, cookie: dora.cookie, metodo: "PUT", corpo: tenant.cardapioDeUmItem(),
  });
  assert.equal(salvou.status, 200);
  // O Garçom não tem cardapio.editar.
  const garcom = await app.pedir("/api/cardapio", {
    token: emp.token, cookie: gil.cookie, metodo: "PUT", corpo: tenant.cardapioDeUmItem(),
  });
  assert.equal(garcom.status, 403);
});

test("Supervisor com todas as permissões gravadas no papel não passa nas exclusivas do Admin", async () => {
  const emp = await equipe.criarEmpresa("porteiro-excl", { plano: "completo" });
  await equipe.prepararEquipe(emp, PESSOAS);
  // Grava direto no banco, sem a limpeza do domínio, as 30 strings no papel.
  await db.query("update public.equipe_papeis set permissoes = $2 where id = $1", [emp.equipe.papeis.Supervisor.id, P.CATALOGO]);

  const bia = await equipe.criarSessao(emp, emp.equipe.usuarios.Bia.id);
  assert.equal((await app.pedir("/api/conta", { token: emp.token, cookie: bia.cookie })).status, 403);
  assert.equal((await app.pedir("/api/assinatura", { token: emp.token, cookie: bia.cookie })).status, 403);
  assert.equal((await app.pedir("/api/cardapio/link", { token: emp.token, cookie: bia.cookie })).status, 200);

  const dora = await equipe.criarSessao(emp, emp.equipe.usuarios.Dora.id);
  assert.equal((await app.pedir("/api/conta", { token: emp.token, cookie: dora.cookie })).status, 200);
});

test("atorTem: Supervisor com as 30 permissões no papel recebe não para equipe.gerenciar", () => {
  const sup = { tipo: "funcionario", admin: false, permissoes: P.CATALOGO.slice() };
  for (const p of P.EXCLUSIVAS_ADMIN) assert.equal(atorTem(sup, p), false, p);
  assert.equal(atorTem(sup, "caixa.ver"), true);
});

test("atorTem dá a resposta da tabela D-25 para os 4 papéis padrão em todas as 30 permissões", () => {
  for (const [nome, papel] of Object.entries(P.PADRAO)) {
    const ator = { tipo: "funcionario", admin: papel.admin, permissoes: papel.permissoes };
    for (const p of P.CATALOGO) {
      const esperado = papel.admin ? true : papel.permissoes.includes(p) && !P.EXCLUSIVAS_ADMIN.includes(p);
      assert.equal(atorTem(ator, p), esperado, nome + " / " + p);
    }
  }
  assert.equal(atorTem({ tipo: "dono" }, "equipe.gerenciar"), true);
  assert.equal(atorTem(null, "pedidos.ver"), false);
});
