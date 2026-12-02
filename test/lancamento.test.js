const { test } = require("node:test");
const assert = require("node:assert/strict");

// Env dummy (preâmbulo padrão do projeto): src/store carrega src/supabase, que
// LANÇA no require sem credencial.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "anon-dummy";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-dummy";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";

const db = require("../src/db");
const store = require("../src/store");
const lancamento = require("../src/lancamento");

const CARDAPIO = {
  categorias: [{ nome: "Cat", itens: [
    { id: "a1", nome: "Espeto", preco: 10, disponivel: true, estoque: 3 },
    { id: "b1", nome: "Suco", preco: 5, disponivel: true },
  ] }],
  grupos: [],
};

// ---- prepararRodada ---------------------------------------------------------

test("prepararRodada: recalcula pelo cardápio, ignorando o preço do payload", () => {
  const r = lancamento.prepararRodada(CARDAPIO, [{ id: "a1", qtd: 2, preco: 0.01 }]);
  assert.equal(r.erro, undefined);
  assert.equal(r.subtotal, 20);
  assert.equal(r.itens[0].id, "a1");
});

test("prepararRodada: acima do teto devolve 400 com a mensagem do excedente", () => {
  const r = lancamento.prepararRodada(CARDAPIO, [{ id: "b1", qtd: 150 }]);
  assert.equal(r.erro.status, 400);
  assert.match(r.erro.mensagem, /99/);
});

test("prepararRodada: estoque insuficiente devolve 409", () => {
  const r = lancamento.prepararRodada(CARDAPIO, [{ id: "a1", qtd: 4 }]);
  assert.equal(r.erro.status, 409);
  assert.ok(r.erro.mensagem);
});

test("prepararRodada: o teto é conferido antes do estoque", () => {
  const r = lancamento.prepararRodada(CARDAPIO, [{ id: "a1", qtd: 150 }]);
  assert.equal(r.erro.status, 400);
});

test("prepararRodada: item indisponível LANÇA (a rota trata no catch)", () => {
  assert.throws(() => lancamento.prepararRodada(CARDAPIO, [{ id: "zz", qtd: 1 }]), /indisponível/i);
});

// ---- gravarComBaixa ---------------------------------------------------------

// Troca o pool e as três funções do store por dublês que registram a ordem.
function montar({ baixaFalha = null } = {}) {
  const ordem = [];
  const client = {
    async query(sql) { ordem.push(sql); return { rows: [] }; },
    release() { ordem.push("release"); },
  };
  const orig = {
    pool: db.pool,
    baixar: store.baixarEstoqueTx,
    amarrar: store.amarrarPedidoTx,
    sincronizar: store.sincronizarCardapio,
  };
  db.pool = { connect: async () => client };
  store.baixarEstoqueTx = async (c, dir, itens) => {
    assert.equal(c, client, "a baixa usa o client da transação");
    ordem.push("baixa:" + itens.length);
    if (baixaFalha) throw baixaFalha;
    return { cardapio: { novo: true }, movimentoIds: [7, 8] };
  };
  store.amarrarPedidoTx = async (c, ids, id, numero) => {
    assert.equal(c, client);
    ordem.push("amarrar:" + ids.join(",") + ":" + id + ":" + numero);
  };
  store.sincronizarCardapio = (dir, cardapio) => { ordem.push("sincronizar:" + dir + ":" + JSON.stringify(cardapio)); };
  const restaurar = () => {
    db.pool = orig.pool;
    store.baixarEstoqueTx = orig.baixar;
    store.amarrarPedidoTx = orig.amarrar;
    store.sincronizarCardapio = orig.sincronizar;
  };
  return { ordem, client, restaurar };
}

test("gravarComBaixa: baixa, grava, amarra, COMMIT e só depois sincroniza o cache", async () => {
  const m = montar();
  try {
    const r = await lancamento.gravarComBaixa("/x/loja", [{ id: "a1" }], async (c) => {
      assert.equal(c, m.client, "gravar recebe o client da transação");
      m.ordem.push("gravar");
      return { id: 41, numero: 12, extra: "fica" };
    });
    assert.deepEqual(r, { id: 41, numero: 12, extra: "fica" }, "devolve o que gravar devolveu");
    assert.deepEqual(m.ordem, [
      "BEGIN", "baixa:1", "gravar", "amarrar:7,8:41:12", "COMMIT", "release",
      "sincronizar:/x/loja:{\"novo\":true}",
    ]);
  } finally { m.restaurar(); }
});

test("gravarComBaixa: corrida de estoque relança o MESMO erro, sem gravar nem sincronizar", async () => {
  const erro = Object.assign(new Error("Estoque insuficiente."), { code: "ESTOQUE" });
  const m = montar({ baixaFalha: erro });
  let gravou = false;
  try {
    await assert.rejects(
      () => lancamento.gravarComBaixa("/x/loja", [{ id: "a1" }], async () => { gravou = true; return { id: 1, numero: 1 }; }),
      (e) => e === erro && e.code === "ESTOQUE"
    );
    assert.equal(gravou, false);
    assert.ok(m.ordem.includes("ROLLBACK"));
    assert.ok(!m.ordem.some((s) => s.startsWith("sincronizar")), "cache não pode refletir baixa desfeita");
  } finally { m.restaurar(); }
});

test("gravarComBaixa: erro ao gravar desfaz a baixa e não sincroniza", async () => {
  const m = montar();
  try {
    await assert.rejects(
      () => lancamento.gravarComBaixa("/x/loja", [{ id: "a1" }], async () => { throw new Error("insert falhou"); }),
      /insert falhou/
    );
    assert.ok(m.ordem.includes("ROLLBACK"));
    assert.ok(!m.ordem.includes("COMMIT"));
    assert.ok(!m.ordem.some((s) => s.startsWith("amarrar") || s.startsWith("sincronizar")));
    assert.equal(m.ordem.filter((s) => s === "release").length, 1);
  } finally { m.restaurar(); }
});

// Correção nº 6 (2026-12-01): `antes` roda dentro da transação e ANTES da baixa.
// É por ele que o PDV trava o caixa, mantendo a ordem caixa → estoque → pedido.
test("gravarComBaixa: `antes` roda dentro da transação, antes da baixa", async () => {
  const m = montar();
  try {
    await lancamento.gravarComBaixa("/x/loja", [{ id: "a1" }], async () => {
      m.ordem.push("gravar");
      return { id: 41, numero: 12 };
    }, { antes: async (c) => { assert.equal(c, m.client); m.ordem.push("antes"); } });
    assert.deepEqual(m.ordem.slice(0, 4), ["BEGIN", "antes", "baixa:1", "gravar"]);
  } finally { m.restaurar(); }
});

test("gravarComBaixa: erro no `antes` desfaz tudo sem baixar nem gravar", async () => {
  const m = montar();
  let gravou = false;
  try {
    await assert.rejects(
      () => lancamento.gravarComBaixa("/x/loja", [{ id: "a1" }], async () => { gravou = true; return { id: 1, numero: 1 }; },
        { antes: async () => { throw new Error("O caixa foi fechado."); } }),
      /caixa foi fechado/
    );
    assert.equal(gravou, false);
    assert.ok(!m.ordem.some((s) => s.startsWith("baixa")), "não pode baixar estoque");
    assert.ok(m.ordem.includes("ROLLBACK"));
    assert.ok(!m.ordem.some((s) => s.startsWith("sincronizar")));
  } finally { m.restaurar(); }
});
