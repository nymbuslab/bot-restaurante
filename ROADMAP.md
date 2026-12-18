---
doc: roadmap
titulo: Roadmap
proposito: Direção futura do produto, por prioridade.
distincao: Futuro aqui; presente no PROGRESSO.md; entregue no CHANGELOG.md.
manutencao: Revisar ao fim de uma fase ou antes de etapa grande. A direção atual está em "Agora"; as seções P1/P2 guardam o registro do que já foi entregue.
atualizado: 2026-12-15
relacionados: [PROGRESSO.md, CHANGELOG.md]
---

# Roadmap

Direção do produto. O que está planejado, por prioridade.

## Visão

Plataforma SaaS multi-tenant de **gestão para restaurantes**: pedidos, PDV, caixa, mesas e cardápio,
sem comissão por pedido. O WhatsApp é **um canal de entrada**, não a promessa central: o bot manda o
link do cardápio, o cliente monta o pedido na web e ele entra no sistema.

> **Reposicionamento (2026-07-30):** o produto passou a se vender como sistema de gestão do restaurante,
> com o bot como complemento. Landing, login e a skill `copy-nymbus` já seguem essa linha. Antes a visão
> aqui dizia "plataforma para restaurantes receberem pedidos via WhatsApp".

O ciclo do pedido (preparo, status, entrega) segue **fora do escopo**, gerenciado pelo sistema do
restaurante.

> **Implementado (2026-06-17):** o pedido **conversacional** foi **substituído** por um **cardápio web
> linkado** — o bot manda o link e o cliente monta/finaliza na web. Ver *"Cardápio web como canal de
> pedido"* no fim deste arquivo.

## Agora (dezembro de 2026)

- **Revisão visual do produto por etapas.** A página inicial V2 e o login já estão publicados e servem de referência. Toda nova tela ou componente segue o [padrão visual da Nymbus](design/PADRAO-VISUAL.md) desde o primeiro desenho. As telas existentes serão revistas por fluxo, com protótipo, aprovação, implementação e validação antes de avançar. A ordem dos módulos será definida com o dono do produto.

- **Dashboard de lucratividade:** registro histórico, cálculo, API e painel validados; publicado para todos os restaurantes na v196. Próxima etapa: homologação autenticada em produção. Ver [docs/dashboard-lucratividade.md](docs/dashboard-lucratividade.md).

- **Equipe:** seis sprints concluídas, publicada na v192, com caixa por responsável e troca de operador na v193. Próxima etapa: homologação autenticada com a conta de teste, conferência com a cliente e integração do PR #34 à `main`. Ver [docs/equipe.md](docs/equipe.md).
- **Compras e custos:** Sprint 05, compras com confirmação que atualiza estoque, custo e financeiro de uma vez. Depois, Insumos e ficha técnica (Split de Produtos 4/4). Ver [docs/estoque-e-custos/](docs/estoque-e-custos/README.md).
- **Contas a Receber:** em produção no Plano Completo, acompanhar a primeira operação real.
- **Segurança do master:** MFA obrigatório do super-admin.
- **Impressão por rede:** TCP 9100 no agente, quando houver impressora para testar.

As seções P1 e P2 abaixo são registro do que já foi entregue.

## Fora de escopo

> **Nota (2026-06-17):** os itens abaixo sobre **ciclo do pedido, cozinha e pagamento** estão **em
> reavaliação** dado o objetivo de evoluir para um sistema de restaurante — ver *"Avaliação: evoluir
> para sistema de restaurante"* no fim deste arquivo. A decisão original abaixo continua valendo até
> que o novo escopo seja aprovado.

- Notificação de pedidos para cozinha via bot — o restaurante usa seu próprio sistema
- Gestão de ciclo do pedido (preparando, saiu para entrega, entregue) pelo bot
- Integração com sistemas de pagamento online (por ora, apenas informa forma de pagamento)
- **Botões de status do pedido no painel** (preparando / entregue / cancelado) — **decidido fora de
  escopo**. O valor real (comunicar o cliente) já é entregue pelo botão **"Avisar cliente"**
  (pedido pronto — entrega/retirada). Gerenciar o ciclo do pedido contradiz a premissa do
  produto: o bot é **porta de entrada**, o andamento fica no sistema próprio do restaurante.
