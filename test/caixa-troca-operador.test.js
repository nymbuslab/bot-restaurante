// Troca de operador no caixa (caixa com responsável): a troca conta a gaveta e
// a diferença até ali fica no período de quem saiu. Cenário do protótipo
// (design/canvas/caixa-troca-operador): Dora abre com R$ 50,00, vende R$ 105,00
// em dinheiro e R$ 32,00 no PIX; às 18:30 a Ana conta R$ 150,00 (esperado
// R$ 155,00, falta R$ 5,00) e depois vende R$ 52,00 em dinheiro.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const calc = require("../src/caixa-calc");
const relatorio = require("../public/relatorio-caixa");

const DORA = "11111111-1111-1111-1111-111111111111";
const ANA = "22222222-2222-2222-2222-222222222222";
const caixa = { fundo_troco: 50, aberto_em: "2026-12-17T13:22:00Z", aberto_por_nome: "Dora" };

function cenario() {
  return [
    { id: 1, tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 60, ator_id: DORA, ator_nome: "Dora", criado_em: "2026-12-17T15:00:00Z" },
    { id: 2, tipo: "recebimento", forma_pagamento: "PIX", valor: 32, ator_id: DORA, ator_nome: "Dora", criado_em: "2026-12-17T16:00:00Z" },
    { id: 3, tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 45, ator_id: DORA, ator_nome: "Dora", criado_em: "2026-12-17T20:55:00Z" },
    { id: 4, tipo: "troca_operador", forma_pagamento: "Dinheiro", valor: 150, valor_esperado: 155,
      troca_de_id: DORA, troca_de_nome: "Dora", ator_id: ANA, ator_nome: "Ana",
      autorizado_por_nome: "Bruno", criado_em: "2026-12-17T21:30:00Z" },
    { id: 5, tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 12, ator_id: ANA, ator_nome: "Ana", criado_em: "2026-12-17T21:42:00Z" },
    { id: 6, tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 40, ator_id: ANA, ator_nome: "Ana", criado_em: "2026-12-17T23:00:00Z" },
  ];
}

test("resumoCaixa: a troca ajusta o esperado na gaveta pela diferença contada", () => {
  const r = calc.resumoCaixa(caixa, cenario());
  // 50 + 60 + 45 + 12 + 40 = 207 pelas vendas; a gaveta tinha 5 a menos na troca.
  assert.equal(r.ajusteTrocas, -5);
  assert.equal(r.esperadoEspecie, 202);
  // A troca não é venda: não entra no recebido nem no total.
  assert.equal(r.totalRecebido, 189);
  assert.equal(r.recebidoDinheiro, 157);
  assert.equal(calc.totalEmCaixa(caixa, r), 234);
});

test("resumoCaixa: sem troca, nada muda (sem ajusteTrocas no resumo)", () => {
  const r = calc.resumoCaixa(caixa, cenario().filter((m) => m.tipo !== "troca_operador"));
  assert.equal("ajusteTrocas" in r, false);
  assert.equal(r.esperadoEspecie, 207);
  assert.equal(calc.totalEmCaixa(caixa, r), 239);
});

test("periodoAtual: parte do contado na última troca e soma só o que veio depois", () => {
  const p = calc.periodoAtual(caixa, cenario());
  assert.equal(p.desde, "2026-12-17T21:30:00Z");
  assert.equal(p.de, "Dora");
  assert.equal(p.para, "Ana");
  assert.equal(p.contado, 150);
  assert.equal(p.esperadoNaTroca, 155);
  assert.equal(p.diferencaNaTroca, -5);
  assert.equal(p.dinheiro, 52);
  assert.equal(p.suprimentos, 0);
  assert.equal(p.sangrias, 0);
  // O esperado do período bate com o da gaveta inteira.
  assert.equal(p.esperadoEspecie, calc.resumoCaixa(caixa, cenario()).esperadoEspecie);
});

test("periodoAtual: sem troca devolve null; com duas trocas vale a última", () => {
  assert.equal(calc.periodoAtual(caixa, cenario().filter((m) => m.tipo !== "troca_operador")), null);
  const movs = cenario().concat([
    { id: 7, tipo: "troca_operador", forma_pagamento: "Dinheiro", valor: 203, valor_esperado: 202,
      troca_de_nome: "Ana", ator_nome: "Gil", criado_em: "2026-12-17T23:30:00Z" },
    { id: 8, tipo: "sangria", valor: 3, criado_em: "2026-12-17T23:40:00Z" },
  ]);
  const p = calc.periodoAtual(caixa, movs);
  assert.equal(p.de, "Ana");
  assert.equal(p.para, "Gil");
  assert.equal(p.contado, 203);
  assert.equal(p.sangrias, 3);
  assert.equal(p.esperadoEspecie, 200);
  assert.equal(calc.resumoCaixa(caixa, movs).esperadoEspecie, 200);
});

