## Módulo 17: infraestrutura

**Arquivos:** `index.js` (boot, jobs, restauração de bots, handlers de processo), `src/servidor.js:1-140` (Express, `trust proxy`, helmet/CSP, `/health`, rate limit), `src/db.js` (59), `src/supabase.js` (22), `src/assets.js` (41), `Dockerfile`, `docker-entrypoint.sh`, `fly.toml`, `ecosystem.config.js` (PM2, alternativa), `.github/workflows/test.yml`, `.github/workflows/backup.yml`, `.githooks/pre-push`, `scripts/` (`backup.js`, `restaurar-backup.js`, `test-ci.js`, `test-integracao.js`, `check-syntax.js`, `setup-storage.js`, `normalizar-pagamentos.js`, `converter-complementos.js`), `supabase/config.toml` + 53 migrações. Docs: `DEPLOY.md`, `docs/gotchas.md`.

**Propósito:** como o sistema sobe, roda, é testado, protegido e copiado.

### 17.1 Execução

- 🟢 **Fly.io**, região `gru`, uma VM `shared-cpu-1x` com **512 MB**; `auto_stop_machines = off` e `min_machines_running = 1` (o socket do Baileys precisa ficar vivo). Health check `GET /health` a cada 15 s (grace 30 s), que **não** consulta o banco de propósito (queda do banco não deve gerar restart em loop).
- 🟢 Imagem `node:22-slim`, `npm ci --only=production`, `NODE_ENV=production`, porta 3000.
- 🟢 **App stateless**: nada em disco. Dados no Postgres do Supabase, contas no Supabase Auth, sessões do WhatsApp em `wa_auth`, imagens no Storage.
- 🟢 **Instância única assumida**: caches por processo (`store`, ids de empresa em cada módulo), dedup do webhook Stripe, janelas anti-repetição, rate limit em memória e restauração de bots. Duas máquinas tentariam restaurar o mesmo bot e o WhatsApp derrubaria uma (`connectionReplaced`).
- 🟢 Boot: servidor sobe; 10 s depois `restaurarBots` religa, espaçados em 1,5 s, só os tenants com credencial em `wa_auth` **e** acesso liberado. Jobs de retenção escalonados (módulo 15).
- 🟢 `unhandledRejection` só loga (rede/Baileys transitório não recicla o processo); `uncaughtException` encerra em 200 ms para o Fly subir limpo.

### 17.2 Banco

- 🟢 Pool `pg` único (`src/db.js`); `DATABASE_URL` obrigatória (sem ela o processo não sobe). Aviso quando a URL usa o Transaction pooler 6543 (preferir Session pooler 5432).
- 🟢 SSL forçado, `rejectUnauthorized: false` (equivale a `sslmode=require`: criptografa sem validar o certificado).
- 🟢 **Trava de teste**: dentro do runner (`NODE_TEST_CONTEXT`) `db.query` e `pool.connect` lançam erro, porque o `.env` local aponta para produção. Saída consciente: `PERMITIR_BANCO_EM_TESTE=1`.
- 🟢 Convenção de toda tabela nova: RLS ligado **sem policy** + `revoke all` de `anon`/`authenticated` (o backend usa conexão privilegiada que ignora RLS). Migrações versionadas, aplicadas com `npx supabase db push`.

### 17.3 Segurança HTTP

- 🟢 **Helmet + CSP estrita**: `script-src 'self' https://js.stripe.com` (sem `unsafe-inline`; todo JS é externo, sem handler inline no HTML), `style-src` com `unsafe-inline` + Google Fonts, `img-src`/`connect-src` com a origem do Supabase, frames só do Stripe, `frame-ancestors 'self'`, `object-src 'none'`. HSTS 1 ano com subdomínios; `Referrer-Policy: strict-origin-when-cross-origin`; COEP desligado.
- 🟢 `trust proxy = 1`, mas a **chave do rate limit é o `Fly-Client-IP`** (com `req.ip` de reserva). Usar `req.ip` fez a plataforma inteira dividir o mesmo balde no incidente de 2026-08-22.

| Limitador | Janela | Máx |
|-----------|--------|-----|
| login restaurante | 15 min | 10 |
| login master | 15 min | 5 |
| cadastro | 60 min | 5 |
| assinatura | 15 min | 20 |
| refresh | 15 min | 60 |
| refresh master | 15 min | 20 |
| público (cardápio, frete, pedido, CEP) | 15 min | 60 |
| esqueci a senha | 60 min | 5 |
| conta (senha, e-mail, excluir) | 15 min | 10 |
| bot (conectar/resetar) | 15 min | 10 |
| download do agente | 15 min | 15 |

### 17.4 Testes e CI

| Bateria | Comando | Onde roda |
|---------|---------|-----------|
| Sintaxe | `npm run check` | CI e local |
| Unidade (`node:test`, 97 arquivos, sem banco) | `npm test` | CI e local |
| Condição do CI (pasta vazia, sem `.env`) | `npm run test:ci` | hook `pre-push` (`git config core.hooksPath .githooks`) |
| Integração (HTTP contra Postgres real **descartável**, `.env.test`) | `npm run test:integracao` | CI só na `main`/manual; recusa rodar se `.env.test` = `.env` ou sem `BANCO_DE_TESTE=1` |

🟢 CI abre issue `ci-vermelho` quando a `main` quebra e fecha sozinha quando volta ao verde.

### 17.5 Backup

- 🟢 Diário às 04:00 BRT (GitHub Actions): `pg_dump` 17 do schema `public` + todo o bucket `cardapio` do Storage → `.tar.gz` → criptografia `age` (chave pública; só a privada restaura) → Cloudflare R2. Chave do repositório PGDG conferida por fingerprint. Ensaio de restauração em `scripts/restaurar-backup.js`.

### 17.6 Pontos de atenção

- 🟡 **Backup não cobre as contas do Supabase Auth.** O dump é só do schema `public`; `auth.users` (e-mail e senha dos restaurantes, do master e dos funcionários) fica de fora. Restaurar num projeto novo devolve os dados, mas ninguém consegue entrar até recriar as contas e religar os `user_id`. 🔴 LACUNA: confirmar se há procedimento manual para isso.
- 🟡 **Tudo depende de instância única**, e o `fly.toml` deixa `auto_start_machines = true`. Se uma segunda máquina for criada (escala manual, deploy azul-verde), caches, dedup e bots divergem.
- 🟡 Container roda como **root** (sem `USER` no Dockerfile) e instala `git` na imagem de produção.
- 🟡 Deploy não está no CI (manual com `fly deploy`); o CI só testa.
- 🟡 SSL do Postgres sem validação de certificado.
- 🟡 Rate limit em memória: reinício zera os contadores.
- 🟢 `.env` fora do Git; a documentação lista só nomes de variáveis.

---