- **Taxa de entrega por bairro/CEP** — **revertido, saiu do fora de escopo.** As duas modalidades
  foram implementadas no **Plano Completo**: **(b) por raio/km via geocoding** (Geoapify + Haversine +
  faixas por km; CEP+número no checkout, `CHANGELOG.md` v0.27.0) e **(a) por bairro cadastrado**
  (bairro→valor fixo, match exato normalizado, sem geocode; `CHANGELOG.md` v0.81.0, entregue em
  2026-07-07). O receio de "manutenção infinita por tenant" não se confirmou: o cadastro é do próprio
  dono e vale no cardápio web e no PDV. Segue fora de escopo só **(c) geolocalização por IP**, inviável
  porque não há IP do cliente numa conversa de WhatsApp. O **Essencial** mantém **taxa única por tenant**.
  Ver [docs/planos-e-frete.md](docs/planos-e-frete.md).

---

## P1 — Próximas funcionalidades prioritárias

- [x] **Painel de super-admin** — ✅ **concluído**: master no Supabase Auth por allowlist de e-mail (`SUPERADMIN_EMAIL` como bootstrap), tela `/admin-master` para listar/criar/suspender/reativar/excluir tenants, gerir plano/cortesia, editar configurações da plataforma e acompanhar métricas/monitoramento. Ver `CHANGELOG.md` e `PROGRESSO.md`

**Robustez para produto comercial** (levantado na revisão de arquitetura "crescer e vender"):

- [x] **Migração SQLite → Supabase (Postgres + Auth)** — ✅ **concluído**: dados em Postgres gerenciado (empresas/pedidos/config/cardápio), schema versionado em `supabase/migrations/`, isolamento por `empresa_id` (+ RLS). Ver `CHANGELOG.md` v0.16.0.
- [x] **Hash de senha com bcrypt/argon2** — ✅ **resolvido pelo Supabase Auth** (senha em bcrypt no `auth.users`; login de restaurante e master não usam mais SHA-256 próprio). Ver `CHANGELOG.md` v0.16.0 e v0.28.0.
- [x] **Sessão persistente (não deslogar no deploy)** — ✅ **resolvido pelo Supabase Auth** (sessão é JWT + refresh; no restaurante o refresh fica em cookie httpOnly, e no master em `sessionStorage` por escolha de segurança). Ver `CHANGELOG.md` v0.16.0, v0.26.0 e v0.96.0.
- [x] **App stateless (sessões + imagens fora do disco)** — ✅ **concluído**: sessões do WhatsApp no Postgres (`wa_auth` + adapter `wa-auth.js`), imagens no Supabase Storage (bucket `cardapio`). O app não grava nada em disco → dispensa volume persistente e habilita múltiplas instâncias. Ver `CHANGELOG.md` v0.17.0.
- [x] **Validar JWT localmente** — ✅ **concluído**: `exigeAuth` valida o JWT pelo JWKS público do Supabase (ES256), sem ida à rede por request (fallback para `getUser` em erro). Ver `CHANGELOG.md` v0.17.0.

**Testes de integração (3 etapas)** — o projeto tinha 504 testes e nenhum executava uma rota:
os que pareciam testar API liam o `src/servidor.js` como texto e conferiam por expressão
regular. A linha de trabalho fecha essa lacuna contra um Postgres real, em projeto Supabase
descartável.

- [x] **Etapa 1 — encanamento + os dois testes de maior valor** — ✅ **concluída** (2026-08-27):
  `npm run test:integracao`, trava de duas camadas contra rodar em produção (ensaiada), empresa
  descartável criada e limpa por teste, isolamento entre empresas e recálculo de preço do
  cardápio web. 11 casos. Ver `PROGRESSO.md`.
- [x] **Etapa 2 — o dinheiro e o salão** — ✅ **concluída** (2026-08-28): caixa, PDV com baixa
  de estoque e mesas, mais o cruzamento das duas features (o caixa não fecha com mesa aberta).
  28 casos novos, 39 no total. Ver `PROGRESSO.md`.
- [x] **Etapa 3 — Stripe e bot** — ✅ **concluída** (2026-08-29): Stripe em modo de teste com
  SetupIntent, assinatura real, evento `customer.subscription.created` assinado e dedup do webhook;
  o WhatsApp real fica de fora por decisão registrada, e o simulador cobre a máquina de estados da
  conversa. 3 casos novos, 42 no total. Ver `PROGRESSO.md`.
- [x] **Levar ao CI** — ✅ **concluído** (2026-08-29): `npm run test:integracao` roda no GitHub
  Actions na `main` e por `workflow_dispatch`, usando Supabase descartável e Stripe test-mode via
  secrets `INTEGRACAO_*`.

(Os dois itens *funcionais* que já estiveram aqui — botões de status do pedido e taxa por bairro/CEP — foram decididos como **fora de escopo**; ver a seção acima.)

## P2 — Melhorias de produto

