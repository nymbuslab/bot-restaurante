// ============================================================
// STRIPE — assinatura paga (1 plano + trial de 7 dias, só cartão).
//
// Centraliza o client do Stripe e a lógica de billing:
//  - criarCheckout: abre a Checkout Session de assinatura (cobra cartão,
//    inicia trial de 7 dias; o Stripe cobra sozinho no fim do trial).
//  - criarPortal: abre o Customer Portal (trocar cartão / cancelar / faturas).
//  - verificarEvento + tratarEvento: webhook — atualiza o estado do tenant e
//    liga/desliga o bot conforme a assinatura.
//
// O estado de billing vive em colunas de `empresas` (ver src/empresas.js).
// `ativo` (suspensão manual do admin) NÃO é tocado aqui.
// ============================================================

const Stripe = require("stripe");
const empresas = require("./empresas");
const db = require("./db");
const multiBot = require("./multi-bot");
const mail = require("./email");
const { PLANO_INFO, planoDoPrice } = require("../public/planos");

const SECRET = process.env.STRIPE_SECRET_KEY || "";
const PRICE_ID = process.env.STRIPE_PRICE_ID || "";                       // Plano Essencial
const PRICE_ID_COMPLETO = process.env.STRIPE_PRICE_ID_COMPLETO || "";     // Plano Completo
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "";
const PUBLISHABLE_KEY = process.env.STRIPE_PUBLISHABLE_KEY || ""; // público, vai pro front

// Mapa price_id → plano (essencial|completo), resolvido com os preços do .env.
function planoDeSubscription(sub) {
  const priceId = sub && sub.items && sub.items.data && sub.items.data[0]
    && sub.items.data[0].price && sub.items.data[0].price.id;
  return planoDoPrice(priceId, { essencial: PRICE_ID, completo: PRICE_ID_COMPLETO });
}

// Sem chave + preço, as rotas de assinatura respondem 503 (igual ao super-admin).
const CONFIGURADO = Boolean(SECRET && PRICE_ID);
const stripe = SECRET ? new Stripe(SECRET) : null;

if (!CONFIGURADO) {
  console.warn("⚠️  Stripe não configurado (defina STRIPE_SECRET_KEY e STRIPE_PRICE_ID). Rotas /api/assinatura/* desativadas.");
}

// Status do Stripe → nosso assinatura_status (nenhuma|trialing|active|past_due|canceled).
function mapStatus(s) {
  switch (s) {
    case "trialing": return "trialing";
    case "active":   return "active";
    case "past_due":
    case "unpaid":   return "past_due";
    case "canceled":
    case "incomplete_expired": return "canceled";
    default:         return "nenhuma"; // incomplete, paused
  }
}

// Epoch (segundos) do Stripe → ISO, ou null.
function paraISO(epoch) {
  return epoch ? new Date(epoch * 1000).toISOString() : null;
}

// Garante o Customer do tenant no Stripe (cria se não existir) e devolve o id.
// Se o id salvo estiver obsoleto (criado em outra conta/modo do Stripe, ou deletado),
// o Stripe responde "No such customer" (resource_missing) — nesse caso cria um novo
// e regrava, em vez de quebrar o checkout. Em produção (customer válido) nada muda.
async function garantirCustomer({ slug, nome, email, stripeCustomerId }) {
  if (stripeCustomerId) {
    try {
      const c = await stripe.customers.retrieve(stripeCustomerId);
      if (c && !c.deleted) return stripeCustomerId;
    } catch (e) {
      if (e && e.code !== "resource_missing") throw e; // erro real (rede/auth) → propaga
      // resource_missing → id obsoleto; cai pro create abaixo.
    }
  }
  const c = await stripe.customers.create({ email, name: nome, metadata: { slug } });
  await empresas.atualizarAssinatura(slug, { stripeCustomerId: c.id });
  return c.id;
}

// ---- Checkout PRÓPRIO (Stripe Elements) ----
// Coleta o cartão via SetupIntent (sem cobrar) e só depois cria a assinatura,
// para que o acesso (trialing) só seja liberado COM cartão na conta.

