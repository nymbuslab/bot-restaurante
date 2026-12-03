const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const serial = require("../main/impressora/serial");

// Impressora simulada: responde ao DLE EOT n so na velocidade dela. Em velocidade errada
// devolve `lixo` (lista de bytes, um por consulta, em ordem) ou nada.
function criarImpressora(cfg) {
  const dev = Object.assign({ velocidade: 115200, respostas: { 1: 0x16, 2: 0x12, 4: 0x12 }, lixo: [], ocupada: false, inexistente: false, desligada: false }, cfg);
  dev.recebido = []; // { baud, bytes }
  dev.aberturas = [];
  class PortaFalsa extends EventEmitter {
    constructor(o) { super(); this.baud = o.baudRate; this.path = o.path; }
    static async list() { return [{ path: "COM6", manufacturer: "Daruma" }]; }
    open(cb) {
      if (dev.ocupada) return setImmediate(() => cb(new Error("Opening " + this.path + ": Access denied")));
      if (dev.inexistente) return setImmediate(() => cb(new Error("Opening " + this.path + ": File not found")));
      dev.aberturas.push(this.baud);
      setImmediate(() => cb(null));
    }
    write(buf, cb) {
      const bytes = [...buf];
      dev.recebido.push({ baud: this.baud, bytes });
      setImmediate(() => {
        cb(null);
        if (dev.desligada) return;
        if (bytes.length === 3 && bytes[0] === 0x10 && bytes[1] === 0x04) {
          let resp;
          if (this.baud === dev.velocidade) resp = dev.respostas[bytes[2]];
          else if (dev.lixo.length) resp = dev.lixo.shift();
          if (resp !== undefined && resp !== null) this.emit("data", Buffer.from([resp]));
        }
      });
    }
    drain(cb) { setImmediate(() => cb(null)); }
    close(cb) { setImmediate(() => cb && cb(null)); }
  }
  serial._usarPortaParaTeste(PortaFalsa);
  return dev;
}

const rapido = { esperaMs: 30 };
const impressos = (dev) => dev.recebido.filter((r) => !(r.bytes.length === 3 && r.bytes[0] === 0x10));

test("descobrirVelocidade: DR700 em 115200 e achada de primeira", async () => {
  const dev = criarImpressora({ velocidade: 115200 });
  assert.deepEqual(await serial.descobrirVelocidade("COM6", rapido), { baud: 115200 });
  assert.deepEqual(dev.aberturas, [115200]);
});

test("descobrirVelocidade: impressora em 9600 tambem e achada", async () => {
  criarImpressora({ velocidade: 9600 });
  assert.deepEqual(await serial.descobrirVelocidade("COM6", rapido), { baud: 9600 });
});

test("descobrirVelocidade: lixo que passa pelos bits fixos uma vez nao e aceito", async () => {
  // Em 115200 (errada) o 1o byte de lixo e "valido" por acaso e o 2o e diferente.
  criarImpressora({ velocidade: 38400, lixo: [0x16, 0x00, 0x12, 0x1e] });
  assert.deepEqual(await serial.descobrirVelocidade("COM6", rapido), { baud: 38400 });
});

test("descobrirVelocidade: impressora que nao responde a status devolve null", async () => {
  const dev = criarImpressora({ desligada: true });
  assert.equal(await serial.descobrirVelocidade("COM6", rapido), null);
  assert.deepEqual(dev.aberturas, serial.VELOCIDADES);
});

test("descobrirVelocidade: porta ocupada interrompe com a frase certa", async () => {
  criarImpressora({ ocupada: true });
  await assert.rejects(serial.descobrirVelocidade("COM6", rapido), (e) => e.estado === "porta-ocupada" && /outro programa/.test(e.message));
});

test("descobrirVelocidade: porta inexistente interrompe com a frase certa", async () => {
  criarImpressora({ inexistente: true });
  await assert.rejects(serial.descobrirVelocidade("COM9", rapido), (e) => e.estado === "porta-inexistente" && /COM9/.test(e.message));
});

test("consultar: le geral e papel da DR700 (papel acabando)", async () => {
  criarImpressora({ respostas: { 1: 0x16, 4: 0x1e } });
  const s = await serial.consultar("COM6", 115200, rapido);
  assert.equal(s.estado, "papel-acabando");
});

test("enviar com checarStatus: impressora pronta recebe o job e devolve o status", async () => {
  const dev = criarImpressora({});
  const s = await serial.enviar(Buffer.from("CUPOM"), "COM6", 115200, Object.assign({ checarStatus: true }, rapido));
  assert.equal(s.estado, "ok");
  assert.equal(impressos(dev).length, 1);
  assert.equal(Buffer.from(impressos(dev)[0].bytes).toString(), "CUPOM");
  assert.equal(dev.aberturas.length, 1, "status e envio na mesma abertura da porta");
});

test("enviar com checarStatus: sem papel NAO envia o job", async () => {
  const dev = criarImpressora({ respostas: { 1: 0x12, 4: 0x72 } });
  await assert.rejects(serial.enviar(Buffer.from("CUPOM"), "COM6", 115200, Object.assign({ checarStatus: true }, rapido)), (e) => e.estado === "sem-papel");
  assert.equal(impressos(dev).length, 0);
});

test("enviar com checarStatus: tampa aberta NAO envia o job", async () => {
  const dev = criarImpressora({ respostas: { 1: 0x1a, 2: 0x16, 4: 0x12 } });
  await assert.rejects(serial.enviar(Buffer.from("X"), "COM6", 115200, Object.assign({ checarStatus: true }, rapido)), (e) => e.estado === "tampa-aberta");
  assert.equal(impressos(dev).length, 0);
});

test("enviar com checarStatus: impressora desligada NAO envia o job", async () => {
  const dev = criarImpressora({ desligada: true });
  await assert.rejects(serial.enviar(Buffer.from("X"), "COM6", 115200, Object.assign({ checarStatus: true }, rapido)), (e) => e.estado === "nao-responde");
  assert.equal(impressos(dev).length, 0);
});

test("enviar sem checarStatus: envia como antes, mesmo sem resposta", async () => {
  const dev = criarImpressora({ desligada: true });
  assert.equal(await serial.enviar(Buffer.from("X"), "COM6", 9600, rapido), null);
  assert.equal(impressos(dev).length, 1);
});

test("enviar: porta ocupada vira a frase certa", async () => {
  criarImpressora({ ocupada: true });
  await assert.rejects(serial.enviar(Buffer.from("X"), "COM6", 9600), (e) => e.estado === "porta-ocupada");
});

test("imprimirLinhasDeTeste: uma linha numerada por velocidade, na velocidade certa", async () => {
  const dev = criarImpressora({});
  const vel = await serial.imprimirLinhasDeTeste("COM6");
  assert.deepEqual(vel, serial.VELOCIDADES);
  const linhas = impressos(dev);
  assert.equal(linhas.length, vel.length);
  linhas.forEach((l, i) => {
    assert.equal(l.baud, vel[i]);
    assert.match(Buffer.from(l.bytes).toString("latin1"), new RegExp("Linha " + (i + 1)));
  });
});

test("traduzirErro: erro desconhecido passa adiante sem virar estado", () => {
  const e = serial.traduzirErro(new Error("algo estranho"), "COM6");
  assert.equal(e.estado, undefined);
  assert.equal(e.message, "algo estranho");
});
