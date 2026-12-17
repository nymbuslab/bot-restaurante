// ---------------------------------------------------------------------------
// LIGAR E DESLIGAR A EQUIPE (D-02, D-12, D-35, D-40) — a primeira ligação cria o
// Admin; religar restaura como estava e derruba as sessões de antes.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const dominio = require("../../src/equipe");
const equipe = require("./ajuda/equipe");

after(async () => {
  await equipe.limparTudo();
});

async function estado(emp) {
  const e = await db.query("select equipe_ligada from public.empresas where id = $1", [emp.empresaId]);
  const u = await db.query("select id, nome from public.equipe_usuarios where empresa_id = $1 order by id", [emp.empresaId]);
  const p = await db.query("select id, nome from public.equipe_papeis where empresa_id = $1 order by id", [emp.empresaId]);
  return { ligada: e.rows[0].equipe_ligada, usuarios: u.rows, papeis: p.rows };
}

test("ligar, desligar e ligar de novo mantém pessoas e papéis, alterna equipe_ligada e encerra as sessões de antes", async () => {
  const emp = await equipe.criarEmpresa("ligar-ciclo");

  const primeira = await dominio.ligar(emp.empresaId, { nome: "Dora", pin: "135790" });
  assert.equal(primeira.adminCriado, true);
  const ligada = await estado(emp);
  assert.equal(ligada.ligada, true);
  assert.equal(ligada.papeis.length, 4);
  assert.deepEqual(ligada.usuarios.map((u) => u.nome), ["Dora"]);

  const dora = ligada.usuarios[0].id;
  const ok = await dominio.identificar(emp.empresaId, dora, "135790");
  assert.equal(ok.ok, true);

  await dominio.desligar(emp.empresaId);
  const desligada = await estado(emp);
  assert.equal(desligada.ligada, false);
  assert.deepEqual(desligada.usuarios, ligada.usuarios);
  assert.deepEqual(desligada.papeis, ligada.papeis);

  const religou = await dominio.ligar(emp.empresaId, {});
  assert.equal(religou.adminCriado, false);
  const depois = await estado(emp);
  assert.equal(depois.ligada, true);
  assert.deepEqual(depois.usuarios, ligada.usuarios, "não criou outro Admin");
  assert.deepEqual(depois.papeis, ligada.papeis);

  const abertas = await db.query(
    "select count(*)::int as n from public.equipe_sessoes where empresa_id = $1 and encerrada_em is null",
    [emp.empresaId]
  );
  assert.equal(abertas.rows[0].n, 0, "toda sessão de antes de religar foi encerrada");
  assert.equal(await dominio.resolverSessao(emp.empresaId, ok.token), null);

  // O Admin da primeira vez identifica com o mesmo PIN depois de religar.
  const de_novo = await dominio.identificar(emp.empresaId, dora, "135790");
  assert.equal(de_novo.ok, true);
});

test("religar com Admin ativo ignora nome e PIN enviados e não cria outro Admin", async () => {
  const emp = await equipe.criarEmpresa("ligar-com-admin");
  await dominio.ligar(emp.empresaId, { nome: "Dora", pin: "135790" });
  await dominio.desligar(emp.empresaId);
  await dominio.ligar(emp.empresaId, { nome: "Outro", pin: "999999" });
  const r = await db.query(
    `select count(*)::int as n from public.equipe_usuarios u
       join public.equipe_papeis p on p.id = u.papel_id where u.empresa_id = $1 and p.admin`,
    [emp.empresaId]
  );
  assert.equal(r.rows[0].n, 1);
});

test("na primeira vez, ligar sem PIN de 6 dígitos devolve 400 e a empresa segue desligada", async () => {
  const emp = await equipe.criarEmpresa("ligar-sem-pin");
  await assert.rejects(() => dominio.ligar(emp.empresaId, { nome: "Dora" }), (e) => e.status === 400);
  const e = await estado(emp);
  assert.equal(e.ligada, false);
  assert.equal(e.usuarios.length, 0);
  assert.equal(e.papeis.length, 0, "nada fica pela metade");
});

test("desbloquear zera tentativas_pin e bloqueado_ate e a pessoa volta a entrar", async () => {
  const emp = await equipe.criarEmpresa("ligar-desbloquear");
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "222222", papel: "Atendente" },
  ]);
  const ana = emp.equipe.usuarios.Ana.id;
  for (let i = 0; i < 5; i++) await dominio.identificar(emp.empresaId, ana, "000000");
  assert.equal((await dominio.identificar(emp.empresaId, ana, "222222")).bloqueado, true);

  await dominio.desbloquear(emp.empresaId, ana, { tipo: "funcionario", id: emp.equipe.usuarios.Dora.id });
  const r = await db.query("select tentativas_pin, bloqueado_ate from public.equipe_usuarios where id = $1", [ana]);
  assert.equal(r.rows[0].tentativas_pin, 0);
  assert.equal(r.rows[0].bloqueado_ate, null);
  assert.equal((await dominio.identificar(emp.empresaId, ana, "222222")).ok, true);

  const ev = await db.query(
    "select ator_id, detalhe from public.auditoria_operacional where empresa_id = $1 and evento = 'pin_desbloqueado'",
    [emp.empresaId]
  );
  assert.equal(ev.rows.length, 1);
  assert.equal(ev.rows[0].ator_id, emp.equipe.usuarios.Dora.id);
  assert.equal(ev.rows[0].detalhe.funcionarioId, ana);

  const B = await equipe.criarEmpresa("ligar-desbloquear-b");
  await assert.rejects(() => dominio.desbloquear(B.empresaId, ana), (e) => e.status === 404);
});