// Passo 1: cria o SetupIntent e devolve o que o front precisa pro Payment Element.
async function criarSetupIntent({ slug, nome, email, stripeCustomerId }) {
  const customer = await garantirCustomer({ slug, nome, email, stripeCustomerId });
  const si = await stripe.setupIntents.create({
    customer,
    usage: "off_session",
    payment_method_types: ["card"],
    metadata: { slug },
  });
  return { clientSecret: si.client_secret, publishableKey: PUBLISHABLE_KEY };
}

// Passo 2: com o cartão já confirmado pelo front, define-o como padrão do Customer
// e cria a assinatura (trial 7d). Idempotente: não duplica se já houver assinatura viva.
// Resolve o price_id a partir do plano (default Essencial).
function priceDoPlano(plano) {
  return (plano === "completo" && PRICE_ID_COMPLETO) ? PRICE_ID_COMPLETO : PRICE_ID;
}

async function ativarAssinaturaComSetup({ slug, setupIntentId, stripeCustomerId, stripeSubscriptionId, plano }) {
  const si = await stripe.setupIntents.retrieve(setupIntentId);
  if (si.status !== "succeeded") throw new Error("Cartão ainda não confirmado.");
  if (si.customer !== stripeCustomerId) throw new Error("Cartão não pertence a este cliente.");
  const pm = si.payment_method;
  if (!pm) throw new Error("Nenhum cartão associado ao checkout.");

  // Cartão padrão do Customer → é o que o Stripe cobra no fim do trial.
  await stripe.customers.update(stripeCustomerId, {
    invoice_settings: { default_payment_method: pm },
  });

  // Já tem assinatura ativa/trial/atraso? Não cria outra (só aplica o estado atual).
  if (stripeSubscriptionId) {
    const atual = await stripe.subscriptions.retrieve(stripeSubscriptionId).catch(() => null);
    if (atual && ["trialing", "active", "past_due"].includes(atual.status)) {
      await aplicarSubscription(slug, atual, stripeCustomerId);
      return atual;
    }
  }

  const sub = await stripe.subscriptions.create({
    customer: stripeCustomerId,
    items: [{ price: priceDoPlano(plano) }],
    trial_period_days: 7,
    default_payment_method: pm,
    metadata: { slug },
  });
  await aplicarSubscription(slug, sub, stripeCustomerId);
  return sub;
}

// Troca o plano de uma assinatura viva (upgrade/downgrade) com ajuste proporcional
// (proration). Substitui o item de preço. Atualiza o estado do tenant em seguida
// (o webhook subscription.updated também reflete). Lança em erro.
async function trocarPlano(slug, stripeSubscriptionId, novoPlano) {
  const price = priceDoPlano(novoPlano);
  if (!stripe || !stripeSubscriptionId || !price) throw new Error("Assinatura ou plano inválido.");
  const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
  const itemId = sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].id;
  if (!itemId) throw new Error("Assinatura sem item para trocar.");
  const atualizada = await stripe.subscriptions.update(stripeSubscriptionId, {
    items: [{ id: itemId, price }],
    proration_behavior: "create_prorations",
  });
  await aplicarSubscription(slug, atualizada, sub.customer);
  return atualizada;
}

// Cria (ou reusa) o Customer do tenant e abre a Checkout Session HOSPEDADA
// (fallback; o fluxo padrão agora é o checkout próprio acima).
async function criarCheckout({ slug, nome, email, stripeCustomerId, baseUrl }) {
  const customer = await garantirCustomer({ slug, nome, email, stripeCustomerId });
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: PRICE_ID, quantity: 1 }],
    subscription_data: { trial_period_days: 7, metadata: { slug } },
    payment_method_types: ["card"],
    metadata: { slug },
    success_url: `${baseUrl}/admin.html?assinatura=ok`,
    cancel_url: `${baseUrl}/admin.html?assinatura=cancelado`,
  });
  return session.url;
}

// ---- Gestão de cartões no painel (sem o portal hospedado) ----

