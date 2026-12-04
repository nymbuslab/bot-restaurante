---
schema_version: 1
id: OPP-20261129-fegu
verb: restructure
state: applied
safety_net:
  kind: characterization
  green_before: true
  green_after: true
preservation:
  method: tests
  evidence:
    - safety-net/integracao-depois.txt
    - safety-net/unit-depois.txt
change_set:
  - chg: CHG-001
    file: src/porteiro-plano.js, test/porteiro-plano.test.js
    purpose: Fábrica porteiroDePlano(predicado, rotulo) e 5 testes de comportamento (true, 403, 500 com log, dublê tardio, predicado certo por porteiro)
  - chg: CHG-002
    file: src/servidor.js
    purpose: exigeCaixa, exigeImpressao e exigePdv viram const geradas pela fábrica (mesmos nomes, 66 chamadas intactas)
  - chg: CHG-003
    file: test/sessao-revogacao.test.js
    purpose: A guarda textual "o gate captura a falha de banco" passa a conferir o lugar novo do catch
approval:
  by: user
  at: 2026-11-29T00:00:00Z
reversible_via: [CHG-003.diff, CHG-002.diff, CHG-001.diff]
---

## O que foi feito

Refatorações Fowler: **Parameterize Function** + **Move Function** para `src/porteiro-plano.js`.

- Antes de mexer, a comparação mecânica (`diff` dos três corpos, normalizando o nome) deu vazio: as três funções eram idênticas byte a byte.
- O predicado vai pelo nome e é lido em `empresas` na hora da chamada, como antes. O teste "dublê trocado depois de criar o porteiro vale" prova isso.

## Teste existente ajustado (CHG-003)

`test/sessao-revogacao.test.js` › "os gates de plano nao deixam a requisicao sem resposta" lia o texto do `servidor.js` procurando `async function exigePdv` e `async function exigeCaixa` com um `catch` dentro, e quebrou porque o código mudou de lugar. A garantia foi mantida, e ficou mais ampla, porque agora inclui o `exigeImpressao`. O teste ajustado confere três coisas:

- as três funções saem de `porteiroDePlano`;
- `porteiroDePlano` tem `catch`;
- `bloqueiaMesaSeVencido` continua com o seu.

**Prova de que não foi afrouxado:** com o `catch` da fábrica trocado por `finally` de propósito, o teste falhou (9 pass / 1 fail). O arquivo foi restaurado em seguida.

## Prova

- `npm test` e `npm run test:ci`: **718/718** ([unit-depois.txt](safety-net/unit-depois.txt)).
- `npm run test:integracao`: **119/119** ([integracao-depois.txt](safety-net/integracao-depois.txt)), com o 403 de loja do Essencial em PDV, mesas, comandas, estoque, caixa e impressão.
- A linha de base da integração para esta OPP é a rodada final da OPP 2 (119/119), feita sobre o mesmo código anterior a esta mudança.

## Diferenças observáveis conhecidas

Nenhuma. As mensagens, os status e o texto do log são os mesmos.
