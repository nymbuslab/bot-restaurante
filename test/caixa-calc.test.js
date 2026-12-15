const { test } = require("node:test");
const assert = require("node:assert/strict");
const { resumoCaixa, calcularDiferenca, ehDinheiro, totalContagem, esperadoEletronico, totalEmCaixa, esperadoPorForma, contagemPorForma, diferencaPorForma } = require("../src/caixa-calc");

const caixa = { fundo_troco: 100 };
const movs = [
  { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 50 },
  { tipo: "recebimento", forma_pagamento: "dinheiro", valor: 30 }, // case-insensitive
  { tipo: "recebimento", forma_pagamento: "Pix", valor: 20 },
  { tipo: "suprimento", valor: 10 },
  { tipo: "sangria", valor: 25 },
];

test("resumoCaixa: agrega por forma, dinheiro e esperado em espécie", () => {
  const r = resumoCaixa(caixa, movs);
  assert.equal(r.totalRecebido, 100);
  assert.equal(r.recebidoDinheiro, 80);        // 50 + 30
  assert.equal(r.recebidoPorForma["Pix"], 20);
  assert.equal(r.suprimentos, 10);
  assert.equal(r.sangrias, 25);
  // fundo 100 + dinheiro 80 + suprimento 10 − sangria 25 = 165
  assert.equal(r.esperadoEspecie, 165);
});

test("resumoCaixa: caixa sem movimentos = só o fundo", () => {
  const r = resumoCaixa({ fundo_troco: 70 }, []);
  assert.equal(r.totalRecebido, 0);
  assert.equal(r.recebidoDinheiro, 0);
  assert.equal(r.esperadoEspecie, 70);
});

test("calcularDiferenca: sobra/falta/zero", () => {
  assert.equal(calcularDiferenca(165, 170), 5);   // sobra
  assert.equal(calcularDiferenca(165, 160), -5);  // falta
  assert.equal(calcularDiferenca(165, 165), 0);
});

test("ehDinheiro: case-insensitive, ignora espaços", () => {
  assert.equal(ehDinheiro(" Dinheiro "), true);
  assert.equal(ehDinheiro("DINHEIRO"), true);
  assert.equal(ehDinheiro("Pix"), false);
  assert.equal(ehDinheiro(null), false);
});

test("totalContagem: soma cédulas×qtd (centavos→reais), sem erro de float", () => {
  const c = { "10000": 1, "2000": 2, "100": 3, "5": 3 }; // 100 + 40 + 3 + 0,15
  assert.equal(totalContagem(c), 143.15);
});

test("totalContagem: vazio/sem qtd = 0", () => {
  assert.equal(totalContagem({}), 0);
  assert.equal(totalContagem({ "10000": 0 }), 0);
});

test("esperadoEletronico: total recebido menos o que entrou em dinheiro", () => {
  assert.equal(esperadoEletronico({ totalRecebido: 180, recebidoDinheiro: 100 }), 80);
});

test("totalEmCaixa: fundo + suprimento + vendas - sangria - cancelamentos", () => {
  const c = { fundo_troco: 50 };
  const r = { totalRecebido: 180, suprimentos: 20, sangrias: 10, cancelamentos: 30 };
  assert.equal(totalEmCaixa(c, r), 210); // 50 + 180 + 20 - 10 - 30
});

test("resumoCaixa: cancelamento deduz por forma do total e da espécie", () => {
  const movsC = [
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 50 },
    { tipo: "recebimento", forma_pagamento: "Pix", valor: 20 },
    { tipo: "cancelamento", forma_pagamento: "Dinheiro", valor: 50 }, // devolve a venda em dinheiro
  ];
  const r = resumoCaixa({ fundo_troco: 100 }, movsC);
  assert.equal(r.totalRecebido, 70);              // bruto: 50 + 20
  assert.equal(r.cancelamentos, 50);              // cancelado
  assert.equal(r.canceladoDinheiro, 50);
  assert.equal(r.canceladoPorForma["Dinheiro"], 50);
  // espécie: 100 + 50 (dinheiro) + 0 - 0 - 50 (cancelado dinheiro) = 100
  assert.equal(r.esperadoEspecie, 100);
  // total em caixa: 100 + 70 - 50 = 120
  assert.equal(totalEmCaixa({ fundo_troco: 100 }, r), 120);
});

