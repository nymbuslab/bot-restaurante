---
expx_schema: 1
expx_tool: sprintx
kind: sprint
trabalho_id: equipe
sprint_id: sprint-02
titulo: Dominio da Equipe
status: nao_iniciado
criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed e npm run test:integracao com 0 failed"
fases: [F-02.1, F-02.2]
riscos: [Transacao so por db.comTransacao; test/transacao-unica reprova BEGIN a mao (CLAUDE.md), "PIN e nome do funcionario nao podem ir para log (L-07 de docs/stack/LACUNAS.md, D-20)", ator_id e text em auditoria_operacional e uuid em Contas a Receber; o id do usuario precisa caber nos dois (base/auditoria-e-rastreio.md)]
atualizado_em: 2026-12-11
---

# Sprint 02 — Domínio da Equipe

## Objetivo

Entregar as regras e a persistência da Equipe em módulos de domínio, sem rota: catálogo de permissões, PIN de 6 dígitos com bloqueio, papéis, usuários, sessão da pessoa com teto de 12 horas, ligar e desligar, e a regra de conta vencida.

## Fases

| Fase | Título | Roda em paralelo com |
|---|---|---|
| F-02.1 | Regras puras e conta vencida | nenhuma |
| F-02.2 | Persistencia da Equipe | nenhuma |

Detalhe de cada fase em `fases.md`; tasks em `tasks.md`.

## Critério de saída

`npm run check` sem erro, `npm run test:ci` com 0 failed e `npm run test:integracao` com 0 failed.

## Riscos conhecidos

- Transacao so por db.comTransacao; test/transacao-unica reprova BEGIN a mao (CLAUDE.md)
- PIN e nome do funcionario nao podem ir para log (L-07 de docs/stack/LACUNAS.md, D-20)
- ator_id e text em auditoria_operacional e uuid em Contas a Receber; o id do usuario precisa caber nos dois (base/auditoria-e-rastreio.md)
