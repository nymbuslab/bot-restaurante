---
expx_schema: 1
expx_tool: sprintx
kind: sprint
trabalho_id: equipe
sprint_id: sprint-03
titulo: Servidor identidade e permissoes
status: nao_iniciado
criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed e npm run test:integracao com 0 failed, incluindo equipe-isolamento"
fases: [F-03.1, F-03.2]
riscos: ["O agente de impressao usa exigeAuth com o JWT do dono e nao pode passar a exigir pessoa (D-04, base/autenticacao-e-ator.md)", Rotas de comandas com porteiro nunca rodaram com ator nao dono; risco residual do trabalho comandas-abertas-mesas (D-22), "Logout continua local; trocar usuario nao pode derrubar a sessao do e-mail (CLAUDE.md, docs/gotchas.md)", "Limitador novo precisa usar limitador() com Fly-Client-IP (D-19, CLAUDE.md)"]
atualizado_em: 2026-12-11
---

# Sprint 03 — Servidor: identidade e permissões

## Objetivo

Ligar o domínio ao servidor: o `exigeAuth` passa a saber quem é a pessoa, o `exigePermissao` respeita o papel, as rotas usam o catálogo novo, e a Equipe ganha suas próprias rotas, com teste de vazamento entre empresas.

## Fases

| Fase | Título | Roda em paralelo com |
|---|---|---|
| F-03.1 | Identidade e porteiro | nenhuma |
| F-03.2 | Rotas da Equipe | nenhuma |

Detalhe de cada fase em `fases.md`; tasks em `tasks.md`.

## Critério de saída

`npm run check` sem erro, `npm run test:ci` com 0 failed e `npm run test:integracao` com 0 failed, incluindo `equipe-isolamento.test.js`.

## Riscos conhecidos

- O agente de impressao usa exigeAuth com o JWT do dono e nao pode passar a exigir pessoa (D-04, base/autenticacao-e-ator.md)
- Rotas de comandas com porteiro nunca rodaram com ator nao dono; risco residual do trabalho comandas-abertas-mesas (D-22)
- Logout continua local; trocar usuario nao pode derrubar a sessao do e-mail (CLAUDE.md, docs/gotchas.md)
- Limitador novo precisa usar limitador() com Fly-Client-IP (D-19, CLAUDE.md)
