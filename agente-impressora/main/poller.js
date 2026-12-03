const crypto = require("crypto");
const api = require("./api");
const auth = require("./auth");
const { montarJob, montarJobDeVias } = require("./print-job");
const transporte = require("./transporte");
const config = require("./config");

// Id desta SESSÃO do agente (memória) — vai no ?agente= dos polls para o CLAIM no servidor:
// o mesmo agente re-tenta suas próprias reservas na hora; outro agente do tenant espera a
// reserva expirar (30s) → nunca sai a mesma comanda em 2 impressoras. Ao reiniciar, novo id.
const AGENTE_ID = crypto.randomUUID();

const INTERVALO_MS = 3000; // PDV/Mesas/Caixa são sob demanda → poll mais curto p/ baixa latência
const TENANT_TTL_MS = 5 * 60 * 1000; // recarrega config do tenant a cada 5 min (nome/marca/link)
const AJUSTE_RETRY_MS = 60 * 1000; // porta ocupada na verificacao da serial: tenta de novo depois

function calcBackoff(tentativas) {
  const n = Math.max(1, parseInt(tentativas, 10) || 1);
  return Math.min(60000, 5000 * Math.pow(2, n - 1));
}

let timer = null;
let rodando = false;
let tenantConfig = null;
let tenantEm = 0;        // quando o tenantConfig foi carregado (ms) — p/ expirar pelo TTL
let linkCardapio = "";
let falhas = 0;
// numeros ja IMPRESSOS nesta sessao mas ainda nao confirmados no servidor. Evita reimprimir
// o cupom quando a impressao deu certo mas o POST /impresso falhou (rede caiu na hora de marcar).
const impressosLocais = new Set();
// idem para a fila generica (ids ja impressos, confirmacao pendente).
const filaImpressaLocais = new Set();

// Estado da IMPRESSORA na ultima tentativa ({ estado, mensagem, imprime }) — vai para a faixa da
// tela. So o ultimo estado logado e lembrado, para nao repetir a mesma linha a cada 3s enquanto
// a impressora segue sem papel.
let impressora = null;
let estadoLogado = "";
let ajusteDepoisDe = 0;

function reiniciarEstado() {
  tenantConfig = null; tenantEm = 0; linkCardapio = ""; falhas = 0;
  impressosLocais.clear();
  filaImpressaLocais.clear();
  impressora = null; estadoLogado = ""; ajusteDepoisDe = 0;
}

function registrarImpressora(st, log) {
  const anterior = impressora;
  impressora = st;
  if (st.estado === estadoLogado) return;
  if (!st.imprime) log("Impressão pausada: " + st.mensagem);
  else if (anterior && !anterior.imprime) log("Impressora pronta de novo. Imprimindo o que estava esperando.");
  if (st.imprime && st.estado === "papel-acabando") log(st.mensagem);
  estadoLogado = st.estado;
}

// Envia e registra o estado da impressora. Erro com `estado` (sem papel, tampa, desligada, porta
// ocupada) marca `bloqueia`: o ciclo para ali, nada e marcado impresso e tudo volta no proximo.
async function imprimir(buffers, cfg, log) {
  try {
    const st = await transporte.enviar(buffers, cfg);
    registrarImpressora(st || { estado: "ok", mensagem: "", imprime: true }, log);
  } catch (e) {
    if (e && e.estado) {
      registrarImpressora({ estado: e.estado, mensagem: e.message, imprime: false }, log);
      e.bloqueia = true;
    }
    throw e;
  }
}

// Serial ainda nao verificada (instalacao nova, troca de porta, ou quem atualizou da 0.2.x):
// descobre a velocidade pelo status uma vez e grava. Ver transporte.ajustarSerial.
async function ajustarImpressora(log) {
  const cfg = config.carregar();
  if (cfg.conexao !== "serial" || !cfg.alvo || cfg.statusSerial !== null) return;
  if (Date.now() < ajusteDepoisDe) return;
  try {
    const r = await transporte.ajustarSerial(cfg);
    if (!r) return;
    config.salvar(Object.assign({}, cfg, r));
    if (!r.statusSerial) log("A impressora da " + cfg.alvo + " não informa o status. Os pedidos seguem sendo enviados sem conferência.");
    else if (r.baud !== cfg.baud) log("Impressora encontrada na " + cfg.alvo + ". Velocidade ajustada de " + cfg.baud + " para " + r.baud + ".");
    else log("Impressora da " + cfg.alvo + " conferida.");
  } catch (e) {
    ajusteDepoisDe = Date.now() + AJUSTE_RETRY_MS;
    if (e && e.estado) registrarImpressora({ estado: e.estado, mensagem: e.message, imprime: false }, log);
    else log("Não foi possível conferir a impressora: " + ((e && e.message) || e));
  }
}

async function carregarTenant() {
  try {
    const rc = await api.get("/api/config");
    if (rc.ok) tenantConfig = await rc.json();
  } catch (_) {}
  try {
    const rl = await api.get("/api/cardapio/link");
    if (rl.ok) { const d = await rl.json(); linkCardapio = d.link || d.url || ""; }
  } catch (_) {}
  tenantEm = Date.now();
}

async function marcarImpresso(numero) {
  await api.post("/api/agente/pedidos/" + numero + "/impresso", {});
}

