## Módulo infraestrutura

### Variáveis de ambiente (só nomes)

| Nome | Obrigatória | Uso |
|------|-------------|-----|
| `DATABASE_URL` | sim | Postgres (Session pooler 5432 recomendado) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | sim | Auth, Storage, CSP |
| `PORT` | não | padrão 3000 no Fly |
| `PUBLIC_URL` | não | link limpo do cardápio no bot |
| `CARDAPIO_LINK_SECRET` | não | links antigos `?p=` |
| `GEOAPIFY_API_KEY` | não | frete por raio |
| `STRIPE_*` | não | ver assinatura-e-planos |
| `RESEND_API_KEY`, `EMAIL_FROM` | não | e-mail |
| `SUPERADMIN_EMAIL`, `SUPORTE_WHATSAPP` | não | super-admin |
| `PERMITIR_BANCO_EM_TESTE` | não | libera banco no runner de teste |
| `BANCO_DE_TESTE` | integração | marca do `.env.test` |
| `BACKUP_AGE_PUBLIC_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | backup | workflow de backup |

### Recursos de execução (`fly.toml`)

| Item | Valor |
|------|-------|
| App | `bot-restaurante` |
| Região | `gru` |
| VM | shared, 1 CPU, 512 MB |
| Porta interna | 3000, HTTPS forçado |
| Máquinas | `min_machines_running = 1`, `auto_stop = off`, `auto_start = true` |
| Health check | `GET /health` a cada 15 s, timeout 5 s, grace 30 s |

### Jobs em processo (`index.js`)

| Job | Primeira execução | Intervalo |
|-----|-------------------|-----------|
| Higiene de sessões WA | 30 s | 24 h |
| Anonimizar pedidos / remover clientes | boot | 24 h |
| Auditoria | 75 s | 24 h |
| Fila de impressão | 90 s | 24 h |
| Incidentes, estoque | 105 s | 24 h |
| Sessões de conversa em memória | | 10 min |
| Restaurar bots | 10 s | uma vez |

