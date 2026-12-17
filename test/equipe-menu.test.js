// Rodapé do menu e abas permitidas (T-05.02): lógica pura do equipe-sessao.js
// e a marcação do admin.html.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const S = require("../public/equipe-sessao");
const P = require("../public/equipe-permissoes");

const HTML = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

test("Garçom vê só Pedidos, PDV e Mesas", () => {
  assert.deepEqual(S.abasPermitidas(["pedidos.ver", "pdv.operar", "mesas.operar"]), ["pedidos", "pdv", "mesas"]);
});

test("a aba Clientes abre com clientes.ver ou receber.ver, nunca por configuracoes.editar", () => {
  assert.ok(S.abasPermitidas(["clientes.ver"]).includes("clientes"));
  assert.ok(S.abasPermitidas(["receber.ver"]).includes("clientes"));
  assert.ok(!S.abasPermitidas(["configuracoes.editar"]).includes("clientes"));
});

test("Atendente padrão segue a prancheta: sem Dashboard, Equipe, Configurações nem Assinatura", () => {
  const abas = S.abasPermitidas(P.PADRAO.Atendente.permissoes);
  ["pedidos", "pdv", "mesas", "caixa", "estoque", "clientes"].forEach((a) => assert.ok(abas.includes(a), a));
  ["dashboard", "equipe", "config", "assinatura", "simulador", "cardapio"].forEach((a) => assert.ok(!abas.includes(a), a));
});

test("dono e Admin veem todas as abas do menu", () => {
  const todas = S.ABAS.map((a) => a.aba);
  assert.deepEqual(S.abasPermitidas(["*"]), todas);
  // O Admin identificado recebe do servidor o catálogo inteiro.
  assert.deepEqual(S.abasPermitidas(P.CATALOGO), todas);
  // Supervisor padrão não tem as exclusivas: sem Equipe e sem Assinatura.
  const sup = S.abasPermitidas(P.PADRAO.Supervisor.permissoes);
  assert.ok(!sup.includes("equipe") && !sup.includes("assinatura"));
});

test("toda aba do menu tem regra, e nenhuma regra aponta para permissão fora do catálogo", () => {
  const doMenu = new Set([...HTML.matchAll(/data-aba="([^"]+)"/g)].map((m) => m[1]));
  const comRegra = new Set(S.ABAS.map((a) => a.aba));
  doMenu.forEach((aba) => assert.ok(comRegra.has(aba), "aba sem regra: " + aba));
  S.ABAS.forEach((a) => a.permissoes.forEach((p) => assert.ok(P.CATALOGO.includes(p), p)));
});

test("rodapé do menu: pessoa, papel e Trocar usuário, escondidos por padrão", () => {
  assert.match(HTML, /id="sidebarPessoa"[^>]*hidden/);
  assert.match(HTML, /id="sidebarPessoaNome"/);
  assert.match(HTML, /id="sidebarPessoaPapel"/);
  assert.match(HTML, /id="btnTrocarUsuario"/);
  assert.match(HTML, /<script src="equipe-permissoes\.js" defer><\/script>/);
});

test("app.js não decide a aba Clientes por podeClientes nem por configuracoes.editar", () => {
  assert.ok(!/podeClientes/.test(APP), "podeClientes ainda no app.js");
});
