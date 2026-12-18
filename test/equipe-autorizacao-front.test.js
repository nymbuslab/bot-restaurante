// Modal de autorização na hora (T-05.03): lógica pura do equipe-sessao.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const S = require("../public/equipe-sessao");

function resposta(status, corpo) {
  return { status, ok: status >= 200 && status < 300, clone: () => ({ json: async () => corpo }), json: async () => corpo };
}

test("corpoComAutorizacao junta quem autoriza sem mexer no corpo original", () => {
  const corpo = { motivo: "x" };
  assert.deepEqual(S.corpoComAutorizacao(corpo, { usuarioId: "u1", pin: "123456" }), {
    motivo: "x",
    autorizacao: { usuarioId: "u1", pin: "123456" },
  });
  assert.deepEqual(corpo, { motivo: "x" });
  assert.deepEqual(S.corpoComAutorizacao(undefined, { usuarioId: "u1", pin: "1" }), { autorizacao: { usuarioId: "u1", pin: "1" } });
});

test("classificarAutorizacao separa PIN errado, bloqueio e quem não pode do resultado da ação", () => {
  assert.equal(S.classificarAutorizacao(401, { erro: "PIN incorreto.", tentativas: 1 }), "pin");
  assert.equal(S.classificarAutorizacao(423, { bloqueadoAte: "2026-12-11T00:19:00Z" }), "bloqueio");
  assert.equal(S.classificarAutorizacao(403, { erro: "Essa pessoa não pode autorizar." }), "nao_pode");
  // 401 sem tentativas é token vencido, não PIN: segue para o api() renovar.
  assert.equal(S.classificarAutorizacao(401, { erro: "Não autorizado" }), "final");
  assert.equal(S.classificarAutorizacao(200, { ok: true }), "final");
  assert.equal(S.classificarAutorizacao(400, { erro: "Motivo obrigatório." }), "final");
});

test("textoAcao descreve a ação do 403, com o percentual do desconto", () => {
  assert.equal(S.textoAcao({ acao: "cancelar" }), "Cancelar");
  assert.equal(S.textoAcao({ acao: "desconto", pct: 15 }), "Desconto de 15%");
  assert.equal(S.textoAcao({ acao: "sangria" }), "Sangria do caixa");
  assert.equal(S.textoAcao({ acao: "inexistente" }), "Ação que pede autorização");
});

test("PIN errado mantém o modal, e o PIN não fica guardado depois do envio", async () => {
  const enviados = [];
  const s = S.criarAutorizacao(async (aut) => {
    enviados.push(aut);
    return enviados.length === 1
      ? resposta(401, { erro: "PIN incorreto.", tentativas: 1 })
      : resposta(200, { ok: true });
  });
  s.escolher("u-bruno");
  s.digitar("12a3456");
  assert.equal(s.pin, "123456");
  const primeiro = await s.enviar();
  assert.equal(primeiro.tipo, "pin");
  assert.equal(s.pin, "");
  assert.ok(!JSON.stringify(s).includes("123456"), "o PIN ficou no estado");
  s.digitar("654321");
  const segundo = await s.enviar();
  assert.equal(segundo.tipo, "final");
  assert.equal(segundo.resposta.status, 200);
  assert.equal(s.pin, "");
  assert.deepEqual(enviados, [{ usuarioId: "u-bruno", pin: "123456" }, { usuarioId: "u-bruno", pin: "654321" }]);
});

test("sem pessoa escolhida ou com PIN incompleto, nada é enviado", async () => {
  let enviou = 0;
  const s = S.criarAutorizacao(async () => { enviou++; return resposta(200, {}); });
  s.digitar("123456");
  assert.equal((await s.enviar()).tipo, "incompleto");
  s.escolher("u1");
  s.digitar("123");
  assert.equal((await s.enviar()).tipo, "incompleto");
  assert.equal(enviou, 0);
});

test("comAutorizacao: 403 autorizacao_necessaria abre o modal e devolve a resposta do reenvio", async () => {
  const corpos = [];
  const enviar = async (c) => {
    corpos.push(c);
    return corpos.length === 1 ? resposta(403, { codigo: "autorizacao_necessaria", acao: "cancelar" }) : resposta(200, { ok: true });
  };
  let info = null;
  const pedir = async (i, tentar) => { info = i; return tentar({ usuarioId: "u1", pin: "111111" }); };
  const r = await S.comAutorizacao(enviar, { motivo: "x" }, pedir);
  assert.equal(r.status, 200);
  assert.equal(info.acao, "cancelar");
  assert.deepEqual(corpos[1], { motivo: "x", autorizacao: { usuarioId: "u1", pin: "111111" } });
});

test("comAutorizacao: Esc devolve 'nada foi enviado' sem reenviar, e 403 comum passa direto", async () => {
  let envios = 0;
  const enviar = async () => { envios++; return resposta(403, { codigo: "autorizacao_necessaria", acao: "sangria" }); };
  const r = await S.comAutorizacao(enviar, {}, async () => null);
  assert.equal(envios, 1);
  assert.equal(r.status, 403);
  const corpo = await r.json();
  assert.equal(corpo.codigo, "autorizacao_cancelada");
  assert.match(corpo.erro, /Nada foi enviado/);

  let pediu = 0;
  const comum = await S.comAutorizacao(async () => resposta(403, { erro: "Sem permissão." }), {}, async () => { pediu++; });
  assert.equal(comum.status, 403);
  assert.equal(pediu, 0);
});

// P-08: o modal diz o que está sendo autorizado quando o servidor manda o alvo.
test("textoAcao inclui o pedido quando o 403 traz o alvo", () => {
  assert.equal(S.textoAcao({ acao: "cancelar", alvo: { tipo: "pedido", numero: 39 } }), "Cancelar pedido #39");
  assert.equal(S.textoAcao({ acao: "cancelar", alvo: { tipo: "item", numero: 39 } }), "Cancelar item do pedido #39");
  assert.equal(S.textoAcao({ acao: "estornar", alvo: { tipo: "pedido", numero: 40 } }), "Estornar recebimento do pedido #40");
  assert.equal(S.textoAcao({ acao: "cancelar", alvo: { tipo: "pedido" } }), "Cancelar");
  assert.equal(S.textoAcao({ acao: "cancelar", alvo: null }), "Cancelar");
});

// P-04: a lista "Quem autoriza" pede ao servidor só quem pode liberar a ação.
test("urlAutorizadores leva a ação e o percentual do desconto", () => {
  assert.equal(S.urlAutorizadores({ acao: "cancelar" }), "/api/equipe/pessoas?acao=cancelar");
  assert.equal(S.urlAutorizadores({ acao: "desconto", pct: 15 }), "/api/equipe/pessoas?acao=desconto&pct=15");
  assert.equal(S.urlAutorizadores({}), "/api/equipe/pessoas");
});

test("textoAcao do caixa de outra pessoa traz o nome de quem está com ele", () => {
  assert.equal(S.textoAcao({ acao: "assumir_caixa", alvo: { tipo: "caixa", nome: "Dora" } }), "Assumir o caixa de Dora");
  assert.equal(S.textoAcao({ acao: "fechar_caixa_outro", alvo: { tipo: "caixa", nome: "Dora" } }), "Fechar o caixa de Dora");
  // Caixa sem responsável: o alvo vem sem nome e o texto fica genérico.
  assert.equal(S.textoAcao({ acao: "assumir_caixa", alvo: { tipo: "caixa", nome: "" } }), "Assumir o caixa");
  assert.equal(S.textoAcao({ acao: "fechar_caixa_outro" }), "Fechar o caixa de outra pessoa");
});
