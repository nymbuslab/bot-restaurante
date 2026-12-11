# Autenticação do restaurante e o `req.ator`

## Contrato de entrada

- `POST /api/login` recebe `{ email, senha, lembrar }` e chama `empresas.autenticar(email, senha)` (`src/servidor.js:437-451`). O refresh token vai só para cookie httpOnly (`setSessaoCookies`, `src/servidor.js:442`).
- `POST /api/refresh` lê o refresh token do cookie e rotaciona o cookie (`src/servidor.js:455-470`).
- `POST /api/logout` usa `signOut(jwt, "local")`: derruba só a sessão deste aparelho, porque a conta do restaurante é compartilhada entre aparelhos (comentário em `src/servidor.js:585-600`; incidente de 2026-08-22 citado ali).
- Toda rota autenticada passa por `exigeAuth` (`src/servidor.js:219-271`), que lê `Authorization: Bearer <jwt>` e chama `empresas.resolverPorToken(token)` (`src/empresas.js:231-255`).
- `resolverPorToken` valida o JWT localmente com `jose.jwtVerify` contra o JWKS (issuer `<SUPABASE_URL>/auth/v1`, audience `authenticated`); em erro, cai para `supabaseAdmin.auth.getUser(token)` (`src/empresas.js:235-245`). Depois busca a empresa por `user_id` (`src/empresas.js:247-253`).

## Contrato de saída

- Login devolve `{ token, slug, nome, onboardingConcluido, onboardingEtapa, reaceiteNecessario }` (`src/servidor.js:443-447`). Refresh devolve o mesmo, sem `onboardingEtapa` (`src/servidor.js:466`).
- `exigeAuth` monta, hoje sempre, `req.ator = { id: emp.userId, tipo: "dono", permissoes: ["*"] }` (`src/servidor.js:226`, `:252`), além de `req.slug`, `req.empresaId` e `req.tenantDir` (`src/servidor.js:250-253`).
- No front, o access token vive só em memória (`let token`, `public/app.js:7`). `iniciarSessao()` chama `/api/refresh` e fixa `painelAtor = { tipo: "dono", permissoes: ["*"] }` (`public/app.js:33-51`, linha `:43`). O wrapper `api()` renova uma vez no 401 e, se falhar, limpa `sessionStorage` e manda para `login.html` (`public/app.js:71-91`).

## Limites e cotas

- Access token do Supabase dura cerca de 1 hora (comentários em `public/app.js:6` e `src/servidor.js:586`). Número exato da configuração do projeto Supabase: NÃO DOCUMENTADO no repositório.
- Rotas de login e refresh têm rate limit (`loginLimiter`, `refreshLimiter`), com chave `Fly-Client-IP` via `limitador()` (`src/servidor.js:124-131`). Valores dos limites: ver a definição de cada limitador em `src/servidor.js` (não lidos nesta ingestão).
- `exigeAuth` faz um SELECT por request em `empresas` (`src/empresas.js:247`) e checa `ativo` a cada request (`src/servidor.js:235`).

## Erros conhecidos e tratamento

- Token inválido, empresa inexistente ou `ativo = false` → 401 `{ erro: "Não autorizado" }` (`src/servidor.js:235`).
- Falha do banco ao resolver o token → 500, `console.error` e `incidentes.registrar("auth_500", ...)` (`src/servidor.js:227-233`).
- Termos pendentes → 428 `{ codigo: "termos_pendentes" }`, com exceções para conta, exportação, cancelamento e impressão (`src/servidor.js:237-248`). O front trata em `public/app.js:85-88`.
- Cache frio do tenant → `store.ensure` antes de liberar a rota; em falha, 500 (`src/servidor.js:262-269`).

## Riscos para a nossa implementação

- A identidade da pessoa (funcionário) não existe hoje em lugar nenhum: o JWT é do dono e o `req.ator` é fixo. A Equipe precisa de um segundo fator de identidade por request, que `exigeAuth` hoje não lê.
- O token do front some ao recarregar (só memória). A premissa "continua identificada naquele aparelho mesmo recarregando, até 12 horas" (`docs/equipe.md`) exige guardar algo além do access token, que hoje é deliberadamente não persistido (`public/app.js:5-6`).
- O agente de impressão usa o mesmo `exigeAuth` com o JWT do dono (`/api/agente/*`, `src/servidor.js:473-527`). Se a identificação passar a ser obrigatória em todas as rotas, o agente quebra.
- Logout é "local" por regra que já causou incidente (`CLAUDE.md`, seção Convenções). "Trocar usuário" não pode derrubar a sessão do e-mail.

## Fonte

`src/servidor.js:124-131, 219-271, 437-475, 585-600`; `src/empresas.js:231-275`; `public/app.js:1-91`; `CLAUDE.md` (Multi-tenant, Convenções), acessados em 2026-12-11.