test("resumoCaixa: estorno deduz igual ao cancelamento (recebimento errado)", () => {
  const movsE = [
    { tipo: "recebimento", forma_pagamento: "Pix", valor: 40 },      // recebido na forma errada
    { tipo: "estorno", forma_pagamento: "Pix", valor: 40 },          // estornado (some do líquido)
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 40 }, // recebido de novo, certo
  ];
  const r = resumoCaixa({ fundo_troco: 0 }, movsE);
  assert.equal(r.totalRecebido, 80);                 // bruto: 40 + 40
  assert.equal(r.cancelamentos, 40);                 // estorno entra como dedução
  assert.equal(r.canceladoPorForma["Pix"], 40);
  // total em caixa: 0 + 80 - 40 = 40 (só o recebimento correto em dinheiro)
  assert.equal(totalEmCaixa({ fundo_troco: 0 }, r), 40);
  assert.equal(r.recebidoDinheiro, 40);
});

test("esperadoEletronico: desconta o cancelado eletrônico", () => {
  const r = { totalRecebido: 180, recebidoDinheiro: 100, cancelamentos: 30, canceladoDinheiro: 0 };
  // recebido elet = 80; cancelado elet = 30 → 50
  assert.equal(esperadoEletronico(r), 50);
});

test("esperadoPorForma: dinheiro = espécie inteira, resto = recebido líquido; soma = totalEmCaixa", () => {
  const c = { fundo_troco: 100 };
  const movsF = [
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 50 },
    { tipo: "recebimento", forma_pagamento: "Pix", valor: 20 },
    { tipo: "recebimento", forma_pagamento: "Crédito", valor: 40 },
    { tipo: "cancelamento", forma_pagamento: "Pix", valor: 5 }, // cancela parte do Pix
    { tipo: "suprimento", valor: 10 },
    { tipo: "sangria", valor: 25 },
  ];
  const r = resumoCaixa(c, movsF);
  const formas = ["Dinheiro", "Pix", "Crédito", "Débito"]; // Débito configurado sem movimento
  const esp = esperadoPorForma(r, formas);
  // Dinheiro = espécie: 100 + 50 + 10 - 25 - 0 = 135
  assert.equal(esp["Dinheiro"], 135);
  assert.equal(esp["Pix"], 15);      // 20 - 5
  assert.equal(esp["Crédito"], 40);
  assert.equal(esp["Débito"], 0);    // sem movimento → 0,00
  // soma por forma bate com o total em caixa (invariante)
  const somaForma = formas.reduce((s, f) => s + esp[f], 0);
  assert.equal(somaForma, totalEmCaixa(c, r)); // 100 + 110 + 10 - 25 - 5 = 190
});

// ---------------------------------------------------------------------------
// T-01.02 — contagemPorForma(movimentos): QUANTIDADE de transações tipo
// recebimento por forma (D-01), não só o valor.
// ---------------------------------------------------------------------------

test("T-01.02 contagemPorForma: conta só recebimentos por forma", () => {
  const movs = [
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 50 },
    { tipo: "recebimento", forma_pagamento: "PIX", valor: 20 },
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 30 },
    { tipo: "cancelamento", forma_pagamento: "Dinheiro", valor: 50 }, // ignorado
    { tipo: "suprimento", valor: 10 },                                // ignorado
  ];
  assert.deepEqual(contagemPorForma(movs), { Dinheiro: 2, PIX: 1 });
});

