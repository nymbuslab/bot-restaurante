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
const incidentes = require("./incidentes");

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
  if (t.status === "desligado" && t.recusaAtiva) estado.motivo = "whatsapp_recusado";
  return estado;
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
  t.recusaAtiva = existente?.recusaAtiva === true;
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

  sock.ev.on("connection.update", async (update) => {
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
      tt.recusaAtiva = false;
      tt.qrDataUrl = null;
      tt.prontoEm = Date.now();
      tt.tentativas = 0;
      // Número do WhatsApp conectado (ex: "5511987654321:12@s.whatsapp.net" → "5511987654321")
      tt.numero = sock.user?.id ? (jidDecode(sock.user.id)?.user || null) : null;
      console.log(`[${slug}] 🤖 Bot ONLINE.`);
    }

    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      tt.prontoEm = null;

      // Encerramento manual (desconectar/resetarSessao) — não reconecta.
      if (tt.fechandoManual) {
        tt.status = "desligado";
        tt.sock = null;
        console.log(`[${slug}] ⏹️ Bot pausado.`);
        return;
      }

      // Sessão inválida/substituída/banida — não adianta reconectar sozinho.
      const semReconexao = [
        DisconnectReason.loggedOut,
        DisconnectReason.connectionReplaced,
        DisconnectReason.forbidden,
        DisconnectReason.badSession,
        DisconnectReason.multideviceMismatch,
      ];
      if (semReconexao.includes(code)) {
        tt.status = "desligado";
        tt.sock = null;
        tt.qrDataUrl = null;
        if (code === DisconnectReason.forbidden && !tt.recusaAtiva) {
          tt.recusaAtiva = true;
          void incidentes.registrar("whatsapp_recusado", slug, { agruparPorMensagem: true });
        }
        console.warn(`[${slug}] ⚠️ Conexão encerrada (code ${code}) — sem reconexão automática.`);
        return;
      }

      // Quedas transitórias / restartRequired (515, normal após o QR) →
      // reconecta com teto.
      if (tt.tentativas >= MAX_RECONEXOES) {
        tt.status = "desligado";
        tt.sock = null;
        console.error(`[${slug}] 🛑 Reconexão esgotada após ${MAX_RECONEXOES} tentativas (code ${code}).`);
        return;
      }
      tt.tentativas++;
      const espera = code === DisconnectReason.restartRequired ? 0 : 2000;
      console.log(`[${slug}] 🔄 Reconectando (${tt.tentativas}/${MAX_RECONEXOES}, code ${code})...`);
      tt.reconexaoTimer = setTimeout(() => {
        const cur = tenants.get(slug);
        if (cur) cur.reconexaoTimer = null;
        conectar(slug, tenantDir).catch((e) => console.error(`[${slug}] reconexão falhou:`, e.message));
      }, espera);
    }
  });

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

async function desconectar(slug) {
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

module.exports = { iniciar, desconectar, resetarSessao, getEstado, contarConectados, enviarMensagem };
