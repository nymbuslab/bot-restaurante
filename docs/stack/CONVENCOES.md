---
expx-schema: v1
skill: stackx
documento: convencoes
gerado-em: 2026-12-11
commit-referencia: 219b53b
projeto-legado: sim
---

# Convenções técnicas — bot-restaurante

> **Projeto legado.** `docs/legado/PERFIL.md` está presente. Na área tocada
> descrita nele manda o padrão local. Este arquivo governa **apenas código novo,
> em arquivo novo, fora da área tocada**. Não alinhe arquivo existente a nada
> aqui.

A área tocada do PERFIL é o repositório inteiro (`index.js`, `src/`, `public/`,
`supabase/migrations/`, `scripts/`, `test/`). Na prática: ao **editar** um arquivo
que já existe, siga o dialeto daquele arquivo; ao **criar** um arquivo novo, siga
este documento. O PERFIL é de 2026-09-05 e está atrasado em versões, contagem de
rotas e transações à mão (migradas em 2026-12-01); onde divergir, os fatos deste
arquivo são mais recentes.

`agente-impressora/` é um pacote à parte (Electron) e **não** é governado por
este arquivo. Ver L-12 em `docs/stack/LACUNAS.md`.

## 1. Identidade técnica

| Item | Valor | Origem |
| ---- | ----- | ------ |
| Linguagem e versão | JavaScript, CommonJS (`require`/`module.exports`) | `package.json:6` |
| Runtime e versão | Node 22 em máquina limpa (CI e imagem `node:22-slim`); manifesto exige `>=22` | `package.json:8`, `.github/workflows/test.yml:27`, `Dockerfile:1` |
| Gerenciador de pacotes | npm, `package-lock.json` lockfileVersion 3, `npm ci` no CI | `package-lock.json:4`, `.github/workflows/test.yml:28` |
| Framework principal e versão | express 4.22.3 (faixa ^4.19.2) | `package-lock.json:1541`, `package.json:28` |

Dependências de produção com versão resolvida no lock (faixa entre parênteses):
`pg` 8.21.0 (^8.21.0), driver sem ORM · `@supabase/supabase-js` 2.108.1 (^2.108.1) ·
`@whiskeysockets/baileys` 6.7.23 (^6.7.23), ESM-only, carregado por `import()`
dinâmico (`src/multi-bot.js:33`) · `jose` 6.2.3 (^6.2.3) · `helmet` 8.2.0 (^8.2.0) ·
`express-rate-limit` 8.7.0 (^8.7.0) · `multer` 2.5.0 (^2.3.0) · `stripe` 22.2.1
(^22.2.1) · `pino` 10.3.1 (^10.3.1) · `dotenv` 16.6.1 (^16.6.1) · `bcryptjs` 3.0.3
(^3.0.3) · `compression` 1.8.2 (^1.8.1) · `qrcode` 1.5.4 · `qrcode-terminal` 0.12.0 ·
override `qs` ^6.16.0 resolvido 6.17.1.

Não há `devDependencies`: o runner é o `node:test` nativo e não existe lint,
formatador, type checker nem bundler declarado. O front é HTML/CSS/JS puro,
carregado por `<script src>` (`public/admin.html:2502`). Deploy em Fly.io,
região única (`fly.toml:7`).

**Evidência:** `package.json:6`, `package.json:8`, `package.json:22-41`, `package-lock.json:4`, `package-lock.json:1541`, `.github/workflows/test.yml:27-28`, `Dockerfile:1`

---

## 2. Comandos que funcionam de verdade

| Alvo | Comando | Origem |
| ---- | ------- | ------ |
| Suíte inteira (unitária) | `npm test` → `node --test test/*.test.js` | `package.json:14`, `.github/workflows/test.yml:30` |
| Suíte na condição do CI (pasta vazia, sem `.env`) | `npm run test:ci` | `package.json:19`, `scripts/test-ci.js:27-58`, `.githooks/pre-push:19` |
| Integração (banco real descartável) | `npm run test:integracao` | `package.json:20`, `scripts/test-integracao.js:32-110`, `.github/workflows/test.yml:32-44` |
| Um teste só (unitário) | `node --test test/lancamento.test.js` | derivado de `package.json:14` |
| Um teste só (integração, toca banco) | `node --test test/integracao/contas-receber.test.js` | derivado de `package.json:20`; `test/integracao/ajuda/ambiente.js:42-62` carrega o `.env.test` e liga a trava |
| Com cobertura | — (LACUNA) | L-04 |
| Lint | — (LACUNA) | L-03 |
| Formatador (verificar) | — (LACUNA) | L-03 |
| Formatador (aplicar) | — (LACUNA) | L-03 |
| Type check | — (LACUNA) | L-03 |
| Build | — (LACUNA); o papel de "build passa" é do `npm run check` (`node --check` em `src/`, `scripts/`, `public/`, `test/`, `index.js`) | `package.json:15`, `scripts/check-syntax.js:26-30`, `.github/workflows/test.yml:29` |
| Subir ambiente local | `npm start` (produção local) · `npm run dev` (homologação, `.env.test`) | `package.json:11-12` |
| Aplicar migração | — (LACUNA) | L-01 |
| Deploy | `npm run deploy:fly` | `package.json:13` |

