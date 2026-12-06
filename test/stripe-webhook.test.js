const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");

process.env.STRIPE_SECRET_KEY = "sk_test_sintetica";
process.env.STRIPE_PRICE_ID = "price_sintetico";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_sintetico";

let processados = 0;
require.cache[require.resolve("../src/db")] = {
  exports: { comTransacao: async () => { processados++; throw new Error("Banco indisponível"); } },
};
for (const modulo of ["empresas", "multi-bot", "email"]) {
  require.cache[require.resolve("../src/" + modulo)] = { exports: {} };
}
const { stripe, receberWebhook } = require("../src/stripe");
const rota = "/api/stripe/webhook";
let servidor;

before(async () => {
  const app = express();
  app.post(rota, express.raw({ type: "application/json" }), receberWebhook);
  await new Promise((resolve) => { servidor = app.listen(0, "127.0.0.1", resolve); });
});
after(() => servidor.close());

const evento = {
  id: "evt_teste",
  type: "customer.subscription.created",
  livemode: false,
  data: { object: { id: "sub_teste", customer: "cus_teste" } },
};
const payload = JSON.stringify(evento);

function entregar(body, headers = {}) {
  return fetch("http://127.0.0.1:" + servidor.address().port + rota, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

test("registra a rota com corpo bruto antes do parser JSON global", () => {
  const fonte = fs.readFileSync(path.join(__dirname, "../src/servidor.js"), "utf8");
  const pos = fonte.indexOf('app.post("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeBilling.receberWebhook)');
  assert.ok(pos >= 0 && pos < fonte.indexOf("app.use(express.json("));
});

test("rejeita entrega sem assinatura e corpo alterado sem chamar o banco", async () => {
  const assinatura = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  for (const resposta of [
    await entregar(payload),
    await entregar(payload + "\n", { "Stripe-Signature": assinatura }),
  ]) {
    assert.equal(resposta.status, 400);
    assert.equal(await resposta.text(), "Assinatura do webhook inválida.");
  }
  assert.equal(processados, 0);
});

test("entrega assinada que falha no banco retorna erro para reentrega", async () => {
  const assinatura = stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const resposta = await entregar(payload, { "Stripe-Signature": assinatura });
  assert.equal(resposta.status, 500);
  assert.equal(processados, 1);
});
