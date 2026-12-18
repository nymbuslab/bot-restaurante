---
expx_schema: 1
expx_tool: sprintx
kind: orquestrador
trabalho_id: equipe
titulo: Equipe com usuarios papeis permissoes e PIN
tipo_trabalho: feature
tipo_ocorrencia: null
estagio: f6
status: concluida
criado_em: 2026-12-11
atualizado_em: 2026-12-17
concluido_em: 2026-12-17
sprints: [sprint-01, sprint-02, sprint-03, sprint-04, sprint-05, sprint-06]
caminho_critico: [F-01.1, F-02.1, F-02.2, F-03.1, F-03.2, F-04.1, F-04.2, F-04.3, F-05.1, F-05.2, F-06.1]
modulo_afetado: [rotas, dominio, banco, front, testes, documentacao]
arquivos_alterados: [.env.test.example, CLAUDE.md, PROGRESSO.md, design/UI.md, design/canvas/equipe/implementado/, docs/arquitetura/arquitetura.md, docs/arquitetura/modelo-dados.md, docs/equipe.md, docs/lgpd/ropa.md, docs/planos-e-frete.md, docs/sprintx/features/equipe/FECHAMENTO.md, docs/sprintx/features/equipe/RELATORIO-TESTES.md, public/admin.html, public/app.js, public/contas-receber.js, public/equipe-papeis.js, public/equipe-permissoes.js, public/equipe-sessao.js, public/equipe.js, public/relatorio-caixa.js, public/style.css, scripts/semear-homologacao-equipe.js, scripts/test-integracao.js, src/auditoria-operacional.js, src/autorizacao.js, src/caixa.js, src/contas-receber.js, src/empresas.js, src/equipe-pin.js, src/equipe-rastro.js, src/equipe.js, src/mesas-db.js, src/pdv.js, src/pedidos.js, src/servidor.js, src/validacao.js, supabase/migrations/20261211120000_equipe.sql, test/autorizacao.test.js, test/caixa-por-operador.test.js, test/contas-vencidas-front.test.js, test/contas-vencidas.test.js, test/empresas-equipe-ligada.test.js, test/equipe-autorizacao-front.test.js, test/equipe-botoes-sensiveis.test.js, test/equipe-log-sem-segredo.test.js, test/equipe-menu.test.js, test/equipe-migracao.test.js, test/equipe-papeis-front.test.js, test/equipe-papeis.test.js, test/equipe-permissoes.test.js, test/equipe-pin.test.js, test/equipe-rastro-front.test.js, test/equipe-sessao.test.js, test/equipe-usuarios.test.js, test/equipe.test.js, test/integracao/ajuda/app.js, test/integracao/ajuda/equipe-loja.js, test/integracao/ajuda/equipe.js, test/integracao/ajuda/migracao-equipe.js, test/integracao/contas-vencidas-config.test.js, test/integracao/contas-vencidas.test.js, test/integracao/empresas-equipe-ligada.test.js, test/integracao/equipe-a-prazo.test.js, test/integracao/equipe-autorizar.test.js, test/integracao/equipe-caixa-operador.test.js, test/integracao/equipe-cancelar.test.js, test/integracao/equipe-comanda-permissoes.test.js, test/integracao/equipe-criado-por.test.js, test/integracao/equipe-desconto.test.js, test/integracao/equipe-desligada.test.js, test/integracao/equipe-estornos.test.js, test/integracao/equipe-fechamento-operador.test.js, test/integracao/equipe-harness.test.js, test/integracao/equipe-identidade.test.js, test/integracao/equipe-identificar.test.js, test/integracao/equipe-isolamento.test.js, test/integracao/equipe-ligar.test.js, test/integracao/equipe-log-sem-segredo.test.js, test/integracao/equipe-logout.test.js, test/integracao/equipe-papeis-editar.test.js, test/integracao/equipe-papeis.test.js, test/integracao/equipe-pin.test.js, test/integracao/equipe-porteiro-autorizacao.test.js, test/integracao/equipe-porteiro.test.js, test/integracao/equipe-rotas-identificar.test.js, test/integracao/equipe-rotas-ligar.test.js, test/integracao/equipe-rotas-papeis.test.js, test/integracao/equipe-rotas-permissao.test.js, test/integracao/equipe-rotas-recuperar.test.js, test/integracao/equipe-rotas-usuarios.test.js, test/integracao/equipe-sangria.test.js, test/integracao/equipe-schema.test.js, test/integracao/equipe-sessao.test.js, test/integracao/equipe-titulos-autorizacao.test.js, test/integracao/equipe-usuarios-remover.test.js, test/integracao/equipe-usuarios.test.js, test/permissoes-rotas.test.js, test/runner-integracao-filtro.test.js, test/semear-homologacao-equipe.test.js]
palavras_chave: [equipe, permissoes, papeis, pin, autorizacao, sessao, rastreio, caixa]
worktree: null
---

