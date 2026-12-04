## Módulo 13: assinatura-e-planos

**Arquivos:** `src/stripe.js` (416), `public/planos.js` (42, dual-mode, fonte única de nome e valor), porteiros em `src/empresas.js:316-360` (`podeLogar`, `acessoLiberado`, `planoDe`, `temFreteRaio`, `temCaixa`, `temPdv`, `temImpressao`), `atualizarAssinatura` (`~290-315`); webhook `POST /api/stripe/webhook` (`src/servidor.js:144-185`, antes do `express.json`); rotas `/api/assinatura*` (`570-700`, cartões `1127-1190`); middleware `exigeAssinatura` (`284`); front `public/checkout.js`, `public/pagamentos.js` e aba Assinatura em `public/app.js`. Migrações `20260612181500_assinatura_billing`, `20260619120000_plano_empresas`. Doc viva: `docs/assinatura-stripe.md`, `docs/planos-e-frete.md`. Testes `test/stripe-webhook.test.js`, `test/planos.test.js`.

**Propósito:** monetização por assinatura mensal no Stripe, com dois planos e trial de 7 dias com cartão.

### 13.1 Planos

| Plano | Valor | Libera |
|-------|-------|--------|
| `essencial` (padrão) | R$ 79/mês | bot, cardápio web, pedidos, frete fixo |
| `completo` | R$ 99/mês | + frete por raio/bairro, caixa, PDV, mesas/comandas, estoque, fornecedores/financeiro, impressão térmica |

🟢 `PLANO_INFO` em `public/planos.js` é a única fonte de nome e valor (painel, checkout e master leem dali). `planoDoPrice(priceId)` mapeia o preço do Stripe pelo `.env` (`STRIPE_PRICE_ID` = Essencial, `STRIPE_PRICE_ID_COMPLETO` = Completo); preço desconhecido devolve `null` e **não rebaixa** o plano gravado.

### 13.2 Dois eixos de acesso

| Eixo | Quem muda | Efeito |
|------|-----------|--------|
| `ativo` | super-admin (suspensão manual) | `podeLogar = ativo`; suspenso não entra |
| `assinatura_status` | webhook do Stripe e super-admin (cortesia) | `acessoLiberado = ativo && status ∈ {trialing, active, cortesia}` |

🟢 Inadimplente **loga** (para pagar), mas bot e recursos ficam bloqueados. `exigeAssinatura` responde **402**.
🟢 Todo porteiro de recurso do Completo é `acessoLiberado(emp) && plano === 'completo'`. Existem porteiros separados (`temCaixa`, `temPdv`, `temImpressao`, `temFreteRaio`) mesmo com a mesma regra, para que um possa mudar sem os outros. O estoque, mesas e financeiro reaproveitam `temPdv`.

### 13.3 Mapa de status

| Stripe | Interno |
|--------|---------|
| `trialing` | `trialing` |
| `active` | `active` |
| `past_due`, `unpaid` | `past_due` |
| `canceled`, `incomplete_expired` | `canceled` |
| `incomplete`, `paused`, outro | `nenhuma` |

Mais `cortesia` (só pelo super-admin). Tenant nasce `nenhuma`.

### 13.4 Checkout próprio (padrão)

1. 🟢 `POST /api/assinatura/setup-intent`: `garantirCustomer` (recria o Customer se o id salvo não existir mais no Stripe, `resource_missing`) e cria SetupIntent `usage: off_session`, só cartão. Devolve `clientSecret` + chave publicável.
2. 🟢 O front confirma o cartão com Stripe Elements.
3. 🟢 `POST /api/assinatura/confirmar {setupIntentId, plano}`: exige SetupIntent `succeeded` **do mesmo Customer**; define o cartão como padrão; se já existe assinatura viva (`trialing`/`active`/`past_due`) só aplica o estado; senão cria a assinatura com `trial_period_days: 7`. Dispara e-mail de assinatura confirmada.

🟢 Checkout hospedado (`POST /api/assinatura/checkout`) ficou como reserva e usa sempre o preço do Essencial.

### 13.5 Troca de plano, cartões e faturas

- 🟢 `POST /api/assinatura/plano {plano}`: exige assinatura; mesmo plano responde `jaNoPlano`; troca o item de preço com `proration_behavior: create_prorations` (efeito imediato) e aplica o estado.
- 🟢 Cartões: listar, novo SetupIntent, definir padrão (Customer e assinatura), remover.
- 🟢 `GET /api/assinatura`: status, trial, próxima cobrança, `acessoLiberado`, plano, valor e até 12 faturas reais do Stripe.
- 🟢 Portal do Stripe disponível (`POST /api/assinatura/portal`).
- 🟢 Todas as rotas exigem `assinatura.gerenciar` + `assinaturaLimiter`; sem `STRIPE_SECRET_KEY`/`STRIPE_PRICE_ID` respondem 503.

### 13.6 Webhook

- 🟢 Corpo bruto + `constructEvent` com `STRIPE_WEBHOOK_SECRET`; assinatura inválida → 400.
- 🟢 Dedup por `event.id` num `Set` em memória (poda para os 1.000 mais recentes ao passar de 2.000), marcado **depois** de processar: se o tratamento falha, responde 500 e o Stripe reentrega.
- 🟢 Eventos: `checkout.session.completed` (busca a assinatura), `customer.subscription.created|updated|deleted` (usa o objeto do evento; `deleted` manda e-mail de cancelamento), `invoice.paid` (busca a assinatura), `invoice.payment_failed` (grava `past_due` e derruba o bot). Slug vem de `metadata.slug` ou do Customer.
- 🟢 `aplicarSubscription` **não toca em cortesia** (override manual) e derruba o bot (`multiBot.desconectar`) em `past_due`, `canceled` ou `nenhuma`. A religação é manual pelo painel.

### 13.7 Pontos de atenção

- 🟡 **Eventos fora de ordem.** `customer.subscription.*` aplica o objeto que veio no evento, sem rebuscar a assinatura. Uma entrega atrasada de um `updated` antigo pode sobrescrever um estado mais novo (ex.: voltar para `past_due` depois de pago) até o próximo evento.
- 🟡 **Dedup só em memória**: reinício do processo ou duas instâncias perdem o histórico (a correção depende de `tratarEvento` ser idempotente, o que ele é para o estado, não para o e-mail de cancelamento).
- 🟡 **Trial repetível.** Depois de uma assinatura `canceled`, `confirmar` cria outra com 7 dias de trial de novo; nada no código impede cancelar e reassinar para ganhar trial.
- 🟡 **Downgrade imediato não desliga recursos que ficaram configurados** (frete por raio/bairro, ver frete-e-endereco; caixa aberto e mesas abertas ficam inacessíveis até voltar ao Completo).
- 🟡 `invoice.payment_failed` grava `past_due` direto, sem olhar o status atual da assinatura.
- 🟢 Plano e preço decididos no servidor; o front só escolhe entre `essencial` e `completo`.

---

