---
expx_schema: 1
expx_tool: sprintx
kind: fases
trabalho_id: equipe
sprint_id: sprint-02
atualizado_em: 2026-12-11
fases:
  - id: F-02.1
    titulo: Regras puras e conta vencida
    status: nao_iniciado
    criterio_saida: Os cinco testes unitarios e as duas baterias de integracao da fase passam
    paralelizavel: false
    paralela_com: []
    tasks: [T-02.01, T-02.02, T-02.03, T-02.04, T-02.05]
  - id: F-02.2
    titulo: Persistencia da Equipe
    status: nao_iniciado
    criterio_saida: As baterias de integracao da fase passam e nenhuma operacao de uma empresa le ou altera linha de outra
    paralelizavel: false
    paralela_com: []
    tasks: [T-02.06, T-02.07, T-02.08, T-02.09, T-02.10, T-02.11, T-02.12]
---

# Fases — Sprint 02

```mermaid
%% Grafo de tasks — sprint-02 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_02_1["F-02.1 — Regras puras e conta vencida"]
    T_02_01["T-02.01<br/>Catalogo de permissoes e…"]
    T_02_02["T-02.02<br/>PIN de 6 digitos na logica…"]
    T_02_03["T-02.03<br/>Regras de autorizacao na…"]
    T_02_04["T-02.04<br/>Regra do bloqueio de PIN"]
    T_02_05["T-02.05<br/>Conta vencida no Contas a…"]
  end
  subgraph fase_02_2["F-02.2 — Persistencia da Equipe"]
    T_02_06["T-02.06<br/>Papeis semear e listar"]
    T_02_07["T-02.07<br/>Papeis criar editar e…"]
    T_02_08["T-02.08<br/>Usuarios criar e editar com…"]
    T_02_09["T-02.09<br/>Usuarios desativar excluir…"]
    T_02_10["T-02.10<br/>Identificar por PIN com…"]
    T_02_11["T-02.11<br/>Resolver e encerrar a…"]
    T_02_12["T-02.12<br/>Ligar desligar e desbloquear"]
  end
  T_02_01 --> T_02_03
  T_02_01 --> T_02_06
  T_02_06 --> T_02_07
  T_02_07 --> T_02_08
  T_02_08 --> T_02_09
  T_02_09 --> T_02_10
  T_02_04 --> T_02_10
  T_02_10 --> T_02_11
  T_02_11 --> T_02_12

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_02_01,T_02_02,T_02_03,T_02_04,T_02_05,T_02_06,T_02_07,T_02_08,T_02_09,T_02_10,T_02_11,T_02_12 pendente
  class T_02_01,T_02_06,T_02_07,T_02_08,T_02_09,T_02_10,T_02_11,T_02_12 critico
```

> O paralelismo declarado aqui é definitivo: a execução nunca decide paralelismo sozinha.

---

## F-02.1 — Regras puras e conta vencida

**Objetivo:** Catálogo, PIN, autorização, bloqueio e conta vencida, cada um num arquivo próprio.

**Tasks que a compõem:** T-02.01, T-02.02, T-02.03, T-02.04, T-02.05

**Critério de saída:** Os cinco testes unitarios e as duas baterias de integracao da fase passam

**Roda em paralelo com:** nenhuma

---

## F-02.2 — Persistencia da Equipe

**Objetivo:** Papéis, usuários, sessão e ligar ou desligar gravados no banco, presos à empresa.

**Tasks que a compõem:** T-02.06, T-02.07, T-02.08, T-02.09, T-02.10, T-02.11, T-02.12

**Critério de saída:** As baterias de integracao da fase passam e nenhuma operacao de uma empresa le ou altera linha de outra

**Roda em paralelo com:** nenhuma
