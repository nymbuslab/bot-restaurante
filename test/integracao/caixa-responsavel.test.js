// ---------------------------------------------------------------------------
// Caixa com responsável e troca de operador (2026-12-17).
//
// Com a Equipe ligada, só quem está com o caixa movimenta dinheiro nele. Outra
// pessoa assume (troca de operador, contando a gaveta, com o PIN de quem tem
// caixa.assumir) ou fecha o caixa com essa mesma liberação. Comanda e entrega
// sem pagamento seguem livres. Com a Equipe desligada, nada muda.
// Cenário: Ana (Atendente) abre com R$ 50,00 e vende R$ 10,00 em dinheiro;
// Lia (Atendente) assume contando R$ 55,00 (falta R$ 5,00 no período da Ana).
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");
const { lojaOperando, vender, PESSOAS } = require("./ajuda/equipe-loja");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

const PESSOAS_TROCA = PESSOAS.concat([{ nome: "Lia", pin: "555555", papel: "Atendente" }]);

async function lojaDaAna(rotulo) {
  const emp = await lojaOperando(rotulo, { caixa: false, caixaCompartilhado: false, pessoas: PESSOAS_TROCA });
  const abrir = await app.pedir("/api/caixa/abrir", emp.como.Ana({ corpo: { fundoTroco: 50 } }));
  assert.equal(abrir.status, 200, JSON.stringify(abrir.corpo));
  await vender(emp, emp.como.Ana(), { pago: true });
  return emp;
}

const vendaPaga = (opcoes) => app.pedir("/api/pdv/vender", Object.assign({}, opcoes, { corpo: {
  itens: [{ id: 101, qtd: 1 }], tipoEntrega: "Balcão", pagamentos: [{ forma: "Dinheiro", valor: 10 }],
} }));

const caixaNoBanco = async (emp) => (await db.query(
  "select id, responsavel_id, responsavel_nome, diferenca, detalhe_fechamento from public.caixas where empresa_id = $1 order by id desc limit 1",
  [emp.empresaId]
)).rows[0];

test("quem abriu é a responsável; outra pessoa não recebe, não faz sangria nem fecha, mas lança comanda", async () => {
  const emp = await lojaDaAna("cx-resp-recusa");
  const cx = await caixaNoBanco(emp);
  assert.equal(cx.responsavel_id, emp.id.Ana);
  assert.equal(cx.responsavel_nome, "Ana");

  const venda = await app.pedir("/api/pdv/vender", emp.como.Bruno({ corpo: {
    itens: [{ id: 101, qtd: 1 }], tipoEntrega: "Balcão", pagamentos: [{ forma: "Dinheiro", valor: 10 }],
  } }));
  assert.notEqual(venda.status, 200);
  assert.match(venda.corpo.erro, /Este caixa está com Ana/);

  const sangria = await app.pedir("/api/caixa/movimento", emp.como.Bruno({ corpo: { tipo: "sangria", valor: 5 } }));
  assert.notEqual(sangria.status, 200);
  assert.match(sangria.corpo.erro, /Este caixa está com Ana/);

  // Comanda não mexe na gaveta: segue livre para quem não é a responsável.
  const comanda = await vender(emp, emp.como.Lia());
  assert.ok(comanda.id);
  const receber = await app.pedir("/api/caixa/receber/" + comanda.id, emp.como.Lia({ corpo: { pagamentos: [{ forma: "Dinheiro", valor: 10 }] } }));
  assert.notEqual(receber.status, 200);
  assert.match(receber.corpo.erro, /Este caixa está com Ana/);

  const fechar = await app.pedir("/api/caixa/fechar", emp.como.Lia({ corpo: { contado: { Dinheiro: 60 } } }));
  assert.equal(fechar.status, 403, JSON.stringify(fechar.corpo));
  assert.equal(fechar.corpo.codigo, "autorizacao_necessaria");
  assert.equal(fechar.corpo.acao, "fechar_caixa_outro");
  assert.deepEqual(fechar.corpo.alvo, { tipo: "caixa", nome: "Ana" });

  // Nada entrou no caixa por quem não é a responsável.
  const movs = (await db.query("select tipo, ator_nome from public.caixa_movimentos where caixa_id = $1", [cx.id])).rows;
  assert.deepEqual(movs.map((m) => m.ator_nome), ["Ana"]);
});

