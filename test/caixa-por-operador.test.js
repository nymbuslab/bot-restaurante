// Total por pessoa no fechamento do caixa (D-14, D-17): soma o que cada pessoa
// recebeu no turno, pelo ator gravado em cada movimento. Sem Equipe os
// movimentos não têm ator e a lista sai vazia, e o relatório não imprime a seção.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const Relatorio = require("../public/relatorio-caixa");
const caixa = require("../src/caixa");

function dadosBase(extra) {
  return Object.assign({
    restaurante: "Meu Restaurante",
    abertoEm: "2026-06-20T17:02:00.000Z",
    fechadoEm: "2026-06-20T22:15:00.000Z",
    formaDinheiro: "Dinheiro",
    formas: ["Pix"],
    recebidoPorForma: { Dinheiro: 50 },
    fundoTroco: 0, suprimentos: 0, sangrias: 0,
    contadoDinheiro: 50,
    eletronicoPorForma: {},
  }, extra);
}

test("relatório com porOperador imprime a seção e a linha 'Ana R$ 50,00'", () => {
  const txt = Relatorio.montarRelatorioFechamento(dadosBase({ porOperador: [{ nome: "Ana", total: 50 }] }));
  assert.match(txt, /RECEBIDO POR PESSOA/);
  assert.match(txt, /^Ana +R\$ 50,00$/m);
});

test("sem porOperador (Equipe desligada) o relatório não imprime a seção", () => {
  assert.doesNotMatch(Relatorio.montarRelatorioFechamento(dadosBase({ porOperador: [] })), /RECEBIDO POR PESSOA/);
  assert.doesNotMatch(Relatorio.montarRelatorioFechamento(dadosBase()), /RECEBIDO POR PESSOA/);
});

test("porOperador soma recebimentos por ator, ignora movimento sem ator e o que não é recebimento", () => {
  const movs = [
    { tipo: "recebimento", valor: "20.00", ator_id: "a", ator_nome: "Ana" },
    { tipo: "recebimento", valor: "30.00", ator_id: "a", ator_nome: "Ana" },
    { tipo: "recebimento_conta", valor: "30.00", ator_id: "b", ator_nome: "Bruno" },
    { tipo: "sangria", valor: "10.00", ator_id: "b", ator_nome: "Bruno" },
    { tipo: "venda_prazo", valor: "15.00", ator_id: "a", ator_nome: "Ana" },
    { tipo: "recebimento", valor: "99.00", ator_id: null, ator_nome: null },
  ];
  assert.deepEqual(caixa.porOperador(movs), [
    { id: "a", nome: "Ana", total: 50 },
    { id: "b", nome: "Bruno", total: 30 },
  ]);
  assert.deepEqual(caixa.porOperador([{ tipo: "recebimento", valor: 10, ator_id: null }]), []);
});

test("porOperador soma em centavos, sem ruído de float", () => {
  const movs = [0.1, 0.2].map((v) => ({ tipo: "recebimento", valor: v, ator_id: "a", ator_nome: "Ana" }));
  assert.equal(caixa.porOperador(movs)[0].total, 0.3);
});

// B-01 (decisão do dono, 2026-12-17): o cancelamento e o estorno descontam de
// quem RECEBEU a venda, para a soma das pessoas bater com o total de vendas.
test("porOperador desconta cancelamento e estorno de quem recebeu, não de quem cancelou", () => {
  const movs = [
    { tipo: "recebimento", valor: "3.00", forma_pagamento: "Pix", pedido_id: 39, ator_id: "c", ator_nome: "Carla" },
    { tipo: "recebimento", valor: "3.00", forma_pagamento: "Dinheiro", pedido_id: 40, ator_id: "c", ator_nome: "Carla" },
    { tipo: "recebimento", valor: "10.00", forma_pagamento: "Pix", pedido_id: 41, ator_id: "a", ator_nome: "Ana" },
    { tipo: "cancelamento", valor: "3.00", forma_pagamento: "Pix", pedido_id: 39, ator_id: "b", ator_nome: "Bruno" },
    { tipo: "estorno", valor: "4.00", forma_pagamento: "Pix", pedido_id: 41, ator_id: "b", ator_nome: "Bruno" },
  ];
  assert.deepEqual(caixa.porOperador(movs), [
    { id: "a", nome: "Ana", total: 6 },
    { id: "c", nome: "Carla", total: 3 },
  ]);
});