// Fila GENÉRICA (PDV/Mesas/Caixa/reimpressão): cada item já traz o texto das vias.
// Mesmo padrão de idempotência do delivery (set local p/ não reimprimir se só a
// confirmação falhar). Best-effort: erros não derrubam o ciclo principal.
async function processarFila(opts) {
  const log = (opts && opts.onLog) || (() => {});
  let r;
  try { r = await api.get("/api/agente/fila?agente=" + AGENTE_ID); } catch (_) { return; }
  if (!r.ok) return;
  const itens = await r.json().catch(() => []);
  const cfg = config.carregar();
  for (const item of (itens || [])) {
    const id = item.id;
    if (filaImpressaLocais.has(id)) {
      try { await api.post("/api/agente/fila/" + id + "/impresso", {}); filaImpressaLocais.delete(id); }
      catch (_) { /* tenta de novo no proximo ciclo */ }
      continue;
    }
    try {
      const buffers = montarJobDeVias(item.vias, cfg);
      if (buffers.length) await imprimir(buffers, cfg, log);
      filaImpressaLocais.add(id);
    } catch (e) {
      if (e && e.bloqueia) return; // impressora sem condicao: o resto espera o proximo ciclo
      log("Falha ao imprimir trabalho #" + id + ": " + e.message + " (retenta).");
      continue;
    }
    try { await api.post("/api/agente/fila/" + id + "/impresso", {}); filaImpressaLocais.delete(id); log("Impressao #" + id + " (" + (item.tipo || "") + ") concluida."); }
    catch (e) { log("Impressao #" + id + " feita, mas falhou ao confirmar no servidor (remarca depois)."); }
  }
}

function emitirStatus(status) {
  if (impressora && impressora.estado !== "ok") status({ tipo: "impressora", estado: impressora.estado, mensagem: impressora.mensagem, imprime: impressora.imprime });
  else status({ tipo: "ok" });
}

async function umCiclo(opts) {
  const log = (opts && opts.onLog) || (() => {});
  const status = (opts && opts.onStatus) || (() => {});
  if (!tenantConfig || (Date.now() - tenantEm) > TENANT_TTL_MS) await carregarTenant();
  let r;
  try { r = await api.get("/api/agente/pendentes?agente=" + AGENTE_ID); }
  catch (e) { falhas++; status({ tipo: "sem-conexao" }); log("Sem conexao com o servidor. Retentando..."); return calcBackoff(falhas); }
  if (!r.ok) {
    falhas++;
    // 401 + sessão já limpa (o renovar automático falhou) = refresh morto (troca de senha /
    // revogação). Sinaliza o renderer para VOLTAR AO LOGIN em vez de repetir "Erro 401" pra
    // sempre (senão o restaurante para de imprimir sem entender por quê).
    if (r.status === 401 && !auth.estaLogado()) { status({ tipo: "deslogado" }); log("Sessão expirada — faça login novamente."); return calcBackoff(falhas); }
    status({ tipo: "erro", http: r.status }); log("Erro " + r.status + " ao buscar pedidos.");
    return calcBackoff(falhas);
  }
  falhas = 0;
  await ajustarImpressora(log);
  const pendentes = await r.json().catch(() => []);
  const cfg = config.carregar();
  let bloqueado = false;
  for (const pedido of (pendentes || [])) {
    const num = pedido.numero;
    // Ja foi impresso nesta sessao, so a marcacao falhou antes: retenta marcar SEM reimprimir.
    if (impressosLocais.has(num)) {
      try { await marcarImpresso(num); impressosLocais.delete(num); log("Pedido #" + num + " confirmado no servidor."); }
      catch (_) { /* tenta de novo no proximo ciclo */ }
      continue;
    }
    try {
      const buffers = montarJob(pedido, tenantConfig || {}, cfg, { linkCardapio });
      await imprimir(buffers, cfg, log);
      impressosLocais.add(num); // impresso de fato; a partir daqui nunca reimprime
    } catch (e) {
      if (e && e.bloqueia) { bloqueado = true; break; } // NAO marca; volta inteiro no proximo ciclo
      log("Falha ao imprimir #" + num + ": " + e.message + " (retenta).");
      continue; // NAO marca nem entra no set -> volta nos pendentes p/ tentar imprimir de novo
    }
    try { await marcarImpresso(num); impressosLocais.delete(num); log("Pedido #" + num + " impresso."); }
    catch (e) { log("Pedido #" + num + " impresso, mas falhou ao confirmar no servidor (remarca depois)."); }
  }
  // Processa a fila genérica (PDV/Mesas/Caixa/reimpressão) no mesmo ciclo.
  if (!bloqueado) await processarFila(opts);
  emitirStatus(status);
  return INTERVALO_MS;
}

// Pausa (busca da impressora pela tela): o ciclo nao abre a porta enquanto a busca a usa.
// Diferente de parar()/iniciar(), NAO zera a memoria de impressos ainda nao confirmados.
let pausado = false;
let cicloEmCurso = null;

function agendar(opts, ms) {
  timer = setTimeout(async () => {
    if (!rodando) return;
    if (pausado) { agendar(opts, 1000); return; }
    cicloEmCurso = umCiclo(opts).catch(() => calcBackoff(1));
    const proximo = await cicloEmCurso;
    cicloEmCurso = null;
    if (rodando) agendar(opts, proximo);
  }, ms);
}

// Espera o ciclo em curso terminar (ele pode estar com a porta aberta) antes de devolver.
async function pausar() {
  pausado = true;
  if (cicloEmCurso) await cicloEmCurso;
}

function retomar() { pausado = false; }

// A tela reconfigurou a impressora: o estado antigo (ex.: "nao responde") deixa de valer.
function esquecerEstadoImpressora() { impressora = null; estadoLogado = ""; ajusteDepoisDe = 0; }

function iniciar(opts) {
  if (rodando) return;
  rodando = true;
  reiniciarEstado();
  agendar(opts, 500); // primeiro ciclo quase imediato
}

function parar() { rodando = false; if (timer) clearTimeout(timer); timer = null; }

module.exports = { calcBackoff, iniciar, parar, pausar, retomar, esquecerEstadoImpressora, _umCiclo: umCiclo, _reiniciarEstado: reiniciarEstado };
