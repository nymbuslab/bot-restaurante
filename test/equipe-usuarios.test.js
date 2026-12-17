// Pessoas da Equipe (D-11, D-20). Banco trocado: nada aqui toca o Postgres.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");
const db = require("../src/db");
const equipe = require("../src/equipe");

const EMPRESA = "11111111-1111-4111-8111-111111111111";
const USUARIO = "44444444-4444-4444-8444-444444444444";
const PAPEL = "22222222-2222-4222-8222-222222222222";

let originais;
let chamadas;

beforeEach(() => {
  originais = { query: db.query, comTransacao: db.comTransacao };
  chamadas = [];
});
afterEach(() => {
  db.query = originais.query;
  db.comTransacao = originais.comTransacao;
});

// Banco de mentira com uma pessoa só, cujo PIN atual é 123456.
async function bancoComPessoa() {
  const hashAtual = await bcrypt.hash("123456", 4);
  const cliente = {
    async query(sql, params) {
      chamadas.push({ sql, params });
      if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
      if (/from public\.equipe_usuarios u/i.test(sql) && /u\.id = \$2/.test(sql)) {
        return { rows: params[1] === USUARIO ? [{ id: USUARIO, nome: "Ana", papel_id: PAPEL, pin_hash: hashAtual, ativo: true, admin: false }] : [] };
      }
      if (/select pin_hash from public\.equipe_usuarios/i.test(sql)) return { rows: [] };
      if (/from public\.equipe_papeis/i.test(sql)) return { rows: [{ id: PAPEL, nome: "Atendente", admin: false }] };
      if (/^\s*update public\.equipe_usuarios/i.test(sql)) {
        return { rows: [{ id: USUARIO, nome: params[2], papel_id: params[3], ativo: true }] };
      }
      throw new Error("sql inesperado: " + sql);
    },
  };
  db.comTransacao = async (fn) => fn(cliente);
  db.query = () => { throw new Error("fora da transação"); };
  return hashAtual;
}

test("editarUsuario com pin '' mantém o pin_hash e com '654321' troca o hash", async () => {
  const hashAtual = await bancoComPessoa();

  await equipe.editarUsuario(EMPRESA, USUARIO, { nome: "Ana", pin: "" });
  let upd = chamadas.filter((c) => /^\s*update/i.test(c.sql)).pop();
  assert.equal(upd.params[4], hashAtual, "PIN vazio mantém o hash");

  await equipe.editarUsuario(EMPRESA, USUARIO, { nome: "Ana", pin: "654321" });
  upd = chamadas.filter((c) => /^\s*update/i.test(c.sql)).pop();
  assert.notEqual(upd.params[4], hashAtual);
  assert.equal(await bcrypt.compare("654321", upd.params[4]), true);
  assert.ok(!upd.params.includes("654321"), "o PIN em texto não vai ao banco");
});

test("PIN fora de 6 dígitos e nome vazio devolvem 400 sem gravar", async () => {
  await bancoComPessoa();
  await assert.rejects(() => equipe.editarUsuario(EMPRESA, USUARIO, { pin: "12345" }), (e) => e.status === 400);
  await assert.rejects(() => equipe.editarUsuario(EMPRESA, USUARIO, { nome: " " }), (e) => e.status === 400);
  await assert.rejects(() => equipe.criarUsuario(EMPRESA, { nome: "Bia", pin: "1234567", papelId: PAPEL }), (e) => e.status === 400);
  await assert.rejects(() => equipe.criarUsuario(EMPRESA, { nome: "Bia", papelId: PAPEL }), (e) => e.status === 400);
  assert.equal(chamadas.filter((c) => /^\s*(update|insert)/i.test(c.sql)).length, 0);
});

test("pessoa de id inválido ou de outra empresa devolve 404", async () => {
  await bancoComPessoa();
  await assert.rejects(() => equipe.editarUsuario(EMPRESA, "x", { nome: "Ana" }), (e) => e.status === 404);
  await assert.rejects(() => equipe.editarUsuario(EMPRESA, "55555555-5555-4555-8555-555555555555", { nome: "Ana" }), (e) => e.status === 404);
});

// ---------------------------------------------------------------------------
// Desativar, excluir e Admin único (T-02.09, D-11)
// ---------------------------------------------------------------------------

const PAPEL_ADMIN = "66666666-6666-4666-8666-666666666666";
const PAPEL_ATENDENTE = "77777777-7777-4777-8777-777777777777";

