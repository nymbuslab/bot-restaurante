---
expx_schema: 1
expx_tool: sprintx
kind: fechamento
trabalho_id: equipe
titulo: Equipe com usuarios papeis permissoes e PIN
tipo_trabalho: feature
fechado_em: 2026-12-17
modulo_afetado: [rotas, dominio, banco, front, testes, documentacao]
arquivos_alterados: [.env.test.example, CLAUDE.md, PROGRESSO.md, design/UI.md, design/canvas/equipe/implementado/, docs/arquitetura/arquitetura.md, docs/arquitetura/modelo-dados.md, docs/equipe.md, docs/lgpd/ropa.md, docs/planos-e-frete.md, docs/sprintx/features/equipe/00-BLOQUEIOS.md, docs/sprintx/features/equipe/00-DECISOES.md, docs/sprintx/features/equipe/FECHAMENTO.md, docs/sprintx/features/equipe/RELATORIO-TESTES.md, public/admin.html, public/app.js, public/contas-receber.js, public/equipe-papeis.js, public/equipe-permissoes.js, public/equipe-sessao.js, public/equipe.js, public/relatorio-caixa.js, public/style.css, scripts/semear-homologacao-equipe.js, scripts/test-integracao.js, src/auditoria-operacional.js, src/autorizacao.js, src/caixa.js, src/contas-receber.js, src/empresas.js, src/equipe-pin.js, src/equipe-rastro.js, src/equipe.js, src/mesas-db.js, src/pdv.js, src/pedidos.js, src/servidor.js, src/validacao.js, supabase/migrations/20261211120000_equipe.sql, test/autorizacao.test.js, test/caixa-por-operador.test.js, test/contas-vencidas-front.test.js, test/contas-vencidas.test.js, test/empresas-equipe-ligada.test.js, test/equipe-autorizacao-front.test.js, test/equipe-autorizadores.test.js, test/equipe-botoes-sensiveis.test.js, test/equipe-log-sem-segredo.test.js, test/equipe-menu.test.js, test/equipe-migracao.test.js, test/equipe-papeis-front.test.js, test/equipe-papeis.test.js, test/equipe-permissoes.test.js, test/equipe-pin.test.js, test/equipe-rastro-front.test.js, test/equipe-sessao.test.js, test/equipe-usuarios.test.js, test/equipe.test.js, test/integracao/ajuda/app.js, test/integracao/ajuda/equipe-loja.js, test/integracao/ajuda/equipe.js, test/integracao/ajuda/migracao-equipe.js, test/integracao/contas-vencidas-config.test.js, test/integracao/contas-vencidas.test.js, test/integracao/empresas-equipe-ligada.test.js, test/integracao/equipe-a-prazo.test.js, test/integracao/equipe-autorizar.test.js, test/integracao/equipe-caixa-operador.test.js, test/integracao/equipe-cancelar.test.js, test/integracao/equipe-comanda-permissoes.test.js, test/integracao/equipe-correcoes-percurso.test.js, test/integracao/equipe-criado-por.test.js, test/integracao/equipe-desconto.test.js, test/integracao/equipe-desligada.test.js, test/integracao/equipe-estornos.test.js, test/integracao/equipe-fechamento-operador.test.js, test/integracao/equipe-harness.test.js, test/integracao/equipe-identidade.test.js, test/integracao/equipe-identificar.test.js, test/integracao/equipe-isolamento.test.js, test/integracao/equipe-ligar.test.js, test/integracao/equipe-log-sem-segredo.test.js, test/integracao/equipe-logout.test.js, test/integracao/equipe-papeis-editar.test.js, test/integracao/equipe-papeis.test.js, test/integracao/equipe-pin.test.js, test/integracao/equipe-porteiro-autorizacao.test.js, test/integracao/equipe-porteiro.test.js, test/integracao/equipe-rotas-identificar.test.js, test/integracao/equipe-rotas-ligar.test.js, test/integracao/equipe-rotas-papeis.test.js, test/integracao/equipe-rotas-permissao.test.js, test/integracao/equipe-rotas-recuperar.test.js, test/integracao/equipe-rotas-usuarios.test.js, test/integracao/equipe-sangria.test.js, test/integracao/equipe-schema.test.js, test/integracao/equipe-sessao.test.js, test/integracao/equipe-titulos-autorizacao.test.js, test/integracao/equipe-usuarios-remover.test.js, test/integracao/equipe-usuarios.test.js, test/permissoes-rotas.test.js, test/runner-integracao-filtro.test.js, test/semear-homologacao-equipe.test.js]
palavras_chave: [equipe, permissoes, papeis, pin, autorizacao, sessao, rastreio, caixa]
resumo: o dono liga a Equipe e cada pessoa entra com nome e PIN, com permissao por papel, autorizacao na hora e o nome gravado em pedidos e caixa
decisao_principal: D-03 e D-18 sessao da pessoa no servidor (teto de 12h, revogacao imediata), independente do JWT do e-mail da loja
risco_residual: migracao nao aplicada em producao
testes_adicionados: 276
---

# Fechamento — equipe

> Registro do que este trabalho entregou, em que módulo e em que arquivos. É o que torna a
> feature encontrável depois: por arquivo, por módulo e por palavra-chave.
> Os três campos de indexação são cópia fiel do `ORQUESTRADOR.md` no momento do fechamento.

## O que foi entregue

O dono liga a Equipe quando quiser. O login continua pelo e-mail da loja e, logo depois, cada
pessoa se identifica com nome e PIN de 6 dígitos. Os papéis (Admin, Supervisor, Atendente, Garçom
e os que o dono criar) definem o que cada um vê e faz, as ações sensíveis pedem o PIN de quem pode
autorizar, e pedidos, comandas e caixa gravam quem fez e quem autorizou, com o total por pessoa no
fechamento. Desligada, o painel funciona como antes.

## Decisão principal

D-03 e D-18: a pessoa identificada vive numa sessão do servidor (cookie `equipe`, token só em hash,
teto de 12 horas, revogação imediata), separada do JWT do e-mail da loja. Isso deixa o login da conta intacto e permite
trocar de pessoa no mesmo aparelho sem sair da loja.

## Risco residual

- A migração `20261211120000_equipe.sql` não foi aplicada em produção; o deploy precisa de plano
  próprio.
- B-01 resolvido em 2026-12-17 (D-47): o total por pessoa no fechamento é líquido, e o cancelamento desconta de quem recebeu a venda.
- Os problemas P-03 a P-08 do percurso foram corrigidos em 2026-12-17, com testes (seção 5 do `RELATORIO-TESTES.md`).

## Onde isto mexeu

- **Módulos:** rotas, dominio, banco, front, testes, documentacao
- **Arquivos:** os 99 de `arquivos_alterados`, sem repetição
- **Testes adicionados:** 256 casos nos arquivos de teste da feature (unitários e de integração)
