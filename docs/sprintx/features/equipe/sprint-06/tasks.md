---
expx_schema: 1
expx_tool: sprintx
kind: plano
trabalho_id: equipe
sprint_id: sprint-06
atualizado_em: 2026-12-17
sprint:
  titulo: Fechamento da Equipe
  status: concluida
  criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed, npm run test:integracao com 0 failed, relatorio de testes salvo e FECHAMENTO.md gravado"
  riscos: ["Migracao em producao fica fora: passo separado apos o merge, com aprovacao do dono (D-13)"]
  fora_de_escopo: [Aplicar a migracao em producao e publicar (D-13), App do garcom e aparelhos (premissa de docs/equipe.md), Tela de Atividades (premissa de docs/equipe.md)]
fases:
  - id: F-06.1
    titulo: Fechamento
    status: concluida
    criterio_saida: Os quatro itens da fase concluidos e o relatorio de testes sem problema critico ou alto aberto
    paralelizavel: false
    paralela_com: []
    tasks: [T-06.01, T-06.02, T-06.03, T-06.04]
tasks:
  - id: T-06.01
    titulo: PIN e token fora do log
    fase: F-06.1
    status: concluida
    objetivo: "Provar que nenhum caminho da Equipe, nem as rotas que recebem autorizacao.pin, escreve PIN, token ou pin_hash no log"
    arquivos:
      cria: [test/equipe-log-sem-segredo.test.js, test/integracao/equipe-log-sem-segredo.test.js]
      altera: []
    teste_integracao: "Identificar e cancelar com autorizacao no banco de teste com console.* capturado nao deixa nenhuma linha com o PIN usado nem com o token devolvido"
    teste_funcional: "Lido como texto, nenhum console.* de src/equipe.js, src/equipe-pin.js, src/autorizacao.js e das rotas com exigePermissaoOuAutorizacao recebe pin, token, req.body ou pin_hash"
    criterio_aceite: Os dois testes passam
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-06.02
    titulo: LGPD da Equipe
    fase: F-06.1
    status: concluida
    objetivo: Registrar o tratamento do nome do funcionario e o PIN em hash no inventario (D-20)
    arquivos:
      cria: []
      altera: [docs/lgpd/ropa.md]
    teste_integracao: "grep em docs/lgpd/ropa.md encontra a atividade Equipe e as tabelas equipe_usuarios e equipe_sessoes, que existem na migracao 20261211120000"
    teste_funcional: "A atividade tem as 5 linhas fixas: dados (nome do funcionario e PIN em hash bcrypt), finalidade, base legal, retencao e local (Supabase, regiao do subprocessadores.md)"
    criterio_aceite: As 5 linhas fixas estao presentes e cada tabela citada existe na migracao
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-06.03
    titulo: Documentacao viva da Equipe
    fase: F-06.1
    status: concluida
    objetivo: "Atualizar modelo de dados, CLAUDE.md, docs/equipe.md e design/UI.md para o estado real"
    arquivos:
      cria: []
      altera: [docs/arquitetura/modelo-dados.md, CLAUDE.md, docs/equipe.md, design/UI.md]
    teste_integracao: "Cada tabela, coluna e rota nova citada nos docs existe no codigo, conferido por grep dos nomes"
    teste_funcional: "docs/equipe.md deixa de conter a frase 'existe só como layout' e cita POST /api/equipe/identificar e POST /api/equipe/ligar"
    criterio_aceite: Nenhum doc vivo afirma que a Equipe nao existe
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-06.04
    titulo: Validacao no painel e relatorio de testes
    fase: F-06.1
    status: concluida
    objetivo: Percorrer a Equipe de ponta a ponta na homologacao em 1440 e 390 px e gravar o relatorio de testes
    arquivos:
      cria: [docs/sprintx/features/equipe/RELATORIO-TESTES.md, docs/sprintx/features/equipe/FECHAMENTO.md]
      altera: []
    teste_integracao: "npm run test:integracao inteiro passa com 0 failed antes do percurso"
    teste_funcional: "Percurso com playwright-cli em navegador visivel: ligar, criar Carla Atendente, identificar, cancelar com autorizacao do Supervisor, fechar caixa e ver o total por operador, com prints salvos"
    criterio_aceite: "Relatorio com heuristicas de Nielsen e percurso de tarefa, sem problema critico ou alto aberto"
    depende_de: [T-06.01, T-06.02, T-06.03]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