Sequência do CI: `npm ci` → `npm run check` → `npm test` → `npm run test:integracao`
(este último só em `main` ou disparo manual, não em PR).

O `pre-push` roda `npm run test:ci` e só vale depois de
`git config core.hooksPath .githooks` (`.githooks/pre-push:14-15`).

"Um teste só" rodado na raiz carrega o `.env` local pelo `dotenv`, então **não**
reproduz o CI. Antes de dar por pronto, rode `npm run test:ci` (L-10).

Os scripts `setup-storage`, `normalizar-pagamentos` e `converter-complementos`
(`package.json:16-18`) são administrativos e escrevem em dado real. Não são
comandos de verificação.

**Evidência:** `package.json:11-20`, `scripts/test-ci.js:27-58`, `scripts/test-integracao.js:32-110`, `scripts/check-syntax.js:26-30`, `.github/workflows/test.yml:27-44`, `.githooks/pre-push:14-19`

---

## 3. Testes

| Item | Convenção |
| ---- | --------- |
| Onde o arquivo mora | Pasta própria: `test/` (unitário, 103 arquivos) e `test/integracao/` (28 arquivos). Zero co-localizados. O glob do `npm test` não entra em subpasta, por isso a integração fica fora dele de propósito |
| Nome do arquivo | `kebab-case.test.js` (131/131), nunca `.spec.` |
| Nome do caso de teste | pt-BR, forma `funcaoAlvo: frase de comportamento`. Ex.: `"prepararRodada: estoque insuficiente devolve 409"` (`test/lancamento.test.js:38`). Decidido: sem prefixo `T-xx.yy` em teste novo |
| Runner e versão | `node:test` do Node 22, só `test(...)` plano, sem `describe`/`it` (1015 chamadas de `test(`, 0 de `describe`) |
| Biblioteca de asserção | `node:assert/strict` (127/131). Exceção: 4 arquivos com `node:assert` não estrito (`test/busca.test.js:2`, `test/paginacao-pedidos.test.js:2`, `test/texto.test.js:2`, `test/variacoes.test.js:2`), não replicar |
| Montagem de dado | Objeto literal montado dentro do arquivo de teste. Fixture de `test/fixtures/` só quando a área já usa uma. Decidido |
| Marcação de teste de integração | Pela pasta `test/integracao/`, com script e passo de CI próprios |
| Paralelismo do runner | Unitário: concorrência padrão do `node:test`. Integração: `--test-concurrency=2`, limite do Session pooler (`scripts/test-integracao.js:97-110`) |

**Teste exemplar:** `test/lancamento.test.js` — é a forma que o código novo deve copiar.
Exemplar de integração: `test/integracao/contas-receber.test.js`.

**Estrutura típica**

- Preâmbulo de env dummy no topo quando o módulo exige credencial (`SUPABASE_*`,
  `DATABASE_URL` com `||`), antes do primeiro `require` de `src/`
  (`test/lancamento.test.js:4-9`; modelo citado em `.githooks/pre-push:27`).
- Um `test()` por comportamento, vários `assert` por caso, sem `beforeEach` na
  maioria (91 arquivos importam só `{ test }`).
- Seções separadas por comentário `// ---- nome ----` (`test/lancamento.test.js:23`, `:53`).
- Dublê por troca manual da propriedade do módulo, com restauração em `finally`
  (`test/lancamento.test.js:56-86`).
- Integração: `require("./ajuda/ambiente")` como **primeira linha**, depois
  `ajuda/app` e `ajuda/tenant`, com `before`/`after`. Apoio de teste novo de
  integração vai em `test/integracao/ajuda/` (decidido; `test/apoio/` não recebe
  arquivo novo).
- Regra executável: `test/transacao-unica.test.js:30-46` reprova `BEGIN` ou
  `pool.connect()` fora de `src/db.js`.