- [x] **Pergunta de bebida configurável** — ✅ **concluído**: toggle no painel (Configurações → Comportamento do bot); `config.atendimento.perguntarBebida`, default ligado. Ver `CHANGELOG.md` v0.12.0.
- [x] **Observação configurável** — ✅ **concluído**: toggle no painel; `config.atendimento.perguntarObservacao`, default ligado. Ver `CHANGELOG.md` v0.12.0.
- [x] **HTTPS em produção** — ✅ **resolvido no Fly.io**: certificado TLS gerenciado pela
  plataforma no domínio `.fly.dev` + `force_https = true` no `fly.toml` (redirect http→https).
  Sem config manual. Ressalva: em **VPS/local** o HTTPS depende do operador (Nginx + TLS).
- [x] **(P0) Backup restaurável de produção** — ✅ **resolvido em 2026-09-16**: sem Supabase Pro,
  proteção própria via `.github/workflows/backup.yml` (diário, 04:00 BRT) — `pg_dump` (schema
  `public`, `--no-privileges`) + todo o bucket `cardapio` do Storage, empacotados, criptografados
  com `age` e enviados ao Cloudflare R2 (`scripts/backup.js`). Restauração ensaiada de ponta a
  ponta contra o projeto Supabase de testes (`scripts/restaurar-backup.js`): dados reais
  conferidos (tabelas, `empresas` e `pedidos` com contagem batendo). Detalhe em
  [docs/gotchas.md](docs/gotchas.md).
- [x] **Exibição de preço com opcional (bot)** — ✅ **concluído**: no resumo/confirmação, item com opcionais mostra preço base + opcionais + `subtotal` (itálico); sem opcional fica em 1 linha. Só texto (`fluxo.js`, helper `linhasItemPedido`); cálculo e total finais inalterados. Ver `CHANGELOG.md` v0.11.3.
- [x] **Saudação com carrinho aberto (bot)** — ✅ **concluído**: saudação com carrinho não-vazio pergunta *continuar* (mantém) ou *recomeçar* (zera), em vez de retomar o carrinho silenciosamente. Estado `CONFIRMA_REINICIO` em `fluxo.js`. Ver `CHANGELOG.md` v0.12.1.
- [x] **Onboarding via wizard de cadastro** — ✅ **concluído**: cadastro em 4 etapas (Conta → Dados → Horário → Entrega → painel), reusando `POST /api/cadastro`+`/api/login` (etapa 1) e `PUT /api/config` (etapas 2–4, persistência incremental). Dados obrigatório; horário/entrega puláveis; abandono cai direto no painel no próximo login. Trajeto anterior: a barra-guia no painel (v0.14.0) foi revertida (v0.14.1) e o flag `config.onboardingConcluido`/rota `POST /api/onboarding/concluir` (código morto) foram removidos. Ver `CHANGELOG.md` v0.15.0.

## P3 — Ideias futuras (sem compromisso)

- [ ] **WhatsApp: biblioteca não-oficial → API Oficial (Cloud API)** — hoje roda via **Baileys**
  (não-oficial, WebSocket; substituiu o `whatsapp-web.js`/Chromium por instabilidade — QR
  parava de gerar quando o WhatsApp Web mudava). Baileys é mais leve e estável, **mas continua
  não-oficial** (pode quebrar quando o WhatsApp muda; risco de bloqueio do número). A **Cloud
  API** da Meta é o caminho de produção séria: estável e sem banimento, porém tem **custo por
  conversa**, exige **Meta Business + templates aprovados** e muda o onboarding (cada número
  habilitado na API). **Migrar quando houver tração** (clientes pagando) — é reescrita +
  burocracia, prematuro antes disso.
