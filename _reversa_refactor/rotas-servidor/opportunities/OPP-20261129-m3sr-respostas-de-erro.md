---
schema_version: 1
id: OPP-20261129-m3sr
display_number: 6
context: rotas-servidor
verb: standardize
title: Respostas de erro por domínio duplicadas (fornecedores e financeiro)
target:
  files: [src/servidor.js]
  symbol: statusErroFornecedores, responderErroFornecedores, statusErroFinanceiro, responderErroFinanceiro
smell: Par de funções repetido por domínio, além de 34 cópias de `res.status(400).json({ erro: e.message || "..." })`
roi:
  confidence: yellow
  impact: Baixo. Melhora a leitura, não afeta hotpath.
  cost: low
  est_return: Um mapa de código para status por domínio e um `responderErro(res, erro, mapa)`, sem mudar nenhuma mensagem.
state: proposed
traceability:
  soul: []
  specs:
    - _reversa_sdd/fornecedores-e-financeiro/design.md
---

## Antes observado

`statusErroFornecedores` / `responderErroFornecedores` (~linhas 2239 e 2246) e `statusErroFinanceiro` / `responderErroFinanceiro` (~2366 e 2373) seguem o mesmo molde.

## Transformação proposta

Unificar só esse par. As 34 cópias do `catch` genérico ficam para quando a OPP 5 separar os routers, porque lá cada router pode ter o próprio tratador de erro.

## Preservação

- Rede: `test/integracao/fornecedores.test.js`, `financeiro.test.js`, `financeiro-contas.test.js`.
- Atacar por último: é padronização, retorno baixo.
