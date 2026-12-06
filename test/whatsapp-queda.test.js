const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

// ---------------------------------------------------------------------------
// Queda do WhatsApp: o que o handler do `connection.update` faz em cada código.
//
// Incidente real (malvadega, 04/12): o celular encerrou a conexão (401), o código
// só deu um console.warn, não apagou a credencial morta, e cada boot tomou 401 de
// novo sem ninguém saber. Aqui o socket é falso: o teste dispara o evento `close`
// com o código e confere sessão apagada, aviso, motivo e reconexão.
// ---------------------------------------------------------------------------

const chamadas = { limpar: [], avisos: [], conectado: [] };

function stub(modulo, exports) {
  require.cache[require.resolve("../src/" + modulo)] = { exports };
}
stub("wa-auth", {
  usePostgresAuthState: async () => { throw new Error("não deveria abrir socket no teste"); },
  limparSessao: async (slug) => { chamadas.limpar.push(slug); },
});
stub("wa-estado", {
  ler: async () => estadoSalvo,
  marcarConectado: async (slug) => { chamadas.conectado.push(slug); },
  marcarPausado: async () => {},
});
stub("wa-aviso", { avisarQueda: async (slug, motivo, code) => { chamadas.avisos.push({ slug, motivo, code }); } });
stub("sessoes", { getSessao: () => ({}) });
stub("fluxo", { processarMensagem: async () => ({ respostas: [] }) });

const multiBot = require("../src/multi-bot");

// Mesmos valores do DisconnectReason do Baileys 6.7.23 (lib/Types/index.js).
const DR = { connectionClosed: 428, connectionLost: 408, connectionReplaced: 440, timedOut: 408, loggedOut: 401, badSession: 500, restartRequired: 515, multideviceMismatch: 411, forbidden: 403 };
const SLUG = "loja-teste";
let estadoSalvo = null;

function prepararSocket({ pareado = true, tentativas = 0, fechandoManual = false } = {}) {
  const sock = { user: { id: "5511987654321:1@s.whatsapp.net" } };
  multiBot._tenants.set(SLUG, { sock, status: "conectado", qrDataUrl: null, numero: null, prontoEm: 1, fechandoManual, tentativas, reconexaoTimer: null });
  const state = { creds: pareado ? { me: { id: "5511987654321:1@s.whatsapp.net" } } : {} };
  const handler = multiBot.criarHandlerConexao({ slug: SLUG, tenantDir: SLUG, sock, state, DisconnectReason: DR, jidDecode: (j) => ({ user: j.split(":")[0] }) });
  return { sock, handler, tt: () => multiBot._tenants.get(SLUG) };
}

const fechar = (code) => ({ connection: "close", lastDisconnect: { error: { output: { statusCode: code } } } });

beforeEach(() => {
  chamadas.limpar = []; chamadas.avisos = []; chamadas.conectado = [];
  estadoSalvo = null;
  const t = multiBot._tenants.get(SLUG);
  if (t && t.reconexaoTimer) clearTimeout(t.reconexaoTimer);
  multiBot._tenants.clear();
});

test("401 com sessão pareada: apaga a sessão, avisa 'sessao_encerrada' e não reconecta", async () => {
  const { handler, tt } = prepararSocket();
  await handler(fechar(401));
  assert.deepEqual(chamadas.limpar, [SLUG], "credencial morta precisa sair do wa_auth, senão todo boot toma 401 de novo");
  assert.deepEqual(chamadas.avisos, [{ slug: SLUG, motivo: "sessao_encerrada", code: 401 }]);
  assert.equal(tt().status, "desligado");
  assert.equal(tt().reconexaoTimer, null, "401 não tem conserto sozinho: nada de reconexão");
  assert.deepEqual(multiBot.getEstado(SLUG).motivo, "sessao_encerrada");
});

test("401 sem pareamento (QR nunca lido) não apaga nada nem avisa ninguém", async () => {
  const { handler, tt } = prepararSocket({ pareado: false });
  await handler(fechar(401));
  assert.deepEqual(chamadas.limpar, []);
  assert.deepEqual(chamadas.avisos, []);
  assert.equal(tt().status, "desligado");
});

test("403 avisa 'whatsapp_recusado' e mantém a sessão", async () => {
  const { handler } = prepararSocket();
  await handler(fechar(403));
  assert.deepEqual(chamadas.limpar, []);
  assert.deepEqual(chamadas.avisos.map((a) => a.motivo), ["whatsapp_recusado"]);
});

test("440 avisa 'conexao_substituida' e mantém a sessão", async () => {
  const { handler, tt } = prepararSocket();
  await handler(fechar(440));
  assert.deepEqual(chamadas.limpar, []);
  assert.deepEqual(chamadas.avisos.map((a) => a.motivo), ["conexao_substituida"]);
  assert.equal(tt().reconexaoTimer, null);
});

