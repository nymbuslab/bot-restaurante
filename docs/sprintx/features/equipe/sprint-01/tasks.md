---
expx_schema: 1
expx_tool: sprintx
kind: plano
trabalho_id: equipe
sprint_id: sprint-01
atualizado_em: 2026-12-16
sprint:
  titulo: Capacidade de testar a Equipe
  status: concluida
  criterio_saida: "npm run check sem erro, npm run test:ci com 0 failed e npm run test:integracao com 0 failed, incluindo os arquivos equipe-schema e equipe-harness"
  riscos: ["Historico de migracoes do banco descartavel divergente; a migracao entra pelo apoio de teste e nunca por db push (D-23, base/testes-banco-e-convencoes.md)", "Tabelas equipe_* ja existiram e foram apagadas em 2026-11-20; o SQL novo precisa ser idempotente (base/equipe-anterior-removida.md)"]
  fora_de_escopo: ["Regra de negocio da Equipe: entra a partir da sprint 02", "Aplicar a migracao em producao: passo separado apos o merge (D-13)"]
fases:
  - id: F-01.1
    titulo: Base de teste e schema
    status: concluida
    criterio_saida: Os quatro testes da fase passam e a migracao aplicada duas vezes seguidas nao falha
    paralelizavel: false
    paralela_com: []
    tasks: [T-01.01, T-01.02, T-01.03, T-01.04]
tasks:
  - id: T-01.01
    titulo: Filtro por arquivo no runner de integracao
    fase: F-01.1
    status: concluida
    objetivo: Permitir rodar so os arquivos de integracao cujo nome contem um termo
    arquivos:
      cria: [test/runner-integracao-filtro.test.js]
      altera: [scripts/test-integracao.js]
    teste_integracao: "npm run test:integracao -- isolamento roda apenas isolamento.test.js contra o banco de teste e termina com 0 failed"
    teste_funcional: "filtrarArquivos(['a/isolamento.test.js','a/caixa.test.js'], ['isolamento']) devolve so o caminho de isolamento e sem termo devolve os dois"
    criterio_aceite: "Com termo, o runner lista 1 arquivo na linha 'Rodando N arquivo(s)'; sem termo, lista todos"
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-01.02
    titulo: Migracao idempotente da Equipe
    fase: F-01.1
    status: concluida
    objetivo: "Criar as tabelas da Equipe e as colunas de ator com hardening, aplicavel mais de uma vez"
    arquivos:
      cria: [supabase/migrations/20261211120000_equipe.sql, test/integracao/ajuda/migracao-equipe.js, test/equipe-migracao.test.js, test/integracao/equipe-schema.test.js]
      altera: []
    teste_integracao: "Aplicado duas vezes seguidas no banco de teste por aplicarMigracaoEquipe({ forcar: true }), information_schema.columns devolve exatamente as colunas de D-39 nas tres tabelas novas e contem as colunas novas de D-39 nas tabelas existentes, e has_table_privilege devolve false para anon e para authenticated nas tres tabelas novas"
    teste_funcional: "Lido como texto, cada create table tem enable row level security e revoke all from anon, authenticated, e toda coluna em tabela existente usa add column if not exists"
    criterio_aceite: "Depois de duas aplicacoes, as tres tabelas novas tem exatamente as colunas de D-39 e empresas, pedidos, caixa_movimentos, caixas e receber_eventos contem cada coluna nova de D-39; aplicarMigracaoEquipe roda dentro de pg_advisory_lock e, sem forcar e com o schema ja presente, devolve { aplicada: false } sem executar DDL, com um caso de teste (D-46)"
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-01.03
    titulo: Cookie no apoio HTTP da integracao
    fase: F-01.1
    status: concluida
    objetivo: Fazer o pedir() enviar cookie e devolver os cookies que a resposta grava
    arquivos:
      cria: []
      altera: [test/integracao/ajuda/app.js]
    teste_integracao: POST /api/login de uma empresa descartavel devolve setCookie com rt= e o pedir seguinte com opcoes.cookie envia o header Cookie
    teste_funcional: "extrairCookies(['rt=abc; Path=/api; HttpOnly']) devolve { rt: 'abc' }"
    criterio_aceite: "pedir devolve { status, corpo, texto, setCookie } e os testes de isolamento seguem com 0 failed"
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-01.04
    titulo: Apoio de teste com equipe pronta
    fase: F-01.1
    status: concluida
    objetivo: "Criar empresa descartavel com equipe ligada, papeis, usuarios com PIN conhecido e sessao criada direto no banco (D-36), aplicando a migracao so por aplicarMigracaoEquipe da T-01.02, nunca por DDL proprio (D-39, D-46)"
    arquivos:
      cria: [test/integracao/ajuda/equipe.js, test/integracao/equipe-harness.test.js]
      altera: []
    teste_integracao: "prepararEquipe na empresa A grava papeis e usuarios so da A, criarSessao devolve um cookie cujo hash existe em equipe_sessoes, a empresa B fica sem linha nas tres tabelas e depois de limparTudo nada sobra"
    teste_funcional: "prepararEquipe com { nome: 'Ana', pin: '123456', papel: 'Atendente' } grava um pin_hash que bcrypt.compare aceita com '123456' e recusa com '654321'"
    criterio_aceite: "equipe-harness.test.js passa e conta 0 linhas de equipe_* das empresas criadas depois da limpeza"
    depende_de: [T-01.02, T-01.03]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