**O que se mocka e o que fica real**

| Eixo | Tratamento | Evidência |
| ---- | ---------- | --------- |
| HTTP de saída | Nada mockado (sem nock/msw, sem stub de `fetch`) | ausência em `test/**` |
| HTTP de entrada | Integração sobe o Express numa porta livre e usa `fetch` nativo; sem supertest | `test/integracao/ajuda/app.js:24-51` |
| Relógio | Nunca mockado, embora 13 testes unitários usem `Date.now()`/`new Date()` (L-06) | ausência de `mock.timers` |
| Sistema de arquivos | Real; `os.tmpdir` em 1 arquivo. 16 testes leem `public/*` como texto e 10 avaliam com `vm`/`new Function` | grep em `test/*.test.js` |
| Banco (unitário) | Proibido: `db.query`/`db.pool` trocados à mão (8 arquivos); sem troca, o `src/db.js` lança | `src/db.js:39-57` |
| Fila / mensageria | Sem fila externa; a fila de impressão é tabela, coberta pela integração (`test/integracao/ajuda/fila.js`) | `test/integracao/ajuda/fila.js` |
| Serviço externo | Stripe, Supabase e Baileys não são chamados no unitário (env dummy + troca de função); integração usa projeto Supabase descartável | `test/integracao/ajuda/ambiente.js:11-62` |

**Evidência:** `package.json:14`, `package.json:20`, `test/lancamento.test.js:4-100`, `test/integracao/ajuda/app.js:24-51`, `test/transacao-unica.test.js:30-46`, `src/db.js:39-57`

---

## 4. Banco de dados em teste

| Item | Valor |
| ---- | ----- |
| Engine e versão exata | PostgreSQL major 17 (`supabase/config.toml:36`); patch exato só em arquivo ignorado pelo git (L-11) |
| ORM / camada de acesso e versão | `pg` 8.21.0, SQL escrito à mão, via `src/db.js` (`query`, `pool`, `comTransacao`) |
| **Isolamento entre testes** | Unitário: sem banco (trava em `src/db.js:39-57`). Integração: projeto Supabase separado com dupla trava (`BANCO_DE_TESTE=1` e recusa se for o mesmo projeto do `.env`) + **tenant descartável** com slug único por arquivo, apagado em cascata no `after()` (`test/integracao/ajuda/tenant.js:22-36`, `:93-106`; 27/28 arquivos) |
| Combinação isolamento × paralelismo | Tenant por arquivo × 2 arquivos simultâneos. Dado de um arquivo não vaza para outro porque cada um tem a própria empresa |
| Semeadura de dado de teste | Por caso, pelos helpers `criarEmpresa`/`prepararLoja`/`cardapioDeUmItem`, passando pelo caminho do produto; sem seed global (`test/integracao/ajuda/tenant.js:28-36`, `:108`) |
| Onde vivem as migrações | `supabase/migrations/`, nome `AAAAMMDDHHMMSS_snake.sql` (58/58) |
| Comando de rodar migração | — (LACUNA, L-01). Só aparece no README, fora de script e CI |
| Comando de reverter migração | Não há reversão: reverter é escrever migração nova (ex.: `supabase/migrations/20260628120001_revert_mesas.sql`) |
| Migrações têm reversão declarada? | Não. Só para frente |

Regras de migração com evidência:

- Tabela nova liga RLS e revoga `anon`/`authenticated` na própria migração
  (20/23 migrações com `create table`; as 3 restantes foram cobertas depois por
  `supabase/migrations/20260716120000_rls_hardening_2.sql`).
- Migração deve ser idempotente (`if not exists`): ao menos um teste de integração
  aplica a migração no `before()` (`test/integracao/contas-receber.test.js:23-27`).
- Dinheiro em coluna nova: `numeric(…,2)` em **reais**. Decidido; ver "Decisões
  registradas".

**Evidência:** `supabase/config.toml:36`, `src/db.js:39-82`, `test/integracao/ajuda/ambiente.js:11-62`, `test/integracao/ajuda/tenant.js:22-108`, `scripts/test-integracao.js:42-110`, `supabase/migrations/20260716120000_rls_hardening_2.sql`

---

## 5. Estrutura e camadas

