---
expx_schema: 1
expx_tool: sprintx
kind: sprint
trabalho_id: equipe
sprint_id: sprint-05
titulo: Telas da Equipe
status: concluida
criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed, npm run test:integracao com 0 failed e prints em 1440 e 390 px das telas novas salvos em design/canvas/equipe/implementado/"
fases: [F-05.1, F-05.2]
riscos: ["Sem design/canvas/equipe/APROVADO.md listando as 5 pranchetas a T-05.00 falha e a sprint fica bloqueada, nunca pergunta (D-27, D-34); a pasta ja tem o prototipo antigo, que nao conta", "CSP estrita: nada de script ou handler inline (CLAUDE.md)", test/equipe.test.js confere ids do HTML; mudar a marcacao muda o teste junto (base/tela-equipe-e-menu.md), Validacao visual com playwright-cli em navegador visivel na homologacao (npm run dev)]
atualizado_em: 2026-12-17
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

## Portão de fechamento (2026-12-17)

Árvore conferida antes da suíte: fora do escopo da feature só `design/canvas/dashboard-nymbus/`, `docs/dashboard-lucratividade.md` e `pdv.yaml`, parados e fora de qualquer suíte.

```
npm run check            OK: 299 arquivos sem erro de sintaxe.
npm run test:ci          tests 1002 · pass 1002 · fail 0
npm run test:integracao  tests 304 · pass 304 · fail 0 · duration_ms 1218299
```

Prints em `design/canvas/equipe/implementado/`, 1440 e 390 px: identificacao, rodape-menu, autorizacao, pessoas, papeis-permissoes e dias-vencido.

Divergências do plano, registradas nas notas das tasks:

- Arquivos fora dos declarados: `src/servidor.js` (401 da recuperação com `codigo: senha_incorreta`), `src/pedidos.js` (`mapRow` exportado, rastro de cancelamento), `src/equipe-rastro.js` e a migração da Equipe (coluna `pedidos.cancelado_em`, migração ainda não aplicada em produção), `public/equipe-sessao.js` (textoRastro), `test/permissoes-rotas.test.js`, ajudas e testes de integração da Equipe.
- O total "Vencidas" do Receber segue contando todo atraso; o rótulo "Vencidas, mais de N dias" da prancheta não foi aplicado (pede mudança no resumo do servidor).
- "Quem autoriza" lista também quem não tem a permissão (o servidor recusa); coluna "Último acesso" da prancheta omitida; papel da pessoa não aparece no modal de identificação.
- Homologação na porta 3002: a 3001 estava ocupada por um painel antigo que esta sessão não iniciou.
