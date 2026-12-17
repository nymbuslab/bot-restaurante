const { test } = require("node:test");
const assert = require("node:assert/strict");

// ---------------------------------------------------------------------------
// Filtro por arquivo do `npm run test:integracao` (D-31 da Equipe).
//
// A bateria inteira leva cerca de 6 minutos. Cada task roda só os arquivos que
// lhe cabem (`npm run test:integracao -- isolamento`); a bateria completa fica
// para o fechamento da sprint. O script só exporta a função quando é carregado
// por require, então este teste não dispara a bateria nem lê o .env.test.
// ---------------------------------------------------------------------------

const { filtrarArquivos } = require("../scripts/test-integracao");

const LISTA = ["a/isolamento.test.js", "a/caixa.test.js"];

test("filtrarArquivos: com um termo devolve só os arquivos cujo nome o contém", () => {
  assert.deepEqual(filtrarArquivos(LISTA, ["isolamento"]), ["a/isolamento.test.js"]);
});

test("filtrarArquivos: sem termo devolve a lista inteira", () => {
  assert.deepEqual(filtrarArquivos(LISTA, []), LISTA);
  assert.deepEqual(filtrarArquivos(LISTA), LISTA);
});

test("filtrarArquivos: o termo casa só o nome do arquivo, não a pasta", () => {
  // "a" está na pasta dos dois caminhos e no nome de nenhum deles além de "caixa".
  assert.deepEqual(filtrarArquivos(LISTA, ["a/"]), []);
  assert.deepEqual(filtrarArquivos(LISTA, ["caixa"]), ["a/caixa.test.js"]);
});

test("filtrarArquivos: vários termos somam os arquivos de cada um, sem repetir", () => {
  assert.deepEqual(filtrarArquivos(LISTA, ["caixa", "isolamento", "caixa"]), LISTA);
});

test("filtrarArquivos: termo que não casa nada devolve lista vazia", () => {
  assert.deepEqual(filtrarArquivos(LISTA, ["equipe"]), []);
});
