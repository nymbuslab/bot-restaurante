// ---------------------------------------------------------------------------
// Quem autoriza na hora (D-10, D-26): o PIN de quem autoriza é conferido como no
// identificar, contando as tentativas e bloqueando no quinto erro (D-01), e a
// pessoa precisa ter a permissão da ação. Não abre sessão.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const dominio = require("../../src/equipe");
const auditoria = require("../../src/auditoria-operacional");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

const PESSOAS = [
  { nome: "Bruno", pin: "222222", papel: "Supervisor" },
  { nome: "Ana", pin: "333333", papel: "Atendente" },
];

test("PIN do Supervisor autoriza sangria e devolve { id, nome }; o PIN errado conta tentativa e o quinto bloqueia", async () => {
  const emp = await equipe.criarEmpresa("autorizar");
  await equipe.prepararEquipe(emp, PESSOAS);
  const bruno = emp.equipe.usuarios.Bruno.id;

  const ok = await dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "222222", acao: "sangria" });
  assert.deepEqual(ok, { id: bruno, nome: "Bruno" });
  const sessoes = await db.query("select count(*)::int as n from public.equipe_sessoes where empresa_id = $1", [emp.empresaId]);
  assert.equal(sessoes.rows[0].n, 0, "autorizar não abre sessão");

  await assert.rejects(
    () => dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "000000", acao: "sangria" }),
    (e) => e.status === 401 && e.tentativas === 1
  );
  const t = await db.query("select tentativas_pin from public.equipe_usuarios where id = $1", [bruno]);
  assert.equal(t.rows[0].tentativas_pin, 1, "a tentativa errada ficou gravada");

  for (let i = 0; i < 3; i++) {
    await assert.rejects(() => dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "000000", acao: "sangria" }), { status: 401 });
  }
  await assert.rejects(
    () => dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "000000", acao: "sangria" }),
    (e) => e.status === 423 && !!e.bloqueadoAte
  );
  await assert.rejects(
    () => dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "222222", acao: "sangria" }),
    { status: 423 },
    "bloqueado recusa até o PIN certo"
  );
  const aud = await db.query(
    "select evento from public.auditoria_operacional where empresa_id = $1 and evento in ('pin_incorreto', 'pin_bloqueado')",
    [emp.empresaId]
  );
  assert.equal(aud.rows.length, 6);
});

test("PIN certo de quem não tem a permissão devolve 403 'Essa pessoa não pode autorizar.'", async () => {
  const emp = await equipe.criarEmpresa("autorizar-nao");
  await equipe.prepararEquipe(emp, PESSOAS);
  await assert.rejects(
    () => dominio.autorizar(emp.empresaId, { usuarioId: emp.equipe.usuarios.Ana.id, pin: "333333", acao: "sangria" }),
    (e) => e.status === 403 && e.message === "Essa pessoa não pode autorizar."
  );
  // Desconto: o Supervisor cobre até 20%, não 25%.
  const bruno = emp.equipe.usuarios.Bruno.id;
  assert.deepEqual(
    await dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "222222", acao: "desconto", contexto: { pct: 20 } }),
    { id: bruno, nome: "Bruno" }
  );
  await assert.rejects(
    () => dominio.autorizar(emp.empresaId, { usuarioId: bruno, pin: "222222", acao: "desconto", contexto: { pct: 25 } }),
    { status: 403, message: "Essa pessoa não pode autorizar." }
  );
  // Pessoa de outra loja não autoriza aqui.
  const outra = await equipe.criarEmpresa("autorizar-outra");
  await assert.rejects(
    () => dominio.autorizar(outra.empresaId, { usuarioId: bruno, pin: "222222", acao: "sangria" }),
    { status: 404 }
  );
});

test("as chaves novas entram na whitelist da auditoria e o PIN nunca entra no detalhe", () => {
  const d = auditoria.detalheSeguro({
    autorizadoPorId: "a", itemIndice: 2, clienteId: "c", usuarioAlvoId: "u", pin: "123456", pin_hash: "x", token: "t",
  });
  assert.deepEqual(d, { autorizadoPorId: "a", itemIndice: 2, clienteId: "c", usuarioAlvoId: "u" });
});
