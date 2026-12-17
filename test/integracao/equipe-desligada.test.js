// ---------------------------------------------------------------------------
// Equipe desligada igual a hoje (D-02, D-21). Sem cookie da Equipe, o dono
// cancela, estorna, faz sangria, dá 50% de desconto e vende A Prazo acima do
// limite, sem 403 nem 428, e nada sai com pessoa gravada. Ligando a Equipe à
// força no banco, a mesma requisição passa a pedir a identificação (428): é a
// prova de que o teste olha o caminho certo.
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
const { lojaOperando, vender, ID_ITEM } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const ok = async (promessa, rotulo) => {
  const r = await promessa;
  assert.equal(r.status, 200, rotulo + " devolveu " + r.status + ": " + JSON.stringify(r.corpo));
  return r.corpo;
};

test("Equipe desligada: cancelar, estornar, sangria, 50% de desconto e A Prazo acima do limite passam e não gravam pessoa", async () => {
  const emp = await lojaOperando("equipe-desligada", { ligada: false });
  const dono = emp.dono;

  // Cancelar.
  const comanda = await vender(emp, dono());
  await ok(app.pedir("/api/pedidos/" + comanda.id + "/cancelar", dono({ corpo: {} })), "cancelar");

  // Receber e estornar um pedido a receber; a sangria sai do dinheiro recebido.
  const aReceber = await vender(emp, dono(), { qtd: 2 });
  await ok(app.pedir("/api/caixa/receber/" + aReceber.id, dono({ corpo: { pagamentos: [{ forma: "Dinheiro", valor: 20 }] } })), "receber");
  await ok(app.pedir("/api/caixa/movimento", dono({ corpo: { tipo: "sangria", valor: 5, descricao: "Banco" } })), "sangria");
  await ok(app.pedir("/api/caixa/estornar/" + aReceber.id, dono({ corpo: {} })), "estornar");

  // 50% de desconto.
  const comDesconto = await ok(app.pedir("/api/pdv/vender", dono({
    corpo: { itens: [{ id: ID_ITEM, qtd: 1 }], tipoEntrega: "Balcão", desconto: { tipo: "pct", valor: 50 },
      pagamentos: [{ forma: "Dinheiro", valor: 5 }] },
  })), "desconto");

  // A Prazo acima do limite, confirmado pelo dono.
  const cli = await app.pedir("/api/clientes", dono({ corpo: { nome: "Cliente Prazo", telefone: "11997776655", permitePrazo: true, limiteCredito: 5 } }));
  assert.equal(cli.status, 201, JSON.stringify(cli.corpo));
  await ok(app.pedir("/api/pdv/vender", dono({
    corpo: { itens: [{ id: ID_ITEM, qtd: 1 }], tipoEntrega: "Balcão", pagamentos: [{ forma: "A Prazo", valor: 10 }],
      prazo: { clienteId: cli.corpo.id, chave: randomUUID(), confirmouLimite: true } },
  })), "A Prazo");

  // Nenhum registro com pessoa da Equipe.
  const movs = await db.query(
    "select count(*)::int as n, count(ator_id)::int as a, count(autorizado_por_id)::int as z from public.caixa_movimentos where empresa_id = $1",
    [emp.empresaId]
  );
  assert.ok(movs.rows[0].n >= 4, JSON.stringify(movs.rows[0]));
  assert.equal(movs.rows[0].a, 0);
  assert.equal(movs.rows[0].z, 0);
  const peds = await db.query(
    `select count(*)::int as n, count(criado_por_id)::int as c, count(cancelado_por_id)::int as x,
            count(desconto_autorizado_por_id)::int as d
       from public.pedidos where empresa_id = $1`,
    [emp.empresaId]
  );
  assert.deepEqual({ ...peds.rows[0], n: undefined }, { n: undefined, c: 0, x: 0, d: 0 });
  assert.equal((await db.query("select desconto from public.pedidos where id = $1", [comDesconto.pedido.id])).rows[0].desconto, "5.00");
  const cx = await db.query("select count(aberto_por_id)::int as a from public.caixas where empresa_id = $1", [emp.empresaId]);
  assert.equal(cx.rows[0].a, 0);
  const lib = await db.query("select count(*)::int as n from public.auditoria_operacional where empresa_id = $1 and evento = 'credito_liberado'", [emp.empresaId]);
  assert.equal(lib.rows[0].n, 0);
});

test("forçando equipe_ligada no banco, o mesmo cancelamento do dono sem cookie devolve 428", async () => {
  const emp = await lojaOperando("equipe-desligada-forcada", { ligada: false });
  const comanda = await vender(emp, emp.dono());
  await db.query("update public.empresas set equipe_ligada = true where id = $1", [emp.empresaId]);
  const r = await app.pedir("/api/pedidos/" + comanda.id + "/cancelar", emp.dono({ corpo: {} }));
  assert.equal(r.status, 428);
  assert.equal(r.corpo.codigo, "identificacao_necessaria");
});
