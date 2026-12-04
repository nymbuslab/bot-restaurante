## Módulo caixa

### Tabela `caixas`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigint identity PK | | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `aberto_em` | timestamptz default now() | base do cálculo de `vencido` (fuso BR) | 🟢 |
| `fechado_em` | timestamptz | preenchido no fechamento | 🟢 |
| `fundo_troco` | numeric(10,2) default 0 | ≥ 0 (checado no app) | 🟢 |
| `status` | text default `'aberto'` | `aberto` \| `fechado`; índice único parcial: 1 aberto por empresa | 🟢 |
| `operador` | text | opcional, da abertura | 🟢 |
| `obs_abertura` | text | opcional | 🟢 |
| `contado_dinheiro` | numeric(10,2) | contado em espécie | 🟢 |
| `contado_eletronico` | numeric(10,2) | soma das formas não dinheiro | 🟢 |
| `diferenca` | numeric(10,2) | global: contado total − `totalEmCaixa` (linhas antigas: só dinheiro) | 🟢 |
| `detalhe_fechamento` | jsonb | snapshot (abaixo) | 🟢 |
| `observacao` | text | sem uso encontrado no código | 🟡 |

### `caixas.detalhe_fechamento` (jsonb)

| Caminho | Conteúdo |
|---------|----------|
| `contadoPorForma` | `{forma: valor}` lançado pelo operador |
| `esperadoPorForma` | `{forma: valor}` (Dinheiro = espécie inteira) |
| `eletronicoPorForma` | `{forma: valor}` sem dinheiro |
| `esperado` | `{totalEmCaixa, especie, eletronico}` |
| `contado` | `{dinheiro, eletronico}` |
| `relatorio` | texto 80mm (48 colunas) para reimpressão |

### Tabela `caixa_movimentos`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigint identity PK | ordem do extrato | 🟢 |
| `caixa_id` | bigint FK `caixas` on delete cascade | | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `tipo` | text | `recebimento` \| `sangria` \| `suprimento` \| `estorno` \| `cancelamento` (sem CHECK no banco) | 🟢 |
| `forma_pagamento` | text | nome da forma; `NULL` em sangria/suprimento | 🟢 |
| `valor` | numeric(10,2) not null | sempre positivo; o sinal vem do `tipo` | 🟢 |
| `valor_pago` | numeric | entregue pelo cliente; `NULL` = não rastreado | 🟢 |
| `troco` | numeric | CHECK `troco ≥ 0`; CHECK `valor_pago = valor + troco` quando informado | 🟢 |
| `pedido_id` | bigint FK `pedidos` on delete set null | índice parcial | 🟢 |
| `mesa_id` | FK mesas | recebimento de mesa (módulo mesas-e-comandas) | 🟢 |
| `descricao` | text | ex.: `Estorno recebimento #12`, `Cancelamento pedido #12` | 🟢 |
| `criado_em` | timestamptz default now() | | 🟢 |

Ambas as tabelas: RLS ligado sem policy, grants de `anon`/`authenticated` revogados.

### Coluna em `pedidos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `recebido_em` | timestamptz | `NULL` = a receber; estorno volta para `NULL` |

### `config.impressao.caixa` (jsonb da empresa)

| Campo | Tipo | Padrão |
|-------|------|--------|
| `suprimento` | boolean | false |
| `sangria` | boolean | false |
| `cancelamento` | boolean | false |

Liga o comprovante 80mm de cada movimento (só `true` explícito imprime).

