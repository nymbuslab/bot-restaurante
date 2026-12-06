# Correções pendentes achadas na extração

> Decisão do Pabllo em 2026-11-29: seguir a análise e corrigir tudo em lote no fim, com um plano só.
> Atualizado em 2026-12-01: o Reversa está liberado (`allowLegacyEdits: true`) e o Bloco 1 começou a ser
> corrigido fora do Reversa, com plano e aprovação por item. Feitos: nº 13, 5, 8, 6, a nº 9 (2026-12-05) e a
> parte de doc da nº 15 (marcados com ✅). Linhas de código conferidas em 2026-12-01; nos itens feitos, as
> linhas citadas são as de antes da correção.
> Ordem: vermelhos primeiro.

## 🔴 Prioridade alta

1. ✅ **G-07 encerrado. Cadastro de clientes entregue e homologado** (módulo pedidos-e-clientes)
   - O código do cadastro e a migração `20261128120000_clientes_cadastro_painel.sql` estão versionados. A migração foi aplicada no ambiente descartável para a homologação de 2026-12-04.
   - O dono confirmou o cadastro no Sabor D’Casa. A rodada descartável conferiu UUID, duplicidade, persistência e isolamento entre empresas. Ver [PROGRESSO.md](../../PROGRESSO.md).

## 🟡 Prioridade média

2. **Acrescentar item pela aba Pedidos sem gate de plano nem de caixa** (módulo pedidos-e-clientes)
   - `POST /api/pedidos/:id/itens` (`src/servidor.js:2693`) só confere a permissão `pedidos.editar`. `POST /api/comandas/:id/itens` exige PDV e caixa aberto do dia.
   - **Decidido em 2026-11-29:** igualar à comanda (Plano Completo + caixa aberto do dia).

3. **Aviso de "pedido pronto" para pedido cancelado** (módulo pedidos-e-clientes)
   - `POST /api/pedido/avisar` (`src/servidor.js:3515`) não confere `status`.

4. ✅ **G-03 corrigido e homologado. Downgrade do frete avançado** (módulo frete-e-endereco)
   - O servidor confere o plano na vitrine, na cotação e na cobrança. O Essencial usa a taxa fixa ou oferece somente retirada se ela for zero. A configuração avançada volta a valer no Completo.
   - Publicada na release v164 do Fly.io em 2026-12-05. Checkout conferido com dados fictícios no navegador e a regra validada na imagem publicada. A consulta de produção encontrou zero restaurantes ativos no Essencial. Ver [PROGRESSO.md](../../PROGRESSO.md).

5. ✅ **Feito em 2026-11-29.** **Estorno e cancelamento de pedido pago não travam o caixa** (módulo caixa)
   - `estornarRecebimento` e `cancelarRecebido` (`src/caixa.js:302-308`, `364-370`) leem o caixa antes do `BEGIN`. Um fechamento concorrente pode fechar o turno no meio, e o movimento entra num caixa já conferido e impresso.
   - Correção natural: usar `_travarCaixaAberto(client, empId)` dentro da transação, como `receberPedido` e `registrarMovimento` já fazem.
   - Aplicado: as duas releem o caixa com `_travarCaixaAberto` no início da transação, antes da trava do pedido. Testes em `test/caixa-trava.test.js`.

6. ✅ **Feito em 2026-12-01.** **PDV: Entrega, Retirada e Comanda não conferem o caixa no servidor** (módulo pdv)
   - Em `POST /api/pdv/vender` (`src/servidor.js:3113-3134`) só o Balcão passa por `venderLocal`, que exige caixa aberto e não vencido. Os outros três tipos gravam o pedido sem olhar o caixa. A tela bloqueia; uma requisição direta não.
   - **Decidido em 2026-11-29:** vale para os quatro tipos no servidor.
   - Aplicado: `caixa.conferirCaixaParaVender`/`travarCaixaParaVender` usados pelos quatro tipos (os três via `gravarComBaixa(..., { antes })`). Testes em `test/caixa-trava.test.js`, `test/lancamento.test.js` e `test/integracao/pdv.test.js`.

7. ✅ **Corrigido no código em 2026-12-04.** **PDV Balcão com total zero** (módulo pdv)
   - `validarPagamentos` aceita a cortesia com lista vazia e recusa pagamento informado. A integração confirmou que a recusa preserva pedido, estoque e caixa.

8. ✅ **Feito em 2026-11-30.** **Mesa: dois pagamentos parciais ao mesmo tempo podem passar do total** (módulo mesas-e-comandas)
   - `POST /api/mesas/:id/receber-parcial` calcula "falta" sem trava e `receberParcial` (`src/mesas-db.js:228-255`) não trava a mesa nem o caixa. Dois aparelhos pagando juntos entram os dois.
   - Correção natural: travar a mesa (`FOR UPDATE`) e o caixa dentro da transação e recalcular a falta lá dentro.
   - Aplicado: `receberParcial` em `db.comTransacao`, trava caixa → mesa e recalcula a falta lá dentro; `finalizarFechamento` também trava o caixa. Testes em `test/mesas-db.test.js` e `test/integracao/mesas.test.js`.

