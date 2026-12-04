## Módulo 1: autenticacao-e-empresas

**Arquivos:** `src/empresas.js` (494), `src/supabase.js` (22), `src/servidor.js` linhas 100-143 (rate limit), 225-340 (middlewares), 344-568 (rotas públicas de sessão), 793-848 (reset de senha), 1832-1939 (conta); front `public/login.js`, `public/cadastro.js`, `public/redefinir-senha.js`.

**Propósito:** cadastro de tenant (empresa), login, sessão com refresh token em cookie, validação local do JWT, troca de credenciais, reset de senha, exclusão da conta e os **porteiros** de acesso por assinatura e plano.

### 1.1 Funções principais (`src/empresas.js`)

| Função | Parâmetros | Retorno | Observação |
|--------|-----------|---------|------------|
| `slugBase(nome)` | string | string | minúsculas, remove acento (NFD), não-alfanumérico vira `-`, corta em 30, fallback `"empresa"` 🟢 |
| `slugUnico(base)` | string | Promise<string> | tenta `base`, `base-2`, `base-3`... consultando `empresas.slug` 🟢 |
| `configInicial(nome)` | string | objeto `config` | config limpa do tenant novo (mensagens, pagamentos, `onboarding: { concluido:false, etapa:2 }`) 🟢 |
| `cadastrar({nome,email,senha})` | | `{slug,nome}` | cria usuário no Supabase Auth com `email_confirm:true`, depois a linha `empresas` 🟢 |
| `autenticar(email, senha)` | | `{slug,nome,token,refreshToken,onboardingConcluido,onboardingEtapa}` ou `null` | `signInWithPassword` + exige `empresas.ativo` 🟢 |
| `renovarSessao(refreshToken)` | | idem ou `null` | `refreshSession`; o refresh token **rotaciona** a cada uso 🟢 |
| `resolverPorToken(token)` | JWT | `{id,userId,slug,ativo,plano,assinaturaStatus,trialAte}` ou `null` | `jose.jwtVerify` com JWKS, issuer `${SUPABASE_URL}/auth/v1`, audience `authenticated`; em qualquer erro cai para `supabaseAdmin.auth.getUser` (rede) 🟢 |
| `emailDoToken(token)` | JWT | `{id,email}` | mesmo esquema; usado só pelo gate do super-admin 🟢 |
| `acharAuthUserPorEmail(email)` | | `{id,email}` | pagina `listUsers` até 20 páginas de 1000 (teto de 20 mil usuários) 🟢 |
| `buscarPorSlug`, `buscarPorStripeCustomer`, `listar`, `setAtivo`, `atualizarAssinatura` | | | CRUD da tabela `empresas` 🟢 |
| `podeLogar`, `acessoLiberado`, `planoDe`, `temFreteRaio`, `temCaixa`, `temPdv`, `temImpressao` | `emp` | boolean / string | porteiros de acesso (ver 1.3) 🟢 |
| `trocarSenha`, `trocarEmail`, `conferirSenha` | slug, senhaAtual, ... | | sempre revalidam a senha atual com `signInWithPassword` 🟢 |
| `revogarTodasSessoes(userId)` | | número | `DELETE FROM auth.sessions WHERE user_id=$1` (cascata para `auth.refresh_tokens`) 🟢 |
| `excluir(slug)` | | boolean | apaga `empresas` (cascata), `wa_auth`, usuário Auth, caches, imagens do Storage, pasta legada 🟢 |

### 1.2 Middlewares (`src/servidor.js`)

| Middleware | Comportamento |
|-----------|---------------|
| `exigeAuth` (227) | lê `Authorization: Bearer`; `resolverPorToken`; se `!emp` ou `!emp.ativo` → 401. Ator é sempre `{tipo:"dono", permissoes:["*"]}`. Exceção no banco → 500 e `incidentes.registrar("auth_500")`. Depois `store.ensure(tenantDir)`; falha → 500 e incidente `tenant_load` 🟢 |
| `exigePermissao(p)` (267) | dono passa direto; outro ator sem a permissão → 403 e registro em `auditoria_operacional` (`permissao_negada`) 🟢. Hoje só existe o ator dono (equipe removida em `20261120110000_remover_equipe.sql`), então o ramo de negação é **código latente** 🟡 |
| `exigeAssinatura` (284) | `acessoLiberado(emp)` senão **402** "Assinatura inativa" 🟢 |
| `exigeSuperAdmin` (323) | 503 se `SUPERADMIN_EMAIL` ausente; e-mail do JWT precisa igualar `masterEmail()` (banco `plataforma_config` com prioridade, env como bootstrap) 🟢 |
| `limitador(janelaMin, max, msg)` (122) | `express-rate-limit` com chave `Fly-Client-IP` → `req.ip`, normalizado por `ipKeyGenerator` (IPv6 /56) 🟢 |

**Limitadores configurados (janela/máximo):** login 15min/10 · login master 15/5 · cadastro 60/5 · assinatura 15/20 · refresh 15/60 · refresh master 15/20 · público 15/60 · esqueci-senha 60/5 · conta 15/10 · bot 15/10 · download 15/15 🟢