- [x] Relatórios de pedidos por período no painel — ✅ **concluído** (no redesign de Pedidos): seletor de período (Hoje / 7 dias / Personalizado) + métricas reais (total de pedidos, média diária, ticket médio e comparativo vs período anterior) + **export CSV** dos pedidos filtrados (botão Exportar; ver `CHANGELOG.md` v0.22.4)
- [x] Cardápio com imagens dos itens — ✅ **concluído** (upload no editor modal + exibição em cards na lista; ver `CHANGELOG.md` v0.4.0)
- [x] Redesign visual completo (Nymbus Pedidos) — ✅ **concluído**: shell (sidebar/bottom-nav), Pedidos, Cardápio, Conexão, Configurações, Simulador e Login/Cadastro, todos fiéis aos protótipos. Ver `CHANGELOG.md` v0.4.0, v0.7.0 e v0.8.0
- [x] **Integração com sistemas de PDV / impressora de cupom** — ✅ **entregue**: aba **PDV** (venda no balcão) + app desktop **Nymbus Impressora** imprimindo automaticamente todos os fluxos (delivery/PDV/Mesas/Caixa) via fila genérica. Ver `CHANGELOG.md` v0.49.0 (PDV) e v0.59.0/0.62.0 (agente como único canal de impressão).
- [ ] **Formas de Pagamento configuráveis + taxa por forma (recebimento líquido)** — aba dedicada em
  Configurações pra gerir as formas (hoje editáveis como lista simples em `config.pagamentos`),
  com **granularidade Crédito/Débito/Pix** e **taxa (%) por forma** que a administradora cobra.
  Habilita **relatórios de recebimento líquido** (bruto − taxa = base de recebimento). Separar a
  forma **grossa** que o cliente escolhe no cardápio (Dinheiro/Cartão/Pix) da forma **detalhada +
  taxa** usada pelo operador/relatório. Levantado em 2026-06-20 e mantido após o fechamento
  simplificado por forma — hoje o caixa já confere as formas configuradas, mas ainda não calcula
  recebimento líquido por taxa.
- [ ] **Caixa do dia — evolução (gaps de mercado)** — levantado em 2026-06-21 (pesquisa de boas
  práticas de PDV/frente de caixa BR). O que **já temos**: abertura com fundo+operador+observações,
  sangria/suprimento com motivo e imutáveis, recebimento por forma com estorno, fechamento
  simplificado por forma, **bloqueio de fechar com vendas a receber/mesa aberta**, relatório +
  histórico reabrível.
  **Gaps priorizados:**
  - **Segurança/integridade (baixo esforço):**
    - **Conferência cega (opcional):** no fechamento, esconder "Esperado"/"Diferença" até o operador
      confirmar a contagem (anti-fraude/anti-viés). Toggle em Configurações.
    - **Justificativa obrigatória quando há diferença** no fechamento (reusa a coluna `caixas.observacao`,
      hoje ociosa) — toda quebra documentada para auditoria.
    - **Limite de gaveta + alerta de sangria de segurança:** config `limiteGaveta`; aviso no painel
      quando o dinheiro em caixa passa do teto.
  - **P1:** **tolerância de divergência**
    configurável (não acusa falta/sobra abaixo de X); **fundo de troco no fechamento** (quanto fica de
    troco, sangra o resto); **relatório de quebras por período** (consolidado, hoje é por caixa).
  - **P2 (dependem de multi-usuário):** **múltiplos operadores + permissões/supervisor** (quem pode
    sangria/estorno/fechar; aprovação de divergência) — exige usuários/perfis por tenant (hoje 1 conta);
    **reabertura de caixa** com trilha de auditoria.
  - **Fora de escopo** (premissa: bot é porta de entrada): NFC-e/fiscal (SAT), controle de estoque,
    venda a prazo/fiado — ficam no sistema próprio do restaurante.
    > **Atualização (2026-06-29):** o **cancelamento de venda** saiu do "fora de escopo" — foi
    > **implementado** a pedido do dono como controle **anti-fraude** (CHANGELOG 0.60.0): cancelar um
    > pedido pago deduz no caixa **mantendo o rastro** (movimento `cancelamento`, não apaga o recebimento),
    > aparece no extrato e no relatório de fechamento. Estoque, fiado e fiscal seguem fora.
    > **Atualização (2026-08-15):** o **controle de estoque** saiu do "fora de escopo" e está
    > **entregue** (v0.92.0). A frase acima nasceu no contexto do caixa (o caixa não controla
    > estoque) e passou a contradizer o produto: estoque por item existe desde a v0.20, e a etapa
    > **3/4 do split de Produtos** entregou a visão consolidada, o histórico de movimentação e a
    > devolução no cancelamento. Ver [docs/arquitetura/modelo-dados.md](docs/arquitetura/modelo-dados.md) (modelo e regras)
    > e [docs/planos-e-frete.md](docs/planos-e-frete.md) (o que a tela faz e o gate de plano).
    > **Fiscal (NFC-e/SAT) e fiado seguem fora**, e o fiado foi inclusive removido do produto.
    > **Atualização (2026-12-04):** o **A Prazo (fiado)** voltou ao escopo com **Contas a Receber**, em
    > plano aprovado pelo dono em 2026-11-27 ([docs/sprintx/features/clientes-contas-receber/PLANO.md](docs/sprintx/features/clientes-contas-receber/PLANO.md)).
    > O cadastro de clientes está em produção. Contas a Receber e A Prazo estão disponíveis
    > para todos os restaurantes do Plano Completo desde 05/12/2026.
    > [Escopo e homologação](docs/sprintx/features/clientes-contas-receber/RECEBER.md).
    > Fiscal (NFC-e/SAT) segue fora.
  - Fontes (boas práticas BR): Conta Azul, Infovarejo, Comercial Mariano (POP fechamento), Soften,
    Planilha de Fluxo, CR Sistemas, RP Info, Eccosys.