test("Lia assume com o PIN do Bruno contando a gaveta; a diferença fica com a Ana e o caixa passa a ser da Lia", async () => {
  const emp = await lojaDaAna("cx-resp-troca");

  const semPin = await app.pedir("/api/caixa/assumir", emp.como.Lia({ corpo: { contado: 55 } }));
  assert.equal(semPin.status, 403);
  assert.equal(semPin.corpo.acao, "assumir_caixa");
  assert.deepEqual(semPin.corpo.alvo, { tipo: "caixa", nome: "Ana" });

  // Garçom não tem caixa.assumir: o PIN dele não libera.
  const pinGil = await app.pedir("/api/caixa/assumir", emp.como.Lia({ corpo: { contado: 55, autorizacao: emp.autorizacaoDe("Gil") } }));
  assert.equal(pinGil.status, 403);

  const r = await app.pedir("/api/caixa/assumir", emp.como.Lia({ corpo: { contado: 55, autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.esperado, 60);
  assert.equal(r.corpo.contado, 55);
  assert.equal(r.corpo.diferenca, -5);
  assert.equal(r.corpo.de, "Ana");
  assert.equal(r.corpo.para, "Lia");
  assert.equal(r.corpo.autorizadoPor, "Bruno");

  const cx = await caixaNoBanco(emp);
  assert.equal(cx.responsavel_id, emp.id.Lia);
  const troca = (await db.query(
    "select valor, valor_esperado, troca_de_id, troca_de_nome, ator_nome, autorizado_por_nome from public.caixa_movimentos where caixa_id = $1 and tipo = 'troca_operador'",
    [cx.id]
  )).rows;
  assert.deepEqual(troca.map((t) => ({ ...t, valor: Number(t.valor), valor_esperado: Number(t.valor_esperado) })), [{
    valor: 55, valor_esperado: 60, troca_de_id: emp.id.Ana, troca_de_nome: "Ana", ator_nome: "Lia", autorizado_por_nome: "Bruno",
  }]);

  // Agora a Ana é quem fica de fora, e a Lia recebe direto.
  const ana = await vendaPaga(emp.como.Ana());
  assert.match(ana.corpo.erro || "", /Este caixa está com Lia/);
  await vender(emp, emp.como.Lia(), { pago: true });

  // Assumir de novo o próprio caixa é recusado.
  const deNovo = await app.pedir("/api/caixa/assumir", emp.como.Lia({ corpo: { contado: 65 } }));
  assert.equal(deNovo.status, 409);

  // A gaveta da Lia parte do contado: 55 + 10 = 65, igual ao esperado do caixa.
  const tela = await app.pedir("/api/caixa", emp.como.Lia());
  assert.equal(tela.status, 200);
  assert.equal(tela.corpo.resumo.esperadoEspecie, 65);
  assert.equal(tela.corpo.periodoAtual.esperadoEspecie, 65);
  assert.equal(tela.corpo.periodoAtual.diferencaNaTroca, -5);
  assert.equal(tela.corpo.caixa.responsavel.nome, "Lia");
  assert.equal(tela.corpo.caixa.abertoPorNome, "Ana");
  assert.equal(tela.corpo.trocas.length, 1);
  const linha = tela.corpo.movimentos.find((m) => m.tipo === "troca_operador");
  assert.equal(linha.valorEsperado, 60);
  assert.equal(linha.trocaDeNome, "Ana");

  // Lia fecha contando 65: período dela sem diferença; o dia fecha com - 5.
  const fechar = await app.pedir("/api/caixa/fechar", emp.como.Lia({ corpo: { contado: { Dinheiro: 65 } } }));
  assert.equal(fechar.status, 200, JSON.stringify(fechar.corpo));
  assert.equal(fechar.corpo.diferenca, 0);
  assert.equal(fechar.corpo.diferencaDia, -5);
  assert.match(fechar.corpo.relatorio, /TROCAS DE OPERADOR/);
  assert.match(fechar.corpo.relatorio, /DIFERENÇA POR PERÍODO/);
  assert.match(fechar.corpo.relatorio, /\nAna +\d\d:\d\d a \d\d:\d\d +- R\$ 5,00\n/);
  assert.match(fechar.corpo.relatorio, /\nLia +\d\d:\d\d a \d\d:\d\d +R\$ 0,00\n/);
  const fechado = await caixaNoBanco(emp);
  assert.equal(Number(fechado.diferenca), -5);
  assert.equal(fechado.detalhe_fechamento.esperado.totalEmCaixa, 70);
  assert.equal(fechado.detalhe_fechamento.periodos.length, 2);

  // O histórico compara o contado do dia com o esperado do dia.
  const hist = await app.pedir("/api/caixa/historico", emp.como.Bruno());
  assert.equal(hist.corpo[0].totalEmCaixa, 70);
  assert.equal(hist.corpo[0].diferenca, -5);
});

test("fechar o caixa de outra pessoa: com o PIN do Supervisor fecha e fica o registro de quem era", async () => {
  const emp = await lojaDaAna("cx-resp-fechar-outro");
  const r = await app.pedir("/api/caixa/fechar", emp.como.Lia({ corpo: { contado: { Dinheiro: 60 }, autorizacao: emp.autorizacaoDe("Bruno") } }));
  assert.equal(r.status, 200, JSON.stringify(r.corpo));
  assert.equal(r.corpo.diferenca, 0);
  assert.match(r.corpo.relatorio, /Aberto por Ana, fechado por Lia/);
  const cx = await caixaNoBanco(emp);
  assert.equal(cx.detalhe_fechamento.fechadoNoLugarDe, "Ana");
  assert.equal(cx.detalhe_fechamento.fechamentoAutorizadoPor, "Bruno");
});

test("Supervisor e Admin assumem sem pedir PIN; o mesmo vale para caixa sem responsável", async () => {
  const emp = await lojaDaAna("cx-resp-sup");
  const bruno = await app.pedir("/api/caixa/assumir", emp.como.Bruno({ corpo: { contado: 60 } }));
  assert.equal(bruno.status, 200, JSON.stringify(bruno.corpo));
  assert.equal(bruno.corpo.diferenca, 0);
  assert.equal(bruno.corpo.autorizadoPor, null);
  const dora = await app.pedir("/api/caixa/assumir", emp.como.Dora({ corpo: { contado: 61 } }));
  assert.equal(dora.status, 200, JSON.stringify(dora.corpo));
  assert.equal(dora.corpo.de, "Bruno");
  assert.equal(dora.corpo.diferenca, 1);

  // Caixa aberto pelo dono antes de ligar a Equipe: nasce sem responsável.
  const semDono = await lojaOperando("cx-resp-sem", { caixaCompartilhado: false, pessoas: PESSOAS_TROCA });
  const venda = await vendaPaga(semDono.como.Ana());
  assert.match(venda.corpo.erro || "", /sem responsável/);
  const assumir = await app.pedir("/api/caixa/assumir", semDono.como.Ana({ corpo: { contado: 0, autorizacao: semDono.autorizacaoDe("Bruno") } }));
  assert.equal(assumir.status, 200, JSON.stringify(assumir.corpo));
  assert.equal(assumir.corpo.de, null);
  assert.equal((await vendaPaga(semDono.como.Ana())).status, 200);
});

test("Equipe desligada: o dono movimenta e fecha como antes, sem responsável e sem troca", async () => {
  const emp = await lojaOperando("cx-resp-desligada", { caixa: false, ligada: false });
  assert.equal((await app.pedir("/api/caixa/abrir", emp.dono({ corpo: { fundoTroco: 50, operador: "Maria" } }))).status, 200);
  await vender(emp, emp.dono(), { pago: true });
  assert.equal((await app.pedir("/api/caixa/movimento", emp.dono({ corpo: { tipo: "sangria", valor: 5 } }))).status, 200);
  const assumir = await app.pedir("/api/caixa/assumir", emp.dono({ corpo: { contado: 55 } }));
  assert.equal(assumir.status, 400);
  const tela = await app.pedir("/api/caixa", emp.dono());
  assert.equal(tela.corpo.caixa.responsavel, null);
  assert.equal(tela.corpo.periodoAtual, null);
  const fechar = await app.pedir("/api/caixa/fechar", emp.dono({ corpo: { contado: { Dinheiro: 55 } } }));
  assert.equal(fechar.status, 200, JSON.stringify(fechar.corpo));
  assert.equal(fechar.corpo.diferenca, 0);
  assert.doesNotMatch(fechar.corpo.relatorio, /TROCAS DE OPERADOR/);
});
