// ============================================================
// SERVIDOR WEB — painel administrativo + API multi-tenant
// ============================================================

const express = require("express");
const compression = require("compression");
const path    = require("path");
const fs      = require("fs");
const crypto  = require("crypto");
const multer  = require("multer");
const helmet  = require("helmet");
const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit"); // normaliza IPv6 em /56
const QRCode  = require("qrcode");

const empresas = require("./empresas");
const auditoriaOperacional = require("./auditoria-operacional");
const equipe = require("./equipe");
const equipePermissoes = require("../public/equipe-permissoes");
const autorizacao = require("./autorizacao");
const rastroEquipe = require("./equipe-rastro");
const plataforma = require("./plataforma");
const store = require("./store");
const pedidos = require("./pedidos");
const caixa = require("./caixa");
const receber = require("./contas-receber");
const clientes = require("./clientes");
const auditoria = require("./auditoria");
const cep = require("./cep");
const frete = require("./frete");
const assets = require("./assets");
const mail = require("./email");
const db = require("./db");
const multiBot = require("./multi-bot");
const waEstado = require("./wa-estado");
const { supabaseAdmin, supabaseAnon, criarClienteAuthIsolado } = require("./supabase");
const stripeBilling = require("./stripe");
const { validarConfig, validarCardapio, tipoImagemPorAssinatura, validarDocumento, validarTelefone, normalizarTelefone, normalizarDocumento } = require("./validacao");
const formasPag = require("../public/pagamentos");
const { getSessao, resetSessao } = require("./sessoes");
const { processarMensagem, estaAberto } = require("./fluxo");
const cardapioWeb = require("./cardapio-web");
const estoque = require("../public/estoque"); // dual-mode Node/browser
const estoqueDb = require("./estoque-db"); // trilha de movimentação (estoque_movimentos)
const fornecedoresDb = require("./fornecedores-db"); // cadastro de fornecedores + identificadores + vínculo com o catálogo
const financeiroDb = require("./financeiro-db"); // contas financeiras + razão (transferência, estorno, conciliação)
const texto = require("../public/texto");     // dual-mode Node/browser (padroniza nomes)
const variacoesMod = require("../public/variacoes"); // normalizarVariacoes (dual-mode)
const gruposMod = require("../public/grupos");       // normalizarBiblioteca/resolverGrupos (dual-mode)
const pdv = require("./pdv");
const lancamento = require("./lancamento"); // fluxo comum de rodada com baixa de estoque
const { porteiroDePlano } = require("./porteiro-plano"); // exigeCaixa / exigePdv / exigeImpressao
const dashboardCalc = require("./dashboard-calc");
const mesas = require("./mesas");       // lógica pura (total/split/falta)
const mesasDb = require("./mesas-db");  // CRUD + recebimento parcial/fechamento
const impressaoFila = require("./impressao-fila"); // fila genérica consumida pelo agente
const incidentes = require("./incidentes"); // histórico de incidentes (monitoramento)
const Comanda = require("../public/comanda");      // dual-mode: monta as vias no servidor p/ enfileirar
const ComprovanteCaixa = require("../public/comprovante-caixa"); // comprovantes avulsos do caixa

const JANELA_REIMPRESSAO_CAIXA_MS = 5000;
const ultimasReimpressoesCaixa = new Map();

const app = express();
app.disable("x-powered-by");

// Atrás do proxy do Fly.io (1 hop): confia no X-Forwarded-* para obter o IP real
// do cliente (req.ip). Sem isso, o rate limit por IP agruparia todos no IP do proxy.
app.set("trust proxy", 1);

// ---- Cabeçalhos de segurança (helmet) + CSP ----
// A CSP libera só o necessário: Stripe (Payment Element), Google Fonts, Supabase
// (Auth/Storage) e ViaCEP (CEP). script-src SEM 'unsafe-inline' — todo JS é externo.
let SUPABASE_ORIGIN = "";
try { SUPABASE_ORIGIN = new URL(process.env.SUPABASE_URL || "").origin; } catch (_) { /* sem origem */ }
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://js.stripe.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", SUPABASE_ORIGIN].filter(Boolean),
      connectSrc: ["'self'", "https://api.stripe.com", SUPABASE_ORIGIN].filter(Boolean),
      frameSrc: ["'self'", "https://js.stripe.com", "https://hooks.stripe.com"],
      frameAncestors: ["'self'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
    },
  },
  // HSTS: o Fly já força HTTPS; reforça no navegador por 1 ano.
  hsts: { maxAge: 31536000, includeSubDomains: true },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  // COEP off: não bloquear recursos cross-origin legítimos (Stripe/Fonts/Supabase).
  crossOriginEmbedderPolicy: false,
}));

// ---- Health check (vivacidade) — usado pelo Fly para reciclar a máquina ----
// Público, sem auth, trabalho mínimo: prova que o processo responde (event loop
// vivo + servidor ouvindo). NÃO checa o Supabase de propósito — se o banco cair,
// reiniciar não resolve e só causaria restart em loop; o app deve seguir de pé
// esperando o banco voltar. Registrado cedo, fora de rate limit/auth.
app.get("/health", (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

// ---- Rate limiting (anti brute force / abuso) ----
// trust proxy acima garante req.ip correto atrás do Fly. Mensagens genéricas.
// Chave do rate limit: o IP REAL de quem chamou.
//
// `trust proxy` sozinho NÃO bastou atrás do Fly. Quando o `X-Forwarded-For` não
// vem com o hop que o `trust proxy: 1` espera, `req.ip` cai no IP interno do
// proxy — e aí a plataforma INTEIRA divide o mesmo balde. Na prática: 10
// tentativas de login a cada 15 minutos somando todos os restaurantes.
//
// Foi o que tirou um restaurante do ar em 2026-08-22. Os aparelhos de uma mesma
// loja (PDV, celular, tablet) foram deslogados juntos, tentaram entrar ao mesmo
// tempo, estouraram o balde — e o 429 travou também quem não tinha nada a ver.
// O sintoma enganava: cada login funcionava, a sessão era criada, e mesmo assim
// a tela dizia "muitas tentativas".
//
// O Fly manda o IP de origem em `Fly-Client-IP`; ele tem prioridade sobre o
// `req.ip`, que fica de reserva para rodar fora do Fly (local, outro host).
function chaveDoIp(req) {
  const fly = String((req.headers && req.headers["fly-client-ip"]) || "").trim();
  return ipKeyGenerator(fly || req.ip || "");
}

function limitador(windowMin, max, msg, chaveDoIpOuTenant = chaveDoIp) {
  return rateLimit({
    windowMs: windowMin * 60 * 1000,
    max,
    keyGenerator: chaveDoIpOuTenant,
    standardHeaders: true,
    legacyHeaders: false,
    message: { erro: msg },
  });
}
const TENTE_DEPOIS = "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
const loginLimiter      = limitador(15, 10, TENTE_DEPOIS); // login de restaurante
const adminLoginLimiter = limitador(15, 5,  TENTE_DEPOIS); // login master (mais rígido)
const cadastroLimiter   = limitador(60, 5,  "Muitos cadastros a partir deste IP. Tente novamente mais tarde.");
const assinaturaLimiter = limitador(15, 20, TENTE_DEPOIS); // setup-intent / checkout
const refreshLimiter    = limitador(15, 60, TENTE_DEPOIS); // renovação de sessão (~1x/h por usuário)
const adminRefreshLimiter = limitador(15, 20, TENTE_DEPOIS); // renovação do master — mais rígida (uma pessoa, um navegador), como o login master já é
const publicoLimiter    = limitador(15, 60, "Muitas requisições. Aguarde um momento e tente novamente."); // cardápio web público
const esqueciLimiter    = limitador(60, 5,  "Muitas solicitações de redefinição. Tente novamente mais tarde."); // esqueci a senha
const contaLimiter      = limitador(15, 10, TENTE_DEPOIS); // trocar senha/e-mail/excluir conta — anti brute-force da senha atual
const botLimiter        = limitador(15, 10, TENTE_DEPOIS); // conectar/resetar o bot — evita flood de reconexões (risco de ban do número)
const equipePinLimiter  = limitador(15, 30, TENTE_DEPOIS); // identificar por PIN (D-19, D-36); o bloqueio por pessoa (D-01) vem junto
const autorizarLimiter  = limitador(15, 30, TENTE_DEPOIS); // autorizar na hora por PIN (D-36), só quando a autorização vem no corpo
const downloadLimiter   = limitador(15, 15, TENTE_DEPOIS); // download público do .exe (proxy do GitHub) — anti-amplificação de banda

// ---- Webhook do Stripe — raw body, ANTES do express.json ----
// A verificação da assinatura (constructEvent) exige o corpo BRUTO; por isso
// esta rota usa express.raw e é registrada antes do parser JSON global.
app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeBilling.receberWebhook);

app.use(express.json({ limit: "1mb" }));
// Compressão gzip: o front é ~630 KB de JS/CSS crus + todo JSON de API — comprime
// ~75-80% (maior ganho de first paint/rede da plataforma). Antes do static p/ cobrir os assets.
app.use(compression());

// Defesa CSRF (camada extra ao SameSite=Lax): bloqueia mutações de API vindas de
// origem cruzada quando o navegador envia Origin/Referer. Clientes não-navegador
// (agente desktop, integrações server-side) normalmente não enviam esses headers.
app.use((req, res, next) => {
  if (![ "POST", "PUT", "PATCH", "DELETE" ].includes(req.method)) return next();
  if (req.path === "/api/stripe/webhook") return next(); // autenticado por assinatura Stripe
  const fonte = String(req.headers.origin || req.headers.referer || "");
  if (!fonte) return next();
  try {
    const origem = new URL(fonte);
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
    if (!host || origem.host.toLowerCase() !== host) {
      return res.status(403).json({ erro: "Origem não permitida." });
    }
  } catch {
    return res.status(403).json({ erro: "Origem não permitida." });
  }
  next();
});

// Cache-busting (sem build): as páginas HTML são servidas FRESCAS (Cache-Control:
// no-cache) com `?v=<versão>` injetado nos assets locais. A versão é um hash do
// conteúdo de TODOS os CSS/JS de public/ → muda a cada deploy real e é estável
// entre restarts do mesmo código. Assim o navegador pega os assets novos NA HORA
// (sem hard refresh), enquanto os assets versionados seguem cacheáveis. Este
// middleware precede o express.static para interceptar as páginas .html.
const PUBLIC_DIR = path.join(__dirname, "..", "public");
const ASSET_V = assets.versaoAssets(PUBLIC_DIR);
const _htmlCache = new Map();
function enviarHtml(res, arquivo) {
  try {
    let html = _htmlCache.get(arquivo);
    if (html == null) {
      html = assets.injetarVersao(fs.readFileSync(path.join(PUBLIC_DIR, arquivo), "utf8"), ASSET_V);
      if (arquivo === "cadastro.html") {
        html = html.replace('data-termos-versao=""', 'data-termos-versao="' + empresas.TERMOS_VERSAO + '"');
      }
      _htmlCache.set(arquivo, html);
    }
    res.set("Cache-Control", "no-cache").type("html").send(html);
  } catch (_) {
    res.status(404).send("Não encontrado.");
  }
}
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const rel = req.path === "/" ? "index.html" : req.path.replace(/^\/+/, "");
  if (!rel.endsWith(".html")) return next();
  const full = path.join(PUBLIC_DIR, rel);
  if (!full.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(full)) return next();
  enviarHtml(res, rel);
});

// Assets (CSS/JS/imagens): versionados via `?v` na URL, então cacheáveis. As
// páginas .html são tratadas acima (fora do static, sempre frescas).
app.use(express.static(PUBLIC_DIR, { maxAge: "1h" }));

// ---- Autenticação do restaurante: dono (JWT do Supabase Auth) ----
// O principal sempre chega às rotas com tenant, tipo de ator e permissões.
async function exigeAuth(req, res, next) {
  const cabecalho = String(req.headers["authorization"] || "");
  const token = cabecalho.startsWith("Bearer ") ? cabecalho.slice(7).trim() : "";
  let emp = null;
  let ator = null;
  try {
    emp = await empresas.resolverPorToken(token);
    if (emp) ator = { id: emp.userId, tipo: "dono", permissoes: ["*"] };
  } catch (e) {
    // Deixa rastro: o 500 aqui costuma ser soluço de conexão ao Postgres/Supabase
    // (resolverPorToken). Sem este log a causa some (visível no diagnóstico master).
    console.error("exigeAuth: falha ao resolver token —", e.message);
    // Registra o episódio para o histórico do master (best-effort, não bloqueia).
    incidentes.registrar("auth_500", e.message);
    return res.status(500).json({ erro: "Falha ao validar a sessão." });
  }
  if (!emp || !emp.ativo || !ator) return res.status(401).json({ erro: "Não autorizado" });
  // Preserve o aceite, o acesso aos próprios dados e o cancelamento da assinatura.
  const rota = req.path.toLowerCase().replace(/\/$/, "");
  const acessoConta = rota === "/api/conta/termos" || rota === "/api/conta/exportar" ||
    (rota === "/api/conta" && req.method === "DELETE") ||
    (rota === "/api/assinatura/portal" && req.method === "POST");
  const impressaoDePedidos = rota === "/api/agente/pendentes" || rota === "/api/agente/fila" ||
    /^\/api\/agente\/(pedidos|fila)\/[^/]+\/impresso$/.test(rota);
  if (empresas.TERMO_REACEITE_OBRIGATORIO && !acessoConta && !impressaoDePedidos && empresas.precisaReaceitarTermos(emp)) {
    return res.status(428).json({
      codigo: "termos_pendentes",
      erro: "Aceite os Termos de Uso atualizados para continuar.",
      versaoAtual: empresas.TERMOS_VERSAO,
    });
  }
  // Equipe ligada: quem age é a pessoa identificada no cookie (D-02, D-28). A
  // sessão é conferida a cada requisição, então desativar, trocar o papel ou
  // encerrar vale na hora (D-03). Nas rotas isentas o ator segue o dono (D-45).
  if (emp.equipeLigada && !isentaDeIdentificacao(rota)) {
    let sessao = null;
    try {
      sessao = await equipe.resolverSessao(emp.id, lerCookie(req, COOKIE_EQUIPE));
    } catch (e) {
      console.error("exigeAuth: falha ao conferir a pessoa —", e.message);
      return res.status(500).json({ erro: "Falha ao validar a sessão." });
    }
    if (!sessao) {
      return res.status(428).json({ codigo: "identificacao_necessaria", erro: "Escolha seu nome e digite seu PIN para continuar." });
    }
    ator = {
      id: sessao.usuario.id,
      tipo: "funcionario",
      nome: sessao.usuario.nome,
      papel: sessao.papel,
      admin: sessao.admin,
      permissoes: sessao.permissoes,
      descontoMaxPct: sessao.descontoMaxPct,
      sessaoId: sessao.sessaoId,
    };
  }
  req.slug = emp.slug;
  req.empresaId = emp.id;
  req.equipeLigada = emp.equipeLigada === true;
  req.ator = ator;
  req.tenantDir = empresas.tenantDir(emp.slug);
  // Aquece o cache de config/cardápio ANTES de liberar a rota. `getConfig` e
  // `getCardapio` são síncronos e LANÇAM com o cache frio, e o cache é por
  // processo: depois de todo deploy, a primeira requisição de cada tenant
  // estourava. `GET /api/dashboard` e `GET /api/mesas` devolviam 500 (confirmado
  // rodando) — o dono via erro, recarregava, funcionava, e ninguém ligava uma
  // coisa à outra. Deixar cada rota lembrar do `ensure` não funcionou: eram 29
  // leituras do cache para 16 chamadas.
  //
  // Idempotente: só custa um SELECT na primeira requisição de cada tenant.
  try {
    await store.ensure(req.tenantDir);
  } catch (e) {
    console.error("exigeAuth: falha ao carregar o tenant —", e.message);
    incidentes.registrar("tenant_load", e.message);
    return res.status(500).json({ erro: "Falha ao carregar os dados do restaurante." });
  }
  // O resto da requisição roda com ela no contexto: quem grava movimento de
  // caixa lê dali o ator, sem o rastro passar por cada assinatura (D-17).
  rastroEquipe.comRequisicao(req, () => next());
}

// Rotas que respondem sem pessoa identificada: o agente de impressão (D-04), o
// aceite dos Termos (D-45) e as que servem o próprio modal de identificação.
const COOKIE_EQUIPE = "equipe";
const ISENTAS_DE_IDENTIFICACAO = new Set([
  "/api/equipe/pessoas", "/api/equipe/identificar", "/api/equipe/estado", "/api/equipe/recuperar-pin", "/api/conta/termos",
]);
function isentaDeIdentificacao(rota) {
  return ISENTAS_DE_IDENTIFICACAO.has(rota) || rota.startsWith("/api/agente/");
}

// Régua única do porteiro e do atorPode. O dono do e-mail (Equipe desligada ou
// rota isenta) e o papel Admin passam em tudo; as 4 exclusivas do Admin nunca
// valem para outro papel, mesmo gravadas nele; o resto segue o papel (D-25, D-29).
function atorTem(ator, permissao) {
  if (!ator) return false;
  if (ator.tipo === "dono" || ator.admin === true) return true;
  if (equipePermissoes.EXCLUSIVAS_ADMIN.includes(permissao)) return false;
  return Array.isArray(ator.permissoes) && ator.permissoes.includes(permissao);
}

// Ações sensíveis (D-26): quem não tem a permissão pede o PIN de quem tem. O
// corpo JSON leva autorizacao: { usuarioId, pin }; só essas tentativas contam
// no limitador por IP (D-36), e o bloqueio por pessoa vem do domínio (D-01).
const ACAO_DA_PERMISSAO = {
  "pedidos.cancelar": "cancelar",
  "caixa.estornar": "estornar",
  "receber.estornar": "estornar_receber",
  "caixa.sangria": "sangria",
};

// Responde e devolve null quando não autoriza; devolve { id, nome } de quem
// autorizou. Usado pelo porteiro e pelas rotas que só sabem a ação depois de
// ler o corpo (desconto, A Prazo).
async function autorizacaoNaRota(req, res, acao, contexto) {
  const permissao = autorizacao.ACOES[acao].permissao;
  const pedido = (req.body || {}).autorizacao;
  if (!pedido || typeof pedido !== "object") {
    const corpo = { codigo: "autorizacao_necessaria", acao, permissao, erro: "Essa ação precisa da autorização de quem pode liberar." };
    if (contexto && contexto.pct !== undefined) corpo.pct = contexto.pct;
    if (contexto && contexto.alvo) corpo.alvo = contexto.alvo;
    res.status(403).json(corpo);
    return null;
  }
  let passou = false;
  await autorizarLimiter(req, res, () => { passou = true; });
  if (!passou) return null;
  try {
    return await equipe.autorizar(req.empresaId, { usuarioId: pedido.usuarioId, pin: pedido.pin, acao, contexto });
  } catch (e) {
    if (e && e.status && e.status < 500) {
      const corpo = { erro: e.message };
      if (e.tentativas !== undefined) corpo.tentativas = e.tentativas;
      if (e.bloqueadoAte) corpo.bloqueadoAte = e.bloqueadoAte;
      res.status(e.status).json(corpo);
    } else {
      console.error("autorizacao:", e && e.message);
      res.status(500).json({ erro: "Não foi possível conferir a autorização. Tente de novo." });
    }
    return null;
  }
}

// Alvo do 403 nas rotas de pedido: o número que o operador vê na tela.
function alvoPedido(tipo, param) {
  return async (req) => {
    const p = await pedidos.lerPorId(req.tenantDir, Number(req.params[param]));
    return p && p.numero != null ? { tipo, numero: p.numero } : null;
  };
}

// req.autorizador = { id, nome } só quando a autorização foi usada.
// `autorizavel(req)` restringe a oferta a parte da rota: o movimento de caixa
// aceita PIN na sangria, não no suprimento (D-05). Fora dela, recusa seca.
// `alvo(req)` diz no 403 o que está sendo autorizado ({ tipo, numero }), para o
// modal mostrar "Cancelar pedido #39" (P-08). Só roda quando o 403 vai sair.
function exigePermissaoOuAutorizacao(permissao, { autorizavel = () => true, alvo = null } = {}) {
  const acao = ACAO_DA_PERMISSAO[permissao];
  if (!acao) throw new Error("exigePermissaoOuAutorizacao: permissão sem ação sensível: " + permissao);
  return async (req, res, next) => {
    req.autorizador = null;
    if (atorTem(req.ator, permissao)) return next();
    if (!autorizavel(req)) return negarPermissao(req, res, permissao);
    let contexto;
    if (alvo && !(req.body && req.body.autorizacao)) {
      contexto = { alvo: await alvo(req).catch(() => null) };
    }
    const quem = await autorizacaoNaRota(req, res, acao, contexto);
    if (!quem) return;
    req.autorizador = quem;
    next();
  };
}

async function negarPermissao(req, res, permissao) {
  try {
    await auditoriaOperacional.registrar(db, { empresaId: req.empresaId, ator: req.ator, evento: "permissao_negada", detalhe: { permissao, rota: req.route && req.route.path, metodo: req.method } });
  } catch (e) { console.error("auditoria de permissao:", e.message); }
  res.status(403).json({ erro: "Você não tem permissão para esta ação." });
}

function exigePermissao(permissao) {
  return async (req, res, next) => {
    if (!atorTem(req.ator, permissao)) return negarPermissao(req, res, permissao);
    next();
  };
}

// Gate de assinatura: exige trial/assinatura em dia (além do exigeAuth).
// Protege a ação que de fato presta o serviço (ligar o bot). Responde 402
// (Payment Required) quando o acesso não está liberado.
async function exigeAssinatura(req, res, next) {
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!empresas.acessoLiberado(emp)) {
      return res.status(402).json({ erro: "Assinatura inativa. Ative seu plano para usar o bot." });
    }
    next();
  } catch (e) {
    res.status(500).json({ erro: "Falha ao validar a assinatura." });
  }
}

// ---- Autenticação SUPER-ADMIN (conta master) ----
// O master é um usuário do Supabase Auth (como os restaurantes), reconhecido
// como super-admin por uma ALLOWLIST de e-mail: `master_email` (plataforma_config,
// editável) com bootstrap na env SUPERADMIN_EMAIL. Quem loga com esse e-mail vira
// super-admin; qualquer outro usuário Supabase (restaurante) NÃO entra no /api/admin/*.
// Sem token em memória — o JWT do Supabase é validado localmente (jose/JWKS).
const SUPERADMIN_EMAIL       = (process.env.SUPERADMIN_EMAIL || "").trim().toLowerCase();
const SUPERADMIN_CONFIGURADO = Boolean(SUPERADMIN_EMAIL);
const SUPERADMIN_MFA_OBRIGATORIO = process.env.SUPERADMIN_MFA_OBRIGATORIO === "1";

// E-mail do master (allowlist): banco tem prioridade; env é o bootstrap.
async function masterEmail() {
  let email = SUPERADMIN_EMAIL;
  try { const m = await plataforma.obterMaster(); if (m && m.email) email = m.email.trim().toLowerCase(); }
  catch (_) { /* sem banco → usa env */ }
  return email;
}

// Informações da plataforma (Nymbus) expostas ao painel do cliente.
// Por ora vêm de env; no futuro, a aba "Nymbus" do painel master alimenta isto.
// Só dígitos (formato wa.me): ex. SUPORTE_WHATSAPP=5511999999999
const SUPORTE_WHATSAPP = (process.env.SUPORTE_WHATSAPP || "").replace(/\D/g, "");

if (!SUPERADMIN_CONFIGURADO) {
  console.warn("⚠️  Super-admin não configurado (defina SUPERADMIN_EMAIL = e-mail do master). Rotas /api/admin/* desativadas até configurar.");
}

// Valida o JWT do Supabase e exige que o e-mail seja o do master (allowlist).
async function exigeIdentidadeMaster(req, res, next) {
  // O interruptor da env vale para as ROTAS, não só para o login. `masterEmail()`
  // cai no banco quando a env some, então sem esta linha tirar `SUPERADMIN_EMAIL`
  // fazia o login responder 503 enquanto quem já estava dentro seguia entrando:
  // fechava a porta da frente e deixava a lateral aberta.
  if (!SUPERADMIN_CONFIGURADO) return res.status(503).json({ erro: "Super-admin não configurado no servidor." });
  try {
    const token = String(req.headers.authorization || "").match(/^Bearer (\S+)$/i)?.[1];
    const info = await empresas.emailDoToken(token);
    const alvo = await masterEmail();
    if (!info || !alvo || info.email !== alvo) return res.status(401).json({ erro: "Não autorizado" });
    req.adminEmail = info.email;
    req.adminUserId = info.id;
    req.adminToken = token;
    req.adminAal = info.aal;
    next();
  } catch (e) {
    res.status(401).json({ erro: "Não autorizado" });
  }
}

function exigeSuperAdmin(req, res, next) {
  return exigeIdentidadeMaster(req, res, async () => {
    if (req.adminAal === "aal2") return next();
    if (!SUPERADMIN_MFA_OBRIGATORIO) {
      // A configuração de implantação permite cadastrar o primeiro fator.
      // Depois disso, a senha sozinha nunca libera as rotas administrativas.
      try {
        const { data, error } = await supabaseAnon.auth.getUser(req.adminToken);
        if (error || data.user?.id !== req.adminUserId) return res.status(401).json({ erro: "Sessão expirada." });
        if (!data.user.factors?.some((fator) => fator.status === "verified")) return next();
      } catch {
        return res.status(503).json({ erro: "Não foi possível conferir a sessão de administração." });
      }
    }
    return res.status(403).json({ erro: "Verifique o código do autenticador para continuar.", codigo: "mfa_necessario" });
  });
}

function auditarAlteracaoAdmin(req, evento, slug, detalhe = {}) {
  return auditoria.registrar(evento, slug, { ...detalhe, adminUserId: req.adminUserId });
}

// ---- Rotas públicas ----

app.post("/api/cadastro", cadastroLimiter, async (req, res) => {
  try {
    const { nome, email, senha, aceite, versaoTermos } = req.body || {};
    if (!nome || !email || !senha) return res.status(400).json({ erro: "Preencha todos os campos." });
    if (senha.length < 6) return res.status(400).json({ erro: "Senha deve ter pelo menos 6 caracteres." });
    if (aceite !== true) return res.status(400).json({ erro: "É necessário aceitar os Termos de Uso e a Política de Privacidade." });
    if (versaoTermos !== empresas.TERMOS_VERSAO) {
      return res.status(409).json({ erro: "Recarregue o cadastro e leia a versão atual dos Termos de Uso antes de aceitar." });
    }
    const empresa = await empresas.cadastrar({ nome, email, senha, aceite });
    mail.boasVindas(email, empresa.nome).catch((e) => console.error("email boas-vindas:", e.message));
    res.json({ ok: true, slug: empresa.slug, nome: empresa.nome });
  } catch (e) {
    // Mensagem genérica e uniforme: NÃO confirma se o e-mail já existe (anti-enumeração).
    // A dica "faça login" aparece em qualquer erro, então não vaza existência de conta.
    // O detalhe real (ex.: "E-mail já cadastrado") fica só no log do servidor.
    console.error("cadastro:", e.message);
    res.status(400).json({ erro: "Não foi possível concluir o cadastro. Verifique os dados ou, se já tiver conta, faça login." });
  }
});

// ---- Sessão via cookie httpOnly (refresh token) ----
// O refresh token (longevo) vive num cookie httpOnly+Secure+SameSite=Lax — o JS
// NÃO o lê (imune a XSS). O access token (JWT, ~1h) fica só na memória do front.
// `rt` = refresh token; `rtl` = flag "lembrar" (controla a validade do cookie).
const COOKIE_RT = "rt", COOKIE_RTL = "rtl", COOKIE_SESS = "sess";
const LEMBRAR_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias

