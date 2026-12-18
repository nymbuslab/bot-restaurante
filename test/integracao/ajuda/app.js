// ============================================================
// APP — sobe o Express de verdade numa porta livre e conversa com ele por HTTP.
//
// É a diferença entre esta bateria e os testes de test/*.test.js: lá o
// servidor.js é lido como TEXTO e conferido por expressão regular; aqui ele
// atende requisição. Regex na fonte fica verde quando o nome da função continua
// certo e o comportamento dentro dela mudou.
//
// Porta 0 = o sistema operacional escolhe uma livre. Duas baterias em paralelo,
// ou o painel do dono rodando na 3001, não colidem.
// ============================================================

require("./ambiente");

const servidor = require("../../../src/servidor");

let vivo = null;

async function subir() {
  if (vivo) return vivo;
  const s = servidor.iniciar(0);
  if (!s || typeof s.address !== "function") {
    throw new Error(
      "servidor.iniciar(porta) precisa devolver o servidor (return app.listen). " +
        "Sem isso não há como desligá-lo e o processo de teste nunca termina."
    );
  }
  await new Promise((ok, falhou) => {
    s.once("listening", ok);
    s.once("error", falhou);
  });
  vivo = { server: s, base: "http://127.0.0.1:" + s.address().port };
  return vivo;
}

async function derrubar() {
  if (!vivo) return;
  const s = vivo.server;
  vivo = null;
  await new Promise((ok) => s.close(ok));
}

// Set-Cookie da resposta → { nome: valor }, sem os atributos (Path, HttpOnly...).
function extrairCookies(setCookie) {
  const cookies = {};
  for (const linha of setCookie || []) {
    const par = String(linha).split(";")[0];
    const i = par.indexOf("=");
    if (i > 0) cookies[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  return cookies;
}

// `cookie` aceita { nome: valor } ou a string pronta do header.
function montarCookie(cookie) {
  if (typeof cookie === "string") return cookie;
  return Object.entries(cookie)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([n, v]) => n + "=" + v)
    .join("; ");
}

// Requisição com o corpo já interpretado. Devolve status e corpo juntos porque
// todo teste daqui afirma sobre os dois: 200 com o dado errado é falha.
// `setCookie` traz os cookies que a resposta gravou (login, refresh e, com a
// Equipe, a pessoa identificada), para o teste mandá-los de volta em `cookie`.
async function pedir(caminho, opcoes = {}) {
  const { base } = await subir();
  // Preparação do teste que precisa rodar logo antes da requisição (ex.: a loja
  // de teste passando o caixa para quem vai agir, ver equipe-loja.js).
  if (typeof opcoes.antes === "function") await opcoes.antes();
  const cabecalhos = Object.assign({}, opcoes.cabecalhos);
  if (opcoes.token) cabecalhos.Authorization = "Bearer " + opcoes.token;
  if (opcoes.cookie) cabecalhos.Cookie = montarCookie(opcoes.cookie);
  if (opcoes.corpo !== undefined) cabecalhos["Content-Type"] = "application/json";

  const r = await fetch(base + caminho, {
    method: opcoes.metodo || (opcoes.corpo !== undefined ? "POST" : "GET"),
    headers: cabecalhos,
    body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
  });

  const texto = await r.text();
  let corpo = texto;
  try {
    corpo = JSON.parse(texto);
  } catch (_) {
    /* rota que devolve HTML (o cardápio web, por exemplo) */
  }
  const setCookie = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie() : [];
  return { status: r.status, corpo, texto, setCookie };
}

module.exports = { subir, derrubar, pedir, extrairCookies };
