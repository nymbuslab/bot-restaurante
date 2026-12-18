// Catálogo de permissões e papéis padrão da Equipe (D-25, D-29).
// public/equipe-permissoes.js é dual-mode: o servidor faz require e o navegador
// carrega por <script>. Os dois caminhos precisam ver o mesmo catálogo.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const P = require("../public/equipe-permissoes");

const ARQUIVO = path.join(__dirname, "..", "public", "equipe-permissoes.js");

// Tabela da D-25, linha a linha: permissão e as colunas Admin, Supervisor,
// Atendente e Garçom ("x" = tem).
const TABELA_D25 = [
  ["dashboard.ver", "x", "x", "", ""],
  ["dashboard.lucratividade", "x", "", "", ""],
  ["pedidos.ver", "x", "x", "x", "x"],
  ["pedidos.editar", "x", "x", "x", ""],
  ["pedidos.cancelar", "x", "x", "", ""],
  ["pdv.operar", "x", "x", "x", "x"],
  ["mesas.operar", "x", "x", "x", "x"],
  ["caixa.ver", "x", "x", "x", ""],
  ["caixa.receber", "x", "x", "x", ""],
  ["caixa.abrir", "x", "x", "x", ""],
  ["caixa.fechar", "x", "x", "x", ""],
  ["caixa.sangria", "x", "x", "", ""],
  ["caixa.estornar", "x", "x", "", ""],
  ["caixa.assumir", "x", "x", "", ""],
  ["cardapio.editar", "x", "x", "", ""],
  ["estoque.ver", "x", "x", "x", ""],
  ["estoque.movimentar", "x", "x", "", ""],
  ["clientes.ver", "x", "x", "x", ""],
  ["clientes.editar", "x", "x", "x", ""],
  ["receber.ver", "x", "x", "x", ""],
  ["receber.receber", "x", "x", "x", ""],
  ["receber.estornar", "x", "x", "", ""],
  ["receber.liberar_credito", "x", "x", "", ""],
  ["relatorios.ver", "x", "x", "", ""],
  ["configuracoes.editar", "x", "", "", ""],
  ["financeiro.ver", "x", "", "", ""],
  ["financeiro.gerenciar", "x", "", "", ""],
  ["fornecedores.gerenciar", "x", "", "", ""],
];
const COLUNAS = ["Admin", "Supervisor", "Atendente", "Garçom"];
const DESCONTO_D08 = { Admin: null, Supervisor: 20, Atendente: 5, "Garçom": 0 };
const EXCLUSIVAS = ["equipe.gerenciar", "assinatura.gerenciar", "conta.credenciais", "conta.excluir"];

test("catálogo: 28 editáveis, 4 exclusivas do Admin, 32 no total e sem repetição", () => {
  assert.deepEqual(P.EDITAVEIS, TABELA_D25.map((l) => l[0]));
  assert.deepEqual([...P.EXCLUSIVAS_ADMIN].sort(), [...EXCLUSIVAS].sort());
  assert.equal(P.CATALOGO.length, 32);
  assert.equal(new Set(P.CATALOGO).size, 32);
  assert.deepEqual([...P.CATALOGO].sort(), [...P.EDITAVEIS, ...EXCLUSIVAS].sort());
  assert.ok(!P.CATALOGO.includes("caixa.movimentar"), "caixa.movimentar sai do catálogo (D-29, D-32)");
});

test("PADRAO dos 4 papéis bate célula a célula com a tabela da D-25, com o desconto da D-08", () => {
  assert.deepEqual(Object.keys(P.PADRAO), COLUNAS);
  COLUNAS.forEach((papel, col) => {
    const esperado = TABELA_D25.filter((l) => l[col + 1] === "x").map((l) => l[0]);
    assert.deepEqual(P.PADRAO[papel].permissoes, esperado, "permissões de " + papel);
    assert.equal(P.PADRAO[papel].desconto, DESCONTO_D08[papel], "desconto de " + papel);
    assert.equal(P.PADRAO[papel].admin, papel === "Admin", "admin de " + papel);
  });
});

test("normalizarPermissoes fica só com as editáveis do catálogo, sem repetir", () => {
  assert.deepEqual(P.normalizarPermissoes(["caixa.ver", "equipe.gerenciar", "xpto"]), ["caixa.ver"]);
  // Volta na ordem do catálogo (a da D-25), não na da entrada.
  assert.deepEqual(P.normalizarPermissoes(["caixa.ver", "caixa.ver", " pedidos.ver "]), ["pedidos.ver", "caixa.ver"]);
  assert.deepEqual(P.normalizarPermissoes(null), []);
  assert.deepEqual(P.normalizarPermissoes("caixa.ver"), []);
  assert.deepEqual(P.normalizarPermissoes([1, {}, "conta.excluir"]), []);
});

test("ehPermissao reconhece as 32 do catálogo e recusa o resto", () => {
  P.CATALOGO.forEach((p) => assert.equal(P.ehPermissao(p), true, p));
  ["xpto", "caixa.movimentar", "", null, undefined].forEach((p) => assert.equal(P.ehPermissao(p), false, String(p)));
});

test("toda permissão do catálogo tem rótulo para a tela", () => {
  P.CATALOGO.forEach((p) => assert.ok(typeof P.ROTULOS[p] === "string" && P.ROTULOS[p].length > 0, "sem rótulo: " + p));
});

test("carregado por vm como no navegador, expõe o mesmo catálogo que o require", () => {
  const janela = {};
  const ctx = { window: janela };
  vm.runInNewContext(fs.readFileSync(ARQUIVO, "utf8"), ctx);
  const N = janela.EquipePermissoes;
  assert.ok(N, "window.EquipePermissoes existe");
  assert.deepEqual([...N.CATALOGO], [...P.CATALOGO]);
  assert.equal(N.CATALOGO.length, 32);
  assert.deepEqual(JSON.parse(JSON.stringify(N.PADRAO)), JSON.parse(JSON.stringify(P.PADRAO)));
  assert.deepEqual([...N.normalizarPermissoes(["caixa.ver", "equipe.gerenciar", "xpto"])], ["caixa.ver"]);
});
