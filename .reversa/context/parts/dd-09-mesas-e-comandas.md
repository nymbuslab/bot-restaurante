## Módulo mesas-e-comandas

### Tabela `mesas`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigint identity PK | | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `nome` | varchar(20) not null | `UNIQUE (empresa_id, nome)` | 🟢 |
| `status` | varchar(20) default `livre` | CHECK `livre` \| `ocupada` \| `pediu_conta` \| `fechando` | 🟢 |
| `taxa_servico` | numeric(5,2) default 0 | % fotografado na abertura | 🟢 |
| `pessoas` | integer not null default 1 | 1..99 no app | 🟢 |
| `total_consumido` | numeric(10,2) default 0 | cache recalculado dos pedidos da sessão | 🟢 |
| `qr_code_token` | text | sem uso nas rotas | 🟡 |
| `ordem` | integer default 0 | ordem na grade | 🟢 |
| `aberta_em` | timestamptz | início da sessão; `NULL` quando livre | 🟢 |
| `fechada_em` | timestamptz | última liberação | 🟢 |
| `criado_em` | timestamptz default now() | | 🟢 |

RLS ligado sem policy; grants de `anon`/`authenticated` revogados.

### Colunas de outras tabelas

| Tabela.coluna | Tipo | Regra |
|---------------|------|-------|
| `pedidos.mesa_id` | bigint FK `mesas` on delete set null | `NULL` = fora de mesa; índice parcial |
| `caixa_movimentos.mesa_id` | bigint FK `mesas` on delete set null | pagamento de mesa (sem `pedido_id`) |

### Pedido de mesa (`pedidos`)

| Campo | Valor |
|-------|-------|
| `origem` | `'mesa'` |
| `tipo_entrega` | `'Balcão'` |
| `cliente` | `Mesa <nome>` (renomeado na transferência) |
| `status` | `novo` enquanto a sessão está aberta |
| `recebido_em` | preenchido em `finalizarFechamento` |

### Comanda do PDV (`pedidos`)

| Campo | Valor |
|-------|-------|
| `origem` | `'pdv'` |
| `tipo_entrega` | `'Comanda'` |
| `recebido_em` | `NULL` até o recebimento no caixa |

### `config.mesas` (jsonb da empresa)

| Campo | Tipo | Padrão | Faixa |
|-------|------|--------|-------|
| `taxaServico` | number (%) | 10 | 0..100 |
| `alertaParadaMin` | number (min) | 30 | 0..600 (0 desliga) |

### Detalhe da mesa (`GET /api/mesas/:id`)

| Campo | Conteúdo |
|-------|----------|
| dados da mesa | `id, nome, status, taxaServico, pessoas, totalConsumido, abertaEm, …` |
| `pedidos[]` | `{id, numero, status, itens, total, observacao, criadoEm}` da sessão |
| `resumo` | `{subtotal, taxaServico, total}` |
| `recebido` | soma dos recebimentos da sessão |
| `falta` | `max(0, total − recebido)` |
| `porPessoa` | `{min, max}` ou `null` com 1 pessoa |