function lerCookie(req, nome) {
  const raw = req.headers.cookie || "";
  for (const par of raw.split(";")) {
    const i = par.indexOf("=");
    if (i === -1) continue;
    if (par.slice(0, i).trim() === nome) return decodeURIComponent(par.slice(i + 1).trim());
  }
  return "";
}
function cookieSeguro(req) {
  return !!req.secure || process.env.NODE_ENV === "production";
}
function opcoesCookie(req, lembrar) {
  const o = { httpOnly: true, secure: cookieSeguro(req), sameSite: "lax", path: "/api" };
  if (lembrar) o.maxAge = LEMBRAR_MS; // persistente; sem isso = cookie de sessão (some ao fechar)
  return o;
}
function setSessaoCookies(req, res, refreshToken, lembrar) {
  res.cookie(COOKIE_RT, refreshToken, opcoesCookie(req, lembrar));
  res.cookie(COOKIE_RTL, lembrar ? "1" : "0", opcoesCookie(req, lembrar));
  // Cookie de PRESENÇA (NÃO-httpOnly, path "/"): o front lê pra decidir se tenta
  // retomar a sessão em login.html/landing (evita chamar /api/refresh à toa).
  // Não guarda nada sensível — só "1"; o refresh token segue httpOnly intocado.
  const oSess = { secure: cookieSeguro(req), sameSite: "lax", path: "/" };
  if (lembrar) oSess.maxAge = LEMBRAR_MS;
  res.cookie(COOKIE_SESS, "1", oSess);
}
function limparSessaoCookies(req, res) {
  const o = { httpOnly: true, secure: cookieSeguro(req), sameSite: "lax", path: "/api" };
  res.clearCookie(COOKIE_RT, o);
  res.clearCookie(COOKIE_RTL, o);
  res.clearCookie(COOKIE_SESS, { secure: cookieSeguro(req), sameSite: "lax", path: "/" });
}

app.post("/api/login", loginLimiter, async (req, res) => {
  try {
    const { email, senha, lembrar } = req.body || {};
    const r = await empresas.autenticar(email, senha);
    if (!r) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
    setSessaoCookies(req, res, r.refreshToken, !!lembrar); // refresh token só no cookie
    res.json({
      token: r.token, slug: r.slug, nome: r.nome,
      onboardingConcluido: r.onboardingConcluido, onboardingEtapa: r.onboardingEtapa,
      reaceiteNecessario: r.reaceiteNecessario,
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao entrar. Tente de novo." });
  }
});

// Renova a sessão: lê o refresh token do COOKIE, devolve um access token novo e
// ROTACIONA o cookie. Evita o logout automático e mantém o "lembrar de mim".
app.post("/api/refresh", refreshLimiter, async (req, res) => {
  try {
    const r = await empresas.renovarSessao(lerCookie(req, COOKIE_RT));
    if (!r) {
      limparSessaoCookies(req, res);
      return res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });
    }
    const lembrar = lerCookie(req, COOKIE_RTL) === "1";
    setSessaoCookies(req, res, r.refreshToken, lembrar);
    res.json({ token: r.token, slug: r.slug, nome: r.nome, onboardingConcluido: r.onboardingConcluido, reaceiteNecessario: r.reaceiteNecessario });
  } catch (e) {
    res.status(401).json({ erro: "Sessão expirada. Faça login novamente." });
  }
});

// ---- Agente de impressão desktop ----
// Diferente do painel (que guarda o refresh em cookie httpOnly), o agente é um app
// Electron e guarda o refresh no cofre do SO → devolvemos o refresh NO CORPO.
app.post("/api/agente/login", loginLimiter, async (req, res) => {
  try {
    const { email, senha } = req.body || {};
    const r = await empresas.autenticar(email, senha);
    if (!r) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
    res.json({ token: r.token, refresh: r.refreshToken, slug: r.slug, nome: r.nome });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao entrar. Tente de novo." });
  }
});

app.post("/api/agente/refresh", refreshLimiter, async (req, res) => {
  try {
    const r = await empresas.renovarSessao((req.body || {}).refresh);
    if (!r) return res.status(401).json({ erro: "Sessão expirada. Entre novamente." });
    res.json({ token: r.token, refresh: r.refreshToken, slug: r.slug, nome: r.nome });
  } catch (e) {
    res.status(401).json({ erro: "Sessão expirada. Entre novamente." });
  }
});

// Pedidos novos (cardápio web) que o agente ainda não imprimiu — alvo do polling.
app.get("/api/agente/pendentes", exigeAuth, async (req, res) => {
  if (!(await exigeImpressao(req, res))) return;
  try {
    res.json(await pedidos.pendentes(req.tenantDir, req.query.agente)); // `agente` = id da sessão (claim)
  } catch (e) {
    res.status(500).json({ erro: "Falha ao consultar pendentes." });
  }
});

// O agente confirma que imprimiu (idempotente): não reimprime em reinício/2 agentes.
app.post("/api/agente/pedidos/:numero/impresso", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  try {
    const marcado = await pedidos.marcarImpresso(req.tenantDir, req.params.numero);
    res.json({ ok: true, marcado });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao marcar como impresso." });
  }
});

// Fila GENÉRICA (PDV/Mesas/Caixa/reimpressão): cada item já traz o TEXTO das vias.
app.get("/api/agente/fila", exigeAuth, async (req, res) => {
  try {
    const completo = (await empresas.buscarPorSlug(req.slug))?.plano === "completo";
    if (!completo && !await receber.temHistorico(req.empresaId)) {
      if (!(await exigeImpressao(req, res))) return;
    }
    res.json(await impressaoFila.pendentes(req.tenantDir, req.query.agente, completo ? null : "recebimento-conta"));
  } catch (e) {
    res.status(500).json({ erro: "Falha ao consultar a fila." });
  }
});

app.post("/api/agente/fila/:id/impresso", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  try {
    const marcado = await impressaoFila.marcarImpresso(req.tenantDir, req.params.id);
    res.json({ ok: true, marcado });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao marcar a fila como impressa." });
  }
});

// Download do agente de impressão (Windows). O binário mora no GitHub Releases (repo
// público) — não no container. Esta rota faz PROXY: busca o .exe da última release e
// repassa o stream, então o usuário só vê a URL do painel (nunca github.com). Nome do
// asset carrega a versão; resolvemos via API e cacheamos por 10min (rate limit anônimo).
const GH_REPO_AGENTE = "nymbuslab/bot-restaurante";
let _agenteCache = { url: null, versao: null, exp: 0 };
async function resolverAssetAgente() {
  if (_agenteCache.url && _agenteCache.exp > Date.now()) return _agenteCache;
  const r = await fetch(`https://api.github.com/repos/${GH_REPO_AGENTE}/releases/latest`, {
    headers: { "User-Agent": "nymbus-app", Accept: "application/vnd.github+json" },
  });
  if (!r.ok) throw new Error("release lookup " + r.status);
  const rel = await r.json();
  const asset = (rel.assets || []).find((a) => /\.exe$/i.test(a.name || ""));
  if (!asset) throw new Error("sem asset .exe na release");
  _agenteCache = { url: asset.browser_download_url, versao: String(rel.tag_name || "").replace(/^v/, ""), exp: Date.now() + 10 * 60 * 1000 };
  return _agenteCache;
}

app.get("/downloads/nymbus-impressora.exe", downloadLimiter, async (req, res) => {
  try {
    const { url } = await resolverAssetAgente();
    const dl = await fetch(url, { headers: { "User-Agent": "nymbus-app" } });
    if (!dl.ok || !dl.body) return res.status(404).send("Instalador indisponível no momento.");
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", 'attachment; filename="Nymbus Impressora Setup.exe"');
    const len = dl.headers.get("content-length");
    if (len) res.setHeader("Content-Length", len);
    require("stream").Readable.fromWeb(dl.body).pipe(res);
  } catch (e) {
    console.error("download agente:", e.message);
    res.status(404).send("Instalador indisponível no momento.");
  }
});

// Versão atual do agente publicada (para o painel exibir e detectar desatualização).
app.get("/api/agente/versao-publicada", async (req, res) => {
  try {
    const { versao } = await resolverAssetAgente();
    res.json({ versao: versao || null });
  } catch (e) {
    res.json({ versao: null });
  }
});

// Logout: descarta o cookie de sessão (o access token só vivia na memória do front).
// Sair de verdade: limpar o cookie só some com a chave da porta, não tranca a
// porta. O refresh token do Supabase seguia válido por até 30 dias, então
// "sair" num computador emprestado não tirava ninguém de lugar nenhum.
// `signOut(jwt, 'local')` derruba a sessão DESTE aparelho; o access token já
// emitido vale até o `exp` (~1h), mas sem refresh não há renovação.
// Best-effort: o logout NUNCA pode falhar por causa disto, senão a pessoa fica
// presa numa sessão que ela pediu para encerrar.
app.post("/api/logout", async (req, res) => {
  const token = (req.headers["authorization"] || "").replace("Bearer ", "");
  // Com a Equipe, Sair encerra também a pessoa deste aparelho (D-33). Antes do
  // signOut, enquanto o JWT ainda resolve a empresa. Best-effort, como o resto.
  const tokenPessoa = lerCookie(req, COOKIE_EQUIPE);
  if (token && tokenPessoa) {
    try {
      const emp = await empresas.resolverPorToken(token);
      if (emp) await equipe.encerrarSessao(emp.id, tokenPessoa);
    } catch (e) {
      console.error("logout: falha ao encerrar a pessoa —", e && e.message);
    }
  }
  if (tokenPessoa) limparCookieEquipe(req, res);
  if (token) {
    try {
      // "local" (só esta sessão), NÃO "global".
      //
      // A conta de um restaurante é COMPARTILHADA entre os aparelhos: o PDV do
      // balcão, o celular do dono, o tablet do salão. O "global" derrubava todos
      // quando UMA pessoa clicava em Sair — foi o que causou o incidente de
      // 2026-08-22. O objetivo original continua atendido: sair no computador
      // emprestado invalida aquele refresh token, que era o furo real. Derrubar
      // TODA a credencial segue existindo onde faz sentido: no reset de senha
      // (`revogarTodasSessoes`) e na troca de credencial (`others`).
      await supabaseAdmin.auth.admin.signOut(token, "local");
    } catch (e) {
      console.error("logout: falha ao revogar sessão —", e && e.message);
    }
  }
  limparSessaoCookies(req, res);
  res.json({ ok: true });
});

// ---- Equipe: identificação da pessoa (D-02, D-16, D-28) ----
// A pessoa viaja no cookie httpOnly `equipe`, com o token opaco que o banco só
// guarda como SHA-256. O JWT do e-mail continua sendo o login da loja (D-18).
function opcoesCookieEquipe(req) {
  return { httpOnly: true, secure: cookieSeguro(req), sameSite: "lax", path: "/api" };
}
function limparCookieEquipe(req, res) {
  res.clearCookie(COOKIE_EQUIPE, opcoesCookieEquipe(req));
}

// Erro de regra do domínio sai com o status e a frase dele; o resto vira 500.
function responderErroEquipe(res, e, padrao) {
  if (e && e.status && e.status < 500) return res.status(e.status).json({ erro: e.message });
  console.error("equipe:", e && e.message);
  return res.status(500).json({ erro: padrao });
}

const EQUIPE_DESLIGADA = "A Equipe está desligada nesta loja.";

app.get("/api/equipe/pessoas", exigeAuth, async (req, res) => {
  try {
    // ?acao=cancelar (e &pct= no desconto): só quem pode autorizar (P-04).
    const q = req.query || {};
    const filtro = typeof q.acao === "string" && q.acao ? { acao: q.acao, pct: Number(q.pct) || 0 } : {};
    res.json({ pessoas: await equipe.listarPessoas(req.empresaId, filtro) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível carregar a equipe.");
  }
});

app.post("/api/equipe/identificar", equipePinLimiter, exigeAuth, async (req, res) => {
  if (!req.equipeLigada) return res.status(409).json({ erro: EQUIPE_DESLIGADA });
  const { usuarioId, pin } = req.body || {};
  try {
    const r = await equipe.identificar(req.empresaId, usuarioId, pin);
    if (!r.ok && r.bloqueado) {
      return res.status(423).json({
        erro: "Usuário bloqueado por excesso de tentativas. Espere alguns minutos ou peça a um Admin para liberar.",
        bloqueadoAte: r.bloqueadoAte,
      });
    }
    if (!r.ok) return res.status(401).json({ erro: "PIN incorreto. Confira e tente de novo.", tentativas: r.tentativas });
    // Quem estava identificado neste aparelho sai antes de a nova pessoa entrar.
    const anterior = lerCookie(req, COOKIE_EQUIPE);
    if (anterior) await equipe.encerrarSessao(req.empresaId, anterior);
    res.cookie(COOKIE_EQUIPE, r.token, opcoesCookieEquipe(req));
    res.json({ ok: true, usuario: r.usuario });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível identificar. Tente de novo.");
  }
});

// Trocar usuário encerra só a pessoa; a tela e o login da loja ficam (D-15).
app.post("/api/equipe/trocar", exigeAuth, async (req, res) => {
  try {
    await equipe.encerrarSessao(req.empresaId, lerCookie(req, COOKIE_EQUIPE));
  } catch (e) {
    return responderErroEquipe(res, e, "Não foi possível trocar de usuário. Tente de novo.");
  }
  limparCookieEquipe(req, res);
  res.json({ ok: true });
});

// ---- Equipe: pessoas (só com equipe.gerenciar, que é do Admin) ----
const gerenciaEquipe = exigePermissao("equipe.gerenciar");

app.get("/api/equipe/usuarios", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    res.json({ usuarios: await equipe.listarUsuarios(req.empresaId) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível carregar a equipe.");
  }
});

app.post("/api/equipe/usuarios", exigeAuth, gerenciaEquipe, async (req, res) => {
  const { nome, pin, papelId } = req.body || {};
  try {
    res.status(201).json({ usuario: await equipe.criarUsuario(req.empresaId, { nome, pin, papelId }) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível cadastrar a pessoa. Tente de novo.");
  }
});

app.put("/api/equipe/usuarios/:id", exigeAuth, gerenciaEquipe, async (req, res) => {
  const { nome, pin, papelId } = req.body || {};
  try {
    res.json({ usuario: await equipe.editarUsuario(req.empresaId, req.params.id, { nome, pin, papelId }) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível salvar a pessoa. Tente de novo.");
  }
});

app.post("/api/equipe/usuarios/:id/pin", exigeAuth, gerenciaEquipe, async (req, res) => {
  const pin = (req.body || {}).pin;
  if (typeof pin !== "string" || pin === "") return res.status(400).json({ erro: "O PIN tem 6 números." });
  try {
    res.json({ usuario: await equipe.editarUsuario(req.empresaId, req.params.id, { pin }) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível redefinir o PIN. Tente de novo.");
  }
});

app.post("/api/equipe/usuarios/:id/ativar", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    res.json({ usuario: await equipe.ativarUsuario(req.empresaId, req.params.id) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível ativar a pessoa. Tente de novo.");
  }
});

app.post("/api/equipe/usuarios/:id/desativar", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    res.json({ usuario: await equipe.desativarUsuario(req.empresaId, req.params.id) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível desativar a pessoa. Tente de novo.");
  }
});

app.post("/api/equipe/usuarios/:id/desbloquear", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    await equipe.desbloquear(req.empresaId, req.params.id, req.ator);
    res.json({ ok: true });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível liberar a pessoa. Tente de novo.");
  }
});

app.delete("/api/equipe/usuarios/:id", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    await equipe.excluirUsuario(req.empresaId, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível excluir a pessoa. Tente de novo.");
  }
});

// ---- Equipe: estado, ligar e desligar (D-02, D-12, D-35, D-40) ----
// Rota isenta: o painel pergunta aqui se precisa abrir o modal e quem está
// identificado neste aparelho. Com a Equipe desligada, eu é null.
app.get("/api/equipe/estado", exigeAuth, async (req, res) => {
  if (!req.equipeLigada) return res.json({ ligada: false, eu: null });
  try {
    const s = await equipe.resolverSessao(req.empresaId, lerCookie(req, COOKIE_EQUIPE));
    res.json({
      ligada: true,
      eu: s ? { nome: s.usuario.nome, papel: s.papel.nome, permissoes: s.permissoes, descontoMaxPct: s.descontoMaxPct } : null,
    });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível conferir a Equipe.");
  }
});

// Esqueci meu PIN (D-37): rota isenta, então o ator é o dono do e-mail. A
// senha da loja é o que prova que quem pede responde pela conta. Mesmo
// limitador das outras rotas que conferem a senha atual.
app.post("/api/equipe/recuperar-pin", contaLimiter, exigeAuth, async (req, res) => {
  if (!req.equipeLigada) return res.status(409).json({ erro: EQUIPE_DESLIGADA });
  const { usuarioId, senha, novoPin } = req.body || {};
  if (typeof novoPin !== "string" || !/^\d{6}$/.test(novoPin)) return res.status(400).json({ erro: "O PIN tem 6 números." });
  if (typeof senha !== "string" || !senha) return res.status(400).json({ erro: "Digite a senha do e-mail da loja." });
  try {
    if (!(await empresas.conferirSenha(req.slug, senha))) {
      // codigo: o painel não renova a sessão nem repete a senha por causa deste 401.
      return res.status(401).json({ erro: "Senha incorreta. Use a senha do e-mail da loja.", codigo: "senha_incorreta" });
    }
    await equipe.redefinirPinAdmin(req.empresaId, usuarioId, novoPin, req.ator);
    res.json({ ok: true });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível redefinir o PIN. Tente de novo.");
  }
});

// Vale em qualquer plano. Com a Equipe desligada quem chama é o dono do e-mail.
app.post("/api/equipe/ligar", exigeAuth, gerenciaEquipe, async (req, res) => {
  const { nome, pin } = req.body || {};
  try {
    res.json(await equipe.ligar(req.empresaId, { nome, pin }));
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível ligar a Equipe. Tente de novo.");
  }
});

app.post("/api/equipe/desligar", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    res.json(await equipe.desligar(req.empresaId));
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível desligar a Equipe. Tente de novo.");
  }
});

// ---- Equipe: papéis (só com equipe.gerenciar) ----
// A mudança vale na próxima requisição de quem já está identificado: a sessão
// lê papel e permissões do banco a cada uso (D-03).
app.get("/api/equipe/papeis", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    res.json({ papeis: await equipe.listarPapeis(req.empresaId) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível carregar os papéis.");
  }
});

app.post("/api/equipe/papeis", exigeAuth, gerenciaEquipe, async (req, res) => {
  const { nome, permissoes, descontoMaxPct } = req.body || {};
  try {
    res.status(201).json({ papel: await equipe.criarPapel(req.empresaId, { nome, permissoes, descontoMaxPct }) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível criar o papel. Tente de novo.");
  }
});

app.put("/api/equipe/papeis/:id", exigeAuth, gerenciaEquipe, async (req, res) => {
  const { nome, permissoes, descontoMaxPct } = req.body || {};
  try {
    res.json({ papel: await equipe.editarPapel(req.empresaId, req.params.id, { nome, permissoes, descontoMaxPct }) });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível salvar o papel. Tente de novo.");
  }
});

app.delete("/api/equipe/papeis/:id", exigeAuth, gerenciaEquipe, async (req, res) => {
  try {
    await equipe.excluirPapel(req.empresaId, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    responderErroEquipe(res, e, "Não foi possível excluir o papel. Tente de novo.");
  }
});

// ---- Assinatura (Stripe) — rotas do restaurante ----

function baseUrlDe(req) {
  return `${req.headers["x-forwarded-proto"] || req.protocol}://${req.get("host")}`;
}

// Inicia o trial de 7 dias: abre a Checkout Session (coleta cartão) e devolve a URL.
app.post("/api/assinatura/checkout", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    const url = await stripeBilling.criarCheckout({
      slug: emp.slug, nome: emp.nome, email: emp.email,
      stripeCustomerId: emp.stripeCustomerId, baseUrl: baseUrlDe(req),
    });
    res.json({ url });
  } catch (e) {
    console.error("checkout:", e.message);
    res.status(500).json({ erro: "Não foi possível iniciar o pagamento." });
  }
});

// Abre o Customer Portal (trocar cartão / cancelar / ver faturas).
// Troca de plano (upgrade/downgrade) de uma assinatura viva, com proration.
app.post("/api/assinatura/plano", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  const plano = req.body && req.body.plano;
  if (plano !== "essencial" && plano !== "completo") return res.status(400).json({ erro: "Plano inválido." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeSubscriptionId) return res.status(400).json({ erro: "Ative um plano antes de trocar." });
    if (empresas.planoDe(emp) === plano) return res.json({ ok: true, jaNoPlano: true });
    // Rebaixar com raio/bairro e taxa fixa zero exige a taxa ANTES da troca
    // (feature 001, RN-F06): sem ela a Entrega ficaria indisponível sem o dono ter
    // visto. Conferido aqui, não só no modal, para um request direto não escapar.
    if (plano === "essencial") {
      await store.ensure(req.tenantDir);
      const cfg = store.getConfig(req.tenantDir) || {};
      const decisao = frete.taxaNoRebaixamento(cfg, req.body && req.body.taxaFixa);
      if (!decisao.ok) {
        return res.status(409).json({ erro: "Informe a taxa de entrega fixa para mudar para o Essencial.", precisaTaxaFixa: true, modo: decisao.modo });
      }
      if (decisao.gravarTaxaFixa) {
        // Gravada antes da troca: se o provedor falhar, a taxa fica e o plano não
        // muda, o que não altera a cobrança de quem segue no Completo (roadmap §4).
        const novo = JSON.parse(JSON.stringify(cfg));
        novo.atendimento = Object.assign({}, novo.atendimento, { taxaEntrega: decisao.gravarTaxaFixa });
        if (novo.frete && novo.frete.taxaFixa != null) novo.frete.taxaFixa = decisao.gravarTaxaFixa;
        await store.setConfig(req.tenantDir, novo);
      }
    }
    await stripeBilling.trocarPlano(emp.slug, emp.stripeSubscriptionId, plano);
    res.json({ ok: true });
  } catch (e) {
    console.error("trocar plano:", e.message);
    res.status(500).json({ erro: "Não foi possível trocar de plano. Tente novamente." });
  }
});

app.post("/api/assinatura/portal", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeCustomerId) return res.status(400).json({ erro: "Você ainda não iniciou uma assinatura." });
    const url = await stripeBilling.criarPortal({ stripeCustomerId: emp.stripeCustomerId, baseUrl: baseUrlDe(req) });
    res.json({ url });
  } catch (e) {
    console.error("portal:", e.message);
    res.status(500).json({ erro: "Não foi possível abrir o portal de assinatura." });
  }
});

// Checkout PRÓPRIO (Stripe Elements) — passo 1: cria o SetupIntent (coleta o cartão).
app.post("/api/assinatura/setup-intent", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    const r = await stripeBilling.criarSetupIntent({
      slug: emp.slug, nome: emp.nome, email: emp.email, stripeCustomerId: emp.stripeCustomerId,
    });
    res.json(r);
  } catch (e) {
    console.error("setup-intent:", e.message);
    res.status(500).json({ erro: "Não foi possível iniciar o checkout." });
  }
});

// Checkout PRÓPRIO — passo 2: confirma o cartão e cria a assinatura (trial 7d).
app.post("/api/assinatura/confirmar", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  const { setupIntentId, plano } = req.body || {};
  if (!setupIntentId) return res.status(400).json({ erro: "setupIntentId é obrigatório." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeCustomerId) return res.status(400).json({ erro: "Inicie o checkout antes de confirmar." });
    await stripeBilling.ativarAssinaturaComSetup({
      slug: emp.slug,
      setupIntentId,
      stripeCustomerId: emp.stripeCustomerId,
      stripeSubscriptionId: emp.stripeSubscriptionId,
      plano: plano === "completo" ? "completo" : "essencial",
    });
    const planoNome = plano === "completo" ? "Plano Completo" : "Plano Essencial";
    mail.assinaturaConfirmada(emp.email, emp.nome, planoNome).catch((e) => console.error("email assinatura:", e.message));
    res.json({ ok: true });
  } catch (e) {
    console.error("confirmar assinatura:", e.message);
    res.status(500).json({ erro: "Falha ao ativar a assinatura. Tente novamente." });
  }
});

// Estado atual da assinatura do tenant (consumido pelo painel) + faturas reais.
app.get("/api/assinatura", exigeAuth, exigePermissao("assinatura.gerenciar"), async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    let faturas = [];
    if (emp.stripeCustomerId && stripeBilling.CONFIGURADO) {
      faturas = await stripeBilling.listarFaturas(emp.stripeCustomerId).catch(() => []);
    }
    const plano = empresas.planoDe(emp);
    const info = stripeBilling.PLANO_INFO[plano] || stripeBilling.PLANO_INFO.essencial;
    res.json({
      status: emp.assinaturaStatus,
      trialAte: emp.trialAte,
      proximaCobranca: emp.proximaCobranca,
      acessoLiberado: empresas.acessoLiberado(emp),
      plano,
      planoNome: info.nome,
      valorMes: info.valorMes,
      faturas,
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao carregar a assinatura." });
  }
});

// Informações da plataforma (Nymbus) para o painel do cliente.
// Fonte: tabela plataforma_config (editável no painel master); cai pra env
// SUPORTE_WHATSAPP se ainda não houver valor salvo.
app.get("/api/plataforma", exigeAuth, exigePermissao("assinatura.gerenciar"), async (req, res) => {
  try {
    const cfg = await plataforma.obter();
    res.json({ suporteWhatsapp: cfg.suporteWhatsapp || SUPORTE_WHATSAPP || null });
  } catch (e) {
    res.json({ suporteWhatsapp: SUPORTE_WHATSAPP || null });
  }
});

// Dados PÚBLICOS da empresa (footer da landing). Sem auth, sem nada sensível
// (nunca expõe e-mail/hash do master). Campos vazios saem como null.
app.get("/api/plataforma/publico", async (_req, res) => {
  try {
    const c = await plataforma.obter();
    res.json({
      razaoSocial: c.razaoSocial || null,
      nomeFantasia: c.nomeFantasia || null,
      cnpj: c.cnpj || null,
      endereco: c.endereco || null,
      telefone: c.telefone || null,
      facebook: c.facebook || null,
      instagram: c.instagram || null,
    });
  } catch (e) {
    res.json({});
  }
});

// ---- Cardápio web público (canal de pedido por link) ----
// Sem auth: o cliente abre /c/:slug e a página busca esta API. Devolve só
// dados públicos do tenant (projeção whitelist — nunca o jsonb cru). Gate:
// tenant ativo com acesso liberado; senão `{ disponivel:false }` (200, não 4xx).
app.get("/api/c/:slug", publicoLimiter, async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.params.slug);
    if (!emp || !empresas.acessoLiberado(emp)) {
      return res.json({ disponivel: false, motivo: "indisponivel" });
    }
    const dir = empresas.tenantDir(emp.slug);
    await store.ensure(dir);
    const config = store.getConfig(dir);
    const r = config.restaurante || {};
    res.json({
      disponivel: true,
      aberto: estaAberto(dir),
      restaurante: {
        nome: r.nome || emp.nome,
        ...(r.ocultarTelefonePublico === true ? {} : { telefone: r.telefone || "" }),
        ...(r.ocultarEnderecoPublico === true ? {} : { endereco: r.endereco || "" }),
        horario: r.horario || "",
        logo: r.logo || "",
        capa: r.capa || "",
      },
      // Frete: modo + taxa fixa; no raio NÃO expõe faixas/coords (privado) —
      // só o modo e a política de fora-da-área; o valor sai do POST .../frete.
      // O modo é o EFETIVO: sem acesso ao frete avançado vale a taxa fixa, e
      // `entregaIndisponivel` avisa a página quando ela está zerada (feature 001).
      frete: (function () {
        const f = frete.freteEfetivo(config, empresas.temFreteRaio(emp));
        if (f.modo === "raio") return { modo: "raio", foraDaArea: f.raio.foraDaArea, configurado: !!(f.raio.coordEmpresa && f.raio.faixas.length) };
        if (f.modo === "bairro") return { modo: "bairro", foraDaArea: f.bairro.foraDaArea, configurado: f.bairro.faixas.length > 0 };
        if (f.entregaIndisponivel) return { modo: "fixo", taxaFixa: f.taxaFixa, entregaIndisponivel: true };
        return { modo: "fixo", taxaFixa: f.taxaFixa };
      })(),
      taxaEntrega: frete.freteEfetivo(config, empresas.temFreteRaio(emp)).taxaFixa, // compat (checkout antigo)
      // Teto de quantidade por item. O servidor SEMPRE recusa acima disso (com a
      // mensagem dizendo qual é o limite), mas descobrir no fechamento, depois de
      // montar o carrinho, é caminho longo demais. Publicando o número, o "+" da
      // página para sozinho — e continua existindo um dono só para o valor.
      limites: { qtd: cardapioWeb.LIMITE_QTD },
      // Lista NORMALIZADA, a mesma que o painel e o PDV recebem. Servir a crua
      // fazia um tenant com dado legado ("Cartão", de quando as formas eram texto
      // livre) falar um vocabulário na tela do cliente e outro no painel — e a
      // conferência do caixa contar a mesma forma em duas linhas.
      pagamentos: formasPag.normalizarFormasPagamento(config.pagamentos),
      cardapio: cardapioWeb.projetarCardapio(store.getCardapio(dir)),
    });
  } catch (e) {
    console.error("GET /api/c/:slug:", e.message);
    res.status(500).json({ erro: "Falha ao carregar o cardápio." });
  }
});

