const { test } = require("node:test");
const assert = require("node:assert/strict");
const { publicar } = require("../scripts/deploy-fly");

const maquina = { state: "started", region: "gru" };

test("deploy é bloqueado antes de publicar se houver mais de uma máquina", async () => {
  const chamadas = [];
  await assert.rejects(publicar({ rodar: (args) => {
    chamadas.push(args[0]);
    return JSON.stringify([maquina, { ...maquina, state: "stopped" }]);
  } }), /Encontradas: 2/);
  assert.deepEqual(chamadas, ["machine"]);
});

test("deploy usa --ha=false e confere frota e saúde depois da publicação", async () => {
  const chamadas = [];
  await publicar({
    rodar: (args) => {
      chamadas.push(args[0]);
      if (args[0] === "deploy") assert.ok(args.includes("--ha=false"));
      return JSON.stringify([maquina]);
    },
    consultar: async () => { chamadas.push("health"); return { ok: true }; },
  });
  assert.deepEqual(chamadas, ["machine", "deploy", "machine", "health"]);
});
