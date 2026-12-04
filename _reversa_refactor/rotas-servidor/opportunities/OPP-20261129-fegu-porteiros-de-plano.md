---
schema_version: 1
id: OPP-20261129-fegu
display_number: 3
context: rotas-servidor
verb: restructure
title: Porteiros de plano exigeCaixa / exigePdv / exigeImpressao idênticos
target:
  files: [src/servidor.js]
  symbol: exigeCaixa, exigePdv, exigeImpressao
smell: Três funções iguais que só trocam o predicado e o rótulo do log (DT-08)
roi:
  confidence: green
  impact: 66 chamadas dependem dessas três funções. Hoje uma mudança na mensagem de erro ou no tratamento de falha precisa ser feita três vezes.
  cost: low
  est_return: Uma fábrica `porteiroDePlano(predicado, rotulo)` gera as três funções, e as 66 chamadas ficam como estão.
state: applied
traceability:
  soul: []
  specs:
    - _reversa_sdd/assinatura-e-planos/design.md
    - _reversa_sdd/permissions.md
    - _reversa_sdd/architecture.md#DT-08
---

## Antes observado

`exigeCaixa` (~linha 2780), `exigeImpressao` (~2970) e `exigePdv` (~2982) têm corpo idêntico: `empresas.buscarPorSlug` → `empresas.temX(emp)` → 403 "Recurso do Plano Completo." ou 500 "Falha ao verificar o seu plano. Tente de novo." com `console.error("<nome>:", ...)`.

## Transformação proposta

```js
function porteiroDePlano(predicado, rotulo) {
  return async function (req, res) { /* mesmo corpo, com predicado e rotulo */ };
}
const exigeCaixa = porteiroDePlano(empresas.temCaixa, "exigeCaixa");
```

Manter os três nomes, porque o comentário de `exigeImpressao` explica por que ele existe separado de `temPdv`. `bloqueiaMesaSeVencido` fica fora: a semântica dele é invertida e documentada.

## Preservação

- Mesmas mensagens, mesmos status, mesmo texto de log.
- Rede: `test/planos.test.js` cobre os predicados; as rotas são cobertas pela integração (`pdv`, `caixa`, `mesas`). Caracterização nova: chamar cada porteiro com empresa liberada, barrada e com `buscarPorSlug` lançando.
- Atenção: as funções são `async function` declaradas e içadas (hoisting). Trocar por `const` exige que a definição fique acima da primeira rota que as usa no tempo de execução. Como as rotas só chamam o porteiro dentro do handler, isso funciona, mas convém definir no topo.