- [ ] App mobile para o atendente receber pedidos
- [x] **Observabilidade / monitoramento** — ✅ **entregue**: aba **Monitoramento** no painel master — **Fase 1** (Banco/App/Bots/Fila ao vivo via `GET /api/admin/diagnostico` + log da causa dos 500 de auth) e **Fase 2** (tabela `incidentes` + histórico no painel) — mais **monitor de uptime externo** (UptimeRobot no `/health`, 2 camadas: cliente + app direto). Ver `CHANGELOG.md` v0.79.0.
- [x] **Limpeza ativa de sessões abandonadas (bot)** — ✅ **concluído**: `sessoes.limparExpiradas()` varre o Map e descarta as sessões inativas há +30min, agendada a cada 10min no `index.js` (no lugar da expiração só-lazy, que nunca limpava conversa abandonada). Sem mudança de comportamento; só libera RAM. Ver `CHANGELOG.md` v0.24.0.
- [x] **Resiliência: sair de processo/máquina única** — ✅ **encerrado (2026-06-18)**. Segue como **um processo Node numa máquina só**, por decisão — coberto pela auto-cura abaixo. Redundância real fica como nota de arquitetura, **fora de escopo** (sem plano de mexer).
  - [x] **Auto-cura concluída (2026-06-18)** — o app se recupera sozinho de qualquer travada: o Fly reinicia em crash; se travar "vivo" (event loop preso, segurado pelos guardas de erro do `index.js`), o **health check** (`GET /health` + `[[http_service.checks]]` no `fly.toml`, cutuca a cada 15s) **recicla a máquina**; e o job `restaurarBots()` (`index.js`, ~10s após o boot) **religa os bots** sem QR. Os guardas globais (`uncaughtException`/`unhandledRejection`) já impedem o erro de um bot de derrubar o processo (parte do isolamento de falha entre tenants).
  - [x] **Redundância real (múltiplas instâncias) — decidido NÃO fazer** (2026-06-18; reabrir só se houver volume). Nota de arquitetura p/ o futuro: o bloqueio NÃO é o SQLite (já migrado pra **Postgres/Supabase** desde a v0.16.0); é o **Baileys** — o WhatsApp aceita só **1 sessão ativa por número**, então N instâncias exigiriam "**dono por tenant**" (sharding) + cache compartilhado (`store.js`/`sessoes.js` são por processo, com pub/sub). Reescrita séria. Levantado na revisão "crescer e vender".

---

## Avaliação: evoluir para sistema de restaurante (2026-06-17)

Análise honesta a pedido do dono: a stack atual se comporta como um **sistema completo de
restaurante** (atendimento, produtos, venda, impressos de venda/cozinha, relatórios)?

**Veredito:** não — hoje é um **bot de captura de pedidos no WhatsApp + painel de gestão**,
escopado de propósito como "porta de entrada". Cobre bem **Atendimento** (bot completo) e
**parcialmente** Produtos/Venda/Relatórios; **não tem** impressão, cozinha (KDS), caixa, fiscal
nem venda presencial. Chegar em "completo" = praticamente **construir um PDV/ERP em volta** do
que existe.

Roadmap de evolução priorizado (valor × esforço × atrito com a arquitetura). Esforço: **P** dias ·
**M** 1-2 semanas · **G** semanas/mês+.

### Fase 0 — Fundação operacional (cabe 100% na stack; maior valor / menor custo)