---

# Plano — Sprint 06 — Fechamento da Equipe

## Objetivo da sprint

Fechar a feature: LGPD, documentação viva, a prova de que PIN e token não vão para o log, e a validação completa no painel de homologação com relatório de usabilidade.

## Critério de saída da sprint

`npm run check` sem erro, `npm run test:ci` com 0 failed, `npm run test:integracao` com 0 failed, relatório de testes salvo e `FECHAMENTO.md` gravado.

## Riscos conhecidos

- Migracao em producao fica fora: passo separado apos o merge, com aprovacao do dono (D-13)

## Fora de escopo

- Aplicar a migracao em producao e publicar (D-13)
- App do garcom e aparelhos (premissa de docs/equipe.md)
- Tela de Atividades (premissa de docs/equipe.md)

## Portão de fechamento (2026-12-17)

Árvore conferida antes da suíte: fora do escopo da feature só `design/canvas/dashboard-nymbus/`, `docs/dashboard-lucratividade.md` e `pdv.yaml`, parados e fora de qualquer suíte.

- `npm run check`: 301 arquivos sem erro.
- `npm run test:ci`: 1006/1006.
- `npm run test:integracao`: 305/305, 0 failed (rodada antes das duas correções de front da T-06.04, que não tocam rota nem banco).
- Relatório de testes salvo em `RELATORIO-TESTES.md`, sem problema crítico ou alto aberto (P-01, alto, corrigido com teste).
- `FECHAMENTO.md` gravado.

**Divergências de escopo:** T-06.03 corrigiu também `docs/arquitetura/arquitetura.md`, que ainda dizia "só na tela". T-06.04 alterou `public/equipe-sessao.js`, `test/equipe-sessao.test.js` e `public/style.css` para corrigir P-01 e P-02 achados no percurso.

**Bloqueio aberto:** B-01 (total por pessoa bruto ou líquido), não bloqueante, para o dono decidir.

## Fase F-06.1 — Fechamento

**Objetivo:** LGPD, documentação, log sem segredo e validação de ponta a ponta.

**Tasks:** T-06.01, T-06.02, T-06.03, T-06.04

**Critério de saída:** Os quatro itens da fase concluidos e o relatorio de testes sem problema critico ou alto aberto

**Roda em paralelo com:** nenhuma.

### Grafo de tasks

```mermaid
%% Grafo de tasks — sprint-06 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_06_1["F-06.1 — Fechamento"]
    T_06_01["T-06.01<br/>PIN e token fora do log"]
    T_06_02["T-06.02<br/>LGPD da Equipe"]
    T_06_03["T-06.03<br/>Documentacao viva da Equipe"]
    T_06_04["T-06.04<br/>Validacao no painel e…"]
  end
  T_06_01 --> T_06_04
  T_06_02 --> T_06_04
  T_06_03 --> T_06_04

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_06_01,T_06_02,T_06_03,T_06_04 concluida
  class T_06_01,T_06_04 critico
```

## Tasks

---

