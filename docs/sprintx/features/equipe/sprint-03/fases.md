---
expx_schema: 1
expx_tool: sprintx
kind: fases
trabalho_id: equipe
sprint_id: sprint-03
atualizado_em: 2026-12-15
fases:
  - id: F-03.1
    titulo: Identidade e porteiro
    status: nao_iniciado
    criterio_saida: Com Equipe desligada as baterias existentes passam sem mudanca e com Equipe ligada o 428 e o 403 aparecem nos casos previstos
    paralelizavel: false
    paralela_com: []
    tasks: [T-03.01, T-03.02, T-03.03, T-03.04]
  - id: F-03.2
    titulo: Rotas da Equipe
    status: nao_iniciado
    criterio_saida: Todas as rotas /api/equipe respondem pelos testes de integracao e nenhuma deixa uma empresa ver ou alterar dado de outra
    paralelizavel: false
    paralela_com: []
    tasks: [T-03.05, T-03.11, T-03.06, T-03.07, T-03.08, T-03.09, T-03.10]
---

# Fases — Sprint 03

```mermaid
%% Grafo de tasks — sprint-03 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_03_1["F-03.1 — Identidade e porteiro"]
    T_03_01["T-03.01<br/>Empresa expoe se a Equipe…"]
    T_03_02["T-03.02<br/>exigeAuth le a pessoa…"]
    T_03_03["T-03.03<br/>exigePermissao segue o papel"]
    T_03_04["T-03.04<br/>Rotas usam o catalogo novo"]
  end
  subgraph fase_03_2["F-03.2 — Rotas da Equipe"]
    T_03_05["T-03.05<br/>Rotas de identificar e…"]
    T_03_11["T-03.11<br/>Sair encerra a pessoa"]
    T_03_06["T-03.06<br/>Rotas de usuarios"]
    T_03_07["T-03.07<br/>Rotas de papeis"]
    T_03_08["T-03.08<br/>Rotas de estado ligar e…"]
    T_03_09["T-03.09<br/>Esqueci meu PIN"]
    T_03_10["T-03.10<br/>Vazamento entre empresas na…"]
  end
  T_03_01 --> T_03_02
  T_03_02 --> T_03_03
  T_03_03 --> T_03_04
  T_03_04 --> T_03_05
  T_03_05 --> T_03_11
  T_03_11 --> T_03_06
  T_03_06 --> T_03_07
  T_03_07 --> T_03_08
  T_03_08 --> T_03_09
  T_03_08 --> T_03_10

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_03_01,T_03_02,T_03_03,T_03_04,T_03_05,T_03_06,T_03_07,T_03_08,T_03_09,T_03_10,T_03_11 pendente
  class T_03_01,T_03_02,T_03_03,T_03_04,T_03_05,T_03_06,T_03_07,T_03_08,T_03_09,T_03_11 critico
```

> O paralelismo declarado aqui é definitivo: a execução nunca decide paralelismo sozinha.

---

## F-03.1 — Identidade e porteiro

**Objetivo:** A pessoa identificada vira `req.ator` e o porteiro segue o papel e o catálogo.

**Tasks que a compõem:** T-03.01, T-03.02, T-03.03, T-03.04

**Critério de saída:** Com Equipe desligada as baterias existentes passam sem mudanca e com Equipe ligada o 428 e o 403 aparecem nos casos previstos

**Roda em paralelo com:** nenhuma

---

## F-03.2 — Rotas da Equipe

**Objetivo:** Rotas para identificar, trocar, administrar usuários e papéis, ligar e desligar e recuperar o PIN.

**Tasks que a compõem:** T-03.05, T-03.11, T-03.06, T-03.07, T-03.08, T-03.09, T-03.10

**Critério de saída:** Todas as rotas /api/equipe respondem pelos testes de integracao e nenhuma deixa uma empresa ver ou alterar dado de outra

**Roda em paralelo com:** nenhuma