test("T-01.02 contagemPorForma: lista vazia retorna {} e soma bate com o número de recebimentos", () => {
  assert.deepEqual(contagemPorForma([]), {});
  const movs = [
    { tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 1 },
    { tipo: "recebimento", forma_pagamento: "PIX", valor: 2 },
    { tipo: "recebimento", forma_pagamento: "PIX", valor: 3 },
    { tipo: "cancelamento", forma_pagamento: "PIX", valor: 4 },
  ];
  const c = contagemPorForma(movs);
  const soma = Object.values(c).reduce((s, n) => s + n, 0);
  assert.equal(soma, 3, "soma das contagens = número de recebimentos passados");
});

test("T-01.02 contagemPorForma: nunca altera o array de entrada", () => {
  const movs = [{ tipo: "recebimento", forma_pagamento: "Dinheiro", valor: 1 }];
  const copia = JSON.parse(JSON.stringify(movs));
  contagemPorForma(movs);
  assert.deepEqual(movs, copia, "entrada imutável (função pura)");
});

// ---------------------------------------------------------------------------
// T-01.03 — diferencaPorForma(contadoPorForma, esperadoPorForma): sobrou/faltou
// POR FORMA (D-04), apontando qual forma teve problema, não só o total.
// ---------------------------------------------------------------------------

test("T-01.03 diferencaPorForma: contado - esperado por forma", () => {
  assert.deepEqual(
    diferencaPorForma({ Dinheiro: 105 }, { Dinheiro: 100, PIX: 20 }),
    { Dinheiro: 5, PIX: -20 }
  );
});

test("T-01.03 diferencaPorForma: toda forma dos dois lados aparece no resultado", () => {
  const r = diferencaPorForma({ Dinheiro: 105, PIX: 20, Crédito: 40 }, { Dinheiro: 100, PIX: 20, Débito: 50 });
  assert.deepEqual(Object.keys(r).sort(), ["Crédito", "Dinheiro", "Débito", "PIX"]);
  assert.equal(r.Crédito, 40, "forma só no contado = contado - 0");
  assert.equal(r.Débito, -50, "forma só no esperado = 0 - esperado");
  assert.equal(r.PIX, 0);
});

test("T-01.03 diferencaPorForma: vazio nunca lança", () => {
  assert.deepEqual(diferencaPorForma({}, {}), {});
  assert.deepEqual(diferencaPorForma(null, { Dinheiro: 10 }), { Dinheiro: -10 });
  assert.deepEqual(diferencaPorForma({ Dinheiro: 10 }, null), { Dinheiro: 10 });
});


// ---------------------------------------------------------------------------
// A tela do caixa precisa separar dinheiro fisico, vendas e conferencia.
//
// O cabecalho dizia "Total em Caixa" para um valor que inclui PIX/cartao. Na
// operacao real, caixa e dinheiro fisico; PIX/cartao entram na conferencia geral.
// Alem disso, "Vendas por forma" mostrava bruto enquanto o fechamento usava
// liquido. No sabor-d-casa, isso fazia Debito aparecer como R$ 110,00 na tela,
// mas pesar R$ 98,00 no fechamento.
//
// A linha de Cancelamentos/estornos so aparece quando existe deducao no turno,
// para nao poluir o dia normal com um zero que nao diz nada.
// ---------------------------------------------------------------------------

const fsCx = require("fs");
const pathCx = require("path");
const vmCx = require("vm");
const appCx = fsCx.readFileSync(pathCx.join(__dirname, "..", "public", "app.js"), "utf8");

function blocoCaixaAberto() {
  const i = appCx.indexOf("function renderCaixaAberto(");
  assert.ok(i > -1, "renderCaixaAberto não encontrado");
  const fim = appCx.indexOf("\nasync function estornarCaixa", i);
  return appCx.slice(i, fim === -1 ? undefined : fim);
}

