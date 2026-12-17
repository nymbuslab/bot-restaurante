// ---------------------------------------------------------------------------
// A Prazo com a Equipe ligada (D-09, D-21, D-30). Cliente com conta vencida há
// mais dias que o configurado (padrão 30) e venda acima do limite de crédito
// pedem receber.liberar_credito ou o PIN de quem tem. Quem liberou vai para a
// auditoria (credito_liberado). ao_estourar 'bloquear' segue recusando.
// Equipe desligada: o dono confirma o limite como hoje, e a vencida não trava.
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
const { lojaOperando, ID_ITEM } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

let telefones = 0;
async function clientePrazo(emp, opcoes, extra = {}) {
  const telefone = "1199888" + String(4000 + ++telefones).padStart(4, "0");
  const r = await app.pedir("/api/clientes", opcoes({ corpo: { nome: "Cliente Prazo", telefone, permitePrazo: true, ...extra } }));
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo.id;
}

// Conta avulsa em aberto cujo vencimento recua `dias` dias.
async function contaVencidaHa(emp, opcoes, clienteId, dias) {
  const conta = await app.pedir("/api/receber/avulsas", opcoes({
    corpo: { clienteId, chave: randomUUID(), referencia: "Conta antiga", valor: 2000,
      parcelas: [{ valor: 1000, vencimento: "2027-01-31" }, { valor: 1000, vencimento: "2027-02-28" }] },
  }));
  assert.equal(conta.status, 200, JSON.stringify(conta.corpo));
  await db.query(
    "update public.receber_titulos set vencimento = ((now() at time zone 'America/Sao_Paulo')::date - $2::int) where id = $1",
    [conta.corpo.ids[0], dias]
  );
}

function vendaPrazo(clienteId, { confirmouLimite, autorizacao } = {}) {
  const corpo = {
    tipoEntrega: "Balcão", itens: [{ id: ID_ITEM, qtd: 1 }],
    pagamentos: [{ forma: "A Prazo", valor: 10 }],
    prazo: { clienteId, chave: randomUUID(), ...(confirmouLimite ? { confirmouLimite: true } : {}) },
  };
  if (autorizacao) corpo.autorizacao = autorizacao;
  return corpo;
}

const titulosDo = async (clienteId) =>
  (await db.query("select count(*)::int as n from public.receber_titulos where cliente_id = $1", [clienteId])).rows[0].n;

const liberacoes = async (emp) => (await db.query(
  "select ator_id, detalhe from public.auditoria_operacional where empresa_id = $1 and evento = 'credito_liberado' order by criado_em",
  [emp.empresaId]
)).rows;

test("conta vencida há 31 dias: Atendente recebe 403 autorizacao_necessaria; autorizada pelo Supervisor grava o título e credito_liberado", async () => {
  const emp = await lojaOperando("prazo-vencida");
  const cli = await clientePrazo(emp, emp.como.Ana, { limiteCredito: 1000 });
  await contaVencidaHa(emp, emp.como.Ana, cli, 31);

  const sem = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli) }));
  assert.equal(sem.status, 403, JSON.stringify(sem.corpo));
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.acao, "aprazo_vencido");
  assert.equal(sem.corpo.permissao, "receber.liberar_credito");
  assert.equal(await titulosDo(cli), 2);

  const com = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli, { autorizacao: emp.autorizacaoDe("Bruno") }) }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  assert.equal(await titulosDo(cli), 3);
  assert.deepEqual(await liberacoes(emp), [{ ator_id: emp.id.Ana, detalhe: { clienteId: cli, autorizadoPorId: emp.id.Bruno } }]);

  // Quem tem receber.liberar_credito vende direto, e a liberação fica no nome dele.
  const bruno = await app.pedir("/api/pdv/vender", emp.como.Bruno({ corpo: vendaPrazo(cli) }));
  assert.equal(bruno.status, 200, JSON.stringify(bruno.corpo));
  assert.equal((await liberacoes(emp))[1].ator_id, emp.id.Bruno);
});

test("vencida há 29 dias não trava (padrão de 30 dias)", async () => {
  const emp = await lojaOperando("prazo-29");
  const cli = await clientePrazo(emp, emp.como.Ana, { limiteCredito: 1000 });
  await contaVencidaHa(emp, emp.como.Ana, cli, 29);
  const r = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli) }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(await liberacoes(emp), []);
});

test("acima do limite: Atendente confirmando recebe 403; com o Supervisor grava título e credito_liberado; 'bloquear' segue 409 mesmo autorizado", async () => {
  const emp = await lojaOperando("prazo-limite");
  const cli = await clientePrazo(emp, emp.como.Ana, { limiteCredito: 15 });
  assert.equal((await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli) }))).status, 200);

  const semConfirmar = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli) }));
  assert.equal(semConfirmar.status, 409);
  const confirmando = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: vendaPrazo(cli, { confirmouLimite: true }) }));
  assert.equal(confirmando.status, 403, JSON.stringify(confirmando.corpo));
  assert.equal(confirmando.corpo.acao, "aprazo_limite");

  const com = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: vendaPrazo(cli, { confirmouLimite: true, autorizacao: emp.autorizacaoDe("Bruno") }),
  }));
  assert.equal(com.status, 200, JSON.stringify(com.corpo));
  assert.equal(await titulosDo(cli), 2);
  assert.deepEqual(await liberacoes(emp), [{ ator_id: emp.id.Ana, detalhe: { clienteId: cli, autorizadoPorId: emp.id.Bruno } }]);

  const travado = await clientePrazo(emp, emp.como.Ana, { limiteCredito: 5, aoEstourar: "bloquear" });
  const bloq = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: vendaPrazo(travado, { confirmouLimite: true, autorizacao: emp.autorizacaoDe("Bruno") }),
  }));
  assert.equal(bloq.status, 409, JSON.stringify(bloq.corpo));
  assert.equal(await titulosDo(travado), 0);
});

test("Equipe desligada: o dono confirma acima do limite como hoje e a conta vencida não bloqueia", async () => {
  const emp = await lojaOperando("prazo-desligada", { ligada: false });
  const cli = await clientePrazo(emp, emp.dono, { limiteCredito: 15 });
  await contaVencidaHa(emp, emp.dono, cli, 31);
  // Saldo 20 já passa do limite 15: sem confirmar 409, confirmando passa.
  assert.equal((await app.pedir("/api/pdv/vender", emp.dono({ corpo: vendaPrazo(cli) }))).status, 409);
  const r = await app.pedir("/api/pdv/vender", emp.dono({ corpo: vendaPrazo(cli, { confirmouLimite: true }) }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.deepEqual(await liberacoes(emp), []);
});
