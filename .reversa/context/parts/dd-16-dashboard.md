## Módulo dashboard

### Tabela `itens_venda` (projeção por trigger)

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigserial PK | | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `pedido_id` | bigint FK `pedidos` on delete cascade | índice | 🟢 |
| `numero` | integer | nº do pedido | 🟢 |
| `origem` | text | `web` \| `pdv` \| `mesa` | 🟢 |
| `item_id` | bigint, sem FK | `NULLIF(it->>'id','')::bigint`; índice `(empresa_id, item_id)` | 🟢 |
| `descricao` | text default `''` | nome como vendido | 🟢 |
| `unidade` | text default `'un'` | `un` \| `kg` | 🟢 |
| `qtd` | numeric | decimal | 🟢 |
| `preco_unit` | numeric | preço base unitário | 🟢 |
| `adicionais` | numeric | opcionais + variações por unidade | 🟢 |
| `subtotal` | numeric | `round((preco_unit + adicionais) × qtd, 2)` | 🟢 |
| `opcionais`, `variacoes`, `composicao` | jsonb default `[]` | exibição | 🟢 |
| `observacao` | text | | 🟢 |
| `criado_em` | timestamptz | = `criado_em` do pedido; índice `(empresa_id, criado_em)` | 🟢 |

RLS ligado sem policy, grants revogados (`rls_hardening_2`).

### Resposta de `GET /api/dashboard`

| Campo | Conteúdo |
|-------|----------|
| `hojeBR` | `YYYY-MM-DD` |
| `vendas` | `{hoje, ontem, sete, mes}` (R$) |
| `labels` | textos das janelas (`dd/mm/aaaa`, `dd/mm a dd/mm`, `Mês de aaaa`) |
| `serieDia[]` | 30 × `{rotulo dd/mm, valor}` |
| `serieMes[]` | 12 × `{rotulo "Mmm de aaaa", valor}` |
| `top10[]` | `{nome, valor}` |
| `ranking[]` | 6 × `{nome da categoria, qtd}` |
| `visao` | `{ticket, taxaCanc (%), canais[{nome, pct}], pagamento {nome, pct} \| null}` |