// Lista os cartões do Customer + marca qual é o padrão (o que o Stripe cobra).
async function listarCartoes(stripeCustomerId) {
  if (!stripe || !stripeCustomerId) return [];
  const cust = await stripe.customers.retrieve(stripeCustomerId);
  const padraoId = cust && cust.invoice_settings && cust.invoice_settings.default_payment_method;
  const r = await stripe.paymentMethods.list({ customer: stripeCustomerId, type: "card" });
  return r.data.map((pm) => ({
    id: pm.id,
    marca: pm.card ? pm.card.brand : "card",     // visa, mastercard, ...
    ultimos4: pm.card ? pm.card.last4 : "",
    mes: pm.card ? pm.card.exp_month : null,
    ano: pm.card ? pm.card.exp_year : null,
    padrao: pm.id === padraoId,
  }));
}

// SetupIntent avulso para ADICIONAR um cartão a um Customer já existente
// (sem criar assinatura). Reusa o fluxo do Payment Element do checkout.
async function criarSetupIntentCartao(stripeCustomerId) {
  if (!stripeCustomerId) throw new Error("Cliente sem assinatura iniciada.");
  const si = await stripe.setupIntents.create({
    customer: stripeCustomerId,
    usage: "off_session",
    payment_method_types: ["card"],
  });
  return { clientSecret: si.client_secret, publishableKey: PUBLISHABLE_KEY };
}

// Define um cartão como padrão: no Customer (faturas futuras) E na assinatura
// viva (cobrança da próxima fatura). O PM precisa pertencer ao Customer.
async function definirCartaoPadrao({ stripeCustomerId, stripeSubscriptionId, paymentMethodId }) {
  const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
  if (!pm || pm.customer !== stripeCustomerId) throw new Error("Cartão não pertence a este cliente.");
  await stripe.customers.update(stripeCustomerId, {
    invoice_settings: { default_payment_method: paymentMethodId },
  });
  if (stripeSubscriptionId) {
    await stripe.subscriptions.update(stripeSubscriptionId, { default_payment_method: paymentMethodId }).catch(() => {});
  }
  return true;
}

// Remove (detach) um cartão. Trava: não pode ser o padrão nem o último cartão,
// para o tenant nunca ficar sem forma de cobrança.
async function removerCartao({ stripeCustomerId, paymentMethodId }) {
  const pm = await stripe.paymentMethods.retrieve(paymentMethodId);
  if (!pm || pm.customer !== stripeCustomerId) throw new Error("Cartão não pertence a este cliente.");
  const cust = await stripe.customers.retrieve(stripeCustomerId);
  const padraoId = cust && cust.invoice_settings && cust.invoice_settings.default_payment_method;
  if (paymentMethodId === padraoId) throw new Error("Defina outro cartão como padrão antes de remover este.");
  const lista = await stripe.paymentMethods.list({ customer: stripeCustomerId, type: "card" });
  if (lista.data.length <= 1) throw new Error("Você precisa manter ao menos um cartão cadastrado.");
  await stripe.paymentMethods.detach(paymentMethodId);
  return true;
}

// Abre o Customer Portal (gerenciar cartão/cancelamento/faturas).
async function criarPortal({ stripeCustomerId, baseUrl }) {
  const session = await stripe.billingPortal.sessions.create({
    customer: stripeCustomerId,
    return_url: `${baseUrl}/admin.html`,
  });
  return session.url;
}

// Lista as faturas recentes do customer (histórico de pagamento p/ o painel master).
async function listarFaturas(stripeCustomerId, limite = 12) {
  if (!stripe || !stripeCustomerId) return [];
  const r = await stripe.invoices.list({ customer: stripeCustomerId, limit: limite });
  return r.data.map((f) => ({
    id: f.id,
    numero: f.number || null,
    data: paraISO(f.created),
    valor: (f.amount_paid || f.amount_due || 0) / 100,
    moeda: (f.currency || "brl").toUpperCase(),
    status: f.status, // draft | open | paid | void | uncollectible
    pago: f.status === "paid",
    url: f.hosted_invoice_url || null,
    pdf: f.invoice_pdf || null,
  }));
}

// True quando o erro do Stripe é "assinatura já não existe / já cancelada" —
// nesses casos as operações abaixo são idempotentes (o objetivo já está atingido).
function jaResolvida(e) {
  return e && (e.code === "resource_missing" ||
    /no such subscription|already (been )?canceled/i.test(e.message || ""));
}

