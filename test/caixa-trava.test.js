const { test } = require("node:test");
const assert = require("node:assert/strict");

// Env dummy (preâmbulo padrão do projeto): src/supabase.js LANÇA no require sem
// credencial, e este arquivo carrega src/caixa → src/empresas → src/supabase.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "anon-dummy";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-dummy";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";

const dbMod = require("../src/db");
const caixa = require("../src/caixa");

// ---------------------------------------------------------------------------
// O caixa tem que ser reconferido SOB TRAVA, dentro da transação.
//
// `receberPedido` e `registrarMovimento` liam o caixa aberto antes de qualquer
// transação e usavam aquele id até o fim. Entre a leitura e a gravação cabe um
// `fecharCaixa` inteiro: o movimento entra num turno que já foi conferido,
// relatado e impresso, e o relatório guardado passa a divergir do que está no
// banco. `venderLocal` já fazia certo (relê com FOR UPDATE lá dentro); estas
// duas ficaram para trás.
//
// A sangria tinha um agravante: nenhuma transação. O teto era calculado fora,
// então duas sangrias simultâneas liam o mesmo saldo, as duas passavam, e o
// dinheiro em gaveta ficava negativo — impossível de conferir no fechamento.
// ---------------------------------------------------------------------------

// Monta um dublê que responde às queries e registra tudo. `caixaSob` é o que a
// releitura travada devolve: `null` simula o caixa fechado no meio do caminho.
function montar({ caixaSob = { id: 9, aberto_em: new Date(), fundo_troco: 0 }, movimentos = [], pedido } = {}) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/SELECT id FROM empresas/i.test(sql)) return { rows: [{ id: "emp-uuid" }] };
      if (/FROM caixas/i.test(sql) && /FOR UPDATE/i.test(sql)) return { rows: caixaSob ? [caixaSob] : [] };
      if (/FROM caixas/i.test(sql)) return { rows: [{ id: 9, aberto_em: new Date(), fundo_troco: 0, status: "aberto", vencido: !!(caixaSob && caixaSob.vencido) }] };
      if (/FROM caixa_movimentos/i.test(sql)) return { rows: movimentos };
      if (/FROM pedidos/i.test(sql)) {
        return { rows: [pedido || { id: 41, recebido_em: null, total: 30, origem: "web", status: "novo" }] };
      }
      return { rows: [{ id: 1 }], rowCount: 1 };
    },
    release() {},
  };
  return { calls, client };
}

function comDb(client, fn) {
  const oPool = dbMod.pool, oQuery = dbMod.query;
  dbMod.pool = { connect: async () => client };
  dbMod.query = async (sql, params) => client.query(sql, params);
  return fn().finally(() => { dbMod.pool = oPool; dbMod.query = oQuery; });
}

test("receberPedido: relê o caixa sob trava dentro da transação", async () => {
  const { calls, client } = montar();
  await comDb(client, () =>
    caixa.receberPedido("/x/tenant-cx", 41, { pagamentos: [{ forma: "PIX", valor: 30 }] })
  );
  const sqls = calls.map((q) => q.sql);
  const iBegin = sqls.findIndex((s) => /^\s*BEGIN/i.test(s));
  const iTrava = sqls.findIndex((s) => /FROM caixas[\s\S]*FOR UPDATE/i.test(s));
  const iMov = sqls.findIndex((s) => /INSERT INTO caixa_movimentos/i.test(s));
  assert.ok(iTrava > -1, "precisa reler o caixa com FOR UPDATE");
  assert.ok(iBegin < iTrava && iTrava < iMov, "a releitura fica DENTRO da transação, antes de gravar");
});

test("receberPedido: caixa fechado no meio do caminho aborta o recebimento", async () => {
  const { calls, client } = montar({ caixaSob: null });
  await comDb(client, async () => {
    await assert.rejects(
      () => caixa.receberPedido("/x/tenant-cx", 41, { pagamentos: [{ forma: "PIX", valor: 30 }] }),
      /caixa foi fechado|Abra o caixa/i
    );
  });
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 0);
});

test("receberPedido: Comanda com caixa vencido é recebida no caixa antigo, como a mesa (D-09 revista em 2026-12-14)", async () => {
  // Antes a Comanda era bloqueada aqui e o fechamento recusava por haver pedido a
  // receber: a loja travava. Agora o recebimento entra no caixa vencido, que fecha depois.
  const { calls, client } = montar({
    caixaSob: { id: 9, aberto_em: new Date(), fundo_troco: 0, vencido: true },
    pedido: { id: 42, recebido_em: null, total: 30, origem: "pdv", tipo_entrega: "Comanda" },
  });
  await comDb(client, () =>
    caixa.receberPedido("/x/tenant-cx", 42, { pagamentos: [{ forma: "PIX", valor: 30 }] })
  );
  const ins = calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql));
  assert.equal(ins.length, 1, "o recebimento da comanda precisa entrar no caixa vencido");
  assert.ok(ins[0].params.includes(9), "o movimento vai para o caixa travado (id 9)");
});

