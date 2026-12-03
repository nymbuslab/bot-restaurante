// Poller x estado da impressora: o que e (e o que NAO e) marcado como impresso.
// Servidor, config e envio sao dubles (mutamos os objetos dos modulos que o poller ja importou).
const test = require("node:test");
const assert = require("node:assert");
const api = require("../main/api");
const config = require("../main/config");
const transporte = require("../main/transporte");
const { ErroImpressora } = require("../main/impressora/status");
const poller = require("../main/poller");

function resposta(corpo, status) {
  return { ok: (status || 200) < 400, status: status || 200, json: async () => corpo };
}

// Monta o cenario: pedidos pendentes, itens da fila e o comportamento do envio.
function cenario(o) {
  const c = Object.assign({ pendentes: [], fila: [], cfg: { conexao: "serial", alvo: "COM6", baud: 115200, statusSerial: true, corte: "parcial", semAcento: false, vias: { cozinha: true, cupom: false }, copias: 1 } }, o);
  c.marcados = []; c.filaMarcada = []; c.envios = 0; c.logs = []; c.status = []; c.salvos = []; c.ajustes = 0;
  api.get = async (p) => {
    if (p.startsWith("/api/agente/pendentes")) return resposta(c.pendentes.filter((x) => !c.marcados.includes(x.numero)));
    if (p.startsWith("/api/agente/fila")) { c.buscouFila = true; return resposta(c.fila.filter((x) => !c.filaMarcada.includes(x.id))); }
    return resposta({});
  };
  api.post = async (p) => {
    const m = p.match(/pedidos\/(\d+)\/impresso/); if (m) c.marcados.push(Number(m[1]));
    const f = p.match(/fila\/(\d+)\/impresso/); if (f) c.filaMarcada.push(Number(f[1]));
    return resposta({});
  };
  config.carregar = () => c.cfg;
  config.salvar = (x) => { c.salvos.push(x); c.cfg = x; return x; };
  transporte.enviar = async () => { c.envios++; return c.enviar(); };
  transporte.ajustarSerial = async (cfg) => { c.ajustes++; return c.ajustar ? c.ajustar(cfg) : null; };
  c.opts = { onLog: (m) => c.logs.push(m), onStatus: (s) => c.status.push(s) };
  c.ciclo = () => poller._umCiclo(c.opts);
  poller._reiniciarEstado();
  return c;
}

const pedido = (n) => ({ numero: n, cliente: "Teste", tipoEntrega: "Balcão", itens: [{ nome: "Item", qtd: 1, preco: 10 }], total: 10, criadoEm: "2026-12-03T12:00:00Z" });
const semPapel = () => { throw new ErroImpressora("sem-papel", "Impressora sem papel. Coloque uma bobina nova."); };
const ultimoStatus = (c) => c.status[c.status.length - 1];

test("sem papel: nada e marcado, o ciclo para no 1o pedido e a fila espera", async () => {
  const c = cenario({ pendentes: [pedido(1), pedido(2)], fila: [{ id: 7, vias: ["X"] }], enviar: semPapel });
  await c.ciclo();
  assert.deepEqual(c.marcados, []);
  assert.deepEqual(c.filaMarcada, []);
  assert.equal(c.envios, 1);
  assert.equal(c.buscouFila, undefined);
  assert.deepEqual(ultimoStatus(c), { tipo: "impressora", estado: "sem-papel", mensagem: "Impressora sem papel. Coloque uma bobina nova.", imprime: false });
});

test("sem papel por varios ciclos: o aviso entra no log uma vez so", async () => {
  const c = cenario({ pendentes: [pedido(1)], enviar: semPapel });
  await c.ciclo(); await c.ciclo(); await c.ciclo();
  assert.equal(c.logs.filter((l) => /Impressão pausada/.test(l)).length, 1);
});

test("papel trocado: os pedidos que esperavam saem e sao marcados", async () => {
  const c = cenario({ pendentes: [pedido(1), pedido(2)], fila: [{ id: 7, vias: ["X"] }], enviar: semPapel });
  await c.ciclo();
  c.enviar = () => ({ estado: "ok", imprime: true, mensagem: "" });
  await c.ciclo();
  assert.deepEqual(c.marcados, [1, 2]);
  assert.deepEqual(c.filaMarcada, [7]);
  assert.ok(c.logs.some((l) => /pronta de novo/.test(l)));
  assert.deepEqual(ultimoStatus(c), { tipo: "ok" });
});