// Cancela imediatamente a assinatura no Stripe. O webhook subscription.deleted
// confirma o estado no tenant depois; aqui só disparamos o cancelamento.
// Idempotente: se a assinatura já não existe/foi cancelada, retorna sem erro.
async function cancelarAssinatura(stripeSubscriptionId) {
  if (!stripe || !stripeSubscriptionId) return false;
  try {
    await stripe.subscriptions.cancel(stripeSubscriptionId);
  } catch (e) {
    if (jaResolvida(e)) return true;
    throw e;
  }
  return true;
}

// Pausa a cobrança da assinatura SEM cancelá-la (reversível). Usada ao SUSPENDER
// um tenant: enquanto pausada, as faturas do período são anuladas (behavior:void),
// então o cartão não é cobrado. `retomarAssinatura` desfaz. Idempotente.
async function pausarAssinatura(stripeSubscriptionId) {
  if (!stripe || !stripeSubscriptionId) return false;
  try {
    await stripe.subscriptions.update(stripeSubscriptionId, {
      pause_collection: { behavior: "void" },
    });
  } catch (e) {
    if (jaResolvida(e)) return true;
    throw e;
  }
  return true;
}

// Anula (void) as faturas ABERTAS do customer. Usada ao conceder cortesia a um
// tenant que já tinha fatura em aberto (past_due): pausar só evita cobranças
// futuras; a fatura já finalizada segue sendo cobrada até ser anulada. Idempotente
// (sem faturas abertas → não faz nada). Devolve quantas anulou.
async function anularFaturasAbertas(stripeCustomerId) {
  if (!stripe || !stripeCustomerId) return 0;
  const r = await stripe.invoices.list({ customer: stripeCustomerId, limit: 50 });
  const abertas = r.data.filter((f) => f.status === "open");
  for (const f of abertas) {
    await stripe.invoices.voidInvoice(f.id).catch((e) => console.error("void fatura:", e.message));
  }
  return abertas.length;
}

// Retoma a cobrança de uma assinatura pausada (usada ao REATIVAR um tenant).
async function retomarAssinatura(stripeSubscriptionId) {
  if (!stripe || !stripeSubscriptionId) return false;
  try {
    await stripe.subscriptions.update(stripeSubscriptionId, { pause_collection: "" });
  } catch (e) {
    if (jaResolvida(e)) return true;
    throw e;
  }
  return true;
}

// Verifica a assinatura do webhook (raw body + header stripe-signature).
function verificarEvento(rawBody, assinaturaHeader) {
  return stripe.webhooks.constructEvent(rawBody, assinaturaHeader, WEBHOOK_SECRET);
}

// Aplica o estado de uma subscription do Stripe ao tenant (grava + liga/desliga bot).
async function aplicarSubscription(slug, sub, customerId, tx, atual) {
  atual ??= await empresas.buscarPorSlug(slug);
  if (!atual || atual.assinaturaStatus === "cortesia") return;
  const status = mapStatus(sub.status);
  const periodEnd = sub.current_period_end
    || (sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].current_period_end);
  const dados = {
    status,
    stripeSubscriptionId: sub.id,
    stripeCustomerId: customerId,
    trialAte: paraISO(sub.trial_end),
    proximaCobranca: paraISO(periodEnd),
  };
  // Plano vem do preço da assinatura; só grava se reconhecido (não rebaixa por engano).
  const plano = planoDeSubscription(sub);
  if (plano) dados.plano = plano;
  const gravou = await empresas.atualizarAssinatura(slug, dados, tx);
  if (tx && !gravou) throw new Error("Assinatura Stripe não atualizada.");
  if (tx) return status;
  // Sem acesso → derruba o bot (a religação é manual pelo painel quando reativar).
  if (atual.assinaturaStatus !== status && ["past_due", "canceled", "nenhuma"].includes(status)) {
    await multiBot.desconectar(slug).catch(() => {});
  }
}

function idStripe(obj) {
  return typeof obj === "string" ? obj : obj?.id;
}

function consultarSubscription(id) {
  return stripe.subscriptions.retrieve(id, {}, { timeout: 5000, maxNetworkRetries: 0 });
}