---

# Plano — Sprint 01 — Capacidade de testar a Equipe

## Objetivo da sprint

Deixar o banco de teste com o schema da Equipe e dar à bateria de integração o que ela precisa para testar pessoas identificadas: cookie, empresa com equipe pronta e execução por arquivo. Nenhuma regra de negócio entra aqui; a migração entra só como fundação dos testes e é aplicada apenas no banco descartável (D-23).

## Critério de saída da sprint

> Fechada em 2026-12-16: `npm run check` OK (236 arquivos), `npm run test:ci` 885 passed / 0 failed, `npm run test:integracao` 31 arquivos, 191 passed / 0 failed.

`npm run check` sem erro, `npm run test:ci` com 0 failed e `npm run test:integracao` com 0 failed, incluindo `equipe-schema.test.js` e `equipe-harness.test.js`.

## Riscos conhecidos

- Historico de migracoes do banco descartavel divergente; a migracao entra pelo apoio de teste e nunca por db push (D-23, base/testes-banco-e-convencoes.md)
- Tabelas equipe_* ja existiram e foram apagadas em 2026-11-20; o SQL novo precisa ser idempotente (base/equipe-anterior-removida.md)

## Fora de escopo

- Regra de negocio da Equipe: entra a partir da sprint 02
- Aplicar a migracao em producao: passo separado apos o merge (D-13)

## Fase F-01.1 — Base de teste e schema

**Objetivo:** Banco de teste com o schema da Equipe e harness pronto para pessoas identificadas.

**Tasks:** T-01.01, T-01.02, T-01.03, T-01.04

**Critério de saída:** Os quatro testes da fase passam e a migracao aplicada duas vezes seguidas nao falha

**Roda em paralelo com:** nenhuma.

### Grafo de tasks

```mermaid
%% Grafo de tasks — sprint-01 — gerado pela sprintx a partir de tasks.md
flowchart LR
  subgraph fase_01_1["F-01.1 — Base de teste e schema"]
    T_01_01["T-01.01<br/>Filtro por arquivo no…"]
    T_01_02["T-01.02<br/>Migracao idempotente da…"]
    T_01_03["T-01.03<br/>Cookie no apoio HTTP da…"]
    T_01_04["T-01.04<br/>Apoio de teste com equipe…"]
  end
  T_01_02 --> T_01_04
  T_01_03 --> T_01_04

  classDef concluida fill:#d4f4dd,stroke:#2e7d32,color:#1b3d20
  classDef andamento fill:#fff3cd,stroke:#b8860b,color:#4a3800
  classDef bloqueada fill:#f8d7da,stroke:#c62828,color:#4a1d1f
  classDef pendente  fill:#eceff1,stroke:#78909c,color:#263238
  classDef critico   stroke-width:3px

  class T_01_01,T_01_02,T_01_03,T_01_04 concluida
  class T_01_02,T_01_04 critico
```

## Tasks

---

