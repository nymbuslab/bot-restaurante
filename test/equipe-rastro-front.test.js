// Rastro visível (T-05.10, D-14, D-17): quem lançou, quem cancelou e quem
// autorizou aparecem no pedido e na comanda, com a hora de São Paulo.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const S = require("../public/equipe-sessao");
const pedidos = require("../src/pedidos");

test("textoRastro monta cancelado, autorizado e a hora de São Paulo", () => {
  assert.equal(S.textoRastro({ canceladoPor: "Ana", em: "2026-12-11T00:14:00Z", autorizadoPor: "Bruno" }),
    "Cancelado por Ana às 21:14, autorizado por Bruno");
  assert.equal(S.textoRastro({ canceladoPor: "Ana", em: "2026-12-11T00:14:00Z" }), "Cancelado por Ana às 21:14");
  assert.equal(S.textoRastro({ canceladoPor: "Ana" }), "Cancelado por Ana");
  assert.equal(S.textoRastro({ criadoPor: "Gil" }), "Lançado por Gil");
  assert.equal(S.textoRastro({}), "");
});

test("com a Equipe desligada nenhum texto de rastro aparece", () => {
  assert.equal(S.textoRastro({ canceladoPor: "Ana", autorizadoPor: "Bruno" }, { ligada: false }), "");
  assert.equal(S.textoRastro({ criadoPor: "Gil" }, { ligada: false }), "");
});

test("a hora não depende do fuso da máquina", () => {
  const codigo = 'const S=require("./public/equipe-sessao");process.stdout.write(S.textoRastro({canceladoPor:"Ana",em:"2026-12-11T00:14:00Z"}))';
  for (const tz of ["UTC", "Asia/Tokyo", "America/New_York"]) {
    const r = spawnSync(process.execPath, ["-e", codigo], { cwd: path.join(__dirname, ".."), env: Object.assign({}, process.env, { TZ: tz }), encoding: "utf8" });
    assert.equal(r.stdout, "Cancelado por Ana às 21:14", tz);
  }
});

test("rastroDoPedido tira os nomes do pedido que o servidor manda", () => {
  const p = {
    criadoPor: { id: "a", nome: "Ana" },
    canceladoPor: { id: "a", nome: "Ana" },
    cancelamentoAutorizadoPor: { id: "b", nome: "Bruno" },
    canceladoEm: "2026-12-11T00:14:00.000Z",
  };
  assert.deepEqual(S.rastroDoPedido(p), { criadoPor: "Ana", canceladoPor: "Ana", autorizadoPor: "Bruno", em: "2026-12-11T00:14:00.000Z" });
  assert.deepEqual(S.rastroDoPedido({}), { criadoPor: "", canceladoPor: "", autorizadoPor: "", em: null });
});

test("o pedido do servidor traz quem cancelou, quem autorizou e quando", () => {
  const p = pedidos.mapRow({
    id: 1, status: "cancelado", itens: [], criado_em: "2026-12-10T23:00:00Z",
    cancelado_por_id: "a", cancelado_por_nome: "Ana",
    cancelamento_autorizado_por_id: "b", cancelamento_autorizado_por_nome: "Bruno",
    cancelado_em: "2026-12-11T00:14:00Z",
  });
  assert.deepEqual(p.canceladoPor, { id: "a", nome: "Ana" });
  assert.deepEqual(p.cancelamentoAutorizadoPor, { id: "b", nome: "Bruno" });
  assert.equal(p.canceladoEm, "2026-12-11T00:14:00.000Z");
  const sem = pedidos.mapRow({ id: 2, status: "novo", itens: [] });
  assert.equal(sem.canceladoPor, null);
  assert.equal(sem.cancelamentoAutorizadoPor, null);
  assert.equal(sem.canceladoEm, null);
});

test("o cancelamento grava a hora junto com o rastro, e a migração da Equipe tem a coluna", () => {
  const rastro = fs.readFileSync(path.join(__dirname, "..", "src", "equipe-rastro.js"), "utf8");
  assert.match(rastro, /cancelado_em = now\(\)/);
  const sql = fs.readFileSync(path.join(__dirname, "..", "supabase", "migrations", "20261211120000_equipe.sql"), "utf8");
  assert.match(sql, /alter table public\.pedidos add column if not exists cancelado_em timestamptz;/);
});

test("app.js mostra o rastro no detalhe do pedido e na comanda, só com a Equipe ligada", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  const usos = app.match(/EquipeSessao\.textoRastro\([^;]*\{ ligada: equipeLigada \}\)/g) || [];
  assert.ok(usos.length >= 2, "pedido e comanda");
});

// P-05: cada movimento do caixa mostra quem fez e quem autorizou.
test("textoMovimento diz quem fez e quem autorizou, e some com a Equipe desligada", () => {
  assert.equal(S.textoMovimento({ atorNome: "Carla" }), "por Carla");
  assert.equal(S.textoMovimento({ atorNome: "Carla", autorizadoPorNome: "Bruno" }), "por Carla, autorizado por Bruno");
  assert.equal(S.textoMovimento({}), "");
  assert.equal(S.textoMovimento({ atorNome: "Carla" }, { ligada: false }), "");
});

test("o extrato do caixa recebe atorNome e autorizadoPorNome de cada movimento", () => {
  const fonte = fs.readFileSync(path.join(__dirname, "..", "src", "caixa.js"), "utf8");
  assert.match(fonte, /m\.ator_nome, m\.autorizado_por_nome/);
  assert.match(fonte, /atorNome: r\.ator_nome \|\| null/);
  assert.match(fonte, /autorizadoPorNome: r\.autorizado_por_nome \|\| null/);
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  assert.match(app, /EquipeSessao\.textoMovimento\(m, \{ ligada: equipeLigada \}\)/);
  // A venda cancelada vira uma linha só: o rastro do cancelamento vai junto.
  assert.match(app, /reversoes\.push\(\{ id: m\.id, tipo: m\.tipo, atorNome: m\.atorNome \|\| null, autorizadoPorNome: m\.autorizadoPorNome \|\| null \}\)/);
  assert.match(app, /EquipeSessao\.textoMovimento\(revComQuem, \{ ligada: equipeLigada \}\)/);
  // "por Ana" é informação neutra, não o vermelho do cancelamento.
  assert.match(app, /<span class="cx-mov-sub">\$\{escapar\(quemFez\)\}<\/span>/);
});

// P-06: com a Equipe ligada, a abertura do caixa já vem com quem está identificado.
test("o campo Operador da abertura usa a pessoa identificada, não o nome da loja", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  assert.match(app, /id="caixaOperador"[^>]*value="\$\{escapar\(operadorPadraoCaixa\(\)\)\}"/);
  const fn = app.match(/function operadorPadraoCaixa\(\) \{[\s\S]*?\n\}/);
  assert.ok(fn, "operadorPadraoCaixa existe");
  const operadorPadraoCaixa = new Function("painelAtor", "painelNome", fn[0] + "; return operadorPadraoCaixa();");
  assert.equal(operadorPadraoCaixa({ tipo: "funcionario", nome: "Carla" }, "Restaurante X"), "Carla");
  assert.equal(operadorPadraoCaixa({ tipo: "dono" }, "Restaurante X"), "Restaurante X");
  assert.equal(operadorPadraoCaixa(null, ""), "");
});
