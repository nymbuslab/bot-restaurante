const { test } = require("node:test");
const assert = require("node:assert/strict");
const { montarDashboard, montarLucratividade, resolverPeriodoDashboard, montarDashboardPeriodo } = require("../src/dashboard-calc");

// hojeBR fixo → determinístico (sem Date.now). "Hoje" = 05/07/2026.
const raw = {
  hojeBR: "2026-07-05",
  diario: [
    { dia: "2026-07-05", valor: 100, qtd: 2 }, // hoje
    { dia: "2026-07-04", valor: 50,  qtd: 1 }, // ontem
    { dia: "2026-06-30", valor: 30,  qtd: 1 }, // 5 dias atrás (dentro dos 7)
    { dia: "2026-06-20", valor: 999, qtd: 1 }, // fora dos 30? não: 15 dias — conta na série, não nas janelas curtas
  ],
  mensal: [
    { mes: "2026-07", valor: 180 },
    { mes: "2026-06", valor: 500 },
    { mes: "2025-08", valor: 12 }, // 11 meses atrás (limite inferior)
  ],
  mes: { fat: 180, ativos: 4, cancel: 1, total: 5 },
  canais: [{ canal: "WhatsApp", valor: 120 }, { canal: "Balcão", valor: 60 }],
  pagamentos: [{ forma: "Pix", qtd: 3 }, { forma: "Dinheiro", qtd: 1 }],
  itens: [
    { item_id: "1", descricao: "X-Burguer", qtd: 5, valor: 100 },
    { item_id: "2", descricao: "Coca",      qtd: 3, valor: 30 },
    { item_id: null, descricao: "Item solto", qtd: 1, valor: 5 },
    { item_id: "1", descricao: "X-Burguer", qtd: 2, valor: 40 }, // mescla por descrição
  ],
};
const cardapio = {
  categorias: [
    { nome: "Lanches", itens: [{ id: 1, nome: "X-Burguer" }] },
    { nome: "Bebidas", itens: [{ id: 2, nome: "Coca" }] },
  ],
};

test("série diária: 30 pontos, último é hoje, valores mapeados e gaps zerados", () => {
  const d = montarDashboard(raw, cardapio);
  assert.equal(d.serieDia.length, 30);
  assert.equal(d.serieDia[29].rotulo, "05/07");
  assert.equal(d.serieDia[29].valor, 100);
  assert.equal(d.serieDia[28].rotulo, "04/07");
  assert.equal(d.serieDia[28].valor, 50);
  const d0703 = d.serieDia.find((x) => x.rotulo === "03/07");
  assert.equal(d0703.valor, 0); // dia sem venda → zero
});

test("série mensal: 12 pontos, rótulos abreviados, limite de 11 meses atrás", () => {
  const d = montarDashboard(raw, cardapio);
  assert.equal(d.serieMes.length, 12);
  assert.equal(d.serieMes[11].rotulo, "Jul de 2026");
  assert.equal(d.serieMes[11].valor, 180);
  assert.equal(d.serieMes[10].rotulo, "Jun de 2026");
  assert.equal(d.serieMes[10].valor, 500);
  assert.equal(d.serieMes[0].rotulo, "Ago de 2025");
  assert.equal(d.serieMes[0].valor, 12);
});

test("janelas de venda: hoje / ontem / 7 dias / mês", () => {
  const d = montarDashboard(raw, cardapio);
  assert.equal(d.vendas.hoje, 100);
  assert.equal(d.vendas.ontem, 50);
  assert.equal(d.vendas.sete, 180); // 100 (hoje) + 50 (ontem) + 30 (06/30, dentro dos 7)
  assert.equal(d.vendas.mes, 180);
});

test("legendas de data", () => {
  const d = montarDashboard(raw, cardapio);
  assert.equal(d.labels.hoje, "05/07/2026");
  assert.equal(d.labels.ontem, "04/07/2026");
  assert.equal(d.labels.sete, "29/06 a 05/07");
  assert.equal(d.labels.mes, "Julho de 2026");
});

test("top 10: mescla por descrição e ordena por faturamento", () => {
  const d = montarDashboard(raw, cardapio);
  assert.deepEqual(d.top10, [
    { nome: "X-Burguer", valor: 140 }, // 100 + 40
    { nome: "Coca", valor: 30 },
    { nome: "Item solto", valor: 5 },
  ]);
});

test("ranking de grupos: mapeia item → categoria, item sem categoria vira Outros", () => {
  const d = montarDashboard(raw, cardapio);
  assert.deepEqual(d.ranking, [
    { nome: "Lanches", qtd: 7 }, // X-Burguer 5 + 2
    { nome: "Bebidas", qtd: 3 },
    { nome: "Outros", qtd: 1 },  // item_id null e não bate por nome
  ]);
});

