// ============================================================
// MULTI-BOT — gerencia um socket WhatsApp (Baileys) por tenant
//
// Cada empresa conecta o próprio número. O estado (status, qr,
// prontoEm) fica em um Map keyed por slug.
//
// Baileys é WebSocket puro (sem Puppeteer/Chromium). A biblioteca
// é ESM-only, então é carregada via import() dinâmico e cacheada.
//
// GOTCHA (disparo em massa): ao reconectar, o WhatsApp reenvia o
// histórico. O handler SÓ processa messages.upsert com type === "notify"
// (mensagens em tempo real), ignorando "append" (histórico/sync). Esse
// é o substituto do antigo filtro de timestamp do whatsapp-web.js —
// NÃO remover essa checagem.
// ============================================================

const pino = require("pino");
const qrcodeTerminal = require("qrcode-terminal");
const QRCode = require("qrcode");

const { getSessao } = require("./sessoes");
const { processarMensagem } = require("./fluxo");
const { usePostgresAuthState, limparSessao } = require("./wa-auth");
const waEstado = require("./wa-estado");
const waAviso = require("./wa-aviso");

// Logger silencioso para o Baileys (não polui o console com debug interno).
const logger = pino({ level: "silent" });

// Baileys é ESM-only → import() dinâmico, carregado uma vez.
let _baileys = null;
async function getBaileys() {
  if (!_baileys) _baileys = await import("@whiskeysockets/baileys");
  return _baileys;
}

// Teto de reconexões automáticas para quedas transitórias (não martela o
// WhatsApp nem a CPU). Zerado a cada conexão bem-sucedida.
const MAX_RECONEXOES = 5;

// { slug → { sock, status, qrDataUrl, prontoEm, fechandoManual, tentativas } }
const tenants = new Map();

// Anti-flood por remetente: descarta rajada (mídia/spam) para não gerar N respostas em
// segundos — número não-oficial (Baileys) pode ser banido por spam. `jid → ts`.
const ultimaMsg = new Map();
const FLOOD_MS = 1000;

function getEstado(slug) {
  const t = tenants.get(slug);
  if (!t) return { status: "desligado", qr: null, numero: null };
  const estado = { status: t.status, qr: t.qrDataUrl, numero: t.numero || null };
  if (t.status === "desligado" && t.motivo) estado.motivo = t.motivo;
  return estado;
}

// Estado para o painel: o ao vivo (memória) somado ao persistido (wa-estado), que
// sobrevive ao restart. `configurado` = o restaurante já conectou alguma vez; quem
// nunca conectou vê o convite neutro, não o alerta vermelho.
async function getEstadoPainel(slug) {
  const vivo = getEstado(slug);
  let salvo = null;
  try { salvo = await waEstado.ler(slug); } catch (e) { console.error(`[${slug}] wa-estado.ler:`, e.message); }
  const r = { ...vivo, desconectadoEm: null, configurado: vivo.status !== "desligado" || !!(salvo && (salvo.conectadoEm || salvo.status)) };
  if (vivo.status === "desligado" && salvo) {
    if (salvo.status === "desconectado") {
      r.motivo = salvo.motivo || vivo.motivo;
      r.desconectadoEm = salvo.desconectadoEm;
    } else if (salvo.status === "pausado") {
      r.motivo = "pausado";
    }
  }
  return r;
}

