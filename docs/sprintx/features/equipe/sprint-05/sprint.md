---
expx_schema: 1
expx_tool: sprintx
kind: sprint
trabalho_id: equipe
sprint_id: sprint-05
titulo: Telas da Equipe
status: nao_iniciado
criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed, npm run test:integracao com 0 failed e prints em 1440 e 390 px das telas novas salvos em design/canvas/equipe/implementado/"
fases: [F-05.1, F-05.2]
riscos: ["Sem design/canvas/equipe/APROVADO.md listando as 5 pranchetas a T-05.00 falha e a sprint fica bloqueada, nunca pergunta (D-27, D-34); a pasta ja tem o prototipo antigo, que nao conta", "CSP estrita: nada de script ou handler inline (CLAUDE.md)", test/equipe.test.js confere ids do HTML; mudar a marcacao muda o teste junto (base/tela-equipe-e-menu.md), Validacao visual com playwright-cli em navegador visivel na homologacao (npm run dev)]
atualizado_em: 2026-12-11
---

# Sprint 05 — Telas da Equipe

## Objetivo

Levar a Equipe para o painel seguindo as pranchetas aprovadas em `design/canvas/equipe/` (D-24, D-27): identificação, rodapé do menu, autorização na hora, tela Equipe ligada ao servidor, papéis, dias de vencido e o rastro visível.

## Fases

| Fase | Título | Roda em paralelo com |
|---|---|---|
| F-05.1 | Identificacao e autorizacao no painel | nenhuma |
| F-05.2 | Tela Equipe e rastro visivel | nenhuma |

Detalhe de cada fase em `fases.md`; tasks em `tasks.md`.

## Critério de saída

`npm run check` sem erro, `npm run test:ci` com 0 failed, `npm run test:integracao` com 0 failed e prints em 1440 e 390 px das telas novas em `design/canvas/equipe/implementado/`.

## Riscos conhecidos

- Sem design/canvas/equipe/APROVADO.md listando as 5 pranchetas a T-05.00 falha e a sprint fica bloqueada, nunca pergunta (D-27, D-34); a pasta ja tem o prototipo antigo, que nao conta
- CSP estrita: nada de script ou handler inline (CLAUDE.md)
- test/equipe.test.js confere ids do HTML; mudar a marcacao muda o teste junto (base/tela-equipe-e-menu.md)
- Validacao visual com playwright-cli em navegador visivel na homologacao (npm run dev)
