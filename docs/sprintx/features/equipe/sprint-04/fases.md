---
expx_schema: 1
expx_tool: sprintx
kind: fases
trabalho_id: equipe
sprint_id: sprint-04
atualizado_em: 2026-12-15
fases:
  - id: F-04.1
    titulo: Mecanismo de autorizacao
    status: nao_iniciado
    criterio_saida: A rota de teste da fase devolve 403 autorizacao_necessaria sem PIN e passa com o PIN de quem tem a permissao
    paralelizavel: false
    paralela_com: []
    tasks: [T-04.01, T-04.02]
  - id: F-04.2
    titulo: Acoes sensiveis
    status: nao_iniciado
    criterio_saida: "Cada acao sensivel tem caso sem permissao, com autorizacao e com permissao propria passando no banco de teste"
    paralelizavel: false
    paralela_com: []
    tasks: [T-04.03, T-04.04, T-04.12, T-04.05, T-04.06, T-04.07]
  - id: F-04.3
    titulo: Rastreio e caixa por operador
    status: nao_iniciado
    criterio_saida: Os registros criados com Equipe ligada tem ator gravado e com Equipe desligada tudo segue como hoje
    paralelizavel: false
    paralela_com: []
    tasks: [T-04.08, T-04.09, T-04.10, T-04.11]
---

# Fases — Sprint 04

```mermaid
%% Grafo de tasks — sprint-04 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_04_1["F-04.1 — Mecanismo de autorizacao"]
    T_04_01["T-04.01<br/>Validar quem autoriza"]
    T_04_02["T-04.02<br/>Porteiro com autorizacao na…"]
  end
  subgraph fase_04_2["F-04.2 — Acoes sensiveis"]
    T_04_03["T-04.03<br/>Cancelar pedido e item com…"]
    T_04_04["T-04.04<br/>Estornos do caixa e do…"]
    T_04_12["T-04.12<br/>Editar e cancelar titulo…"]
    T_04_05["T-04.05<br/>Sangria com autorizacao e…"]
    T_04_06["T-04.06<br/>Desconto acima do limite do…"]
    T_04_07["T-04.07<br/>A Prazo vencido e acima do…"]
  end
  subgraph fase_04_3["F-04.3 — Rastreio e caixa por operador"]
    T_04_08["T-04.08<br/>Quem fez em pedido venda e…"]
    T_04_09["T-04.09<br/>Caixa aberto e fechado por…"]
    T_04_10["T-04.10<br/>Total por operador no…"]
    T_04_11["T-04.11<br/>Equipe desligada igual a…"]
  end
  T_04_01 --> T_04_02
  T_04_02 --> T_04_03
  T_04_03 --> T_04_04
  T_04_04 --> T_04_12
  T_04_12 --> T_04_05
  T_04_05 --> T_04_06
  T_04_06 --> T_04_07
  T_04_07 --> T_04_08
  T_04_08 --> T_04_09
  T_04_09 --> T_04_10
  T_04_10 --> T_04_11

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_04_01,T_04_02,T_04_03,T_04_04,T_04_05,T_04_06,T_04_07,T_04_08,T_04_09,T_04_10,T_04_11,T_04_12 pendente
  class T_04_01,T_04_02,T_04_03,T_04_04,T_04_05,T_04_06,T_04_07,T_04_08,T_04_09,T_04_10,T_04_11,T_04_12 critico
```

> O paralelismo declarado aqui é definitivo: a execução nunca decide paralelismo sozinha.

---

## F-04.1 — Mecanismo de autorizacao

**Objetivo:** Validar o PIN de quem autoriza e entregar o autorizador às rotas.

**Tasks que a compõem:** T-04.01, T-04.02

**Critério de saída:** A rota de teste da fase devolve 403 autorizacao_necessaria sem PIN e passa com o PIN de quem tem a permissao

**Roda em paralelo com:** nenhuma

---

## F-04.2 — Acoes sensiveis

**Objetivo:** As seis ações da premissa usam o mecanismo e gravam quem pediu e quem autorizou.

**Tasks que a compõem:** T-04.03, T-04.04, T-04.12, T-04.05, T-04.06, T-04.07

**Critério de saída:** Cada acao sensivel tem caso sem permissao, com autorizacao e com permissao propria passando no banco de teste

**Roda em paralelo com:** nenhuma

---

## F-04.3 — Rastreio e caixa por operador

**Objetivo:** Pedido, venda, comanda e caixa guardam quem fez; o fechamento soma por operador.

**Tasks que a compõem:** T-04.08, T-04.09, T-04.10, T-04.11

**Critério de saída:** Os registros criados com Equipe ligada tem ator gravado e com Equipe desligada tudo segue como hoje

**Roda em paralelo com:** nenhuma