// Decide o que fazer quando o socket fecha. Função pura (sem Baileys, sem banco)
// para ser testada caso a caso. `DR` = DisconnectReason do Baileys.
//   pareado: a credencial já tem `me.id`, ou seja, o QR foi lido alguma vez. No
//   Baileys 6.7 o `creds.registered` só vira true no pareamento por CÓDIGO; no
//   fluxo por QR (o nosso) fica false, por isso não serve de sinal aqui.
function decidirFechamento({ code, pareado, fechandoManual, tentativas, max = MAX_RECONEXOES, DR }) {
  const parar = (motivo, limpar = false) => ({ reconectar: false, limparSessao: limpar, motivo });
  if (fechandoManual) return parar(null);
  // 401: o celular encerrou a conexão. A credencial morreu: apagar, senão todo boot
  // tenta de novo e toma 401 de novo, e o "Conectar" do painel reusa a sessão morta.
  if (code === DR.loggedOut) return pareado ? parar("sessao_encerrada", true) : parar(null);
  if (code === DR.forbidden) return parar("whatsapp_recusado");
  if (code === DR.connectionReplaced) return parar("conexao_substituida");
  // Sessão inválida: só avisa, não apaga (decisão do dono, 2026-12-06).
  if (code === DR.badSession || code === DR.multideviceMismatch) return parar("sessao_invalida");
  if (tentativas >= max) return parar("reconexao_esgotada");
  return { reconectar: true, limparSessao: false, motivo: null, espera: code === DR.restartRequired ? 0 : 2000 };
}

// Handler do `connection.update` de UM socket. Separado do conectar() para os
// testes dispararem eventos com um socket falso.
function criarHandlerConexao({ slug, tenantDir, sock, state, DisconnectReason, jidDecode }) {
  return async (update) => {
    const { connection, qr, lastDisconnect } = update;
    const tt = tenants.get(slug);
    if (!tt) return;
    // Ignora eventos de um socket antigo já substituído (ex.: reconexão manual
    // rápida): o `close` do socket velho não pode mexer no socket novo nem
    // disparar reconexão fantasma.
    if (tt.sock !== sock) return;

    if (qr) {
      tt.status = "aguardando_qr";
      console.log(`\n[${slug}] 📲 QR disponível no painel.`);
      qrcodeTerminal.generate(qr, { small: true });
      try {
        tt.qrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
      } catch (e) {
        console.error(`[${slug}] Erro ao gerar QR:`, e.message);
      }
    }

    if (connection === "open") {
      tt.status = "conectado";
      tt.motivo = null;
      tt.qrDataUrl = null;
      tt.prontoEm = Date.now();
      tt.tentativas = 0;
      // Número do WhatsApp conectado (ex: "5511987654321:12@s.whatsapp.net" → "5511987654321")
      tt.numero = sock.user?.id ? (jidDecode(sock.user.id)?.user || null) : null;
      console.log(`[${slug}] 🤖 Bot ONLINE.`);
      waEstado.marcarConectado(slug).catch((e) => console.error(`[${slug}] wa-estado.marcarConectado:`, e.message));
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      tt.prontoEm = null;
      const d = decidirFechamento({
        code,
        pareado: !!state?.creds?.me?.id,
        fechandoManual: tt.fechandoManual,
        tentativas: tt.tentativas,
        DR: DisconnectReason,
      });

      if (!d.reconectar) {
        tt.status = "desligado";
        tt.sock = null;
        tt.qrDataUrl = null;
        if (tt.fechandoManual) { console.log(`[${slug}] ⏹️ Bot pausado.`); return; }
        if (d.limparSessao) {
          try {
            await limparSessao(slug);
            console.warn(`[${slug}] 🧹 Sessão encerrada pelo celular (401): sessão apagada, o próximo Conectar gera QR.`);
          } catch (e) {
            console.error(`[${slug}] Falha ao apagar a sessão encerrada:`, e.message);
          }
        }
        if (d.motivo) {
          tt.motivo = d.motivo;
          await waAviso.avisarQueda(slug, d.motivo, code).catch((e) => console.error(`[${slug}] wa-aviso:`, e.message));
        }
        console.warn(`[${slug}] ⚠️ Conexão encerrada (code ${code}${d.motivo ? ", " + d.motivo : ""}). Sem reconexão automática.`);
        return;
      }

      // Quedas transitórias / restartRequired (515, normal após o QR) → reconecta com teto.
      tt.tentativas++;
      console.log(`[${slug}] 🔄 Reconectando (${tt.tentativas}/${MAX_RECONEXOES}, code ${code})...`);
      tt.reconexaoTimer = setTimeout(() => {
        const cur = tenants.get(slug);
        if (cur) cur.reconexaoTimer = null;
        conectar(slug, tenantDir).catch((e) => console.error(`[${slug}] reconexão falhou:`, e.message));
      }, d.espera);
    }
  };
}

