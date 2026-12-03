// Lista portas COM, consulta o status e envia bytes pra termica serial (cobre Daruma e BT pareado).
// NOTA: require("serialport") e lazy (dentro de classePorta) para que o modulo possa ser carregado
// sem o binario nativo instalado; os testes injetam uma porta simulada (_usarPortaParaTeste).
const { COMANDOS, respostaValida, interpretar, ErroImpressora } = require("./status");

// Ordem da busca: as mais comuns primeiro (Daruma 115200, maioria das genericas 9600).
const VELOCIDADES = [115200, 9600, 38400, 19200, 57600];
const ESPERA_RESPOSTA_MS = 400;

let PortaClasse = null;
function classePorta() { return PortaClasse || require("serialport").SerialPort; }
function _usarPortaParaTeste(cls) { PortaClasse = cls; }

async function listar() {
  const portas = await classePorta().list();
  return portas.map((p) => ({ path: p.path, fabricante: p.manufacturer || p.friendlyName || "" }));
}

// Traduz o erro cru do Windows/serialport para a frase do dono do restaurante.
function traduzirErro(err, caminho) {
  if (err instanceof ErroImpressora) return err;
  const m = String((err && err.message) || err || "");
  if (/access denied|acesso negado|EBUSY|resource busy|being used/i.test(m)) {
    return new ErroImpressora("porta-ocupada", "A " + caminho + " está sendo usada por outro programa. Feche o outro sistema e tente de novo.");
  }
  if (/file not found|cannot find|n[aã]o pode encontrar|ENOENT|no such file/i.test(m)) {
    return new ErroImpressora("porta-inexistente", "A " + caminho + " não foi encontrada. Confira se o cabo da impressora está conectado.");
  }
  return err instanceof Error ? err : new Error(m || "Falha na porta " + caminho + ".");
}

function abrir(caminho, baud) {
  const Porta = classePorta();
  return new Promise((resolve, reject) => {
    const port = new Porta({ path: caminho, baudRate: baud || 9600, autoOpen: false });
    port.open((err) => (err ? reject(traduzirErro(err, caminho)) : resolve(port)));
  });
}

function fechar(port) {
  return new Promise((resolve) => {
    try { port.close(() => resolve()); } catch (_) { resolve(); }
  });
}

function escrever(port, bytes) {
  return new Promise((resolve, reject) => {
    port.write(Buffer.from(bytes), (e) => {
      if (e) return reject(e);
      port.drain((e2) => (e2 ? reject(e2) : resolve()));
    });
  });
}

// Manda um comando e devolve o 1o byte que chegar em ate `ms`, ou null.
function perguntar(port, comando, ms) {
  return new Promise((resolve, reject) => {
    let feito = false;
    const fim = (v) => { if (feito) return; feito = true; clearTimeout(t); port.removeListener("data", onData); resolve(v); };
    const onData = (d) => { if (d && d.length) fim(d[0]); };
    const t = setTimeout(() => fim(null), ms);
    port.on("data", onData);
    escrever(port, comando).catch((e) => { if (feito) return; feito = true; clearTimeout(t); port.removeListener("data", onData); reject(e); });
  });
}

// Consulta completa numa porta ja aberta: geral, papel e (se offline) a causa.
async function statusDaPorta(port, ms) {
  const geral = await perguntar(port, COMANDOS.geral, ms);
  if (!respostaValida(geral)) return interpretar({ geral });
  const papel = await perguntar(port, COMANDOS.papel, ms);
  const offline = (geral & 0x08) ? await perguntar(port, COMANDOS.offline, ms) : null;
  return interpretar({ geral, papel, offline });
}

async function consultar(caminho, baud, opts) {
  const ms = (opts && opts.esperaMs) || ESPERA_RESPOSTA_MS;
  const port = await abrir(caminho, baud);
  try { return await statusDaPorta(port, ms); }
  finally { await fechar(port); }
}

// Testa as velocidades ate a impressora responder DUAS vezes seguidas com o MESMO byte valido.
// Em velocidade errada o byte chega embaralhado e, por acaso, pode passar pelos bits fixos uma
// vez; exigir dois iguais derruba esse falso positivo. Porta ocupada/inexistente interrompe
// (testar outras velocidades nao resolve). Devolve { baud } ou null.
async function descobrirVelocidade(caminho, opts) {
  const velocidades = (opts && opts.velocidades) || VELOCIDADES;
  const ms = (opts && opts.esperaMs) || ESPERA_RESPOSTA_MS;
  const aoTestar = (opts && opts.aoTestar) || (() => {});
  for (let i = 0; i < velocidades.length; i++) {
    const baud = velocidades[i];
    aoTestar(i + 1, velocidades.length, baud);
    const port = await abrir(caminho, baud);
    try {
      const a = await perguntar(port, COMANDOS.geral, ms);
      if (!respostaValida(a)) continue;
      const b = await perguntar(port, COMANDOS.geral, ms);
      if (b === a) return { baud };
    } finally { await fechar(port); }
  }
  return null;
}

// Envia o job. Com checarStatus, consulta a impressora NA MESMA abertura da porta (reabrir
// rapido dava "porta ocupada") e, se ela nao pode imprimir, lanca ErroImpressora SEM enviar:
// o poller nao marca impresso e tenta no proximo ciclo. Devolve o status lido (ou null).
async function enviar(buffer, caminho, baud, opts) {
  const port = await abrir(caminho, baud);
  try {
    let status = null;
    if (opts && opts.checarStatus) {
      status = await statusDaPorta(port, (opts && opts.esperaMs) || ESPERA_RESPOSTA_MS);
      if (!status.imprime) throw new ErroImpressora(status.estado, status.mensagem);
    }
    await escrever(port, buffer);
    return status;
  } catch (e) {
    throw traduzirErro(e, caminho);
  } finally {
    await fechar(port);
  }
}

// Assistente para impressora que nao responde a status: uma linha numerada por velocidade.
// A que sair legivel no papel diz a velocidade (numero N -> velocidades[N-1]).
async function imprimirLinhasDeTeste(caminho, opts) {
  const velocidades = (opts && opts.velocidades) || VELOCIDADES;
  for (let i = 0; i < velocidades.length; i++) {
    const linha = Buffer.concat([Buffer.from([0x1b, 0x40]), Buffer.from("Linha " + (i + 1) + "\n\n", "ascii")]);
    const port = await abrir(caminho, velocidades[i]);
    try { await escrever(port, linha); } finally { await fechar(port); }
  }
  return velocidades.slice();
}

module.exports = { VELOCIDADES, listar, traduzirErro, consultar, descobrirVelocidade, enviar, imprimirLinhasDeTeste, _usarPortaParaTeste };
