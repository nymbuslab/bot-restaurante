// ---------------------------------------------------------------------------
// CONTA VENCIDA NO BANCO (D-09, D-30) — título em aberto vencido há mais dias
// que o configurado. Pago, cancelado ou de outra empresa não conta.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const db = require("../../src/db");
const cr = require("../../src/contas-receber");
const tenant = require("./ajuda/tenant");

let A, B, idA, idB;

async function idDaEmpresa(slug) {
  const r = await db.query("select id from public.empresas where slug = $1", [slug]);
  return r.rows[0].id;
}

async function novoCliente(empresaId) {
  const r = await db.query(
    "insert into public.clientes (empresa_id, nome, telefone) values ($1, 'Cliente vencido', $2) returning id",
    [empresaId, "1199" + String(Math.floor(Math.random() * 1e7)).padStart(7, "0")]
  );
  return r.rows[0].id;
}

// Título com vencimento `dias` atrás, pela data de São Paulo, como o Receber usa.
async function titulo(empresaId, clienteId, dias) {
  const r = await db.query(
    `insert into public.receber_titulos (empresa_id, cliente_id, origem, referencia, valor_centavos, vencimento)
     values ($1, $2, 'avulsa', 'teste vencida', 1000, (now() at time zone 'America/Sao_Paulo')::date - $3::int)
     returning id`,
    [empresaId, clienteId, dias]
  );
  return r.rows[0].id;
}

async function quitar(empresaId, clienteId, tituloId) {
  await db.comTransacao(async (client) => {
    const cx = await client.query("insert into public.caixas (empresa_id, status) values ($1, 'fechado') returning id", [empresaId]);
    const b = await client.query(
      `insert into public.receber_baixas (empresa_id, cliente_id, caixa_id, chave, forma, valor_centavos)
       values ($1, $2, $3, $4, 'Dinheiro', 1000) returning id`,
      [empresaId, clienteId, cx.rows[0].id, randomUUID()]
    );
    await client.query(
      `insert into public.receber_eventos (empresa_id, titulo_id, tipo, valor_centavos, baixa_id)
       values ($1, $2, 'baixa', 1000, $3)`,
      [empresaId, tituloId, b.rows[0].id]
    );
  });
}

before(async () => {
  A = await tenant.criarEmpresa("vencida-a");
  B = await tenant.criarEmpresa("vencida-b");
  idA = await idDaEmpresa(A.slug);
  idB = await idDaEmpresa(B.slug);
});

after(async () => {
  await tenant.limparTudo();
});

test("título em aberto vencido há 31 dias dá true", async () => {
  const cli = await novoCliente(idA);
  await titulo(idA, cli, 31);
  assert.equal(await cr.temContaVencida(idA, cli, 30), true);
});

test("título vencido há exatamente 30 dias dá false", async () => {
  const cli = await novoCliente(idA);
  await titulo(idA, cli, 30);
  assert.equal(await cr.temContaVencida(idA, cli, 30), false);
});

test("título pago vencido há 60 dias dá false", async () => {
  const cli = await novoCliente(idA);
  const t = await titulo(idA, cli, 60);
  assert.equal(await cr.temContaVencida(idA, cli, 30), true, "antes de pagar conta como vencida");
  await quitar(idA, cli, t);
  assert.equal(await cr.temContaVencida(idA, cli, 30), false);
});

test("o mesmo cliente_id consultado pela empresa B dá false", async () => {
  const cli = await novoCliente(idA);
  await titulo(idA, cli, 31);
  assert.equal(await cr.temContaVencida(idB, cli, 30), false);
});

test("os dias configurados mudam a régua", async () => {
  const cli = await novoCliente(idA);
  await titulo(idA, cli, 31);
  assert.equal(await cr.temContaVencida(idA, cli, 45), false);
  assert.equal(await cr.temContaVencida(idA, cli, 10), true);
});
