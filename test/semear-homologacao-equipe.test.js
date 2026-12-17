// Semente da homologação da Equipe (T-05.00): as travas que agem ANTES de
// qualquer escrita. O script de verdade só roda contra o .env.test; aqui ele
// recebe arquivos fictícios e um `semear` falso, que não pode ser chamado.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  IDENTIFICADORES,
  conferirAprovado,
  lerPins,
  executar,
  resumo,
} = require("../scripts/semear-homologacao-equipe");

const REF_TESTE = "a".repeat(20);
const REF_PRODUCAO = "b".repeat(20);
const auth = (ref) => `https://${ref}.supabase.co`;
const pooler = (ref) => `postgresql://postgres.${ref}:exemplo@aws-0-exemplo.pooler.supabase.com:5432/postgres`;

const PINS = {
  EQUIPE_PIN_ADMIN: "101010",
  EQUIPE_PIN_SUPERVISOR: "202020",
  EQUIPE_PIN_ATENDENTE: "303030",
  EQUIPE_PIN_GARCOM: "404040",
};
const teste = {
  BANCO_DE_TESTE: "1",
  DATABASE_URL: pooler(REF_TESTE),
  SUPABASE_URL: auth(REF_TESTE),
  SUPABASE_ANON_KEY: "chave-ficticia",
  SUPABASE_SERVICE_ROLE_KEY: "chave-admin-ficticia",
  PAINEL_LOJA_EMAIL: "loja@exemplo.invalid",
  ...PINS,
};
const producao = { DATABASE_URL: pooler(REF_PRODUCAO), SUPABASE_URL: auth(REF_PRODUCAO) };

const APROVADO = [
  "# Pranchetas da Equipe aprovadas",
  "**Aprovado pelo dono em:** 2026-12-16",
  ...IDENTIFICADORES.map((id) => "| `" + id + "` | tela |"),
].join("\n");

function semearProibido() {
  throw new Error("semear não pode ser chamado");
}

test("os cinco identificadores fixos de D-43", () => {
  assert.deepEqual(IDENTIFICADORES, ["identificacao", "rodape-menu", "autorizacao", "papeis-permissoes", "dias-vencido"]);
});

test("APROVADO.md sem um identificador, sem data ou ausente reprova", () => {
  assert.doesNotThrow(() => conferirAprovado(APROVADO));
  assert.throws(() => conferirAprovado(APROVADO.replace("`dias-vencido`", "")), /dias-vencido/);
  assert.throws(() => conferirAprovado(APROVADO.replace("2026-12-16", "")), /data/);
  assert.throws(() => conferirAprovado(null), /APROVADO\.md/);
});

test("falta de um PIN reprova citando a chave, nunca o valor", () => {
  assert.deepEqual(lerPins(teste), { Dora: "101010", Bruno: "202020", Ana: "303030", Gil: "404040" });
  const semGarcom = { ...teste, EQUIPE_PIN_GARCOM: "" };
  assert.throws(() => lerPins(semGarcom), /EQUIPE_PIN_GARCOM/);
  const curto = { ...teste, EQUIPE_PIN_ADMIN: "12345" };
  assert.throws(
    () => lerPins(curto),
    (e) => /EQUIPE_PIN_ADMIN/.test(e.message) && !e.message.includes("12345")
  );
});

test("com o .env.test apontando para o banco do .env, aborta antes de qualquer escrita", async () => {
  const mesmoBanco = { ...teste, DATABASE_URL: producao.DATABASE_URL, SUPABASE_URL: producao.SUPABASE_URL };
  await assert.rejects(
    executar({ teste: mesmoBanco, producao, aprovado: APROVADO, semear: semearProibido }),
    /produção|MESMO projeto/
  );
});

test("sem APROVADO.md válido, sai com erro antes de qualquer escrita", async () => {
  await assert.rejects(executar({ teste, producao, aprovado: null, semear: semearProibido }), /APROVADO\.md/);
  await assert.rejects(
    executar({ teste, producao, aprovado: APROVADO.replace("`autorizacao`", ""), semear: semearProibido }),
    /autorizacao/
  );
});

test("sem PAINEL_LOJA_EMAIL ou sem PIN, sai com erro antes de qualquer escrita", async () => {
  await assert.rejects(
    executar({ teste: { ...teste, PAINEL_LOJA_EMAIL: "" }, producao, aprovado: APROVADO, semear: semearProibido }),
    /PAINEL_LOJA_EMAIL/
  );
  await assert.rejects(
    executar({ teste: { ...teste, EQUIPE_PIN_ATENDENTE: undefined }, producao, aprovado: APROVADO, semear: semearProibido }),
    /EQUIPE_PIN_ATENDENTE/
  );
});

test("tudo certo: semear recebe o e-mail e os PINs, e o resumo traz só e-mail e slug", async () => {
  let recebido = null;
  const r = await executar({
    teste,
    producao,
    aprovado: APROVADO,
    semear: async (dados) => {
      recebido = dados;
      return { slug: "loja-teste", email: dados.email };
    },
  });
  assert.equal(recebido.email, "loja@exemplo.invalid");
  assert.deepEqual(recebido.pins, { Dora: "101010", Bruno: "202020", Ana: "303030", Gil: "404040" });
  const texto = resumo(r);
  assert.match(texto, /loja@exemplo\.invalid/);
  assert.match(texto, /loja-teste/);
  for (const pin of Object.values(PINS)) assert.ok(!texto.includes(pin), "o resumo não pode trazer PIN");
  assert.ok(!texto.includes("chave"), "o resumo não pode trazer chave");
});
