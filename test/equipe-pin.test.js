// Bloqueio do PIN (D-01): 5 erros seguidos bloqueiam aquela pessoa por 5 minutos.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const PIN = require("../src/equipe-pin");

const agora = new Date("2026-12-16T12:00:00Z");
const cincoMin = new Date(agora.getTime() + 5 * 60 * 1000);

test("a 5ª falha seguida bloqueia por 5 minutos e o acerto zera", () => {
  assert.deepEqual(PIN.avaliarTentativa({ tentativas: 4, bloqueadoAte: null }, false, agora), {
    tentativas: 5,
    bloqueadoAte: cincoMin,
  });
  assert.deepEqual(PIN.avaliarTentativa({ tentativas: 4, bloqueadoAte: null }, true, agora), {
    tentativas: 0,
    bloqueadoAte: null,
  });
  assert.equal(PIN.BLOQUEIO_SEGUNDOS, 300);
  assert.equal(PIN.MAX_TENTATIVAS, 5);
});

test("da 1ª à 4ª falha só conta, sem bloquear", () => {
  let estado = { tentativas: 0, bloqueadoAte: null };
  for (let i = 1; i <= 4; i++) {
    estado = PIN.avaliarTentativa(estado, false, agora);
    assert.deepEqual(estado, { tentativas: i, bloqueadoAte: null });
  }
});

test("com bloqueio vigente, até o PIN certo devolve bloqueado: true e nada muda", () => {
  const bloqueado = { tentativas: 5, bloqueadoAte: cincoMin };
  const umMinDepois = new Date(agora.getTime() + 60 * 1000);
  assert.deepEqual(PIN.avaliarTentativa(bloqueado, true, umMinDepois), {
    tentativas: 5,
    bloqueadoAte: cincoMin,
    bloqueado: true,
  });
  assert.deepEqual(PIN.avaliarTentativa(bloqueado, false, umMinDepois), {
    tentativas: 5,
    bloqueadoAte: cincoMin,
    bloqueado: true,
  });
});

test("bloqueio vencido recomeça a contagem do zero", () => {
  const vencido = { tentativas: 5, bloqueadoAte: agora };
  const depois = new Date(agora.getTime() + 1000);
  assert.deepEqual(PIN.avaliarTentativa(vencido, false, depois), { tentativas: 1, bloqueadoAte: null });
  assert.deepEqual(PIN.avaliarTentativa(vencido, true, depois), { tentativas: 0, bloqueadoAte: null });
});

test("aceita bloqueado_ate vindo do banco como string", () => {
  const r = PIN.avaliarTentativa({ tentativas: 5, bloqueadoAte: cincoMin.toISOString() }, true, agora);
  assert.equal(r.bloqueado, true);
});