test("porOperador desconta estorno de conta de quem recebeu a conta", () => {
  const movs = [
    { tipo: "recebimento_conta", valor: "20.00", forma_pagamento: "Pix", descricao: "Recebimento de conta #7", ator_id: "a", ator_nome: "Ana" },
    { tipo: "estorno_conta", valor: "20.00", forma_pagamento: "Pix", descricao: "Estorno de conta #7", ator_id: "b", ator_nome: "Bruno" },
  ];
  assert.deepEqual(caixa.porOperador(movs), [{ id: "a", nome: "Ana", total: 0 }]);
});

test("porOperador ignora dedução sem recebimento correspondente neste caixa", () => {
  const movs = [
    { tipo: "recebimento", valor: "5.00", forma_pagamento: "Pix", pedido_id: 1, ator_id: "a", ator_nome: "Ana" },
    { tipo: "cancelamento", valor: "5.00", forma_pagamento: "Pix", pedido_id: 99, ator_id: "b", ator_nome: "Bruno" },
  ];
  assert.deepEqual(caixa.porOperador(movs), [{ id: "a", nome: "Ana", total: 5 }]);
});

// P-07: o fechamento diz quem abriu e quem está fechando quando são pessoas diferentes.
test("textoOperadores junta quem abriu e quem fechou só quando são pessoas diferentes", () => {
  assert.equal(Relatorio.textoOperadores("Bruno", "Carla"), "Aberto por Bruno, fechado por Carla");
  assert.equal(Relatorio.textoOperadores("Bruno", "Bruno"), "Operador: Bruno");
  assert.equal(Relatorio.textoOperadores("Bruno", ""), "Operador: Bruno");
  assert.equal(Relatorio.textoOperadores("", "Carla"), "Operador: Carla");
  assert.equal(Relatorio.textoOperadores("", ""), "");
});

test("relatório com fechadoPor imprime quem abriu e quem fechou", () => {
  const txt = Relatorio.montarRelatorioFechamento(dadosBase({ operador: "Bruno", fechadoPor: "Carla" }));
  assert.match(txt, /Aberto por Bruno, fechado por Carla/);
  assert.match(Relatorio.montarRelatorioFechamento(dadosBase({ operador: "Bruno" })), /Operador: Bruno/);
});

test("o fechamento passa ao relatório o nome de quem fecha e o modal usa o mesmo texto", () => {
  const fs = require("fs");
  const path = require("path");
  const fonte = fs.readFileSync(path.join(__dirname, "..", "src", "caixa.js"), "utf8");
  assert.match(fonte, /fechadoPor: fechadoPorNome \|\| ""/);
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  // O painel não carrega o relatório impresso: a mesma regra mora no app.js.
  const fn = app.match(/function textoOperadoresCaixa\(abriu, fecha\) \{[\s\S]*?\n\}/);
  assert.ok(fn, "textoOperadoresCaixa existe no app.js");
  const f = new Function(fn[0] + "; return textoOperadoresCaixa;")();
  for (const [a, b] of [["Bruno", "Dora"], ["Bruno", "Bruno"], ["Bruno", ""], ["", "Dora"], ["", ""]]) {
    assert.equal(f(a, b), Relatorio.textoOperadores(a, b).replace(/^Operador: /, ""), a + "/" + b);
  }
  assert.match(app, /const operador = textoOperadoresCaixa\(/);
});
