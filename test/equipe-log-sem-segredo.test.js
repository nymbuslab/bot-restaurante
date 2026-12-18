// PIN e token fora do log (T-06.01, D-20): lido como texto, nenhum console.*
// do domínio da Equipe nem do servidor recebe PIN, token, corpo da requisição
// ou hash. Os textos entre aspas são ignorados: só o que vira valor conta.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const ler = (arq) => fs.readFileSync(path.join(raiz, arq), "utf8");

// Cada chamada console.x( ... ) com os argumentos completos, parênteses casados.
function chamadasConsole(fonte) {
  const out = [];
  const re = /console\.(log|warn|error|info|debug|trace|dir)\s*\(/g;
  let m;
  while ((m = re.exec(fonte))) {
    let i = re.lastIndex, nivel = 1, aspas = null;
    for (; i < fonte.length && nivel > 0; i++) {
      const c = fonte[i];
      if (aspas) { if (c === "\\") i++; else if (c === aspas) aspas = null; continue; }
      if (c === '"' || c === "'" || c === "`") aspas = c;
      else if (c === "(") nivel++;
      else if (c === ")") nivel--;
    }
    out.push(fonte.slice(m.index, i));
  }
  return out;
}

// Tira o conteúdo dos literais de texto; o que sobra são os valores.
const semTextos = (s) => s.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');

const PROIBIDO = /\b(pin|pins|novoPin|token|tokens|pin_hash|pinHash|token_hash|senha|autorizacao)\b|req\.body|\bbody\b/;

test("o domínio da Equipe não escreve no console", () => {
  for (const arq of ["src/equipe.js", "src/equipe-pin.js", "src/autorizacao.js", "src/equipe-rastro.js"]) {
    assert.deepEqual(chamadasConsole(ler(arq)), [], arq);
  }
});

test("nenhum console.* do servidor recebe PIN, token, corpo ou hash", () => {
  const chamadas = chamadasConsole(ler("src/servidor.js"));
  assert.ok(chamadas.length > 10, "achou as chamadas do servidor");
  const ruins = chamadas.filter((c) => PROIBIDO.test(semTextos(c)));
  assert.deepEqual(ruins, []);
});

test("o detector pega o vazamento quando ele existe", () => {
  const exemplo = 'console.error("falhou", req.body); console.log("pin:", pin); console.warn("ok", e.message);';
  const ruins = chamadasConsole(exemplo).filter((c) => PROIBIDO.test(semTextos(c)));
  assert.equal(ruins.length, 2);
});