| Camada (nome no repositório) | Pasta | Pode importar de | Não importa de |
| ---------------------------- | ----- | ---------------- | -------------- |
| boot e jobs | `index.js` | `src/*` (13 requires) | — |
| rotas | `src/servidor.js` | `src/*` (33 módulos), lógica dual-mode de `public/` (7) | — |
| domínio (dado + regra no mesmo arquivo) | `src/*.js`, pasta plana | `src/db.js` (22 arquivos), outros módulos de `src/`, lógica dual-mode de `public/` (13 requires em 9 arquivos) | `src/servidor.js` (0/37), `express` (só `servidor.js` importa) |
| acesso ao banco | `src/db.js` | `pg` | — |
| front | `public/*.js` | outros `public/*.js` via `window` | `src/` (0/32) |
| migrações | `supabase/migrations/` | — | — |
| scripts administrativos | `scripts/` | `src/*` | — |

**Força da evidência de dependência:** contagem de imports, sem regra de lint de
fronteira. As direções com zero ocorrência são fortes: nenhum dos 32 arquivos de
`public/` importa de `src/`; nenhum dos 37 módulos de `src/` importa
`servidor.js`. A única regra executável é `test/transacao-unica.test.js`.

Arquivos de `public/` com lógica pura são **dual-mode** (16 arquivos:
`module.exports` para o teste e `window.X` para a tela). É assim que o servidor
reaproveita a regra do front (ex.: `public/equipe.js:11-15`).

**Onde entra código novo**

| Tipo | Pasta | Arquivo exemplar |
| ---- | ----- | ---------------- |
| Caso de uso / regra de domínio com banco | `src/<dominio>.js`, sem sufixo `-db` (decidido) | `src/lancamento.js` (pequeno) · `src/contas-receber.js` (porte maior) |
| Adaptador de serviço externo | `src/<servico>.js` | `src/email.js`, `src/stripe.js` |
| Rota / handler | `src/servidor.js`, com `exigeAuth` e `exigePermissao("area.acao")` | bloco `/api/receber` em `src/servidor.js:3081-3108` (wrapper `rotaReceber`) |
| Lógica pura compartilhada front/servidor | `public/<nome>.js` dual-mode | `public/equipe.js:11-15` |
| Tela | `public/<tela>.js` em IIFE, usando `api()` e `window.Dinheiro` | `public/contas-receber.js` |
| Job / tarefa agendada | `index.js` (não há pasta de jobs) | `index.js:121-131` (`limparEstoque`) |

Módulo novo de `src/` abre com o bloco de cabeçalho `// ====` (32/38; ex.:
`src/wa-estado.js:1-11`) e exporta por `module.exports` (38/38).

**Violações existentes**

- `src/servidor.js` acessa o banco direto em 10 pontos (`db.query`,
  `db.pool`, `db.comTransacao`): `:871`, `:890`, `:905`, `:1464`, `:1472-1474`,
  `:2426`, `:2470`, `:2499`. É minoria; rota nova delega ao módulo de domínio.
- `public/app.js` é um monólito de cerca de 10 mil linhas. Tela nova vai em arquivo
  próprio.

**Evidência:** `index.js:15-27`, `src/servidor.js:219`, `src/servidor.js:273`, `src/servidor.js:3081-3108`, `src/db.js:67-82`, `src/wa-estado.js:1-11`, `public/equipe.js:11-15`, `test/transacao-unica.test.js:30-46`

---

## 6. Padrões de código com consequência

### Sinalização de erro
Em módulo novo de `src/`, erro de negócio é um `Error` com `.status`, criado por
um helper local `erro(mensagem, status = 400)`, e a rota usa um wrapper que
responde `e.status` com `{ erro: e.message }`. Status ausente vira 500 com
mensagem genérica, sem repassar o texto interno (`src/contas-receber.js:15-17`,
`src/servidor.js:3081-3089`). Decidido; ver "Decisões registradas".

O corpo de erro é sempre `{ erro: "..." }` (322 ocorrências, 0 de `error:`). Não
há middleware central de erro: as rotas antigas fazem try/catch inline (163
`catch` em `src/servidor.js`). Ausência de resultado é `return null` (57
ocorrências). Nenhuma classe estende `Error`.

Dialetos anteriores, válidos só nos arquivos onde já estão: `throw new Error`
simples (19 arquivos), `.codigo` com tradutor na rota (`src/clientes.js`,
`src/financeiro-db.js`, `src/fornecedores-db.js`), retorno
`{ erro: { status, mensagem } }` (`src/lancamento.js:29-32`) e
`e.code = "ESTOQUE"` → 409 (`src/store.js`, `src/lancamento.js`).

**Evidência:** `src/contas-receber.js:15-17`, `src/servidor.js:3081-3089`, `src/servidor.js:72-215`

