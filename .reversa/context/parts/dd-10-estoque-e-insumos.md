## Módulo estoque-e-insumos

### Campos de estoque no cardápio (jsonb `empresas.cardapio`)

| Caminho | Tipo | Regra | Conf. |
|---------|------|-------|-------|
| `categorias[].itens[].estoque` | number \| string \| null | ausente/`null`/`""` = sem controle; 0 = esgotado; un inteiro, kg 3 casas | 🟢 |
| `categorias[].itens[].estoqueMinimo` | number | alerta "baixo" quando `0 < saldo ≤ mínimo` | 🟢 |
| `categorias[].itens[].variacoes[].estoque` | number | saldo por opção (sempre un); item com variações não tem saldo próprio | 🟢 |
| `categorias[].itens[].ficha` | `[{insumoId, qtd}]` | inerte | 🟢 |
| `grupos[].opcoes[].ficha` | `[{insumoId, qtd}]` | inerte | 🟢 |
| `_estoqueEditado` | boolean transitório | só no envio do editor; nunca persistido | 🟢 |

### Tabela `estoque_movimentos`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigserial PK | desempate do cursor | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `item_id` | text not null, **sem FK** | id do item do cardápio ou `ins_<id>` (insumo) | 🟢 |
| `variacao_id` | text | preenchido quando o saldo é da variação | 🟢 |
| `tipo` | text not null | `venda` \| `devolucao` \| `entrada` \| `perda` \| `contagem` \| `ajuste` (validado no app) | 🟢 |
| `quantidade` | numeric not null | assinada | 🟢 |
| `saldo_depois` | numeric not null | saldo após o movimento | 🟢 |
| `descricao` | text default `''` | nome do produto no momento (≤ 120) | 🟢 |
| `unidade` | text default `'un'` | `un` \| `kg` | 🟢 |
| `pedido_id` | bigint, **sem FK** | venda/devolução | 🟢 |
| `numero` | integer | nº do pedido (sem join) | 🟢 |
| `obs` | text | ≤ 200 | 🟢 |
| `criado_em` | timestamptz default now() | retenção de 12 meses | 🟢 |

Índices: `(empresa_id, item_id, variacao_id, criado_em DESC)` e `(empresa_id, criado_em DESC)`. RLS ligado sem policy, grants revogados.

### Tabela `insumos` (inerte)

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigserial PK | |
| `empresa_id` | uuid FK on delete cascade | |
| `nome` | text not null | único por empresa (`lower(nome)`) entre não arquivados |
| `unidade` | text default `'un'` | CHECK `un` \| `kg` \| `l` |
| `saldo` | numeric(14,3) default 0 | pode ser negativo |
| `minimo` | numeric(14,3) default 0 | CHECK ≥ 0 |
| `custo` | numeric(12,4) | opcional, sem tela |
| `arquivado` | boolean default false | nunca apaga |
| `criado_em` | timestamptz | |

### Resposta de `GET /api/estoque`

| Campo | Conteúdo |
|-------|----------|
| `linhas[]` | um alvo por produto ou variação: `{itemId, variacaoId, nome, controlado, quantidade, minimo, esgotado, baixo, unidade, …}` |
| `contadores` | `{controlados, esgotados, baixos}` |