test("500 e 411 só avisam 'sessao_invalida', sem apagar (decisão do dono)", async () => {
  for (const code of [500, 411]) {
    chamadas.avisos = []; chamadas.limpar = [];
    const { handler } = prepararSocket();
    await handler(fechar(code));
    assert.deepEqual(chamadas.limpar, [], "code " + code);
    assert.deepEqual(chamadas.avisos.map((a) => a.motivo), ["sessao_invalida"], "code " + code);
  }
});

test("515 (normal depois do QR) reconecta na hora, sem aviso", async () => {
  const { handler, tt } = prepararSocket();
  await handler(fechar(515));
  const t = tt();
  assert.ok(t.reconexaoTimer, "precisa agendar a reconexão");
  clearTimeout(t.reconexaoTimer);
  assert.equal(t.tentativas, 1);
  assert.deepEqual(chamadas.avisos, []);
  assert.deepEqual(chamadas.limpar, []);
});

test("queda transitória reconecta até o teto e, esgotada, avisa 'reconexao_esgotada'", async () => {
  const { handler, tt } = prepararSocket({ tentativas: 4 });
  await handler(fechar(408));
  clearTimeout(tt().reconexaoTimer);
  assert.deepEqual(chamadas.avisos, [], "a 5ª tentativa ainda reconecta");
  assert.equal(tt().tentativas, 5);

  tt().reconexaoTimer = null;
  await handler(fechar(408));
  assert.deepEqual(chamadas.avisos.map((a) => a.motivo), ["reconexao_esgotada"]);
  assert.equal(tt().reconexaoTimer, null);
  assert.equal(tt().status, "desligado");
});

test("desconexão manual (pausar ou reset) não avisa nem apaga", async () => {
  const { handler, tt } = prepararSocket({ fechandoManual: true });
  await handler(fechar(401));
  assert.deepEqual(chamadas.limpar, []);
  assert.deepEqual(chamadas.avisos, []);
  assert.equal(tt().status, "desligado");
});

test("evento de um socket antigo (já substituído) é ignorado", async () => {
  const { handler, tt } = prepararSocket();
  tt().sock = { outro: true };
  await handler(fechar(401));
  assert.deepEqual(chamadas.limpar, []);
  assert.deepEqual(chamadas.avisos, []);
});

test("conexão aberta grava 'conectado' e zera o motivo em memória", async () => {
  const { handler, tt } = prepararSocket();
  tt().motivo = "sessao_encerrada";
  await handler({ connection: "open" });
  assert.equal(tt().status, "conectado");
  assert.equal(tt().motivo, null);
  assert.equal(tt().numero, "5511987654321");
  assert.deepEqual(chamadas.conectado, [SLUG]);
});

test("decidirFechamento: tabela completa", () => {
  const d = (code, extra = {}) => multiBot.decidirFechamento({ code, pareado: true, fechandoManual: false, tentativas: 0, DR, ...extra });
  assert.deepEqual(d(401), { reconectar: false, limparSessao: true, motivo: "sessao_encerrada" });
  assert.deepEqual(d(401, { pareado: false }), { reconectar: false, limparSessao: false, motivo: null });
  assert.equal(d(403).motivo, "whatsapp_recusado");
  assert.equal(d(440).motivo, "conexao_substituida");
  assert.equal(d(500).limparSessao, false);
  assert.equal(d(515).espera, 0);
  assert.equal(d(428).espera, 2000);
  assert.equal(d(428, { tentativas: 5 }).motivo, "reconexao_esgotada");
  assert.equal(d(401, { fechandoManual: true }).motivo, null);
});

test("estado do painel: junta o ao vivo com o persistido", async () => {
  assert.deepEqual(
    await multiBot.getEstadoPainel(SLUG),
    { status: "desligado", qr: null, numero: null, desconectadoEm: null, configurado: false },
    "quem nunca conectou não é 'configurado': recebe o convite neutro, não o alerta"
  );

  estadoSalvo = { status: "desconectado", motivo: "sessao_encerrada", desconectadoEm: "2026-12-04T02:57:00.000Z", conectadoEm: "2026-11-13T10:00:00.000Z" };
  const caiu = await multiBot.getEstadoPainel(SLUG);
  assert.equal(caiu.motivo, "sessao_encerrada", "o motivo sobrevive ao restart (vem do banco)");
  assert.equal(caiu.desconectadoEm, "2026-12-04T02:57:00.000Z");
  assert.equal(caiu.configurado, true);

  estadoSalvo = { status: "pausado", motivo: null, desconectadoEm: null, conectadoEm: "2026-11-13T10:00:00.000Z" };
  assert.equal((await multiBot.getEstadoPainel(SLUG)).motivo, "pausado");

  prepararSocket();
  estadoSalvo = { status: "desconectado", motivo: "sessao_encerrada", desconectadoEm: "2026-12-04T02:57:00.000Z", conectadoEm: null };
  const vivo = await multiBot.getEstadoPainel(SLUG);
  assert.equal(vivo.status, "conectado");
  assert.equal(vivo.motivo, undefined, "conectado ao vivo vence o persistido atrasado");
});
