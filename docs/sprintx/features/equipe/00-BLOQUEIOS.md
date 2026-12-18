---
expx_schema: 1
expx_tool: sprintx
kind: bloqueios
trabalho_id: equipe
atualizado_em: 2026-12-17
bloqueios:
  - id: B-01
    task: T-06.04
    tipo: decisao_do_dono
    bloqueante: false
    status: resolvido
    resolvido_em: 2026-12-17
    resolucao: D-47
    resumo: total por pessoa no fechamento do caixa soma bruto ou liquido de cancelamentos
---

# Bloqueios

> Criado vazio na F1 e preenchido na execução (F6). Um bloqueio nunca vira pergunta ao usuário: registre aqui, marque a task `bloqueada` e siga para a próxima paralelizável.

## B-01 Total por pessoa: bruto ou líquido (resolvido em 2026-12-17, D-47)

- **Onde apareceu:** percurso da T-06.04, em 2026-12-17. Carla recebeu duas vendas de R$ 3,00 e
  cancelou uma delas com autorização do Bruno. O relatório de fechamento mostra "RECEBIDO POR
  PESSOA Carla R$ 6,00", enquanto o total de vendas é R$ 3,00. O cancelamento de R$ 3,00 aparece
  na seção CANCELAMENTOS/ESTORNOS, logo acima.
- **Por que é dúvida e não defeito:** a T-04.10 pedia "somar recebimentos e movimentos por operador"; o código
  (`porOperador` em `src/caixa.js`) soma os movimentos `recebimento` e `recebimento_conta` pelo
  ator. O número bate com o rótulo "recebido", mas a soma das pessoas não bate com o total de
  vendas quando há cancelamento, e nenhuma decisão fixou se o fechamento por pessoa é bruto ou
  líquido, nem de quem desconta o cancelamento (quem lançou a venda ou quem cancelou).
- **Para o dono decidir:** (a) manter bruto e mudar o rótulo para deixar claro; (b) líquido,
  descontando da pessoa que recebeu; (c) líquido, descontando de quem cancelou.
- **Efeito enquanto aberto:** nenhum na conferência do caixa, que continua pelo total geral.
- **Resolução (2026-12-17):** o dono escolheu (b). `porOperador` (`src/caixa.js`) desconta cada
  cancelamento ou estorno de quem recebeu a venda, casando pelo pedido (ou pela baixa da conta) e
  pela forma. Testes em `test/caixa-por-operador.test.js` e
  `test/integracao/equipe-correcoes-percurso.test.js`; no navegador, Ana R$ 3,00 com total de
  vendas R$ 3,00 depois de um cancelamento.
