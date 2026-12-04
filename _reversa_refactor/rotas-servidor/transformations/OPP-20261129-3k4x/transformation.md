---
schema_version: 1
id: OPP-20261129-3k4x
verb: restructure
state: applied
safety_net:
  kind: characterization
  green_before: true
  green_after: true
preservation:
  method: tests
  evidence:
    - safety-net/integracao-antes.txt
    - safety-net/integracao-depois.txt
    - safety-net/unit-depois.txt
change_set:
  - chg: CHG-001
    file: test/integracao/lancamento-status.test.js
    purpose: Caracterização HTTP das respostas que hoje divergem entre as portas de lançamento (6 casos)
  - chg: CHG-002
    file: src/lancamento.js, test/lancamento.test.js
    purpose: prepararRodada e gravarComBaixa, com 8 testes unitários
  - chg: CHG-003
    file: src/servidor.js
    purpose: Cardápio web, PDV (exceto Balcão), acrescentarItensPedido e rodada de mesa passam a usar os helpers
approval:
  by: user
  at: 2026-11-29T00:00:00Z
reversible_via: [CHG-003.diff, CHG-002.diff, CHG-001.diff]
---

## O que foi feito

Refatorações Fowler: **Extract Function** + **Move Function** para o novo `src/lancamento.js`.

1. **CHG-001** `test/integracao/lancamento-status.test.js` fixa como cada rota responde hoje:
   - cardápio web com estoque insuficiente → 400;
   - mesa com estoque insuficiente → 409;
   - mesa e PDV acima do teto de 99 → 400;
   - PDV com item fora do cardápio → 400;
   - caminho feliz da mesa baixando o estoque.

   Rodou **119/119 verde no código ANTIGO** ([integracao-antes.txt](safety-net/integracao-antes.txt)).
2. **CHG-002** `prepararRodada(cardapio, itens)` (recálculo + teto 400 + estoque 409) e `gravarComBaixa(dir, itens, gravar)` (baixa + gravar + amarrar em `db.comTransacao`, e `sincronizarCardapio` depois do COMMIT). 8 testes unitários: ordem exata dos passos, corrida ESTOQUE relançada sem gravar nem sincronizar, erro ao gravar desfazendo tudo, e o teto conferido antes do estoque.
3. **CHG-003** As quatro rotas passam a usar os helpers. O cardápio web usa só `gravarComBaixa`, porque o recálculo dele é outra função, com outro status. O catch de cada rota continua decidindo o status do ESTOQUE (409, e 400 na mesa).

## Prova

- `npm run test:integracao`: 119/119 antes e **119/119 depois** ([integracao-depois.txt](safety-net/integracao-depois.txt)).
- `npm test` e `npm run test:ci`: 713/713. `npm run check`: 184 arquivos OK.

## Diferenças observáveis conhecidas

Nenhuma. A ordem das validações, as mensagens e os status ficaram iguais.

## Fora do escopo (registrado)

- `caixa.venderLocal` (Balcão): a baixa fica dentro de uma transação maior, que trava o caixa e lança os movimentos.
- Igualar os 400/409 entre as rotas é mudança de comportamento (`/reversa-debugger`).
