// Papéis da Equipe (D-07, D-08, D-25). Banco trocado: nada aqui toca o Postgres.
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const db = require("../src/db");
const P = require("../public/equipe-permissoes");
const equipe = require("../src/equipe");

const EMPRESA = "11111111-1111-4111-8111-111111111111";

let originalQuery;
let chamadas;

beforeEach(() => {
  originalQuery = db.query;
  chamadas = [];
});
afterEach(() => {
  db.query = originalQuery;
});

// Banco de mentira que guarda os papéis por (empresa, nome em minúsculas),
// como o índice único da migração, e respeita o on conflict do nothing.
function bancoDePapeis() {
  const linhas = new Map();
  db.query = async (sql, params) => {
    chamadas.push({ sql, params });
    if (/insert into public\.equipe_papeis/i.test(sql)) {
      assert.match(sql, /on conflict \(empresa_id, lower\(nome\)\) do nothing/i);
      const chave = params[0] + "|" + String(params[1]).toLowerCase();
      if (!linhas.has(chave)) linhas.set(chave, { empresa_id: params[0], nome: params[1] });
      return { rows: [], rowCount: 1 };
    }
    throw new Error("sql inesperado: " + sql);
  };
  return linhas;
}

test("semearPapeis chamado duas vezes manda insert com on conflict do nothing e não duplica", async () => {
  const linhas = bancoDePapeis();
  await equipe.semearPapeis(EMPRESA);
  await equipe.semearPapeis(EMPRESA);
  const inserts = chamadas.filter((c) => /insert into public\.equipe_papeis/i.test(c.sql));
  assert.equal(inserts.length, 8, "4 papéis por chamada");
  assert.equal(linhas.size, 4);
  assert.deepEqual([...linhas.values()].map((l) => l.nome), ["Admin", "Supervisor", "Atendente", "Garçom"]);
});

test("semearPapeis grava as permissões e o desconto do PADRAO de cada papel", async () => {
  bancoDePapeis();
  await equipe.semearPapeis(EMPRESA);
  for (const c of chamadas) {
    const [empresa, nome, admin, permissoes, desconto] = c.params;
    assert.equal(empresa, EMPRESA);
    assert.equal(admin, P.PADRAO[nome].admin);
    assert.deepEqual(permissoes, P.PADRAO[nome].permissoes);
    assert.equal(desconto, P.PADRAO[nome].desconto);
  }
});

test("semearPapeis recusa empresa que não é uuid sem ir ao banco", async () => {
  bancoDePapeis();
  await assert.rejects(() => equipe.semearPapeis("slug-qualquer"), /empresa/i);
  assert.equal(chamadas.length, 0);
});

test("listarPapeis converte numeric e filtra pela empresa", async () => {
  db.query = async (sql, params) => {
    chamadas.push({ sql, params });
    return {
      rows: [
        { id: "a", nome: "Admin", admin: true, permissoes: P.EDITAVEIS, desconto_max_pct: null },
        { id: "s", nome: "Supervisor", admin: false, permissoes: ["caixa.ver"], desconto_max_pct: "20.00" },
      ],
    };
  };
  const lista = await equipe.listarPapeis(EMPRESA);
  assert.match(chamadas[0].sql, /where empresa_id = \$1/);
  assert.deepEqual(chamadas[0].params, [EMPRESA]);
  assert.deepEqual(lista[1], { id: "s", nome: "Supervisor", admin: false, permissoes: ["caixa.ver"], descontoMaxPct: 20 });
  assert.equal(lista[0].descontoMaxPct, null);
});

// ---------------------------------------------------------------------------
// Criar, editar e excluir papel (T-02.07)
// ---------------------------------------------------------------------------

const PAPEL = "22222222-2222-4222-8222-222222222222";

