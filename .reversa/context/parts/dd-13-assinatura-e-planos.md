## Módulo assinatura-e-planos

### Colunas de billing em `empresas`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `assinatura_status` | text not null default `'nenhuma'` | `nenhuma` \| `trialing` \| `active` \| `past_due` \| `canceled` \| `cortesia` | 🟢 |
| `trial_ate` | timestamptz | `sub.trial_end` | 🟢 |
| `proxima_cobranca` | timestamptz | `current_period_end` (da assinatura ou do item) | 🟢 |
| `stripe_customer_id` | text | índice; recriado se sumir no Stripe | 🟢 |
| `stripe_subscription_id` | text | índice | 🟢 |
| `plano` | text not null default `'essencial'` | `essencial` \| `completo`; só gravado quando o preço é reconhecido | 🟢 |
| `assinatura_atualizada_em` | timestamptz | `now()` a cada `atualizarAssinatura` | 🟢 |
| `ativo` | boolean | suspensão manual (módulo super-admin) | 🟢 |

### Variáveis de ambiente (só nomes)

| Nome | Uso |
|------|-----|
| `STRIPE_SECRET_KEY` | client do Stripe; sem ela as rotas respondem 503 |
| `STRIPE_PRICE_ID` | preço do Essencial (obrigatório para `CONFIGURADO`) |
| `STRIPE_PRICE_ID_COMPLETO` | preço do Completo |
| `STRIPE_WEBHOOK_SECRET` | validação do webhook |
| `STRIPE_PUBLISHABLE_KEY` | chave pública para o Payment Element |

### `PLANO_INFO` (`public/planos.js`)

| Chave | `nome` | `valorMes` |
|-------|--------|------------|
| `essencial` | Plano Essencial | 79 |
| `completo` | Plano Completo | 99 |

### Resposta de `GET /api/assinatura`

| Campo | Conteúdo |
|-------|----------|
| `status`, `trialAte`, `proximaCobranca` | estado gravado |
| `acessoLiberado` | regra dos dois eixos |
| `plano`, `planoNome`, `valorMes` | de `PLANO_INFO` |
| `faturas[]` | até 12 do Stripe |