# Orquestrador — equipe

> Porta de entrada da execução. Escrito para quem abriu o repositório agora e não sabe nada. Só caminhos relativos; nunca o valor de um segredo.

## 1. Objetivo

Hoje todo mundo entra no painel com o e-mail do dono e nada registra quem fez o quê. A Equipe, que o dono liga quando quiser, mantém o login pelo e-mail e acrescenta um modal com nome e PIN de 6 dígitos que identifica a pessoa. Cada papel (Admin, Supervisor, Atendente e Garçom) tem permissões por tela e ação, e as seis ações sensíveis pedem o PIN de quem pode autorizar. Pedidos, vendas, comandas e caixa passam a gravar quem fez e quem autorizou. Com a Equipe desligada, tudo continua como hoje.

## 2. Mapa e ordem de leitura

1. Este arquivo (`ORQUESTRADOR.md`).
2. `00-DECISOES.md`: são 47 decisões (D-00 a D-46), mais a tabela de permissões padrão e o catálogo de 30 permissões (D-25 e D-29), o mapa rota→permissão (D-32) e o schema da migração (D-39).
3. `base/00-INDICE.md` e os arquivos da base que ele lista. `base/00-LACUNAS.md` lista o que não foi encontrado.
4. `sprint-01/tasks.md`. É uma sprint de fase única, então vai condensada num arquivo só.
5. `sprint-02/` a `sprint-05/`, cada uma em `sprint.md`, `fases.md` e `tasks.md`.
6. `sprint-06/tasks.md`, também condensada.
7. `00-BLOQUEIOS.md`, com os bloqueios registrados durante a execução.
8. `00-AUDITORIA.md`, com os achados MÉDIA e BAIXA que continuarem válidos depois da F5.
9. Documento de premissas: [docs/equipe.md](../../../equipe.md). Convenções técnicas: [docs/stack/CONVENCOES.md](../../../stack/CONVENCOES.md).

## 3. Rota de execução

Nenhuma fase do plano foi declarada paralela a outra. As fases rodam em sequência e cada sprint só começa depois do critério de saída da anterior. O paralelismo fica só dentro das fases, entre as tarefas marcadas como `paralelizavel: true`:

