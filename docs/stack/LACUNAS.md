---
expx-schema: v1
skill: stackx
documento: lacunas
gerado-em: 2026-12-11
commit-referencia: 219b53b
---

# Lacunas — bot-restaurante

Pontos sobre os quais o repositório **não tem evidência**. Cada lacuna traz o
impacto de não saber aquilo — não a ausência em si.

Companheiro de `docs/stack/CONVENCOES.md`.

## Resumo

| Impacto | Quantidade |
| ------- | ---------- |
| ALTO | 2 |
| MÉDIO | 7 |
| BAIXO | 3 |

## Índice

| ID | Ponto | Impacto | Proposta registrada? |
| -- | ----- | ------- | -------------------- |
| L-01 | Comando de aplicar migração | ALTO | Não |
| L-02 | Versão do Node local não fixada | MÉDIO | Não |
| L-03 | Sem lint, formatador e type checker | MÉDIO | Não |
| L-04 | Sem comando de cobertura | BAIXO | Não |
| L-05 | Sem comando de build | BAIXO | Não (o `npm run check` cumpre o papel) |
| L-06 | Relógio nunca mockado | MÉDIO | Não |
| L-07 | Log sem redaction | ALTO | Não |
| L-08 | Configuração sem módulo central | MÉDIO | Não |
| L-09 | Integração não roda em PR | MÉDIO | Não |
| L-10 | "Um teste só" na condição do CI | MÉDIO | Não |
| L-11 | Patch exato do Postgres | BAIXO | Não |
| L-12 | `agente-impressora/` sem convenção nem CI | MÉDIO | Não |

---

### L-01 — Comando de aplicar migração · impacto ALTO

**O que falta:** não há script, alvo nem passo de CI que aplique migração; o
`npx supabase db push` aparece só no README.

**Impacto:** uma task de schema não tem comando canônico para aplicar a migração
no banco certo. Quem seguir o README a partir da raiz aplica no projeto ligado ao
`.env` local, que aponta para produção. Uma migração experimental pode cair em
dado real antes de passar pela integração.

**Onde se procurou:** `package.json:9-21`, `.github/workflows/*.yml`, ausência de
`Makefile`/`Taskfile`/`justfile`, `README.md:86`, `README.md:238`.

**Proposta registrada?** Não — decidir com o dono qual projeto é o alvo padrão
(descartável ou produção) e como travar o de produção.

**Como fecha:** script declarado no `package.json` para aplicar no banco
descartável, e procedimento explícito, com confirmação, para produção.

---

### L-02 — Versão do Node local não fixada · impacto MÉDIO

**O que falta:** não há `.nvmrc`, `.node-version` nem `.tool-versions`. O
manifesto aceita `>=22`, CI e Docker usam 22 e a máquina local roda 26.

**Impacto:** código que use API nova do Node 26 passa no notebook e quebra no CI e
na imagem de produção, que usam 22. O erro só aparece depois do push.

**Onde se procurou:** raiz do repositório, `package.json:8`,
`.github/workflows/test.yml:27`, `Dockerfile:1`.

**Proposta registrada?** Não.

**Como fecha:** arquivo de versão fixando o Node 22, ou decisão de subir CI e
Docker.

---

### L-03 — Sem lint, formatador e type checker · impacto MÉDIO

**O que falta:** nenhuma ferramenta declarada em `devDependencies` nem config na
raiz.

**Impacto:** variável não declarada, `await` esquecido e import errado só são
pegos em execução ou revisão; o `npm run check` pega só erro de sintaxe. Código
novo pode divergir do estilo sem nenhum portão automático.

**Onde se procurou:** `package.json:22-41`, raiz (sem `.eslintrc`, `biome.json`,
`.prettierrc`, `tsconfig.json`, `jsconfig.json`).

**Proposta registrada?** Não — adicionar ferramenta é dependência nova, e o
projeto evita dependências sem necessidade.

**Como fecha:** decisão do dono de adotar (ou recusar formalmente) uma ferramenta.

---

### L-04 — Sem comando de cobertura · impacto BAIXO

**O que falta:** nenhum script com cobertura.

**Impacto:** medir a cobertura de uma área exige comando montado na hora (o PERFIL
usou `--experimental-test-coverage` manualmente), e o resultado não é comparável
entre sessões.

**Onde se procurou:** `package.json:9-21`, `.github/workflows/test.yml`.

**Proposta registrada?** Não.

**Como fecha:** script de cobertura declarado, se o dono quiser acompanhar o número.

---

### L-05 — Sem comando de build · impacto BAIXO

**O que falta:** não existe build; o projeto roda o código-fonte direto.

**Impacto:** uma task com critério "build passa" não tem o que rodar. Na prática,
o `npm run check` (sintaxe de `src/`, `public/`, `scripts/`, `test/`) ocupa esse
lugar; sem saber disso, o plano pode pedir um passo que não existe.

**Onde se procurou:** `package.json:9-21`, `Dockerfile`.

**Proposta registrada?** Não — é desenho do projeto, documentado no §2 do
CONVENCOES.

**Como fecha:** fecha quando as skills irmãs tratarem `npm run check` como
equivalente de build. Já está escrito no §2.

---

### L-06 — Relógio nunca mockado · impacto MÉDIO

**O que falta:** 13 testes unitários usam `Date.now()`/`new Date()` e nenhum fixa o
relógio (`mock.timers` ou troca de `Date`).

