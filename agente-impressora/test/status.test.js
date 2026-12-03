const test = require("node:test");
const assert = require("node:assert");
const { respostaValida, interpretar } = require("../main/impressora/status");

test("respostaValida: bytes reais da Daruma DR700 passam", () => {
  assert.equal(respostaValida(0x16), true); // DLE EOT 1, online
  assert.equal(respostaValida(0x1e), true); // DLE EOT 4, papel acabando
  assert.equal(respostaValida(0x12), true); // minimo valido
});

test("respostaValida: lixo de velocidade errada e valores fora de byte sao recusados", () => {
  for (const b of [0x00, 0xff, 0xe0, 0x80, 0x01, 0x10, 0x02, 0x93, 0x9e]) {
    assert.equal(respostaValida(b), false, "0x" + b.toString(16));
  }
  assert.equal(respostaValida(null), false);
  assert.equal(respostaValida(undefined), false);
  assert.equal(respostaValida(256), false);
  assert.equal(respostaValida(-1), false);
  assert.equal(respostaValida(1.5), false);
});

test("interpretar: DR700 do cliente (online, papel acabando) imprime com aviso", () => {
  const s = interpretar({ geral: 0x16, papel: 0x1e });
  assert.equal(s.estado, "papel-acabando");
  assert.equal(s.imprime, true);
  assert.match(s.mensagem, /Papel acabando/);
});

test("interpretar: online e papel ok", () => {
  const s = interpretar({ geral: 0x12, papel: 0x12 });
  assert.equal(s.estado, "ok");
  assert.equal(s.imprime, true);
});

test("interpretar: sem papel pelo sensor de papel segura a impressao", () => {
  const s = interpretar({ geral: 0x12, papel: 0x72 });
  assert.equal(s.estado, "sem-papel");
  assert.equal(s.imprime, false);
});

test("interpretar: offline com tampa aberta", () => {
  const s = interpretar({ geral: 0x1a, offline: 0x16 });
  assert.equal(s.estado, "tampa-aberta");
  assert.equal(s.imprime, false);
});

test("interpretar: offline por fim de papel", () => {
  assert.equal(interpretar({ geral: 0x1a, offline: 0x32 }).estado, "sem-papel");
});

test("interpretar: offline com erro", () => {
  assert.equal(interpretar({ geral: 0x1a, offline: 0x52 }).estado, "erro");
});

test("interpretar: offline sem causa conhecida ou sem resposta da causa", () => {
  assert.equal(interpretar({ geral: 0x1a, offline: 0x12 }).estado, "offline");
  assert.equal(interpretar({ geral: 0x1a }).estado, "offline");
  assert.equal(interpretar({ geral: 0x1a }).imprime, false);
});

test("interpretar: sem resposta ou resposta invalida = nao responde e segura", () => {
  for (const geral of [null, undefined, 0x00, 0xff]) {
    const s = interpretar({ geral });
    assert.equal(s.estado, "nao-responde");
    assert.equal(s.imprime, false);
  }
  assert.equal(interpretar(undefined).estado, "nao-responde");
});

test("interpretar: resposta de papel invalida e ignorada (nao inventa falta de papel)", () => {
  assert.equal(interpretar({ geral: 0x12, papel: 0xff }).estado, "ok");
});
