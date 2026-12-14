---
expx_schema: 1
expx_tool: sprintx
kind: sprint
trabalho_id: equipe
sprint_id: sprint-04
titulo: Autorizacao na hora e rastreio
status: nao_iniciado
criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed e npm run test:integracao com 0 failed, incluindo equipe-desligada"
fases: [F-04.1, F-04.2, F-04.3]
riscos: ["Quem lanca no caixa trava o caixa dentro da transacao, na ordem caixa, mesa ou estoque, pedido (CLAUDE.md)", "Sangria e suprimento dividem a rota; a autorizacao olha o tipo do corpo (D-05, base/acoes-sensiveis.md)", A confirmacao acima do limite hoje depende de ser dono; trocar sem quebrar a Equipe desligada (base/acoes-sensiveis.md), Chaves novas no detalhe da auditoria exigem entrar na whitelist CAMPOS (base/auditoria-e-rastreio.md)]
atualizado_em: 2026-12-11
---

# Sprint 04 — Autorização na hora e rastreio

## Objetivo

Fazer as seis ações sensíveis pedirem autorização quando falta permissão (D-26) e gravar quem fez e quem autorizou na mesma transação da ação (D-14), incluindo o caixa por operador.

## Fases

| Fase | Título | Roda em paralelo com |
|---|---|---|
| F-04.1 | Mecanismo de autorizacao | nenhuma |
| F-04.2 | Acoes sensiveis | nenhuma |
| F-04.3 | Rastreio e caixa por operador | nenhuma |

Detalhe de cada fase em `fases.md`; tasks em `tasks.md`.

## Critério de saída

`npm run check` sem erro, `npm run test:ci` com 0 failed e `npm run test:integracao` com 0 failed, incluindo `equipe-desligada.test.js`.

## Riscos conhecidos

- Quem lanca no caixa trava o caixa dentro da transacao, na ordem caixa, mesa ou estoque, pedido (CLAUDE.md)
- Sangria e suprimento dividem a rota; a autorizacao olha o tipo do corpo (D-05, base/acoes-sensiveis.md)
- A confirmacao acima do limite hoje depende de ser dono; trocar sem quebrar a Equipe desligada (base/acoes-sensiveis.md)
- Chaves novas no detalhe da auditoria exigem entrar na whitelist CAMPOS (base/auditoria-e-rastreio.md)
