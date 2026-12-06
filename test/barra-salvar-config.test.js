const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Barra "Descartar / Salvar alterações" das Configurações.
//
// Ela ficava SEMPRE visível: aparecia na sub-aba Conexão, que não tem nada para
// salvar, dizia "as alterações não salvas serão perdidas" sem edição nenhuma e,
// no celular, cobria o card "Como conectar". A regra agora: nasce escondida,
// aparece só quando o formulário difere do que foi carregado/salvo, e nunca na
// Conexão. No celular gruda acima da navegação inferior fixa.
// ---------------------------------------------------------------------------

const raiz = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(raiz, "public", "admin.html"), "utf8");
const app = fs.readFileSync(path.join(raiz, "public", "app.js"), "utf8");
const css = fs.readFileSync(path.join(raiz, "public", "style.css"), "utf8");

function trecho(inicio, fim) {
  const i = app.indexOf(inicio);
  assert.ok(i >= 0, "trecho não encontrado: " + inicio);
  const j = app.indexOf(fim, i);
  return app.slice(i, j < 0 ? undefined : j);
}

test("a barra nasce escondida (sem edição não há o que salvar)", () => {
  assert.match(html, /class="barra-salvar cfg-barra" hidden/);
  assert.match(css, /\.cfg-barra\[hidden\]\s*\{\s*display:\s*none/,
    "sem isso o display:flex da barra vence o atributo hidden");
});

test("a barra nunca aparece na sub-aba Conexão", () => {
  const c = trecho("function atualizarBarraConfig()", "\n}");
  assert.match(c, /sub === "conexao"/);
  const e = trecho("function estadoFormConfig()", "\n}");
  assert.match(e, /:not\(#cfg-sub-conexao\)/);
});

test("formulários da conta não contam como alteração das Configurações", () => {
  const e = trecho("function estadoFormConfig()", "\n}");
  assert.match(e, /\.cfg-conta-form/, "e-mail, senha e exclusão têm botão próprio");
  assert.match(e, /"file"/, "a imagem entra pela URL, não pelo input de arquivo");
});

test("carregar, descartar e salvar com sucesso deixam a barra limpa", () => {
  assert.match(trecho("async function carregarConfig()", "\n}"), /marcarConfigLimpa\(\)/);
  const salvar = trecho('const r = await api("PUT", "/api/config"', "\n});");
  const iOk = salvar.indexOf("if (r.ok)");
  const iLimpa = salvar.indexOf("marcarConfigLimpa()");
  const iErro = salvar.indexOf('"erro"');
  assert.ok(iOk >= 0 && iLimpa > iOk && iLimpa < iErro,
    "só o salvar que deu certo zera a barra; o que falhou mantém a alteração visível");
});

test("no celular a barra gruda acima da navegação inferior fixa", () => {
  assert.match(css, /\.barra-salvar \{ bottom: calc\(60px \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
});