// Página do cardápio web (casca estática; o JS lê o slug da URL e busca a API acima).
app.get("/c/:slug", (_req, res) => {
  enviarHtml(res, "cardapio.html");
});

// Página de redefinição de senha (link do e-mail: /redefinir-senha?token=...).
app.get("/redefinir-senha", (_req, res) => {
  enviarHtml(res, "redefinir-senha.html");
});

// Busca de CEP com cache no banco (substitui a chamada direta do front ao ViaCEP).
// Público (usado no checkout, onboarding e painel) e rate-limited.
app.get("/api/cep/:cep", publicoLimiter, async (req, res) => {
  try {
    const end = await cep.buscarCep(req.params.cep);
    if (!end) return res.json({ erro: true });
    res.json(end);
  } catch (e) {
    console.error("GET /api/cep:", e.message);
    res.json({ erro: true }); // front cai no preenchimento manual
  }
});

// ---- "Esqueci a senha" (cliente e master — ambos usuários do Supabase Auth) ----
// Resposta SEMPRE genérica (anti-enumeração). Se o usuário existir, gera um token
// (guarda só o HASH, expira em 1h, uso único) e manda o link pelo Resend.
const RESET_TTL_MS = 60 * 60 * 1000; // 1h
const hashToken = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

app.post("/api/esqueci-senha", esqueciLimiter, async (req, res) => {
  const email_ = String((req.body && req.body.email) || "").trim().toLowerCase();
  res.json({ ok: true }); // responde já, genérico (não revela se o e-mail existe)
  try {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email_)) return;
    const user = await empresas.acharAuthUserPorEmail(email_);
    if (!user) return; // usuário não existe → não manda nada (resposta já foi genérica)
    const token = crypto.randomBytes(32).toString("hex");
    const expira = new Date(Date.now() + RESET_TTL_MS).toISOString();
    await db.query(
      "INSERT INTO password_resets (token_hash, email, expira_em) VALUES ($1, $2, $3)",
      [hashToken(token), email_, expira]
    );
    // Base SEMPRE a partir de PUBLIC_URL (domínio confiável) — nunca do header Host,
    // que é forjável e permitiria "envenenar" o link de reset enviado por e-mail.
    const base = (process.env.PUBLIC_URL || "").replace(/\/+$/, "") || baseUrlDe(req);
    const link = `${base}/redefinir-senha?token=${token}`;
    await mail.resetSenha(email_, link).catch((e) => console.error("email reset:", e.message));
  } catch (e) {
    console.error("esqueci-senha:", e.message);
  }
});

app.post("/api/redefinir-senha", esqueciLimiter, async (req, res) => {
  const { token, novaSenha } = req.body || {};
  if (!token) return res.status(400).json({ erro: "Link inválido." });
  if (!novaSenha || String(novaSenha).length < 6) return res.status(400).json({ erro: "A nova senha deve ter ao menos 6 caracteres." });
  try {
    const r = await db.query(
      "SELECT email FROM password_resets WHERE token_hash = $1 AND usado = false AND expira_em > now()",
      [hashToken(token)]
    );
    if (!r.rows[0]) return res.status(400).json({ erro: "Link inválido ou expirado. Solicite um novo." });
    const user = await empresas.acharAuthUserPorEmail(r.rows[0].email);
    if (!user) return res.status(400).json({ erro: "Link inválido." });
    const upd = await supabaseAdmin.auth.admin.updateUserById(user.id, { password: String(novaSenha) });
    if (upd.error) return res.status(400).json({ erro: "Não foi possível redefinir a senha." });
    // Derruba TODAS as sessões. Redefinir senha é o que a pessoa faz depois de
    // desconfiar que a conta foi invadida; sem isto o atacante continuava dentro,
    // renovando o token por até 30 dias, apesar do reset feito para expulsá-lo.
    // Trocar a senha logado já revogava (`_revogarOutrasSessoes`); este caminho
    // ficou de fora porque quem redefine não tem JWT para passar ao signOut.
    await empresas.revogarTodasSessoes(user.id);
    await db.query("UPDATE password_resets SET usado = true WHERE token_hash = $1", [hashToken(token)]);
    res.json({ ok: true });
  } catch (e) {
    console.error("redefinir-senha:", e.message);
    res.status(500).json({ erro: "Falha ao redefinir a senha." });
  }
});

// Cálculo de frete por raio no checkout (Plano Completo). Público, rate-limited.
// CEP → ViaCEP (cep.js) → endereço; cliente dá o número → geocodifica (cache) →
// distância (Haversine) vs coords da empresa → faixa. Nunca expõe a chave/coords.
// Bairro que decide o frete: o da base do CEP primeiro, o digitado como rede de
// segurança (ver o porquê da ordem em `frete.resolverFreteBairroEntre`). A base
// fora do ar não pode derrubar a entrega: sem CEP resolvido, sobra o digitado,
// que é exatamente o comportamento antigo.
// Textos aprovados em _reversa_forward/001-downgrade-frete-avancado/textos.md.
const MSG_SEM_ENTREGA_FRETE = "No momento, este restaurante não está fazendo entregas. Escolha retirada.";
const MSG_SEM_ENTREGA_PEDIDO = "No momento, este restaurante não está fazendo entregas. Escolha retirada para finalizar.";

async function resolverBairroDoFrete(f, campos) {
  let bairroCep = "";
  const cepDig = String((campos && campos.cep) || "").replace(/\D/g, "");
  if (cepDig.length === 8) {
    try {
      const end = await cep.buscarCep(cepDig);
      bairroCep = (end && end.bairro) || "";
    } catch (e) { console.error("bairro pelo CEP:", e.message); }
  }
  return frete.resolverFreteBairroEntre(f, [bairroCep, campos && campos.bairro]);
}

app.post("/api/c/:slug/frete", publicoLimiter, async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.params.slug);
    if (!emp || !empresas.acessoLiberado(emp)) return res.status(404).json({ erro: "Indisponível." });
    const dir = empresas.tenantDir(emp.slug);
    await store.ensure(dir);
    const f = frete.freteEfetivo(store.getConfig(dir), empresas.temFreteRaio(emp));
    const b = req.body || {};

    // Raio/bairro salvo sem acesso ao frete avançado (feature 001): vale a taxa
    // fixa, sem CEP nem geocodificação. Uma página aberta antes da mudança ainda
    // chama esta rota no modo antigo, por isso ela responde em vez de dar 400.
    if (f.pausado) {
      if (f.entregaIndisponivel) {
        return res.json({ entrega_disponivel: false, motivo: "sem_taxa", mensagem: MSG_SEM_ENTREGA_FRETE });
      }
      return res.json({ entrega_disponivel: true, valor_frete: f.taxaFixa });
    }

    // Modo BAIRRO: casa o bairro informado (sem geocodificar).
    if (f.modo === "bairro") {
      const r = await resolverBairroDoFrete(f, { cep: b.cep, bairro: b.bairro });
      if (!r.entrega_disponivel) {
        return res.json({ entrega_disponivel: false, foraDaArea: r.foraDaArea, mensagem: "Não atendemos seu bairro." });
      }
      return res.json({ entrega_disponivel: true, valor_frete: r.valor_frete, bairro: r.bairro, foraDaArea: r.foraDaArea });
    }

    if (f.modo !== "raio") return res.status(400).json({ erro: "Cálculo de frete não está ativo." });
    if (!f.raio.coordEmpresa || !f.raio.faixas.length) {
      return res.json({ entrega_disponivel: false, foraDaArea: f.raio.foraDaArea, mensagem: "Entrega indisponível no momento." });
    }
    const cepDig = String(b.cep || "").replace(/\D/g, "");
    const numero = String(b.numero || "").trim().slice(0, 20);
    if (cepDig.length !== 8) return res.status(400).json({ erro: "CEP inválido." });
    if (!numero) return res.status(400).json({ erro: "Informe o número do endereço." });

    const end = await cep.buscarCep(cepDig);
    if (!end) return res.json({ entrega_disponivel: false, foraDaArea: f.raio.foraDaArea, mensagem: "CEP não encontrado." });
    const coordCliente = await frete.geocodificar(frete.montarEnderecoCompleto(Object.assign({}, end, { numero })));
    if (!coordCliente) return res.json({ entrega_disponivel: false, foraDaArea: f.raio.foraDaArea, mensagem: "Não foi possível localizar o endereço." });

    const r = frete.calcularFreteRaio(f.raio.coordEmpresa, coordCliente, f.raio.faixas);
    res.json({
      entrega_disponivel: r.entrega_disponivel,
      distancia_km: r.distancia_km,
      valor_frete: r.valor_frete,
      foraDaArea: f.raio.foraDaArea,
      endereco: { cep: cepDig, logradouro: end.logradouro, bairro: end.bairro, cidade: end.cidade, uf: end.uf, numero },
    });
  } catch (e) {
    console.error("POST /api/c/:slug/frete:", e.message);
    res.status(500).json({ erro: "Falha ao calcular o frete." });
  }
});

// Mensagem de confirmação padrão (se o tenant não tiver `mensagens.pedidoConfirmado`).
const MSG_CONFIRMADO_PADRAO = "🎉 *Pedido confirmado!* Número *#{numero}*.\n\nJá estamos preparando. Tempo estimado: *{tempo}*.\nObrigado pela preferência! 🍴";
const CARDAPIO_LINK_SECRET = process.env.CARDAPIO_LINK_SECRET || "";

// Confirma ao cliente, pelo WhatsApp do tenant, o pedido feito na web. NÃO lança para
// o fluxo do pedido: se o bot estiver offline, o pedido já está salvo (não perde venda).
async function confirmarPedidoWeb(slug, dir, pedido) {
  const config = store.getConfig(dir);
  const template = (config.mensagens && config.mensagens.pedidoConfirmado) || MSG_CONFIRMADO_PADRAO;
  const tempo = (config.atendimento && config.atendimento.tempoEstimado) || "";
  const texto = template
    .replace(/\{numero\}/g, String(pedido.numero))
    .replace(/\{tempo\}/g, tempo)
    .replace(/\{cliente\}/g, pedido.cliente || "");
  let destino = pedido.chatId || "";
  const ehJid = destino.endsWith("@s.whatsapp.net") || destino.endsWith("@lid");
  if (!ehJid) {
    const digits = (pedido.telefone || "").replace(/\D/g, "");
    if (digits.length < 10) return; // sem canal/telefone — não há como confirmar
    destino = (digits.length <= 11 ? "55" + digits : digits) + "@s.whatsapp.net";
  }
  await multiBot.enviarMensagem(slug, destino, texto);
}

// Recebe o pedido montado no cardápio web. RECALCULA tudo no servidor (nunca confia em
// Sanitiza os campos estruturados de endereço vindos do checkout (p/ a tabela
// `enderecos`). Limites curtos; CEP só dígitos; UF maiúscula.
function sanitizarEnderecoCampos(c) {
  c = c || {};
  const s = (v, n) => String(v || "").trim().slice(0, n);
  return {
    cep: s(c.cep, 12).replace(/\D/g, "").slice(0, 8),
    logradouro: s(c.logradouro, 160),
    numero: s(c.numero, 20),
    complemento: s(c.complemento, 80),
    bairro: s(c.bairro, 80),
    cidade: s(c.cidade, 80),
    uf: s(c.uf, 2).toUpperCase(),
  };
}

// Frete do PDV (servidor = fonte de verdade): Fixo → taxa única; Raio → geocode
// do endereço (Haversine + faixa). Retorna { taxa, entrega_disponivel, distancia,
// foraDaArea, incompleto }. Usado pela rota /api/pdv/frete e por /api/pdv/vender.
async function calcularFretePdv(dir, tipoEntrega, enderecoCampos) {
  if (tipoEntrega !== "Entrega") return { taxa: 0, entrega_disponivel: true };
  const f = frete.freteDeConfig(store.getConfig(dir));
  if (f.modo === "bairro") {
    const ec = sanitizarEnderecoCampos(enderecoCampos);
    const r = await resolverBairroDoFrete(f, ec);
    if (!r.entrega_disponivel) {
      const naoConfigurado = !Array.isArray(f.bairro.faixas) || f.bairro.faixas.length === 0;
      return { taxa: 0, entrega_disponivel: false, foraDaArea: true, naoConfigurado };
    }
    return { taxa: Number(r.valor_frete) || 0, entrega_disponivel: true };
  }
  if (f.modo !== "raio") return { taxa: Number(f.taxaFixa) || 0, entrega_disponivel: true };
  const naoConfigurado = !f.raio.coordEmpresa || !Array.isArray(f.raio.faixas) || !f.raio.faixas.length;
  if (naoConfigurado) return { taxa: 0, entrega_disponivel: false, foraDaArea: true, naoConfigurado: true };
  const ec = sanitizarEnderecoCampos(enderecoCampos);
  if (ec.cep.length !== 8 || !ec.numero) return { taxa: 0, entrega_disponivel: false, incompleto: true };
  const endCep = await cep.buscarCep(ec.cep);
  const coordCli = endCep ? await frete.geocodificar(frete.montarEnderecoCompleto(Object.assign({}, endCep, { numero: ec.numero }))) : null;
  const rr = frete.calcularFreteRaio(f.raio.coordEmpresa, coordCli, f.raio.faixas);
  if (!rr.entrega_disponivel) return { taxa: 0, entrega_disponivel: false, foraDaArea: true, distancia: rr.distancia_km };
  return { taxa: Number(rr.valor_frete) || 0, entrega_disponivel: true, distancia: rr.distancia_km };
}

// preço/total do cliente), salva e dispara a confirmação pelo bot. Sem auth, rate-limited.
app.post("/api/c/:slug/pedido", publicoLimiter, async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.params.slug);
    if (!emp || !empresas.acessoLiberado(emp)) return res.status(404).json({ erro: "Cardápio indisponível." });
    const dir = empresas.tenantDir(emp.slug);
    await store.ensure(dir);
    if (!estaAberto(dir)) return res.status(409).json({ erro: "O restaurante está fechado no momento." });

    const b = req.body || {};
    const cliente = String(b.cliente || "").trim().slice(0, 120);
    const telefone = String(b.telefone || "").replace(/\D/g, "");
    const tipoEntrega = b.tipoEntrega === "Retirada" ? "Retirada" : "Entrega";
    const endereco = tipoEntrega === "Entrega" ? String(b.endereco || "").trim().slice(0, 300) : "";
    const pagamento = String(b.pagamento || "").trim().slice(0, 60);
    const observacao = String(b.observacao || "").trim().slice(0, 300);

    if (cliente.length < 2) return res.status(400).json({ erro: "Informe seu nome." });
    if (telefone.length < 10) return res.status(400).json({ erro: "Telefone inválido." });
    if (!Array.isArray(b.itens) || !b.itens.length) return res.status(400).json({ erro: "Carrinho vazio." });
    if (tipoEntrega === "Entrega" && endereco.length < 4) return res.status(400).json({ erro: "Informe o endereço de entrega." });

    const config = store.getConfig(dir);
    // Confere contra a MESMA lista que o GET acima mostrou ao cliente. Comparar
    // com a crua recusaria a forma que a própria tela ofereceu, sem pista do motivo.
    if (!formasPag.formaPermitida(config.pagamentos, pagamento)) {
      return res.status(400).json({ erro: "Forma de pagamento inválida." });
    }

    // "Troco para R$ 100": quanto o cliente vai entregar em mãos. Só faz sentido
    // no dinheiro — troco em Pix ou cartão não significa nada, então nem é gravado.
    // O teto existe porque a coluna é `numeric(10,2)`: um número absurdo vindo do
    // cliente estouraria o tipo no INSERT e derrubaria o pedido inteiro, trocando
    // "sem troco" por "sem pedido". Acima do teto o valor é ignorado, não cortado:
    // ninguém pede troco de R$ 100 mil, então é engano de digitação, e inventar um
    // valor no lugar seria pior do que não ter nenhum.
    const TROCO_MAX = 100000;
    let trocoPara = null;
    if (formasPag.ehDinheiro(pagamento)) {
      const t = Math.round((Number(b.troco) || 0) * 100) / 100;
      if (t > 0 && t <= TROCO_MAX) trocoPara = t;
    }

    let recalc;
    try {
      recalc = cardapioWeb.recalcularItens(store.getCardapio(dir), b.itens);
    } catch (e) {
      return res.status(409).json({ erro: e.message || "Item indisponível." });
    }
    if (!recalc.itens.length) return res.status(400).json({ erro: "Carrinho vazio." });

    // Teto de quantidade: recusa dizendo qual é, em vez de cortar em silêncio.
    // O carrinho do cliente não trava o "+", então dá para chegar a 60 clicando —
    // e gravar 50 cobrando 50 mandaria menos comida sem nenhum aviso.
    if (recalc.excedentes.length) {
      return res.status(400).json({ erro: cardapioWeb.mensagemExcedente(recalc.excedentes) });
    }

    // Item "só no local" não sai para entrega (defesa real — o front também barra).
    if (tipoEntrega === "Entrega") {
      const soLocal = cardapioWeb.itensSoLocal(store.getCardapio(dir), b.itens);
      if (soLocal.length) {
        return res.status(400).json({ erro: "Estes itens são vendidos só no local e não saem para entrega: " + soLocal.join(", ") + ". Troque para Retirada ou remova-os." });
      }
    }

    // Estoque ativo: rejeita esgotado / pedido maior que o disponível (fonte de verdade).
    // Valida os itens RECALCULADOS, que é o que a baixa vai tirar. Validar o payload
    // cru recusava venda que cabe: pedido de 60 com saldo 55 morria aqui, mesmo o
    // recálculo limitando a 50 e o estoque comportando os 50.
    const estCheck = estoque.validarEstoque(store.getCardapio(dir), recalc.itens);
    if (!estCheck.ok) return res.status(400).json({ erro: estCheck.erro });

    // Frete: o servidor é a fonte de verdade. Fixo = taxa única; Raio = recalcula
    // do endereço (geocode + Haversine + faixa) e barra se estiver fora da área.
    // O modo é o EFETIVO pelo plano de agora (feature 001): sem acesso ao frete
    // avançado vale a taxa fixa, e com ela zerada a Entrega é recusada.
    const f = frete.freteEfetivo(config, empresas.temFreteRaio(emp));
    let taxaEntrega = 0;
    if (tipoEntrega === "Entrega") {
      if (f.entregaIndisponivel) return res.status(409).json({ erro: MSG_SEM_ENTREGA_PEDIDO });
      if (f.modo === "bairro") {
        const ec = sanitizarEnderecoCampos(b.enderecoCampos);
        const r = await resolverBairroDoFrete(f, ec);
        if (!r.entrega_disponivel) return res.status(409).json({ erro: "Não atendemos seu bairro." });
        taxaEntrega = r.valor_frete;
      } else if (f.modo === "raio") {
        if (!f.raio.coordEmpresa || !f.raio.faixas.length) return res.status(409).json({ erro: "Entrega indisponível no momento." });
        const ec = sanitizarEnderecoCampos(b.enderecoCampos);
        if (ec.cep.length !== 8 || !ec.numero) return res.status(400).json({ erro: "Endereço incompleto para entrega (CEP e número)." });
        const endCep = await cep.buscarCep(ec.cep);
        const coordCli = endCep ? await frete.geocodificar(frete.montarEnderecoCompleto(Object.assign({}, endCep, { numero: ec.numero }))) : null;
        if (!coordCli) return res.status(409).json({ erro: "Não foi possível localizar o endereço. Confira o CEP e tente novamente." });
        const rr = frete.calcularFreteRaio(f.raio.coordEmpresa, coordCli, f.raio.faixas);
        if (!rr.entrega_disponivel) return res.status(409).json({ erro: "Endereço fora da área de entrega." });
        taxaEntrega = rr.valor_frete;
      } else {
        taxaEntrega = f.taxaFixa;
      }
    }
    const total = recalc.subtotal + taxaEntrega;

    // chatId do token (liga ao cliente do WhatsApp); ausente/expirado → confirma pelo telefone.
    const tk = cardapioWeb.verificarToken(CARDAPIO_LINK_SECRET, b.token, emp.slug);
    const chatId = tk ? tk.chatId : "";

    // Pedido + baixa de estoque numa ÚNICA transação (atômica): trava o tenant
    // (FOR UPDATE), revalida o estoque na versão fresca e decrementa; se faltar
    // estoque (corrida), faz ROLLBACK e o pedido não é salvo. O lock também
    // serializa o MAX(numero)+1 (sem número duplicado).
    //
    // Baixa pelos itens RECALCULADOS, os mesmos que o pedido grava. O payload cru
    // não passou pelos limites do recálculo (aqui o teto de 50 por item), e a
    // agregação da baixa só garante >= 1 — então `qtd: 60` gravava pedido de 50 e
    // tirava 60 do estoque. Pior: o cancelamento devolve pelo que foi GRAVADO,
    // então voltavam 50 e a diferença sumia para sempre, sem rastro.
    let pedido;
    try {
      pedido = await lancamento.gravarComBaixa(dir, recalc.itens, (clientTx) =>
        pedidos.salvarPedido(dir, {
          cliente, telefone, chatId, tipoEntrega, endereco, pagamento,
          taxaEntrega, itens: recalc.itens, total, observacao, trocoPara,
        }, clientTx)
      );
    } catch (e) {
      if (e.code === "ESTOQUE") return res.status(409).json({ erro: e.message });
      throw e;
    }

    confirmarPedidoWeb(emp.slug, dir, pedido).catch((e) => console.error("confirmar pedido web:", e.message));

    // Cadastro do cliente + endereço (best-effort: o pedido já foi salvo acima).
    const enderecoCampos = tipoEntrega === "Entrega" ? sanitizarEnderecoCampos(b.enderecoCampos) : null;
    clientes
      .registrarDoPedido(dir, { telefone, chatId, nome: cliente, tipoEntrega, endereco: enderecoCampos })
      .catch((e) => console.error("registrar cliente web:", e.message));

    res.json({ numero: pedido.numero });
  } catch (e) {
    console.error("POST /api/c/:slug/pedido:", e.message);
    res.status(500).json({ erro: "Não foi possível registrar o pedido." });
  }
});

// ---- Gestão de cartões no painel (Stripe) ----
app.get("/api/assinatura/cartoes", exigeAuth, exigePermissao("assinatura.gerenciar"), async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeCustomerId) return res.json({ cartoes: [] });
    const cartoes = await stripeBilling.listarCartoes(emp.stripeCustomerId);
    res.json({ cartoes });
  } catch (e) {
    console.error("listar cartoes:", e.message);
    res.status(500).json({ erro: "Não foi possível carregar os cartões." });
  }
});

// Passo 1 de adicionar cartão: SetupIntent para o Payment Element do painel.
app.post("/api/assinatura/cartoes/setup-intent", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    const customer = await stripeBilling.garantirCustomer({
      slug: emp.slug, nome: emp.nome, email: emp.email, stripeCustomerId: emp.stripeCustomerId,
    });
    const r = await stripeBilling.criarSetupIntentCartao(customer);
    res.json(r);
  } catch (e) {
    console.error("setup-intent cartao:", e.message);
    res.status(500).json({ erro: "Não foi possível iniciar a adição do cartão." });
  }
});