- [ ] **Split de Produtos em 4 cadastros** (M, em andamento) — "Produtos" deixa de ser uma tela só e
  vira os cadastros que um ERP de restaurante precisa. **1/4 Categorias** ✅ (v0.89.0) e
  **2/4 Complementos** ✅ (biblioteca de grupos reutilizáveis, v0.90.0/0.91.0) e
  **3/4 Controle de estoque** ✅ (v0.92.0: tela com lista e gaveta de extrato, trilha em
  `estoque_movimentos` e cancelamento devolvendo ao estoque) entregues; **4/4 Programa Compras e
  Custos** em preparação — 3 fundações inertes já entregues
  (módulo puro e tabela `insumos`; ids das escolhas preservados no pedido; venda lendo itens
  recalculados). **Nada baixa ingrediente ainda.** O programa entrega fornecedores, Compras,
  estoque, custo médio e financeiro de fornecedores; depois, Insumos e ficha técnica sobre a
  mesma fundação (a Gestão de equipe que abria o programa foi removida em 2026-11-20, antes de
  qualquer liberação comercial — ver `PROGRESSO.md`). O P0-A, as decisões P1, a arquitetura
  SprintX e os protótipos desktop/mobile foram concluídos e aprovados.
  Sprints 01, 02, 03 e 04 foram concluídas (registro-ponte
  do catálogo, fornecedores e contas/razão financeira concluídos e aplicados em produção em
  2026-09-16, 4/4 tasks, CI 784/784, integração 124/124). O próximo passo é a Sprint 05: Compras e
  confirmação atômica (rascunho, rateio, parcelas e confirmação que atualiza estoque, custo e
  financeiro num único commit), em `docs/estoque-e-custos/sprint-05/`. O
  P0-B de backup foi resolvido em 2026-09-16 e não bloqueia mais migrations nem ativação em
  produção. Auditoria, ordem, decisões
  e registros de aprovação em
  [docs/estoque-e-custos/](docs/estoque-e-custos/README.md).
- [ ] **(decisão pendente) Status do pedido + linha do tempo** (P) — a coluna `status` já existe e nunca
  é atualizada; faltariam transições (recebido → preparo → pronto → entregue/cancelado) + botões no painel.
  **Contradiz a decisão "fora de escopo" acima**, que tirou o ciclo do pedido do produto por premissa, e a
  fronteira reafirmada na revisão da tela de Pedidos ("não virar KDS"). **Não implementar sem o dono decidir
  qual das duas vale.** Enquanto não houver decisão, o comportamento atual continua: quem comunica o cliente
  é o botão "Avisar cliente", e o andamento fica no sistema do restaurante.
- [x] **Indicadores gerenciais no Dashboard** — faturamento agregado, mais vendidos, mix de pagamento, horário de pico, custos históricos, lucro e margem. Publicado na v196. Relatórios detalhados de vendas, compras e DRE continuam no planejamento próprio.
- [x] **Refino de UX tela a tela (benchmark concorrentes)** — ✅ **concluído**: revisão das telas do painel
  contra os ERPs do segmento (iFood Gestor, Saipos, Goomer, Anota AI, Menew), corrigindo atrito e
  trazendo padrões de mercado **dentro do escopo** (sem virar KDS). Dashboard ✅ (header + análises);
  **Pedidos** ✅ (resumo, cancelado, prévia, canal, ações rápidas); **PDV** ✅ (confirmar cancelar, badge,
  digitar qtd, fluxo por tipo de venda + origem); **Mesas** ✅ (split no pagamento, reforço anti-fraude do
  cancelar, transferir/juntar, resumo de ocupação, alerta de tempo, nº de pessoas). Fechado com a
  **auditoria completa da plataforma** (todas as telas + agente de impressão) — ver `CHANGELOG.md` v0.80.0.
  Detalhe acionável por tela no `PROGRESSO.md`.

### Fase 1 — Operação de loja (cabe na stack; tempo real começa com polling)

- [ ] **KDS / tela de cozinha** (M) — depende do status; polling no início, pub-sub ao escalar.
- [x] **Estoque simples** — ✅ **entregue**: campos estoque/estoque mínimo no item (jsonb, sem migração pesada), **baixa atômica no pedido** (cardápio web + PDV via `store.baixarEstoqueTx` com `FOR UPDATE`) e selos **Esgotado/Baixo**. Estendido com **estoque por VARIAÇÃO** (opções com estoque próprio — ver `CHANGELOG.md` 0.53.0). Ver também a etapa "estoque ativo (3a)" no `CHANGELOG.md`. **Superado pela 3/4 do split de Produtos** (v0.92.0), que deu a esse estoque a tela consolidada, o histórico de movimentação e a devolução no cancelamento.
- [x] **Caixa / fechamento** — ✅ **entregue** (Plano Completo): abrir caixa com fundo de troco,
  **recebimento por pedido** (estornável), sangria/suprimento, e **fechamento com conferência de
  dinheiro físico** (esperado em espécie × contado → diferença). Tabelas `caixas`/`caixa_movimentos`
  e coluna `pedidos.recebido_em`; cálculos puros em `src/caixa-calc.js`. Ver `CHANGELOG.md` 0.30.0 e
  [docs/planos-e-frete.md](docs/planos-e-frete.md).

### Fase 2 — Venda presencial e dinheiro

