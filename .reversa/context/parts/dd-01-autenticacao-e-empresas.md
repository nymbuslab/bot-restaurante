## Módulo autenticacao-e-empresas

### Tabela `empresas` (tenant)

| Coluna | Tipo (código) | Obrig. | Padrão / regra | Conf. |
|--------|---------------|--------|----------------|-------|
| `id` | uuid/int | sim | gerado pelo banco; vira `req.empresaId` | 🟢 |
| `user_id` | uuid | sim | id do usuário no Supabase Auth (1 conta = 1 empresa) | 🟢 |
| `slug` | text | sim | único; `slugBase(nome)` + sufixo `-N` | 🟢 |
| `nome` | text | sim | nome do restaurante | 🟢 |
| `email` | text | sim | espelho do e-mail do Auth (atualizado em `trocarEmail`) | 🟢 |
| `ativo` | boolean | sim | `true` no cadastro; `false` = suspenso pelo master | 🟢 |
| `config` | jsonb | sim | ver estrutura abaixo | 🟢 |
| `cardapio` | jsonb | sim | `{ categorias: [] }` no cadastro | 🟢 |
| `criado_em` | timestamptz | sim | default do banco | 🟢 |
| `plano` | text | não | `essencial` \| `completo`; nulo = essencial | 🟢 |
| `assinatura_status` | text | não | `trialing`, `active`, `cortesia` liberam; demais bloqueiam | 🟢 |
| `trial_ate` | timestamptz | não | fim do trial | 🟢 |
| `proxima_cobranca` | timestamptz | não | | 🟢 |
| `stripe_customer_id` | text | não | resolve tenant nos webhooks | 🟢 |
| `stripe_subscription_id` | text | não | cancelado antes da exclusão | 🟢 |
| `assinatura_atualizada_em` | timestamptz | não | `now()` a cada `atualizarAssinatura` | 🟢 |
| `termos_aceitos_em` | timestamptz | não | `now()` no cadastro | 🟢 |
| `termos_versao` | text | não | `"2026-06-24"` | 🟢 |

### `empresas.config` (jsonb, valor inicial)

| Caminho | Tipo | Padrão |
|---------|------|--------|
| `restaurante.nome / telefone / endereco / horario` | string | nome informado / vazio |
| `atendimento.aberto` | boolean | `true` |
| `atendimento.tempoEstimado` | string | `"30 a 45 min"` |
| `atendimento.taxaEntrega` | number | `0` |
| `mensagens.boasVindas`, `boasVindasRetorno`, `despedida`, `fechado`, `atendente`, `pedidoConfirmado` | string com placeholders `{restaurante}`, `{cliente}`, `{proximaAbertura}`, `{numero}`, `{tempo}` | textos padrão |
| `mensagens.pedidoPronto.entrega / retirada` | string | textos padrão |
| `pagamentos` | string[] | `["Dinheiro","PIX","Cartão de Crédito","Cartão de Débito"]` |
| `onboarding.concluido` | boolean | `false` (ausente = conta antiga, tratada como concluída) |
| `onboarding.etapa` | number | `2` |

### Tabela `password_resets`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `token_hash` | text | SHA-256 hex do token enviado por e-mail |
| `email` | text | minúsculo |
| `expira_em` | timestamptz | criação + 1h |
| `usado` | boolean | `false` até o uso; uso único |

### Tabelas do Supabase Auth tocadas diretamente

| Tabela | Operação | Onde |
|--------|----------|------|
| `auth.sessions` | `DELETE WHERE user_id` | `empresas.revogarTodasSessoes` 🟢 |
| `auth.refresh_tokens` | apagada em cascata pela FK de `sessions` | comentário em `empresas.js:404` 🟢 |

### Objeto `req` após `exigeAuth`

| Campo | Conteúdo |
|-------|----------|
| `req.slug` | slug do tenant |
| `req.empresaId` | `empresas.id` |
| `req.ator` | `{ id: userId, tipo: "dono", permissoes: ["*"] }` |
| `req.tenantDir` | `data/tenants/{slug}` (chave, não caminho usado) |

---

