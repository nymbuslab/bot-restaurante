---
expx_schema: 1
expx_tool: sprintx
kind: fases
trabalho_id: equipe
sprint_id: sprint-05
atualizado_em: 2026-12-17
fases:
  - id: F-05.1
    titulo: Identificacao e autorizacao no painel
    status: concluida
    criterio_saida: "Com Equipe ligada o painel pede identificacao, mostra so as abas permitidas e reenvia a acao autorizada"
    paralelizavel: false
    paralela_com: []
    tasks: [T-05.00, T-05.01, T-05.02, T-05.03, T-05.11]
  - id: F-05.2
    titulo: Tela Equipe e rastro visivel
    status: concluida
    criterio_saida: Os dados da tela Equipe sobrevivem a recarga e o rastro aparece no pedido e no fechamento
    paralelizavel: false
    paralela_com: []
    tasks: [T-05.04, T-05.05, T-05.06, T-05.07, T-05.08, T-05.09, T-05.10]
---

# Fases — Sprint 05

```mermaid
%% Grafo de tasks — sprint-05 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_05_1["F-05.1 — Identificacao e autorizacao no painel"]
    T_05_00["T-05.00<br/>Semente da homologacao e…"]
    T_05_01["T-05.01<br/>Modal de identificacao"]
    T_05_02["T-05.02<br/>Rodape do menu e abas…"]
    T_05_03["T-05.03<br/>Modal de autorizacao"]
    T_05_11["T-05.11<br/>Botoes sensiveis seguem a…"]
  end
  subgraph fase_05_2["F-05.2 — Tela Equipe e rastro visivel"]
    T_05_04["T-05.04<br/>Ligar e desligar a Equipe…"]
    T_05_05["T-05.05<br/>Funcionarios ligados ao…"]
    T_05_06["T-05.06<br/>Papeis e permissoes na tela"]
    T_05_07["T-05.07<br/>Cartao Aparelhos em breve"]
    T_05_08["T-05.08<br/>Esqueci meu PIN no modal"]
    T_05_09["T-05.09<br/>Dias de conta vencida no…"]
    T_05_10["T-05.10<br/>Rastro visivel nos registros"]
  end
  T_05_00 --> T_05_01
  T_05_01 --> T_05_02
  T_05_02 --> T_05_03
  T_05_03 --> T_05_11
  T_05_11 --> T_05_04
  T_05_04 --> T_05_05
  T_05_05 --> T_05_06
  T_05_06 --> T_05_07
  T_05_07 --> T_05_08
  T_05_08 --> T_05_09
  T_05_09 --> T_05_10

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_05_00 concluida
  class T_05_01 concluida
  class T_05_02 concluida
  class T_05_03 concluida
  class T_05_11 concluida
  class T_05_04 concluida
  class T_05_05 concluida
  class T_05_06 concluida
  class T_05_07 concluida
  class T_05_08 concluida
  class T_05_09 concluida
  class T_05_10 concluida
  class T_05_00,T_05_01,T_05_02,T_05_03,T_05_04,T_05_05,T_05_06,T_05_07,T_05_08,T_05_09,T_05_10,T_05_11 critico
```

> O paralelismo declarado aqui é definitivo: a execução nunca decide paralelismo sozinha.

---

## F-05.1 — Identificacao e autorizacao no painel

**Objetivo:** Modal de identificação, rodapé do menu e modal de autorização ligados ao `api()`.

**Tasks que a compõem:** T-05.00, T-05.01, T-05.02, T-05.03, T-05.11

**Critério de saída:** Com Equipe ligada o painel pede identificacao, mostra so as abas permitidas e reenvia a acao autorizada

**Roda em paralelo com:** nenhuma

---

## F-05.2 — Tela Equipe e rastro visivel

**Objetivo:** Tela Equipe salvando de verdade, papéis, dias de vencido e quem fez nos registros.

**Tasks que a compõem:** T-05.04, T-05.05, T-05.06, T-05.07, T-05.08, T-05.09, T-05.10

**Critério de saída:** Os dados da tela Equipe sobrevivem a recarga e o rastro aparece no pedido e no fechamento

**Roda em paralelo com:** nenhuma
