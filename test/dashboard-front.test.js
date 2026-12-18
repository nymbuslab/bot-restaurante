const { test } = require("node:test");
const assert = require("node:assert/strict");
const Dashboard = require("../public/dashboard");

test("dashboard usa a API de indicadores com os filtros e a ordenação escolhidos", () => {
  assert.equal(Dashboard.chaveRequisicao("30dias", {}, null), "/api/dashboard/indicadores?periodo=30dias");
  assert.equal(Dashboard.chaveRequisicao("personalizado", { desde: "2026-12-01", ate: "2026-12-18" }, "margem"),
    "/api/dashboard/indicadores?periodo=personalizado&desde=2026-12-01&ate=2026-12-18&ordenar=margem");
});

test("período personalizado valida datas reais, limites e início/fim", () => {
  const hoje = "2026-12-18";
  assert.equal(Dashboard.intervaloValido("2026-12-01", hoje, hoje), true);
  assert.equal(Dashboard.intervaloValido(hoje, hoje, hoje), true);
  for (const [inicio, fim] of [["2026-02-30", hoje], ["2026-12-19", "2026-12-19"], [hoje, "2026-12-17"], ["2024-01-01", hoje], ["", hoje]]) {
    assert.equal(Dashboard.intervaloValido(inicio, fim, hoje), false);
  }
});

test("custo desconhecido e acesso restrito permanecem nulos e zero conhecido permanece zero", () => {
  const p = { vendas: 20, lucratividade: { custoTotal: null, lucroBruto: null, margemBruta: null } };
  assert.equal(Dashboard.valorSerie(p, "vendas"), 20);
  assert.equal(Dashboard.valorSerie(p, "custoTotal"), null);
  assert.equal(Dashboard.valorSerie({ vendas: 20 }, "lucroBruto"), null);
  assert.equal(Dashboard.valorSerie({ vendas: 0, lucratividade: { lucroBruto: 0 } }, "lucroBruto"), 0);
  assert.equal(Dashboard.valorSerie({ vendas: 0, lucratividade: { lucroBruto: -4 } }, "lucroBruto"), -4);
});

test("variação preserva o sinal, margem em pontos percentuais e bases desconhecidas", () => {
  assert.equal(Dashboard.variacao(120, 100), 20);
  assert.equal(Dashboard.variacao(-5, -10), 50);
  assert.equal(Dashboard.variacao(2, 0), null);
  assert.equal(Dashboard.variacao(null, 20), null);
  assert.equal(Dashboard.variacao(30, 20, true), 10);
});

test("escala do gráfico inclui zero, prejuízo e lacunas sem divisão por zero", () => {
  const e = Dashboard.escalaGrafico([120, null, -30, 0]);
  assert.ok(e.inferior <= -30 && e.superior >= 120 && e.passo > 0);
  const vazio = Dashboard.escalaGrafico([null, 0]);
  assert.ok(vazio.superior > vazio.inferior && vazio.passo > 0);
});