// Renderiza a tela de verdade (num contexto isolado) e confere o HTML gerado,
// em vez de procurar texto no código-fonte: assim o teste vale para qualquer
// layout, e quebra se a regra de negócio da tela quebrar.
function renderCaixaAbertoHtml(data) {
  const i = appCx.indexOf("function ehMovimentoReversaoCaixa(");
  const fim = appCx.indexOf("\nasync function estornarCaixa", i);
  assert.ok(i > -1 && fim > i, "trecho do caixa aberto nao encontrado");
  const cont = { innerHTML: "", querySelectorAll: () => [] };
  const acoes = { innerHTML: "" };
  const outro = { addEventListener: () => {} };
  const ctx = {
    ComprovanteCaixa: require("../public/comprovante-caixa"),
    SVG_REIMPRIMIR_CAIXA: "<svg></svg>",
    ehFormaDinheiro: (f) => String(f || "").trim().toLowerCase() === "dinheiro",
    escapar: (t) => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    fmtBRn: (n) => (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    carregarCaixa: () => {}, movimentoCaixa: () => {}, renderFechamentoCaixa: () => {}, verHistoricoCaixa: () => {},
    $: (id) => (id === "caixaConteudo" ? cont : id === "caixaAcoes" ? acoes : outro),
  };
  vmCx.runInNewContext(appCx.slice(i, fim), ctx);
  ctx.renderCaixaAberto(data);
  return cont.innerHTML;
}

// Caso do sabor-d-casa: Débito R$ 110,00 bruto com R$ 12,00 cancelado = R$ 98,00
// líquido. Fundo 100, Dinheiro 50, PIX 30, suprimento 10, sangria 25.
function caixaComCancelamento(extraResumo) {
  return {
    formasPagamento: ["Dinheiro", "PIX", "Débito"],
    caixa: { id: 1, fundoTroco: 100, operador: "Operador", abertoEm: "2026-08-30T12:00:00.000Z" },
    resumo: Object.assign({
      totalRecebido: 190, recebidoDinheiro: 50,
      recebidoPorForma: { Dinheiro: 50, PIX: 30, "Débito": 110 },
      canceladoPorForma: { "Débito": 12 }, canceladoDinheiro: 0,
      suprimentos: 10, sangrias: 25, cancelamentos: 12,
    }, extraResumo || {}),
    movimentos: [],
  };
}
const secao = (html, classe) => {
  const i = html.indexOf(classe);
  assert.ok(i > -1, "bloco " + classe + " nao encontrado");
  const fim = html.indexOf("</section>", i);
  return html.slice(i, fim);
};
const blocoDe = (html, abre, fecha) => {
  const i = html.indexOf(abre);
  assert.ok(i > -1, "bloco " + abre + " nao encontrado");
  return html.slice(i, html.indexOf(fecha, i));
};

test("o total para conferencia soma dinheiro e eletronico, com rotulo que diz isso", () => {
  const html = renderCaixaAbertoHtml(caixaComCancelamento());
  const conf = blocoDe(html, 'class="cx-conferencia"', "</section>");
  // gaveta 100 + 50 + 10 - 25 = 135; eletrônico líquido 30 + 98 = 128; total 263
  assert.match(conf, /PIX e cartão \(líquido\)<\/span><span>\+ R\$ 128,00/);
  assert.match(conf, /Total para conferência<\/b><b>R\$ 263,00/);
  assert.equal((html.match(/Total para conferência/g) || []).length, 1,
    "o total para conferencia aparece uma vez so na tela");
});

test("dinheiro na gaveta tem conta propria, so com dinheiro, sem PIX/cartao misturado", () => {
  const html = renderCaixaAbertoHtml(caixaComCancelamento());
  const gaveta = blocoDe(html, 'class="cx-gaveta"', "</dl>");
  assert.match(gaveta, /Fundo de troco<\/dt><dd>R\$ 100,00/);
  assert.match(gaveta, /Vendas em dinheiro<\/dt><dd>\+ R\$ 50,00/);
  assert.match(gaveta, /Suprimentos<\/dt><dd>\+ R\$ 10,00/);
  assert.match(gaveta, /Sangrias<\/dt><dd class="cx-neg">− R\$ 25,00/);
  assert.match(gaveta, /Dinheiro na gaveta<\/dt><dd>R\$ 135,00/);
  assert.doesNotMatch(gaveta, /PIX|cart[aã]o|Débito/i,
    "a gaveta nao pode incluir recebimento eletronico");
});

test("vendas por forma usam valores liquidos, nao brutos", () => {
  const html = renderCaixaAbertoHtml(caixaComCancelamento());
  const vendas = secao(html, 'class="cx-vendas"');
  assert.match(vendas, /Débito<\/span>[\s\S]*?R\$ 98,00/, "Débito precisa sair liquido (110 - 12)");
  assert.doesNotMatch(vendas, /R\$ 110,00/, "o bruto da forma nao pode aparecer");
  // total do dia = 190 - 12 = 178
  assert.match(vendas, /cx-vendas-total[\s\S]*?R\$ 178,00/);
});

test("Vendas do dia conta a venda A Prazo junto com o valor dela", () => {
  // Caso visto em produção em 2026-12-14: "2 vendas · R$ 21,00", com R$ 3,00 de A Prazo
  // somados no total e fora da contagem.
  const data = {
    formasPagamento: ["Dinheiro", "PIX"],
    caixa: { id: 1, fundoTroco: 0, operador: "Ana", abertoEm: "2026-12-14T12:00:00.000Z" },
    resumo: {
      totalRecebido: 18, recebidoDinheiro: 10,
      recebidoPorForma: { Dinheiro: 10, PIX: 8 },
      canceladoPorForma: {}, canceladoDinheiro: 0, suprimentos: 0, sangrias: 0, cancelamentos: 0,
      vendidoPrazo: 3,
    },
    movimentos: [
      { id: 1, tipo: "recebimento", forma: "Dinheiro", valor: 10, pedidoId: 101 },
      { id: 2, tipo: "recebimento", forma: "PIX", valor: 8, pedidoId: 102 },
      { id: 3, tipo: "venda_prazo", forma: "A Prazo", valor: 3, pedidoId: 103 },
      { id: 4, tipo: "venda_prazo", forma: "A Prazo", valor: 5, pedidoId: 104 },
      { id: 5, tipo: "cancelamento_prazo", forma: "A Prazo", valor: 5, pedidoId: 104 },
    ],
  };
  const vendas = secao(renderCaixaAbertoHtml(data), 'class="cx-vendas"');
  assert.match(vendas, /cx-vendas-total"><span>3 vendas<\/span><strong>R\$ 21,00/,
    "a venda A Prazo valida entra na contagem; a cancelada, nao");
});

test("a linha de cancelamentos so aparece quando ha deducao no turno", () => {
  const comCancel = blocoDe(renderCaixaAbertoHtml(caixaComCancelamento()), 'class="cx-conferencia"', "</section>");
  assert.match(comCancel, /Cancelamentos \(já descontados\)<\/span><span>R\$ 12,00/,
    "sem a linha, as deducoes existem so no extrato, misturadas com o resto");
  const semCancel = renderCaixaAbertoHtml(caixaComCancelamento({
    canceladoPorForma: {}, cancelamentos: 0,
  }));
  assert.doesNotMatch(semCancel, /Cancelamentos/,
    "a linha so aparece quando ha deducao: zero fixo polui o dia normal");
});

function helpersCaixaAberto() {
  const i = appCx.indexOf("function ehMovimentoReversaoCaixa(");
  assert.ok(i > -1, "helpers do extrato visual do caixa nao encontrados");
  const fim = appCx.indexOf("\nfunction renderCaixaAberto", i);
  assert.ok(fim > i, "fim dos helpers do extrato visual do caixa nao encontrado");
  const ctx = {};
  vmCx.runInNewContext(appCx.slice(i, fim) + "\nthis.movimentosCaixaVisiveis = movimentosCaixaVisiveis;", ctx);
  return ctx;
}

test("extrato visual condensa venda e cancelamento do mesmo pedido em uma linha", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { tipo: "cancelamento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, cliente: "Balcao" },
    { tipo: "sangria", valor: 6.99, descricao: "compra couve" },
    { tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, cliente: "Balcao", estornavel: true },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].tipo, "sangria");
  assert.equal(linhas[1].tipo, "recebimento");
  assert.equal(linhas[1].tipoVisual, "venda_cancelada");
  assert.equal(linhas[1].valorVisual, 0);
  assert.equal(linhas[1].valorCanceladoVisual, 23);
  assert.equal(linhas[1].estornavel, false);
});

