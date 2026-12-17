// ---------------------------------------------------------------------------
// exigeAuth com a Equipe (D-02, D-04, D-28, D-45): ligada, a pessoa identificada
// vira o ator e a falta dela devolve 428; desligada, nada muda. As rotas isentas
// (agente, Termos e as de identificar) seguem com o dono do e-mail como ator.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");
// Lido no require do empresas.js: liga o 428 de Termos pendentes nesta bateria.
process.env.TERMO_REACEITE_OBRIGATORIO = "1";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const { TERMOS_VERSAO } = require("../../src/empresas");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const PESSOAS = [
  { nome: "Ana", pin: "246810", papel: "Atendente" },
  { nome: "Gil", pin: "135791", papel: "Garçom" },
];

async function lojaLigada(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo, { plano: "completo" });
  await equipe.prepararEquipe(emp, PESSOAS);
  return emp;
}

test("Equipe ligada: sem cookie 428 identificacao_necessaria, com cookie 200 e o agente segue sem pessoa", async () => {
  const emp = await lojaLigada("ident-ligada");

  const sem = await app.pedir("/api/pedidos", { token: emp.token });
  assert.equal(sem.status, 428);
  assert.equal(sem.corpo.codigo, "identificacao_necessaria");

  const { cookie } = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  const com = await app.pedir("/api/pedidos", { token: emp.token, cookie });
  assert.equal(com.status, 200);

  const agente = await app.pedir("/api/agente/pendentes", { token: emp.token });
  assert.equal(agente.status, 200);
});

test("Equipe desligada: sem cookie 200 e o ator segue o dono mesmo com cookie de pessoa", async () => {
  const emp = await equipe.criarEmpresa("ident-desligada", { plano: "completo" });
  await equipe.prepararEquipe(emp, PESSOAS, { ligada: false });

  assert.equal((await app.pedir("/api/pedidos", { token: emp.token })).status, 200);

  // /api/conta exige conta.credenciais, que só o dono (ou Admin) tem: o 200
  // com o cookie do Garçom prova que o ator continuou sendo o dono.
  const { cookie } = await equipe.criarSessao(emp, emp.equipe.usuarios.Gil.id);
  assert.equal((await app.pedir("/api/conta", { token: emp.token, cookie })).status, 200);
});

test("rotas isentas nunca devolvem 428 sem cookie", async () => {
  const emp = await lojaLigada("ident-isentas");
  const casos = [
    ["/api/equipe/pessoas", {}],
    ["/api/equipe/identificar", { corpo: {} }],
    ["/api/equipe/estado", {}],
    ["/api/equipe/recuperar-pin", { corpo: {} }],
    ["/api/agente/pendentes", {}],
    ["/api/agente/fila", {}],
    ["/api/conta/termos", {}],
  ];
  for (const [rota, extra] of casos) {
    const r = await app.pedir(rota, Object.assign({ token: emp.token }, extra));
    assert.notEqual(r.status, 428, rota + " pediu identificação");
    assert.ok(r.status < 500, rota + " quebrou: " + r.status);
  }
  // Rota que pede pessoa, para provar que a loja está mesmo ligada.
  assert.equal((await app.pedir("/api/config", { token: emp.token })).status, 428);
});

test("nas isentas o ator é o dono: Atendente identificado aceita os Termos sem 403 (D-45)", async () => {
  const emp = await lojaLigada("ident-termos");
  await db.query("update public.empresas set termos_versao = '2000-01-01' where id = $1", [emp.empresaId]);
  const { cookie } = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);

  const consulta = await app.pedir("/api/conta/termos", { token: emp.token, cookie });
  assert.equal(consulta.status, 200);
  const aceite = await app.pedir("/api/conta/termos", { token: emp.token, cookie, corpo: { aceito: true, versao: TERMOS_VERSAO } });
  assert.equal(aceite.status, 200);
  const r = await db.query("select termos_versao from public.empresas where id = $1", [emp.empresaId]);
  assert.equal(r.rows[0].termos_versao, TERMOS_VERSAO);
});

test("Termos pendentes devolvem o 428 de Termos antes do de identificação", async () => {
  const emp = await lojaLigada("ident-ordem");
  await db.query("update public.empresas set termos_versao = '2000-01-01' where id = $1", [emp.empresaId]);
  const r = await app.pedir("/api/pedidos", { token: emp.token });
  assert.equal(r.status, 428);
  assert.equal(r.corpo.codigo, "termos_pendentes");
});

test("cookie vencido ou encerrado devolve 428", async () => {
  const emp = await lojaLigada("ident-vencido");
  const vencida = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id, { horas: -1 });
  const r = await app.pedir("/api/pedidos", { token: emp.token, cookie: vencida.cookie });
  assert.equal(r.status, 428);
  assert.equal(r.corpo.codigo, "identificacao_necessaria");

  const viva = await equipe.criarSessao(emp, emp.equipe.usuarios.Ana.id);
  await db.query("update public.equipe_sessoes set encerrada_em = now() where id = $1", [viva.sessaoId]);
  assert.equal((await app.pedir("/api/pedidos", { token: emp.token, cookie: viva.cookie })).status, 428);
});
