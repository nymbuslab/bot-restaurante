# Estoque e custos

Este diretório é o índice da evolução que reúne **Compras**, **Insumos**, **Estoque** e
**Ficha técnica**. Ele existe para que a mudança seja feita sem misturar descoberta,
estabilização e implementação em um sistema que já atende clientes reais.

## Estado atual

- O estoque de produtos está em produção e continua funcionando como hoje.
- As fundações inertes de Insumos (fases 0 a 2) existem, mas ainda não alteram saldo em vendas.
- O cadastro e o protótipo antigos de Insumos não estão autorizados para implementação.
- A nova direção aprovada começa por Compras, que dará entrada em produtos e insumos e formará
  o custo de aquisição.
- A versão original de Gestão de equipe, PIN, dispositivos, permissões e Atividades foi
  implementada e homologada antes de Compras, mas removida em 20/11/2026 antes de liberação
  comercial. A nova [Equipe](../equipe.md), com pessoas, papéis, PIN e autorização por ação,
  foi implementada em trabalho próprio e publicada na v192 de 17/12/2026. Compras segue
  como próximo marco deste programa.
- O [dashboard de lucratividade](../dashboard-lucratividade.md), publicado na v196,
  fotografa o custo privado do catálogo por item na venda, preserva o histórico e expõe
  indicadores com permissão específica. A ficha técnica, custos de ingredientes e baixa de
  insumos seguem o planejamento de Compras e Custos.
- O P0-A, as decisões P1 e o planejamento SprintX estão concluídos: base técnica, 31 decisões
  consolidadas, 8 sprints, 28 tasks, orquestrador e auditoria com `VEREDITO: SIM`.
- Os protótipos desktop/mobile de Gestão de equipe e Compras/Financeiro foram aprovados pelo dono.
- Sprints 01, 02 e 03 concluídas no ciclo original: harness/contratos, autorização e ciclo de equipe.
  Validação daquele ciclo: CI 754/754, integração 92/92, sintaxe 183 arquivos e navegador desktop/mobile.
- O P0-B de backup/restauração foi resolvido em 2026-09-16 (`00-BLOQUEIOS.md`); migrations novas e
  ativação em produção não dependem mais dele.
- Sprint 04 (registro-ponte, fornecedores e financeiro-base) concluída em 2026-09-16: 4/4 tasks,
  CI 784/784, integração 124/124. As migrations já foram aplicadas em produção (tabelas aditivas,
  hardening RLS padrão, ainda vazias e sem UI) — fundação pronta para a Sprint 05 (Compras).

## Ordem obrigatória

1. [Auditoria e baseline](00-AUDITORIA-BASELINE.md).
2. [Plano de estabilização P0/P1](01-PLANO-DE-ESTABILIZACAO.md).
3. [Decisões P1 aprovadas e gate operacional ainda aberto](02-DECISOES-PENDENTES.md).
4. [Checklist de rollout e rollback](03-CHECKLIST-ROLLOUT-E-ROLLBACK.md).
5. [Planejamento SprintX e ordem de execução](ORQUESTRADOR.md).
6. [Protótipos aprovados de Compras/Financeiro](prototipos/compras-financeiro.md). (O protótipo de
   Gestão de equipe existiu e foi aprovado, mas o arquivo saiu do repositório junto com a remoção
   da feature em 2026-11-20.)
7. Sprint 01: capacidade e contratos de teste.
8. ~~Gestão de equipe, PIN, dispositivos, permissões e Atividades.~~ **Superada**: removida em
   2026-11-20 antes de qualquer liberação comercial. A nova Equipe foi entregue em trabalho próprio em dezembro; ver `PROGRESSO.md` e [Equipe](../equipe.md).
9. Registro-ponte, fornecedores e contas financeiras.
10. Compras, estoque, custo médio e financeiro de fornecedores.
11. Validação em ambiente de teste e implantação controlada.
12. Só depois, Insumos, ficha técnica e baixa por ingredientes em entrega própria.

## Documentos relacionados

- [Decisões históricas de Insumos](../sprintx/features/insumos/00-DECISOES.md).
- [Bloqueios atuais de Insumos](../sprintx/features/insumos/00-BLOQUEIOS.md).
- [Modelo de dados atual](../arquitetura/modelo-dados.md).
- [Registro histórico de custos e dashboard de lucratividade](../dashboard-lucratividade.md).
- [Controle de estoque atual](../planos-e-frete.md#4%C2%BA-benef%C3%ADcio-do-completo--controle-de-estoque-com-hist%C3%B3rico).
- [Roadmap geral](../../ROADMAP.md).
- [Progresso operacional](../../PROGRESSO.md).

## Regra de manutenção

Uma etapa só avança quando seu critério de saída estiver registrado como concluído no
`PROGRESSO.md`. Decisão revertida não é apagada: recebe estado **superada** e aponta para a nova
decisão. Código, migration e ativação em produção são etapas separadas.
