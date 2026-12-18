const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ambientePainel } = require("../scripts/painel-dev");

const REF_TESTE = "a".repeat(20);
const REF_PRODUCAO = "b".repeat(20);
const auth = (ref) => `https://${ref}.supabase.co`;
const direto = (ref) => `postgresql://postgres:exemplo@db.${ref}.supabase.co:5432/postgres`;
const pooler = (ref) => `postgresql://postgres.${ref}:exemplo@aws-0-exemplo.pooler.supabase.com:6543/postgres`;
const teste = {
  BANCO_DE_TESTE: "1",
  DATABASE_URL: pooler(REF_TESTE),
  SUPABASE_URL: auth(REF_TESTE),
  SUPABASE_ANON_KEY: "chave-ficticia",
  SUPABASE_SERVICE_ROLE_KEY: "chave-admin-ficticia",
};
const producao = { DATABASE_URL: direto(REF_PRODUCAO), SUPABASE_URL: auth(REF_PRODUCAO) };

test("painel de homologação usa só o Supabase fictício e variáveis básicas do sistema", () => {
  const ambiente = ambientePainel({ ...teste, STRIPE_SECRET_KEY: "ficticia" }, producao, {
    PATH: "caminho-do-sistema",
    DATABASE_URL: producao.DATABASE_URL,
    STRIPE_SECRET_KEY: "ficticia",
    RESEND_API_KEY: "ficticia",
    NODE_ENV: "production",
    NODE_OPTIONS: "ficticia",
    PUBLIC_URL: "https://exemplo.invalid",
  });
  assert.deepEqual(ambiente, {
    PATH: "caminho-do-sistema",
    DATABASE_URL: teste.DATABASE_URL,
    SUPABASE_URL: teste.SUPABASE_URL,
    SUPABASE_ANON_KEY: teste.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: teste.SUPABASE_SERVICE_ROLE_KEY,
    NODE_ENV: "development",
    PAINEL_HOMOLOGACAO: "1",
    CONTAS_RECEBER_TENANTS: "*",
    DASHBOARD_LUCRATIVIDADE_TENANTS: "*",
  });
});

test("painel de homologação aborta sem marca ou referência confiável de produção", () => {
  assert.throws(() => ambientePainel({ ...teste, BANCO_DE_TESTE: "" }, producao), /BANCO_DE_TESTE=1/);
  assert.throws(() => ambientePainel(teste, {}), /identificar o projeto de produção/);
});

test("painel de homologação recusa produção mesmo por outro tipo de conexão", () => {
  assert.throws(() => ambientePainel({
    ...teste,
    DATABASE_URL: pooler(REF_PRODUCAO),
    SUPABASE_URL: auth(REF_PRODUCAO),
  }, producao), /MESMO projeto|projeto de produção/);
});

test("painel de homologação recusa projetos misturados, destinos inválidos e chave ausente", () => {
  assert.throws(() => ambientePainel({ ...teste, SUPABASE_URL: auth(REF_PRODUCAO) }, producao), /mesmo projeto/);
  assert.throws(() => ambientePainel({ ...teste, DATABASE_URL: "postgresql://localhost/postgres" }, producao), /mesmo projeto/);
  assert.throws(() => ambientePainel({
    ...teste, DATABASE_URL: pooler(REF_TESTE) + "?host=db." + REF_PRODUCAO + ".supabase.co",
  }, producao), /mesmo projeto/);
  assert.throws(() => ambientePainel({ ...teste, SUPABASE_SERVICE_ROLE_KEY: "" }, producao), /configuração do Supabase/);
});