test("impressora desligada (nao responde) segura do mesmo jeito", async () => {
  const c = cenario({ pendentes: [pedido(1)], enviar: () => { throw new ErroImpressora("nao-responde"); } });
  await c.ciclo();
  assert.deepEqual(c.marcados, []);
  assert.equal(ultimoStatus(c).estado, "nao-responde");
});

test("papel acabando: imprime, marca e avisa na faixa", async () => {
  const c = cenario({ pendentes: [pedido(1)], enviar: () => ({ estado: "papel-acabando", imprime: true, mensagem: "Papel acabando. Troque a bobina em breve." }) });
  await c.ciclo();
  assert.deepEqual(c.marcados, [1]);
  assert.equal(ultimoStatus(c).estado, "papel-acabando");
  assert.equal(ultimoStatus(c).imprime, true);
});

test("impressora sem status (envio devolve null): imprime e marca como antes", async () => {
  const c = cenario({ pendentes: [pedido(1)], enviar: () => null });
  await c.ciclo();
  assert.deepEqual(c.marcados, [1]);
  assert.deepEqual(ultimoStatus(c), { tipo: "ok" });
});

test("erro comum (ex.: timeout de rede) nao bloqueia os outros pedidos nem a fila", async () => {
  let n = 0;
  const c = cenario({ pendentes: [pedido(1), pedido(2)], fila: [{ id: 7, vias: ["X"] }], enviar: () => { n++; if (n === 1) throw new Error("timeout"); return null; } });
  await c.ciclo();
  assert.deepEqual(c.marcados, [2]);
  assert.deepEqual(c.filaMarcada, [7]);
});

test("fila: sem papel nao marca o item", async () => {
  const c = cenario({ fila: [{ id: 7, vias: ["X"] }], enviar: semPapel });
  await c.ciclo();
  assert.deepEqual(c.filaMarcada, []);
  assert.equal(ultimoStatus(c).estado, "sem-papel");
});

test("atualizacao da 0.2.x: serial nao verificada ajusta a velocidade uma vez", async () => {
  const c = cenario({ cfg: { conexao: "serial", alvo: "COM6", baud: 9600, statusSerial: null }, ajustar: () => ({ baud: 115200, statusSerial: true }) });
  await c.ciclo();
  assert.equal(c.cfg.baud, 115200);
  assert.equal(c.cfg.statusSerial, true);
  assert.ok(c.logs.some((l) => /ajustada de 9600 para 115200/.test(l)));
  await c.ciclo();
  assert.equal(c.ajustes, 1);
});

test("impressora sem status na verificacao: grava false e nao tenta de novo", async () => {
  const c = cenario({ cfg: { conexao: "serial", alvo: "COM6", baud: 9600, statusSerial: null }, ajustar: () => ({ statusSerial: false }) });
  await c.ciclo(); await c.ciclo();
  assert.equal(c.cfg.statusSerial, false);
  assert.equal(c.cfg.baud, 9600);
  assert.equal(c.ajustes, 1);
});

test("porta ocupada na verificacao: avisa, nao grava e espera antes de tentar de novo", async () => {
  const c = cenario({ cfg: { conexao: "serial", alvo: "COM6", baud: 9600, statusSerial: null }, ajustar: () => { throw new ErroImpressora("porta-ocupada", "A COM6 está sendo usada por outro programa."); } });
  await c.ciclo(); await c.ciclo();
  assert.equal(c.salvos.length, 0);
  assert.equal(c.ajustes, 1);
  assert.equal(ultimoStatus(c).estado, "porta-ocupada");
});

test("rede e serial ja verificada nao disparam a verificacao", async () => {
  const c = cenario({ cfg: { conexao: "rede", alvo: "10.0.0.2", baud: 9600, statusSerial: null } });
  await c.ciclo();
  const d = cenario({});
  await d.ciclo();
  assert.equal(c.ajustes + d.ajustes, 0);
});
