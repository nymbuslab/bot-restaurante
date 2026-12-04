# Índice de oportunidades: rotas-servidor

> GENERATED pelo /reversa-refactor em 2026-11-29. Não editar à mão.

Alvo: `src/servidor.js` (3.663 linhas, 135 rotas). Políticas: `control_mode: autonomous`, `safety_net_policy: require-characterization`.

| # | ID | Verbo | Título | Confiança | Custo | Estado | Ordem |
|---|----|-------|--------|-----------|-------|--------|-------|
| 1 | [OPP-20261129-uqbt](../opportunities/OPP-20261129-uqbt-helper-de-transacao.md) | restructure | Helper único de transação | 🟢 | baixo | **applied** | 1º |
| 2 | [OPP-20261129-3k4x](../opportunities/OPP-20261129-3k4x-pipeline-de-lancamento.md) | restructure | Pipeline de lançamento com baixa de estoque | 🟢 | médio | **applied** | 2º |
| 3 | [OPP-20261129-fegu](../opportunities/OPP-20261129-fegu-porteiros-de-plano.md) | restructure | Porteiros de plano idênticos | 🟢 | baixo | **applied** | 3º |
| 4 | [OPP-20261129-syxy](../opportunities/OPP-20261129-syxy-via-da-cozinha.md) | restructure | Via da cozinha best-effort | 🟡 | baixo | proposed | 4º |
| 5 | [OPP-20261129-46o6](../opportunities/OPP-20261129-46o6-routers-por-dominio.md) | modularize | Routers por domínio | 🟡 | alto | proposed | 5º |
| 6 | [OPP-20261129-m3sr](../opportunities/OPP-20261129-m3sr-respostas-de-erro.md) | standardize | Respostas de erro por domínio | 🟡 | baixo | proposed | 6º |

## Fora do escopo de refatoração (mudam comportamento)

Vão para o `/reversa-debugger`, porque corrigir esses pontos altera respostas da API:

- Status divergentes no pipeline de estoque: o cardápio web responde 400 onde as outras rotas respondem 409, e a mesa responde 400 para a corrida de estoque (detalhe na OPP 2).
- DT-05: travas de caixa e mesa lidas fora da transação.
- DT-06: regras de PDV aplicadas só na tela, e rotas sem `exigeAssinatura`.
- DT-07: `/api/pedidos/:id/itens` não exige caixa aberto, `/api/comandas/:id/itens` exige.

## Transformações

- [OPP-20261129-uqbt](../transformations/OPP-20261129-uqbt/transformation.md): applied em 2026-11-29. 10 de 13 transações migradas (db.js, caixa.js x6, servidor.js x4). Unit 705/705, integração 113/113.
- [OPP-20261129-3k4x](../transformations/OPP-20261129-3k4x/transformation.md): applied em 2026-11-29. Novo src/lancamento.js (prepararRodada, gravarComBaixa) usado pelas 4 rotas. Unit 713/713, integração 119/119 antes e depois.
- [OPP-20261129-fegu](../transformations/OPP-20261129-fegu/transformation.md): applied em 2026-11-29. Novo src/porteiro-plano.js; guarda textual de sessao-revogacao.test.js ajustada ao lugar novo do catch (provada falhando sem ele). Unit 718/718, integração 119/119.

## Pendências abertas pela OPP 1

- Bug para o /reversa-debugger: as rotas de estoque (movimentos, mínimo, controle) ficam sem resposta quando o pool falha ao conectar.
- Nova oportunidade: migrar as 12 cópias restantes (mesas-db.js, pedidos.js, financeiro-db.js, store.js).