app.patch("/api/assinatura/cartoes/:id/padrao", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeCustomerId) return res.status(400).json({ erro: "Você ainda não iniciou uma assinatura." });
    await stripeBilling.definirCartaoPadrao({
      stripeCustomerId: emp.stripeCustomerId,
      stripeSubscriptionId: emp.stripeSubscriptionId,
      paymentMethodId: req.params.id,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.delete("/api/assinatura/cartoes/:id", exigeAuth, exigePermissao("assinatura.gerenciar"), assinaturaLimiter, async (req, res) => {
  if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp.stripeCustomerId) return res.status(400).json({ erro: "Você ainda não iniciou uma assinatura." });
    await stripeBilling.removerCartao({ stripeCustomerId: emp.stripeCustomerId, paymentMethodId: req.params.id });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// ---- Super-admin: autenticação master ----

app.post("/api/admin/login", adminLoginLimiter, async (req, res) => {
  if (!SUPERADMIN_CONFIGURADO) return res.status(503).json({ erro: "Super-admin não configurado no servidor." });
  const { email, senha } = req.body || {};
  if (!email || !senha) return res.status(400).json({ erro: "Preencha e-mail e senha." });
  const alvo = await masterEmail();
  // Só o e-mail do master pode tentar — e a senha é validada pelo Supabase Auth.
  if (String(email).trim().toLowerCase() !== alvo) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
  try {
    const { data, error } = await supabaseAnon.auth.signInWithPassword({ email: alvo, password: senha });
    if (error || !data || !data.session) return res.status(401).json({ erro: "E-mail ou senha incorretos." });
    if ((data.user.email || "").toLowerCase() !== alvo) return res.status(401).json({ erro: "Não autorizado" });
    res.json({ token: data.session.access_token, refresh: data.session.refresh_token });
  } catch (e) {
    console.error("admin login:", e.message);
    res.status(401).json({ erro: "E-mail ou senha incorretos." });
  }
});

// Renova a sessão do master (o JWT do Supabase dura ~1h) usando o refresh token.
app.post("/api/admin/refresh", adminRefreshLimiter, async (req, res) => {
  // Mesmo interruptor do porteiro: sem ele, o refresh virava sobrevida
  // indefinida de uma área supostamente desligada.
  if (!SUPERADMIN_CONFIGURADO) return res.status(503).json({ erro: "Super-admin não configurado no servidor." });
  const { refresh } = req.body || {};
  if (!refresh) return res.status(401).json({ erro: "Sessão expirada" });
  try {
    const { data, error } = await supabaseAnon.auth.refreshSession({ refresh_token: refresh });
    if (error || !data || !data.session) return res.status(401).json({ erro: "Sessão expirada" });
    if ((data.user.email || "").toLowerCase() !== (await masterEmail())) return res.status(401).json({ erro: "Não autorizado" });
    res.json({ token: data.session.access_token, refresh: data.session.refresh_token });
  } catch (e) {
    res.status(401).json({ erro: "Sessão expirada" });
  }
});

app.get("/api/admin/mfa", exigeIdentidadeMaster, async (req, res) => {
  try {
    const { data, error } = await supabaseAnon.auth.getUser(req.adminToken);
    if (error || data.user?.id !== req.adminUserId) return res.status(401).json({ erro: "Sessão expirada." });
    const verificados = (data.user.factors || []).filter((fator) => fator.status === "verified");
    const fatores = verificados
      .filter((fator) => fator.factor_type === "totp")
      .map((fator, indice) => ({ id: fator.id, nome: fator.friendly_name || "Autenticador " + (indice + 1) }));
    res.set("Cache-Control", "no-store").json({
      fatores,
      verificado: req.adminAal === "aal2",
      necessario: SUPERADMIN_MFA_OBRIGATORIO || verificados.length > 0,
    });
  } catch {
    res.status(503).json({ erro: "Não foi possível conferir o autenticador. Tente novamente." });
  }
});

async function clienteMfaMaster(req) {
  const refresh = req.body?.refresh;
  if (typeof refresh !== "string" || !refresh) return null;
  const cliente = criarClienteAuthIsolado();
  const { data, error } = await cliente.auth.setSession({ access_token: req.adminToken, refresh_token: refresh });
  if (error || data.user?.id !== req.adminUserId) return null;
  return { cliente, user: data.user };
}

app.post("/api/admin/mfa/cadastrar", adminLoginLimiter, exigeSuperAdmin, async (req, res) => {
  try {
    const sessao = await clienteMfaMaster(req);
    if (!sessao) return res.status(401).json({ erro: "Sessão expirada." });
    if (req.adminAal !== "aal2" && sessao.user.factors?.some((fator) => fator.status === "verified")) {
      return res.status(403).json({ erro: "Verifique o autenticador atual antes de adicionar outro." });
    }
    const { data, error } = await sessao.cliente.auth.mfa.enroll({ factorType: "totp" });
    if (error || !data?.totp?.uri) return res.status(502).json({ erro: "Não foi possível cadastrar o autenticador." });
    const qr = await QRCode.toDataURL(data.totp.uri, { margin: 2, width: 240 });
    res.set("Cache-Control", "no-store").json({ fator: data.id, qr });
  } catch {
    res.status(502).json({ erro: "Não foi possível cadastrar o autenticador." });
  }
});

app.post("/api/admin/mfa/verificar", adminLoginLimiter, exigeIdentidadeMaster, async (req, res) => {
  const { fator, codigo } = req.body || {};
  if (typeof fator !== "string" || !/^[0-9a-f-]{36}$/i.test(fator) || typeof codigo !== "string" || !/^\d{6}$/.test(codigo)) {
    return res.status(400).json({ erro: "Selecione o autenticador e informe o código de 6 dígitos." });
  }
  try {
    const sessao = await clienteMfaMaster(req);
    if (!sessao) return res.status(401).json({ erro: "Sessão expirada." });
    const selecionado = sessao.user.factors?.find((item) => item.id === fator && item.factor_type === "totp");
    const temVerificado = sessao.user.factors?.some((item) => item.status === "verified");
    const podeVerificarNovo = req.adminAal === "aal2" || (!SUPERADMIN_MFA_OBRIGATORIO && !temVerificado);
    if (!selecionado || (selecionado.status !== "verified" && !podeVerificarNovo)) {
      return res.status(403).json({ erro: "Use um autenticador já verificado." });
    }
    const { data, error } = await sessao.cliente.auth.mfa.challengeAndVerify({ factorId: fator, code: codigo });
    if (error || !data?.access_token || !data?.refresh_token) {
      return res.status(422).json({ erro: "Código inválido ou expirado. Confira o aplicativo e tente novamente." });
    }
    res.set("Cache-Control", "no-store").json({ token: data.access_token, refresh: data.refresh_token });
  } catch {
    res.status(502).json({ erro: "Não foi possível verificar o código. Tente novamente." });
  }
});

// Sair do painel master invalida a SESSÃO, não só o token guardado na aba.
// Antes era um no-op: o token vivia em `sessionStorage` e sumia ao fechar a aba,
// mas o refresh token seguia válido por até 30 dias. Quando o defeito foi
// encontrado havia 35 sessões abertas do master, a mais antiga com dois meses,
// e nenhum caminho de código jamais apagava nenhuma delas. Mesma correção que o
// login do restaurante já tinha; a conta que suspende e exclui restaurante era
// a única de fora. "global" porque sair do painel master é sair de todo lugar.
app.post("/api/admin/logout", async (req, res) => {
  const token = (req.headers["authorization"] || "").replace("Bearer ", "");
  if (token) {
    try { await supabaseAdmin.auth.admin.signOut(token, "global"); }
    catch (e) { console.error("logout master: falha ao revogar sessão —", e && e.message); }
  }
  res.json({ ok: true });
});

// ---- Super-admin: gestão de tenants ----

app.get("/api/admin/tenants", exigeSuperAdmin, async (_req, res) => {
  try {
    res.json(await empresas.listar());
  } catch (e) {
    console.error("admin listar tenants:", e.message);
    res.status(500).json({ erro: "Não foi possível carregar os restaurantes." });
  }
});

// Início do mês corrente no fuso BR (America/Sao_Paulo, UTC-3 fixo), em UTC ISO.
function inicioDoMesBR() {
  const hojeBR = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const [ano, mes] = hojeBR.split("-");
  return new Date(`${ano}-${mes}-01T00:00:00-03:00`).toISOString();
}

app.get("/api/admin/metrics", exigeSuperAdmin, async (_req, res) => {
  try {
    const inicioISO = inicioDoMesBR();
    const lista = await empresas.listar();

    let ativos = 0, suspensos = 0, conectados = 0, pedidosMes = 0;
    const billing = { trial: 0, pagantes: 0, cortesia: 0, atraso: 0, cancelados: 0, semAssinatura: 0 };
    const porTenant = {};

    for (const t of lista) {
      if (t.ativo) ativos++; else suspensos++;
      const conectado = multiBot.getEstado(t.slug).status === "conectado";
      if (conectado) conectados++;
      const n = await pedidos.contarNoMes(empresas.tenantDir(t.slug), inicioISO);
      pedidosMes += n;
      porTenant[t.slug] = { pedidosMes: n, conectado };

      switch (t.assinaturaStatus) {
        case "trialing": billing.trial++; break;
        case "active":   billing.pagantes++; break;
        case "cortesia": billing.cortesia++; break;
        case "past_due": billing.atraso++; break;
        case "canceled": billing.cancelados++; break;
        default:         billing.semAssinatura++; break;
      }
    }

    res.json({
      totais: {
        restaurantes: lista.length, ativos, suspensos, conectados, pedidosMes,
        trial: billing.trial, pagantes: billing.pagantes, cortesia: billing.cortesia,
        atraso: billing.atraso, cancelados: billing.cancelados, semAssinatura: billing.semAssinatura,
      },
      porTenant,
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao calcular métricas." });
  }
});

// Versão de RELEASE derivada do CHANGELOG (fonte única de verdade — o
// `package.json` fica em 2.0.0 desde a era Supabase e não acompanha o
// versionamento de release, que só bumpa o CHANGELOG). Última entrada
// `## [x.y.z]` = versão atual (o arquivo é "mais recente por último").
// Cacheada por processo (o CHANGELOG só muda em deploy = novo processo).
let _versaoRelease = null;
function versaoRelease() {
  if (_versaoRelease) return _versaoRelease;
  try {
    const txt = fs.readFileSync(path.join(__dirname, "..", "CHANGELOG.md"), "utf8");
    const vs = [...txt.matchAll(/^##\s*\[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);
    _versaoRelease = vs[vs.length - 1] || require("../package.json").version;
  } catch (_) {
    _versaoRelease = require("../package.json").version;
  }
  return _versaoRelease;
}

// Diagnóstico de saúde do sistema (aba "Monitoramento" do painel master).
// Read-only: mede o banco (SELECT 1 + estatísticas do pool), estado do app
// (uptime/versão/Node/memória), bots conectados e a fila de impressão pendente.
app.get("/api/admin/diagnostico", exigeSuperAdmin, async (_req, res) => {
  // Banco: mede a latência de um SELECT trivial; falha aqui é o sintoma dos 500 de auth.
  const banco = { ok: false, latenciaMs: null, erro: null, pool: null };
  const t0 = process.hrtime.bigint();
  try {
    await db.query("SELECT 1");
    banco.ok = true;
    banco.latenciaMs = Number((process.hrtime.bigint() - t0) / 1000000n);
  } catch (e) {
    banco.erro = e.message;
  }
  // Estatísticas do pool pg deste processo (não do banco todo — honesto p/ este app).
  banco.pool = {
    total: db.pool.totalCount,
    ociosas: db.pool.idleCount,
    aguardando: db.pool.waitingCount,
  };

  // Fila de impressão global (depende do banco; guarda o erro sem derrubar a rota).
  let filaImpressao = null;
  try {
    filaImpressao = await impressaoFila.contarPendentesGlobal();
  } catch (_) { /* banco fora → deixa null */ }

  const mem = process.memoryUsage();
  res.json({
    ok: banco.ok, // saúde geral segue o banco (dependência crítica)
    banco,
    app: {
      uptimeSegundos: Math.round(process.uptime()),
      versao: versaoRelease(),
      node: process.version,
      memoriaMB: Math.round(mem.rss / 1048576),
    },
    bots: { conectados: multiBot.contarConectados() },
    impressao: { pendentes: filaImpressao },
    // Auth é OK por dedução: este request só chega aqui porque o JWT foi validado
    // localmente (JWKS). Não há probe artificial — seria custoso e desonesto.
    geradoEm: new Date().toISOString(),
  });
});

// Histórico de incidentes (Monitoramento — Fase 2): últimos episódios registrados
// (hoje só os 500 de auth). Rota SEPARADA do /diagnostico de propósito: o histórico
// muda raramente, então o front busca aqui só ao abrir a aba e no botão Atualizar —
// não entra no poll de 20s dos cards ao vivo.
app.get("/api/admin/incidentes", exigeSuperAdmin, async (_req, res) => {
  try {
    res.json({ incidentes: await incidentes.listar(20) });
  } catch (e) {
    console.error("admin incidentes:", e.message);
    res.status(500).json({ erro: "Falha ao carregar os incidentes." });
  }
});

// ---- Configurações da plataforma (aba "Configurações Master") ----
// Dados da empresa Nymbus + contato/redes + e-mail do master (nunca o hash).
app.get("/api/admin/plataforma", exigeSuperAdmin, async (_req, res) => {
  try {
    const cfg = await plataforma.obter();
    const emailMaster = await masterEmail();
    res.json({
      razaoSocial: cfg.razaoSocial || "",
      nomeFantasia: cfg.nomeFantasia || "",
      cnpj: cfg.cnpj || "",
      endereco: cfg.endereco || "",
      telefone: cfg.telefone || "",
      facebook: cfg.facebook || "",
      instagram: cfg.instagram || "",
      suporteWhatsapp: cfg.suporteWhatsapp || "",
      envFallback: SUPORTE_WHATSAPP || "",
      masterEmail: emailMaster || "",
      atualizadoEm: cfg.atualizadoEm || null,
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao carregar as configurações." });
  }
});

// Salva os dados da empresa/contato/redes (não mexe nas credenciais).
app.put("/api/admin/plataforma", exigeSuperAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const cfg = await plataforma.salvar({
      razaoSocial: b.razaoSocial, nomeFantasia: b.nomeFantasia, cnpj: b.cnpj,
      endereco: b.endereco, telefone: b.telefone,
      facebook: b.facebook, instagram: b.instagram, suporteWhatsapp: b.suporteWhatsapp,
    });
    await auditarAlteracaoAdmin(req, "admin_plataforma_atualizada", null);
    res.json({ ok: true, ...cfg });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Altera as credenciais do master (e-mail e/ou senha) no Supabase Auth. Exige a
// SENHA ATUAL. Trocar o e-mail também atualiza a allowlist (master_email no banco).
app.patch("/api/admin/conta", exigeSuperAdmin, async (req, res) => {
  try {
    const { senhaAtual, email, novaSenha } = req.body || {};
    const alvo = await masterEmail();
    const chk = await supabaseAnon.auth.signInWithPassword({ email: alvo, password: senhaAtual || "" });
    if (chk.error || !chk.data || !chk.data.session) return res.status(400).json({ erro: "Senha atual incorreta." });

    const updates = {};
    let novoEmail = null;
    if (email && email.trim() && email.trim().toLowerCase() !== alvo) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return res.status(400).json({ erro: "E-mail inválido." });
      novoEmail = email.trim().toLowerCase();
      updates.email = novoEmail;
    }
    if (novaSenha) {
      if (String(novaSenha).length < 6) return res.status(400).json({ erro: "A nova senha deve ter ao menos 6 caracteres." });
      updates.password = novaSenha;
    }
    if (!Object.keys(updates).length) return res.status(400).json({ erro: "Nada para alterar." });

    const upd = await supabaseAdmin.auth.admin.updateUserById(req.adminUserId, updates);
    if (upd.error) return res.status(400).json({ erro: "Não foi possível atualizar a conta." });
    if (novoEmail) await plataforma.salvarMaster({ email: novoEmail }); // allowlist segue o e-mail
    // Derruba as OUTRAS sessões: um refresh token roubado não pode sobreviver à
    // troca de credencial (mesma regra do restaurante). Mantém a de quem está
    // trocando, para o admin não cair do painel no meio do trabalho. Leva junto a
    // sessão que o `signInWithPassword` acima criou só para conferir a senha atual
    // — essa verificação é um login de verdade, e cada uma deixava uma sessão para trás.
    const tokenAtual = (req.headers["authorization"] || "").replace("Bearer ", "");
    if (tokenAtual) {
      try { await supabaseAdmin.auth.admin.signOut(tokenAtual, "others"); }
      catch (e) { console.error("master: falha ao revogar outras sessões —", e && e.message); }
    }
    const oQue = (updates.password && novoEmail) ? "Sua senha e e-mail" : updates.password ? "Sua senha" : "Seu e-mail de acesso";
    mail.avisoSeguranca(novoEmail || alvo, oQue).catch((e) => console.error("email aviso master:", e.message));
    await auditarAlteracaoAdmin(req, "admin_credenciais_atualizadas", null, {
      emailAlterado: Boolean(novoEmail), senhaAlterada: Boolean(novaSenha),
    });
    res.json({ ok: true, email: novoEmail || alvo });
  } catch (e) {
    console.error("admin conta:", e.message);
    res.status(400).json({ erro: "Falha ao atualizar a conta." });
  }
});

app.post("/api/admin/tenants", exigeSuperAdmin, async (req, res) => {
  try {
    const { nome, email, senha } = req.body || {};
    if (!nome || !email || !senha) return res.status(400).json({ erro: "Preencha todos os campos." });
    if (senha.length < 6) return res.status(400).json({ erro: "Senha deve ter pelo menos 6 caracteres." });
    const empresa = await empresas.cadastrar({ nome, email, senha });
    await auditarAlteracaoAdmin(req, "admin_restaurante_criado", empresa.slug);
    res.json({ ok: true, slug: empresa.slug, nome: empresa.nome });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.patch("/api/admin/tenants/:slug/suspender", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    // Efeito real: login recusado (autenticar filtra ativo) + exigeAuth checa ativo
    // a cada request (sessão aberta cai no próximo request); e o bot é derrubado.
    await empresas.setAtivo(slug, 0);
    await multiBot.desconectar(slug);
    // Pausa a cobrança no Stripe (reversível) para não cobrar enquanto suspenso.
    // O bloqueio de acesso já aconteceu; se o Stripe falhar, avisamos o admin.
    let avisoStripe = null;
    if (emp.stripeSubscriptionId) {
      try {
        await stripeBilling.pausarAssinatura(emp.stripeSubscriptionId);
      } catch (e) {
        console.error("pausar assinatura ao suspender:", e.message);
        avisoStripe = "Tenant suspenso, mas NÃO consegui pausar a cobrança no Stripe. Verifique no painel do Stripe ou contate o suporte para evitar cobrança indevida.";
      }
    }
    await auditarAlteracaoAdmin(req, "admin_restaurante_suspenso", slug, { ajusteCobrancaPendente: Boolean(avisoStripe) });
    res.json({ ok: true, ativo: false, avisoStripe });
  } catch (e) {
    console.error("admin suspender tenant:", e.message);
    res.status(500).json({ erro: "Não foi possível suspender o restaurante. Tente de novo." });
  }
});

app.patch("/api/admin/tenants/:slug/reativar", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    await empresas.setAtivo(slug, 1);
    // Retoma a cobrança pausada na suspensão. Falhou? Reativa mesmo assim e avisa.
    let avisoStripe = null;
    if (emp.stripeSubscriptionId) {
      try {
        await stripeBilling.retomarAssinatura(emp.stripeSubscriptionId);
      } catch (e) {
        console.error("retomar assinatura ao reativar:", e.message);
        avisoStripe = "Tenant reativado, mas NÃO consegui retomar a cobrança no Stripe. Verifique no painel do Stripe ou contate o suporte.";
      }
    }
    await auditarAlteracaoAdmin(req, "admin_restaurante_reativado", slug, { ajusteCobrancaPendente: Boolean(avisoStripe) });
    res.json({ ok: true, ativo: true, avisoStripe });
  } catch (e) {
    console.error("admin reativar tenant:", e.message);
    res.status(500).json({ erro: "Não foi possível reativar o restaurante. Tente de novo." });
  }
});

app.delete("/api/admin/tenants/:slug", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const { confirmacao } = req.body || {};

    if (confirmacao !== slug) {
      return res.status(400).json({ erro: "Confirmação não confere. Envie { confirmacao: \"<slug>\" } igual ao slug." });
    }

    const empresa = await empresas.buscarPorSlug(slug);
    if (!empresa) return res.status(404).json({ erro: "Tenant não encontrado." });

    // Se houver assinatura no Stripe, CANCELA antes de apagar — senão ficaria órfã
    // cobrando o cartão. Falhou? Aborta a exclusão (não deixa cobrança viva).
    if (empresa.stripeSubscriptionId) {
      try {
        await stripeBilling.cancelarAssinatura(empresa.stripeSubscriptionId);
      } catch (e) {
        console.error("cancelar assinatura na exclusão (master):", e.message);
        return res.status(502).json({
          erro: "Não foi possível cancelar a assinatura no Stripe, então o tenant NÃO foi excluído (evita cobrança órfã). Verifique no painel do Stripe e tente de novo; se persistir, contate o suporte.",
        });
      }
    }

    // Daqui para baixo o Stripe JÁ foi cancelado. Uma falha agora deixa um estado
    // meio-termo (assinatura cancelada, tenant de pé), e antes disso a requisição
    // ficava pendurada: o admin não recebia resposta nenhuma e não tinha como saber
    // em que pé as coisas ficaram. A mensagem diz exatamente isso, para a segunda
    // tentativa ser uma decisão e não um chute.
    try {
      // Ordem: parar o bot (libera a sessão em disco) → excluir (linha + cascade de
      // pedidos + usuário do Auth + pasta do tenant).
      await multiBot.desconectar(slug);
      await empresas.excluir(slug);
      await auditarAlteracaoAdmin(req, "admin_restaurante_excluido", slug);
    } catch (e) {
      console.error("admin excluir tenant:", e.message);
      return res.status(500).json({
        erro: empresa.stripeSubscriptionId
          ? "A assinatura já foi cancelada no Stripe, mas o restaurante NÃO foi excluído. Ele segue de pé e sem cobrança. Tente excluir de novo; se persistir, contate o suporte."
          : "Não foi possível excluir o restaurante. Nada foi apagado. Tente de novo.",
      });
    }

    res.json({ ok: true });
  } catch (e) {
    console.error("admin excluir tenant (inesperado):", e.message);
    res.status(500).json({ erro: "Não foi possível excluir o restaurante." });
  }
});

// ---- Super-admin: assinatura por tenant ----

// Detalhe de billing + histórico de faturas (Stripe) de um tenant.
app.get("/api/admin/tenants/:slug/assinatura", exigeSuperAdmin, async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.params.slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    let faturas = [];
    if (stripeBilling.CONFIGURADO && emp.stripeCustomerId) {
      faturas = await stripeBilling.listarFaturas(emp.stripeCustomerId).catch(() => []);
    }
    const estado = multiBot.getEstado(emp.slug);
    res.json({
      slug: emp.slug, nome: emp.nome, email: emp.email, criadoEm: emp.criado_em,
      ativo: !!emp.ativo,
      plano: empresas.planoDe(emp),
      assinaturaStatus: emp.assinaturaStatus,
      trialAte: emp.trialAte,
      proximaCobranca: emp.proximaCobranca,
      temAssinaturaStripe: !!emp.stripeSubscriptionId,
      temCustomerStripe: !!emp.stripeCustomerId,
      conectado: estado.status === "conectado",
      stripeConfigurado: stripeBilling.CONFIGURADO,
      faturas,
    });
  } catch (e) {
    console.error("admin assinatura:", e.message);
    res.status(500).json({ erro: "Falha ao carregar a assinatura." });
  }
});

// Troca o plano do tenant (Essencial <-> Completo). Com assinatura viva no Stripe,
// troca o preço lá (proration); senão (cortesia/sem Stripe), só ajusta a coluna.
app.patch("/api/admin/tenants/:slug/plano", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const plano = req.body && req.body.plano;
    if (plano !== "essencial" && plano !== "completo") return res.status(400).json({ erro: "Plano inválido." });
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    if (empresas.planoDe(emp) === plano) return res.json({ ok: true, plano, jaNoPlano: true });
    try {
      const temStripeVivo = emp.stripeSubscriptionId && ["trialing", "active", "past_due"].includes(emp.assinaturaStatus);
      if (temStripeVivo && stripeBilling.CONFIGURADO) {
        await stripeBilling.trocarPlano(slug, emp.stripeSubscriptionId, plano); // proration + aplica plano
      } else {
        await empresas.atualizarAssinatura(slug, { plano }); // override (cortesia / sem Stripe)
      }
      await auditarAlteracaoAdmin(req, "admin_plano_alterado", slug, { anterior: empresas.planoDe(emp), plano });
      res.json({ ok: true, plano });
    } catch (e) {
      console.error("admin trocar plano:", e.message);
      res.status(500).json({ erro: "Não foi possível trocar o plano." });
    }
  } catch (e) {
    console.error("admin trocar plano:", e.message);
    res.status(500).json({ erro: "Não foi possível trocar o plano." });
  }
});

// Libera acesso manual (cortesia). Funciona com ou sem Stripe: se houver assinatura
// viva, PAUSA a cobrança no Stripe (behavior:void) para o cartão NÃO ser cobrado no
// fim do trial — a cortesia sozinha é invisível ao Stripe. O webhook, por sua vez,
// preserva a cortesia (ver aplicarSubscription em src/stripe.js).
app.patch("/api/admin/tenants/:slug/assinatura/cortesia", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    let pausado = true;
    if (emp.stripeSubscriptionId && stripeBilling.CONFIGURADO) {
      try {
        await stripeBilling.pausarAssinatura(emp.stripeSubscriptionId);
        // Anula fatura já em aberto (caso a cortesia venha depois do trial vencer):
        // a pausa só evita cobranças futuras; a fatura finalizada seguiria cobrando.
        await stripeBilling.anularFaturasAbertas(emp.stripeCustomerId);
      }
      catch (e) { pausado = false; console.error("cortesia: falha ao pausar/anular no Stripe:", e.message); }
    }
    await empresas.atualizarAssinatura(slug, { status: "cortesia", trialAte: null, proximaCobranca: null });
    await auditarAlteracaoAdmin(req, "admin_cortesia_concedida", slug, { pausadoNoStripe: pausado });
    res.json({ ok: true, assinaturaStatus: "cortesia", pausadoNoStripe: pausado });
  } catch (e) {
    console.error("admin cortesia:", e.message);
    res.status(500).json({ erro: "Não foi possível liberar a cortesia." });
  }
});

// Revoga a cortesia (volta a "nenhuma" e derruba o bot). Se a cortesia havia pausado
// a cobrança no Stripe, RETOMA o ciclo normal — o webhook seguinte reflete o status
// real (o tenant volta a pagar/ficar a receber).
app.patch("/api/admin/tenants/:slug/assinatura/revogar", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    if (emp.stripeSubscriptionId && stripeBilling.CONFIGURADO) {
      try { await stripeBilling.retomarAssinatura(emp.stripeSubscriptionId); }
      catch (e) { console.error("revogar: falha ao retomar no Stripe:", e.message); }
    }
    await empresas.atualizarAssinatura(slug, { status: "nenhuma" });
    await multiBot.desconectar(slug).catch(() => {});
    await auditarAlteracaoAdmin(req, "admin_cortesia_revogada", slug);
    res.json({ ok: true, assinaturaStatus: "nenhuma" });
  } catch (e) {
    console.error("admin revogar cortesia:", e.message);
    res.status(500).json({ erro: "Não foi possível revogar a cortesia." });
  }
});

// Cancela a assinatura no Stripe (o webhook subscription.deleted confirma depois).
app.patch("/api/admin/tenants/:slug/assinatura/cancelar", exigeSuperAdmin, async (req, res) => {
  try {
    const slug = req.params.slug;
    const emp = await empresas.buscarPorSlug(slug);
    if (!emp) return res.status(404).json({ erro: "Tenant não encontrado." });
    if (!stripeBilling.CONFIGURADO) return res.status(503).json({ erro: "Pagamento não configurado no servidor." });
    if (!emp.stripeSubscriptionId) return res.status(400).json({ erro: "Este restaurante não tem assinatura no Stripe." });
    try {
      await stripeBilling.cancelarAssinatura(emp.stripeSubscriptionId);
      // Reflexo imediato (o webhook subscription.deleted confirma logo em seguida).
      await empresas.atualizarAssinatura(slug, { status: "canceled" });
      await multiBot.desconectar(slug).catch(() => {});
      await auditarAlteracaoAdmin(req, "admin_assinatura_cancelada", slug);
      res.json({ ok: true, assinaturaStatus: "canceled" });
    } catch (e) {
      console.error("cancelar assinatura:", e.message);
      res.status(500).json({ erro: "Falha ao cancelar no Stripe." });
    }
  } catch (e) {
    console.error("admin cancelar assinatura:", e.message);
    res.status(500).json({ erro: "Não foi possível cancelar a assinatura." });
  }
});

app.get("/api/status", exigeAuth, async (req, res) => {
  res.json(await multiBot.getEstadoPainel(req.slug));
});

// ---- Bot ----

app.post("/api/bot/conectar", botLimiter, exigeAuth, exigePermissao("configuracoes.editar"), exigeAssinatura, async (req, res) => {
  if (process.env.PAINEL_HOMOLOGACAO === "1") {
    return res.status(403).json({ erro: "A conexão com o WhatsApp está desativada no painel de homologação." });
  }
  // Conectar tira do "pausado": depois disso o boot volta a religar este bot.
  await waEstado.retomar(req.slug).catch((e) => console.error("wa-estado.retomar:", e.message));
  multiBot.iniciar(req.slug, req.tenantDir);
  res.json({ ok: true });
});

app.post("/api/bot/desconectar", exigeAuth, exigePermissao("configuracoes.editar"), async (req, res) => {
  await multiBot.desconectar(req.slug, { pausar: true });
  res.json({ ok: true });
});

app.post("/api/bot/resetar", botLimiter, exigeAuth, exigePermissao("configuracoes.editar"), async (req, res) => {
  try {
    await multiBot.resetarSessao(req.slug, req.tenantDir);
    res.json({ ok: true });
  } catch (e) {
    console.error("bot/resetar:", e.message);
    res.status(500).json({ erro: "Não foi possível resetar a sessão. Tente novamente." });
  }
});

// ---- Config / Cardápio ----

app.get("/api/config", exigeAuth, async (req, res) => {
  try {
    await store.ensure(req.tenantDir);
    const cfg = store.getConfig(req.tenantDir);
    // Formas de pagamento sempre canônicas na leitura do painel — mesmo antes de
    // rodar a migração (npm run normalizar-pagamentos), os toggles refletem certo.
    res.json(Object.assign({}, cfg, {
      pagamentos: formasPag.normalizarFormasPagamento(cfg.pagamentos),
    }));
  } catch (e) {
    res.status(500).json({ erro: "Falha ao ler a configuração." });
  }
});

