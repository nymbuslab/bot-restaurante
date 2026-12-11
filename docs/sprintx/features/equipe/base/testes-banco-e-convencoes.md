# Testes, banco e convenções que a Equipe precisa seguir

## Contrato de entrada

- **Testes rápidos:** `npm test` (runner `node:test`, sem dependência), `npm run check` (sintaxe) e `npm run test:ci` (suíte a partir de pasta vazia, sem `.env`). `src/db.js` recusa banco dentro do runner (`NODE_TEST_CONTEXT`); stub de `db.query`/`db.pool.connect` (`CLAUDE.md`, "Como rodar").
- **Integração:** `npm run test:integracao` sobe o Express numa porta livre e fala HTTP com um Postgres real descartável (`.env.test`), em `test/integracao/`; recusa rodar se `.env.test` apontar para o projeto do `.env` ou sem `BANCO_DE_TESTE=1` (`CLAUDE.md`). Ajudantes em `test/integracao/ajuda/`: `app.js` (`subir`, `derrubar`, `pedir`), `tenant.js` (`criarEmpresa`, `prepararLoja`, `cardapioDeUmItem`, `limparTudo`), `movimentos-caixa.js`, `fila.js`, `estoque-custos.js`, `ambiente.js`.
- Baterias existentes que tocam as áreas da Equipe: `isolamento.test.js`, `caixa.test.js`, `pdv.test.js`, `mesas.test.js`, `comandas-abertas.test.js`, `contas-receber.test.js` (em `test/integracao/`).
- **Tabela nova:** `enable row level security` + `revoke all ... from anon, authenticated` (modelo `20260716120000_rls_hardening_2.sql`); RLS sem policy é deny-all deliberado (`CLAUDE.md`, Convenções).
- **Transação:** só `db.comTransacao(async (client) => ...)`; quem lança no caixa trava o caixa dentro da transação, na ordem caixa → mesa/estoque → pedido; `test/transacao-unica` reprova `BEGIN` ou `pool.connect()` fora de `src/db.js` (`CLAUDE.md`).
- **Dependência de hash:** `bcryptjs` `^3.0.3` já está em `package.json` (`dependencies`).

## Contrato de saída

- Convenções formais com evidência em `docs/stack/CONVENCOES.md`; lacunas em `docs/stack/LACUNAS.md` (12 lacunas, L-01 a L-12).

## Limites e cotas

- Bateria de integração inteira: cerca de 6 minutos (`PROGRESSO.md`, frente PDV, tarefa de provar a Entrega).
- Última suíte registrada: `test:ci` 832/832 e `test:integracao` 175/175 (`PROGRESSO.md`, Concluído de 2026-12-09).

## Erros conhecidos e tratamento

- **L-01 (ALTO):** `npx supabase db push` a partir da raiz aplica no projeto do `.env`, que é produção; o banco descartável tem histórico de migrações divergente (seis aplicadas à mão) e recusa `db push` (`docs/stack/LACUNAS.md`; `PROGRESSO.md`, frente Estoque e custos).
- **L-07 (ALTO):** log sem redaction, `console.*` em 144 pontos; nada impede que telefone, e-mail, token, PIN ou corpo de requisição vá para o log (`docs/stack/LACUNAS.md:154-160`).
- Pré-push: `.githooks/` roda `npm run test:ci` (`CLAUDE.md`).

## Riscos para a nossa implementação

- A Equipe cria tabelas novas: precisa do bloco de hardening e de teste de vazamento entre empresas (`CLAUDE.md`; regra global de SaaS).
- Aplicar a migração no banco descartável esbarra no histórico divergente (L-01 e tarefa aberta de `migration repair`).
- PIN e nome do funcionário não podem ir para log (L-07). Nome do funcionário é dado pessoal e precisa entrar no inventário de tratamentos.
- O inventário LGPD (`docs/lgpd/ropa.md`) hoje fala em "ID do operador" só em Contas a Receber (linha 31); não há atividade de tratamento para funcionários. A tentativa anterior chegou a ter atividades 10/11 de Equipe/Atividades (`docs/progresso/concluido-2026-T3.md:415-418`), removidas depois.

## Fonte

`CLAUDE.md` (Como rodar, Convenções); `docs/stack/LACUNAS.md:34, 154-160`; `docs/lgpd/ropa.md:14, 31`; `package.json` (dependencies); `ls test/integracao`, `test/integracao/ajuda/*.js`; `PROGRESSO.md`; `docs/progresso/concluido-2026-T3.md:415-418`, acessados em 2026-12-11.
