## Módulo pedidos-e-clientes

### Tabela `pedidos`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigint identity | PK | 🟢 |
| `empresa_id` | uuid | FK `empresas` on delete cascade | 🟢 |
| `numero` | integer | `MAX+1` por empresa; único `(empresa_id, numero)` | 🟢 |
| `status` | text | `novo` \| `cancelado` | 🟢 |
| `cliente`, `telefone`, `endereco` | text | PII; anonimizados após 12 meses | 🟢 |
| `chat_id` | text | JID do WhatsApp (token legado) ou vazio | 🟢 |
| `tipo_entrega` | text | `Entrega` \| `Retirada` \| `Balcão` \| `Comanda` (PDV) | 🟢 |
| `pagamento` | text | forma; vazio em venda dividida | 🟢 |
| `pagamento_resumo` | text | "PIX R$ 20,00 · Dinheiro R$ 5,00"; NULL até receber | 🟢 |
| `taxa_entrega` | numeric(10,2) | default 0 | 🟢 |
| `itens` | jsonb | ItemPedido[] | 🟢 |
| `total` | numeric(10,2) | subtotal + taxa − desconto | 🟢 |
| `desconto` | numeric(10,2) | PDV, default 0 | 🟢 |
| `observacao` | text | pedido inteiro | 🟢 |
| `troco_para` | numeric(10,2) | dinheiro no web; NULL sem troco | 🟢 |
| `origem` | text | `web` \| `pdv` \| `mesa`, default `web` | 🟢 |
| `mesa_id` | | FK da mesa (módulo mesas) | 🟢 |
| `criado_em` | timestamptz | default now() | 🟢 |
| `avisado_em` | timestamptz | aviso de pronto enviado | 🟢 |
| `recebido_em` | timestamptz | pago (módulo caixa) | 🟢 |
| `impresso_em` | timestamptz | agente imprimiu (só web) | 🟢 |
| `reservado_em`, `reservado_por` | timestamptz, text | claim de impressão, expira em 30 s | 🟢 |

Índices: `(empresa_id, criado_em desc)`, único `(empresa_id, numero)`. RLS ligado sem policy.

### ItemPedido (elemento de `pedidos.itens`)

| Campo | Tipo | Observação |
|-------|------|------------|
| `id` | number | item do cardápio |
| `nome` | string | snapshot |
| `preco` | number | preço base unitário |
| `qtd` | number | decimal no kg (PDV) |
| `unidade` | `un` \| `kg` | opcional |
| `composicao` | `{grupo, itens, ids}[]` | grátis |
| `opcionais` | `{nome, preco, qtd, id}[]` | somam ao unitário |
| `variacoes` | `{id, nome, preco, qtd}[]` | somam ao unitário |
| `observacao` | string | ≤ 200; apagada na anonimização |

### Tabela `itens_venda` (projeção por trigger `trg_sync_itens_venda`)

| Coluna | Tipo | Regra |
|--------|------|-------|
| `empresa_id`, `pedido_id` | uuid, bigint | cascata |
| `numero`, `origem`, `criado_em` | | copiados do pedido |
| `item_id` | bigint | referência solta (sem FK) |
| `descricao` | text | nome como vendido |
| `unidade`, `qtd` | text, numeric | |
| `preco_unit` | numeric | preço base |
| `adicionais` | numeric | Σ opcionais + variações por unidade |
| `subtotal` | numeric | `round((preco_unit + adicionais) · qtd, 2)` |
| `opcionais`, `variacoes`, `composicao` | jsonb | display |
| `observacao` | text | |

Trigger `AFTER INSERT OR UPDATE OF itens`: apaga e regrava as linhas do pedido. Índices `(pedido_id)`, `(empresa_id, item_id)`, `(empresa_id, criado_em)`.

### Tabela `clientes`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | uuid | PK | 🟢 |
| `empresa_id` | uuid | FK cascade | 🟢 |
| `nome`, `telefone`, `chat_id` | text | default `''`; único parcial `(empresa_id, telefone) WHERE telefone <> ''` | 🟢 |
| `criado_em`, `atualizado_em` | timestamptz | retenção usa `atualizado_em` | 🟢 |

Colunas **pendentes** (só existem depois de aplicar `20261128120000_clientes_cadastro_painel`, ainda não versionada; as de nome parecido de 2026-07-10 foram removidas em `20260713120000_drop_fiado`):

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `tipo` | `PF` \| `PJ` | CHECK, default `PF` | 🟡 |
| `apelido`, `documento`, `ie_rg`, `email`, `observacoes`, `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf` | text | cadastro do painel; `documento` único parcial `WHERE documento <> ''` | 🟡 |
| `permite_prazo`, `limite_credito` (0 = sem limite), `ao_estourar` (`avisar`\|`bloquear`), `vencimento_tipo` (`dia_fixo`\|`dias_apos`), `vencimento_valor` | | crédito A Prazo, inerte até a etapa 3 | 🟡 |
| `editado_painel_em` | timestamptz | NULL = cliente automático; ainda não lido pelo código | 🟡 |


### Tabela `enderecos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | uuid | PK |
| `cliente_id` | uuid | FK `clientes` cascade |
| `empresa_id` | uuid | FK cascade |
| `cep`, `logradouro`, `numero`, `complemento`, `bairro`, `cidade`, `uf`, `apelido` | text | default `''`; sem duplicar `(cliente, cep, logradouro, numero)` |
| `criado_em` | timestamptz | |