// Quantos bots estão conectados AGORA (varre o Map de sessões ativas). Barato:
// só olha o estado em memória, sem tocar no banco. Usado no diagnóstico master.
function contarConectados() {
  let n = 0;
  for (const t of tenants.values()) if (t && t.status === "conectado") n++;
  return n;
}

function iniciar(slug, tenantDir) {
  // Barra reentrância: `.sock` só é setado depois de vários await em conectar() — sem a
  // flag `conectando`, dois /conectar na janela abririam 2 sockets com as MESMAS
  // credenciais (connectionReplaced → risco de flag/ban do número).
  const existente = tenants.get(slug);
  if (existente && (existente.sock || existente.conectando)) return;

  const t = { sock: null, conectando: true, status: "iniciando", qrDataUrl: null, numero: null, prontoEm: null, fechandoManual: false, tentativas: 0, reconexaoTimer: null };
  tenants.set(slug, t);

  conectar(slug, tenantDir).catch((err) => {
    console.error(`[${slug}] ❌ Erro ao iniciar:`, err.message);
    const tt = tenants.get(slug);
    if (tt) { tt.status = "desligado"; tt.sock = null; tt.conectando = false; }
  });
}

async function conectar(slug, tenantDir) {
  const t = tenants.get(slug);
  if (!t) return;

  // Toda tentativa real de conexão limpa o estado de "fechamento manual" e qualquer
  // reconexão pendente — assim uma queda transitória posterior sempre reconecta
  // (sem ficar offline silencioso) e não fica timer fantasma agendado.
  t.fechandoManual = false;
  if (t.reconexaoTimer) { clearTimeout(t.reconexaoTimer); t.reconexaoTimer = null; }

  const { makeWASocket, fetchLatestBaileysVersion, Browsers, DisconnectReason, isJidUser, jidDecode } = await getBaileys();

  // Sessão persistida no Postgres (stateless — sem arquivo em disco).
  const { state, saveCreds } = await usePostgresAuthState(slug);

  // Versão do WhatsApp Web mais recente suportada pelo Baileys (com fallback
  // para a embutida se a busca remota falhar).
  let version;
  try { ({ version } = await fetchLatestBaileysVersion()); }
  catch (_) { version = undefined; }

  console.log(`[${slug}] 🔗 Iniciando conexão (Baileys${version ? ` WA v${version.join(".")}` : ""}).`);

  const sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.appropriate("Chrome"),
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });
  t.sock = sock;
  t.conectando = false; // socket criado → a partir daqui a guarda de `.sock` já protege

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", criarHandlerConexao({ slug, tenantDir, sock, state, DisconnectReason, jidDecode }));

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    // GOTCHA disparo em massa: só "notify" (tempo real). "append" = histórico.
    if (type !== "notify") return;

    for (const msg of messages) {
      try {
        if (!msg.message) continue;
        if (msg.key.fromMe) continue;

        const jid = msg.key.remoteJid || "";
        if (jid.endsWith("@g.us")) continue;        // grupos
        if (jid.endsWith("@broadcast")) continue;   // status / broadcast

        const tt = tenants.get(slug);
        if (!tt || tt.status !== "conectado") continue;
        if (tt.sock !== sock) continue; // socket órfão (corrida de conexão) não processa

        // Anti-flood: descarta rajada do mesmo remetente (mídia/spam) — evita N respostas
        // em segundos e reduz risco de ban do número.
        const agora = Date.now();
        if (agora - (ultimaMsg.get(jid) || 0) < FLOOD_MS) continue;
        if (ultimaMsg.size > 5000) ultimaMsg.clear(); // teto de memória (poda simples)
        ultimaMsg.set(jid, agora);

        const texto = msg.message.conversation
          || msg.message.extendedTextMessage?.text
          || "";

        // Chave de sessão inclui o slug para isolar clientes entre tenants.
        // Mantém remoteJid (identidade estável, mesmo quando é LID).
        const sessaoKey = `${slug}:${jid}`;
        const sessao = getSessao(sessaoKey);

        // No modo ATENDENTE o bot fica QUIETO — inclusive para mídia (não fala por cima
        // do atendente humano). Fora do ATENDENTE, orienta que só entende texto.
        if (!texto.trim()) {
          if (sessao.estado !== "ATENDENTE") {
            await sock.sendMessage(jid, { text: "Por enquanto eu entendo apenas *mensagens de texto* 🙂. Digite *menu* para começar." });
          }
          continue;
        }

        // Telefone real do cliente: o WhatsApp pode entregar o remoteJid como LID
        // (`<id>@lid`, identificador opaco ≠ telefone). O número fica em `senderPn`.
        // Preferir senderPn; senão remoteJid se já for phone JID; senão vazio.
        const phoneJid = msg.key.senderPn || (isJidUser(jid) ? jid : "");
        const telefone = phoneJid ? (jidDecode(phoneJid)?.user || "") : "";

        const { respostas } = await processarMensagem(jid, texto, sessao, tenantDir, telefone);
        for (const r of respostas) {
          if (r && r.trim()) {
            await sock.sendMessage(jid, { text: r });
            await new Promise((res) => setTimeout(res, 400));
          }
        }
      } catch (err) {
        console.error(`[${slug}] Erro ao processar mensagem:`, err.message);
      }
    }
  });
}