- **Sprint 01**, capacidade de testar: F-01.1. T-01.01, T-01.02 e T-01.03 rodam em paralelo e T-01.04 espera T-01.02 e T-01.03.
- **Sprint 02**, domínio: F-02.1 → F-02.2. Na F-02.1, T-02.01, T-02.02, T-02.04 e T-02.05 rodam em paralelo, e a T-02.03 espera a T-02.01 (catálogo). A F-02.2 é uma cadeia de T-02.06 a T-02.12, que depende de T-02.01, e T-02.10 também depende de T-02.04.
- **Sprint 03**, servidor: F-03.1 → F-03.2. É uma cadeia T-03.01 → T-03.05 → T-03.11 → T-03.06 → T-03.09, que mexem em `src/servidor.js`. A T-03.10, só de teste, depende da T-03.08 e não depende da T-03.09.
- **Sprint 04**, autorização e rastreio: F-04.1 → F-04.2 → F-04.3. É uma cadeia T-04.01 → T-04.04 → T-04.12 → T-04.05 → T-04.11.
- **Portão antes da sprint 05 (D-27, D-34):** o arquivo `design/canvas/equipe/APROVADO.md` precisa existir, com a data da aprovação do dono e os 5 identificadores fixos de D-43: `identificacao` (modal de identificação), `rodape-menu` (rodapé do menu), `autorizacao` (modal de autorização), `papeis-permissoes` (papéis e permissões com desconto) e `dias-vencido` (dias de vencido). As pranchetas antigas da pasta não contam. A T-05.00 confere isso. Sem o arquivo, ela vai para `00-BLOQUEIOS.md` e a sprint não começa. Isso é um bloqueio, não uma pergunta ao dono.
- **Sprint 05**, telas: F-05.1 → F-05.2. É uma cadeia T-05.00 (portão e semente da homologação) → T-05.03 → T-05.11 → T-05.04 → T-05.10. As tarefas dividem `public/admin.html`, `public/app.js` e `public/style.css`; a T-05.11 também altera `src/servidor.js` e `public/contas-receber.js`.
- **Sprint 06**, fechamento: F-06.1. T-06.01, T-06.02 e T-06.03 rodam em paralelo, e T-06.04 espera as três.

**Caminho crítico (fases):** F-01.1 → F-02.1 → F-02.2 → F-03.1 → F-03.2 → F-04.1 → F-04.2 → F-04.3 → F-05.1 → F-05.2 → F-06.1.

**Caminho crítico (tasks):** T-01.02 → T-01.04 → T-02.01 → T-02.06 → T-02.07 → T-02.08 → T-02.09 → T-02.10 → T-02.11 → T-02.12 → T-03.01 → … → T-03.05 → T-03.11 → T-03.06 → … → T-03.09 → T-04.01 → … → T-04.04 → T-04.12 → T-04.05 → … → T-04.11 → T-05.00 → … → T-05.03 → T-05.11 → T-05.04 → … → T-05.10 → T-06.01 → T-06.04.

## 4. Ferramentas

