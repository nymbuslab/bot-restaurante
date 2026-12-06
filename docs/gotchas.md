# Pontos de atenção (gotchas)

- **A conta do restaurante é COMPARTILHADA — nunca derrube todas as sessões no logout.**
  Um restaurante tem uma conta e vários aparelhos logados nela ao mesmo tempo: o PDV do
  balcão, o celular do dono, o tablet do salão. Regras de segurança pensadas para conta
  pessoal ("sair encerra tudo") **quebram a operação**: uma pessoa clicando em Sair tira a
  loja inteira do ar no meio do movimento. `POST /api/logout` usa `signOut(token, "local")`.
  Derrubar a credencial inteira só onde o objetivo é esse: **reset de senha**
  (`revogarTodasSessoes`) e **troca de credencial** (`others`, que preserva quem está
  mexendo). No **painel master** o `"global"` é correto — ali é uma pessoa só.
  Aprendido no incidente de 2026-08-22 (ver `PROGRESSO.md`).
- **Rate limit tem que ser por IP REAL (`Fly-Client-IP`), não por `req.ip`.** Atrás do Fly,
  `trust proxy` sozinho não garante o IP de origem: quando o `X-Forwarded-For` não traz o hop
  esperado, `req.ip` cai no IP interno do proxy e **a plataforma inteira divide o mesmo balde**
  (10 logins por 15min somando todos os restaurantes). O `limitador()` de `servidor.js` usa
  `chaveDoIp`, que prefere o cabeçalho do Fly e normaliza IPv6 com `ipKeyGenerator`. Um
  limitador novo **precisa** passar por `limitador()`; criar um `rateLimit()` solto reintroduz
  o balde compartilhado. Sintoma quando quebra: o login **funciona** (a sessão é criada) e
  mesmo assim a tela diz "muitas tentativas".

- **Mensagens em tempo real (anti-massa)**: ao conectar, o Baileys entrega o histórico/sync.
  O bot SÓ processa mensagens com `type === 'notify'` (recebidas ao vivo), ignorando
  `'append'` (histórico). NÃO remover esse filtro em `multi-bot.js` — é o que evita responder
  a conversas antigas em massa (equivale ao antigo filtro de timestamp do whatsapp-web.js).
- **Conexão manual + restauração no boot**: a primeira conexão continua sendo disparada pelo painel
  (`POST /api/bot/conectar`), para não gerar QR fantasma. Depois que um tenant já tem credencial salva
  em `wa_auth`, o job `restaurarBots()` no `index.js` reconecta automaticamente os slugs com acesso
  liberado após restart/deploy. Reconexão controlada via `connection.update`:
  `restartRequired` (normal pós-QR) reconecta; quedas transitórias reconectam com teto. A decisão
  fica na função pura `decidirFechamento` (`src/multi-bot.js`, testes em `test/whatsapp-queda.test.js`):
  `loggedOut` (401) com credencial pareada **apaga a sessão** (senão todo boot toma 401 de novo e o
  "Conectar" reusa a sessão morta); 403, 440, 500/411 e reconexão esgotada param sem apagar. Toda queda
  passa por `src/wa-aviso.js`: incidente no Monitoramento (`whatsapp_desconectado`; o 403 segue como
  `whatsapp_recusado`), estado persistido nas colunas `whatsapp_*` de `empresas` (`src/wa-estado.js`)
  e e-mail ao dono, **uma vez por queda** (trava `whatsapp_aviso_em`) e só com acesso liberado.
  **Pareado = `creds.me.id`, não `creds.registered`:** no Baileys 6.7 o `registered` só vira true no
  pareamento por código; no fluxo por QR fica false. O botão Desconectar do painel grava
  `whatsapp_status = 'pausado'` e o `restaurarBots()` pula esses slugs; os outros chamadores de
  `desconectar` (suspensão, cancelamento, reset) não pausam. No `connection: open`, o número conectado
  (`sock.user.id` → `jidDecode`) é guardado e exposto por `getEstado` como `numero`; o painel
  o exibe no estado "conectado" da aba Conexão.
- **Memória por tenant**: sem Chromium — cada tenant é só uma conexão WebSocket (Baileys),
  consumo de RAM baixíssimo. A máquina de 1 GB no Fly.io suporta muito mais tenants do que
  os ~3–4 da era Chromium/Puppeteer.
- **Sessão WhatsApp**: persistida na tabela `wa_auth` (Postgres), por slug — adapter
  `usePostgresAuthState` em `src/wa-auth.js` (substitui o `useMultiFileAuthState`). Reset =
  `multiBot.resetarSessao` → apaga as linhas do tenant (novo QR). Creds/chaves serializadas
  com `BufferJSON`. NÃO há mais pasta `baileys-*/` em disco.
  - **Escala/volume:** uma conexão gera ~50 linhas minúsculas (≈20 KB): `pre-key` (~30,
    **bounded** — repostas conforme consumidas), `app-state-sync-key`, `creds`, e 1 `session:`
    por cliente atendido. PK `(slug, chave)` + **UPSERT** (`ON CONFLICT DO UPDATE`): **reconectar
    NÃO duplica** — o nº de linhas depende do conteúdo da sessão, não de quantas vezes conecta.
    O único crescimento é ~1 `session:` por cliente novo (≈1 KB cada); trivial pro Postgres.
    **Higiene automática:** `limparSessoesAntigas` (em `wa-auth.js`, agendada no `index.js` —
    1x no boot + a cada 24h) apaga `session:*` inativas há +90 dias (coluna `atualizado_em`);
    seguro, pois o Baileys recria a sessão no próximo contato. NÃO toca creds/pre-keys.
  - **Sensível:** essas linhas SÃO a sessão do WhatsApp (quem lê pode sequestrar a conexão).
    Protegidas por RLS + conexão privilegiada do backend; `SERVICE_ROLE_KEY` nunca no front/git.