// `pausar`: o próprio dono clicou Desconectar. Fica gravado para o boot não religar
// e o painel mostrar "WhatsApp pausado" (não é queda: sem e-mail nem incidente).
// Os outros chamadores (suspensão, cancelamento, exclusão, reset) não pausam.
async function desconectar(slug, { pausar = false } = {}) {
  if (pausar) {
    await waEstado.marcarPausado(slug).catch((e) => console.error(`[${slug}] wa-estado.marcarPausado:`, e.message));
  }
  const t = tenants.get(slug);
  if (t && t.reconexaoTimer) { clearTimeout(t.reconexaoTimer); t.reconexaoTimer = null; }
  if (t && t.sock) {
    t.fechandoManual = true;
    try { t.sock.end(undefined); } catch (e) { /* ignora */ }
    t.sock = null;
  }
  if (t) { t.status = "desligado"; t.qrDataUrl = null; t.prontoEm = null; }
  console.log(`[${slug}] ⏹️ Bot pausado.`);
}

async function resetarSessao(slug, _tenantDir) {
  await desconectar(slug);
  await new Promise((r) => setTimeout(r, 1000));
  try {
    await limparSessao(slug); // apaga as linhas de wa_auth do tenant (Postgres)
    console.log(`[${slug}] 🧹 Sessão limpa.`);
  } catch (e) {
    throw new Error("Não foi possível apagar a sessão. Tente parar o bot e tentar de novo.");
  }
}

async function enviarMensagem(slug, para, texto) {
  const t = tenants.get(slug);
  if (!t || t.status !== "conectado" || !t.sock) {
    throw new Error("WhatsApp não conectado");
  }
  await t.sock.sendMessage(para, { text: texto });
}

module.exports = {
  iniciar, desconectar, resetarSessao, getEstado, getEstadoPainel, contarConectados, enviarMensagem,
  decidirFechamento, criarHandlerConexao, _tenants: tenants,
};
