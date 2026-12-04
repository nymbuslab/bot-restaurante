## Módulo 14: super-admin-e-plataforma

**Arquivos:** rotas `/api/admin/*` e `exigeSuperAdmin` em `src/servidor.js` (`300-340`, `1186-1700`); `src/plataforma.js` (82, singleton `plataforma_config`); `src/incidentes.js` (71); funções de apoio em `src/stripe.js` (`pausarAssinatura`, `retomarAssinatura`, `anularFaturasAbertas`, `cancelarAssinatura`); front `public/admin-master.html` + `public/app-admin.js` (1157); footer público `public/footer.js` alimentado por `GET` público da plataforma. Doc viva: `docs/super-admin.md`. Testes `test/super-admin.test.js`.

**Propósito:** painel da Nymbus para administrar todos os restaurantes: lista, métricas, monitoramento, suspender/reativar/excluir com reflexo no Stripe, plano e cortesia por tenant, e configurações da plataforma.

### 14.1 Autenticação do master

- 🟢 O master é um usuário comum do Supabase Auth reconhecido por **allowlist de e-mail**: `plataforma_config.master_email` (banco, editável) com bootstrap na env `SUPERADMIN_EMAIL`.
- 🟢 `SUPERADMIN_EMAIL` ausente desliga **login, refresh e todas as rotas** (503). O interruptor vale para as rotas, não só para o login.
- 🟢 `exigeSuperAdmin` valida o JWT (`empresas.emailDoToken`) e compara o e-mail com o do master a cada request.
- 🟢 Login só aceita tentativa com o e-mail do master (outro e-mail recebe "E-mail ou senha incorretos." sem chamar o Supabase); rate limit próprio (`adminLoginLimiter`, `adminRefreshLimiter`).
- 🟢 Token e refresh vão no corpo (o front guarda em `sessionStorage`).
- 🟢 **Logout global** (`signOut(token, 'global')`): sair do master derruba todas as sessões dele. Motivo registrado: havia 35 sessões abertas, a mais antiga com dois meses.
- 🟢 Troca de e-mail/senha do master (`PATCH /api/admin/conta`) exige a senha atual, atualiza a allowlist, derruba as outras sessões e manda aviso de segurança por e-mail.

### 14.2 Gestão de tenants

| Rota | Efeito | Reflexo no Stripe |
|------|--------|-------------------|
| `GET /api/admin/tenants` | lista | |
| `POST /api/admin/tenants` | cria empresa (mesmo `cadastrar` do onboarding) | |
| `PATCH …/:slug/suspender` | `ativo = false` (login recusado e sessão aberta cai no próximo request) + derruba o bot | **pausa** a cobrança; falha vira `avisoStripe` |
| `PATCH …/:slug/reativar` | `ativo = true` | **retoma** a cobrança; falha vira aviso |
| `DELETE …/:slug` `{confirmacao: slug}` | desconecta o bot e exclui (linha + cascades + usuário do Auth) | **cancela antes**; se o cancelamento falhar, **aborta** a exclusão (sem cobrança órfã) |
| `GET …/:slug/assinatura` | billing + faturas + bot conectado | |
| `PATCH …/:slug/plano` | troca de plano | com assinatura viva (`trialing`/`active`/`past_due`): `trocarPlano` com proration; senão só a coluna |
| `PATCH …/:slug/assinatura/cortesia` | `status = cortesia`, zera trial e próxima cobrança | pausa a assinatura e **anula faturas abertas**; falha devolve `pausadoNoStripe: false` |
| `PATCH …/:slug/assinatura/revogar` | `status = nenhuma` + derruba o bot | retoma a cobrança |
| `PATCH …/:slug/assinatura/cancelar` | `status = canceled` + derruba o bot | cancela |

🟢 Exclusão com mensagens de estado intermediário: se o Stripe já foi cancelado e a exclusão falhar, a resposta diz que o restaurante segue de pé e sem cobrança.

### 14.3 Métricas e monitoramento

- 🟢 `GET /api/admin/metrics`: totais (restaurantes, ativos, suspensos, bots conectados, pedidos do mês no fuso BR) e contagem por status de billing (trial, pagantes, cortesia, atraso, cancelados, sem assinatura), mais o detalhe por tenant.
- 🟢 `GET /api/admin/diagnostico`: latência de `SELECT 1`, estatísticas do pool deste processo, uptime, **versão de release lida da última entrada `## [x.y.z]` do `CHANGELOG.md`** (o `package.json` não acompanha), Node, memória, bots conectados e fila de impressão pendente global. Poll de 20 s no front.
- 🟢 `GET /api/admin/incidentes`: últimos 20 episódios de `incidentes`. Hoje o único gatilho é o 500 de autenticação; repetições do mesmo tipo em 5 min viram um episódio com contador.

### 14.4 Configurações da plataforma

- 🟢 `plataforma_config` é linha única (`id = true`): razão social, nome fantasia, CNPJ, endereço, telefone (só dígitos), Facebook, Instagram, WhatsApp de suporte (só dígitos) e as credenciais do master (`master_email`, `master_senha_hash` legado).
- 🟢 `GET/PUT /api/admin/plataforma` nunca devolve hash; o footer da landing e o suporte do painel leem esses campos (com fallback para `SUPORTE_WHATSAPP` da env).

### 14.5 Pontos de atenção

- 🟡 **Sem trilha de auditoria das ações do master.** Suspender, reativar, excluir, trocar plano, dar ou revogar cortesia e cancelar assinatura não gravam nada em `auditoria`. As regras globais do projeto pedem log de toda ação de admin.
- 🟡 **Sem MFA no master.** A conta que exclui restaurante e mexe em cobrança entra só com e-mail e senha.
- 🟡 **Métricas fazem uma consulta por restaurante** (`pedidos.contarNoMes` em laço). Cresce linear com a base.
- 🟡 `POST /api/admin/tenants` cria empresa sem registrar aceite de Termos (`termos_aceitos_em`), diferente do onboarding público.
- 🟡 Cortesia com falha ao pausar no Stripe grava a cortesia mesmo assim; o cartão pode ser cobrado no fim do trial se o aviso passar despercebido.
- 🟡 `master_senha_hash` segue no schema e no código (`salvarMaster`), mas a senha do master hoje é validada pelo Supabase Auth.

---

