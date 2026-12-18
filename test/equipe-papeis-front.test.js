// Tela de papéis e permissões (T-05.06): lógica pura do equipe-papeis.js e os
// ganchos do admin.html.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const P = require("../public/equipe-permissoes");
const EP = require("../public/equipe-papeis");

const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");

test("linhasDaTabela agrupa as 27 permissões editáveis por tela e deixa as 4 do Admin de fora", () => {
  const linhas = EP.linhasDaTabela(P);
  const ids = linhas.flatMap((l) => l.acoes.map((a) => a.id));
  assert.equal(ids.length, 27);
  assert.deepEqual([...ids].sort(), [...P.EDITAVEIS].sort());
  P.EXCLUSIVAS_ADMIN.forEach((p) => assert.ok(!ids.includes(p), p + " não aparece"));
  assert.deepEqual(linhas.map((l) => l.tela), [
    "Dashboard", "Pedidos", "PDV e comandas", "Mesas", "Caixa", "Cardápio", "Estoque", "Clientes",
    "Contas a Receber", "Relatórios", "Configurações", "Financeiro",
  ]);
  const caixa = linhas.find((l) => l.tela === "Caixa").acoes;
  assert.deepEqual(caixa.filter((a) => a.sensivel).map((a) => a.id), ["caixa.sangria", "caixa.estornar", "caixa.assumir"]);
});

test("permissão que sai do catálogo some da tabela, sem quebrar a tela", () => {
  const reduzido = { EDITAVEIS: P.EDITAVEIS.filter((p) => p !== "mesas.operar") };
  const linhas = EP.linhasDaTabela(reduzido);
  assert.ok(!linhas.some((l) => l.tela === "Mesas"));
});

test("o papel Admin não tem caixas editáveis", () => {
  assert.equal(EP.editavel({ admin: true }), false);
  assert.equal(EP.editavel({ admin: false }), true);
});

test("alternar devolve lista nova na ordem do catálogo, sem mexer na anterior", () => {
  const antes = ["pdv.operar"];
  const depois = EP.alternar(antes, "pedidos.ver", P);
  assert.deepEqual(depois, ["pedidos.ver", "pdv.operar"]);
  assert.deepEqual(antes, ["pdv.operar"]);
  assert.deepEqual(EP.alternar(depois, "pdv.operar", P), ["pedidos.ver"]);
});

test("desconto aceita de 0 a 100, com vírgula, e recusa o resto", () => {
  assert.deepEqual(EP.lerDesconto("5"), { valor: 5 });
  assert.deepEqual(EP.lerDesconto("12,5"), { valor: 12.5 });
  assert.deepEqual(EP.lerDesconto("0"), { valor: 0 });
  assert.equal(EP.lerDesconto("101").erro, "Use de 0 a 100%.");
  assert.equal(EP.lerDesconto("").erro, "Use de 0 a 100%.");
  assert.equal(EP.lerDesconto("abc").erro, "Use de 0 a 100%.");
});

test("sujo compara permissões e desconto com o que veio do servidor", () => {
  const orig = { permissoes: ["pedidos.ver", "pdv.operar"], descontoMaxPct: 5 };
  assert.equal(EP.sujo(orig, { permissoes: ["pedidos.ver", "pdv.operar"], desconto: "5" }), false);
  assert.equal(EP.sujo(orig, { permissoes: ["pdv.operar", "pedidos.ver"], desconto: "5" }), false);
  assert.equal(EP.sujo(orig, { permissoes: ["pedidos.ver"], desconto: "5" }), true);
  assert.equal(EP.sujo(orig, { permissoes: ["pedidos.ver", "pdv.operar"], desconto: "10" }), true);
});

test("contagem de pessoas por papel considera só as ativas", () => {
  const pessoas = [{ papelId: "a", ativo: true }, { papelId: "a", ativo: true }, { papelId: "a", ativo: false }, { papelId: "b", ativo: true }];
  assert.equal(EP.qtdPessoas("a", pessoas), "2 pessoas");
  assert.equal(EP.qtdPessoas("b", pessoas), "1 pessoa");
  assert.equal(EP.qtdPessoas("c", pessoas), "Ninguém");
});

test("admin.html tem as abas, a lista de papéis, a tabela e o modal de papel novo", () => {
  ["eqAbaPessoas", "eqAbaPapeis", "eqPainelPessoas", "eqPainelPapeis", "eqPapeisLista", "btnEqNovoPapel",
    "eqPapelNome", "eqPapelDesc", "eqPapelSujo", "eqPapelDesconto", "eqPapelDescontoErro", "eqPapelTabela",
    "eqPapelAdmin", "eqPapelRodape", "btnEqPapelDescartar", "btnEqPapelSalvar",
    "eqNovoPapelOverlay", "eqNovoPapelForm", "eqNovoPapelNome", "eqNovoPapelNomeErro"].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), id);
  });
  const iPapeis = html.indexOf("equipe-papeis.js");
  assert.ok(iPapeis > 0 && iPapeis < html.indexOf("src=\"equipe.js\""), "equipe-papeis.js antes do equipe.js");
});