- [x] **PDV de balcão** — ✅ **entregue** (Plano Completo): aba **PDV** com grade de produtos + carrinho (opcionais/composição/**variações**/kg), tela de pagamento (desconto R$/%, **split**, troco); a venda vira **pedido recebido** + **baixa de estoque** + movimento no caixa, recalculada no servidor. Ver `CHANGELOG.md` 0.49.0 e [docs/planos-e-frete.md](docs/planos-e-frete.md).
- [x] **Mesas / Comandas** — ✅ **entregue** (Plano Completo, v0.57.0): aba **Mesas** com grade de mesas/comandas por status (livre/ocupada/pediu_conta/fechando); abrir mesa, lançar rodadas com grade de produtos do PDV, imprimir cozinha; solicitar conta → bloqueia novos lançamentos; reabrir se o cliente desistir; **taxa de serviço** configurável (%); recebimento parcial (cada pagamento é um movimento no caixa com `mesa_id`); **split por forma de pagamento** + **valor por pessoa** (rateio igualitário no display/impresso; divisão por produto não implementada); **pré-conta** impressa (subtotal + taxa + já recebido + rateio); fechar → pedidos marcados como recebidos, mesa volta a livre. Tabelas `mesas` e colunas `pedidos.mesa_id` / `caixa_movimentos.mesa_id`. Ver `CHANGELOG.md` v0.57.0.
- [ ] **Pagamento real do cliente (Pix/cartão)** (M/G) — gateway novo (não confundir com o Stripe da assinatura).

### Fase 3 — Os "duros" (esbarram na arquitetura / regulados)

- [x] **Impressão (comanda de cozinha + cupom)** — ✅ **entregue via AGENTE** (Plano Completo). O caminho
  navegador inicial (`window.print()`/Web Serial, CHANGELOG 0.29.0/0.40.0) foi **substituído** pelo app
  desktop **Nymbus Impressora**, que imprime **todos** os fluxos automaticamente (delivery + PDV + Mesas +
  Caixa) via fila genérica; o caminho navegador foi **removido** (CHANGELOG 0.62.0). Ver *"Agente local"*
  abaixo e [docs/planos-e-frete.md](docs/planos-e-frete.md). **Futuro:** gaveta + TEF + impressão sem
  painel aberto (já entregue: impressão sem painel aberto).
- [ ] **Fiscal (NFC-e/SAT)** (G + regulatório) — via **ACBr** (`ACBrNFCe`/`ACBrSAT`) no agente local **ou**
  parceiro fiscal por API (PlugNotas/Focus NFe/Tecnospeed); praticamente um produto à parte.
  > A **v1 do agente de impressão** (ESC/POS de todos os fluxos, Rede 9100/Serial) já está **entregue** —
  > ver *"Impressão"* acima. Falta só a camada **fiscal/TEF/gaveta**, adiada sob demanda (cliente pagante
  > pedindo). Diretrizes travadas abaixo para quando for a hora.
  - **Engine: ACBr** (não reinventar) — `ACBrPosPrinter` (ESC/POS + corte + **gaveta**), `ACBrTEF`,
    `ACBrSAT`/`ACBrNFCe`. Via **ACBrMonitor** (executável controlado por socket/arquivo — sem escrever
    Delphi) ou **ACBrLib** (DLLs chamáveis, inclusive de Node via FFI). O valor do ACBr é **TEF + fiscal**;
    para ESC/POS+gaveta puros, raw ESC/POS já resolve.
  - **Distribuição: NÃO** gerar um `.exe` por cliente (cada um exigiria assinatura → antivírus/SmartScreen
    barra). Em vez disso: **um agente único, assinado uma vez** (code-signing ~US$200–500/ano), que o
    cliente instala, **pareia por token** do painel e **puxa a config da API**. Roda na bandeja/serviço.
  - **Conexão: agente conecta de saída** ao servidor (WebSocket/long-poll) e **recebe os trabalhos de lá**
    → imprime mesmo com o painel fechado (modelo iFood) e evita a dor de browser→`localhost` https.
  - **Gaveta:** fora de escopo por ora (sugestão dos colegas). Muitos drivers abrem a gaveta "ao imprimir"
    (de graça, como o corte); controle fino da gaveta só com o agente.

### Transversal (quando houver tração)

- [ ] Tempo real: instância única + cache em memória → invalidação/pub-sub (ex.: Redis) + múltiplas instâncias.
- [ ] WhatsApp Baileys (não-oficial) → Cloud API oficial (reduz risco de bloqueio) — ver P3 acima.

**Ordem recomendada:** Fase 0 → 1 → 2 → 3. Começar pelo **status do pedido** (menor custo, sem
tocar na arquitetura, reaproveita dados existentes).

---

## Cardápio web como canal de pedido — ✅ implementado (2026-06-17)

