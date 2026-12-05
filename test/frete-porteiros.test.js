const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.SUPABASE_URL = process.env.SUPABASE_URL || "https://example.supabase.co";
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || "anon-dummy";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "service-dummy";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://u:p@localhost:5432/db";

const empresas = require("../src/empresas");

// ---------------------------------------------------------------------------
// O PDV não passa por freteEfetivo de propósito (feature 001, roadmap D-10):
// temPdv e temFreteRaio são a MESMA regra, então sem acesso ao frete avançado o
// PDV já responde 403 antes de calcular frete. Se alguém separar os dois
// porteiros, o PDV passa a cobrar raio/bairro de quem não tem acesso. Este teste
// avisa antes. Ver _reversa_forward/001-downgrade-frete-avancado/roadmap.md.
// ---------------------------------------------------------------------------
const CASOS = [];
for (const plano of ["essencial", "completo", undefined]) {
  for (const ativo of [true, false]) {
    for (const assinaturaStatus of ["trialing", "active", "cortesia", "past_due", "canceled", "nenhuma"]) {
      CASOS.push({ plano, ativo, assinaturaStatus });
    }
  }
}

test("temPdv e temFreteRaio decidem igual em toda combinação de plano, ativo e assinatura", () => {
  for (const emp of CASOS) {
    assert.equal(empresas.temPdv(emp), empresas.temFreteRaio(emp),
      "divergiram para " + JSON.stringify(emp) + ": o PDV passaria a cobrar frete avançado sem acesso (ver roadmap D-10)");
  }
  assert.equal(empresas.temPdv(null), empresas.temFreteRaio(null));
});

// A troca para o Essencial confere a taxa fixa ANTES de chamar o provedor de
// pagamento (feature 001, RN-F06). O teste de ponta a ponta exige assinatura viva
// no provedor de teste; esta trava garante a ordem sem depender dele.
test("POST /api/assinatura/plano decide a taxa fixa antes de trocar o plano no provedor", () => {
  const fs = require("fs");
  const path = require("path");
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "servidor.js"), "utf8");
  const i = src.indexOf('app.post("/api/assinatura/plano"');
  assert.ok(i > -1, "rota não encontrada");
  const corpo = src.slice(i, src.indexOf("\napp.", i + 10));
  const iDecisao = corpo.indexOf("frete.taxaNoRebaixamento(");
  const iTroca = corpo.indexOf("stripeBilling.trocarPlano(");
  assert.ok(iDecisao > -1, "a rota precisa usar frete.taxaNoRebaixamento");
  assert.ok(iDecisao < iTroca, "a taxa tem que ser decidida antes de trocar o plano");
  assert.match(corpo, /precisaTaxaFixa: true/);
});
