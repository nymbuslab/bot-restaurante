// ---------------------------------------------------------------------------
// Editar e cancelar conta do Contas a Receber pedem receber.estornar ou a
// autorização na hora (D-32, D-26), e o evento grava quem autorizou (D-41).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");
process.env.CONTAS_RECEBER_TENANTS = "*";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

let telefones = 0;
async function contaAvulsa(emp) {
  const telefone = "1199998" + String(3000 + ++telefones).padStart(4, "0");
  const cli = await app.pedir("/api/clientes", emp.como.Ana({ corpo: { nome: "Cliente Conta " + telefones, telefone, permitePrazo: true } }));
  assert.equal(cli.status, 201, JSON.stringify(cli.corpo));
  const conta = await app.pedir("/api/receber/avulsas", emp.como.Ana({
    corpo: { clienteId: cli.corpo.id, chave: randomUUID(), referencia: "Conta", valor: 4000,
      parcelas: [{ valor: 2000, vencimento: "2027-01-31" }, { valor: 2000, vencimento: "2027-02-28" }] },
  }));
  assert.equal(conta.status, 200, JSON.stringify(conta.corpo));
  return conta.corpo.ids;
}

async function eventos(emp, tituloId, tipo) {
  const r = await db.query(
    `select ator_id, ator_nome, autorizado_por_id, autorizado_por_nome
       from public.receber_eventos where empresa_id = $1 and titulo_id = $2 and tipo = $3`,
    [emp.empresaId, tituloId, tipo]
  );
  return r.rows;
}

test("PATCH do título por Atendente com a autorização do Supervisor grava o ajuste com autorizado_por_nome Bruno", async () => {
  const emp = await lojaOperando("titulo-ajuste");
  const [id] = await contaAvulsa(emp);
  const corpo = { valor: 2500, vencimento: "2027-01-31", motivo: "Correção" };
  const sem = await app.pedir("/api/receber/titulos/" + id, emp.como.Ana({ metodo: "PATCH", corpo }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  const com = await app.pedir("/api/receber/titulos/" + id, emp.como.Ana({
    metodo: "PATCH", corpo: Object.assign({ autorizacao: emp.autorizacaoDe("Bruno") }, corpo),
  }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  assert.deepEqual(await eventos(emp, id, "ajuste"), [
    { ator_id: emp.id.Ana, ator_nome: "Ana", autorizado_por_id: emp.id.Bruno, autorizado_por_nome: "Bruno" },
  ]);
});

test("cancelar título por Atendente sem autorização 403 e por quem tem receber.estornar passa direto", async () => {
  const emp = await lojaOperando("titulo-cancelar");
  const [id] = await contaAvulsa(emp);
  const sem = await app.pedir("/api/receber/titulos/" + id + "/cancelar", emp.como.Ana({ corpo: { motivo: "Desistiu" } }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  const direto = await app.pedir("/api/receber/titulos/" + id + "/cancelar", emp.como.Bruno({ corpo: { motivo: "Desistiu" } }));
  assert.equal(direto.status, 200, JSON.stringify(direto.corpo));
  assert.deepEqual(await eventos(emp, id, "cancelamento"), [
    { ator_id: emp.id.Bruno, ator_nome: "Bruno", autorizado_por_id: null, autorizado_por_nome: null },
  ]);
});

test("com a Equipe desligada o dono ajusta e cancela como hoje, sem nome de pessoa no evento", async () => {
  const emp = await lojaOperando("titulo-off", { ligada: false });
  emp.como.Ana = emp.dono;
  const [id, id2] = await contaAvulsa(emp);
  const r = await app.pedir("/api/receber/titulos/" + id, emp.dono({ metodo: "PATCH", corpo: { valor: 2500, vencimento: "2027-01-31", motivo: "Correção" } }));
  assert.equal(r.status, 200);
  assert.equal((await app.pedir("/api/receber/titulos/" + id2 + "/cancelar", emp.dono({ corpo: { motivo: "Desistiu" } }))).status, 200);
  const ev = await eventos(emp, id, "ajuste");
  assert.equal(ev.length, 1);
  assert.equal(ev[0].ator_nome, null);
  assert.equal(ev[0].autorizado_por_id, null);
});