// Reage a um evento JÁ verificado do webhook.
async function tratarEvento(event) {
  const obj = event.data.object;
  const customerId = idStripe(obj.customer);
  let referencia;
  let slug;
  switch (event.type) {
    case "checkout.session.completed":
      referencia = obj.subscription;
      slug = obj.metadata?.slug;
      break;
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      referencia = obj.id;
      slug = obj.metadata?.slug;
      break;
    case "invoice.paid":
    case "invoice.payment_failed":
      referencia = obj.parent?.subscription_details?.subscription || obj.subscription;
      break;
    default:
      return;
  }
  const subscriptionId = idStripe(referencia);
  if (!customerId || !subscriptionId) return;
  if (typeof event.id !== "string" || !event.id) throw new Error("Evento Stripe sem ID.");

  const resultado = await db.comTransacao(async (tx) => {
    await tx.query("SET LOCAL lock_timeout = '5s'");
    const registro = await tx.query(
      "INSERT INTO public.stripe_eventos_processados (evento_id) VALUES ($1) ON CONFLICT DO NOTHING",
      [event.id]
    );
    if (!registro.rowCount) return { duplicado: true };

    // Trava o tenant antes de ler o Stripe, inclusive entre instâncias do servidor.
    const atual = await empresas.buscarPorStripeCustomer(customerId, tx);
    if (!atual || atual.assinaturaStatus === "cortesia" || (slug && slug !== atual.slug)) return;

    const anterior = atual.stripeSubscriptionId;
    const substituicao = anterior && anterior !== subscriptionId;
    if (substituicao && event.type !== "checkout.session.completed") return;

    const sub = await consultarSubscription(subscriptionId);
    if (sub.id !== subscriptionId || idStripe(sub.customer) !== customerId ||
        (sub.metadata?.slug && sub.metadata.slug !== atual.slug) || sub.livemode !== event.livemode) return;

    if (substituicao) {
      if (!["active", "trialing"].includes(sub.status)) return;
      const antiga = await consultarSubscription(anterior);
      if (antiga.id !== anterior || idStripe(antiga.customer) !== customerId || antiga.livemode !== event.livemode ||
          !["canceled", "incomplete_expired", "incomplete", "paused"].includes(antiga.status)) return;
    }

    const status = await aplicarSubscription(atual.slug, sub, customerId, tx, atual);
    if (status === atual.assinaturaStatus) return;
    return {
      bloquearBot: ["past_due", "canceled", "nenhuma"].includes(status),
      cancelarEmail: sub.status === "canceled" && Boolean(atual.email),
      atual,
    };
  });

  if (resultado?.duplicado) return resultado;
  if (resultado?.bloquearBot) {
    await multiBot.desconectar(resultado.atual.slug).catch(() => console.error("Falha ao desligar bot após cobrança."));
  }
  if (resultado?.cancelarEmail) {
    mail.cancelamento(resultado.atual.email, resultado.atual.nome).catch(() => console.error("Falha no e-mail de cancelamento."));
  }
}

async function receberWebhook(req, res) {
  if (!CONFIGURADO || !WEBHOOK_SECRET) return res.status(503).end();
  let event;
  try {
    event = verificarEvento(req.body, req.headers["stripe-signature"]);
  } catch {
    return res.status(400).send("Assinatura do webhook inválida.");
  }
  try {
    const resultado = await tratarEvento(event);
    return res.json({ received: true, ...resultado });
  } catch {
    console.error("Erro ao tratar evento Stripe.");
    return res.status(500).json({ erro: "Falha ao processar evento." });
  }
}

module.exports = {
  stripe, CONFIGURADO, PRICE_ID, PRICE_ID_COMPLETO, PUBLISHABLE_KEY, PLANO_INFO, planoDoPrice,
  criarCheckout, criarPortal, verificarEvento, tratarEvento, receberWebhook,
  listarFaturas, cancelarAssinatura, pausarAssinatura, retomarAssinatura, anularFaturasAbertas,
  garantirCustomer, criarSetupIntent, ativarAssinaturaComSetup, trocarPlano,
  listarCartoes, criarSetupIntentCartao, definirCartaoPadrao, removerCartao,
};
