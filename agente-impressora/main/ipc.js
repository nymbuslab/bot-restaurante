const { ipcMain } = require("electron");
const auth = require("./auth");
const config = require("./config");
const transporte = require("./transporte");
const serial = require("./impressora/serial");
const poller = require("./poller");
const { montarJob } = require("./print-job");

let janelaAtual = null;
let registrado = false;

function registrar(janela) {
  janelaAtual = janela;
  if (registrado) return; // ipcMain.handle lanca se chamado 2x p/ o mesmo canal (janela recriada)
  registrado = true;

  const log = (m) => janelaAtual && janelaAtual.webContents.send("log", m);
  const status = (s) => janelaAtual && janelaAtual.webContents.send("status", s);
  const opts = { onLog: log, onStatus: status };

  ipcMain.handle("auth:login", async (_e, { apiBase, email, senha }) => {
    const s = await auth.login(apiBase, email, senha);
    // persistir apiBase/email + identidade do restaurante (nome/slug) e best-effort: erro de disco
    // aqui NAO pode derrubar um login que ja deu certo. O nome persistido garante que a UI mostre
    // o restaurante certo ao reabrir logado (antes de a renovacao de sessao repopular a memoria).
    try { config.salvar({ ...config.carregar(), apiBase, email, nome: s.nome || "", slug: s.slug || "" }); } catch (_) {}
    poller.iniciar(opts);
    return s;
  });
  // Fallback do nome para o config persistido: ao reabrir logado, a sessao em memoria ainda esta
  // vazia (renovar() e assincrono) -> sem isso a UI cairia em "Restaurante" ate a renovacao chegar.
  ipcMain.handle("auth:status", () => {
    const cfg = config.carregar();
    const d = auth.dados();
    return { logado: auth.estaLogado(), slug: d.slug || cfg.slug, nome: d.nome || cfg.nome, email: cfg.email };
  });
  ipcMain.handle("auth:sair", () => { poller.parar(); auth.sair(); return true; });

  ipcMain.handle("config:carregar", () => config.carregar());
  // A tela nao manda e-mail/nome/slug: parte da config atual para nao apaga-los. O statusSerial
  // fica de fora da base para o config.salvar decidir (herda se a porta/velocidade nao mudou).
  ipcMain.handle("config:salvar", (_e, { cfg }) => {
    const base = { ...config.carregar() };
    delete base.statusSerial;
    return config.salvar({ ...base, ...cfg });
  });

  ipcMain.handle("impressora:listar", (_e, { conexao }) => transporte.listarImpressoras(conexao));

  // Tudo que abre a porta pela tela pausa a impressao automatica antes (senao os dois disputam
  // a porta e um deles leva "porta ocupada") e retoma no fim, mesmo com erro.
  async function comPollerPausado(fn) {
    await poller.pausar();
    try { return await fn(); } finally { poller.retomar(); }
  }
  // Erro conhecido vira { ok:false, estado, mensagem } (frase pronta para a tela), em vez do
  // "Error invoking remote method ..." que o Electron poe na frente de um throw.
  const falha = (e) => ({ ok: false, estado: (e && e.estado) || "", mensagem: (e && e.message) || "Falha na impressora." });

  ipcMain.handle("impressora:teste", () => comPollerPausado(async () => {
    const cfg = config.carregar();
    const pedido = { numero: 0, cliente: "TESTE", tipoEntrega: "Balcão", itens: [{ nome: "Teste de impressao", qtd: 1, preco: 0 }], total: 0, criadoEm: new Date().toISOString() };
    const buffers = montarJob(pedido, { restaurante: { nome: "Nymbus" } }, cfg, {});
    try { const st = await transporte.enviar(buffers, cfg); return { ok: true, status: st }; }
    catch (e) { return falha(e); }
  }));

  // Busca da velocidade pela tela. Achou: grava (statusSerial true). Nao achou: nada e gravado,
  // a tela abre o assistente das linhas numeradas.
  ipcMain.handle("impressora:procurar", (_e, { alvo }) => comPollerPausado(async () => {
    const aoTestar = (n, total) => janelaAtual && janelaAtual.webContents.send("busca", { n, total });
    try {
      const achou = await serial.descobrirVelocidade(alvo, { aoTestar });
      if (!achou) return { ok: true, encontrada: false };
      const base = { ...config.carregar() };
      config.salvar({ ...base, conexao: "serial", alvo, baud: achou.baud, statusSerial: true });
      poller.esquecerEstadoImpressora();
      log("Impressora encontrada na " + alvo + " (velocidade " + achou.baud + ").");
      return { ok: true, encontrada: true, baud: achou.baud };
    } catch (e) { return falha(e); }
  }));

  ipcMain.handle("impressora:linhas", (_e, { alvo }) => comPollerPausado(async () => {
    try { return { ok: true, velocidades: await serial.imprimirLinhasDeTeste(alvo) }; }
    catch (e) { return falha(e); }
  }));

  // Velocidade escolhida pela pessoa (linha legivel ou campo Avancado): grava sem conferencia
  // de status (statusSerial false), porque essa impressora nao respondeu ou a escolha e manual.
  ipcMain.handle("impressora:velocidade", (_e, { alvo, baud }) => {
    const base = { ...config.carregar() };
    const cfg = config.salvar({ ...base, conexao: "serial", alvo, baud, statusSerial: false });
    poller.esquecerEstadoImpressora();
    log("Velocidade da " + alvo + " definida em " + cfg.baud + ".");
    return cfg;
  });

  ipcMain.handle("poller:iniciar", () => { poller.iniciar(opts); return true; });
  ipcMain.handle("poller:parar", () => { poller.parar(); return true; });
}

module.exports = { registrar };