test("extrato visual prende estorno no recebimento antigo quando pedido foi recebido de novo", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { id: 3, tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, cliente: "Balcao", estornavel: true },
    { id: 2, tipo: "estorno", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, cliente: "Balcao" },
    { id: 1, tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, cliente: "Balcao", estornavel: true },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].tipo, "recebimento");
  assert.equal(linhas[0].id, 3);
  assert.equal(linhas[0].estornavel, true);
  assert.equal(linhas[0].tipoVisual, undefined);
  assert.equal(linhas[1].tipo, "recebimento");
  assert.equal(linhas[1].id, 1);
  assert.equal(linhas[1].tipoVisual, "venda_estornada");
  assert.equal(linhas[1].valorVisual, 0);
  assert.equal(linhas[1].valorCanceladoVisual, 23);
  assert.equal(linhas[1].estornavel, false);
});

test("extrato visual tolera movimento nulo ao ordenar", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { id: 2, tipo: "cancelamento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23 },
    null,
    { id: 1, tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, estornavel: true },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0], null);
  assert.equal(linhas[1].tipoVisual, "venda_cancelada");
  assert.equal(linhas[1].estornavel, false);
});

test("extrato visual usa data quando algum movimento nao tem id valido", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { id: 3, quando: "2026-08-30T12:10:00.000Z", tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, estornavel: true },
    { id: null, quando: "2026-08-30T12:05:00.000Z", tipo: "estorno", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23 },
    { id: 1, quando: "2026-08-30T12:00:00.000Z", tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23, estornavel: true },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].id, 3);
  assert.equal(linhas[0].estornavel, true);
  assert.equal(linhas[1].id, 1);
  assert.equal(linhas[1].tipoVisual, "venda_estornada");
  assert.equal(linhas[1].estornavel, false);
});

test("extrato visual mantem sobra de estorno maior que os recebimentos casados", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { id: 2, tipo: "estorno", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 30 },
    { id: 1, tipo: "recebimento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 20, estornavel: true },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].tipo, "estorno");
  assert.equal(linhas[0].valor, 10);
  assert.equal(linhas[1].tipo, "recebimento");
  assert.equal(linhas[1].tipoVisual, "venda_estornada");
  assert.equal(linhas[1].valorVisual, 0);
  assert.equal(linhas[1].valorCanceladoVisual, 20);
  assert.equal(linhas[1].estornavel, false);
});

test("extrato visual mantem cancelamento sem venda correspondente como linha propria", () => {
  const { movimentosCaixaVisiveis } = helpersCaixaAberto();
  const linhas = movimentosCaixaVisiveis([
    { tipo: "cancelamento", pedidoId: 10, numero: 77, forma: "Dinheiro", valor: 23 },
    { tipo: "recebimento", pedidoId: 11, numero: 78, forma: "PIX", valor: 30 },
  ]);

  assert.equal(linhas.length, 2);
  assert.equal(linhas[0].tipo, "cancelamento");
  assert.equal(linhas[1].tipo, "recebimento");
});
