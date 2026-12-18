const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ler = (arquivo) => fs.readFileSync(path.join(__dirname, "..", "public", arquivo), "utf8");
const html = ler("login.html");
const script = ler("login.js");

// Simula somente os elementos usados pelo login. Nenhuma chamada sai da VM.
function abrir(fetch) {
  const campos = {};
  for (const [, id] of html.matchAll(/\bid="([^"]+)"/g)) {
    campos[id] = {
      id,
      value: "",
      validity: { valid: true },
      disabled: false,
      addEventListener(tipo, acao) {
        this[tipo] = acao;
      },
      setAttribute(nome, valor) {
        this[nome] = valor;
      },
      focus() {
        this.focado = true;
      },
      querySelector() {
        return (this.rotulo ||= {});
      },
    };
  }
  const location = {};
  const document = { cookie: "", getElementById: (id) => campos[id] };
  vm.runInNewContext(script, { document, fetch, location });
  campos.email.value = "mesa@example.com";
  campos.senha.value = "exemplo";
  return { campos, location, enviar: () => campos.formLogin.submit({ preventDefault() {} }) };
}

test("login envia uma vez durante a espera e respeita Manter conectado e cadastro pendente", async () => {
  const chamadas = [];
  const { campos, location, enviar } = abrir(async (url, opcoes) => {
    chamadas.push([url, JSON.parse(opcoes.body).lembrar]);
    return { ok: true, json: async () => ({ onboardingConcluido: false }) };
  });
  campos.lembrar.checked = false;
  enviar();
  enviar();
  assert.equal(campos.btnEntrar.disabled, true);
  await new Promise(setImmediate);
  assert.deepEqual(chamadas, [["/api/login", false]]);
  assert.equal(location.href, "cadastro.html");
});

test("limite de tentativas reabilita o formulário sem tentar outra conta", async () => {
  const chamadas = [];
  const { campos, enviar } = abrir(async (url) => {
    chamadas.push(url);
    return { ok: false, status: 429, json: async () => ({ erro: "Aguarde." }) };
  });
  enviar();
  await new Promise(setImmediate);
  assert.deepEqual(chamadas, ["/api/login"]);
  assert.equal(campos.erro.textContent, "Aguarde.");
  assert.equal(campos.btnEntrar.disabled, false);
  assert.equal(campos.linkEsqueci.disabled, false);
});

test("recuperação valida e-mail, informa falha de rede e dá resposta genérica no sucesso", async () => {
  let chamadas = 0;
  const { campos } = abrir(async () => {
    if (++chamadas === 1) throw new Error("offline");
    return { ok: true };
  });
  campos.email.value = "mesa@exemplo";
  await campos.linkEsqueci.click();
  assert.equal(chamadas, 0);
  assert.equal(campos.email.focado, true);
  campos.email.value = "mesa@example.com";
  await campos.linkEsqueci.click();
  assert.equal(campos.avisoEsqueci.hidden, true);
  assert.equal(campos.linkEsqueci.disabled, false);
  assert.match(campos.erro.textContent, /conexão/);
  await campos.linkEsqueci.click();
  assert.equal(campos.avisoEsqueci.hidden, false);
  assert.match(campos.avisoEsqueci.textContent, /Se houver uma conta/);
});