test("trocasDoCaixa: lista cada troca com esperado, contado, diferença e quem autorizou", () => {
  assert.deepEqual(calc.trocasDoCaixa(cenario()), [{
    quando: "2026-12-17T21:30:00Z", de: "Dora", para: "Ana",
    esperado: 155, contado: 150, diferenca: -5, autorizadoPor: "Bruno",
  }]);
});

test("periodosCaixa: cada responsável com a diferença do seu período", () => {
  const periodos = calc.periodosCaixa({
    abertoEm: caixa.aberto_em, inicial: "Dora", trocas: calc.trocasDoCaixa(cenario()),
    fechadoEm: "2026-12-18T02:10:00Z", diferencaFinal: 0,
  });
  assert.deepEqual(periodos, [
    { nome: "Dora", de: "2026-12-17T13:22:00Z", ate: "2026-12-17T21:30:00Z", diferenca: -5 },
    { nome: "Ana", de: "2026-12-17T21:30:00Z", ate: "2026-12-18T02:10:00Z", diferenca: 0 },
  ]);
  // Sem troca não há período a mostrar.
  assert.deepEqual(calc.periodosCaixa({ abertoEm: caixa.aberto_em, inicial: "Dora", trocas: [], fechadoEm: "x", diferencaFinal: 0 }), []);
  // Caixa aberto sem a Equipe: o primeiro período fica sem responsável.
  assert.equal(calc.periodosCaixa({ abertoEm: "a", inicial: "", trocas: calc.trocasDoCaixa(cenario()), fechadoEm: "b", diferencaFinal: 0 })[0].nome, "Sem responsável");
});

test("relatório: sem troca, sai igual ao de hoje (nenhum bloco novo)", () => {
  const base = {
    restaurante: "Nymbus Teste", abertoEm: caixa.aberto_em, fechadoEm: "2026-12-18T02:10:00Z",
    operador: "Dora", fechadoPor: "Dora", formaDinheiro: "Dinheiro", formas: ["PIX"],
    recebidoPorForma: { Dinheiro: 157, PIX: 32 }, fundoTroco: 50, contadoDinheiro: 207, eletronicoPorForma: { PIX: 32 },
  };
  const semCampos = relatorio.montarRelatorioFechamento(base);
  const comListasVazias = relatorio.montarRelatorioFechamento({ ...base, trocas: [], periodos: [] });
  assert.equal(comListasVazias, semCampos);
  assert.ok(!semCampos.includes("TROCAS DE OPERADOR"));
  assert.ok(!semCampos.includes("PERÍODO"));
});

test("relatório: blocos de troca e de diferença por período, em 48 colunas", () => {
  const trocas = calc.trocasDoCaixa(cenario());
  const texto = relatorio.montarRelatorioFechamento({
    restaurante: "Nymbus Teste", abertoEm: caixa.aberto_em, fechadoEm: "2026-12-18T02:10:00Z",
    operador: "Dora", fechadoPor: "Ana", formaDinheiro: "Dinheiro", formas: ["PIX"],
    recebidoPorForma: { Dinheiro: 157, PIX: 32 }, fundoTroco: 50, contadoDinheiro: 202, eletronicoPorForma: { PIX: 32 },
    trocas,
    periodos: calc.periodosCaixa({ abertoEm: caixa.aberto_em, inicial: "Dora", trocas, fechadoEm: "2026-12-18T02:10:00Z", diferencaFinal: 0 }),
  });
  const linhas = texto.split("\n");
  linhas.forEach((l) => assert.ok(l.length <= 48, "linha com mais de 48 colunas: " + l));
  assert.ok(texto.includes("Aberto por Dora, fechado por Ana"));
  assert.ok(linhas.includes("TROCAS DE OPERADOR"));
  assert.ok(linhas.some((l) => l.startsWith("18:30  Dora -> Ana")));
  assert.ok(linhas.some((l) => /^  Esperado +R\$ 155,00$/.test(l)));
  assert.ok(linhas.some((l) => /^  Contado +R\$ 150,00$/.test(l)));
  assert.ok(linhas.some((l) => /^  Diferença \(Dora\) +- R\$ 5,00$/.test(l)));
  assert.ok(linhas.some((l) => /^  Autorizado por +Bruno$/.test(l)));
  assert.ok(linhas.includes("DIFERENÇA POR PERÍODO"));
  assert.ok(linhas.some((l) => /^Dora +10:22 a 18:30 +- R\$ 5,00$/.test(l)));
  assert.ok(linhas.some((l) => /^Ana +18:30 a 23:10 +R\$ 0,00$/.test(l)));
});
