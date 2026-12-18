// Mapa rota → permissão da D-32, conferido na fonte. Lê src/servidor.js e o
// front como TEXTO; o comportamento por HTTP fica na bateria de integração
// (test/integracao/equipe-rotas-permissao.test.js).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const P = require("../public/equipe-permissoes");

const ler = (rel) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const servidor = ler("src/servidor.js");
const app = ler("public/app.js");
const receber = ler("public/contas-receber.js");

// Permissões declaradas na linha da rota: do app.<metodo>( até o handler.
function permissoesDaRota(metodo, rota) {
  const marcador = 'app.' + metodo + '("' + rota + '"';
  const i = servidor.indexOf(marcador);
  assert.ok(i > -1, "rota não encontrada: " + metodo.toUpperCase() + " " + rota);
  assert.equal(servidor.indexOf(marcador, i + 1), -1, "rota repetida: " + rota);
  const resto = servidor.slice(i);
  const fim = resto.search(/async \(req|rotaReceber\(|\(req, res\) =>/);
  const cabeca = resto.slice(0, fim);
  // exigePermissaoOuAutorizacao conta como a mesma permissão: muda só que a ação
  // sensível aceita o PIN de quem pode liberar (D-26).
  return [...cabeca.matchAll(/exigePermissao(?:OuAutorizacao)?\("([^"]+)"[,)]/g)].map((m) => m[1]);
}

const MAPA = [
  ["get", "/api/receber", ["receber.ver"]],
  ["get", "/api/receber/status", ["receber.ver"]],
  ["get", "/api/receber/clientes", ["receber.ver"]],
  ["get", "/api/receber/clientes/:id", ["receber.ver"]],
  ["get", "/api/receber/clientes/:id/credito", ["receber.ver"]],
  ["get", "/api/receber/baixas/:id", ["receber.ver"]],
  ["get", "/api/receber/avulsas/clientes", ["receber.ver"]],
  ["get", "/api/receber/avulsas/pedido/:numero", ["receber.ver"]],
  ["post", "/api/receber/baixas", ["receber.receber"]],
  ["post", "/api/receber/baixas/:id/imprimir", ["receber.receber"]],
  ["post", "/api/receber/avulsas", ["receber.receber"]],
  ["post", "/api/receber/avulsas/pedidos/:id", ["receber.receber"]],
  ["post", "/api/receber/baixas/:id/estornar", ["receber.estornar"]],
  ["patch", "/api/receber/titulos/:id", ["receber.estornar"]],
  ["post", "/api/receber/titulos/:id/cancelar", ["receber.estornar"]],
  ["post", "/api/mesas/:id/pagar", ["mesas.operar", "caixa.receber"]],
  ["post", "/api/mesas/:id/receber-parcial", ["mesas.operar", "caixa.receber"]],
  ["patch", "/api/pedidos/:id/pagamento", ["pedidos.editar", "caixa.receber"]],
  ["get", "/api/caixa", ["caixa.ver"]],
  ["post", "/api/caixa/movimento/:id/reimprimir", ["caixa.ver"]],
  ["post", "/api/caixa/receber/:pedidoId", ["caixa.receber"]],
  ["post", "/api/caixa/movimento", ["caixa.sangria"]],
  ["post", "/api/caixa/estornar/:pedidoId", ["caixa.estornar"]],
  ["get", "/api/caixa/historico", ["relatorios.ver"]],
  ["get", "/api/caixa/:id", ["relatorios.ver"]],
  ["get", "/api/dashboard", ["dashboard.ver"]],
  ["get", "/api/clientes", ["clientes.ver"]],
  ["get", "/api/clientes/:id", ["clientes.ver"]],
  ["post", "/api/clientes", ["clientes.editar"]],
  ["put", "/api/clientes/:id", ["clientes.editar"]],
  ["delete", "/api/clientes/:id", ["clientes.editar"]],
  ["put", "/api/config", ["configuracoes.editar"]],
  ["post", "/api/bot/conectar", ["configuracoes.editar"]],
  ["post", "/api/bot/desconectar", ["configuracoes.editar"]],
  ["post", "/api/bot/resetar", ["configuracoes.editar"]],
  ["post", "/api/simulador/mensagem", ["configuracoes.editar"]],
  ["post", "/api/simulador/reset", ["configuracoes.editar"]],
  ["get", "/api/status", []],
  ["get", "/api/config", []],
  ["get", "/api/cardapio", []],
  ["get", "/api/cardapio/link", []],
  ["get", "/api/cardapio/item/:id/vendas", []],
];

test("cada rota da D-32 tem exatamente as permissões da tabela", () => {
  for (const [metodo, rota, esperado] of MAPA) {
    assert.deepEqual(permissoesDaRota(metodo, rota), esperado, metodo.toUpperCase() + " " + rota);
  }
});

test("toda permissão usada no servidor e no front existe no catálogo", () => {
  const usadas = new Set();
  for (const fonte of [servidor, app, receber]) {
    for (const m of fonte.matchAll(/(?:exigePermissao|painelPode)\("([^"]+)"\)|atorPode\(req, "([^"]+)"\)/g)) usadas.add(m[1] || m[2]);
  }
  assert.ok(usadas.size > 10);
  for (const p of usadas) assert.ok(P.ehPermissao(p), "fora do catálogo: " + p);
});

test("nenhuma checagem usa caixa.movimentar", () => {
  for (const [nome, fonte] of [["servidor.js", servidor], ["app.js", app], ["contas-receber.js", receber]]) {
    assert.equal(fonte.includes("caixa.movimentar"), false, nome);
  }
});

test("permissões da comanda: receber com caixa.receber e cancelar com pedidos.cancelar ou pdv.operar na Equipe ligada (D-44)", () => {
  const i = servidor.indexOf("async function estadoOperacionalComandas");
  const corpo = servidor.slice(i, servidor.indexOf("\n}\n", i));
  assert.match(corpo, /receber: atorPode\(req, "caixa\.receber"\)/);
  assert.match(corpo, /cancelar: atorPode\(req, "pedidos\.cancelar"\) \|\| \(req\.equipeLigada && atorPode\(req, "pdv\.operar"\)\)/);
});

test("front: vincular pagamento pede pedidos.editar e caixa.receber; Clientes abre com clientes.ver ou receber.ver", () => {
  assert.match(app, /painelPode\("pedidos\.editar"\) && painelPode\("caixa\.receber"\)/);
  assert.match(receber, /painelPode\("pedidos\.editar"\) && painelPode\("caixa\.receber"\)/);
  // A aba Clientes segue a regra única do menu (T-05.02): clientes.ver ou receber.ver.
  const clientes = require("../public/equipe-sessao").ABAS.find((a) => a.aba === "clientes");
  assert.deepEqual(clientes.permissoes, ["clientes.ver", "receber.ver"]);
  assert.ok((app.match(/painelVeAba\("clientes"\)/g) || []).length >= 3, "o app.js decide Clientes pela regra do menu");
  assert.match(receber, /receberEditarCliente"\)\.hidden = !detalhe \|\| !painelPode\("clientes\.editar"\)/);
  assert.equal((receber.match(/podeClientes\(\) \? botao/g) || []).length, 0, "estornar e editar conta usam receber.estornar");
});
