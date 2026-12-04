---
schema_version: 1
id: OPP-20261129-46o6
display_number: 5
context: rotas-servidor
verb: modularize
title: Dividir servidor.js (3.663 linhas, 135 rotas) em routers por domínio
target:
  files: [src/servidor.js]
  symbol: app.<verbo>(...) de todos os domínios
smell: Arquivo deus (DT-01). 168 commits no histórico, 52 deles desde agosto, o maior foco de mudança do backend.
roi:
  confidence: yellow
  impact: Alto em manutenção. Toda feature toca o mesmo arquivo, o que deixa a revisão difícil e aumenta o risco de conflito.
  cost: high
  est_return: Um `express.Router()` por domínio (auth, agente, assinatura, admin, cardapio-web, config/conta, cardapio, estoque, fornecedores, financeiro, pedidos/comandas, caixa, pdv, mesas, bot/simulador), com servidor.js montando middlewares e routers.
state: proposed
traceability:
  soul: []
  specs:
    - _reversa_sdd/architecture.md#DT-01
    - _reversa_sdd/c4-components.md
    - _reversa_sdd/traceability/code-spec-matrix.md
---

## Antes observado

Todas as rotas são registradas direto em `app` dentro de `src/servidor.js`. Ele mistura middlewares globais, helpers de domínio (`detalheMesa`, `calcularFretePdv`, comprovantes de caixa) e handlers, e só exporta `iniciar`.

## Restrições de ordem que o desmembramento precisa manter

1. `POST /api/stripe/webhook` com `express.raw` **antes** de `express.json` (linha ~151 contra ~186). Inverter quebra a validação da assinatura do Stripe.
2. `helmet` e CSP antes de tudo; `express.static` depois do middleware da linha ~212.
3. Rate limiters criados uma vez só (`limitador()` com `Fly-Client-IP`, ver `docs/gotchas.md`). Recriar por router dividiria os baldes.
4. Rotas com caminho literal antes das paramétricas (`/api/pedidos/ultimo` antes de `/api/pedidos/:id/...`, `/api/caixa/historico` antes de `/api/caixa/:id`).

## Transformação proposta

Fazer por fatias, um domínio por mudança, começando pelos mais isolados (fornecedores, financeiro, estoque) e deixando auth e Stripe por último. Cada router recebe as dependências (`exigeAuth`, `exigePermissao`, porteiros, limiters) por parâmetro, para não criar estado global de tenant.

## Preservação

- Rede: a bateria inteira de `test/integracao/` (sobe o Express real) + `npm test` + `npm run test:ci`.
- Caracterização a escrever antes: snapshot da tabela de rotas (método, caminho e ordem dos middlewares) lida de `app._router.stack`, comparada antes e depois de cada fatia.
- Encadeamento: por último, depois das OPPs 1 a 4. Extrair os helpers antes deixa cada router mais fino.