// Banco de mentira em que USUARIO é o único Admin ativo.
function bancoComUnicoAdmin() {
  const cliente = {
    async query(sql, params) {
      chamadas.push({ sql, params });
      if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
      if (/from public\.equipe_usuarios u/i.test(sql) && /u\.id = \$2/.test(sql)) {
        return { rows: [{ id: USUARIO, nome: "Dora", papel_id: PAPEL_ADMIN, pin_hash: "x", ativo: true, admin: true }] };
      }
      if (/count\(\*\)/i.test(sql) && /p\.admin/i.test(sql)) return { rows: [{ n: 0 }] };
      if (/from public\.equipe_papeis/i.test(sql)) {
        return { rows: [{ id: params[1], nome: params[1] === PAPEL_ADMIN ? "Admin" : "Atendente", admin: params[1] === PAPEL_ADMIN }] };
      }
      if (/^\s*(update|delete)/i.test(sql)) return { rows: [{ id: USUARIO, nome: "Dora", papel_id: PAPEL_ADMIN, ativo: false }] };
      throw new Error("sql inesperado: " + sql);
    },
  };
  db.comTransacao = async (fn) => fn(cliente);
  db.query = () => { throw new Error("fora da transação"); };
}

const SEM_ADMIN = (e) => e.status === 409 && e.message === "A loja precisa de um Admin ativo.";

test("desativar ou trocar de papel o único Admin ativo devolve 409 sem gravar", async () => {
  bancoComUnicoAdmin();
  await assert.rejects(() => equipe.desativarUsuario(EMPRESA, USUARIO), SEM_ADMIN);
  await assert.rejects(() => equipe.editarUsuario(EMPRESA, USUARIO, { papelId: PAPEL_ATENDENTE }), SEM_ADMIN);
  await assert.rejects(() => equipe.excluirUsuario(EMPRESA, USUARIO), SEM_ADMIN);
  assert.equal(chamadas.filter((c) => /^\s*(update|delete)/i.test(c.sql)).length, 0);
});

test("trocar o único Admin para outro papel Admin passa", async () => {
  bancoComUnicoAdmin();
  await equipe.editarUsuario(EMPRESA, USUARIO, { papelId: PAPEL_ADMIN });
  assert.equal(chamadas.filter((c) => /^\s*update/i.test(c.sql)).length, 1);
});

// ---------------------------------------------------------------------------
// Identificar por PIN (T-02.10, D-01, D-14, D-28)
// ---------------------------------------------------------------------------

const crypto = require("node:crypto");

async function bancoParaIdentificar(pinCerto) {
  const hash = await bcrypt.hash(pinCerto, 4);
  const cliente = {
    async query(sql, params) {
      chamadas.push({ sql, params });
      if (/from public\.equipe_usuarios u/i.test(sql)) {
        return { rows: [{ id: USUARIO, nome: "Ana", pin_hash: hash, ativo: true, tentativas_pin: 0, bloqueado_ate: null, agora: new Date() }] };
      }
      if (/select tentativas_pin, bloqueado_ate, now\(\) as agora/i.test(sql)) {
        return { rows: [{ tentativas_pin: 0, bloqueado_ate: null, agora: new Date() }] };
      }
      if (/^\s*update public\.equipe_usuarios/i.test(sql)) return { rows: [] };
      if (/insert into auditoria_operacional/i.test(sql)) return { rows: [] };
      if (/insert into public\.equipe_sessoes/i.test(sql)) {
        const criada = new Date();
        return { rows: [{ criada_em: criada, expira_em: new Date(criada.getTime() + params[3] * 3600 * 1000) }] };
      }
      throw new Error("sql inesperado: " + sql);
    },
  };
  db.comTransacao = async (fn) => fn(cliente);
  db.query = () => { throw new Error("fora da transação"); };
}