test("receberPedido: venda de PDV que não é Comanda (Entrega/Retirada) continua recebível com caixa vencido", async () => {
  const { calls, client } = montar({
    caixaSob: { id: 9, aberto_em: new Date(), fundo_troco: 0, vencido: true },
    pedido: { id: 43, recebido_em: null, total: 30, origem: "pdv", tipo_entrega: "Entrega" },
  });
  await comDb(client, () =>
    caixa.receberPedido("/x/tenant-cx", 43, { pagamentos: [{ forma: "PIX", valor: 30 }] })
  );
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 1, "caixa vencido não bloqueia o a-receber do PDV");
});

test("registrarMovimento: sangria roda em transação e trava o caixa", async () => {
  const { calls, client } = montar({ movimentos: [{ tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 100 }] });
  await comDb(client, () => caixa.registrarMovimento("/x/tenant-cx", { tipo: "sangria", valor: 50, descricao: "banco" }));
  const sqls = calls.map((q) => q.sql);
  assert.ok(sqls.some((s) => /^\s*BEGIN/i.test(s)), "sangria precisa de transação");
  assert.ok(sqls.some((s) => /^\s*COMMIT/i.test(s)));
  const iTrava = sqls.findIndex((s) => /FROM caixas[\s\S]*FOR UPDATE/i.test(s));
  const iTeto = sqls.findIndex((s) => /FROM caixa_movimentos/i.test(s));
  const iIns = sqls.findIndex((s) => /INSERT INTO caixa_movimentos/i.test(s));
  assert.ok(iTrava > -1 && iTrava < iTeto, "o teto tem que ser lido DEPOIS da trava");
  assert.ok(iTeto < iIns, "e antes de gravar");
});

test("registrarMovimento: sangria maior que a gaveta continua barrada", async () => {
  const { calls, client } = montar({ movimentos: [{ tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 10 }] });
  await comDb(client, async () => {
    await assert.rejects(
      () => caixa.registrarMovimento("/x/tenant-cx", { tipo: "sangria", valor: 500 }),
      /maior que o dinheiro em caixa/i
    );
  });
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 0);
});

test("registrarMovimento: caixa fechado no meio aborta a sangria", async () => {
  const { calls, client } = montar({ caixaSob: null });
  await comDb(client, async () => {
    await assert.rejects(
      () => caixa.registrarMovimento("/x/tenant-cx", { tipo: "sangria", valor: 5 }),
      /caixa foi fechado|Abra o caixa/i
    );
  });
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 0);
});

test("registrarMovimento: suprimento não precisa do teto, mas grava na transação", async () => {
  const { calls, client } = montar();
  await comDb(client, () => caixa.registrarMovimento("/x/tenant-cx", { tipo: "suprimento", valor: 200, descricao: "troco" }));
  const sqls = calls.map((q) => q.sql);
  assert.ok(sqls.some((s) => /^\s*BEGIN/i.test(s)));
  assert.ok(sqls.some((s) => /INSERT INTO caixa_movimentos/i.test(s)));
});

// ---------------------------------------------------------------------------
// Correção nº 5 (2026-11-29): estorno e cancelamento de pedido pago também
// lançam movimento no caixa, e liam o caixa antes do BEGIN. Mesma janela do
// receberPedido: um fechamento no meio faria o movimento cair num turno já
// conferido. A trava vem ANTES da do pedido, na mesma ordem do receberPedido,
// para duas operações simultâneas não se travarem uma à outra.
// ---------------------------------------------------------------------------
const PEDIDO_PAGO = { id: 41, numero: 7, recebido_em: new Date(), status: "novo", itens: [] };
const LIQUIDO_PIX = [{ forma: "PIX", net: 30 }];

function ordemDasTravas(calls) {
  const sqls = calls.map((q) => q.sql);
  return {
    iBegin: sqls.findIndex((s) => /^\s*BEGIN/i.test(s)),
    iTrava: sqls.findIndex((s) => /FROM caixas[\s\S]*FOR UPDATE/i.test(s)),
    iPedido: sqls.findIndex((s) => /FROM pedidos[\s\S]*FOR UPDATE/i.test(s)),
    iMov: sqls.findIndex((s) => /INSERT INTO caixa_movimentos/i.test(s)),
  };
}

