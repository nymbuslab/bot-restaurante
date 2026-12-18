// Botões das ações sensíveis seguem a permissão (T-05.11, D-26, D-44): com a
// Equipe ligada, quem vê o Receber vê Estornar, Editar conta e Cancelar conta e
// pede autorização na hora; com ela desligada, só quem tem receber.estornar.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { botoesReceber } = require("../public/contas-receber");

const FONTE = fs.readFileSync(path.join(__dirname, "..", "public", "contas-receber.js"), "utf8");

test("Equipe ligada: receber.ver basta para mostrar os três botões", () => {
  assert.deepEqual(botoesReceber({ permissoes: ["receber.ver"], equipeLigada: true }), {
    estornar: true, editarConta: true, cancelarConta: true,
  });
});

test("Equipe desligada sem receber.estornar esconde os três", () => {
  assert.deepEqual(botoesReceber({ permissoes: ["receber.ver"], equipeLigada: false }), {
    estornar: false, editarConta: false, cancelarConta: false,
  });
});

test("receber.estornar e o dono do e-mail mostram os três; sem receber.ver nada aparece", () => {
  const todos = { estornar: true, editarConta: true, cancelarConta: true };
  assert.deepEqual(botoesReceber({ permissoes: ["receber.ver", "receber.estornar"], equipeLigada: false }), todos);
  assert.deepEqual(botoesReceber({ permissoes: ["*"], equipeLigada: false }), todos);
  assert.deepEqual(botoesReceber({ permissoes: ["clientes.ver"], equipeLigada: true }), {
    estornar: false, editarConta: false, cancelarConta: false,
  });
});

test("nenhum podeClientes no Receber, e Editar cliente segue clientes.editar", () => {
  assert.ok(!/podeClientes/.test(FONTE));
  assert.match(FONTE, /receberEditarCliente"\)\.hidden = !detalhe \|\| !painelPode\("clientes\.editar"\)/);
  // Os três botões leem a regra, não a permissão crua.
  assert.ok(!/painelPode\("receber\.estornar"\)/.test(FONTE), "botão ainda lê receber.estornar direto");
});