test("identificar com PIN certo devolve token de 43 caracteres e grava só o SHA-256 com teto de 12 horas", async () => {
  await bancoParaIdentificar("123456");
  const r = await equipe.identificar(EMPRESA, USUARIO, "123456");
  assert.equal(r.ok, true);
  assert.equal(r.token.length, 43);
  assert.match(r.token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(r.usuario, { id: USUARIO, nome: "Ana" });

  const ins = chamadas.find((c) => /insert into public\.equipe_sessoes/i.test(c.sql));
  assert.equal(ins.params[2], crypto.createHash("sha256").update(r.token).digest("hex"));
  assert.equal(ins.params[3], 12);
  assert.ok(!JSON.stringify(chamadas.map((c) => c.params)).includes(r.token), "o token não vai ao banco");
  assert.ok(!JSON.stringify(chamadas.map((c) => c.params)).includes("123456"), "o PIN não vai ao banco");
});

test("identificar com PIN errado devolve ok: false e não cria sessão", async () => {
  await bancoParaIdentificar("123456");
  const r = await equipe.identificar(EMPRESA, USUARIO, "654321");
  assert.deepEqual(r, { ok: false, bloqueado: false, tentativas: 1 });
  assert.equal(chamadas.filter((c) => /insert into public\.equipe_sessoes/i.test(c.sql)).length, 0);
});

test("identificar com PIN fora do formato devolve 400 sem contar tentativa", async () => {
  await bancoParaIdentificar("123456");
  await assert.rejects(() => equipe.identificar(EMPRESA, USUARIO, "12345"), (e) => e.status === 400);
  assert.equal(chamadas.length, 0);
});

// ---------------------------------------------------------------------------
// Resolver e encerrar a sessão (T-02.11, D-03)
// ---------------------------------------------------------------------------

const P = require("../public/equipe-permissoes");

function bancoComSessao(linha) {
  db.query = async (sql, params) => {
    chamadas.push({ sql, params });
    if (/from public\.equipe_sessoes s/i.test(sql)) return { rows: linha ? [linha] : [] };
    throw new Error("sql inesperado: " + sql);
  };
}

const agora = new Date("2026-12-16T12:00:00Z");
const sessaoValida = {
  sessao_id: "s1", usuario_id: USUARIO, nome: "Ana", ativo: true, encerrada_em: null,
  expira_em: new Date(agora.getTime() + 3600 * 1000), agora,
  papel_id: PAPEL, papel_nome: "Atendente", admin: false, permissoes: ["caixa.ver", "conta.excluir"], desconto_max_pct: "5.00",
};

test("resolverSessao com expira_em no passado devolve null", async () => {
  bancoComSessao({ ...sessaoValida, expira_em: new Date(agora.getTime() - 1000) });
  assert.equal(await equipe.resolverSessao(EMPRESA, "t".repeat(43)), null);
});

test("resolverSessao com sessão válida devolve usuário, papel, permissões e desconto", async () => {
  bancoComSessao(sessaoValida);
  const r = await equipe.resolverSessao(EMPRESA, "t".repeat(43));
  assert.deepEqual(r, {
    sessaoId: "s1",
    usuario: { id: USUARIO, nome: "Ana" },
    papel: { id: PAPEL, nome: "Atendente" },
    admin: false,
    permissoes: ["caixa.ver"],
    descontoMaxPct: 5,
  });
  const c = chamadas[0];
  assert.equal(c.params[1], crypto.createHash("sha256").update("t".repeat(43)).digest("hex"), "busca pelo hash, não pelo token");
  assert.match(c.sql, /s\.empresa_id = \$1/);
});

test("resolverSessao: encerrada, pessoa inativa, token vazio ou empresa inválida dão null", async () => {
  bancoComSessao({ ...sessaoValida, encerrada_em: new Date(agora.getTime() - 1) });
  assert.equal(await equipe.resolverSessao(EMPRESA, "t".repeat(43)), null);
  bancoComSessao({ ...sessaoValida, ativo: false });
  assert.equal(await equipe.resolverSessao(EMPRESA, "t".repeat(43)), null);
  bancoComSessao(null);
  assert.equal(await equipe.resolverSessao(EMPRESA, "t".repeat(43)), null);
  chamadas = [];
  assert.equal(await equipe.resolverSessao(EMPRESA, ""), null);
  assert.equal(await equipe.resolverSessao(EMPRESA, undefined), null);
  assert.equal(await equipe.resolverSessao("slug", "t".repeat(43)), null);
  assert.equal(chamadas.length, 0, "sem token não vai ao banco");
});

test("resolverSessao do Admin devolve as 30 permissões e desconto livre", async () => {
  bancoComSessao({ ...sessaoValida, admin: true, papel_nome: "Admin", permissoes: [], desconto_max_pct: "10.00" });
  const r = await equipe.resolverSessao(EMPRESA, "t".repeat(43));
  assert.equal(r.admin, true);
  assert.deepEqual(r.permissoes, P.CATALOGO);
  assert.equal(r.descontoMaxPct, null);
});

// ---------------------------------------------------------------------------
// Ligar, desligar e desbloquear (T-02.12, D-02, D-12, D-35, D-40)
// ---------------------------------------------------------------------------

function bancoSemAdmin() {
  const cliente = {
    async query(sql, params) {
      chamadas.push({ sql, params });
      if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
      if (/insert into public\.equipe_papeis/i.test(sql)) return { rows: [] };
      if (/count\(\*\)/i.test(sql) && /p\.admin/i.test(sql)) return { rows: [{ n: 0 }] };
      throw new Error("sql inesperado: " + sql);
    },
  };
  db.comTransacao = async (fn) => fn(cliente);
  db.query = () => { throw new Error("fora da transação"); };
}

test("na primeira vez, ligar sem PIN de 6 dígitos ou sem nome devolve 400 e não liga", async () => {
  for (const dados of [{}, { nome: "Dora" }, { nome: "Dora", pin: "12345" }, { pin: "123456" }]) {
    chamadas = [];
    bancoSemAdmin();
    await assert.rejects(() => equipe.ligar(EMPRESA, dados), (e) => e.status === 400, JSON.stringify(dados));
    assert.equal(chamadas.filter((c) => /update public\.empresas|insert into public\.equipe_usuarios/i.test(c.sql)).length, 0);
  }
});
