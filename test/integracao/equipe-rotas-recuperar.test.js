// ---------------------------------------------------------------------------
// Esqueci meu PIN (D-37): o dono escolhe um Admin, confirma a senha do e-mail
// da loja e define o PIN novo. Rota isenta de identificação, com limitador.
// ---------------------------------------------------------------------------

require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const db = require("../../src/db");
const app = require("./ajuda/app");
const equipe = require("./ajuda/equipe");

after(async () => {
  await app.derrubar();
  await equipe.limparTudo();
});

async function loja(rotulo) {
  const emp = await equipe.criarEmpresa(rotulo);
  await equipe.prepararEquipe(emp, [
    { nome: "Dora", pin: "111111", papel: "Admin" },
    { nome: "Ana", pin: "333333", papel: "Atendente" },
  ]);
  return emp;
}

const identifica = (emp, usuarioId, pin) =>
  app.pedir("/api/equipe/identificar", { token: emp.token, corpo: { usuarioId, pin } });

test("com a senha certa do dono, o PIN do Admin é redefinido, o novo identifica e a auditoria registra pin_redefinido", async () => {
  const emp = await loja("recuperar-ok");
  const dora = emp.equipe.usuarios.Dora.id;
  await db.query("update public.equipe_usuarios set tentativas_pin = 5, bloqueado_ate = now() + interval '5 minutes' where id = $1", [dora]);

  const r = await app.pedir("/api/equipe/recuperar-pin", {
    token: emp.token, corpo: { usuarioId: dora, senha: emp.senha, novoPin: "808080" },
  });
  assert.equal(r.status, 200);
  assert.ok(!/808080|pin_hash/.test(r.texto));

  assert.equal((await identifica(emp, dora, "808080")).status, 200, "o PIN novo identifica e o bloqueio caiu");
  assert.equal((await identifica(emp, dora, "111111")).status, 401, "o PIN antigo não vale mais");

  const aud = await db.query(
    "select ator_tipo, detalhe from public.auditoria_operacional where empresa_id = $1 and evento = 'pin_redefinido'",
    [emp.empresaId]
  );
  assert.equal(aud.rows.length, 1);
  assert.equal(aud.rows[0].ator_tipo, "dono");
  assert.equal(aud.rows[0].detalhe.funcionarioId, dora);
});

test("senha errada devolve 401, Atendente como alvo devolve 400, e nos dois casos o PIN antigo continua", async () => {
  const emp = await loja("recuperar-nao");
  const dora = emp.equipe.usuarios.Dora.id;
  const ana = emp.equipe.usuarios.Ana.id;

  const errada = await app.pedir("/api/equipe/recuperar-pin", {
    token: emp.token, corpo: { usuarioId: dora, senha: "senha-errada-1", novoPin: "808080" },
  });
  assert.equal(errada.status, 401);

  const naoAdmin = await app.pedir("/api/equipe/recuperar-pin", {
    token: emp.token, corpo: { usuarioId: ana, senha: emp.senha, novoPin: "808080" },
  });
  assert.equal(naoAdmin.status, 400);

  assert.equal((await identifica(emp, dora, "111111")).status, 200);
  assert.equal((await identifica(emp, ana, "333333")).status, 200);
  const aud = await db.query(
    "select count(*)::int as n from public.auditoria_operacional where empresa_id = $1 and evento = 'pin_redefinido'",
    [emp.empresaId]
  );
  assert.equal(aud.rows[0].n, 0);
});

test("a rota de recuperar PIN passa por um limitador() antes do exigeAuth", () => {
  const fonte = fs.readFileSync(path.join(__dirname, "..", "..", "src", "servidor.js"), "utf8");
  const m = fonte.match(/app\.post\("\/api\/equipe\/recuperar-pin", (\w+), exigeAuth/);
  assert.ok(m, "rota sem limitador na frente");
  assert.match(fonte, new RegExp("const " + m[1] + "\\s*=\\s*limitador\\("));
});
