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
// Caracterização da cerimônia de transação das seis escritas do caixa.
//
// Fixa o comportamento atual, antes de trocar os blocos BEGIN/COMMIT/ROLLBACK
// pelo `db.comTransacao`: quando qualquer query DENTRO da transação falha, a
// função rejeita com o MESMO erro, emite ROLLBACK, não emite COMMIT e devolve a
// conexão uma vez só. ROLLBACK que falha (conexão caída) não troca o erro.
//
// As consultas de pré-checagem (empresaId, caixaAberto) vão por `db.query`, fora
// da transação; elas respondem "caixa aberto, não vencido" para a função chegar
// até o BEGIN. A falha é injetada na primeira query depois do BEGIN, então o
// teste não depende do SQL de cada função.
// ---------------------------------------------------------------------------

function preChecagem(sql) {
  if (/SELECT id FROM empresas/i.test(sql)) return { rows: [{ id: "emp-uuid" }] };
  if (/FROM caixas/i.test(sql)) {
    return { rows: [{ id: 9, aberto_em: new Date(), fundo_troco: 0, status: "aberto", vencido: false }] };
  }
  return { rows: [], rowCount: 0 };
}

function clienteQueFalha({ rollbackFalha = false } = {}) {
  const calls = [];
  let releases = 0;
  let emTransacao = false;
  const client = {
    async query(sql) {
      calls.push(sql);
      if (/^\s*BEGIN/i.test(sql)) { emTransacao = true; return { rows: [] }; }
      if (/^\s*ROLLBACK/i.test(sql)) {
        if (rollbackFalha) throw new Error("conexão caiu");
        return { rows: [] };
      }
      if (emTransacao) throw new Error("falha injetada");
      return { rows: [] };
    },
    release() { releases++; },
  };
  return { client, calls, releases: () => releases };
}

function comDb(client, fn) {
  const oPool = dbMod.pool, oQuery = dbMod.query;
  dbMod.pool = { connect: async () => client };
  dbMod.query = async (sql) => preChecagem(sql);
  return fn().finally(() => { dbMod.pool = oPool; dbMod.query = oQuery; });
}

// Um tenant por caso: `empresaId` guarda cache por slug.
const CASOS = [
  ["receberPedido", () => caixa.receberPedido("/x/cx-t-receber", 41, { pagamentos: [{ forma: "PIX", valor: 30 }] })],
  ["venderLocal", () => caixa.venderLocal("/x/cx-t-vender", {
    itens: [{ id: "a1", nome: "Espeto", qtd: 1, preco: 10 }], total: 10,
    pagamentos: [{ forma: "Dinheiro", valor: 10 }],
  })],
  ["estornarRecebimento", () => caixa.estornarRecebimento("/x/cx-t-estornar", 41)],
  ["cancelarRecebido", () => caixa.cancelarRecebido("/x/cx-t-cancelar", 41, { devolver: true })],
  ["registrarMovimento", () => caixa.registrarMovimento("/x/cx-t-movimento", { tipo: "suprimento", valor: 5, descricao: "" })],
  ["fecharCaixa", () => caixa.fecharCaixa("/x/cx-t-fechar", { contado: { Dinheiro: 0 } })],
];

for (const [nome, chamar] of CASOS) {
  test(`${nome}: falha dentro da transação faz ROLLBACK, não faz COMMIT, libera 1x e relança o erro`, async () => {
    const f = clienteQueFalha();
    await comDb(f.client, async () => {
      await assert.rejects(chamar, /falha injetada/);
    });
    assert.equal(f.calls[0], "BEGIN", "a primeira query na conexão é o BEGIN");
    assert.ok(f.calls.includes("ROLLBACK"), "precisa desfazer");
    assert.ok(!f.calls.some((s) => /^\s*COMMIT/i.test(s)), "não pode confirmar");
    assert.equal(f.releases(), 1, "a conexão volta ao pool uma vez");
  });

  test(`${nome}: ROLLBACK que falha não troca o erro original`, async () => {
    const f = clienteQueFalha({ rollbackFalha: true });
    await comDb(f.client, async () => {
      await assert.rejects(chamar, /falha injetada/);
    });
    assert.equal(f.releases(), 1);
  });
}
