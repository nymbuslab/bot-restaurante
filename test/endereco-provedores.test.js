const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.GEOAPIFY_API_KEY = "teste-local";
const db = require("../src/db");
const { buscarCep } = require("../src/cep");
const { geocodificar } = require("../src/frete");

for (const { nome, consultar, endereco, host } of [
  { nome: "ViaCEP", consultar: buscarCep, endereco: "01001000", host: "viacep.com.br" },
  { nome: "Geoapify", consultar: geocodificar, endereco: "Praça da Sé 1, São Paulo", host: "api.geoapify.com" },
]) {
  test(`${nome}: o prazo aborta a consulta e a falha não entra no cache`, async (t) => {
    const query = t.mock.method(db, "query", async () => ({ rows: [] }));
    const controlador = new AbortController();
    const timeout = t.mock.method(AbortSignal, "timeout", () => controlador.signal);
    const fetch = t.mock.method(globalThis, "fetch", async (url, { signal } = {}) => {
      assert.equal(new URL(url).hostname, host);
      assert.equal(signal, controlador.signal);
      controlador.abort(new DOMException("Tempo limite", "TimeoutError"));
      signal.throwIfAborted();
    });

    assert.equal(await consultar(endereco), null);
    assert.equal(fetch.mock.callCount(), 1);
    assert.deepEqual(timeout.mock.calls[0]?.arguments, [3000]);
    assert.equal(controlador.signal.aborted, true);
    assert.equal(query.mock.callCount(), 1);
    assert.match(query.mock.calls[0].arguments[0], /^SELECT/);
  });
}