9. ✅ **Feito em 2026-12-05.** **Financeiro: estorno duplicado e tipo de movimento livre** (módulo fornecedores-e-financeiro)
   - ✅ Estorno concorrente corrigido no código em 2026-12-04. `estornar` trava o movimento original e checa a duplicidade na transação que grava o estorno e atualiza o saldo. Integração confirmou 201/409, saldo correto e isolamento entre empresas.
   - ✅ Tipo de movimento restrito em 2026-12-05. `POST /api/financeiro/contas/:id/movimentos` recusa com 400 todo tipo fora de `TIPOS_LANCAMENTO_MANUAL` (`pagamento`, exportado por `src/financeiro-db.js`). Os tipos `estorno`, `implantacao` e `transferencia_*` seguem nascendo só dos fluxos internos, que passam por `registrarMovimentoTx`. Integração em `test/integracao/financeiro.test.js` confirma 400 sem gravar movimento nem mexer no saldo, e `pagamento` continua 201.
   - Área sem tela ainda, então o risco era de API. Fechado antes de a tela de Financeiro sair.

10. ✅ **Feito em 2026-12-05. Backup e restauração das contas do Supabase Auth** (módulo infraestrutura)
    - O [ensaio no GitHub Actions](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518176278) confirmou login com as senhas originais, UUIDs e identidades preservados, sem sessões antigas, isolamento e Storage.
    - O backup diário inclui as contas no pacote criptografado. O [primeiro envio com Auth ao R2](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518431861) foi confirmado. Ver [DEPLOY.md](../../DEPLOY.md).

