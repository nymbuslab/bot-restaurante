## Módulo super-admin-e-plataforma

### Tabela `plataforma_config` (singleton)

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | boolean PK default true | CHECK `id` (só existe a linha `true`) | 🟢 |
| `suporte_whatsapp` | text | só dígitos (formato wa.me) | 🟢 |
| `razao_social`, `nome_fantasia`, `cnpj`, `endereco` | text | footer da landing | 🟢 |
| `telefone` | text | só dígitos | 🟢 |
| `facebook`, `instagram` | text | | 🟢 |
| `master_email` | text | allowlist do super-admin (prioridade sobre a env) | 🟢 |
| `master_senha_hash` | text | legado; a senha hoje é do Supabase Auth | 🟡 |
| `atualizado_em` | timestamptz | | 🟢 |

RLS ligado.

### Tabela `incidentes`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigserial PK | |
| `tipo` | text not null | ≤ 40; hoje só `auth_500` |
| `mensagem` | text | ≤ 500 |
| `ocorrencias` | int default 1 | repetições na janela de 5 min |
| `primeira_vez`, `ultima_vez` | timestamptz | índice em `ultima_vez DESC` |

Global (sem `empresa_id`).

### Variáveis de ambiente (só nomes)

| Nome | Uso |
|------|-----|
| `SUPERADMIN_EMAIL` | liga o painel master e serve de bootstrap da allowlist |
| `SUPORTE_WHATSAPP` | fallback do WhatsApp de suporte |

### Resposta de `GET /api/admin/metrics`

| Campo | Conteúdo |
|-------|----------|
| `totais` | `restaurantes, ativos, suspensos, conectados, pedidosMes, trial, pagantes, cortesia, atraso, cancelados, semAssinatura` |
| `porTenant` | `{slug: {pedidosMes, conectado}}` |

