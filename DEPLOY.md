# 🚀 Como deixar o bot rodando de verdade (produção)

O terminal do VS Code serve só para teste. Para uso real, use uma das opções abaixo.

> Backup lógico criptografado + cópia do Storage + restauração ensaiada (P0-B)
> resolvido em 2026-09-16 — ver `docs/gotchas.md`. `npm start` usa `.env`, que pode
> apontar para produção. Para homologar no navegador, use `npm run dev`, que só sobe
> com o Supabase descartável do `.env.test`. Ver [README.md](README.md#painel-local-para-homologação).

**Conexão do WhatsApp:** o bot não conecta sozinho. Depois de subir, abra o painel,
faça login, vá na aba **Conexão** e clique em **"Conectar ao WhatsApp"**. O QR só
é lido uma vez; depois a sessão fica salva e reconecta sozinho.

---

## ✅ Opção 1 — PM2 (recomendado para começar)

O PM2 mantém o processo rodando o tempo todo, mesmo se você fechar o VS Code, e
reinicia sozinho se cair ou o computador reiniciar.

### Instalar o PM2 (uma vez só)

```bash
npm install -g pm2
```

### Iniciar

```bash
npm install
pm2 start ecosystem.config.js
```

Abra `http://localhost:3000`, faça login e conecte o WhatsApp pela aba Conexão.

### Comandos úteis

```bash
pm2 logs bot-restaurante     # ver logs em tempo real
pm2 status                   # ver se está rodando
pm2 restart bot-restaurante  # reiniciar
pm2 stop bot-restaurante     # parar
```

### Iniciar automaticamente quando o PC ligar

```bash
pm2 save
pm2 startup   # siga a instrução que ele imprimir na tela
```

> ⚠️ O computador/servidor precisa ficar **ligado e com internet**.
> Para um restaurante, o ideal é não usar o PC pessoal — veja a Opção 2 ou 3.

---

## ✅ Opção 2 — VPS / servidor na nuvem

Uma VPS fica ligada 24h. Provedores: Hostinger VPS, Contabo, Hetzner, DigitalOcean.
Use Linux (Ubuntu). Com Baileys (WebSocket, sem Chromium) o consumo de RAM por tenant
é baixo — **1 GB** já atende vários restaurantes; escale conforme o volume.

### Passo a passo (Ubuntu)

```bash
# 1) Node.js
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# 2) git (libsignal do Baileys vem do GitHub)
sudo apt-get install -y git

# 3) Enviar os arquivos (git, scp ou FileZilla)

# 4) Configurar o .env com as credenciais do Supabase (ver .env.example)

# 5) Instalar e rodar
cd bot-restaurante
npm install
npx supabase db push   # aplica o schema no seu projeto Supabase (uma vez)
npm install -g pm2
pm2 start ecosystem.config.js
pm2 save && pm2 startup
```

### Acessar o painel na VPS

O painel roda na porta 3000. Acesse com o IP do servidor: `http://SEU_IP:3000`
(libere a porta 3000 no firewall do provedor).

### Segurança em produção pública

- **HTTPS (só na VPS):** coloque atrás de um proxy com TLS (ex.: Nginx + Let's Encrypt). Isso
  vale **apenas para a VPS/local** — no Fly.io o HTTPS já é automático (ver Opção 3).
- Não há senha padrão. Crie as contas pelo cadastro público ou pelo painel master, e mantenha as
  credenciais no Supabase Auth.
- Considere restringir o acesso ao painel por IP/VPN.

---

## ✅ Opção 3 — Fly.io (recomendado para produção na nuvem)

O Fly.io roda o app em um container Docker na região de São Paulo. O app é **stateless**:
dados, cardápio, pedidos, imagens e sessões WhatsApp ficam no Supabase, não em volume local.
Plano gratuito cobre o uso básico; para garantir uptime 24h use o plano **Pay As You Go**
(~$5–10/mês).

### Pré-requisitos

- Conta em [fly.io](https://fly.io) (gratuita)
- `flyctl` instalado:

```bash
# macOS/Linux
curl -L https://fly.io/install.sh | sh

# Windows (PowerShell)
powershell -Command "iex ((New-Object System.Net.WebClient).DownloadString('https://fly.io/install.ps1'))"
```

### 1. Login

```bash
fly auth login
```

### 2. Criar o app (primeira vez)

Na raiz do projeto:

```bash
fly launch --no-deploy
```

Quando perguntar:

- **App name:** escolha um nome (ex: `sabordacasa-bot`)
- **Region:** selecione `gru` (São Paulo)
- **Overwrite fly.toml?** → `N` (já existe o arquivo configurado)

Depois edite o `fly.toml` e troque `app = "bot-restaurante"` pelo nome escolhido.

### 3. Secrets do Supabase (sem volume — app stateless)

O app **não grava nada em disco** (dados, sessões e imagens estão no Supabase), então
**não precisa de volume persistente**. Se houver um `[[mounts]]` no `fly.toml`, é resíduo
e pode ser removido. Configure os secrets (sem eles o app não sobe):

```bash
fly secrets set DATABASE_URL="..." SUPABASE_URL="..." \
  SUPABASE_ANON_KEY="..." SUPABASE_SERVICE_ROLE_KEY="..."
```

> A sessão sobrevive à substituição da máquina. Mantenha uma única máquina ativa em produção.
> Isso não significa backup. O estado real da proteção está na seção **Backup dos dados**.

### 4. Primeiro deploy

```bash
fly deploy --ha=false
```

O build é rápido (sem Chromium e sem módulo nativo — Baileys é WebSocket, `pg` é JS puro).

### 5. Criar a primeira empresa

Abra o painel e crie a primeira empresa pelo onboarding público em `/cadastro.html`
(nome, e-mail e senha) — ou pelo super-admin em `/admin-master`. O tenant nasce limpo.
Não há mais migração automática de instalação legada. Acompanhe os logs com `fly logs`.

### 6. Conectar o WhatsApp

```bash
fly open
```

Faça login → aba **Conexão** → **Conectar ao WhatsApp**. A sessão fica salva na tabela
`wa_auth` (Supabase/Postgres), então próximos deploys reconectam automaticamente.

### Atualizar depois de mudanças no código

Prepare uma cópia isolada do commit aprovado. Inclua somente os arquivos da versão
e mantenha `.env` e `.env.test` fora da cópia. Os dados e as sessões ficam no Supabase.

1. Rode `flyctl status --app bot-restaurante` e confirme uma única máquina ativa em `gru`.
2. Na cópia isolada, gere a imagem e envie ao registro do Fly.

   ```bash
   flyctl deploy --app bot-restaurante --config fly.toml --remote-only --build-only --push --image-label TAG_DA_VERSAO --ha=false
   ```

3. Anote o digest retornado pelo build e publique essa imagem.

   ```bash
   flyctl deploy --app bot-restaurante --config fly.toml --image registry.fly.io/bot-restaurante@sha256:DIGEST_DA_IMAGEM --ha=false --update-only
   ```

4. Confira novamente uma máquina ativa em `gru` e resposta HTTP 200 no [endpoint de saúde](https://pedidos.nymbuslab.com.br/health).

O Fly.io mantém a contagem de máquinas fora do `fly.toml`. Repita a conferência após
qualquer alteração na frota.

Para publicar o dashboard de lucratividade, siga o [plano específico](docs/dashboard-lucratividade.md#plano-de-publicação). `DASHBOARD_LUCRATIVIDADE_TENANTS` controla a liberação por slug. Vazio mantém o painel anterior e a gravação de custos, uma lista libera as empresas escolhidas e `*` libera todas. A v196, publicada em 18/12/2026, ativou a liberação geral. A migração `20261218130000_dashboard_custos_venda.sql` já foi aplicada em produção. Após a primeira venda com custo gravado, a recuperação deve usar a versão que preserva as escritas de custo. Confirme a versão ativa antes de novas publicações.

### Deploy automático pelo GitHub (CI) — opcional

O deploy de produção é manual. O exemplo abaixo publica a cada push para `main`.
Para releases com migração e ativação por restaurante, siga o procedimento manual.

> ⚠️ **Trade-off:** *qualquer* push para `main` vira um deploy — inclusive commits só de
> documentação. Se preferir controlar quando publica, fique no deploy manual.

**1) Gerar um token de deploy do Fly** (na sua máquina, já logado no Fly):

```bash
fly tokens create deploy
```

Copie a saída inteira (começa com `FlyV1 ...`). É um **segredo** — não comite em lugar nenhum.

**2) Salvar o token no GitHub** como segredo do repositório:

- No GitHub: **Settings → Secrets and variables → Actions → New repository secret**
- **Name:** `FLY_API_TOKEN`
- **Secret:** cole o token do passo 1 → **Add secret**

**3) Criar o workflow** `.github/workflows/fly-deploy.yml` com este conteúdo:

```yaml
name: Fly Deploy
on:
  push:
    branches:
      - main
jobs:
  deploy:
    name: Deploy app
    runs-on: ubuntu-latest
    concurrency: deploy-group
    steps:
      - uses: actions/checkout@v5
      - uses: superfly/flyctl-actions/setup-flyctl@master
      - run: flyctl deploy --app bot-restaurante --config fly.toml --remote-only --ha=false --update-only
        env:
          FLY_API_TOKEN: ${{ secrets.FLY_API_TOKEN }}
```

Pronto: o próximo push para `main` deploya sozinho. Acompanhe em **Actions** no GitHub (o job
"Deploy app" fica verde quando publica). **Sem o segredo do passo 2 ele falha** — foi por isso
que esse workflow foi removido antes (o `FLY_API_TOKEN` nunca tinha sido configurado).

**Para desligar de novo:** apague o arquivo `.github/workflows/fly-deploy.yml` (e, se quiser,
remova o segredo `FLY_API_TOKEN` no GitHub).

### Secrets dos testes de integração no GitHub

O workflow `.github/workflows/test.yml` roda `npm run test:integracao` na `main` e quando alguém
dispara manualmente **Actions → testes → Run workflow**. Esses secrets ficam no GitHub Actions,
não no Fly:

- `INTEGRACAO_DATABASE_URL` — `DATABASE_URL` do projeto Supabase descartável, de preferência
  Session pooler.
- `INTEGRACAO_SUPABASE_URL`
- `INTEGRACAO_SUPABASE_ANON_KEY`
- `INTEGRACAO_SUPABASE_SERVICE_ROLE_KEY`
- `INTEGRACAO_STRIPE_SECRET_KEY` — chave `sk_test`, nunca `sk_live`.
- `INTEGRACAO_STRIPE_PUBLISHABLE_KEY` — chave `pk_test`.
- `INTEGRACAO_STRIPE_PRICE_ID` — price test-mode do plano Essencial.
- `INTEGRACAO_STRIPE_PRICE_ID_COMPLETO` — price test-mode do plano Completo.
- `INTEGRACAO_STRIPE_WEBHOOK_SECRET` — signing secret `whsec_...` do webhook de teste/CLI.

O banco precisa ter as migrations aplicadas antes do primeiro run: `npx supabase db push --db-url
<INTEGRACAO_DATABASE_URL>`.

Esses secrets são só para o GitHub Actions. Não reutilize as chaves live do Fly na bateria de
integração: os testes criam assinatura e customer reais no Stripe test-mode e limpam tudo no fim.

### Comandos úteis do dia a dia

```bash
fly logs                   # logs em tempo real
fly status                 # status da máquina
fly ssh console            # terminal dentro do container
fly secrets list           # conferir quais secrets existem (sem mostrar valores)
```

### Limpar sessão WhatsApp de um tenant (se travar)

No painel → aba **Conexão** → **Gerar novo QR (limpar sessão)**. Isso apaga as linhas da
sessão do tenant na tabela `wa_auth` (Postgres) e gera um QR novo — não há nada em disco.

### ⚠️ Importante

- **HTTPS é automático no Fly.io.** O domínio `*.fly.dev` já vem com **certificado TLS
  gerenciado** + **`force_https = true`** no `fly.toml`. Nada a fazer. (Nginx + Let's Encrypt
  só na Opção 2 — VPS.)
- O app é **stateless**: se a máquina reiniciar, **a sessão NÃO se perde** (está no Postgres) —
  o bot reconecta sem novo QR. Manter a máquina ligada (`auto_stop_machines = 'off'`) é só pra
  o bot não ficar offline enquanto está parada.
- **Auto-cura (recuperação sozinha).** O ciclo: **(1)** se o processo morrer, o Fly reinicia a
  máquina; **(2)** se ele travar "vivo" (event loop preso, mas o processo não morre — os guardas
  de erro em `index.js` o mantêm de pé), o Fly detecta pelo **health check** (`[[http_service.checks]]`
  no `fly.toml`, cutuca `GET /health` a cada 15s) e **recicla a máquina**; **(3)** ao subir de novo,
  o job `restaurarBots()` (em `index.js`, ~10s após o boot) **religa sozinho** todos os tenants que
  estavam conectados, sem QR. Ou seja: trava de qualquer jeito → volta sozinho em ~30–60s.
  `GET /health` é só vivacidade (responde `200 {ok,uptime}`) e **não** consulta o Supabase de
  propósito — se o banco cair, reiniciar não resolveria e só geraria restart em loop.
  **Essa auto-cura pressupõe que o host físico está vivo.** Se o próprio host do Fly cair
  (infraestrutura do provedor, não o app), a máquina fica presa — nem o health check nem
  `fly restart`/`stop` conseguem chegar até ela (erro 408). Nesse caso a recuperação é manual:
  `flyctl machine destroy <id> --force` + `flyctl deploy`. Ver `docs/gotchas.md`.
- O plano gratuito do Fly.io tem limite de horas. Para uso 24/7, ative o faturamento
  (~$5–7/mês para 1 GB RAM em São Paulo).
- Cada tenant WhatsApp é uma conexão WebSocket (Baileys, sem Chromium) — RAM baixa.
- Login é via Supabase Auth (não há senha padrão a trocar).

---

## Liberar Contas a Receber

### Estado em produção

Contas a Receber foi liberado na v167 em 05/12/2026. A migração `20261205160000_contas_receber.sql`
foi registrada no Supabase e o Fly.io está configurado para todos os restaurantes no Plano Completo.
O Sabor D’Casa está incluído.

A revisão da conta avulsa com parcelamento foi publicada na v169. A migração aditiva
`20261205193000_receber_avulsas_parceladas.sql` já constava no Supabase de produção antes
da publicação. A v168 é a imagem anterior à publicação da revisão.

### Procedimento de liberação e suspensão

1. Em um ambiente novo, aplique a migração aditiva antes de publicar uma imagem que usa as tabelas.
2. Confira o registro da migração, RLS, acessos das tabelas e a Política de Privacidade da versão.
3. O valor `*` em `CONTAS_RECEBER_TENANTS` habilita novas vendas A Prazo e lançamentos avulsos
   para todo o Plano Completo. Uma lista de slugs restringe a liberação a restaurantes específicos.
4. Confira a saúde do Fly e o acesso no painel. Valide venda, baixa, caixa e impressão com dados
   descartáveis. Para a revisão de Contas a Receber, confira em homologação se o nome longo
   cabe no extrato, se a confirmação do lote fica visível no celular e se **Alterar pagamento**
   abre a busca do cliente ao escolher **A Prazo**. Em produção, acompanhe a primeira venda
   legítima e a impressão em papel.
5. Para suspender novas vendas, retire a liberação sem apagar as tabelas. O histórico, as baixas
   existentes e a reimpressão continuam disponíveis. Mantenha uma versão compatível com os
   movimentos já emitidos.

## Ativar MFA do super-admin e reaceite dos Termos

- **MFA.** Em Configurações do painel master, cadastre e confira os autenticadores TOTP.
  Verifique o login com um segundo autenticador antes de ativar `SUPERADMIN_MFA_OBRIGATORIO=1`.
  Uma conta com fator verificado já exige uma sessão `aal2`, inclusive durante a preparação.
  Se todos os autenticadores forem perdidos, use o procedimento administrativo do Supabase
  para recuperar a conta. O backup do sistema restaura usuários e identidades. Depois de
  restaurar, cadastre e confira novamente os fatores do master antes de exigir MFA.
- **Termos.** Após aprovar a nova versão, publique o conteúdo em `public/termos.html`,
  atualize `TERMOS_VERSAO` em `src/empresas.js`. Depois de verificar que o portal de
  assinatura permite cancelar a renovação com o aceite pendente, ative `TERMO_REACEITE_OBRIGATORIO=1`.
  O painel pede aceite explícito, e as APIs de operação respondem 428 até a confirmação.
  O aceite, a exportação, a exclusão da conta e a saída continuam disponíveis.
  O link **Gerenciar assinatura** no aviso abre o portal para o titular, sem registrar o aceite.
  A consulta e a confirmação da fila pelo agente de impressão também seguem disponíveis.
  Cadastros com aceite explícito já registram a versão vigente. Contas provisionadas
  pelo super-admin recebem o pedido de aceite no primeiro acesso com o reaceite ativo.

## 🌐 Domínio próprio (custom domain)

Por padrão o app abre em `https://bot-restaurante.fly.dev`. Para usar um domínio seu
(ex.: `pedidos.nymbuslab.com.br`), **não precisa mexer em código** — as URLs de retorno do
Stripe (`success_url`/`return_url`) são derivadas do host da requisição
([`src/servidor.js`](src/servidor.js) → `baseUrlDe`), então se adaptam sozinhas ao endereço
que o cliente acessar. O `.fly.dev` continua funcionando em paralelo.

Passo a passo (feito em 2026-06-16 para `pedidos.nymbuslab.com.br`):

1. **Pedir o certificado no Fly** (na raiz do projeto):

   ```bash
   fly certs add pedidos.nymbuslab.com.br
   ```

   O Fly imprime os registros DNS recomendados (A/AAAA com IPs **ou** a alternativa por CNAME).

2. **Criar o registro DNS no provedor** (Hostinger → *Gerenciar registros DNS*, **não** a seção
   "Subdomínios"). Para subdomínio, o **CNAME** é o mais simples e resiliente (acompanha o Fly se
   o IP mudar):

   | Tipo | Nome | Valor | TTL |
   | --- | --- | --- | --- |
   | `CNAME` | `pedidos` | `bot-restaurante.fly.dev` | padrão |

   > ⚠️ Não dá pra ter um CNAME e um A/AAAA no **mesmo nome** (conflito de DNS). Escolha um. Se
   > já houver um registro automático para `pedidos`, apague antes.

3. **Esperar a propagação e validar** (alguns minutos a horas):

   ```bash
   fly certs check pedidos.nymbuslab.com.br
   ```

   Quando o `Status = Issued` + `Certificate is verified and active`, o domínio serve HTTPS
   automático (Let's Encrypt gerenciado pelo Fly). Não precisa renomear o app no Fly nem mexer
   no `fly.toml`.

4. **Stripe:** conferir se o **webhook live** aponta para o domínio em uso — ver
   [`docs/assinatura-stripe.md`](docs/assinatura-stripe.md). Em produção, desde 2026-06-18,
   o app usa chaves live e webhook ativo em `https://pedidos.nymbuslab.com.br/api/stripe/webhook`.

---

## 💾 Backup dos dados

**App stateless — estar no Supabase não basta como backup.** A auditoria pela API oficial de
2026-09-13 encontrou **zero backups nativos** e **PITR desligado** nos projetos de teste e produção.
Essa limitação continua: a proteção é feita pelo workflow próprio descrito abaixo, com cópia diária
criptografada do banco, das contas e identidades do Auth e dos objetos do Storage para o Cloudflare
R2. A restauração foi ensaiada fora de produção, e o primeiro backup de produção incluindo Auth foi
enviado em 2026-12-05. Migrations não estão mais bloqueadas por falta de backup; antes de cada uma,
verifique a cópia recente e siga o checklist de rollout e rollback.

O plano atual não oferece backup automático nativo nem PITR. O workflow próprio gera o backup
lógico, criptografa o pacote com `age` e guarda-o fora do repositório e da máquina do app. Nunca
grave dumps em repositório público.

**Storage é separado:** o backup do Postgres inclui metadados, mas não restaura o conteúdo das
imagens apagadas. A política precisa incluir cópia própria dos objetos do bucket `cardapio`.

Antes de qualquer migration, seguir
[`docs/estoque-e-custos/03-CHECKLIST-ROLLOUT-E-ROLLBACK.md`](docs/estoque-e-custos/03-CHECKLIST-ROLLOUT-E-ROLLBACK.md),
incluindo ensaio de restauração em ambiente descartável.

O workflow diário `backup.yml` exporta `public`, as contas e identidades do Supabase
Auth e os objetos de `cardapio`. O pacote inteiro é criptografado com `age` antes
do envio ao Cloudflare R2. O Auth e `public` saem do mesmo snapshot do PostgreSQL.

### Ensaio das contas do Supabase Auth

O workflow manual **Ensaio do backup com Auth** cria dois ambientes Supabase em
Docker no runner do GitHub Actions. Cada ambiente usa portas e credenciais locais.
Os projetos hospedados, `.env.test`, os segredos do repositório e o Cloudflare R2
ficam fora do ensaio. O runner cria a chave do `age`, testa o pacote e apaga os arquivos
e os ambientes ao sair.

O teste automatizado confere o UUID, a senha original, as identidades e a ausência
das sessões anteriores. Usa dois donos fictícios e uma conta com perfil fictício de
super-admin. Também confere que cada dono só lê o próprio restaurante na API
de teste com RLS e compara os bytes de um objeto recuperado do Storage.

Se houver dois projetos descartáveis hospedados disponíveis, também é possível
usar o procedimento abaixo. Configure a origem fictícia em `.env.test` e o destino
vazio em `.env.restore` seguindo o modelo `.env.test.example`. Os ambientes devem
ser distintos da produção e entre si. Prepare o bucket `cardapio` no destino e
disponibilize `pg_dump`, `pg_restore`, `psql` e `age`. Use as ferramentas PostgreSQL
da mesma versão principal do banco.

```bash
node scripts/backup.js --ensaio-auth backup-ensaio.age
node scripts/restaurar-backup.js backup-ensaio.age chave-ensaio.txt --com-auth
```

O primeiro comando usa a chave pública indicada por `BACKUP_AGE_PUBLIC_KEY` e salva
localmente sem enviar ao R2. O segundo restaura usuários e identidades sem copiar sessões
ou tokens. O banco e o Auth são restaurados na mesma transação. O destino deve ter o
Auth e o schema `public` vazios. O processo mantém o schema e as permissões padrão
provisionados pelo Supabase e recupera os objetos da aplicação com suas permissões
SQL e políticas de acesso.

Confira, no projeto restaurado, o login de dono e de super-admin com a senha anterior,
o vínculo com o restaurante e a ausência de acesso entre empresas. O [ensaio no GitHub
Actions](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518176278) e o [primeiro envio com Auth ao R2](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518431861) passaram em 2026-12-05.

Não há nada relevante em disco, então não há backup do lado do app. O antigo `npm run backup`
(e a aba Backup do super-admin), da era SQLite, foi **removido na v0.18.0** por ter ficado
obsoleto com o app stateless.

---

## 🆘 Problemas comuns

- **QR travado em "iniciando"**: sessão antiga inválida. No painel, clique em
  **"Gerar novo QR (limpar sessão)"**. Com Baileys (WebSocket) a conexão é rápida.
- **`Cannot GET /`**: acesse a raiz — ela já redireciona para o login.
- **`Cannot find module`**: confirme que está na pasta correta e que rodou `npm install`.
- **Bot respondeu a vários contatos ao conectar**: não deve acontecer — o bot só
  processa mensagens em tempo real (`messages.upsert type 'notify'`), ignorando o
  histórico/sync (`'append'`). Verifique se `multi-bot.js` está inalterado.

---

## 💡 Resumo rápido

| Situação | Opção recomendada |
| --- | --- |
| Testar / restaurante pequeno com PC sempre ligado | PM2 local (Opção 1) |
| Uso comercial, sempre online, equipe técnica | VPS Ubuntu + PM2 (Opção 2) |
| Múltiplos restaurantes, sem servidor próprio | Fly.io (Opção 3) |