// Clampa VALORES no servidor (validarConfig só checa estrutura/tamanho). Não confia no
// cliente: taxa/frete ≥ 0, faixas com fim ≥ ini, mensagens com teto (vão pro WhatsApp),
// capa/logo só URL http "limpa" (evita quebra de CSS/hotlink na vitrine pública).
const MAX_MSG_CONFIG = 4096;
function normalizarConfigServidor(body) {
  if (!body || typeof body !== "object") return;
  const nn = (v) => Math.max(0, Number(String(v == null ? 0 : v).replace(",", ".")) || 0);
  // Formas de pagamento: vocabulário FIXO (não confia no cliente). Whitelist +
  // dedupe na ordem canônica; migra strings legadas de texto livre no caminho.
  if ("pagamentos" in body) body.pagamentos = formasPag.normalizarFormasPagamento(body.pagamentos);
  if (body.atendimento && typeof body.atendimento === "object" && "taxaEntrega" in body.atendimento) {
    body.atendimento.taxaEntrega = nn(body.atendimento.taxaEntrega);
  }
  if (body.frete && body.frete.raio && Array.isArray(body.frete.raio.faixas)) {
    body.frete.raio.faixas = body.frete.raio.faixas
      .filter((f) => f && typeof f === "object")
      .map((f) => { const ini = nn(f.ini); return Object.assign({}, f, { ini: ini, fim: Math.max(nn(f.fim), ini), valor: nn(f.valor) }); });
  }
  if (body.frete && body.frete.bairro && Array.isArray(body.frete.bairro.faixas)) {
    body.frete.bairro.faixas = body.frete.bairro.faixas
      .filter((b) => b && typeof b === "object" && String(b.nome || "").trim())
      .map((b) => ({ nome: String(b.nome).trim().slice(0, 80), valor: nn(b.valor) }));
  }
  if (body.mensagens && typeof body.mensagens === "object") {
    for (const k in body.mensagens) {
      if (typeof body.mensagens[k] === "string") body.mensagens[k] = body.mensagens[k].slice(0, MAX_MSG_CONFIG);
    }
  }
  if (body.impressao && typeof body.impressao === "object" && !Array.isArray(body.impressao)) {
    body.impressao = Object.assign({}, body.impressao);
    if (body.impressao.caixa && typeof body.impressao.caixa === "object" && !Array.isArray(body.impressao.caixa)) {
      body.impressao.caixa = {
        suprimento: body.impressao.caixa.suprimento === true,
        sangria: body.impressao.caixa.sangria === true,
        cancelamento: body.impressao.caixa.cancelamento === true,
      };
    } else if ("caixa" in body.impressao) {
      body.impressao.caixa = { suprimento: false, sangria: false, cancelamento: false };
    }
  } else if ("impressao" in body && body.impressao != null) {
    body.impressao = {};
  }
  if (body.restaurante && typeof body.restaurante === "object") {
    for (const campo of ["capa", "logo"]) {
      const v = body.restaurante[campo];
      if (typeof v === "string" && v && !/^https?:\/\/[^\s"'()\\<>]+$/i.test(v.trim())) body.restaurante[campo] = "";
    }
  }
}

app.put("/api/config", exigeAuth, exigePermissao("configuracoes.editar"), async (req, res) => {
  const invalido = validarConfig(req.body);
  if (invalido) return res.status(400).json({ erro: invalido });
  try {
    const body = req.body;
    normalizarConfigServidor(body);
    let avisoFrete = null;
    // Frete por raio/bairro: feature do Plano Completo. O modo escolhido é GUARDADO
    // mesmo sem acesso: quem decide o que é cobrado é `freteEfetivo`, a cada
    // cobrança, e a config volta a valer no Completo (feature 001). Trocar para
    // fixo aqui apagava a escolha do dono em silêncio. Sem acesso, só pula a
    // geocodificação, que gastaria chamada externa à toa.
    if (body.frete && body.frete.modo === "raio") {
      const emp = await empresas.buscarPorSlug(req.slug);
      if (empresas.temFreteRaio(emp)) {
        // Geocodifica o endereço da empresa 1x (regeocodifica só se o endereço mudou).
        const raio = body.frete.raio || (body.frete.raio = {});
        const endEmpresa = frete.montarEnderecoCompleto(body.restaurante || {});
        if (endEmpresa === "Brasil") {
          avisoFrete = "Cadastre o endereço completo do restaurante (com número) para o frete por raio funcionar.";
        } else if (!raio.coordEmpresa || raio.enderecoBase !== endEmpresa) {
          const coord = await frete.geocodificar(endEmpresa);
          if (coord) { raio.coordEmpresa = coord; raio.enderecoBase = endEmpresa; }
          // Sem coordenada nova, as antigas ficam: apagá-las jogaria todo cliente
          // para fora da área e derrubaria a entrega na hora. Mas o dono precisa
          // saber que o frete continua saindo do endereço anterior, senão lê o
          // aviso como "falhou o mapa" e segue cobrando pela distância errada.
          else if (raio.coordEmpresa) {
            avisoFrete = "Não foi possível localizar o novo endereço no mapa. O frete por raio continua sendo calculado pelo endereço anterior (" + raio.enderecoBase + ") até isso ser corrigido.";
          } else {
            avisoFrete = "Não foi possível localizar o endereço do restaurante no mapa. Confira o endereço cadastrado.";
          }
        }
      }
    }
    await store.setConfig(req.tenantDir, body);
    res.json({ ok: true, avisoFrete });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// ---- Conta de acesso (e-mail/senha de login) ----
// E-mail/senha vivem no Supabase Auth, não no `config`. Rotas separadas.
app.get("/api/conta", exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp) return res.status(404).json({ erro: "Conta não encontrada." });
    res.json({ email: emp.email, nome: emp.nome, plano: empresas.planoDe(emp) });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao ler a conta." });
  }
});

app.get("/api/conta/termos", exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  try {
    const estado = await empresas.consultarAceiteTermos(req.empresaId);
    if (!estado) return res.status(404).json({ erro: "Conta não encontrada." });
    res.json(estado);
  } catch {
    res.status(500).json({ erro: "Não foi possível conferir o aceite dos Termos." });
  }
});

app.post("/api/conta/termos", contaLimiter, exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  const { aceito, versao } = req.body || {};
  if (aceito !== true) return res.status(400).json({ erro: "Confirme que você aceita os Termos de Uso." });
  if (versao !== empresas.TERMOS_VERSAO) {
    return res.status(409).json({ erro: "Abra a versão atual dos Termos de Uso.", versaoAtual: empresas.TERMOS_VERSAO });
  }
  try {
    const estado = await empresas.aceitarTermos(req.empresaId);
    if (!estado) return res.status(404).json({ erro: "Conta não encontrada." });
    res.json(estado);
  } catch {
    res.status(500).json({ erro: "Não foi possível registrar o aceite dos Termos. Tente novamente." });
  }
});

app.patch("/api/conta/senha", contaLimiter, exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  try {
    const { senhaAtual, novaSenha } = req.body || {};
    // Passa o JWT atual p/ revogar as OUTRAS sessões após a troca (um refresh token
    // vazado não sobrevive à troca de senha; a sessão atual do dono é preservada).
    const jwt = (req.headers["authorization"] || "").replace("Bearer ", "");
    await empresas.trocarSenha(req.slug, senhaAtual, novaSenha, jwt);
    const emp = await empresas.buscarPorSlug(req.slug);
    if (emp) mail.avisoSeguranca(emp.email, "Sua senha").catch((e) => console.error("email aviso senha:", e.message));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

app.patch("/api/conta/email", contaLimiter, exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  try {
    const { senhaAtual, novoEmail } = req.body || {};
    const jwt = (req.headers["authorization"] || "").replace("Bearer ", "");
    const email = await empresas.trocarEmail(req.slug, senhaAtual, novoEmail, jwt);
    mail.avisoSeguranca(email, "Seu e-mail de acesso").catch((e) => console.error("email aviso email:", e.message));
    res.json({ ok: true, email });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// LGPD — Exportar meus dados: devolve TODO o conteúdo do tenant (acesso +
// portabilidade). O cliente baixa como arquivo JSON.
app.get("/api/conta/exportar", exigeAuth, exigePermissao("conta.credenciais"), async (req, res) => {
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    if (!emp) return res.status(404).json({ erro: "Conta não encontrada." });
    await store.ensure(req.tenantDir);
    const dados = {
      exportadoEm: new Date().toISOString(),
      empresa: {
        nome: emp.nome,
        email: emp.email,
        slug: emp.slug,
        criadoEm: emp.criado_em,
      },
      assinatura: {
        status: emp.assinaturaStatus,
        trialAte: emp.trialAte,
        proximaCobranca: emp.proximaCobranca,
      },
      config: store.getConfig(req.tenantDir),
      cardapio: store.getCardapio(req.tenantDir),
      pedidos: await pedidos.lerTodos(req.tenantDir),
      clientes: await clientes.exportar(req.tenantDir),
      contasReceber: await receber.exportar(req.empresaId),
    };
    await auditoria.registrar("dados_exportados", req.slug, {}); // trilha LGPD
    res.json(dados);
  } catch (e) {
    res.status(500).json({ erro: "Falha ao exportar os dados." });
  }
});

// LGPD — Excluir minha conta (autoatendimento, DESTRUTIVO). Exige a senha
// atual + confirmação textual. Apaga tudo (empresa, pedidos em cascata,
// sessão do WhatsApp, usuário do Auth e imagens). Desconecta o bot antes.
app.delete("/api/conta", contaLimiter, exigeAuth, exigePermissao("conta.excluir"), async (req, res) => {
  try {
    const { senhaAtual, confirmacao } = req.body || {};
    if (confirmacao !== "EXCLUIR") {
      return res.status(400).json({ erro: 'Digite "EXCLUIR" para confirmar.' });
    }
    const ok = await empresas.conferirSenha(req.slug, senhaAtual);
    if (!ok) return res.status(400).json({ erro: "Senha atual incorreta." });

    // Se houver assinatura ativa no Stripe, CANCELA antes de apagar — senão a
    // assinatura ficaria órfã cobrando o cartão. Falhou? Aborta a exclusão.
    const emp = await empresas.buscarPorSlug(req.slug);
    if (emp && emp.stripeSubscriptionId) {
      try {
        await stripeBilling.cancelarAssinatura(emp.stripeSubscriptionId);
      } catch (e) {
        console.error("cancelar assinatura na exclusão (self):", e.message);
        return res.status(502).json({
          erro: "Não foi possível cancelar sua assinatura agora, então não excluímos a conta para evitar cobranças. Tente novamente em instantes; se persistir, fale com o suporte.",
        });
      }
    }

    await multiBot.desconectar(req.slug).catch(() => {});
    const contato = emp ? { email: emp.email, nome: emp.nome } : null;
    await empresas.excluir(req.slug);
    await auditoria.registrar("conta_excluida", req.slug, {}); // trilha LGPD (slug em texto sobrevive à exclusão)
    if (contato) mail.contaExcluida(contato.email, contato.nome).catch((e) => console.error("email exclusao:", e.message));
    limparSessaoCookies(req, res); // conta apagada → derruba a sessão
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao excluir a conta." });
  }
});

function validarClientePainel(body = {}) {
  const tipo = String(body.tipo || "PF").toUpperCase() === "PJ" ? "PJ" : "PF";
  const nome = String(body.nome || "").trim();
  const telefone = normalizarTelefone(body.telefone);
  const documento = normalizarDocumento(body.documento);
  const email = String(body.email || "").trim();
  const limite = Number(String(body.limite_credito ?? body.limiteCredito ?? 0).replace(",", "."));
  const vencTipo = String(body.vencimento_tipo || body.vencimentoTipo || "dia_fixo") === "dias_apos" ? "dias_apos" : "dia_fixo";
  const vencValor = Number(body.vencimento_valor ?? body.vencimentoValor ?? (vencTipo === "dia_fixo" ? 10 : 30));

  if (!nome) return "Informe o nome do cliente.";
  if (nome.length > 200) return "Nome grande demais.";
  if (!telefone) return "Informe o telefone com DDD.";
  if (!validarTelefone(telefone)) return "Telefone inválido. Use DDD + número.";
  if (documento && !validarDocumento(tipo, documento)) {
    return tipo === "PJ" ? "CNPJ inválido. Confira os números." : "CPF inválido. Confira os números.";
  }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return "E-mail inválido.";
  if (!Number.isFinite(limite) || limite < 0) return "Limite de crédito inválido.";
  if (vencTipo === "dia_fixo" && (!Number.isInteger(vencValor) || vencValor < 1 || vencValor > 31)) return "Dia de vencimento inválido.";
  if (vencTipo === "dias_apos" && (!Number.isInteger(vencValor) || vencValor < 1 || vencValor > 365)) return "Quantidade de dias inválida.";
  return null;
}

app.get("/api/clientes", exigeAuth, exigePermissao("clientes.ver"), async (req, res) => {
  try {
    const busca = String(req.query.busca || "").trim();
    const tipo = String(req.query.tipo || "").trim();
    const origem = String(req.query.origem || "").trim();
    const page = Math.max(1, parseInt(req.query.page || "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || "20", 10) || 20));
    const dados = await clientes.listar(req.tenantDir, { busca, tipo, origem, page, limit });
    res.json(dados);
  } catch (e) {
    console.error("GET /api/clientes:", e.message);
    res.status(500).json({ erro: "Falha ao listar clientes." });
  }
});

app.get("/api/clientes/:id", exigeAuth, exigePermissao("clientes.ver"), async (req, res) => {
  try {
    const item = await clientes.obter(req.tenantDir, req.params.id);
    if (!item) return res.status(404).json({ erro: "Cliente não encontrado." });
    res.json(item);
  } catch (e) {
    console.error("GET /api/clientes/:id:", e.message);
    res.status(500).json({ erro: "Falha ao carregar cliente." });
  }
});

app.post("/api/clientes", exigeAuth, exigePermissao("clientes.editar"), async (req, res) => {
  const invalido = validarClientePainel(req.body || {});
  if (invalido) return res.status(400).json({ erro: invalido });
  try {
    const item = await clientes.criar(req.tenantDir, req.body || {});
    res.status(201).json(item);
  } catch (e) {
    if (e && (e.codigo === "telefone_duplicado" || e.codigo === "documento_duplicado")) {
      return res.status(409).json({ erro: e.message, codigo: e.codigo });
    }
    console.error("POST /api/clientes:", e.message);
    res.status(500).json({ erro: "Falha ao salvar cliente." });
  }
});

app.put("/api/clientes/:id", exigeAuth, exigePermissao("clientes.editar"), async (req, res) => {
  const invalido = validarClientePainel(req.body || {});
  if (invalido) return res.status(400).json({ erro: invalido });
  try {
    const item = await clientes.atualizar(req.tenantDir, req.params.id, req.body || {});
    res.json(item);
  } catch (e) {
    if (e && e.codigo === "nao_encontrado") return res.status(404).json({ erro: "Não encontrado." });
    if (e && (e.codigo === "telefone_duplicado" || e.codigo === "documento_duplicado")) {
      return res.status(409).json({ erro: e.message, codigo: e.codigo });
    }
    console.error("PUT /api/clientes/:id:", e.message);
    res.status(500).json({ erro: "Falha ao salvar cliente." });
  }
});

app.delete("/api/clientes/:id", exigeAuth, exigePermissao("clientes.editar"), async (req, res) => {
  try {
    await clientes.excluir(req.tenantDir, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    if (e && e.codigo === "nao_encontrado") return res.status(404).json({ erro: "Não encontrado." });
    if (e && e.codigo === "tem_contas") return res.status(409).json({ erro: e.message });
    console.error("DELETE /api/clientes/:id:", e.message);
    res.status(500).json({ erro: "Falha ao excluir cliente." });
  }
});


app.get("/api/cardapio", exigeAuth, async (req, res) => {
  try {
    await store.ensure(req.tenantDir);
    res.json(store.getCardapio(req.tenantDir));
  } catch (e) {
    res.status(500).json({ erro: "Falha ao ler o cardápio." });
  }
});

// Normaliza o CONTEÚDO do cardápio no SERVIDOR (fonte da verdade — não confia no
// cliente): preço/estoque ≥ 0, variações normalizadas COM id garantido (sem id → nunca
// dava baixa de estoque) e biblioteca de grupos normalizada. A projeção pública já
// normalizava na leitura, mas o jsonb salvo ficava inválido p/ dashboard/itens_venda/impressão.
function normalizarConteudoCardapio(cardapio) {
  const cats = ((cardapio && cardapio.categorias) || []).map((c) => {
    if (!c) return c;
    const itens = ((c.itens) || []).map((it) => {
      if (!it) return it;
      const out = Object.assign({}, it);
      const ehKg = out.unidade === "kg";
      out.preco = Math.max(0, Number(String(out.preco == null ? 0 : out.preco).replace(",", ".")) || 0);
      // custo médio do item: positivo com 6 casas; zero/vazio/lixo = sem custo (remove).
      if (out.precoCusto !== undefined) {
        const custo = Number(String(out.precoCusto == null ? "" : out.precoCusto).replace(",", "."));
        if (Number.isFinite(custo) && custo > 0) out.precoCusto = Math.round(custo * 1e6) / 1e6;
        else delete out.precoCusto;
      }
      // estoque do item: vazio = ilimitado (remove); senão clampa ≥ 0 (kg decimal / un inteiro)
      if (out.estoque === "" || out.estoque == null) { delete out.estoque; delete out.estoqueMinimo; }
      else {
        out.estoque = ehKg
          ? Math.max(0, parseFloat(String(out.estoque).replace(",", ".")) || 0)
          : Math.max(0, parseInt(out.estoque, 10) || 0);
      }
      if (Array.isArray(out.variacoes) && out.variacoes.length) {
        out.variacoes = variacoesMod.normalizarVariacoes(out.variacoes).map((v) => Object.assign({}, v, {
          id: (v.id && String(v.id).trim()) ? String(v.id) : ("v" + Math.random().toString(36).slice(2, 9)),
        }));
        // Item com variações: o estoque é por opção — o pai não controla nada. Remove
        // estoque do pai para não checar/baixar contra a qtd do item (evita confusão).
        delete out.estoque; delete out.estoqueMinimo;
      }
      // Formato antigo: as opções do item vêm SÓ da biblioteca (`item.grupos`).
      // Ninguém mais lê `composicao`/`opcionais` do item, então salvar o cardápio
      // apaga o resto em vez de regravá-lo — dado morto que fica no jsonb reaparece
      // em auditoria/exportação e sugere uma regra que não existe mais.
      delete out.composicao;
      delete out.opcionais;
      return out;
    });
    return Object.assign({}, c, { itens });
  });
  const saida = Object.assign({}, cardapio, { categorias: cats });
  // Biblioteca de complementos: grava o `tipo` resolvido (composicao|complemento) e
  // zera preço em grupo de composição, pra não depender de inferência na leitura.
  if (Array.isArray(cardapio && cardapio.grupos)) {
    saida.grupos = gruposMod.normalizarBiblioteca(cardapio.grupos);
  }
  return saida;
}

app.put("/api/cardapio", exigeAuth, exigePermissao("cardapio.editar"), async (req, res) => {
  const invalido = validarCardapio(req.body);
  if (invalido) return res.status(400).json({ erro: invalido });
  try {
    // Padroniza os nomes E normaliza o conteúdo no servidor — toda salvada passa por
    // aqui, então o cardápio fica consistente no banco (imune a cache/stale panel/forja).
    await store.setCardapio(req.tenantDir, texto.padronizarNomesCardapio(normalizarConteudoCardapio(req.body)));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message });
  }
});

// Link público do cardápio web + QR Code (p/ o dono copiar/imprimir e divulgar).
// A URL usa o host da requisição (localhost no teste, domínio em produção) — fonte
// única da verdade. QR como data URL PNG (CSP libera imgSrc data:).
app.get("/api/cardapio/link", exigeAuth, async (req, res) => {
  try {
    const url = `${baseUrlDe(req)}/c/${req.slug}`;
    const qr = await QRCode.toDataURL(url, { margin: 2, width: 512 });
    res.json({ url, qr });
  } catch (e) {
    console.error("GET /api/cardapio/link:", e.message);
    res.status(500).json({ erro: "Falha ao gerar o link do cardápio." });
  }
});

// Quantas vendas o item já teve (decide o modal de exclusão no painel).
app.get("/api/cardapio/item/:id/vendas", exigeAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ erro: "id inválido" });
    const vendas = await pedidos.contarVendasDoItem(req.tenantDir, id);
    res.json({ vendas });
  } catch (e) {
    console.error("GET item vendas:", e.message);
    res.status(500).json({ erro: "Falha ao checar vendas." });
  }
});

// ============================================================
// CONTROLE DE ESTOQUE (Plano Completo) — visão consolidada + trilha.
// A lista sai do CACHE do cardápio (sem ida ao banco); só o extrato consulta.
// ============================================================

app.get("/api/estoque", exigeAuth, exigePermissao("estoque.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    await store.ensure(req.tenantDir);
    const linhas = estoque.linhasDeEstoque(store.getCardapio(req.tenantDir));
    const controlados = linhas.filter((l) => l.controlado);
    res.json({
      linhas,
      contadores: {
        controlados: controlados.length,
        esgotados: controlados.filter((l) => l.esgotado).length,
        baixos: controlados.filter((l) => l.baixo).length,
      },
    });
  } catch (e) {
    console.error("GET /api/estoque:", e.message);
    res.status(500).json({ erro: "Não foi possível carregar o estoque." });
  }
});

app.get("/api/estoque/movimentos", exigeAuth, exigePermissao("estoque.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const itemId = String(req.query.itemId || "");
  if (!itemId) return res.status(400).json({ erro: "Informe o produto." });
  const variacaoId = req.query.variacaoId ? String(req.query.variacaoId) : null;
  try {
    const [movimentos, resumo] = await Promise.all([
      estoqueDb.listar(req.tenantDir, {
        itemId, variacaoId, limite: req.query.limite, antes: req.query.antes || null, antesId: req.query.antesId || null,
        tipo: estoqueDb.TIPOS.includes(String(req.query.tipo || "")) ? String(req.query.tipo) : null,
        comCusto: req.query.comCusto === "1",
      }),
      estoqueDb.resumo(req.tenantDir, { itemId, variacaoId, dias: 30 }),
    ]);
    res.json({ movimentos, resumo });
  } catch (e) {
    console.error("GET /api/estoque/movimentos:", e.message);
    res.status(500).json({ erro: "Não foi possível carregar o histórico." });
  }
});

// Extrato GERAL: todos os produtos do tenant numa lista só (aba Relatórios),
// mesmos gates da rota de produto único. `tipos` vem separado por vírgula;
// `periodo` ('hoje'|'7dias') ou `desde`/`ate` customizado, mesma validação
// `dataOk` já usada em GET /api/pedidos.
app.get("/api/estoque/geral", exigeAuth, exigePermissao("estoque.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const q = req.query || {};
  const tipos = q.tipos ? String(q.tipos).split(",").map((t) => t.trim()).filter(Boolean) : null;
  const periodo = q.periodo === "hoje" || q.periodo === "7dias" ? q.periodo : null;
  const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  try {
    const movimentos = await estoqueDb.listarGeral(req.tenantDir, {
      tipos,
      periodo,
      desde: dataOk(q.desde) ? q.desde : null,
      ate: dataOk(q.ate) ? q.ate : null,
      limite: q.limite,
      antes: q.antes || null,
      antesId: q.antesId || null,
    });
    res.json({ movimentos });
  } catch (e) {
    console.error("GET /api/estoque/geral:", e.message);
    res.status(500).json({ erro: "Não foi possível carregar o extrato." });
  }
});

// Lança um movimento manual (entrada, perda ou contagem) na tela de Controle
// de estoque. Saldo e movimento são gravados juntos, na mesma transação, sob
// o lock do tenant (ajustarEstoqueTx) — o cache só sincroniza após o COMMIT.
app.post("/api/estoque/movimentos", exigeAuth, exigePermissao("estoque.movimentar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  const tipo = String(b.tipo || "");
  if (!["entrada", "perda", "contagem"].includes(tipo)) {
    return res.status(400).json({ erro: "Movimento inválido." });
  }
  const itemId = String(b.itemId || "");
  if (!itemId) return res.status(400).json({ erro: "Informe o produto." });
  const num = (v) => Math.max(0, parseFloat(String(v).replace(",", ".")) || 0);
  // `contado` não pode ser pré-coagido pra 0: um payload que esqueceu o campo
  // (ou mandou algo não numérico) precisa ser REJEITADO, não lido como "contei
  // zero" — isso zeraria o saldo do produto (e ligaria o controle) por engano.
  // A tolerância à vírgula decimal continua valendo pro valor válido.
  let contado = 0;
  if (tipo === "contagem") {
    contado = parseFloat(String(b.contado).replace(",", "."));
    if (!Number.isFinite(contado)) {
      return res.status(400).json({ erro: "Informe uma contagem numérica válida." });
    }
  } else if (num(b.quantidade) <= 0) {
    return res.status(400).json({ erro: "Informe uma quantidade maior que zero." });
  } else if (tipo === "entrada" && b.porEmbalagem != null && b.porEmbalagem !== "" && num(b.porEmbalagem) <= 0) {
    return res.status(400).json({ erro: "Informe quantas unidades vêm na embalagem." });
  }
  try {
    // comTransacao DENTRO do try: se o banco não entregar conexão, a falha vira
    // resposta em vez de deixar a requisição pendurada (test/transacao-unica).
    const r = await db.comTransacao((client) => store.ajustarEstoqueTx(client, req.tenantDir, {
      itemId, variacaoId: b.variacaoId ? String(b.variacaoId) : null, tipo,
      quantidade: num(b.quantidade), contado,
      // Entrada: embalagem e preço são opcionais. Sem `porEmbalagem` vale 1 (avulso,
      // e o formato antigo da rota); sem preço, o saldo soma e o custo não muda.
      porEmbalagem: tipo === "entrada" && b.porEmbalagem != null && b.porEmbalagem !== "" ? num(b.porEmbalagem) : null,
      precoEmbalagem: tipo === "entrada" ? num(b.precoEmbalagem) : 0,
      // A entrada não tem observação (decisão do dono); perda e contagem guardam o motivo.
      obs: tipo === "entrada" ? "" : String(b.obs || "").slice(0, 200),
    }));
    store.sincronizarCardapio(req.tenantDir, r.cardapio);
    // `quantidade` sai do SALDO resultante, não do movimento. Contagem que liga o
    // controle em zero não gera movimento (delta zero), mas o produto passou a ser
    // controlado e esgotado: devolvendo null, a tela saía cedo e seguia mostrando
    // "Sem controle" até um F5, enquanto o servidor já bloqueava a venda.
    const saldoAgora = estoque.acharSaldo(r.cardapio, itemId, b.variacaoId ? String(b.variacaoId) : null);
    res.json({
      ok: true,
      movimento: r.movimento,
      quantidade: saldoAgora && saldoAgora.controlado ? saldoAgora.quantidade : null,
      custo: saldoAgora ? saldoAgora.custo : null,
    });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Não foi possível registrar o movimento." });
  }
});

// Mínimo não mexe em saldo, então NÃO é movimento: grava direto no cardápio.
app.post("/api/estoque/minimo", exigeAuth, exigePermissao("estoque.movimentar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  const itemId = String(b.itemId || "");
  if (!itemId) return res.status(400).json({ erro: "Informe o produto." });
  // Malformado (ausente/não numérico) é REJEITADO, não virado 0 em silêncio —
  // 0 é um mínimo legítimo, então só a coerção silenciosa era o problema.
  const minimo = parseFloat(String(b.minimo).replace(",", "."));
  if (!Number.isFinite(minimo)) {
    return res.status(400).json({ erro: "Informe um mínimo numérico válido." });
  }
  // Sob a mesma trava dos movimentos: lê a versão FRESCA do banco em vez do cache.
  // Lendo do cache, uma baixa que commitasse entre a leitura e a escrita era
  // sobrescrita, e o `diffEstoque` do setCardapio ainda gravava a diferença como
  // "ajuste" do editor — o estoque sumia e a trilha apontava o motivo errado.
  try {
    const r = await db.comTransacao((client) => store.definirMinimoTx(client, req.tenantDir, {
      itemId, variacaoId: b.variacaoId ? String(b.variacaoId) : null, minimo,
    }));
    store.sincronizarCardapio(req.tenantDir, r.cardapio);
    res.json({ ok: true });
  } catch (e) {
    const naoAchou = /não encontrado/i.test(e.message || "");
    res.status(naoAchou ? 404 : 400).json({ erro: e.message || "Não foi possível salvar o mínimo." });
  }
});

// Parar de controlar: o produto volta a ser ilimitado e o saldo é descartado. O
// editor do produto já fazia isso apagando o campo Estoque ("Em branco = ilimitado"),
// mas quem ligou o controle por engano estava na tela de Controle de estoque, que
// só sabia ligar — e item controlado com saldo zero SOME da venda como esgotado.
// Rota própria em vez de mandar o cardápio inteiro do painel: o PUT /api/cardapio
// carrega a cópia que o navegador tem, e uma venda que caísse no meio seria desfeita.
app.post("/api/estoque/controle", exigeAuth, exigePermissao("estoque.movimentar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  const itemId = String(b.itemId || "");
  if (!itemId) return res.status(400).json({ erro: "Informe o produto." });
  // Só o desligar passa por aqui. Ligar continua sendo a CONTAGEM inicial, que já
  // existe e nasce com o número que o dono contou; um "ligar" sem número criaria um
  // segundo caminho para o mesmo lugar, com saldo zero e o produto fora de venda.
  if (b.ativo !== false) {
    return res.status(400).json({ erro: "Para ligar o controle, faça a contagem inicial do produto." });
  }
  try {
    const r = await db.comTransacao((client) => store.pararControleTx(client, req.tenantDir, {
      itemId, variacaoId: b.variacaoId ? String(b.variacaoId) : null,
    }));
    store.sincronizarCardapio(req.tenantDir, r.cardapio);
    res.json({ ok: true });
  } catch (e) {
    const naoAchou = /não encontrado/i.test(e.message || "");
    res.status(naoAchou ? 404 : 400).json({ erro: e.message || "Não foi possível desligar o controle." });
  }
});

