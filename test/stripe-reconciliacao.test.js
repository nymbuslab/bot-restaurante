const { test } = require("node:test");
const assert = require("node:assert/strict");

process.env.STRIPE_SECRET_KEY = "sk_test_sintetica";
process.env.STRIPE_PRICE_ID = "price_sintetico";

const empresa = {
  slug: "teste", stripeSubscriptionId: "sub_atual", assinaturaStatus: "active",
  nome: "Teste", email: "loja@example.invalid",
};
const eventos = new Set();
const consultas = [];
let fila = Promise.resolve();
let desligamentos = 0;
let emails = 0;
let falhar = false;

const inicial = { ...empresa };
const assinaturas = new Map();
function reset() {
  Object.assign(empresa, inicial);
  assinaturas.clear();
  assinaturas.set("sub_atual", { id: "sub_atual", customer: "cus_atual", status: "active", livemode: false });
  eventos.clear();
  consultas.length = 0;
  desligamentos = 0;
  emails = 0;
  falhar = false;
}

for (const [modulo, exports] of Object.entries({
  db: {
    comTransacao(fn) {
      const transacao = fila.then(async () => {
        const tx = {
          query: async (sql, [id] = []) => {
            if (sql.startsWith("SET LOCAL")) return;
            assert.match(sql, /ON CONFLICT DO NOTHING/);
            if (eventos.has(id)) return { rowCount: 0 };
            tx.id = id;
            return { rowCount: 1 };
          },
        };
        const resultado = await fn(tx);
        if (falhar) throw Error("falha antes do commit");
        if (tx.id) eventos.add(tx.id);
        if (tx.dados) Object.assign(empresa, tx.dados);
        return resultado;
      });
      fila = transacao.catch(() => {});
      return transacao;
    },
  },
  empresas: {
    buscarPorStripeCustomer: async (id, tx) => {
      assert.ok(tx);
      return id === "cus_atual" ? { ...empresa } : null;
    },
    atualizarAssinatura: async (_slug, dados, tx) => {
      tx.dados = { assinaturaStatus: dados.status, stripeSubscriptionId: dados.stripeSubscriptionId };
      return true;
    },
  },
  "multi-bot": { desconectar: async () => { desligamentos++; } },
  email: { cancelamento: async () => { emails++; } },
})) {
  require.cache[require.resolve("../src/" + modulo)] = { exports };
}
const { stripe, tratarEvento } = require("../src/stripe");

stripe.subscriptions.retrieve = async (id) => {
  consultas.push(id);
  const sub = assinaturas.get(id);
  if (!sub) throw Error("assinatura não encontrada");
  return sub;
};

function evento(id, type, object) {
  return { id, type, livemode: false, created: 100, data: { object: { customer: "cus_atual", ...object } } };
}

test("reconcilia eventos do mesmo segundo e ignora cancelamento de assinatura anterior", async () => {
  reset();
  await tratarEvento(evento("evt_pago", "invoice.paid", { subscription: "sub_atual" }));
  await tratarEvento(evento("evt_falha", "invoice.payment_failed", {
    parent: { subscription_details: { subscription: "sub_atual" } },
  }));
  await tratarEvento(evento("evt_antigo", "customer.subscription.deleted", { id: "sub_anterior", status: "canceled" }));
  assert.deepEqual(consultas, ["sub_atual", "sub_atual"]);
  assert.equal(empresa.assinaturaStatus, "active");
  assert.equal(desligamentos, 0);
});

test("reentrega concorrente e outro evento de cancelamento notificam uma vez", async () => {
  reset();
  assinaturas.get("sub_atual").status = "canceled";
  const cancelamento = evento("evt_cancelado", "customer.subscription.deleted", { id: "sub_atual" });
  const respostas = await Promise.all([tratarEvento(cancelamento), tratarEvento(cancelamento)]);
  assert.deepEqual(respostas, [undefined, { duplicado: true }]);
  await tratarEvento({ ...cancelamento, id: "evt_outro" });
  assert.equal(empresa.assinaturaStatus, "canceled");
  assert.equal(emails, 1);
  assert.equal(desligamentos, 1);
});

test("falha antes do commit não avança estado, dedup ou efeitos e permite retry", async () => {
  reset();
  assinaturas.get("sub_atual").status = "past_due";
  const falhaPagamento = evento("evt_falha", "invoice.payment_failed", { subscription: "sub_atual" });
  falhar = true;
  await assert.rejects(tratarEvento(falhaPagamento), /antes do commit/);
  assert.equal(eventos.size, 0);
  assert.equal(empresa.assinaturaStatus, "active");
  assert.equal(desligamentos, 0);
  falhar = false;
  await tratarEvento(falhaPagamento);
  assert.equal(eventos.size, 1);
  assert.equal(empresa.assinaturaStatus, "past_due");
  assert.equal(desligamentos, 1);
});

test("preserva cortesia e ignora divergências de tenant e cliente", async () => {
  reset();
  empresa.assinaturaStatus = "cortesia";
  const atualizacao = evento("evt_atual", "customer.subscription.updated", { id: "sub_atual" });
  await tratarEvento(atualizacao);
  assert.equal(empresa.assinaturaStatus, "cortesia");
  assert.equal(consultas.length, 0);
  empresa.assinaturaStatus = "active";
  await tratarEvento(evento("evt_slug", "customer.subscription.updated", { id: "sub_atual", metadata: { slug: "outra" } }));
  assert.equal(consultas.length, 0);
  Object.assign(assinaturas.get("sub_atual"), { customer: "cus_outra", status: "canceled" });
  await tratarEvento({ ...atualizacao, id: "evt_diferente" });
  assert.equal(empresa.assinaturaStatus, "active");
  assert.equal(emails, 0);
});

test("checkout legítimo substitui assinatura já encerrada no Stripe mesmo antes do evento de cancelamento", async () => {
  reset();
  assinaturas.get("sub_atual").status = "canceled";
  assinaturas.set("sub_nova", { ...assinaturas.get("sub_atual"), id: "sub_nova", status: "trialing" });
  await tratarEvento(evento("evt_checkout", "checkout.session.completed", {
    subscription: { id: "sub_nova" }, metadata: { slug: "teste" },
  }));
  await tratarEvento(evento("evt_cancelado", "customer.subscription.deleted", { id: "sub_atual" }));
  assert.equal(empresa.stripeSubscriptionId, "sub_nova");
  assert.equal(empresa.assinaturaStatus, "trialing");
  assert.equal(emails, 0);
});
