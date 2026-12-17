// ---------------------------------------------------------------------------
// Desconto acima do limite do papel (D-08, D-21). O servidor converte o
// desconto em percentual do subtotal e recusa o que passa do limite de quem
// vende, a menos que venha o PIN de quem cobre o percentual. Quem autorizou
// fica gravado no pedido.
//
// Limites padrão: Atendente 5%, Supervisor 20%, Admin livre.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, ID_ITEM } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

// Subtotal de R$ 100 (10 x R$ 10). Balcão paga o total em dinheiro; Comanda
// nasce a receber, pelo outro caminho de gravação do pedido.
function venda(desconto, { tipo = "Balcão", autorizacao } = {}) {
  const total = Math.round((100 - (desconto.tipo === "pct" ? desconto.valor : desconto.valor)) * 100) / 100;
  const corpo = tipo === "Balcão"
    ? { itens: [{ id: ID_ITEM, qtd: 10 }], tipoEntrega: "Balcão", desconto, pagamentos: [{ forma: "Dinheiro", valor: total }] }
    : { itens: [{ id: ID_ITEM, qtd: 10 }], tipoEntrega: "Comanda", cliente: "Cliente Teste", desconto };
  if (autorizacao) corpo.autorizacao = autorizacao;
  return corpo;
}

async function autorizadorDo(pedidoId) {
  const r = await db.query(
    "select desconto, desconto_autorizado_por_id, desconto_autorizado_por_nome from public.pedidos where id = $1",
    [pedidoId]
  );
  return r.rows[0];
}

test("Atendente com 8% sem autorização: 403 com o percentual; com a do Supervisor grava o autorizador (Balcão e Comanda)", async () => {
  const emp = await lojaOperando("desconto-8");
  const sem = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: venda({ tipo: "pct", valor: 8 }) }));
  assert.equal(sem.status, 403);
  assert.equal(sem.corpo.codigo, "autorizacao_necessaria");
  assert.equal(sem.corpo.acao, "desconto");
  assert.equal(sem.corpo.pct, 8);
  assert.equal((await db.query("select count(*)::int as n from public.pedidos where empresa_id = $1", [emp.empresaId])).rows[0].n, 0);

  for (const tipo of ["Balcão", "Comanda"]) {
    const com = await app.pedir("/api/pdv/vender", emp.como.Ana({
      corpo: venda({ tipo: "pct", valor: 8 }, { tipo, autorizacao: emp.autorizacaoDe("Bruno") }),
    }));
    assert.equal(com.status, 200, tipo + ": " + JSON.stringify(com.corpo));
    assert.deepEqual(await autorizadorDo(com.corpo.pedido.id), {
      desconto: "8.00", desconto_autorizado_por_id: emp.id.Bruno, desconto_autorizado_por_nome: "Bruno",
    });
  }
});

test("desconto em valor vira percentual do subtotal: R$ 6 em R$ 100 é 6%, passa direto para o Supervisor e pede autorização à Atendente", async () => {
  const emp = await lojaOperando("desconto-valor");
  const bruno = await app.pedir("/api/pdv/vender", emp.como.Bruno({ corpo: venda({ tipo: "valor", valor: 6 }) }));
  assert.equal(bruno.status, 200, JSON.stringify(bruno.corpo));
  assert.deepEqual(await autorizadorDo(bruno.corpo.pedido.id), { desconto: "6.00", desconto_autorizado_por_id: null, desconto_autorizado_por_nome: null });

  const ana = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: venda({ tipo: "valor", valor: 6 }) }));
  assert.equal(ana.status, 403);
  assert.equal(ana.corpo.pct, 6);

  // Dentro do limite (5%) a Atendente vende sem pedir a ninguém.
  const dentro = await app.pedir("/api/pdv/vender", emp.como.Ana({ corpo: venda({ tipo: "valor", valor: 5 }) }));
  assert.equal(dentro.status, 200, JSON.stringify(dentro.corpo));
});

test("Supervisor autoriza até 20%; acima disso 403 'Essa pessoa não pode autorizar.', e o Admin cobre", async () => {
  const emp = await lojaOperando("desconto-teto");
  const ate = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: venda({ tipo: "pct", valor: 20 }, { autorizacao: emp.autorizacaoDe("Bruno") }),
  }));
  assert.equal(ate.status, 200, JSON.stringify(ate.corpo));

  const acima = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: venda({ tipo: "pct", valor: 25 }, { autorizacao: emp.autorizacaoDe("Bruno") }),
  }));
  assert.equal(acima.status, 403);
  assert.equal(acima.corpo.erro, "Essa pessoa não pode autorizar.");

  const admin = await app.pedir("/api/pdv/vender", emp.como.Ana({
    corpo: venda({ tipo: "pct", valor: 25 }, { autorizacao: emp.autorizacaoDe("Dora") }),
  }));
  assert.equal(admin.status, 200, JSON.stringify(admin.corpo));
  assert.equal((await autorizadorDo(admin.corpo.pedido.id)).desconto_autorizado_por_nome, "Dora");
});

test("Equipe desligada: o dono dá qualquer desconto, sem autorizador gravado", async () => {
  const emp = await lojaOperando("desconto-desligada", { ligada: false });
  const r = await app.pedir("/api/pdv/vender", emp.dono({ corpo: venda({ tipo: "pct", valor: 50 }) }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal((await autorizadorDo(r.corpo.pedido.id)).desconto_autorizado_por_id, null);
});