// ============================================================
// FORNECEDORES + IDENTIFICADORES DO CATÁLOGO (Plano Completo) — T-04.02.
// Cadastro de fornecedores, código interno/GTIN por alvo (produto/variação)
// e o vínculo fornecedor-alvo que sugere o fornecedor já conhecido de um
// produto numa próxima compra. Compras em si ficam para sprint futura.
// ============================================================

function statusErroFornecedores(codigo) {
  if (codigo === "FORNECEDOR_NAO_ENCONTRADO" || codigo === "ALVO_NAO_ENCONTRADO") return 404;
  if (codigo === "DOCUMENTO_DUPLICADO" || codigo === "CODIGO_DUPLICADO" || codigo === "GTIN_DUPLICADO") return 409;
  if (codigo === "NOME_OBRIGATORIO") return 400;
  return 500;
}

function responderErroFornecedores(res, erro) {
  const status = statusErroFornecedores(erro && erro.codigo);
  if (status === 500) {
    console.error("fornecedores:", erro && erro.message);
    return res.status(500).json({ erro: "Não foi possível concluir a operação de fornecedores." });
  }
  return res.status(status).json({ erro: erro.message });
}

app.get("/api/fornecedores", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const fornecedores = await fornecedoresDb.listar(req.tenantDir, { incluirArquivados: req.query.arquivados === "1" });
    res.json({ fornecedores });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.post("/api/fornecedores", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const fornecedor = await fornecedoresDb.criar(req.tenantDir, req.body || {}, req.ator);
    await auditoriaOperacional.registrar(db, { empresaId: req.empresaId, ator: req.ator, evento: "fornecedor_criado", detalhe: { fornecedorId: fornecedor.id } }).catch(() => {});
    res.status(201).json({ fornecedor });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.get("/api/fornecedores/sugestoes", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const q = req.query || {};
  if (!q.tipo || !q.produtoId) return res.status(400).json({ erro: "Informe tipo e produtoId." });
  try {
    const fornecedores = await fornecedoresDb.sugestoesParaAlvo(req.tenantDir, {
      tipo: String(q.tipo), produtoId: String(q.produtoId), variacaoId: q.variacaoId ? String(q.variacaoId) : null,
    });
    res.json({ fornecedores });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.get("/api/fornecedores/:id", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const fornecedor = await fornecedoresDb.buscar(req.tenantDir, req.params.id);
    res.json({ fornecedor });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.put("/api/fornecedores/:id", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const fornecedor = await fornecedoresDb.atualizar(req.tenantDir, req.params.id, req.body || {});
    res.json({ fornecedor });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.post("/api/fornecedores/:id/arquivar", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const fornecedor = await fornecedoresDb.arquivar(req.tenantDir, req.params.id, req.body && req.body.arquivado !== false);
    res.json({ fornecedor });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.post("/api/fornecedores/:id/vincular", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  if (!b.tipo || !b.produtoId) return res.status(400).json({ erro: "Informe tipo e produtoId." });
  try {
    const vinculo = await fornecedoresDb.vincularAlvo(req.tenantDir, {
      fornecedorId: req.params.id, tipo: String(b.tipo), produtoId: String(b.produtoId),
      variacaoId: b.variacaoId ? String(b.variacaoId) : null,
      codigoFornecedor: b.codigoFornecedor || null,
    });
    res.status(201).json({ vinculo });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.delete("/api/fornecedores/:id/vincular", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const q = req.query || {};
  if (!q.tipo || !q.produtoId) return res.status(400).json({ erro: "Informe tipo e produtoId." });
  try {
    await fornecedoresDb.desvincularAlvo(req.tenantDir, {
      fornecedorId: req.params.id, tipo: String(q.tipo), produtoId: String(q.produtoId),
      variacaoId: q.variacaoId ? String(q.variacaoId) : null,
    });
    res.json({ ok: true });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.put("/api/catalogo/identificadores", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  if (!b.tipo || !b.produtoId) return res.status(400).json({ erro: "Informe tipo e produtoId." });
  try {
    const identificador = await fornecedoresDb.definirIdentificadores(req.tenantDir, {
      tipo: String(b.tipo), produtoId: String(b.produtoId), variacaoId: b.variacaoId ? String(b.variacaoId) : null,
      codigoInterno: b.codigoInterno || null, gtin: b.gtin || null,
    });
    res.json({ identificador });
  } catch (e) { responderErroFornecedores(res, e); }
});

app.get("/api/catalogo/identificadores", exigeAuth, exigePermissao("fornecedores.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const q = req.query || {};
  if (!q.tipo || !q.produtoId) return res.status(400).json({ erro: "Informe tipo e produtoId." });
  try {
    const identificador = await fornecedoresDb.buscarIdentificadores(req.tenantDir, {
      tipo: String(q.tipo), produtoId: String(q.produtoId), variacaoId: q.variacaoId ? String(q.variacaoId) : null,
    });
    res.json({ identificador });
  } catch (e) { responderErroFornecedores(res, e); }
});

// ============================================================
// FINANCEIRO DE FORNECEDORES (Plano Completo) — T-04.03/T-04.04.
// Contas próprias, separadas do caixa operacional do PDV (D-16). Movimento
// avulso, transferência vinculada, estorno e conciliação manual (D-18).
// ============================================================

function statusErroFinanceiro(codigo) {
  if (codigo === "CONTA_NAO_ENCONTRADA" || codigo === "MOVIMENTO_NAO_ENCONTRADO") return 404;
  if (codigo === "CONTA_ARQUIVADA" || codigo === "ESTORNO_DUPLICADO") return 409;
  if (["NOME_OBRIGATORIO", "TIPO_INVALIDO", "VALOR_INVALIDO", "CONTAS_IGUAIS", "MOVIMENTO_JA_E_ESTORNO"].includes(codigo)) return 400;
  return 500;
}

function responderErroFinanceiro(res, erro) {
  const status = statusErroFinanceiro(erro && erro.codigo);
  if (status === 500) {
    console.error("financeiro:", erro && erro.message);
    return res.status(500).json({ erro: "Não foi possível concluir a operação financeira." });
  }
  return res.status(status).json({ erro: erro.message });
}

app.get("/api/financeiro/contas", exigeAuth, exigePermissao("financeiro.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const contas = await financeiroDb.listarContas(req.tenantDir, { incluirArquivadas: req.query.arquivadas === "1" });
    res.json({ contas });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/contas", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const conta = await financeiroDb.criarConta(req.tenantDir, req.body || {}, req.ator);
    await auditoriaOperacional.registrar(db, { empresaId: req.empresaId, ator: req.ator, evento: "financeiro_conta_criada" }).catch(() => {});
    res.status(201).json({ conta });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.get("/api/financeiro/contas/:id", exigeAuth, exigePermissao("financeiro.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const conta = await financeiroDb.buscarConta(req.tenantDir, req.params.id);
    res.json({ conta });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/contas/:id/arquivar", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const conta = await financeiroDb.arquivarConta(req.tenantDir, req.params.id, req.body && req.body.arquivada !== false);
    res.json({ conta });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.get("/api/financeiro/contas/:id/movimentos", exigeAuth, exigePermissao("financeiro.ver"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const movimentos = await financeiroDb.listarMovimentos(req.tenantDir, req.params.id, {
      limite: req.query.limite, antesId: req.query.antesId || null,
    });
    res.json({ movimentos });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/contas/:id/movimentos", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  // Lançamento avulso é só manual. Implantação, transferência e estorno nascem
  // dos próprios fluxos do sistema, com vínculo e sinal calculados lá dentro.
  const tipo = String(b.tipo || "").trim();
  if (!financeiroDb.TIPOS_LANCAMENTO_MANUAL.includes(tipo)) {
    return res.status(400).json({ erro: "Tipo de movimento inválido. Use pagamento para lançamentos manuais." });
  }
  try {
    const movimento = await financeiroDb.registrarMovimento(req.tenantDir, req.params.id, {
      tipo, valor: b.valor, descricao: b.descricao,
    }, req.ator);
    res.status(201).json({ movimento });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/transferencias", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const b = req.body || {};
  try {
    const resultado = await financeiroDb.transferir(req.tenantDir, {
      contaOrigemId: b.contaOrigemId, contaDestinoId: b.contaDestinoId, valor: b.valor, descricao: b.descricao,
    }, req.ator);
    await auditoriaOperacional.registrar(db, { empresaId: req.empresaId, ator: req.ator, evento: "financeiro_transferencia" }).catch(() => {});
    res.status(201).json(resultado);
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/movimentos/:id/estornar", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const estorno = await financeiroDb.estornar(req.tenantDir, req.params.id, { motivo: (req.body || {}).motivo }, req.ator);
    await auditoriaOperacional.registrar(db, { empresaId: req.empresaId, ator: req.ator, evento: "financeiro_estorno" }).catch(() => {});
    res.status(201).json({ estorno });
  } catch (e) { responderErroFinanceiro(res, e); }
});

app.post("/api/financeiro/movimentos/:id/conciliar", exigeAuth, exigePermissao("financeiro.gerenciar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const conciliado = (req.body || {}).conciliado !== false;
  try {
    const movimento = await financeiroDb.marcarConciliado(req.tenantDir, req.params.id, conciliado, req.ator);
    res.json({ movimento });
  } catch (e) { responderErroFinanceiro(res, e); }
});

// ---- Imagens de item (Supabase Storage, bucket público "cardapio") ----

const MIME_TO_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const BUCKET_IMAGENS = "cardapio";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
});

// Upload da imagem direto para o Storage; o item guarda a URL pública retornada.
// (Não há mais rota /imagens nem arquivos em disco — o Storage serve a URL.)
app.post("/api/imagem", exigeAuth, exigePermissao("cardapio.editar"), (req, res) => {
  upload.single("imagem")(req, res, async (err) => {
    if (err && err.code === "LIMIT_FILE_SIZE")
      return res.status(400).json({ erro: "Arquivo muito grande. Máximo: 2 MB." });
    if (err) return res.status(400).json({ erro: "Erro no envio do arquivo." });
    if (!req.file) return res.status(400).json({ erro: "Nenhum arquivo enviado." });

    if (!MIME_TO_EXT[req.file.mimetype]) return res.status(400).json({ erro: "Tipo inválido. Use JPEG, PNG ou WebP." });

    // Confere a assinatura REAL dos bytes e usa o tipo detectado como fonte de
    // verdade para extensão/contentType (o MIME do header é falsificável).
    const tipo = tipoImagemPorAssinatura(req.file.buffer);
    if (!tipo) return res.status(400).json({ erro: "O arquivo não é uma imagem JPEG, PNG ou WebP válida." });

    try {
      const filename = `${crypto.randomBytes(16).toString("hex")}-${Date.now()}.${tipo.ext}`;
      const caminho  = `${req.slug}/${filename}`; // isolamento por tenant na pasta do bucket
      const { error } = await supabaseAdmin.storage
        .from(BUCKET_IMAGENS)
        .upload(caminho, req.file.buffer, { contentType: tipo.mime, upsert: false });
      if (error) return res.status(500).json({ erro: "Falha ao enviar a imagem." });

      const { data } = supabaseAdmin.storage.from(BUCKET_IMAGENS).getPublicUrl(caminho);
      res.json({ url: data.publicUrl });
    } catch (e) {
      res.status(500).json({ erro: "Falha ao enviar a imagem." });
    }
  });
});

app.get("/api/pedidos", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  try {
    const q = req.query || {};
    const filtro = {};
    if (q.periodo === "hoje" || q.periodo === "7dias") filtro.periodo = q.periodo;
    const dataOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
    if (dataOk(q.desde)) filtro.desde = q.desde;
    if (dataOk(q.ate)) filtro.ate = q.ate;
    if (!pedidos.intervaloDentroDoLimite(filtro.desde, filtro.ate)) {
      return res.status(400).json({ erro: "O período entre desde e até não pode passar de 366 dias. Escolha um intervalo menor." });
    }
    res.json((await pedidos.lerTodos(req.tenantDir, filtro)).reverse());
  } catch (e) {
    res.status(500).json({ erro: "Falha ao ler os pedidos." });
  }
});

function atorPode(req, permissao) {
  return atorTem(req.ator, permissao);
}

async function estadoOperacionalComandas(req) {
  const cx = await caixa.caixaAberto(req.tenantDir);
  const caixaVencido = !!(cx && cx.vencido);
  return {
    caixaAberto: !!cx && !caixaVencido,
    caixaVencido,
    permissoes: {
      ver: atorPode(req, "pdv.operar"),
      acrescentar: atorPode(req, "pdv.operar"),
      imprimir: atorPode(req, "pdv.operar"),
      receber: atorPode(req, "caixa.receber"),
      cancelar: atorPode(req, "pedidos.cancelar") || (req.equipeLigada && atorPode(req, "pdv.operar")),
    },
  };
}

// Lista operacional dedicada: nao herda o filtro de data da aba Pedidos.
app.get("/api/comandas/abertas", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const [comandas, operacao] = await Promise.all([
      pedidos.listarComandasAbertas(req.tenantDir),
      estadoOperacionalComandas(req),
    ]);
    res.json({ comandas, operacao });
  } catch (e) {
    console.error("comandas abertas:", e.message);
    res.status(500).json({ erro: "Falha ao carregar as comandas abertas." });
  }
});

app.get("/api/comandas/:id", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const comanda = await pedidos.lerComandaAberta(req.tenantDir, Number(req.params.id));
    if (!comanda) return res.status(404).json({ erro: "Comanda aberta não encontrada." });
    res.json({ comanda, operacao: await estadoOperacionalComandas(req) });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao carregar a comanda." });
  }
});


// Dashboard: agregados prontos (calculados no banco), sem baixar o histórico.
// `dashboardRaw` soma no SQL (fuso BR); `montarDashboard` (puro) monta o formato
// final + mapeia item → grupo pelo cardápio do tenant.
app.get("/api/dashboard", exigeAuth, exigePermissao("dashboard.ver"), async (req, res) => {
  try {
    const raw = await pedidos.dashboardRaw(req.tenantDir);
    const cardapio = store.getCardapio(req.tenantDir);
    res.json(dashboardCalc.montarDashboard(raw, cardapio));
  } catch (e) {
    console.error("dashboard:", e.message);
    res.status(500).json({ erro: "Falha ao carregar o dashboard." });
  }
});

const dashboardLimiter = limitador(1, 120, "Muitas consultas ao dashboard. Tente novamente em instantes.");
const dashboardTenantLimiter = limitador(1, 100, "Muitas consultas ao dashboard. Tente novamente em instantes.", req => req.empresaId);
app.get("/api/dashboard/indicadores", exigeAuth, exigePermissao("dashboard.ver"), dashboardLimiter, dashboardTenantLimiter, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const empresasLiberadas = (process.env.DASHBOARD_LUCRATIVIDADE_TENANTS || "").split(",").map(slug => slug.trim());
  if (!empresasLiberadas.includes("*") && !empresasLiberadas.includes(req.slug)) {
    try {
      const raw = await pedidos.dashboardRaw(req.tenantDir);
      return res.json({ legado: true, ...dashboardCalc.montarDashboard(raw, store.getCardapio(req.tenantDir)) });
    } catch (e) {
      console.error("dashboard legado:", e.message);
      return res.status(500).json({ erro: "Falha ao carregar o dashboard." });
    }
  }
  let periodos;
  try {
    periodos = dashboardCalc.resolverPeriodoDashboard(req.query || {});
  } catch (e) {
    return res.status(400).json({ erro: e.message });
  }
  const comCusto = atorTem(req.ator, "dashboard.lucratividade");
  const ordenar = req.query.ordenar ?? (comCusto ? "lucro" : "vendas");
  if (!["vendas", "unidades", "lucro", "margem"].includes(ordenar)) {
    return res.status(400).json({ erro: "Ordenação de produtos inválida." });
  }
  if (!comCusto && ["lucro", "margem"].includes(ordenar)) {
    return negarPermissao(req, res, "dashboard.lucratividade");
  }
  try {
    const emp = await empresas.buscarPorSlug(req.slug);
    const completo = empresas.temPdv(emp);
    const comPagamentos = empresas.temCaixa(emp) && atorTem(req.ator, "caixa.ver");
    const opcoes = { comCusto, comPagamentos, ordenar };
    const [atual, anterior, pendencias, contasVencidas] = await Promise.all([
      pedidos.dashboardPeriodoRaw(req.tenantDir, periodos.atual, opcoes),
      pedidos.dashboardPeriodoRaw(req.tenantDir, periodos.anterior, opcoes),
      comPagamentos && atorTem(req.ator, "pedidos.ver") ? caixa.resumoAReceberTotal(req.empresaId) : null,
      atorTem(req.ator, "receber.ver") ? receber.contarVencidas(req.empresaId) : null,
    ]);
    const alertas = { pedidosAReceber: pendencias?.quantidade ?? null,
      pedidosAReceberDesde: pendencias?.maisAntigoEm ?? null, estoqueBaixo: null, contasVencidas };
    if (completo && atorTem(req.ator, "estoque.ver")) {
      alertas.estoqueBaixo = estoque.linhasDeEstoque(store.getCardapio(req.tenantDir))
        .filter(linha => linha.baixo || linha.esgotado).length;
    }
    // Contas a Receber permanece acessível após downgrade se houver histórico.
    if (contasVencidas === 0 && (!completo || !receber.piloto(req.slug)) && !await receber.temHistorico(req.empresaId)) {
      alertas.contasVencidas = null;
    }
    const montagem = { ...opcoes, cardapio: store.getCardapio(req.tenantDir) };
    return res.json({ periodo: periodos.periodo, ordenar, podeVerLucratividade: comCusto,
      atual: dashboardCalc.montarDashboardPeriodo(atual, periodos.atual, montagem),
      anterior: dashboardCalc.montarDashboardPeriodo(anterior, periodos.anterior, montagem), alertas });
  } catch (e) {
    console.error("dashboard indicadores:", e.message);
    return res.status(500).json({ erro: "Não foi possível carregar os indicadores." });
  }
});

// Último pedido (nº + cliente) — consulta leve p/ o polling de notificação do
// painel detectar pedido novo sem baixar a lista inteira.
app.get("/api/pedidos/ultimo", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  try {
    // `?full=1` traz o detalhe (cliente/itens/total) p/ o modal de pedido novo; o poll
    // de 6s chama sem `full` (só o número) — não puxa o jsonb à toa.
    const p = await pedidos.ultimo(req.tenantDir, req.query.full === "1");
    res.json(p || { numero: 0 });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao consultar pedidos." });
  }
});

// Um pedido pelo id, para consulta fora da lista (ex.: venda de uma conta no
// extrato do Contas a Receber, que pode ser antiga demais para a janela de datas).
app.get("/api/pedidos/:id", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(404).json({ erro: "Pedido não encontrado." });
  try {
    const p = await pedidos.lerPorId(req.tenantDir, id);
    if (!p) return res.status(404).json({ erro: "Pedido não encontrado." });
    res.json(p);
  } catch (e) {
    res.status(500).json({ erro: "Falha ao consultar pedidos." });
  }
});

app.post("/api/pedidos/:id/cancelar",exigeAuth, exigePermissaoOuAutorizacao("pedidos.cancelar", { alvo: alvoPedido("pedido", "id") }), async (req, res) => {
  try {
    const id = Number(req.params.id);
    // `devolver` volta ao estoque os itens do pedido cancelado; padrão true.
    const devolver = req.body?.devolver !== false;
    const pedido = await pedidos.lerPorId(req.tenantDir, id);
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado." });
    let avisoImpressao = null;
    if (pedido.recebidoEm) {
      // Pedido PAGO: cancela mantendo o rastro e deduz no caixa (exige caixa aberto).
      // Caixa é recurso do Plano Completo → gate de servidor.
      if (!(await exigeCaixa(req, res))) return;
      const cancelado = await caixa.cancelarRecebido(req.tenantDir, id, { devolver, atorId: req.ator.id, rastro: rastroEquipe.rastroDe(req) });
      const imp = await enfileirarComprovanteCaixa(req, "cancelamento", cancelado.cancelamentos || [], { pedido });
      avisoImpressao = imp.erro || null;
    } else {
      await pedidos.cancelarPedido(req.tenantDir, id, { devolver, rastro: rastroEquipe.rastroDe(req) });
    }
    res.json({ ok: true, recebido: !!pedido.recebidoEm, avisoImpressao });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao cancelar o pedido." });
  }
});

app.post("/api/pedidos/:id/cancelar-item", exigeAuth, exigePermissaoOuAutorizacao("pedidos.cancelar", { alvo: alvoPedido("item", "id") }), async (req, res) => {
  try {
    const b = req.body || {};
    if (b.itemIdx == null) return res.status(400).json({ erro: "itemIdx é obrigatório." });
    // `devolver` volta ao estoque só o item cancelado; padrão true.
    const devolver = b.devolver !== false;
    await pedidos.cancelarItemPedido(req.tenantDir, Number(req.params.id), Number(b.itemIdx), { devolver, rastro: rastroEquipe.rastroDe(req) });
    const pedido = await pedidos.lerPorId(req.tenantDir, Number(req.params.id));
    res.json(pedido);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao cancelar o item." });
  }
});

// Acréscimo de itens a um pedido AINDA EDITÁVEL (não recebido, não cancelado) —
// o caminho que abre a Comanda e volta para acrescentar mais antes de fechar.
// Replica o pipeline de POST /api/mesas/:id/pedido: recalcula no servidor, valida
// estoque ANTES (409), baixa estoque atomicamente, faz UPDATE incremental na
// MESMA linha (append itens + soma total) e enfileira SÓ os itens da rodada nova
// para a cozinha. A via é a mesma de PDV avulso ("pdv"), rótulo livre na fila.
async function acrescentarItensPedido(req, res) {
  try {
    const b = req.body || {};
    if (!Array.isArray(b.itens) || !b.itens.length) return res.status(400).json({ erro: "A lista de itens está vazia." });

    const id = Number(req.params.id);
    const pedidoAtual = await pedidos.lerPorId(req.tenantDir, id);
    if (!pedidoAtual) return res.status(404).json({ erro: "Pedido não encontrado." });
    if (pedidoAtual.recebidoEm || pedidoAtual.status === "cancelado") {
      return res.status(400).json({ erro: "Pedido não encontrado, já recebido ou cancelado." });
    }

    await store.ensure(req.tenantDir);
    const cardapio = store.getCardapio(req.tenantDir);

    // Recalcula e confere o estoque sobre o que a rodada vai realmente tirar.
    const rodada = lancamento.prepararRodada(cardapio, b.itens);
    if (rodada.erro) return res.status(rodada.erro.status).json({ erro: rodada.erro.mensagem });
    const { itens, subtotal } = rodada;

    try {
      await lancamento.gravarComBaixa(req.tenantDir, itens, async (client) => {
        await pedidos.acrescentarItens(req.tenantDir, id, { itens, subtotal }, client);
        return { id, numero: pedidoAtual.numero };
      });
    } catch (e) {
      if (e.code === "ESTOQUE") return res.status(409).json({ erro: e.message });
      throw e;
    }

    // Enfileira a via da cozinha SÓ da rodada nova (best-effort, fora da transação).
    // Mesmo padrão do lançamento de mesa: a via lista apenas os itens acrescidos,
    // sem repetir o que a cozinha já preparou.
    try {
      const cozItens = itensDeCozinha(cardapio, itens);
      if (cozItens.length) {
        const cfg = store.getConfig(req.tenantDir) || {};
        const pedCoz = {
          numero: pedidoAtual.numero,
          criadoEm: new Date().toISOString(),
          tipoEntrega: pedidoAtual.tipoEntrega || "Balcão",
          itens: cozItens,
        };
        await impressaoFila.enfileirar(req.tenantDir, "pdv", [Comanda.montarCozinha(pedCoz, cfg)]);
      }
    } catch (e) { console.error("enfileirar impressão acréscimo:", e.message); }

    const atualizado = await pedidos.lerPorId(req.tenantDir, id);
    res.json(atualizado);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao acrescentar itens ao pedido." });
  }
}

app.post("/api/pedidos/:id/itens", exigeAuth, exigePermissao("pedidos.editar"), acrescentarItensPedido);

app.post("/api/comandas/:id/itens", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const cx = await caixa.caixaAberto(req.tenantDir);
    if (!cx) return res.status(400).json({ erro: "Abra o caixa para adicionar produtos a comanda.", caixaFechado: true });
    if (cx.vencido) return res.status(400).json({ erro: "Feche o caixa do dia anterior para adicionar produtos a comanda.", caixaVencido: true });
    const comanda = await pedidos.lerComandaAberta(req.tenantDir, Number(req.params.id));
    if (!comanda) return res.status(404).json({ erro: "Comanda aberta não encontrada." });
    return acrescentarItensPedido(req, res);
  } catch (e) {
    return res.status(500).json({ erro: "Falha ao verificar a comanda." });
  }
});

app.post("/api/comandas/:id/imprimir-pre-conta", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  if (!(await exigeImpressao(req, res))) return;
  try {
    const comanda = await pedidos.lerComandaAberta(req.tenantDir, Number(req.params.id));
    if (!comanda) return res.status(404).json({ erro: "Comanda aberta não encontrada." });
    const cfg = store.getConfig(req.tenantDir) || {};
    const texto = Comanda.montarPreConta(
      { nome: String(comanda.numero) },
      [comanda],
      {
        rotulo: "Comanda",
        subtotal: comanda.total || 0,
        taxaServico: 0,
        total: comanda.total || 0,
        quando: new Date().toISOString(),
      },
      cfg
    );
    await impressaoFila.enfileirar(req.tenantDir, "comanda-pre-conta", [texto]);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao imprimir a pre-conta." });
  }
});

// Reimpressão manual: re-enfileira a comanda (cozinha + cupom) do pedido para o
// agente. Substitui o antigo "Imprimir comanda" do navegador.
app.post("/api/pedidos/:id/reimprimir", exigeAuth, exigePermissao("pedidos.ver"), async (req, res) => {
  if (!(await exigeImpressao(req, res))) return;
  try {
    const pedido = await pedidos.lerPorId(req.tenantDir, Number(req.params.id));
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado." });
    await store.ensure(req.tenantDir);
    const cfg = store.getConfig(req.tenantDir) || {};
    const link = baseUrlDe(req) + "/c/" + req.slug;
    const { cozinha, cupom } = Comanda.montarComanda(pedido, cfg, { linkCardapio: link });
    // Via escolhida pelo operador (evita gastar papel): 'cozinha' | 'cupom' | 'ambas' (padrão).
    const via = req.body && req.body.via;
    const vias = via === "cozinha" ? [cozinha] : via === "cupom" ? [cupom] : [cozinha, cupom];
    await impressaoFila.enfileirar(req.tenantDir, "reimpressao", vias);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao reimprimir." });
  }
});

// ---- Caixa (Plano Completo) ----
// Gate: caixa é recurso de servidor → barra no backend (não só no front).
// Os gates de plano (caixa, impressão, PDV) saem da mesma fábrica, que captura a
// falha do banco e responde 500: chamados FORA do `try` das rotas, um gate que
// estourasse deixaria a requisição sem resposta (ver src/porteiro-plano.js).
const exigeCaixa = porteiroDePlano("temCaixa", "exigeCaixa");

async function caixaComContasAnteriores(req, res) {
  try { if (await receber.temHistorico(req.empresaId)) return true; }
  catch (e) {
    if (e.code !== "42P01") { res.status(500).json({ erro: "Falha ao verificar o caixa." }); return false; }
  }
  return exigeCaixa(req, res);
}

function prazoDaVenda(req) {
  const prazo = req.body?.prazo;
  if (!prazo) return null;
  const lib = req.creditoLiberado || {};
  return { clienteId: prazo.clienteId, vencimento: prazo.vencimento, chave: prazo.chave, slug: req.slug,
    confirmouLimite: lib.confirmouLimite === true, liberacao: lib.liberacao || null, atorId: req.ator.id };
}

// A Prazo com a Equipe ligada (D-09, D-21): cliente com conta vencida há mais
// dias que o configurado, ou venda que o operador confirma acima do limite, pede
// receber.liberar_credito ou o PIN de quem tem. Equipe desligada: só o dono
// confirma o limite, como antes, e a vencida não trava. Responde e devolve false
// quando barra. Rota que não passa por aqui nunca confirma o limite.
async function liberarPrazo(req, res, prazo) {
  const confirmou = !!prazo && prazo.confirmouLimite === true;
  req.creditoLiberado = { confirmouLimite: req.ator.tipo === "dono" && confirmou, liberacao: null };
  if (!prazo || !(req.equipeLigada && req.ator.tipo === "funcionario")) return true;
  const dias = receber.diasContaVencida(store.getConfig(req.tenantDir) || {});
  const vencida = !!prazo.clienteId && await receber.temContaVencida(req.empresaId, prazo.clienteId, dias);
  const acao = vencida ? "aprazo_vencido" : confirmou ? "aprazo_limite" : null;
  let autorizadoPor = null;
  if (acao && !atorTem(req.ator, "receber.liberar_credito")) {
    autorizadoPor = await autorizacaoNaRota(req, res, acao);
    if (!autorizadoPor) return false;
  }
  req.creditoLiberado = { confirmouLimite: confirmou, liberacao: { vencida, autorizadoPor } };
  return true;
}

// Porteiro do A Prazo para as rotas que respondem por rotaReceber.
const liberaPrazoDe = (pegar) => async (req, res, next) => {
  try {
    const prazo = pegar(req);
    if (prazo && !(await liberarPrazo(req, res, prazo))) return;
    next();
  } catch (e) { res.status(e.status || 400).json({ erro: e.message }); }
};
const vinculoPrazo = (req) => ({
  confirmouLimite: req.creditoLiberado?.confirmouLimite === true, liberacao: req.creditoLiberado?.liberacao || null,
});

const temPrazo = (pagamentos) => Array.isArray(pagamentos) && pagamentos.some((p) => String(p?.forma || "").trim() === receber.A_PRAZO);

function rotaReceber(handler) {
  return async (req, res) => {
    try { res.json(await handler(req)); }
    catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error("contas a receber:", e.code || e.name);
      res.status(status).json({ erro: status === 500 ? "Não foi possível completar a operação." : e.message });
    }
  };
}

function caixaParaBaixa(executor, empresaId) {
  return caixa.travarCaixaAberto(executor, empresaId).catch((e) => {
    if (e.code) throw e;
    throw receber.erro("Abra o caixa antes de movimentar Contas a Receber.", 409);
  });
}

app.get("/api/receber/status", exigeAuth, exigePermissao("receber.ver"), rotaReceber(async (req) => {
  const novasVendas = await receber.podeVender(db, req.empresaId, req.slug);
  return { novasVendas, visivel: novasVendas || await receber.temHistorico(req.empresaId) };
}));

app.get("/api/receber/clientes", exigeAuth, exigePermissao("receber.ver"), rotaReceber(async (req) => {
  if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Vendas A Prazo indisponíveis.", 403);
  return receber.buscarClientes(req.empresaId, req.query.q, req.query.todos !== "1");
}));

app.get("/api/receber/clientes/:id/credito", exigeAuth, exigePermissao("receber.ver"), rotaReceber(async (req) => {
  if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Vendas A Prazo indisponíveis.", 403);
  return receber.credito(db, req.empresaId, req.params.id);
}));

app.get("/api/receber", exigeAuth, exigePermissao("receber.ver"), rotaReceber(
  (req) => receber.listar(req.empresaId, req.query),
));

app.get("/api/receber/clientes/:id", exigeAuth, exigePermissao("receber.ver"), rotaReceber(async (req) => ({
  ...await receber.extrato(req.empresaId, req.params.id),
  caixaAberto: Boolean(await caixa.caixaAberto(req.tenantDir)),
})));

app.get("/api/receber/avulsas/clientes", exigeAuth, exigePermissao("receber.ver"), rotaReceber(async (req) => {
  if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Lançamento avulso indisponível.", 403);
  return receber.clientesAvulsa(req.empresaId, req.query.q, req.query.id);
}));

app.get("/api/receber/avulsas/pedido/:numero", exigeAuth, exigePermissao("receber.ver"),
  rotaReceber(async (req) => {
    if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Vendas A Prazo indisponíveis.", 403);
    const p = await receber.pedidoParaPrazo(db, req.empresaId, { numero: req.params.numero });
    return { id: p.id, numero: p.numero, cliente: p.cliente, valor: p.valor, pagamento: p.pagamento,
      recebido: !!p.recebido_em, cancelado: p.status === "cancelado", mesa: p.origem === "mesa" };
  }));

app.post("/api/receber/avulsas/pedidos/:id", exigeAuth, exigePermissao("receber.receber"),
  liberaPrazoDe((req) => req.body || {}),
  rotaReceber(async (req) => {
    if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Vendas A Prazo indisponíveis.", 403);
    return receber.avulsa(req.empresaId, req.body || {}, {
      pedidoId: req.params.id, slug: req.slug, ator: req.ator, travarCaixa: caixaParaBaixa, ...vinculoPrazo(req),
    });
  }));

app.patch("/api/pedidos/:id/pagamento", exigeAuth, exigePermissao("pedidos.editar"),
  exigePermissao("caixa.receber"),
  liberaPrazoDe((req) => (req.body?.forma === receber.A_PRAZO ? req.body.prazo : null)),
  rotaReceber(async (req) => {
    const { forma, prazo, valor } = req.body || {};
    if (forma === receber.A_PRAZO) {
      if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Vendas A Prazo indisponíveis.", 403);
      if (prazo) await receber.avulsa(req.empresaId, { ...prazo, valor }, {
        pedidoId: req.params.id, slug: req.slug, ator: req.ator, travarCaixa: caixaParaBaixa, ...vinculoPrazo(req),
      });
      else await receber.alterarPagamento(req.empresaId, req.params.id, forma, req.ator);
    } else {
      if (!formasPag.formaPermitida((store.getConfig(req.tenantDir) || {}).pagamentos, forma)) {
        throw receber.erro("Forma de pagamento inválida.");
      }
      await receber.alterarPagamento(req.empresaId, req.params.id, forma, req.ator);
    }
    return pedidos.lerPorId(req.tenantDir, req.params.id);
  }));

app.post("/api/receber/avulsas", exigeAuth, exigePermissao("receber.receber"), rotaReceber(async (req) => {
  if (!await receber.podeVender(db, req.empresaId, req.slug)) throw receber.erro("Lançamento avulso indisponível.", 403);
  return receber.avulsa(req.empresaId, req.body || {});
}));

app.patch("/api/receber/titulos/:id", exigeAuth, exigePermissaoOuAutorizacao("receber.estornar"), rotaReceber(async (req) => {
  await receber.ajustar(req.empresaId, req.params.id, req.body || {}, req.ator.id, rastroEquipe.rastroDe(req));
  return { ok: true };
}));

app.post("/api/receber/titulos/:id/cancelar", exigeAuth, exigePermissaoOuAutorizacao("receber.estornar"), rotaReceber(async (req) => {
  await receber.cancelarAvulsa(req.empresaId, req.params.id, req.body || {}, req.ator.id, rastroEquipe.rastroDe(req));
  return { ok: true };
}));

app.post("/api/receber/baixas", exigeAuth, exigePermissao("receber.receber"), rotaReceber(
  (req) => receber.baixar(req.empresaId, req.body || {}, caixaParaBaixa, req.ator.id),
));

app.get("/api/receber/baixas/:id", exigeAuth, exigePermissao("receber.ver"), rotaReceber(
  (req) => receber.comprovante(req.empresaId, req.params.id),
));

app.post("/api/receber/baixas/:id/estornar", exigeAuth, exigePermissaoOuAutorizacao("receber.estornar"), rotaReceber(async (req) => {
  await receber.estornar(req.empresaId, req.params.id, req.body?.motivo, caixaParaBaixa, req.ator.id, rastroEquipe.rastroDe(req));
  return { ok: true };
}));

app.post("/api/receber/baixas/:id/imprimir", exigeAuth, exigePermissao("receber.receber"), rotaReceber(async (req) => {
  const comprovante = await receber.comprovante(req.empresaId, req.params.id);
  const nome = store.getConfig(req.tenantDir)?.restaurante?.nome || "";
  await impressaoFila.enfileirar(req.tenantDir, "recebimento-conta", [ComprovanteCaixa.montarRecebimentoConta(comprovante, nome)]);
  return { ok: true };
}));

app.get("/api/caixa", exigeAuth, exigePermissao("caixa.ver"), async (req, res) => {
  if (!(await caixaComContasAnteriores(req, res))) return;
  try {
    const data = await caixa.resumo(req.tenantDir);
    await store.ensure(req.tenantDir);
    const cfg = store.getConfig(req.tenantDir) || {};
    // Normaliza (descarta formas legadas como "A Prazo" do fiado removido) — mesma
    // regra do painel, p/ o fechamento só listar formas de pagamento reais.
    data.formasPagamento = formasPag.normalizarFormasPagamento(cfg.pagamentos);
    data.restaurante = (cfg.restaurante && cfg.restaurante.nome) || "";
    // Caixa com responsável: a tela decide entre o caixa e a escolha (assumir,
    // fechar, trocar de pessoa) por aqui; quem vale é a recusa no servidor.
    if (data.caixa) {
      const ator = rastroEquipe.rastroDe(req).ator;
      const resp = data.caixa.responsavel;
      data.caixa.souResponsavel = !ator || !!(resp && resp.id === ator.id);
      data.caixa.assumeSemPin = atorTem(req.ator, "caixa.assumir");
    }
    res.json(data);
  } catch (e) { res.status(500).json({ erro: "Falha ao ler o caixa." }); }
});

app.post("/api/caixa/abrir", exigeAuth, exigePermissao("caixa.abrir"), async (req, res) => {
  if (!(await caixaComContasAnteriores(req, res))) return;
  try { res.json(await caixa.abrirCaixa(req.tenantDir, { fundoTroco: req.body.fundoTroco, operador: req.body.operador, obsAbertura: req.body.obsAbertura })); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

app.post("/api/caixa/receber/:pedidoId", exigeAuth, exigePermissao("caixa.receber"), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  try {
    // Confere a forma contra a lista do tenant, como o PDV já faz. Sem isto,
    // qualquer texto do cliente virava forma de pagamento no caixa — e a lista de
    // reserva do front carregava o vocabulário ANTIGO, que reintroduziria as
    // grafias limpas pela migração de 22/08. `formaPermitida` compara contra a
    // lista NORMALIZADA, a mesma que a tela recebeu (ver o porquê em 8a366eb).
    const cfgReceber = store.getConfig(req.tenantDir) || {};
    const informadas = Array.isArray(req.body.pagamentos) ? req.body.pagamentos : [{ forma: req.body.forma }];
    if (informadas.some((pg) => pg?.forma !== receber.A_PRAZO && !formasPag.formaPermitida(cfgReceber.pagamentos, pg?.forma))) {
      return res.status(400).json({ erro: "Forma de pagamento inválida." });
    }
    if (temPrazo(informadas) && !(await liberarPrazo(req, res, req.body.prazo))) return;
    res.json(await caixa.receberPedido(req.tenantDir, Number(req.params.pedidoId), {
      pagamentos: req.body.pagamentos, forma: req.body.forma, valor: req.body.valor, prazo: prazoDaVenda(req),
    }));
  } catch (e) { res.status(e.status || 400).json({ erro: e.message }); }
});

app.post("/api/caixa/estornar/:pedidoId", exigeAuth, exigePermissaoOuAutorizacao("caixa.estornar", { alvo: alvoPedido("pedido", "pedidoId") }), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  try { res.json(await caixa.estornarRecebimento(req.tenantDir, Number(req.params.pedidoId), req.ator.id, rastroEquipe.rastroDe(req))); }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

function configComprovanteCaixa(cfg) {
  const c = cfg && cfg.impressao && cfg.impressao.caixa;
  return c && typeof c === "object" && !Array.isArray(c) ? c : {};
}

function dadosComprovanteCaixa(tipo, mov, cfg, caixaAtual, extras) {
  mov = mov || {};
  extras = extras || {};
  const pedido = extras.pedido || {};
  return {
    restaurante: (cfg.restaurante && cfg.restaurante.nome) || "",
    tipo,
    caixaId: mov.caixaId || mov.caixa_id || (caixaAtual && caixaAtual.id),
    operador: mov.operador || (caixaAtual && caixaAtual.operador) || "",
    pedidoId: mov.pedidoId || mov.pedido_id || pedido.id || null,
    pedidoNumero: mov.pedidoNumero || mov.numero || pedido.numero || null,
    mesa: mov.mesa || "",
    forma: mov.forma || mov.forma_pagamento || "",
    formas: mov.formas || null,
    valor: Number(mov.valor) || 0,
    descricao: mov.descricao || "",
    criadoEm: mov.criadoEm || mov.criado_em || new Date().toISOString(),
  };
}

function normalizarMovimentosComprovante(tipo, movimentos, extras) {
  const lista = Array.isArray(movimentos) ? movimentos.filter(Boolean) : [movimentos].filter(Boolean);
  if (tipo !== "cancelamento" || lista.length <= 1) return lista;
  const primeiro = lista[0] || {};
  const total = lista.reduce((s, m) => s + (Number(m.valor) || 0), 0);
  return [Object.assign({}, primeiro, {
    valor: total,
    forma: "",
    formas: lista.map((m) => ({ forma: m.forma || m.forma_pagamento || "Outros", valor: Number(m.valor) || 0 })),
    pedidoNumero: primeiro.pedidoNumero || (extras && extras.pedido && extras.pedido.numero),
  })];
}

async function enfileirarComprovanteCaixa(req, tipo, movimentos, extras) {
  try {
    await store.ensure(req.tenantDir);
    const cfg = store.getConfig(req.tenantDir) || {};
    if (configComprovanteCaixa(cfg)[tipo] !== true) return { solicitado: false };
    const caixaAtual = await caixa.caixaAberto(req.tenantDir);
    const vias = normalizarMovimentosComprovante(tipo, movimentos, extras)
      .map((mov) => ComprovanteCaixa.montarComprovanteCaixa(dadosComprovanteCaixa(tipo, mov, cfg, caixaAtual, extras)));
    if (!vias.length) return { solicitado: false };
    const id = await impressaoFila.enfileirar(req.tenantDir, "caixa-comprovante", vias);
    return { solicitado: true, id };
  } catch (e) {
    console.error("enfileirar comprovante caixa:", e.message);
    return { solicitado: true, erro: "O comprovante não foi para a impressora. Confira o agente de impressão." };
  }
}

app.post("/api/caixa/movimento", exigeAuth, exigePermissaoOuAutorizacao("caixa.sangria", { autorizavel: (req) => (req.body || {}).tipo === "sangria" }), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  try {
    const mov = await caixa.registrarMovimento(req.tenantDir, { tipo: req.body.tipo, valor: req.body.valor, descricao: req.body.descricao, rastro: rastroEquipe.rastroDe(req) });
    const imp = await enfileirarComprovanteCaixa(req, mov.tipo, mov);
    res.json(Object.assign({}, mov, { avisoImpressao: imp.erro || null }));
  }
  catch (e) { res.status(400).json({ erro: e.message }); }
});

app.post("/api/caixa/movimento/:id/reimprimir", exigeAuth, exigePermissao("caixa.ver"), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  if (!(await exigeImpressao(req, res))) return;
  try {
    const mov = await caixa.lerMovimentoComprovante(req.tenantDir, Number(req.params.id));
    if (!mov) return res.status(404).json({ erro: "Movimento não encontrado." });
    if (!ComprovanteCaixa.podeReimprimirComprovante(mov.tipo)) {
      return res.status(400).json({ erro: "Este movimento não tem comprovante para reimprimir." });
    }
    const chaveJanela = req.slug + ":" + (Number(req.params.id) || 0);
    const agora = Date.now();
    // Descarta as janelas já vencidas antes de olhar a atual. Sem isto o Map só
    // cresce: uma entrada por par (restaurante, movimento) reimpresso, para sempre,
    // num processo que fica dias no ar.
    ultimasReimpressoesCaixa.forEach((quando, chave) => {
      if (agora - quando >= JANELA_REIMPRESSAO_CAIXA_MS) ultimasReimpressoesCaixa.delete(chave);
    });
    const ultimo = ultimasReimpressoesCaixa.get(chaveJanela) || 0;
    if (agora - ultimo < JANELA_REIMPRESSAO_CAIXA_MS) {
      return res.status(429).json({ erro: "Aguarde alguns segundos antes de reimprimir este comprovante de novo." });
    }
    await store.ensure(req.tenantDir);
    const cfg = store.getConfig(req.tenantDir) || {};
    const via = ComprovanteCaixa.montarComprovanteCaixa(dadosComprovanteCaixa(mov.tipo, mov, cfg, null, {}));
    await impressaoFila.enfileirar(req.tenantDir, "caixa-comprovante", [via]);
    ultimasReimpressoesCaixa.set(chaveJanela, agora);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao reimprimir comprovante." });
  }
});

// Caixa com responsável (2026-12-17): o caixa de outra pessoa só se assume
// (troca de operador, com a gaveta contada) ou se fecha com caixa.assumir, ou
// com o PIN de quem tem. Admin e o dono do e-mail passam pelo atorTem.
// Devolve true quando o caixa é de outra pessoa e a liberação passou; null
// quando já respondeu.
async function liberarCaixaDeOutro(req, res, acao) {
  req.autorizador = null;
  const ator = rastroEquipe.rastroDe(req).ator;
  if (!ator) return false;
  const cx = await caixa.caixaAberto(req.tenantDir);
  if (!cx || (cx.responsavel_id && cx.responsavel_id === ator.id)) return false;
  if (atorTem(req.ator, "caixa.assumir")) return true;
  const quem = await autorizacaoNaRota(req, res, acao, { alvo: { tipo: "caixa", nome: cx.responsavel_nome || "" } });
  if (!quem) return null;
  req.autorizador = quem;
  return true;
}

app.post("/api/caixa/assumir", exigeAuth, exigePermissao("caixa.abrir"), async (req, res) => {
  if (!(await caixaComContasAnteriores(req, res))) return;
  try {
    if (!rastroEquipe.rastroDe(req).ator) {
      return res.status(400).json({ erro: "Ligue a Equipe e identifique quem está no caixa para assumir." });
    }
    const liberado = await liberarCaixaDeOutro(req, res, "assumir_caixa");
    if (liberado === null) return;
    res.json(await caixa.assumirCaixa(req.tenantDir, { contado: (req.body || {}).contado, rastro: rastroEquipe.rastroDe(req) }));
  } catch (e) {
    const status = e.status && e.status < 500 ? e.status : 400;
    res.status(status).json({ erro: e.message });
  }
});

app.post("/api/caixa/fechar", exigeAuth, exigePermissao("caixa.fechar"), async (req, res) => {
  if (!(await caixaComContasAnteriores(req, res))) return;
  try {
    const permitirOutro = await liberarCaixaDeOutro(req, res, "fechar_caixa_outro");
    if (permitirOutro === null) return;
    const resultado = await caixa.fecharCaixa(req.tenantDir, { contado: req.body.contado, contagem: req.body.contagem, eletronico: req.body.eletronico, permitirOutro });
    // Enfileira o relatório de fechamento (texto montado no servidor) p/ o agente imprimir.
    try {
      if (resultado && resultado.relatorio) await impressaoFila.enfileirar(req.tenantDir, "caixa", [resultado.relatorio]);
    } catch (e) { console.error("enfileirar impressão caixa:", e.message); }
    res.json(resultado);
  } catch (e) { res.status(e.code === "caixa_de_outra_pessoa" ? 409 : 400).json({ erro: e.message, codigo: e.code || undefined }); }
});

// "historico" ANTES de ":id" (senão cairia no parâmetro).
app.get("/api/caixa/historico", exigeAuth, exigePermissao("relatorios.ver"), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  try { res.json(await caixa.listarCaixas(req.tenantDir)); }
  catch (e) { res.status(500).json({ erro: "Falha ao listar caixas." }); }
});

app.get("/api/caixa/:id", exigeAuth, exigePermissao("relatorios.ver"), async (req, res) => {
  if (!(await exigeCaixa(req, res))) return;
  try {
    const d = await caixa.detalheCaixa(req.tenantDir, Number(req.params.id));
    if (!d) return res.status(404).json({ erro: "Caixa não encontrado." });
    res.json(d);
  } catch (e) { res.status(500).json({ erro: "Falha ao ler o caixa." }); }
});

// ---- PDV — venda no local (Plano Completo) ----
// Gate de servidor (não só no front). Fluxo atômico (Abordagem A): recalcula a
// venda pelo cardápio (fonte de verdade), aplica desconto, valida o split, grava
// pedido "Balcão" recebido + movimentos no caixa (caixa.venderLocal) e dá baixa
// no estoque (best-effort, igual ao cardápio web). Devolve o pedido p/ impressão.
// Porteiro da impressão térmica. As rotas do agente tinham só `exigeAuth`, então
// um tenant do Essencial que instalasse o app ganhava impressão automática de
// graça, enquanto Caixa e PDV já eram barrados. As rotas que MARCAM como
// impresso ficam de fora de propósito: são escrituração idempotente, e barrar
// faria o agente de um tenant recém-rebaixado repetir o mesmo trabalho sem fim.
const exigeImpressao = porteiroDePlano("temImpressao", "exigeImpressao");

const exigePdv = porteiroDePlano("temPdv", "exigePdv");

// Bloqueia ATIVIDADE NOVA (abrir mesa / lançar itens) quando o caixa do dia
// anterior segue aberto (vencido). Fechar/receber/cancelar mesas continua
// liberado (modo "só fechar") — é o que quebra o deadlock caixa↔mesa. Retorna
// true se bloqueou (já respondeu 400).
async function bloqueiaMesaSeVencido(req, res, acao) {
  try {
    const cx = await caixa.caixaAberto(req.tenantDir);
    if (cx && cx.vencido) { res.status(400).json({ erro: "Feche o caixa do dia anterior para " + acao + ".", caixaVencido: true }); return true; }
    return false;
  } catch (e) {
    // Semântica INVERTIDA aqui: `true` = bloqueou. Em erro devolve true (com a
    // resposta já enviada), senão a rota seguiria em frente achando que está
    // liberada — pior que barrar.
    console.error("bloqueiaMesaSeVencido:", e && e.message);
    res.status(500).json({ erro: "Falha ao verificar o caixa. Tente de novo." });
    return true;
  }
}

// Cálculo de frete no PDV (autenticada). Front usa para o modo raio (CEP+número);
// no fixo retorna a taxa direto. Não expõe a chave/coords da empresa.
app.post("/api/pdv/frete", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    await store.ensure(req.tenantDir);
    const b = req.body || {};
    const r = await calcularFretePdv(req.tenantDir, "Entrega", { cep: b.cep, numero: b.numero, bairro: b.bairro });
    res.json({
      entrega_disponivel: r.entrega_disponivel,
      valor_frete: r.taxa,
      distancia_km: r.distancia != null ? r.distancia : null,
      foraDaArea: !!r.foraDaArea,
      incompleto: !!r.incompleto,
      naoConfigurado: !!r.naoConfigurado,
    });
  } catch (e) {
    console.error("POST /api/pdv/frete:", e.message);
    res.status(500).json({ erro: "Falha ao calcular o frete." });
  }
});