// Banco de mentira com um papel só: `admin` diz se é o Admin.
function bancoComPapel({ admin = false } = {}) {
  db.query = async (sql, params) => {
    chamadas.push({ sql, params });
    if (/^\s*select/i.test(sql) && /from public\.equipe_papeis/i.test(sql)) {
      return { rows: params[1] === PAPEL ? [{ id: PAPEL, nome: admin ? "Admin" : "Atendente", admin, permissoes: [], desconto_max_pct: "5.00" }] : [] };
    }
    if (/^\s*update public\.equipe_papeis/i.test(sql)) {
      return { rows: [{ id: PAPEL, nome: params[2], admin, permissoes: params[3], desconto_max_pct: params[4] }] };
    }
    throw new Error("sql inesperado: " + sql);
  };
}

test("editarPapel grava só as permissões editáveis do catálogo", async () => {
  bancoComPapel();
  const r = await equipe.editarPapel(EMPRESA, PAPEL, { permissoes: ["caixa.ver", "equipe.gerenciar"] });
  const upd = chamadas.find((c) => /^\s*update/i.test(c.sql));
  assert.deepEqual(upd.params[3], ["caixa.ver"]);
  assert.match(upd.sql, /where id = \$2 and empresa_id = \$1/);
  assert.deepEqual(r.permissoes, ["caixa.ver"]);
});

test("editar as permissões do papel Admin devolve 400 sem gravar", async () => {
  bancoComPapel({ admin: true });
  await assert.rejects(() => equipe.editarPapel(EMPRESA, PAPEL, { permissoes: ["caixa.ver"] }), (e) => e.status === 400);
  await assert.rejects(() => equipe.editarPapel(EMPRESA, PAPEL, { descontoMaxPct: 10 }), (e) => e.status === 400);
  assert.equal(chamadas.filter((c) => /^\s*update/i.test(c.sql)).length, 0);
});

test("desconto aceita null ou número de 0 a 100", async () => {
  bancoComPapel();
  for (const ok of [null, 0, 5, 12.5, 100, "20"]) {
    const r = await equipe.editarPapel(EMPRESA, PAPEL, { descontoMaxPct: ok });
    assert.equal(r.descontoMaxPct, ok === null ? null : Number(ok), "aceitou " + ok);
  }
  for (const ruim of [-1, 100.01, 120, "abc", "", true, {}]) {
    await assert.rejects(() => equipe.editarPapel(EMPRESA, PAPEL, { descontoMaxPct: ruim }), (e) => e.status === 400, "recusou " + JSON.stringify(ruim));
  }
});

test("papel de id inválido ou de outra empresa devolve 404", async () => {
  bancoComPapel();
  await assert.rejects(() => equipe.editarPapel(EMPRESA, "nao-e-uuid", { nome: "X" }), (e) => e.status === 404);
  await assert.rejects(() => equipe.editarPapel(EMPRESA, "33333333-3333-4333-8333-333333333333", { nome: "X" }), (e) => e.status === 404);
});

test("criarPapel valida nome e desconto e nunca cria Admin", async () => {
  db.query = async (sql, params) => {
    chamadas.push({ sql, params });
    return { rows: [{ id: PAPEL, nome: params[1], admin: false, permissoes: params[2], desconto_max_pct: params[3] }] };
  };
  const r = await equipe.criarPapel(EMPRESA, { nome: "  Caixa  ", permissoes: ["caixa.ver", "conta.excluir"], descontoMaxPct: 10, admin: true });
  assert.deepEqual(r, { id: PAPEL, nome: "Caixa", admin: false, permissoes: ["caixa.ver"], descontoMaxPct: 10 });
  assert.match(chamadas[0].sql, /insert into public\.equipe_papeis \(empresa_id, nome, permissoes, desconto_max_pct\)/, "o insert não escolhe admin");
  await assert.rejects(() => equipe.criarPapel(EMPRESA, { nome: "  " }), (e) => e.status === 400);
  await assert.rejects(() => equipe.criarPapel(EMPRESA, { nome: "x".repeat(41) }), (e) => e.status === 400);
  await assert.rejects(() => equipe.criarPapel(EMPRESA, { nome: "Caixa", descontoMaxPct: 101 }), (e) => e.status === 400);
});