### 1.3 Regras de acesso (dois eixos)

- 🟢 `podeLogar = ativo`. Inadimplente **entra** (para conseguir pagar).
- 🟢 `acessoLiberado = ativo && assinaturaStatus ∈ {trialing, active, cortesia}`.
- 🟢 `planoDe = emp.plano || "essencial"`.
- 🟢 `temFreteRaio = temCaixa = temPdv = temImpressao = acessoLiberado && plano === "completo"`. São quatro funções idênticas de propósito (comentário em `empresas.js:354`): cada feature pode mudar de plano sozinha no futuro.
- 🟢 Suspensão é imediata: `exigeAuth` lê `ativo` do banco a cada request.

### 1.4 Sessão

- 🟢 Access token (JWT do Supabase, ~1h) fica **só em memória** no front.
- 🟢 Refresh token vai em cookie `rt` (`httpOnly`, `Secure` se HTTPS, `SameSite=Lax`, `path=/api`). Cookie `rtl` guarda a flag "lembrar". Cookie `sess=1` (não httpOnly, `path=/`) só sinaliza presença para o front tentar `/api/refresh`.
- 🟢 "Lembrar de mim" = cookie persistente de 30 dias; sem ele, cookie de sessão.
- 🟢 Agente desktop recebe o refresh **no corpo** (`/api/agente/login`, `/api/agente/refresh`) porque guarda no cofre do SO.
- 🟢 Logout usa `signOut(jwt, "local")`: derruba só o aparelho atual. Comentário cita o incidente de 2026-08-22 (o `global` deslogava todos os aparelhos do restaurante).
- 🟢 Troca de senha/e-mail logado revoga as **outras** sessões (`signOut(jwt,"others")`). Reset por e-mail revoga **todas** (`DELETE auth.sessions`).

### 1.5 Algoritmos e regras

- 🟢 **Cadastro com auto-reparo de conta órfã** (`cadastrar`): se o Auth diz que o e-mail existe e não há linha em `empresas`, tenta logar com a senha informada; se conferir, reaproveita o `user_id` e recria a linha. Se o `INSERT` falhar e o usuário foi criado agora, apaga o usuário do Auth (rollback manual).
- 🟢 **Anti-enumeração:** `/api/cadastro` responde sempre a mesma mensagem genérica em erro; `/api/esqueci-senha` responde `{ok:true}` **antes** de processar.
- 🟢 **Reset de senha:** token de 32 bytes aleatórios; grava só o SHA-256 em `password_resets`, validade 1h, uso único (`usado=true`). Link montado a partir de `PUBLIC_URL` (não do `Host`, para evitar envenenamento do link).
- 🟢 **Validações:** senha >= 6 caracteres (cadastro, troca, reset); e-mail por regex `^[^@\s]+@[^@\s]+\.[^@\s]+$`; cadastro exige `aceite === true` (Termos/Privacidade) e grava `termos_aceitos_em=now()`, `termos_versao="2026-06-24"`.
- 🟢 **Exclusão da conta** (`DELETE /api/conta`): exige `confirmacao === "EXCLUIR"` e a senha atual; cancela a assinatura no Stripe **antes** (falhou → 502 e aborta, para não deixar cobrança órfã); desconecta o bot; apaga; registra `conta_excluida` em auditoria; manda e-mail; limpa cookies.
- 🟢 **Exportar dados** (`GET /api/conta/exportar`): JSON com empresa, assinatura, config, cardápio, todos os pedidos e clientes; registra `dados_exportados`.

### 1.6 Rotas do módulo

`POST /api/cadastro` · `POST /api/login` · `POST /api/refresh` · `POST /api/logout` · `POST /api/agente/login` · `POST /api/agente/refresh` · `POST /api/esqueci-senha` · `POST /api/redefinir-senha` · `GET /redefinir-senha` · `GET /api/conta` · `PATCH /api/conta/senha` · `PATCH /api/conta/email` · `GET /api/conta/exportar` · `DELETE /api/conta` · `GET /api/status`

### 1.7 Pontos de atenção

- 🟡 `acharAuthUserPorEmail` varre até 20 mil usuários em memória a cada reset de senha. Comentário já reconhece o limite de escala.
- 🟡 `trocarEmail` atualiza o Auth e depois a coluna `empresas.email` sem transação. Falha entre os dois passos deixa e-mails divergentes.
- 🟡 `excluir` apaga a linha antes do usuário do Auth; se o Auth falhar sobra usuário órfão (logado para reconciliação manual). O auto-reparo do cadastro cobre o caso de recadastro.
- 🟡 Cabeçalho do arquivo (`empresas.js:4`) ainda fala em diretório em disco, contradito pelo comentário da linha 21. Documentação interna desatualizada.
- 🔴 `TERMOS_VERSAO` é constante no código. Não há fluxo de reaceite quando a versão muda.

---