- **Imagens do cardápio**: no Supabase Storage (bucket público `cardapio`, pasta `{slug}/`).
  O upload (`POST /api/imagem`) sobe pro Storage e o item guarda a URL pública; não há mais
  rota `/imagens` nem arquivos em disco. Bucket criado por `npm run setup-storage`.
- **Avisar cliente**: `POST /api/pedido/avisar` envia, pelo socket do tenant
  (`enviarMensagem(slug, jid, texto)`), uma mensagem de "pedido pronto". Templates editáveis
  em `empresas.config` → `mensagens.pedidoPronto.entrega`/`.retirada` (variáveis `{cliente}` e
  `{numero}`). Envio **MANUAL**, 1 cliente por clique — nunca automático/massa. Exige WhatsApp
  conectado; normaliza o telefone para `<digitos>@s.whatsapp.net`; grava `avisadoEm` no sucesso.
- **Segurança**: login de restaurante via **Supabase Auth** (senha em bcrypt; access token JWT
  renovado por refresh cookie `httpOnly`, sobrevive a reinício do app). Super-admin também usa
  **Supabase Auth**: vira master por allowlist de e-mail (`plataforma_config.master_email`, bootstrap
  em `SUPERADMIN_EMAIL`). Token master fica em `sessionStorage` e o logout master revoga globalmente.
  HTTPS é responsabilidade do host (no Fly era automático; em VPS depende de Nginx + TLS).
- **Primeiro acesso**: a primeira empresa é criada pelo wizard público (`/cadastro.html`) ou
  pelo super-admin (`/admin-master`). Tenant novo nasce limpo (ver `empresas.configInicial`,
  gravado no `config` jsonb).
- **Cache do store (1 instância)**: `store.js` mantém config/cardápio em memória por tenant;
  `setConfig/setCardapio` gravam no Postgres e atualizam o cache. Como é processo único, fica
  coerente; várias instâncias exigiriam invalidação/pub-sub.
- **Pooler do Supabase**: para app sempre-ligado, prefira o **Session pooler (5432)** ao
  Transaction pooler (6543) — `db.js` avisa no boot se detectar 6543.
- **Backup não é consequência de ser stateless**: dados e sessões estão no Postgres e imagens no
  Storage. Sem Supabase Pro não há PITR nem backup automático do projeto, então a proteção é
  própria: `.github/workflows/backup.yml` roda todo dia e reúne o dump de `public`, as contas
  e identidades do Supabase Auth e os objetos do bucket `cardapio`. `scripts/backup.js`
  criptografa o pacote inteiro com `age` antes de enviá-lo ao Cloudflare R2. O workflow
  manual de ensaio restaura em Supabase locais temporários e confere login, isolamento e
  Storage. Veja [DEPLOY.md](../DEPLOY.md#ensaio-das-contas-do-supabase-auth). A retenção
  de objetos antigos é uma lifecycle rule
  configurada direto no bucket R2 (painel Cloudflare, não código) — apaga com mais de 60 dias.
  Ver o programa maior de
  estoque/custos em [`estoque-e-custos/`](estoque-e-custos/README.md).
- **Monitoramento (2 camadas, complementares)**: (1) **Externo** — monitor de uptime
  (UptimeRobot, grátis) batendo em `GET /health` (rota leve em `servidor.js`, devolve
  `{ok:true,uptime}` — só **vivacidade**, NÃO testa o Supabase), a cada 5 min, com alerta por
  e-mail/push. É a **única** forma de saber que o app **caiu** (o painel é servido pelo próprio
  app → não abre se ele está offline). Monitorar o domínio do cliente (`pedidos.…/health`) pega
  app+DNS+cert; o `fly.dev/health` isola o app. (2) **Interno** — aba **Monitoramento** no
  `/admin-master` (banco/latência, app, bots, fila) + **histórico de incidentes** (`incidentes.js`);
  só visível **com o app no ar**. Resumo: o externo avisa "app/host caiu"; o interno mostra
  "banco lento/fora" quando está tudo de pé.
- **Host do Fly morto (💀 "machine's host is unreachable")**: de vez em quando um host físico
  do Fly (não o app) tem problema de infraestrutura do provedor. A VM fica "zumbi": o
  `flyctl status` mostra `started`, mas nada chega até ela — nem tráfego, nem os próprios
  comandos `stop`/`restart`/`machine restart`, que devolvem **408** (timeout), porque o pedido
  nunca é entregue ao host morto. A única saída é destruir o registro da máquina (aceito
  mesmo com host inacessível, é operação administrativa na API) e recriar do zero:
  ```
  flyctl machine destroy <id> -a bot-restaurante --force
  flyctl deploy -a bot-restaurante --ha=false
  ```
  Os dados e as sessões persistidas ficam no Supabase. **Produção deve rodar com uma máquina ativa**.
  Use `npm run deploy:fly` nas atualizações de rotina. O processo guarda estado em memória
  (cache do cardápio, sessões do bot,
  dedup do webhook Stripe, rate limit) e a restauração de bots no boot conectaria o mesmo número de
  WhatsApp nas duas, derrubando uma por `connectionReplaced`. Redundância real exige tirar esse estado
  da memória antes.
