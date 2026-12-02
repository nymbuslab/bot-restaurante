const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Uma cerimônia de transação só: `db.comTransacao` (src/db.js).
//
// A refatoração de 2026-11-29 criou o helper e migrou parte do código; o resto
// seguiu com BEGIN/COMMIT/ROLLBACK/release copiados à mão em 14 lugares. Cópia
// manual é onde os detalhes divergem: o ROLLBACK sem `.catch` que mascara o erro
// original, o `release()` esquecido num caminho de retorno, e o `pool.connect()`
// fora do `try` que deixava três rotas de estoque SEM RESPOSTA quando o banco
// não entregava conexão (a tela girava para sempre). Migrado tudo em 2026-12-01.
//
// Esta guarda impede a mistura de voltar: abrir transação à mão fora de
// src/db.js reprova a suíte.
// ---------------------------------------------------------------------------

const SRC = path.join(__dirname, "..", "src");

function arquivosJs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return arquivosJs(p);
    return e.name.endsWith(".js") ? [p] : [];
  });
}

test("nenhum arquivo de src/ abre transação à mão fora de src/db.js", () => {
  const abreAMao = /\.query\(\s*["'`]BEGIN/;
  const culpados = arquivosJs(SRC)
    .filter((f) => path.basename(f) !== "db.js")
    .flatMap((f) => fs.readFileSync(f, "utf8").split(/\r?\n/)
      .map((linha, i) => (abreAMao.test(linha) ? path.relative(SRC, f) + ":" + (i + 1) : null))
      .filter(Boolean));
  assert.deepEqual(culpados, [], "use db.comTransacao em vez de BEGIN à mão: " + culpados.join(", "));
});

test("nenhum arquivo de src/ pega conexão do pool à mão fora de src/db.js", () => {
  const culpados = arquivosJs(SRC)
    .filter((f) => path.basename(f) !== "db.js")
    .filter((f) => /\bpool\.connect\(\)/.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(SRC, f));
  assert.deepEqual(culpados, [], "conexão à mão fica sem release/rollback garantidos: " + culpados.join(", "));
});

// As três rotas de estoque pegavam a conexão ANTES do `try`: se o pool falhasse,
// a rejeição escapava do handler async (o Express 4 não captura) e a requisição
// ficava sem resposta. Com `comTransacao` DENTRO do `try`, a falha vira resposta.
const servidor = fs.readFileSync(path.join(SRC, "servidor.js"), "utf8");

function corpoDaRota(marcador) {
  const i = servidor.indexOf(marcador);
  assert.ok(i > -1, "rota não encontrada: " + marcador);
  const fim = servidor.indexOf("\napp.", i + 10);
  return servidor.slice(i, fim === -1 ? undefined : fim);
}

for (const rota of ["/api/estoque/movimentos", "/api/estoque/minimo", "/api/estoque/controle"]) {
  test("rota " + rota + ": a transação fica DENTRO do try, para falha de conexão virar resposta", () => {
    const c = corpoDaRota('app.post("' + rota + '"');
    const iTry = c.indexOf("try {");
    const iTx = c.indexOf("db.comTransacao(");
    assert.ok(iTx > -1, "a rota precisa usar db.comTransacao");
    assert.ok(iTry > -1 && iTry < iTx, "db.comTransacao tem que estar dentro do try");
  });
}
