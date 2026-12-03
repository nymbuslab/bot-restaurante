// Pausa do poller (busca da impressora pela tela): espera o ciclo em curso e nao abre outro.
const test = require("node:test");
const assert = require("node:assert");
const api = require("../main/api");
const config = require("../main/config");
const transporte = require("../main/transporte");
const poller = require("../main/poller");

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

test("pausar espera o ciclo em curso e nenhum ciclo novo roda ate retomar", async () => {
  let ciclos = 0, emCurso = false;
  api.get = async (p) => {
    if (p.startsWith("/api/agente/pendentes")) { ciclos++; emCurso = true; await espera(150); emCurso = false; }
    return { ok: true, status: 200, json: async () => [] };
  };
  config.carregar = () => ({ conexao: "rede", alvo: "10.0.0.2", statusSerial: null });
  transporte.ajustarSerial = async () => null;

  poller.iniciar({});
  try {
  await espera(560); // primeiro ciclo comeca em 500ms
  assert.equal(emCurso, true, "ciclo em curso no momento da pausa");
  await poller.pausar();
  assert.equal(emCurso, false, "pausar so devolve depois do ciclo terminar");
  const antes = ciclos;
  await espera(3500); // passaria do intervalo de 3s
  assert.equal(ciclos, antes, "nenhum ciclo durante a pausa");
  poller.retomar();
  await espera(1300);
  assert.ok(ciclos > antes, "volta a rodar depois de retomar");
  } finally { poller.parar(); }
});