test("visão geral: ticket, taxa de cancelamento, canais % e pagamento %", () => {
  const d = montarDashboard(raw, cardapio);
  assert.equal(d.visao.ticket, 45);      // 180 / 4
  assert.equal(d.visao.taxaCanc, 20);    // 1 / 5
  assert.deepEqual(d.visao.canais, [
    { nome: "WhatsApp", pct: 67 },        // 120/180
    { nome: "Balcão", pct: 33 },          // 60/180
  ]);
  assert.deepEqual(d.visao.pagamento, { nome: "Pix", pct: 75 }); // 3/4
});

test("guardas: entrada vazia não quebra (sem divisão por zero, pagamento null)", () => {
  const d = montarDashboard({}, null);
  assert.equal(d.serieDia.length, 30);
  assert.equal(d.serieMes.length, 12);
  assert.equal(d.vendas.hoje, 0);
  assert.equal(d.vendas.mes, 0);
  assert.equal(d.visao.ticket, 0);
  assert.equal(d.visao.taxaCanc, 0);
  assert.deepEqual(d.visao.canais, []);
  assert.equal(d.visao.pagamento, null);
  assert.deepEqual(d.top10, []);
  assert.deepEqual(d.ranking, []);
});

const agregados = (valores = {}) => ({
  receita_centavos: "0", receita_conhecida_centavos: "0", custo_conhecido_centavos: "0",
  itens_com_custo: "0", itens_sem_custo: "0", pedidos_sem_itens: "0", ...valores,
});

test("lucratividade: receita líquida e custo conhecidos calculam lucro e margem", () => {
  const d = montarLucratividade(agregados({
    receita_centavos: "2999", receita_conhecida_centavos: "2999", custo_conhecido_centavos: "850", itens_com_custo: "3",
  }));
  assert.equal(d.custoTotal, 8.5);
  assert.equal(d.lucroBruto, 21.49);
  assert.equal(d.margemBruta, 71.66);
  assert.equal(d.coberturaCustos, 100);
  assert.equal(d.custoCompleto, true);
});

test("lucratividade: custo incompleto tem resultado conhecido e cobertura pela receita líquida", () => {
  const d = montarLucratividade(agregados({
    receita_centavos: "2999", receita_conhecida_centavos: "2000", custo_conhecido_centavos: "750",
    itens_com_custo: "2", itens_sem_custo: "1",
  }));
  assert.equal(d.vendas, 29.99);
  assert.equal(d.vendasSemCusto, 9.99);
  assert.equal(d.coberturaCustos, 66.69);
  assert.equal(d.custoConhecido, 7.5);
  assert.equal(d.lucroBrutoConhecido, 12.5);
  assert.equal(d.margemBrutaConhecida, 62.5);
  assert.equal(d.custoCompleto, false);
  assert.equal(d.custoTotal, null);
  assert.equal(d.lucroBruto, null);
  assert.equal(d.margemBruta, null);
});

test("lucratividade: vendas sem custo não geram lucro ou custo fictício", () => {
  const d = montarLucratividade(agregados({ receita_centavos: "1000", itens_sem_custo: "1" }));
  assert.equal(d.coberturaCustos, 0);
  assert.equal(d.vendasSemCusto, 10);
  assert.equal(d.custoConhecido, null);
  assert.equal(d.lucroBrutoConhecido, null);
  assert.equal(d.margemBrutaConhecida, null);
});

test("lucratividade: cortesia mantém o custo e prejuízo; período vazio não divide por zero", () => {
  const d = montarLucratividade(agregados({ custo_conhecido_centavos: "350", itens_com_custo: "1" }));
  assert.equal(d.custoTotal, 3.5);
  assert.equal(d.lucroBruto, -3.5);
  assert.equal(d.margemBruta, null);
  assert.equal(d.coberturaCustos, null);
  const vazio = montarLucratividade(agregados());
  assert.equal(vazio.custoTotal, 0);
  assert.equal(vazio.lucroBruto, 0);
  assert.equal(vazio.coberturaCustos, null);
});

test("lucratividade: item grátis sem custo torna o período incompleto mesmo com cobertura de 100%", () => {
  const d = montarLucratividade(agregados({
    receita_centavos: "1000", receita_conhecida_centavos: "1000", custo_conhecido_centavos: "350",
    itens_com_custo: "1", itens_sem_custo: "1",
  }));
  assert.equal(d.coberturaCustos, 100);
  assert.equal(d.custoCompleto, false);
  assert.equal(d.lucroBruto, null);
  assert.equal(d.lucroBrutoConhecido, 6.5);
});