### Validação de entrada
Validação manual, sem biblioteca de esquema. Na borda, o módulo central
`src/validacao.js` é chamado pelas rotas (`src/servidor.js:34`); dentro do
domínio, cada módulo valida o que é regra dele (ex.: `uuid()` em
`src/contas-receber.js:19-20`). O servidor sempre recalcula preço e total a
partir do cardápio e nunca confia no valor vindo do cliente.

**Evidência:** `src/servidor.js:34`, `src/contas-receber.js:19-20`

### Log
`console.*` (144 chamadas em `src/` e `index.js`), em string, sem correlação de
requisição. O `pino` existe só como logger silencioso do Baileys
(`src/multi-bot.js:17`, `:28`).
**Nunca vai para o log:** não há redaction configurada (L-07). A disciplina
existente é logar código e nome do erro, não o objeto
(`src/servidor.js:3086`: `e.code || e.name`). Código novo segue isso: nada de
token, PIN, senha, telefone, e-mail ou corpo de requisição no log.
**Evidência:** `src/multi-bot.js:17`, `src/servidor.js:3086`

### Configuração e segredo
Segredo vem de variável de ambiente (`.env` local via `dotenv`, secrets do Fly em
produção). A leitura é direta de `process.env`, espalhada em 10 arquivos, sem
módulo central nem validação de esquema (L-08). `src/db.js` lança no carregamento
quando falta a conexão. Chave de serviço (`SUPABASE_SERVICE_ROLE_KEY`) só no
backend.
**Evidência:** `src/db.js:6-11`, `index.js:13`, `.env.example:11-84`

### Nomeação

| Elemento | Forma | Observação |
| -------- | ----- | ---------- |
| Arquivo | `kebab-case` minúsculo | igual em `src/`, `public/`, `scripts/`, `test/` (nenhum com maiúscula ou `_`) |
| Classe / tipo | — | o projeto não declara classes de domínio |
| Função / método | `camelCase` em português (434 em `src/`) | prefixo `_` para função interna exportada só para teste (14; ex.: `_travarCaixaAberto`) |
| Variável de ambiente | `SCREAMING_SNAKE`, agrupada por serviço (`SUPABASE_*`, `STRIPE_*`, `SUPERADMIN_*`) | nomes em `.env.example`, nunca valores |

Também unânime em `src/`: `async`/`await` (978 `await`, 0 `.then(`), sem `var`,
sem `"use strict"`. Datas gravadas em `timestamptz` (UTC) e fuso
`America/Sao_Paulo` só na exibição (`src/contas-receber.js:7-10`). Dinheiro no
front sempre por `window.Dinheiro` (`public/contas-receber.js:5`, `:287`, `:298`).
Transação só por `db.comTransacao` (`src/db.js:67-82`).

**Evidência:** `src/contas-receber.js:7-10`, `src/db.js:67-82`, `public/contas-receber.js:5`, `.env.example:11-84`

---

## Decisões registradas

| Data | Quem decidiu | Ponto | Decisão | Dialeto abandonado |
| ---- | ------------ | ----- | ------- | ------------------ |
| 2026-12-11 | dono do projeto, por delegação ao agente | Erro de negócio em módulo novo | `Error` com `.status` + wrapper de rota (jeito de `src/contas-receber.js`) | `throw new Error` simples, `.codigo` com tradutor, retorno `{ erro: { status, mensagem } }`: não replicar em arquivo novo |
| 2026-12-11 | dono do projeto | Nome do módulo de `src/` que acessa o banco | Só o nome do domínio (`clientes.js`, `caixa.js`) | sufixo `-db.js` (5 arquivos), não replicar |
| 2026-12-11 | dono do projeto, por delegação ao agente | Dinheiro em coluna nova | `numeric(…,2)` em reais | `bigint *_centavos` (só Contas a Receber), não replicar |
| 2026-12-11 | dono do projeto | Título do caso de teste | `funcaoAlvo: frase` | prefixo `T-xx.yy:` (63 casos), não replicar |
| 2026-12-11 | dono do projeto | Dado de teste | Objeto literal no teste; fixture só onde a área já usa | — |
| 2026-12-11 | dono do projeto | Pasta de apoio de teste | `test/integracao/ajuda/` | `test/apoio/` (2 arquivos), não recebe arquivo novo |

## Histórico de atualização

| Data | Commit | O que mudou |
| ---- | ------ | ----------- |
| 2026-12-11 | 219b53b | Primeira detecção (Etapas 1 e 2) |