// Busca do cliente pelo telefone no modal de entrega do PDV. POST para o telefone
// (dado pessoal) não ir parar em URL e log de acesso. Isolado pela empresa da sessão.
app.post("/api/pdv/cliente", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  const telefone = String((req.body || {}).telefone || "").replace(/\D/g, "");
  if (telefone.length !== 10 && telefone.length !== 11) return res.status(400).json({ erro: "Informe o telefone com DDD." });
  try {
    res.json({ cliente: await clientes.buscarParaPdv(req.tenantDir, telefone) });
  } catch (e) {
    console.error("POST /api/pdv/cliente:", e.message);
    res.status(500).json({ erro: "Falha ao buscar o cliente." });
  }
});

// Filtra os itens (já recalculados) cujo item de cardápio está marcado p/ imprimir
// na cozinha (`it.cozinha === true`) — só esses entram na via da cozinha.
function itensDeCozinha(cardapio, itens) {
  const ids = new Set();
  ((cardapio && cardapio.categorias) || []).forEach((c) =>
    ((c && c.itens) || []).forEach((it) => { if (it && it.cozinha === true) ids.add(it.id); }));
  return (itens || []).filter((i) => ids.has(i.id));
}

app.post("/api/pdv/vender", exigeAuth, exigePermissao("pdv.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const b = req.body || {};
    if (b.tipoEntrega === "Retirada") {
      return res.status(400).json({ erro: "Retirada está disponível pelo cardápio web. No PDV, use Balcão, Entrega ou Comanda." });
    }
    if (!Array.isArray(b.itens) || !b.itens.length) return res.status(400).json({ erro: "A venda está vazia." });
    if (Array.isArray(b.pagamentos) && b.prazo?.chave && b.pagamentos.some((p) => String(p?.forma || "").trim() === receber.A_PRAZO)) {
      const id = await receber.vendaAnterior(db, req.empresaId, b.prazo.chave);
      if (id) return res.json({ ok: true, pedido: await pedidos.lerPorId(req.tenantDir, id) });
    }

    await store.ensure(req.tenantDir);
    const cardapio = store.getCardapio(req.tenantDir);

    // Recalcula ANTES de validar: o estoque é conferido sobre o que a venda vai
    // realmente tirar, não sobre o payload cru (ver o porquê no cardápio web).
    // `recalcularVenda` é puro e lança em escolha inválida, então o erro de grupo
    // obrigatório passa a vir antes do erro de estoque quando os dois existem.
    const rodada = lancamento.prepararRodada(cardapio, b.itens);
    if (rodada.erro) return res.status(rodada.erro.status).json({ erro: rodada.erro.mensagem });
    const { itens, subtotal } = rodada;

    // Tipo da venda + frete (servidor é a fonte de verdade do frete).
    // Mesma régua da rota do cardápio web: sem isso o nome ia cru para o banco
    // (qualquer tipo, qualquer tamanho) num campo que a comanda imprime.
    const cliente = String(b.cliente || "").trim().slice(0, 120);
    const tipoEntrega = ["Entrega", "Comanda"].includes(b.tipoEntrega) ? b.tipoEntrega : "Balcão";
    let endereco = "", telefone = "", taxaEntrega = 0;
    if (tipoEntrega === "Entrega") {
      endereco = String(b.endereco || "").trim().slice(0, 300);
      if (endereco.length < 4) return res.status(400).json({ erro: "Informe o endereço de entrega." });
      const soLocal = cardapioWeb.itensSoLocal(cardapio, b.itens);
      if (soLocal.length) return res.status(400).json({ erro: "Estes itens são vendidos só no local e não saem para entrega: " + soLocal.join(", ") + "." });
      const fr = await calcularFretePdv(req.tenantDir, "Entrega", b.enderecoCampos);
      // Não aceita entrega que o frete não cobre (em vez de cobrar 0 em silêncio):
      // endereço incompleto ou fora da área de entrega → erro claro p/ o operador.
      if (fr.incompleto) return res.status(400).json({ erro: "Para o frete por raio, informe o CEP e o número do endereço." });
      if (fr.foraDaArea) return res.status(400).json({ erro: fr.naoConfigurado ? "Entrega não configurada. Configure em Configurações > Entrega." : "Endereço fora da área de entrega. Ajuste o endereço ou selecione Balcão." });
      taxaEntrega = pdv.freteEfetivo(b.taxaEntrega, fr.taxa); // aceita só 0 (cortesia) ou o calculado
    }
    if (tipoEntrega !== "Balcão") telefone = String(b.telefone || "").replace(/[^\d]/g, "").slice(0, 20);

    // `itens`/`subtotal` já vieram do recálculo lá em cima (nunca confia no preço
    // do cliente); recalcular de novo aqui daria o mesmo resultado por duas vezes.
    const { desconto, total: totalSemFrete } = pdv.aplicarDesconto(subtotal, b.desconto);
    // Desconto acima do limite do papel pede o PIN de quem cobre o percentual
    // (D-08). Com a Equipe desligada o dono vende como hoje.
    let descontoAutorizadoPor = null;
    if (req.equipeLigada && req.ator.tipo === "funcionario") {
      const pct = pdv.pctDoDesconto(subtotal, desconto);
      if (autorizacao.precisaAutorizacao("desconto", req.ator, { pct }).precisa) {
        descontoAutorizadoPor = await autorizacaoNaRota(req, res, "desconto", { pct });
        if (!descontoAutorizadoPor) return;
      }
    }
    if (temPrazo(b.pagamentos) && !(await liberarPrazo(req, res, b.prazo))) return;
    const total = pdv.totalComFrete(totalSemFrete, taxaEntrega);
    const obs = String(b.observacao || "").slice(0, 200);

    // Comportamento por tipo de venda:
    //  • Balcão, e Entrega com "Pagar agora" (b.pagarAgora === true, desde 2026-12-09)
    //    → cliente paga na hora: pedido RECEBIDO + movimento no caixa (exige caixa
    //    aberto). Baixa de estoque atômica dentro de caixa.venderLocal.
    //  • Entrega "Pagar na entrega" e Comanda → SEM pagamento agora: pedido nasce "a
    //    receber" e vai para a aba Pedidos; baixa de estoque atômica, sem mexer no caixa.
    //    A Entrega guarda a forma prevista e o troco, como o pedido do cardápio web.
    const pagaAgora = tipoEntrega === "Balcão" || (tipoEntrega === "Entrega" && b.pagarAgora === true);
    let pedido;
    if (pagaAgora) {
      // Normaliza valorPago/troco no SERVIDOR (não confia no cliente) e valida a
      // forma contra as configuradas antes de gravar no caixa.
      //
      // A conferência usa a lista NORMALIZADA, que é a mesma que a tela do PDV
      // recebeu (`/api/caixa` já serve normalizado). Comparar contra a lista crua
      // fazia um tenant com dado legado — `["Dinheiro", "Cartão"]`, de quando as
      // formas eram texto livre — ver "Cartão de Crédito" no PDV e tomar 400 ao
      // vender, sem pista do motivo.
      const pagamentosNorm = pdv.normalizarPagamentos(b.pagamentos);
      const cfg = store.getConfig(req.tenantDir) || {};
      if (pagamentosNorm.some((p) => p.forma !== receber.A_PRAZO && !formasPag.formaPermitida(cfg.pagamentos, p.forma))) {
        return res.status(400).json({ erro: "Forma de pagamento inválida." });
      }
      pdv.validarPagamentos(total, pagamentosNorm);
      if (pagamentosNorm.some((p) => p.forma === receber.A_PRAZO) &&
          pagamentosNorm.reduce((s, p) => s + Math.round(p.valor * 100), 0) !== Math.round(total * 100)) {
        throw receber.erro("A soma das formas precisa corresponder ao total da venda.");
      }
      pedido = await caixa.venderLocal(req.tenantDir, {
        cliente, itens, total, desconto, descontoAutorizadoPor,
        pagamentos: pagamentosNorm,
        prazo: prazoDaVenda(req),
        observacao: obs, tipoEntrega, endereco, telefone, taxaEntrega,
      });
    } else {
      // Entrega/Comanda não lançam movimento no caixa, mas exigem caixa
      // aberto e do dia, como o Balcão (decisão de 2026-11-29). A conferência cedo dá
      // o erro claro; a trava dentro da transação serializa com o fechamento do caixa.
      await caixa.conferirCaixaParaVender(req.tenantDir);
      const { pagamento, trocoPara } = tipoEntrega === "Entrega"
        ? pdv.pagamentoPrevisto(b.pagamentoPrevisto, b.trocoPara, total, (f) => formasPag.formaPermitida((store.getConfig(req.tenantDir) || {}).pagamentos, f))
        : { pagamento: "", trocoPara: null };
      try {
        pedido = await lancamento.gravarComBaixa(req.tenantDir, itens, (clientTx) =>
          pedidos.salvarPedido(req.tenantDir, {
            cliente, telefone, tipoEntrega, endereco,
            pagamento, trocoPara, taxaEntrega, itens, total, observacao: obs,
            desconto, descontoAutorizadoPor, origem: "pdv",
          }, clientTx),
          // Sem pagamento não há dinheiro na gaveta: quem não é o responsável
          // pelo caixa também lança comanda e entrega (caixa com responsável).
          { antes: (clientTx) => caixa.travarCaixaParaVender(clientTx, req.tenantDir, { dinheiro: false }) }
        );
      } catch (e) {
        if (e.code === "ESTOQUE") return res.status(409).json({ erro: e.message });
        throw e;
      }
    }

    if (pedido.repetido) return res.json({ ok: true, pedido });
    // Cadastro do cliente da entrega (best-effort, como no cardápio web: a venda já
    // está gravada). O próximo pedido com o mesmo telefone já vem preenchido.
    if (tipoEntrega === "Entrega" && telefone) {
      try {
        await clientes.registrarDoPedido(req.tenantDir, {
          telefone, nome: cliente, tipoEntrega, endereco: sanitizarEnderecoCampos(b.enderecoCampos),
        });
      } catch (e) {
        console.error("registrar cliente pdv:", e.message);
      }
    }
    // Impressão automática pelo agente (best-effort: nunca derruba a venda já gravada).
    // A via da COZINHA só quando há itens marcados "Imprime na cozinha". O CUPOM da
    // venda sai para Balcão e Entrega. Comanda imprime só a cozinha.
    try {
      const cfg = store.getConfig(req.tenantDir) || {};
      const cozItens = itensDeCozinha(cardapio, itens);
      const vias = [];
      if (cozItens.length) vias.push(Comanda.montarCozinha({ ...pedido, itens: cozItens }, cfg));
      if (tipoEntrega !== "Comanda") vias.push(Comanda.montarCupom(pedido, cfg));
      if (vias.length) await impressaoFila.enfileirar(req.tenantDir, "pdv", vias);
    } catch (e) { console.error("enfileirar impressão PDV:", e.message); }

    res.json({ ok: true, pedido });
  } catch (e) {
    // Erros de validação (recalcular/desconto/split/caixa) → 400 com a mensagem.
    res.status(e.status || 400).json({ erro: e.message || "Falha ao registrar a venda." });
  }
});