**Impacto:** teste que dependa de "hoje", de virada de mês ou do fuso
`America/Sao_Paulo` contra UTC pode passar de dia e falhar perto da meia-noite, ou
no CI, que roda em UTC. A falha parece aleatória e custa caro para diagnosticar.

**Onde se procurou:** `test/*.test.js`, `test/integracao/*.test.js` (busca por
`mock.timers`, `useFakeTimers`, `Date.now =`).

**Proposta registrada?** Não.

**Como fecha:** um teste novo que fixe o relógio com `mock.timers` do `node:test`
vira o exemplar.

---

### L-07 — Log sem redaction · impacto ALTO

**O que falta:** não há logger com máscara de campos; o log é `console.*` em 144
pontos.

**Impacto:** nada impede que telefone, e-mail, token, PIN ou corpo de requisição
vá parar no log de produção. A proteção depende de cada linha escrita, e um
`console.error(e)` com objeto de requisição vaza dado pessoal (LGPD). Uma feature
com PIN ou credencial, como a Equipe, é exatamente onde isso morde.

**Onde se procurou:** `src/*.js`, `index.js`, `src/multi-bot.js:17-28` (o `pino`
existe só para o Baileys, silencioso).

**Proposta registrada?** Não — o padrão hoje é disciplina: logar código e nome do
erro, não o objeto (`src/servidor.js:3086`), e está escrito no §6 do CONVENCOES.

**Como fecha:** decisão do dono entre manter a disciplina documentada ou adotar
um logger com redaction.

---

### L-08 — Configuração sem módulo central · impacto MÉDIO

**O que falta:** `process.env` é lido direto em 10 arquivos, sem validação na
subida.

**Impacto:** variável de ambiente faltando ou com nome errado só aparece em
execução, no módulo que a usa, às vezes horas depois do deploy (por exemplo, o
e-mail vira no-op em silêncio). Uma feature nova com variável própria não tem
lugar canônico para declará-la.

**Onde se procurou:** `src/*.js`, `index.js`, `src/db.js:6-11`.

**Proposta registrada?** Não — centralizar exige refatorar arquivos existentes.

**Como fecha:** decisão do dono.

---

### L-09 — Integração não roda em PR · impacto MÉDIO

**O que falta:** o passo `npm run test:integracao` só roda em `main` ou em disparo
manual.

**Impacto:** regressão de rota, transação ou isolamento entre empresas só é pega
depois do merge na `main`. Se o fluxo passar a usar PR (mergex), o portão do PR
não inclui banco real.

**Onde se procurou:** `.github/workflows/test.yml:31-44`.

**Proposta registrada?** Não.

**Como fecha:** decisão do dono de rodar a integração em PR (custo: cerca de 6
minutos e uso do projeto descartável).

---

### L-10 — "Um teste só" na condição do CI · impacto MÉDIO

**O que falta:** o `npm run test:ci` roda a suíte inteira; não há forma declarada
de rodar um arquivo só sem o `.env` local.

**Impacto:** um teste novo que dependa sem querer de uma variável do `.env` passa
isolado no notebook e quebra no CI e no pre-push. Foi o que deixou a suíte
vermelha no GitHub por cinco dias em agosto.

**Onde se procurou:** `scripts/test-ci.js`, `package.json:14-20`.

**Proposta registrada?** Não.

**Como fecha:** o `test:ci` aceitar um caminho de arquivo, ou a regra de sempre
rodar o `test:ci` inteiro antes de declarar pronto (já escrita no §2).

---

### L-11 — Patch exato do Postgres · impacto BAIXO

**O que falta:** o major 17 está em `supabase/config.toml:36`; o patch só aparece
em `supabase/.temp`, ignorado pelo git.

**Impacto:** o cartucho de migração segura raciocina só pelo major 17. Um
comportamento que mude entre patches não é detectável pelo repositório.

**Onde se procurou:** `supabase/config.toml`, `supabase/.gitignore:3`,
`.github/workflows/backup.yml:44`.

**Proposta registrada?** Não.

**Como fecha:** registrar o patch do projeto de produção num doc versionado.

---

### L-12 — `agente-impressora/` sem convenção nem CI · impacto MÉDIO

**O que falta:** o pacote Electron tem lock e scripts próprios (`start`, `test`,
`dist`), mas o código não foi analisado nesta detecção e nenhum workflow o roda.

**Impacto:** as convenções deste repositório não valem para ele, e uma mudança lá
não tem portão automático. Uma task que mexa no agente não tem padrão de teste
nem comando confirmado (o PERFIL diz que `node --test test/` falha em algumas
versões do Node, o que não foi verificado).

**Onde se procurou:** `agente-impressora/package.json:7-19`, `.github/workflows/*`.

**Proposta registrada?** Não.

**Como fecha:** rodar o stackx dentro de `agente-impressora/` quando houver task
nele.

---

## Limitações da detecção

- O código de `agente-impressora/` não foi varrido (só manifesto e scripts).
- Nenhum comando além de `npm run check` foi executado para confirmação (226
  arquivos sem erro de sintaxe). `npm test` e `test:integracao` não foram rodados
  nesta detecção.
- O `docs/legado/PERFIL.md` (2026-09-05) está atrasado em versões, contagem de
  rotas e no script `migrar-convenios`, que não existe mais. Vale rodar a
  atualização do PERFIL pelo legadox, se ele for reinstalado.

---

## Lacunas fechadas

| Data | ID | Como fechou |
| ---- | -- | ----------- |
