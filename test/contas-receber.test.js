const { test } = require("node:test");
const assert = require("node:assert/strict");
const { vencimento } = require("../src/contas-receber");
const caixa = require("../src/caixa-calc");
const comprovante = require("../public/comprovante-caixa");

test("vencimento usa dias corridos, corte de três dias e o último dia do mês", () => {
  assert.equal(vencimento("dia_fixo", 10, "2026-12-06"), "2026-12-10");
  assert.equal(vencimento("dia_fixo", 10, "2026-12-07"), "2027-01-10");
  assert.equal(vencimento("dia_fixo", 31, "2028-02-01"), "2028-02-29");
  assert.equal(vencimento("dia_fixo", 31, "2027-02-01"), "2027-02-28");
  assert.equal(vencimento("dias_apos", 15, "2026-12-25"), "2027-01-09");
});

test("caixa inclui baixa e estorno de conta na conferência e separa a promessa de pagamento", () => {
  const r = caixa.resumoCaixa({ fundo_troco: 10 }, [
    { tipo: "recebimento", valor: 30, forma_pagamento: "PIX" },
    { tipo: "venda_prazo", valor: 70, forma_pagamento: "A Prazo" },
    { tipo: "recebimento_conta", valor: 40, forma_pagamento: "Dinheiro" },
    { tipo: "estorno_conta", valor: 10, forma_pagamento: "Dinheiro" },
  ]);
  assert.equal(r.vendidoPrazo, 70);
  assert.equal(r.recebidoContas, 40);
  assert.equal(r.estornadoContas, 10);
  assert.equal(r.esperadoEspecie, 40);
  assert.equal(caixa.totalEmCaixa({ fundo_troco: 10 }, r), 70);
  assert.deepEqual(caixa.esperadoPorForma(r, ["Dinheiro", "PIX"]), { Dinheiro: 40, PIX: 30 });
});

test("comprovante térmico identifica a baixa e respeita as 48 colunas", () => {
  const texto = comprovante.montarRecebimentoConta({
    id: 42, cliente: "NomeMuitoLongoSemEspacos".repeat(8), forma: "PIX",
    criado_em: "2026-12-05T16:00:00Z", valor: 4000, saldo: 3000, estornado: true,
    contas: [{ id: 3, valor: 4000 }],
  }, "Restaurante teste");
  assert.match(texto, /Recebimento #42/);
  assert.match(texto, /Conta #3/);
  assert.match(texto, /ESTORNADO/);
  assert.match(texto, /R\$ 30,00/);
  assert.ok(texto.split("\n").every((linha) => linha.length <= 48));
});
