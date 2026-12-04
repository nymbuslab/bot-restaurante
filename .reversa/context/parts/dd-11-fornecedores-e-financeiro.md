## Módulo fornecedores-e-financeiro

### Tabela `catalogo_alvos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigint PK | |
| `empresa_id` | uuid FK `empresas` on delete cascade | `UNIQUE (empresa_id, id)` (alvo de FK composta) |
| `tipo` | text | CHECK `produto` \| `variacao`; `variacao` exige `variacao_id` |
| `produto_id` | text | id do item no jsonb |
| `variacao_id` | text | id da variação |

Índices únicos parciais: `(empresa_id, produto_id) WHERE tipo='produto'` e `(empresa_id, produto_id, variacao_id) WHERE tipo='variacao'`.

### Tabela `fornecedores`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigint PK | `UNIQUE (empresa_id, id)` |
| `empresa_id` | uuid FK on delete cascade | |
| `nome` | text | CHECK não vazio |
| `documento` | text | só dígitos; único por empresa entre ativos (`fornecedores_documento_ativo_uniq`) |
| `tipo_documento` | text | CHECK `cnpj` \| `cpf` |
| `telefone`, `email`, `observacao` | text | opcionais |
| `arquivado` | boolean | soft delete |
| `criado_em`, `atualizado_em` | timestamptz | |

### Tabela `catalogo_identificadores`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `empresa_id`, `alvo_id` | FK composta → `catalogo_alvos` | `UNIQUE (empresa_id, alvo_id)` |
| `codigo_interno` | text | único por empresa |
| `gtin` | text | único por empresa |
| `atualizado_em` | timestamptz | |

### Tabela `fornecedor_alvos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `empresa_id`, `fornecedor_id` | FK composta → `fornecedores` | |
| `empresa_id`, `alvo_id` | FK composta → `catalogo_alvos` | |
| `codigo_fornecedor` | text | código do item no fornecedor |

`UNIQUE (empresa_id, fornecedor_id, alvo_id)`.

### Tabela `contas_financeiras`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigint PK | `UNIQUE (empresa_id, id)` |
| `empresa_id` | uuid FK on delete cascade | |
| `nome` | text | CHECK não vazio |
| `tipo` | text default `geral` | CHECK `geral` \| `banco` \| `caixinha` \| `fornecedor` |
| `saldo` | numeric | atualizado a cada movimento |
| `arquivada` | boolean | não aceita movimento |
| `criado_em`, `atualizado_em` | timestamptz | |

### Tabela `financeiro_movimentos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | bigint identity PK | `UNIQUE (empresa_id, id)` |
| `empresa_id`, `conta_id` | FK composta → `contas_financeiras` | |
| `tipo` | text | CHECK `implantacao` \| `pagamento` \| `estorno` \| `transferencia_debito` \| `transferencia_credito` |
| `valor` | numeric(10,2) | assinado, ≠ 0 |
| `saldo_depois` | numeric(10,2) | |
| `descricao` | text default `''` | ≤ 200 |
| `vinculo_id` | bigint | par da transferência (id do débito) |
| `estorno_de` | bigint | FK composta auto-referenciada; **sem índice único** |
| `conciliado` | boolean default false | |
| `conciliado_em`, `conciliado_por_tipo`, `conciliado_por_id` | | metadado da conciliação |
| `ator_tipo` | text | CHECK `dono` \| `funcionario` \| `sistema` |
| `ator_id` | text | |
| `criado_em` | timestamptz | |

