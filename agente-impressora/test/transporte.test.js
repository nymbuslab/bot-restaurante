// agente-impressora/test/transporte.test.js
const test = require("node:test");
const assert = require("node:assert");
const { parseAlvoRede, validarConfigImpressora } = require("../main/transporte");

test("parseAlvoRede: host:porta", () => {
  assert.deepEqual(parseAlvoRede("192.168.0.50:9100"), { host: "192.168.0.50", porta: 9100 });
});
test("parseAlvoRede: so host usa porta 9100", () => {
  assert.deepEqual(parseAlvoRede("192.168.0.50"), { host: "192.168.0.50", porta: 9100 });
});
test("parseAlvoRede: vazio/invalido -> null", () => {
  assert.equal(parseAlvoRede(""), null);
  assert.equal(parseAlvoRede("  "), null);
});
test("validarConfigImpressora: rede sem host -> erro", () => {
  assert.equal(validarConfigImpressora({ conexao: "rede", alvo: "" }).ok, false);
});
test("validarConfigImpressora: rede com host -> ok", () => {
  assert.equal(validarConfigImpressora({ conexao: "rede", alvo: "10.0.0.2:9100" }).ok, true);
});
test("validarConfigImpressora: serial/usb sem alvo -> erro; com alvo -> ok", () => {
  assert.equal(validarConfigImpressora({ conexao: "serial", alvo: "" }).ok, false);
  assert.equal(validarConfigImpressora({ conexao: "serial", alvo: "COM3" }).ok, true);
  assert.equal(validarConfigImpressora({ conexao: "usb", alvo: "" }).ok, false);
  assert.equal(validarConfigImpressora({ conexao: "usb", alvo: "ELGIN i9" }).ok, true);
});

const serial = require("../main/impressora/serial");
const { ajustarSerial } = require("../main/transporte");

test("ajustarSerial: so roda para serial nao verificada com porta escolhida", async () => {
  let chamadas = 0;
  serial.descobrirVelocidade = async () => { chamadas++; return { baud: 115200 }; };
  assert.equal(await ajustarSerial({ conexao: "rede", alvo: "1.2.3.4", statusSerial: null }), null);
  assert.equal(await ajustarSerial({ conexao: "serial", alvo: "", statusSerial: null }), null);
  assert.equal(await ajustarSerial({ conexao: "serial", alvo: "COM6", statusSerial: true }), null);
  assert.equal(await ajustarSerial({ conexao: "serial", alvo: "COM6", statusSerial: false }), null);
  assert.equal(chamadas, 0);
  assert.deepEqual(await ajustarSerial({ conexao: "serial", alvo: "COM6", baud: 9600, statusSerial: null }), { baud: 115200, statusSerial: true });
});

test("ajustarSerial: impressora sem status vira statusSerial false", async () => {
  serial.descobrirVelocidade = async () => null;
  assert.deepEqual(await ajustarSerial({ conexao: "serial", alvo: "COM6", statusSerial: null }), { statusSerial: false });
});
