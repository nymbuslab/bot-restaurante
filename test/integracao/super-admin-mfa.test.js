require("./ajuda/ambiente");

const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const QRCode = require("qrcode");
const plataforma = require("../../src/plataforma");
process.env.SUPERADMIN_EMAIL = "mfa-teste@example.invalid";
process.env.SUPERADMIN_MFA_OBRIGATORIO = "0";
const app = require("./ajuda/app");
const tenant = require("./ajuda/tenant");

after(async () => {
  await app.derrubar();
  await tenant.limparTudo();
});

function calcularCodigo(secreto) {
  const alfabeto = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secreto.replace(/=+$/, "")].map((letra) => alfabeto.indexOf(letra).toString(2).padStart(5, "0")).join("");
  const bytes = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hash = createHmac("sha1", bytes).update(contador).digest();
  return String((hash.readUInt32BE(hash[hash.length - 1] & 15) & 0x7fffffff) % 1000000).padStart(6, "0");
}

test("primeiro TOTP eleva a sessão e senha sem segundo fator perde acesso administrativo", async (t) => {
  const master = await tenant.criarEmpresa("mfa-master");
  t.mock.method(plataforma, "obterMaster", async () => ({ email: master.email }));
  let segredo;
  t.mock.method(QRCode, "toDataURL", async (uri) => {
    segredo = new URL(uri).searchParams.get("secret");
    return "data:image/png;base64,ficticio";
  });
  const login = () => app.pedir("/api/admin/login", { corpo: { email: master.email, senha: master.senha } });
  const primeira = await login();
  assert.equal(primeira.status, 200);
  const token = primeira.corpo.token;
  const refresh = primeira.corpo.refresh;
  const cadastro = await app.pedir("/api/admin/mfa/cadastrar", { token, corpo: { refresh } });
  assert.equal(cadastro.status, 200, cadastro.corpo.erro);
  assert.ok(segredo, "o provedor deve criar um segredo de teste");
  const verificado = await app.pedir("/api/admin/mfa/verificar", {
    token, corpo: { refresh, fator: cadastro.corpo.fator, codigo: calcularCodigo(segredo) },
  });
  assert.equal(verificado.status, 200, verificado.corpo.erro);
  const autorizado = await app.pedir("/api/admin/plataforma", { token: verificado.corpo.token });
  assert.equal(autorizado.status, 200, autorizado.corpo.erro);
  assert.equal(autorizado.corpo.masterEmail, master.email);

  const senhaSomente = await login();
  assert.equal(senhaSomente.status, 200);
  const recusado = await app.pedir("/api/admin/plataforma", { token: senhaSomente.corpo.token });
  assert.equal(recusado.status, 403);
  assert.equal(recusado.corpo.codigo, "mfa_necessario");
  const estado = await app.pedir("/api/admin/mfa", { token: senhaSomente.corpo.token });
  assert.equal(estado.corpo.verificado, false);
  assert.equal(estado.corpo.fatores.length, 1);
});