```yaml
id: T-01.01
titulo: Filtro por arquivo no runner de integracao
objetivo: Permitir rodar so os arquivos de integracao cujo nome contem um termo
arquivos:
  cria: [test/runner-integracao-filtro.test.js]
  altera: [scripts/test-integracao.js]
teste_integracao: "npm run test:integracao -- isolamento roda apenas isolamento.test.js contra o banco de teste e termina com 0 failed"
teste_funcional: "filtrarArquivos(['a/isolamento.test.js','a/caixa.test.js'], ['isolamento']) devolve so o caminho de isolamento e sem termo devolve os dois"
criterio_aceite: "Com termo, o runner lista 1 arquivo na linha 'Rodando N arquivo(s)'; sem termo, lista todos"
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: 5 passed, 0 failed (unit) + isolamento 5 passed, 0 failed · real: 0,3 h
```

---

```yaml
id: T-01.02
titulo: Migracao idempotente da Equipe
objetivo: "Criar as tabelas da Equipe e as colunas de ator com hardening, aplicavel mais de uma vez"
arquivos:
  cria: [supabase/migrations/20261211120000_equipe.sql, test/integracao/ajuda/migracao-equipe.js, test/equipe-migracao.test.js, test/integracao/equipe-schema.test.js]
  altera: []
teste_integracao: "Aplicado duas vezes seguidas no banco de teste por aplicarMigracaoEquipe({ forcar: true }), information_schema.columns devolve exatamente as colunas de D-39 nas tres tabelas novas e contem as colunas novas de D-39 nas tabelas existentes, e has_table_privilege devolve false para anon e para authenticated nas tres tabelas novas"
teste_funcional: "Lido como texto, cada create table tem enable row level security e revoke all from anon, authenticated, e toda coluna em tabela existente usa add column if not exists"
criterio_aceite: "Depois de duas aplicacoes, as tres tabelas novas tem exatamente as colunas de D-39 e empresas, pedidos, caixa_movimentos, caixas e receber_eventos contem cada coluna nova de D-39; aplicarMigracaoEquipe roda dentro de pg_advisory_lock e, sem forcar e com o schema ja presente, devolve { aplicada: false } sem executar DDL, com um caso de teste (D-46)"
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: equipe-migracao 4 passed, 0 failed + equipe-schema 4 passed, 0 failed · real: 1,0 h
```

---

```yaml
id: T-01.03
titulo: Cookie no apoio HTTP da integracao
objetivo: Fazer o pedir() enviar cookie e devolver os cookies que a resposta grava
arquivos:
  cria: []
  altera: [test/integracao/ajuda/app.js]
teste_integracao: POST /api/login de uma empresa descartavel devolve setCookie com rt= e o pedir seguinte com opcoes.cookie envia o header Cookie
teste_funcional: "extrairCookies(['rt=abc; Path=/api; HttpOnly']) devolve { rt: 'abc' }"
criterio_aceite: "pedir devolve { status, corpo, texto, setCookie } e os testes de isolamento seguem com 0 failed"
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: apoio-cookie 2 passed + isolamento 5 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-01.04
titulo: Apoio de teste com equipe pronta
objetivo: "Criar empresa descartavel com equipe ligada, papeis, usuarios com PIN conhecido e sessao criada direto no banco (D-36), aplicando a migracao so por aplicarMigracaoEquipe da T-01.02, nunca por DDL proprio (D-39, D-46)"
arquivos:
  cria: [test/integracao/ajuda/equipe.js, test/integracao/equipe-harness.test.js]
  altera: []
teste_integracao: "prepararEquipe na empresa A grava papeis e usuarios so da A, criarSessao devolve um cookie cujo hash existe em equipe_sessoes, a empresa B fica sem linha nas tres tabelas e depois de limparTudo nada sobra"
teste_funcional: "prepararEquipe com { nome: 'Ana', pin: '123456', papel: 'Atendente' } grava um pin_hash que bcrypt.compare aceita com '123456' e recusa com '654321'"
criterio_aceite: "equipe-harness.test.js passa e conta 0 linhas de equipe_* das empresas criadas depois da limpeza"
depende_de: [T-01.02, T-01.03]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-harness 2 passed, 0 failed · real: 0,6 h
```
