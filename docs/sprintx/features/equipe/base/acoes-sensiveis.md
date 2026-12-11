# Ações que pedem autorização na hora

As seis ações listadas em `docs/equipe.md` ("Autorização na hora") e como o código as trata hoje.

## Contrato de entrada

| Ação | Rota e permissão atual | Fonte |
|---|---|---|
| Cancelar pedido | `POST /api/pedidos/:id/cancelar`, `pedidos.cancelar`; chama `caixa.cancelarRecebido(..., { devolver, atorId: req.ator.id })` | `src/servidor.js:2898-2910` |
| Cancelar item | `POST /api/pedidos/:id/cancelar-item`, `POST /api/mesas/:id/cancelar-item`, `pedidos.cancelar` | `src/servidor.js:2922`, `:3905` |
| Cancelar mesa | `POST /api/mesas/:id/cancelar`, `pedidos.cancelar` | `src/servidor.js:3880` |
| Estornar no caixa | `POST /api/caixa/estornar/:pedidoId`, `caixa.movimentar` | `src/servidor.js:3236` |
| Estornar baixa do Receber | `POST /api/receber/baixas/:id/estornar`, `configuracoes.editar` | `src/servidor.js:3185` |
| Sangria | `POST /api/caixa/movimento` com `tipo` no corpo (sangria ou suprimento), `caixa.movimentar`; chama `caixa.registrarMovimento(dir, { tipo, valor, descricao })` sem ator | `src/servidor.js:3297-3305` |
| Desconto | `POST /api/pdv/vender`, `pdv.operar`; `pdv.aplicarDesconto(subtotal, { tipo: 'valor' \| 'pct', valor })` limita o abatimento a `[0, subtotal]` | `src/servidor.js:3430`; `src/pdv.js:84-90` |
| A Prazo acima do limite | `contasReceber.prepararVenda`: com `ao_estourar = 'bloquear'` recusa (409); senão exige `dados.atorId` e `confirmouLimite === true` (409 "Confirme a venda acima do limite de crédito.") | `src/contas-receber.js:149-160` |
| Quem pode confirmar o limite | `confirmouLimite: req.ator.tipo === "dono" && prazo.confirmouLimite === true` | `src/servidor.js:3078` |
| A Prazo com conta vencida | NÃO DOCUMENTADO: `prepararVenda` não checa título vencido; o vencido só aparece nas consultas do extrato | `src/contas-receber.js:149-160`, `:412-431` |

## Contrato de saída

- Os 409 de A Prazo saem com mensagem em `erro` (`src/contas-receber.js:157-158`).
- Desconto devolve `{ desconto, total }` (`src/pdv.js:84-86`).
- Nenhuma dessas rotas devolve hoje "quem autorizou".

## Limites e cotas

- Não existe limite de desconto por papel nem por loja no código atual: o único teto é o subtotal (`src/pdv.js:85`).

## Erros conhecidos e tratamento

- Erros de regra de negócio do caixa e do Receber saem com 400 ou 409 e mensagem em `erro` (ex.: `src/servidor.js:3304`; `src/contas-receber.js:282`).

## Riscos para a nossa implementação

- A confirmação acima do limite já depende de "ser dono" (`src/servidor.js:3078`). Com a Equipe, essa regra tem de passar a ser "foi autorizado por alguém com permissão", sem quebrar o caso Equipe desligada.
- Sangria e suprimento dividem a rota: autorizar só a sangria exige ler o `tipo` do corpo.
- "Conta vencida" ainda não é regra de venda. Bloquear e pedir autorização é regra nova, não só um porteiro.
- O % máximo de desconto por papel é dado novo, sem lugar no schema atual.
- Estornar baixa do Receber usa `configuracoes.editar`, não uma permissão de caixa. A lista de `docs/equipe.md` fala em "estornar no caixa"; se a baixa entra ou não fica para a descoberta.

## Fonte

`docs/equipe.md` (Autorização na hora); `src/servidor.js:2898-2922, 3078, 3185, 3236, 3297-3305, 3430, 3880, 3905`; `src/pdv.js:84-90`; `src/contas-receber.js:149-160, 282, 412-431`, acessados em 2026-12-11.