```yaml
id: T-06.01
titulo: PIN e token fora do log
objetivo: "Provar que nenhum caminho da Equipe, nem as rotas que recebem autorizacao.pin, escreve PIN, token ou pin_hash no log"
arquivos:
  cria: [test/equipe-log-sem-segredo.test.js, test/integracao/equipe-log-sem-segredo.test.js]
  altera: []
teste_integracao: "Identificar e cancelar com autorizacao no banco de teste com console.* capturado nao deixa nenhuma linha com o PIN usado nem com o token devolvido"
teste_funcional: "Lido como texto, nenhum console.* de src/equipe.js, src/equipe-pin.js, src/autorizacao.js e das rotas com exigePermissaoOuAutorizacao recebe pin, token, req.body ou pin_hash"
criterio_aceite: Os dois testes passam
depende_de: []
paralelizavel: true
status: concluida # 2026-12-17 · suite: unidade equipe-log-sem-segredo 3/0; integração 1/0; mutação (console.log de req.body no identificar) reprova os dois e foi desfeita · real: 0,6
```

---

```yaml
id: T-06.02
titulo: LGPD da Equipe
objetivo: Registrar o tratamento do nome do funcionario e o PIN em hash no inventario (D-20)
arquivos:
  cria: []
  altera: [docs/lgpd/ropa.md]
teste_integracao: "grep em docs/lgpd/ropa.md encontra a atividade Equipe e as tabelas equipe_usuarios e equipe_sessoes, que existem na migracao 20261211120000"
teste_funcional: "A atividade tem as 5 linhas fixas: dados (nome do funcionario e PIN em hash bcrypt), finalidade, base legal, retencao e local (Supabase, regiao do subprocessadores.md)"
criterio_aceite: As 5 linhas fixas estao presentes e cada tabela citada existe na migracao
depende_de: []
paralelizavel: true
status: concluida # 2026-12-17 · suite: ROPA atividade 12 Equipe; grep confirma equipe_usuarios/equipe_sessoes na migracao · real: 0,3
```

---

```yaml
id: T-06.03
titulo: Documentacao viva da Equipe
objetivo: "Atualizar modelo de dados, CLAUDE.md, docs/equipe.md e design/UI.md para o estado real"
arquivos:
  cria: []
  altera: [docs/arquitetura/modelo-dados.md, CLAUDE.md, docs/equipe.md, design/UI.md]
teste_integracao: "Cada tabela, coluna e rota nova citada nos docs existe no codigo, conferido por grep dos nomes"
teste_funcional: "docs/equipe.md deixa de conter a frase 'existe só como layout' e cita POST /api/equipe/identificar e POST /api/equipe/ligar"
criterio_aceite: Nenhum doc vivo afirma que a Equipe nao existe
depende_de: []
paralelizavel: true
status: concluida # 2026-12-17 · suite: docs vivos atualizados; arquitetura.md (fora do escopo declarado) tinha a linha 'so na tela' e foi corrigido; rotas/tabelas/colunas citadas conferidas por grep · real: 0,4
```

---

```yaml
id: T-06.04
titulo: Validacao no painel e relatorio de testes
objetivo: Percorrer a Equipe de ponta a ponta na homologacao em 1440 e 390 px e gravar o relatorio de testes
arquivos:
  cria: [docs/sprintx/features/equipe/RELATORIO-TESTES.md, docs/sprintx/features/equipe/FECHAMENTO.md]
  altera: []
teste_integracao: "npm run test:integracao inteiro passa com 0 failed antes do percurso"
teste_funcional: "Percurso com playwright-cli em navegador visivel: ligar, criar Carla Atendente, identificar, cancelar com autorizacao do Supervisor, fechar caixa e ver o total por operador, com prints salvos"
criterio_aceite: "Relatorio com heuristicas de Nielsen e percurso de tarefa, sem problema critico ou alto aberto"
depende_de: [T-06.01, T-06.02, T-06.03]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao 305/305; percurso 1440 e 390 com prints; P-01 (alta, modal reabria por 428 atrasado) e P-02 corrigidos com teste; B-01 aberto nao bloqueante; fora do escopo declarado: public/equipe-sessao.js, test/equipe-sessao.test.js, public/style.css · real: 1,2
```
