# Interface: troca de plano pelo painel

> Feature: `001-downgrade-frete-avancado`
> Rota: `POST /api/assinatura/plano` (`src/servidor.js`), autenticada, permissão `assinatura.gerenciar`, `assinaturaLimiter`
> Chamada por: `trocarPlanoAcao` em `public/app.js`

## Request

```json
{ "plano": "essencial", "taxaFixa": 7.5 }
```

| Campo | Tipo | Obrigatório | Regra |
|-------|------|-------------|-------|
| `plano` | `"essencial"` \| `"completo"` | sim | igual a hoje |
| `taxaFixa` | número > 0, duas casas | não | **novo.** Só considerado no rebaixamento para `essencial`. Valor inválido ou ≤ 0 é ignorado |

## Regra nova (só para `plano: "essencial"`)

Antes de chamar o provedor de pagamento, o servidor lê a config do restaurante:

1. Modo salvo `fixo`, ou taxa fixa > 0: segue como hoje.
2. Modo salvo `raio` ou `bairro`, taxa fixa = 0, sem `taxaFixa` válido: **409** `{ erro: "<texto da etapa de protótipo>", precisaTaxaFixa: true, modo: "raio" | "bairro" }`. Nada é trocado.
3. Modo salvo `raio` ou `bairro`, taxa fixa = 0, com `taxaFixa` válido: grava `config.atendimento.taxaEntrega = taxaFixa` e segue com a troca.

## Responses

| Caso | Status | Corpo |
|------|--------|-------|
| Troca feita | 200 | `{ ok: true }` (igual a hoje) |
| Já no plano | 200 | `{ ok: true, jaNoPlano: true }` (igual a hoje) |
| Falta a taxa fixa | 409 | `{ erro, precisaTaxaFixa: true, modo }` |
| Plano inválido, sem assinatura, falha no provedor | 400 / 503 / 500 | igual a hoje |

## Ordem e atomicidade

A taxa é gravada antes da chamada ao provedor. Se o provedor falhar, a taxa fica gravada e o plano não muda. Premissa aceita no roadmap (seção 4): a taxa fixa não muda a cobrança de quem continua no Completo.

## Fora desta rota

`PATCH /api/admin/tenants/:slug/plano` (super-admin) e o evento do provedor de pagamento não mudam (roadmap D-08).