// ============================ MESAS & COMANDAS ============================
// Gate = Plano Completo (mesmo do PDV, via exigePdv). Salão presencial: cada
// rodada vira um pedido com mesa_id (não recebido até o fechamento). Recebimento
// parcial e taxa de serviço apoiados em mesas.js (puro) + mesas-db.js.

function taxaServicoPadrao(dir) {
  const cfg = store.getConfig(dir) || {};
  const t = cfg.mesas && cfg.mesas.taxaServico;
  return t == null ? 10 : Math.max(0, Math.min(100, Number(t) || 0));
}

// Minutos sem novo pedido para marcar a mesa como "parada" (0 = alerta desligado).
function alertaParadaMin(dir) {
  const cfg = store.getConfig(dir) || {};
  const v = cfg.mesas && cfg.mesas.alertaParadaMin;
  return v == null ? 30 : Math.max(0, Math.min(600, Number(v) || 0));
}

// Monta o detalhe completo de uma mesa: dados + pedidos + resumo (com taxa) +
// recebido (parciais) + falta. Reusado pelas rotas de detalhe/fechamento.
async function detalheMesa(dir, mesaId) {
  const mesa = await mesasDb.buscarPorId(dir, mesaId);
  if (!mesa) return null;
  const peds = await mesasDb.pedidosDaMesa(dir, mesaId);
  const resumo = mesas.calcularTotalMesa(peds, mesa.taxaServico);
  const recebido = await mesasDb.recebidoDaMesa(dir, mesaId);
  const falta = Math.max(0, Math.round((resumo.total - recebido) * 100) / 100);
  // Valor por pessoa via dividirIgualitario (distribui os centavos → a soma fecha no
  // total). Como pode sobrar 1 centavo, devolvemos a faixa {min,max} (o front/impresso
  // mostram um valor só quando min==max). null com 1 pessoa (sem rateio).
  const nPessoas = Math.max(1, Number(mesa.pessoas) || 1);
  let porPessoa = null;
  if (nPessoas > 1) {
    const partes = mesas.dividirIgualitario(resumo.total, nPessoas).map((p) => p.valor);
    porPessoa = { min: Math.min(...partes), max: Math.max(...partes) };
  }
  return { ...mesa, pedidos: peds, resumo, recebido, falta, porPessoa };
}

app.get("/api/mesas", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    res.json({
      mesas: await mesasDb.listar(req.tenantDir),
      taxaServico: taxaServicoPadrao(req.tenantDir),
      alertaParadaMin: alertaParadaMin(req.tenantDir),
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao listar mesas." });
  }
});

app.get("/api/mesas/:id", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const d = await detalheMesa(req.tenantDir, Number(req.params.id));
    if (!d) return res.status(404).json({ erro: "Mesa não encontrada." });
    res.json(d);
  } catch (e) {
    res.status(500).json({ erro: "Falha ao carregar a mesa." });
  }
});

// Criar mesas em lote (body.nomes) e/ou salvar a taxa de serviço padrão.
app.post("/api/mesas/config", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const b = req.body || {};
    let criadas = [];
    if (Array.isArray(b.nomes) && b.nomes.length) criadas = await mesasDb.criarEmLote(req.tenantDir, b.nomes);
    if (b.taxaServico != null || b.alertaParadaMin != null) {
      await store.ensure(req.tenantDir);
      const cfg = store.getConfig(req.tenantDir) || {};
      const patch = {};
      if (b.taxaServico != null) patch.taxaServico = Math.max(0, Math.min(100, Number(b.taxaServico) || 0));
      if (b.alertaParadaMin != null) patch.alertaParadaMin = Math.max(0, Math.min(600, Number(b.alertaParadaMin) || 0));
      cfg.mesas = Object.assign({}, cfg.mesas, patch);
      await store.setConfig(req.tenantDir, cfg);
    }
    res.json({ ok: true, mesas: criadas });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao configurar mesas." });
  }
});

app.delete("/api/mesas/:id", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const ok = await mesasDb.remover(req.tenantDir, Number(req.params.id));
    if (!ok) return res.status(400).json({ erro: "Só é possível remover mesas livres." });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ erro: "Falha ao remover a mesa." });
  }
});

app.post("/api/mesas/:id/abrir", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  if (await bloqueiaMesaSeVencido(req, res, "abrir novas mesas")) return;
  try {
    await store.ensure(req.tenantDir);
    const b = req.body || {};
    const mesa = await mesasDb.abrir(req.tenantDir, Number(req.params.id), taxaServicoPadrao(req.tenantDir), b.pessoas);
    if (!mesa) return res.status(400).json({ erro: "Mesa não encontrada ou já está aberta." });
    res.json(mesa);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao abrir a mesa." });
  }
});

// Edita o nº de pessoas de uma mesa aberta.
app.post("/api/mesas/:id/pessoas", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const b = req.body || {};
    const mesa = await mesasDb.atualizarPessoas(req.tenantDir, Number(req.params.id), b.pessoas);
    if (!mesa) return res.status(400).json({ erro: "Mesa não encontrada ou não está aberta." });
    res.json(mesa);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao atualizar pessoas." });
  }
});

// Lança uma rodada: recalcula no servidor, baixa estoque atômico e salva o pedido
// vinculado à mesa (não recebido). A impressão da cozinha é disparada pelo painel.
app.post("/api/mesas/:id/pedido", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  if (await bloqueiaMesaSeVencido(req, res, "lançar itens")) return;
  try {
    const mesaId = Number(req.params.id);
    const b = req.body || {};
    if (!Array.isArray(b.itens) || !b.itens.length) return res.status(400).json({ erro: "Pedido vazio." });
    const mesa = await mesasDb.buscarPorId(req.tenantDir, mesaId);
    if (!mesa) return res.status(404).json({ erro: "Mesa não encontrada." });
    if (mesa.status === "livre") return res.status(400).json({ erro: "Abra a mesa antes de lançar pedidos." });
    if (mesa.status === "pediu_conta" || mesa.status === "fechando") {
      return res.status(400).json({ erro: "A mesa está em fechamento. Reabra a mesa para lançar novos itens." });
    }
    await store.ensure(req.tenantDir);
    const cardapio = store.getCardapio(req.tenantDir);
    // Recalcula e confere o estoque sobre o que a rodada vai realmente tirar.
    const rodada = lancamento.prepararRodada(cardapio, b.itens);
    if (rodada.erro) return res.status(rodada.erro.status).json({ erro: rodada.erro.mensagem });
    const { itens, subtotal } = rodada;

    // Sem `catch` próprio de propósito: a corrida de estoque (`e.code === "ESTOQUE"`)
    // cai no catch externo e responde 400, diferente das outras rotas (409). Unificar
    // é mudança de comportamento, registrada à parte.
    await lancamento.gravarComBaixa(req.tenantDir, itens, (client) =>
      mesasDb.lancarItens(req.tenantDir, mesaId, {
        itens,
        total: subtotal,
        cliente: "Mesa " + mesa.nome,
        observacao: String(b.observacao || "").slice(0, 200),
      }, client)
    );
    // Enfileira a via da cozinha da rodada (best-effort, fora da transação).
    try {
      const cozItens = itensDeCozinha(cardapio, itens);
      if (cozItens.length) {
        const cfg = store.getConfig(req.tenantDir) || {};
        const pedCoz = { numero: mesa.nome, criadoEm: new Date().toISOString(), tipoEntrega: "Balcão", itens: cozItens };
        await impressaoFila.enfileirar(req.tenantDir, "mesa-cozinha", [Comanda.montarCozinha(pedCoz, cfg)]);
      }
    } catch (e) { console.error("enfileirar impressão mesa:", e.message); }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao lançar o pedido na mesa." });
  }
});

// Cliente pediu a conta (bloqueia novos lançamentos; reabrível).
app.post("/api/mesas/:id/solicitar-conta", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesa = await mesasDb.atualizarStatus(req.tenantDir, Number(req.params.id), "pediu_conta", "ocupada");
    if (!mesa) return res.status(400).json({ erro: "Mesa não está ocupada." });
    res.json(mesa);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao solicitar a conta." });
  }
});

// Operador inicia o fechamento (→ fechando, bloqueia lançamentos). Devolve o
// detalhe com resumo/recebido/falta para a tela de pagamento.
app.post("/api/mesas/:id/fechar-conta", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesaId = Number(req.params.id);
    const atual = await mesasDb.buscarPorId(req.tenantDir, mesaId);
    if (!atual || atual.status === "livre") return res.status(400).json({ erro: "Mesa não está aberta." });
    if (atual.status !== "fechando") await mesasDb.atualizarStatus(req.tenantDir, mesaId, "fechando");
    res.json(await detalheMesa(req.tenantDir, mesaId));
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao iniciar o fechamento." });
  }
});

// Envia a PRÉ-CONTA (espelho, não-fiscal) da mesa para a fila de impressão do agente.
app.post("/api/mesas/:id/imprimir-conta", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const d = await detalheMesa(req.tenantDir, Number(req.params.id));
    if (!d) return res.status(404).json({ erro: "Mesa não encontrada." });
    const cfg = store.getConfig(req.tenantDir) || {};
    const texto = Comanda.montarPreConta(
      { nome: d.nome },
      d.pedidos || [],
      {
        subtotal: (d.resumo && d.resumo.subtotal) || 0,
        taxaServico: (d.resumo && d.resumo.taxaServico) || 0,
        taxaPct: d.taxaServico || 0,
        total: (d.resumo && d.resumo.total) || 0,
        recebido: d.recebido || 0,
        falta: d.falta || 0,
        pessoas: d.pessoas || 1,
        porPessoa: d.porPessoa || null, // {min,max} via dividirIgualitario (fecha no total)
        quando: new Date().toISOString(),
      },
      cfg
    );
    await impressaoFila.enfileirar(req.tenantDir, "mesa-conta", [texto]);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao enviar a conta para impressão." });
  }
});

app.post("/api/mesas/:id/reabrir", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesa = await mesasDb.reabrir(req.tenantDir, Number(req.params.id));
    if (!mesa) return res.status(400).json({ erro: "A mesa não está em fechamento." });
    res.json(mesa);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao reabrir a mesa." });
  }
});

// Recebimento PARCIAL: lança um pagamento e devolve recebido/falta atualizados.
app.post("/api/mesas/:id/receber-parcial", exigeAuth, exigePermissao("mesas.operar"), exigePermissao("caixa.receber"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesaId = Number(req.params.id);
    const b = req.body || {};
    const mesa = await mesasDb.buscarPorId(req.tenantDir, mesaId);
    if (!mesa || mesa.status === "livre") return res.status(400).json({ erro: "Mesa não está aberta." });
    // Split: aceita `pagamentos` (array); fallback p/ {forma, valor} único (compat).
    const pagsRaw = Array.isArray(b.pagamentos) ? b.pagamentos : [{ forma: b.forma, valor: b.valor }];
    // Normaliza o troco no SERVIDOR (não confia no cliente) e VALIDA a soma contra o que
    // falta — sem isto, um valor inflado creditava caixa fantasma (a conferência estourava).
    // Confere a forma contra a lista do tenant, como o PDV já faz. Sem isto,
    // qualquer texto do cliente virava forma de pagamento no caixa — e a lista de
    // reserva do front carregava o vocabulário ANTIGO, que reintroduziria as
    // grafias limpas pela migração de 22/08. `formaPermitida` compara contra a
    // lista NORMALIZADA, a mesma que a tela recebeu (ver o porquê em 8a366eb).
    const pags = pdv.normalizarPagamentos(pagsRaw);
    const cfgParcial = store.getConfig(req.tenantDir) || {};
    if (pags.some((pg) => !formasPag.formaPermitida(cfgParcial.pagamentos, pg.forma))) {
      return res.status(400).json({ erro: "Forma de pagamento inválida." });
    }
    const somaNet = Math.round(pags.reduce((s, p) => s + (Number(p.valor) || 0), 0) * 100) / 100;
    if (somaNet <= 0) return res.status(400).json({ erro: "Valor deve ser positivo." });
    // "Valor acima do que falta" é conferido DENTRO de receberParcial, com caixa e
    // mesa travados; o erro volta pelo catch abaixo como 400, com a mesma mensagem.
    await mesasDb.receberParcial(req.tenantDir, mesaId, pags, mesa.nome);
    const d = await detalheMesa(req.tenantDir, mesaId);
    // Comprovante de pagamento parcial (impressão automática pelo agente; best-effort).
    try {
      const cfg = store.getConfig(req.tenantDir) || {};
      const pagoAgora = pags.reduce((s, p) => s + (Number(p && p.valor) || 0), 0);
      const texto = Comanda.montarComprovante({ nome: mesa.nome }, {
        modo: "parcial", pagamentos: pags,
        total: (d.resumo && d.resumo.total) || 0,
        recebidoTotal: d.recebido || 0, pagoAgora, falta: d.falta || 0,
        quando: new Date().toISOString(),
      }, cfg);
      await impressaoFila.enfileirar(req.tenantDir, "mesa-comprovante-parcial", [texto]);
    } catch (e) { console.error("enfileirar comprovante parcial:", e.message); }
    res.json(d);
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao receber o pagamento." });
  }
});

// Fechamento FINAL: confere o saldo exato sob as travas e libera a mesa.
app.post("/api/mesas/:id/pagar", exigeAuth, exigePermissao("mesas.operar"), exigePermissao("caixa.receber"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesaId = Number(req.params.id);
    const b = req.body || {};
    // Normaliza troco no SERVIDOR (não confia no cliente): valor líquido por forma.
    // Confere a forma contra a lista do tenant, como o PDV já faz. Sem isto,
    // qualquer texto do cliente virava forma de pagamento no caixa — e a lista de
    // reserva do front carregava o vocabulário ANTIGO, que reintroduziria as
    // grafias limpas pela migração de 22/08. `formaPermitida` compara contra a
    // lista NORMALIZADA, a mesma que a tela recebeu (ver o porquê em 8a366eb).
    const pagamentos = pdv.normalizarPagamentos(Array.isArray(b.pagamentos) ? b.pagamentos : []);
    const cfgMesa = store.getConfig(req.tenantDir) || {};
    if (pagamentos.some((pg) => pg.forma !== receber.A_PRAZO && !formasPag.formaPermitida(cfgMesa.pagamentos, pg.forma))) {
      return res.status(400).json({ erro: "Forma de pagamento inválida." });
    }
    if (temPrazo(pagamentos) && !(await liberarPrazo(req, res, b.prazo))) return;
    const { mesa: fechada, total, recebidoAntes, pagoAgora } = await mesasDb.finalizarFechamento(req.tenantDir, mesaId, { pagamentos, prazo: prazoDaVenda(req) });
    // Comprovante final de pagamento da mesa (impressão automática pelo agente; best-effort).
    try {
      const cfg = store.getConfig(req.tenantDir) || {};
      // Troco é a soma do troco por forma (só dinheiro) — o `valor` já é líquido, então
      // (recebido+pago − total) daria sempre ~0 e o impresso mostrava Troco R$ 0,00.
      const troco = Math.round(pagamentos.reduce((s, p) => s + (Number(p.troco) || 0), 0) * 100) / 100;
      const texto = Comanda.montarComprovante({ nome: fechada.nome }, {
        modo: "final", pagamentos,
        total, recebidoAntes: Math.round(recebidoAntes * 100) / 100,
        pagoAgora, troco,
        quando: new Date().toISOString(),
      }, cfg);
      await impressaoFila.enfileirar(req.tenantDir, "mesa-comprovante", [texto]);
    } catch (e) { console.error("enfileirar comprovante mesa:", e.message); }
    res.json({ ok: true, mesa: fechada });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao fechar a conta." });
  }
});

app.post("/api/mesas/:id/cancelar", exigeAuth, exigePermissao("mesas.operar"), exigePermissaoOuAutorizacao("pedidos.cancelar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesaId = Number(req.params.id);
    const motivo = String((req.body || {}).motivo || "").slice(0, 200);
    // `devolver` volta ao estoque os itens de todos os pedidos abertos da mesa; padrão true.
    const devolver = (req.body || {}).devolver !== false;
    // Estado ANTES do cancelamento (o cancelar zera o total) — para a auditoria.
    const antes = await mesasDb.buscarPorId(req.tenantDir, mesaId);
    const mesa = await mesasDb.cancelar(req.tenantDir, mesaId, { devolver, rastro: rastroEquipe.rastroDe(req) });
    if (!mesa) return res.status(404).json({ erro: "Mesa não encontrada." });
    // Anti-fraude: cancelar mesa COM consumo deixa rastro na trilha de auditoria
    // (mesa/total/motivo — sem PII). Best-effort, não quebra o fluxo.
    if (antes && (antes.totalConsumido || 0) > 0) {
      auditoria.registrar("mesa_cancelada", req.slug, {
        mesa: antes.nome, total: antes.totalConsumido, motivo: motivo || "(não informado)",
      });
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao cancelar a mesa." });
  }
});

// Cancela um item individual de um pedido da mesa.
app.post("/api/mesas/:id/cancelar-item", exigeAuth, exigePermissao("mesas.operar"), exigePermissaoOuAutorizacao("pedidos.cancelar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const mesaId = Number(req.params.id);
    const b = req.body || {};
    if (!b.pedidoId || b.itemIdx == null) return res.status(400).json({ erro: "pedidoId e itemIdx são obrigatórios." });
    const mesa = await mesasDb.buscarPorId(req.tenantDir, mesaId);
    if (!mesa || mesa.status === "livre") return res.status(400).json({ erro: "Mesa não está aberta." });
    if (mesa.status === "fechando") return res.status(400).json({ erro: "Conta já iniciada. Reabra a mesa para cancelar itens." });
    // `devolver` volta ao estoque só o item cancelado; padrão true.
    const devolver = b.devolver !== false;
    await mesasDb.cancelarItem(req.tenantDir, mesaId, Number(b.pedidoId), Number(b.itemIdx), { devolver, rastro: rastroEquipe.rastroDe(req) });
    res.json(await detalheMesa(req.tenantDir, mesaId));
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao cancelar o item." });
  }
});

// Transfere/junta: move pedidos (body.pedidoIds vazio = todos) p/ a mesa destino.
app.post("/api/mesas/:id/transferir/:destinoId", exigeAuth, exigePermissao("mesas.operar"), async (req, res) => {
  if (!(await exigePdv(req, res))) return;
  try {
    const b = req.body || {};
    const origemId = Number(req.params.id);
    const destinoId = Number(req.params.destinoId);
    const [origem, destino] = await Promise.all([
      mesasDb.buscarPorId(req.tenantDir, origemId),
      mesasDb.buscarPorId(req.tenantDir, destinoId),
    ]);
    await mesasDb.transferir(req.tenantDir, origemId, destinoId, b.pedidoIds);
    auditoria.registrar("mesa_transferida", req.slug, {
      origem: origem ? origem.nome : origemId,
      destino: destino ? destino.nome : destinoId,
      juntou: !!(destino && destino.status === "ocupada"),
      total: origem ? origem.totalConsumido : null,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ erro: e.message || "Falha ao transferir." });
  }
});

const MSG_PRONTO_PADRAO = {
  entrega:  "Olá, {cliente}! Seu pedido #{numero} está pronto e já saiu para entrega. Logo chega aí!",
  retirada: "Olá, {cliente}! Seu pedido #{numero} está pronto para retirada. Pode vir buscar quando quiser!",
};

app.post("/api/pedido/avisar", exigeAuth, exigePermissao("pedidos.editar"), async (req, res) => {
  try {
    const { pedidoId } = req.body || {};
    if (!pedidoId) return res.status(400).json({ erro: "pedidoId obrigatório." });

    const pedido = await pedidos.lerPorId(req.tenantDir, pedidoId);
    if (!pedido) return res.status(404).json({ erro: "Pedido não encontrado." });

    await store.ensure(req.tenantDir);
    const config = store.getConfig(req.tenantDir);
    const templates = config.mensagens?.pedidoPronto || MSG_PRONTO_PADRAO;
    const tipoChave = (pedido.tipoEntrega || "").toLowerCase() === "entrega" ? "entrega" : "retirada";
    const template  = templates[tipoChave] || MSG_PRONTO_PADRAO[tipoChave];

    const texto = template
      .replace(/\{cliente\}/g, pedido.cliente || "")
      .replace(/\{numero\}/g,  String(pedido.numero));

    let destino = pedido.chatId || "";
    const ehJidReal = destino.endsWith("@s.whatsapp.net") || destino.endsWith("@lid");
    if (!ehJidReal) {
      const digits = (pedido.telefone || "").replace(/\D/g, "");
      if (digits.length < 10) {
        return res.status(400).json({ erro: "Pedido sem canal/telefone — não é possível avisar o cliente." });
      }
      destino = (digits.length <= 11 ? "55" + digits : digits) + "@s.whatsapp.net";
    }

    await multiBot.enviarMensagem(req.slug, destino, texto);
    const avisadoEm = await pedidos.avisarPedido(req.tenantDir, pedidoId);

    res.json({ ok: true, avisadoEm });
  } catch (e) {
    const status = e.message === "WhatsApp não conectado" ? 400 : 500;
    if (status === 500) console.error("pedido/avisar:", e.message);
    res.status(status).json({ erro: status === 400 ? e.message : "Não foi possível enviar o aviso ao cliente." });
  }
});

// ---- Simulador (Prévia do atendimento) ----

app.post("/api/simulador/mensagem", exigeAuth, exigePermissao("configuracoes.editar"), async (req, res) => {
  try {
    const { mensagem } = req.body || {};
    if (!mensagem && mensagem !== "0") return res.status(400).json({ erro: "mensagem ausente" });
    const sid = `sim:${req.slug}`;
    const sessao = getSessao(sid);
    await store.ensure(req.tenantDir);
    // Simulador é console de testes: ignora o horário comercial (5º arg telefone = null).
    const resultado = await processarMensagem(sid, String(mensagem), sessao, req.tenantDir, null, { ignorarHorario: true });
    res.json({
      respostas: resultado.respostas || [],
      estado: sessao.estado,
    });
  } catch (e) {
    res.status(500).json({ erro: "Falha no simulador." });
  }
});

app.post("/api/simulador/reset", exigeAuth, exigePermissao("configuracoes.editar"), (req, res) => {
  resetSessao(`sim:${req.slug}`);
  res.json({ ok: true });
});

function iniciar(porta, host) {
  // Devolve o servidor (em vez de descartar): a bateria de integração sobe o app
  // numa porta livre e precisa desligá-lo no fim, senão o processo de teste nunca
  // termina. O index.js ignora o retorno, então produção segue idêntica.
  return app.listen({ port: porta, host }, function () {
    console.log("🌐 Painel disponível em http://" + (host || "localhost") + ":" + this.address().port);
  });
}

module.exports = { iniciar, atorTem };