- **MCPs / SDKs:** nenhum MCP. Usamos as bibliotecas que já estão em `package.json`: `pg` via `src/db.js`, `bcryptjs` para o hash do PIN, `jose` (já usado no `exigeAuth`) e `express-rate-limit` via `limitador()`. Nenhuma dependência nova.
- **Testes unitários:** `npm test`. Para um arquivo só: `node --test test/<arquivo>.test.js`.
- **Suíte sem segredo (igual ao CI):** `npm run test:ci`.
- **Integração contra o banco descartável:** `npm run test:integracao`. A partir da T-01.01, `npm run test:integracao -- <termo>` roda só os arquivos com aquele termo no nome (D-31). A bateria inteira leva cerca de 6 minutos e roda no fechamento de cada sprint.
- **Lint:** NÃO EXISTE NO PROJETO.
- **Typecheck:** NÃO EXISTE NO PROJETO. O papel de "build passa" fica com `npm run check`, uma varredura de sintaxe.
- **Painel de homologação:** `node scripts/semear-homologacao-equipe.js` (T-05.00) prepara a empresa de teste, e depois `npm run dev`, que sobe em 127.0.0.1:3001 com o `.env.test`. A validação visual usa a skill `playwright-cli` com o navegador visível, em 1440 e 390 px.
- **Migração:** `supabase/migrations/20261211120000_equipe.sql`, com o schema da D-39, é aplicada **só no banco de teste**, pelo apoio `test/integracao/ajuda/equipe.js` com `pg_advisory_lock`. Em produção ela roda antes do deploy do código (D-38). Nunca rodar `npx supabase db push` a partir da raiz, porque o `.env` aponta para produção (D-23). A produção é um passo separado depois do merge e precisa de aprovação do dono (D-13).
- **Segredos:** `BANCO_DE_TESTE`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PAINEL_LOJA_EMAIL`, `PAINEL_LOJA_SENHA`, `EQUIPE_PIN_ADMIN`, `EQUIPE_PIN_SUPERVISOR`, `EQUIPE_PIN_ATENDENTE` e `EQUIPE_PIN_GARCOM` ficam no `.env.test` da raiz (todas presentes desde 2026-12-15; os PINs foram gerados ao acaso, D-42), que é local e fica fora do git (modelo em `.env.test.example`). O `.env` é de produção e não é usado nesta feature. Nunca escreva valores.

## 5. Agentes

- **Implementador:** escreve primeiro os dois testes da task, vê os dois falharem e implementa até passarem.
- **Revisor de testes:** antes de aceitar o verde, responde se o teste falharia com uma implementação errada. Se não falharia, o teste volta. Pode ser o agente `revisor-testes`, só de leitura, quando ele existir no harness.
- **Auditor de aceite:** confere de fato o `criterio_aceite` da task antes de permitir `status: concluida`.

**Agente único:** assume os três papéis em sequência dentro de cada task, nessa ordem. Cada papel é um portão: só passa ao seguinte depois de fechar o anterior.

## 6. Regras de autonomia

1. Não pergunte nada e não peça autorização para nada.
2. O teste vem sempre antes do código.
3. Uma task só é `concluida` com o teste de integração e o funcional passando e o `criterio_aceite` conferido. Não existe "concluído com ressalva".
4. Dúvida nova ou pré-requisito faltando, incluindo prancheta ausente antes da sprint 05: registre em `00-BLOQUEIOS.md` (`B-NN | task | bloqueio | o que destravaria`), marque a task como `bloqueada` e pule para a próxima paralelizável. Nunca pare para esperar.
5. Só rode em paralelo o que o plano declarou paralelizável. A execução nunca decide paralelismo.
6. Atualize o `status` em `tasks.md` a cada transição. Ao concluir, acrescente a data e o resultado da suíte.
7. Critério de saída de fase ou de sprint não atendido significa que não avança.
8. Regras do projeto que valem em toda task:
   - transação só por `db.comTransacao`;
   - tabela nova com RLS ligado e `revoke` de `anon` e `authenticated`;
   - todo limitador passa por `limitador()`;
   - nenhum script nem handler inline no HTML;
   - textos ao usuário com a voz da skill `copy-nymbus`, sem travessão como conector;
   - PIN, token e `pin_hash` nunca em log nem em resposta.

## 7. Definição de pronto global

- As 55 tasks das 6 sprints estão `concluida`, e `00-BLOQUEIOS.md` não tem bloqueio aberto.
- `npm run check` roda sem erro, `npm run test:ci` termina com 0 failed e `npm run test:integracao` (a bateria inteira) também, no banco de teste (D-13).
- A Equipe foi validada no painel de homologação em 1440 e 390 px, com prints em `design/canvas/equipe/implementado/` e o relatório de testes em `docs/sprintx/features/equipe/RELATORIO-TESTES.md`, sem problema crítico ou alto aberto (D-13).
- O teste de vazamento entre empresas (`test/integracao/equipe-isolamento.test.js`) e o de Equipe desligada (`test/integracao/equipe-desligada.test.js`) passam.
- `docs/lgpd/ropa.md`, `docs/arquitetura/modelo-dados.md`, `CLAUDE.md`, `docs/equipe.md` e `design/UI.md` refletem o código real.
- `FECHAMENTO.md` está gravado, e `arquivos_alterados` deste arquivo está preenchido.
- Fora do pronto, como passo separado e com aprovação do dono: aplicar a migração em produção e publicar.

## 8. Como retomar uma sessão interrompida

1. Leia este arquivo inteiro.
2. Leia o `status` de cada task em cada `sprint-NN/tasks.md`.
3. Leia `00-BLOQUEIOS.md`.
4. Continue da primeira task `pendente` ou `em_andamento` cujas dependências (`depende_de`) estão todas `concluida`. Ignore as `bloqueada` até o bloqueio registrado ser resolvido.
5. Trabalhe na branch `feature/equipe`, na pasta normal do projeto, sem worktree (decisão do dono).
