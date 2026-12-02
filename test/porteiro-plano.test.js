const { test } = require("node:test");
const assert = require("node:assert/strict");

// Env dummy (preâmbulo padrão do projeto): src/empresas carrega src/supabase,
// que LANÇA no require sem credencial.
process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "anon-dummy";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-dummy";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";

const empresas = require("../src/empresas");
const { porteiroDePlano } = require("../src/porteiro-plano");

// ---------------------------------------------------------------------------
// Fixa o contrato que exigeCaixa / exigePdv / exigeImpressao cumpriam quando
// eram três cópias em servidor.js: true sem responder quando libera; 403 com a
// mensagem exata quando o plano barra; 500 com a mensagem exata, log com o
// rótulo e false quando o banco falha (nunca deixar a requisição sem resposta).
// ---------------------------------------------------------------------------

function resFalso() {
  const r = { statusCode: null, corpo: null, respondeu: false };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.corpo = b; r.respondeu = true; return r; };
  return r;
}

function comEmpresas({ busca, temPdv }, fn) {
  const o = { busca: empresas.buscarPorSlug, temPdv: empresas.temPdv };
  empresas.buscarPorSlug = busca;
  empresas.temPdv = temPdv;
  return Promise.resolve().then(fn).finally(() => {
    empresas.buscarPorSlug = o.busca;
    empresas.temPdv = o.temPdv;
  });
}

test("plano liberado: devolve true e não responde", async () => {
  const exigePdv = porteiroDePlano("temPdv", "exigePdv");
  const res = resFalso();
  let slugPedido = null;
  await comEmpresas({ busca: async (s) => { slugPedido = s; return { plano: "completo" }; }, temPdv: () => true }, async () => {
    assert.equal(await exigePdv({ slug: "loja-x" }, res), true);
  });
  assert.equal(slugPedido, "loja-x", "busca a empresa pelo slug da sessão");
  assert.equal(res.respondeu, false);
});

test("plano barrado: 403 com a mensagem do Plano Completo e false", async () => {
  const exigePdv = porteiroDePlano("temPdv", "exigePdv");
  const res = resFalso();
  await comEmpresas({ busca: async () => ({ plano: "essencial" }), temPdv: () => false }, async () => {
    assert.equal(await exigePdv({ slug: "loja-x" }, res), false);
  });
  assert.equal(res.statusCode, 403);
  assert.deepEqual(res.corpo, { erro: "Recurso do Plano Completo." });
});

test("falha no banco: 500 com a mensagem exata, log com o rótulo e false", async () => {
  const exigePdv = porteiroDePlano("temPdv", "exigePdv");
  const res = resFalso();
  const logs = [];
  const errOrig = console.error;
  console.error = (...a) => logs.push(a);
  try {
    await comEmpresas({ busca: async () => { throw new Error("pool caiu"); }, temPdv: () => true }, async () => {
      assert.equal(await exigePdv({ slug: "loja-x" }, res), false);
    });
  } finally { console.error = errOrig; }
  assert.equal(res.statusCode, 500);
  assert.deepEqual(res.corpo, { erro: "Falha ao verificar o seu plano. Tente de novo." });
  assert.deepEqual(logs, [["exigePdv:", "pool caiu"]]);
});

test("o predicado é lido na hora da chamada (dublê trocado depois de criar o porteiro vale)", async () => {
  const exigePdv = porteiroDePlano("temPdv", "exigePdv"); // criado ANTES do dublê
  const res = resFalso();
  await comEmpresas({ busca: async () => ({}), temPdv: () => false }, async () => {
    assert.equal(await exigePdv({ slug: "loja-x" }, res), false);
  });
  assert.equal(res.statusCode, 403);
});

test("cada porteiro usa o próprio predicado de empresas", async () => {
  const usados = [];
  const o = { busca: empresas.buscarPorSlug, c: empresas.temCaixa, p: empresas.temPdv, i: empresas.temImpressao };
  empresas.buscarPorSlug = async () => ({});
  empresas.temCaixa = () => { usados.push("temCaixa"); return true; };
  empresas.temPdv = () => { usados.push("temPdv"); return true; };
  empresas.temImpressao = () => { usados.push("temImpressao"); return true; };
  try {
    await porteiroDePlano("temCaixa", "exigeCaixa")({ slug: "a" }, resFalso());
    await porteiroDePlano("temPdv", "exigePdv")({ slug: "a" }, resFalso());
    await porteiroDePlano("temImpressao", "exigeImpressao")({ slug: "a" }, resFalso());
  } finally {
    empresas.buscarPorSlug = o.busca; empresas.temCaixa = o.c; empresas.temPdv = o.p; empresas.temImpressao = o.i;
  }
  assert.deepEqual(usados, ["temCaixa", "temPdv", "temImpressao"]);
});