test("períodos do dashboard usam o dia local e comparam até a mesma hora se o dia está em curso", () => {
  const agora = new Date("2026-12-18T02:30:10.123Z");
  const hoje = resolverPeriodoDashboard({ periodo: "hoje" }, agora);
  assert.deepEqual(hoje.atual, {
    desde: "2026-12-17", ate: "2026-12-17", granularidade: "hora", parcial: true,
    inicioLocal: "2026-12-17T00:00:00", fimLocal: "2026-12-17T23:30:10.123",
  });
  assert.equal(hoje.anterior.fimLocal, "2026-12-16T23:30:10.123");
  const ontem = resolverPeriodoDashboard({ periodo: "ontem" }, agora);
  assert.equal(ontem.atual.desde, "2026-12-16");
  assert.equal(ontem.atual.fimLocal, "2026-12-17T00:00:00");
  assert.equal(ontem.atual.parcial, false);
  const sete = resolverPeriodoDashboard({ periodo: "7dias" }, agora);
  assert.equal(sete.atual.desde, "2026-12-11");
  assert.equal(sete.anterior.desde, "2026-12-04");
  const trinta = resolverPeriodoDashboard({}, agora);
  assert.equal(trinta.atual.desde, "2026-11-18");
  assert.equal(resolverPeriodoDashboard({ periodo: "mes" }, agora).atual.desde, "2026-12-01");
});

test("12 meses comparam o ano anterior e ajustam 29 de fevereiro", () => {
  const p = resolverPeriodoDashboard({ periodo: "12meses" }, new Date("2028-02-29T15:00:00Z"));
  assert.equal(p.atual.desde, "2027-03-01");
  assert.equal(p.atual.ate, "2028-02-29");
  assert.equal(p.anterior.desde, "2026-03-01");
  assert.equal(p.anterior.ate, "2027-02-28");
  assert.equal(p.atual.granularidade, "mes");
});

test("datas inválidas, invertidas, futuras ou intervalos excessivos são recusados", () => {
  const agora = new Date("2026-12-18T02:30:00Z");
  for (const [desde, ate] of [["2026-02-30", "2026-03-01"], ["2026-11-01", "2026-10-01"],
    ["2026-12-17", "2026-12-18"], ["2024-01-01", "2026-12-17"], [undefined, "2026-12-17"]]) {
    assert.throws(() => resolverPeriodoDashboard({ periodo: "personalizado", desde, ate }, agora), /datas/);
  }
  assert.throws(() => resolverPeriodoDashboard({ periodo: ["hoje", "ontem"] }, agora), /Período/);
});

test("montagem preenche lacunas e usa denominadores distintos para vendas e recebimentos", () => {
  const raw = {
    totais: { ...agregados({ receita_centavos: 1000, receita_conhecida_centavos: 1000, custo_conhecido_centavos: 350, itens_com_custo: 1 }), pedidos: 1, cancelados: 1 },
    serie: [{ faixa: "2026-12-17T12:00:00", ...agregados({ receita_centavos: 1000, receita_conhecida_centavos: 1000, custo_conhecido_centavos: 350, itens_com_custo: 1 }) }],
    produtos: [{ item_id: 101, descricao: "A", unidades: 2, ...agregados({ receita_centavos: 1000, receita_conhecida_centavos: 1000, custo_conhecido_centavos: 350, itens_com_custo: 1 }) }],
    canais: [{ nome: "Balcão", centavos: 1000 }], pagamentos: [{ nome: "Pix", recebidos: 2000, deducoes: 500 }, { nome: "Dinheiro", recebidos: 1000, deducoes: 0 }],
    horarios: [{ dia: 4, hora: 12, pedidos: 1 }],
  };
  const janela = resolverPeriodoDashboard({ periodo: "hoje" }, new Date("2026-12-17T18:00:00Z")).atual;
  const d = montarDashboardPeriodo(raw, janela, { comCusto: true, comPagamentos: true });
  assert.equal(d.serie.length, 12);
  assert.equal(d.serie[6].vendas, 10);
  assert.equal(d.serie[6].lucratividade.lucroBruto, 6.5);
  assert.equal(d.serie[0].vendas, 0);
  assert.equal(d.indicadores.taxaCancelamento, 50);
  assert.equal(d.pagamentos[0].pct, 66.67);
  assert.equal(d.pagamentos[0].liquido, 15);
  assert.equal(d.horarios[3][6], 1);
  const semPermissao = montarDashboardPeriodo(raw, janela, { comCusto: false, comPagamentos: false });
  assert.doesNotMatch(JSON.stringify(semPermissao), /lucratividade|custo|lucro|margem/i);
  assert.equal(semPermissao.pagamentos, null);
  assert.equal(semPermissao.indicadores.vendas, 10);
});