11. ✅ **G-05 corrigido e homologado. Super-admin com MFA e auditoria** (módulo super-admin-e-plataforma)
    - O super-admin pode cadastrar autenticadores TOTP. O servidor exige nível `aal2` de contas com fator verificado e permite exigir MFA para o acesso administrativo com `SUPERADMIN_MFA_OBRIGATORIO=1`.
    - As alterações administrativas registram ator, ação, restaurante e horário na trilha existente. O ensaio confirmou TOTP, bloqueio da senha sozinha e registros de auditoria no banco descartável.
    - Publicados na release v164 em 2026-12-05. Ative a obrigatoriedade após cadastrar e validar os autenticadores da conta master. O procedimento de ativação e recuperação está no [DEPLOY.md](../../DEPLOY.md#ativar-mfa-do-super-admin-e-reaceite-dos-termos).

12. **Exportação LGPD incompleta** (módulo lgpd-auditoria-e-email)
    - `GET /api/conta/exportar` não inclui caixa, mesas, estoque, fornecedores, financeiro nem equipe.

13. ✅ **Feito em 2026-11-29.** **Histórico de estoque apagado antes do prazo** (módulos estoque-e-insumos e lgpd-auditoria-e-email)
    - Decisão do Pabllo em 2026-11-29: a retenção de cinco anos das invariantes de Compras/Estoque vale também para `estoque_movimentos`.
    - Hoje `index.js:119` usa `MESES_RETENCAO_ESTOQUE = 12`, e o job diário apaga o que passa disso. Cada dia sem a correção apaga movimentos que deveriam ficar.
    - Correção: passar para 60 meses e atualizar o comentário da migração `20260813120000_estoque_movimentos.sql` e a documentação de LGPD (ROPA).
    - Aplicado: `index.js` e o padrão de `estoque-db.limparAntigos` em 60 meses, ROPA e `docs/planos-e-frete.md` atualizados, testes em `test/estoque-db.test.js`. O comentário da migração antiga ficou como está (migração aplicada é histórico; decisão do dono). Nada tinha sido apagado: a tabela nasceu em 13/08/2026.

14. **Inadimplente usa o painel pelo servidor** (módulos autenticacao-e-empresas e assinatura-e-planos)
    - Só `POST /api/bot/conectar` usa `exigeAssinatura`. Pedidos, cardápio, config, dashboard e os demais respondem normalmente com assinatura em `past_due`/`canceled`/`nenhuma`.
    - **Decidido em 2026-11-29:** fora assinatura, cartões, conta (credenciais, exportar, excluir) e o necessário para pagar, as rotas do painel devem responder 402.
    - Cuidado: o agente de impressão confirma trabalhos sem gate de plano de propósito; manter essa exceção.

15. ✅ **Doc feito em 2026-12-01.** **`docs/gotchas.md` recomenda 2+ máquinas no Fly** (módulo infraestrutura)
    - `docs/gotchas.md:100-102` diz que o redeploy pós-incidente de 2026-10-16 subiu com 2 máquinas e recomenda manter 2 ou mais. **Confirmado em 2026-11-29: produção roda 1.** O código assume instância única.
    - Correção: reescrever o trecho para não induzir a subir uma segunda máquina, e considerar `auto_start_machines`/`max` no `fly.toml`.
    - Aplicado: o trecho do `docs/gotchas.md` agora diz "uma máquina só, não escale para 2+" e explica o porquê. **Não feito:** travar `max` no `fly.toml` (mexe em deploy; fica para decisão).

16. **Dashboard deve contar pelo recebimento** (módulo dashboard)
    - Hoje `dashboardRaw` soma `total − taxa_entrega` por `criado_em`, inclusive pedido a receber, e deixa a taxa de serviço da mesa de fora.
    - **Decidido em 2026-11-29:** o faturamento passa a contar pelo `recebido_em`, para bater com o caixa. **Decidido em 2026-11-29: a taxa de serviço da mesa entra no faturamento.** Avaliar no plano o efeito nos cards de "hoje" e da série.

17. **Trial de 7 dias se repete a cada reassinatura** (módulo assinatura-e-planos)
    - `confirmar` (`src/stripe.js`) sempre cria a assinatura com `trial_period_days: 7`.
    - **Decidido em 2026-11-29:** só a primeira assinatura tem trial; reassinatura cobra direto. Definir no plano o critério de "já teve assinatura" (ex.: `stripe_subscription_id` anterior ou histórico no Stripe).

## Para avaliar (sem decisão ainda)

- Assuntos dos e-mails com emoji ("Bem-vindo ao Nymbus Pedidos 🎉") e travessão como conector (" — Nymbus Pedidos"), fora da voz da marca (`src/email.js:66-105`).
- Dashboard conta venda pela criação (inclusive a receber) e sem taxa de serviço da mesa; caixa conta pelo recebimento. Os números do dia podem não bater.
- Trigger de `itens_venda` converte o id do item para `bigint`; `PUT /api/cardapio` não obriga id numérico.
- Webhook Stripe aplica eventos `customer.subscription.*` sem rebuscar o estado; entrega fora de ordem pode sobrescrever estado novo. Trial de 7 dias se repete ao reassinar depois de cancelar.
- Métricas do master fazem uma consulta por restaurante.
- Container roda como root; deploy fora do CI.

- Impressão: pedidos web e trabalhos nunca impressos ficam pendentes para sempre; ao ligar o agente pela primeira vez sai o histórico inteiro (`src/pedidos.js:219-229`). Avaliar janela de tempo.
- Impressão: reserva fixa de 30 s pode duplicar via em impressora lenta com dois agentes.

- Juntar contas de mesa apaga os pedidos de origem (`src/mesas-db.js:490`); conferir o que acontece com os movimentos de estoque amarrados a eles.
- `qr_code_token`/`salvarQrToken` das mesas sem uso.

- Fechamento de caixa conta mesas abertas e pedidos a receber fora da transação (`src/caixa.js:606-610`); pedido a receber criado nesse intervalo não barra o fechamento. Desde a nº 6 (2026-12-01) as vendas do PDV travam o caixa e já não cruzam com o fechamento; o cardápio web e as mesas ainda podem.
- Histórico de caixa na tela mostra só os 3 últimos fechados.

- `GET /api/pedidos` sem período devolve o histórico inteiro (o painel sempre manda período).
- Limite público compartilhado (60 req / 15 min por IP) entre cardápio, frete, pedido e CEP; o cálculo de frete gasta uma chamada a cada blur.
- Downgrade silencioso do frete raio/bairro para fixo sem avisar o dono (módulo cardapio).
- Imagens trocadas ou de itens apagados ficam no Storage (módulo cardapio).
- Faixas de raio sobrepostas ou com buraco não são recusadas ao salvar (módulo frete-e-endereco).
- CEP genérico geocodifica perto do centro da cidade e pode errar a faixa; Geoapify sem conferência de precisão.
- ViaCEP e Geoapify sem timeout no `fetch`.

## Achados da revisão (2026-11-29)

- **Estorno não limpa a forma de pagamento do pedido** (módulo caixa): `estornarRecebimento` só faz `recebido_em = NULL` (`src/caixa.js:337`); `pagamento` e `pagamento_resumo` continuam com a forma estornada até um novo recebimento. O selo e o filtro de pagamento da aba Pedidos podem mostrar dado errado nesse intervalo. Para avaliar junto da correção nº 5.
- **Saudação de retorno padrão com emoji** (módulo bot-whatsapp): `MSG_RETORNO_PADRAO` em `src/fluxo.js:18` termina com 👋, fora da voz da marca (`copy-nymbus`). Para avaliar junto dos assuntos de e-mail.
