// ---------------------------------------------------------------------------
// Estornos com autorização na hora (D-06, D-26): o estorno no caixa e o estorno
// de baixa do Contas a Receber pedem o PIN de quem pode estornar, e gravam ator
// e autorizador na mesma transação do movimento (D-14, D-17, D-41).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");
// O Contas a Receber está em piloto por loja; a bateria dele liga para todas.
process.env.CONTAS_RECEBER_TENANTS = "*";

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

test("estorno no caixa: sem caixa.estornar e sem autorização 403; com a autorização do Bruno grava ator e autorizador no movimento", async () => {
  const emp = await lojaOperando("estorno-caixa");
  const p = await vender(emp, emp.como.Ana(), { pago: true });

  const sem = await app.pedir("/api/caixa/estornar/" + p.id, emp.como.Ana({ corpo: {} }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.permissao, "caixa.estornar");

  const com = await app.pedir("/api/caixa/estornar/" + p.id, emp.como.Ana({ corpo: { autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  const m = await db.query(
    `select ator_id, ator_nome, autorizado_por_id, autorizado_por_nome
       from public.caixa_movimentos where empresa_id = $1 and pedido_id = $2 and tipo = 'estorno'`,
    [emp.empresaId, p.id]
  );
  assert.equal(m.rows.length, 1);
  assert.deepEqual(m.rows[0], {
    ator_id: emp.id.Ana, ator_nome: "Ana", autorizado_por_id: emp.id.Bruno, autorizado_por_nome: "Bruno",
  });
});

let telefones = 0;
async function baixaPorAna(emp) {
  const telefone = "1199999" + String(3000 + ++telefones).padStart(4, "0");
  const cli = await app.pedir("/api/clientes", emp.como.Ana({ corpo: { nome: "Cliente Prazo", telefone, permitePrazo: true } }));
  assert.equal(cli.status, 201, JSON.stringify(cli.corpo));
  const conta = await app.pedir("/api/receber/avulsas", emp.como.Ana({
    corpo: { clienteId: cli.corpo.id, chave: randomUUID(), referencia: "Conta antiga", valor: 5000,
      parcelas: [{ valor: 2500, vencimento: "2027-01-31" }, { valor: 2500, vencimento: "2027-02-28" }] },
  }));
  assert.equal(conta.status, 200, JSON.stringify(conta.corpo));
  const baixa = await app.pedir("/api/receber/baixas", emp.como.Ana({
    corpo: { clienteId: cli.corpo.id, titulos: [conta.corpo.ids[0]], valor: 2000, saldoEsperado: 2500, forma: "Dinheiro", chave: randomUUID() },
  }));
  assert.equal(baixa.status, 200, JSON.stringify(baixa.corpo));
  return baixa.corpo.id;
}

test("estorno de baixa do Receber: Atendente sem autorização 403, com a do Supervisor grava o evento com autorizador, e o Supervisor estorna direto", async () => {
  const emp = await lojaOperando("estorno-receber");
  const baixa = await baixaPorAna(emp);

  const sem = await app.pedir("/api/receber/baixas/" + baixa + "/estornar", emp.como.Ana({ corpo: { motivo: "Engano" } }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.permissao, "receber.estornar");

  const com = await app.pedir("/api/receber/baixas/" + baixa + "/estornar", emp.como.Ana({
    corpo: { motivo: "Engano", autorizacao: emp.autorizacaoDe("Bruno") },
  }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  const ev = await db.query(
    `select ator_id, ator_nome, autorizado_por_id, autorizado_por_nome
       from public.receber_eventos where empresa_id = $1 and baixa_id = $2 and tipo = 'estorno'`,
    [emp.empresaId, baixa]
  );
  assert.ok(ev.rows.length >= 1);
  for (const e of ev.rows) {
    assert.deepEqual(e, { ator_id: emp.id.Ana, ator_nome: "Ana", autorizado_por_id: emp.id.Bruno, autorizado_por_nome: "Bruno" });
  }
  const mov = await db.query(
    "select ator_nome, autorizado_por_nome from public.caixa_movimentos where empresa_id = $1 and tipo = 'estorno_conta'",
    [emp.empresaId]
  );
  assert.deepEqual(mov.rows, [{ ator_nome: "Ana", autorizado_por_nome: "Bruno" }]);

  const outra = await baixaPorAna(emp);
  const direto = await app.pedir("/api/receber/baixas/" + outra + "/estornar", emp.como.Bruno({ corpo: { motivo: "Engano" } }));
  assert.equal(direto.status, 200, JSON.stringify(direto.corpo));
  const ev2 = await db.query(
    "select ator_nome, autorizado_por_id from public.receber_eventos where empresa_id = $1 and baixa_id = $2 and tipo = 'estorno'",
    [emp.empresaId, outra]
  );
  assert.ok(ev2.rows.every((e) => e.ator_nome === "Bruno" && e.autorizado_por_id === null));
});