test("estornarRecebimento: trava o caixa dentro da transação, antes do pedido", async () => {
  const { calls, client } = montar({ pedido: PEDIDO_PAGO, movimentos: LIQUIDO_PIX });
  await comDb(client, () => caixa.estornarRecebimento("/x/tenant-cx", 41));
  const { iBegin, iTrava, iPedido, iMov } = ordemDasTravas(calls);
  assert.ok(iTrava > -1, "precisa reler o caixa com FOR UPDATE");
  assert.ok(iBegin < iTrava && iTrava < iPedido && iPedido < iMov, "caixa travado dentro da transação, antes do pedido e do movimento");
});

test("estornarRecebimento: caixa fechado no meio do caminho aborta o estorno", async () => {
  const { calls, client } = montar({ caixaSob: null, pedido: PEDIDO_PAGO, movimentos: LIQUIDO_PIX });
  await comDb(client, async () => {
    await assert.rejects(() => caixa.estornarRecebimento("/x/tenant-cx", 41), /caixa foi fechado/i);
  });
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 0);
  assert.equal(calls.filter((q) => /UPDATE pedidos/i.test(q.sql)).length, 0);
});

test("cancelarRecebido: trava o caixa dentro da transação, antes do pedido", async () => {
  const { calls, client } = montar({ pedido: PEDIDO_PAGO, movimentos: LIQUIDO_PIX });
  await comDb(client, () => caixa.cancelarRecebido("/x/tenant-cx", 41, { devolver: false }));
  const { iBegin, iTrava, iPedido, iMov } = ordemDasTravas(calls);
  assert.ok(iTrava > -1, "precisa reler o caixa com FOR UPDATE");
  assert.ok(iBegin < iTrava && iTrava < iPedido && iPedido < iMov, "caixa travado dentro da transação, antes do pedido e do movimento");
});

test("cancelarRecebido: caixa fechado no meio do caminho aborta o cancelamento", async () => {
  const { calls, client } = montar({ caixaSob: null, pedido: PEDIDO_PAGO, movimentos: LIQUIDO_PIX });
  await comDb(client, async () => {
    await assert.rejects(() => caixa.cancelarRecebido("/x/tenant-cx", 41, { devolver: false }), /caixa foi fechado/i);
  });
  assert.equal(calls.filter((q) => /INSERT INTO caixa_movimentos/i.test(q.sql)).length, 0);
  assert.equal(calls.filter((q) => /UPDATE pedidos/i.test(q.sql)).length, 0);
});

// ---------------------------------------------------------------------------
// Correção nº 6 (2026-12-01): a regra do PDV (caixa aberto e do dia) tem um dono
// só, usado pelos quatro tipos de venda.
// ---------------------------------------------------------------------------
test("conferirCaixaParaVender: sem caixa aberto recusa com a mensagem do PDV", async () => {
  const dbMod2 = require("../src/db");
  const o = dbMod2.query;
  dbMod2.query = async (sql) => (/FROM empresas/i.test(sql) ? { rows: [{ id: "emp-uuid" }] } : { rows: [] });
  try {
    await assert.rejects(() => caixa.conferirCaixaParaVender("/x/tenant-cx"), /Abra o caixa antes de vender no PDV/);
  } finally { dbMod2.query = o; }
});

test("conferirCaixaParaVender: caixa vencido recusa citando o dia", async () => {
  const { client } = montar({ caixaSob: { id: 9, aberto_em: new Date("2026-11-20T15:00:00Z"), vencido: true } });
  await comDb(client, async () => {
    await assert.rejects(() => caixa.conferirCaixaParaVender("/x/tenant-cx"), /O caixa de \d\d\/\d\d precisa ser fechado/);
  });
});

test("travarCaixaParaVender: trava com FOR UPDATE e recusa caixa vencido", async () => {
  const { calls, client } = montar({ caixaSob: { id: 9, aberto_em: new Date(), vencido: true } });
  await comDb(client, async () => {
    await assert.rejects(() => caixa.travarCaixaParaVender(client, "/x/tenant-cx"), /precisa ser fechado/);
  });
  assert.ok(calls.some((q) => /FROM caixas[\s\S]*FOR UPDATE/i.test(q.sql)));
});

test("travarCaixaParaVender: caixa fechado no meio recusa", async () => {
  const { client } = montar({ caixaSob: null });
  await comDb(client, async () => {
    await assert.rejects(() => caixa.travarCaixaParaVender(client, "/x/tenant-cx"), /caixa foi fechado/i);
  });
});

test("travarCaixaParaVender: caixa do dia devolve a linha travada", async () => {
  const { client } = montar();
  await comDb(client, async () => {
    const cx = await caixa.travarCaixaParaVender(client, "/x/tenant-cx");
    assert.equal(cx.id, 9);
  });
});