Substituiu o pedido **conversacional** do bot (ver *Visão*): com cardápio grande, a conversa ficava
longa e o cliente desistia. Agora o bot manda **um link** e o cliente monta/finaliza o pedido na web;
o pedido cai no backend (recalculado lá) e o bot **confirma** no WhatsApp. Foi baseado num projeto de
referência em React/Tailwind (usado só como **referência visual** na época e **já portado** pro stack
vanilla do repo — `public/cardapio.*` —, pois os tokens de design já eram idênticos).

**Status:** entregue nas Fases 1→5 e atualizado em 2026-06-18 para link limpo (API pública, página
vanilla, POST com recálculo no servidor, confirmação pelo bot via telefone do checkout, bot envia o
link, docs). Migração `20260617120000_pedido_observacao` aplicada. **Requer no ambiente:**
`PUBLIC_URL`; `CARDAPIO_LINK_SECRET` é opcional/legado.

> **Atualização (2026-06-18):** o link agora é **limpo** (`/c/:slug`, sem parâmetro de token). A
> confirmação do pedido passou a usar o **telefone informado no checkout** (o fallback que já existia) —
> motivo: no caso `@lid` o WhatsApp não expõe o número na mensagem recebida, e o checkout coleta o
> telefone de qualquer forma. O bot **não gera mais** o token; o backend ainda aceita `?p=` de links
> antigos. Logo, `CARDAPIO_LINK_SECRET` virou **opcional/legado**.

### Decisões travadas

- **Stack:** **HTML/CSS/JS puro** (sem build; casa com a CSP `scriptSrc 'self'` e a convenção do repo).
- **Integração:** **web → backend + bot confirma** — bot manda link limpo; a web faz `POST` do pedido
  com telefone obrigatório; o bot confirma sozinho por esse telefone. Links antigos com token assinado
  continuam aceitos como compatibilidade. (Não usa `wa.me`/reenvio.)
- **Bot:** **substituir** o fluxo conversacional de pedido (mantendo saudação, "falar com atendente" e
  a confirmação, que passa a vir do `POST` da web).

### Fluxo

```text
"oi" no WhatsApp → bot envia 1 link LIMPO: <PUBLIC_URL>/c/<slug>
 → web carrega GET /api/c/<slug> (cardápio whitelisted do tenant)
 → cliente monta carrinho (itens + opcionais + obs) e faz checkout (informa telefone)
 → POST /api/c/<slug>/pedido → backend RECALCULA total por id → salvarPedido
 → bot confirma (config.mensagens.pedidoConfirmado) p/ telefone do checkout → web "pedido enviado"
   (links antigos com parâmetro `p` ainda são aceitos e confirmam pelo chatId)
```

### Fases

- [x] **Fase 1 — API pública:** `GET /api/c/:slug` (sem auth, rate-limited; projeção whitelisted +
  parse de opcionais), helper de token HMAC mantido para links legados (`crypto`, sem dep nova) e env
  `PUBLIC_URL`.
- [x] **Fase 2 — Página vanilla:** `/c/:slug` (`cardapio.html`/`.js`/`.css` reusando tokens do `style.css`):
  categorias roláveis, busca, cards iFood, modal com opcionais/obs, carrinho, checkout — reusa
  `dinheiro.js`/`endereco-cep.js`.
- [x] **Fase 3 — Fechar pedido:** `POST /api/c/:slug/pedido` → recalcula no servidor → `salvarPedido` →
  bot confirma via `enviarMensagem`. Bot offline → salva mesmo assim.
- [x] **Fase 4 — Encolher o bot:** saudação → envia o link; aposenta os estados de pedido do `fluxo.js`.
- [x] **Fase 5 — Docs + testes:** atualizar `CLAUDE.md`/`docs/arquitetura/modelo-dados.md`; testes de whitelist, parse
  de opcionais, recálculo de total e token.

### Premissas e reuso

- **Premissas:** opcionais entram já; loja fechada bloqueia o envio; **sem gating por plano** (é o canal
  principal); funciona **com ou sem token** (QR na mesa cai no telefone do checkout).
- **Reuso:** `pedidos.salvarPedido`, `store.getCardapio`, `multiBot.enviarMensagem`,
  `empresas.buscarPorSlug`, `dinheiro.js`/`endereco-cep.js`. Precedente: a feature revertida
  `cardapio-publico` (`/c/:slug`).

### Riscos

- **Confiança no cliente** → preço/total **sempre** recalculados no servidor; nunca devolver jsonb cru.
- **Token** TTL curto; ausente/expirado → confirmação cai no telefone do checkout.
- **Loja fechada / bot offline** → bloquear envio / salvar sem confirmar (não perde venda).
