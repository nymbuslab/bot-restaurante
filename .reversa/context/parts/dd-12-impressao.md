## Módulo impressao

### Tabela `impressao_fila`

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | bigserial PK | ordem de impressão | 🟢 |
| `empresa_id` | uuid FK `empresas` on delete cascade | | 🟢 |
| `tipo` | text not null | ≤ 40; ex.: `pdv`, `mesa-cozinha`, `mesa-conta`, `mesa-comprovante`, `mesa-comprovante-parcial`, `comanda-pre-conta`, `caixa`, `caixa-comprovante`, `reimpressao` | 🟢 |
| `vias` | jsonb default `[]` | array de textos prontos (48 colunas); vias vazias descartadas | 🟢 |
| `criado_em` | timestamptz default now() | | 🟢 |
| `impresso_em` | timestamptz | `NULL` = pendente | 🟢 |
| `reservado_em` | timestamptz | claim; vence em 30 s | 🟢 |
| `reservado_por` | text | id da sessão do agente (≤ 64) | 🟢 |

Índice parcial `(empresa_id, id) WHERE impresso_em IS NULL`. RLS ligado sem policy, grants revogados.

### Colunas de impressão em `pedidos`

| Coluna | Tipo | Regra |
|--------|------|-------|
| `impresso_em` | timestamptz | delivery já impresso pelo agente |
| `reservado_em` | timestamptz | claim de 30 s |
| `reservado_por` | text | id da sessão do agente |

### Config local do agente (`agente-impressora/main/config.js`)

| Campo | Valores |
|-------|---------|
| `conexao` | `rede` \| `serial` \| `usb` |
| `alvo` | `IP[:porta]` (9100 padrão), porta COM, ou nome da fila do Windows |
| `baud` | serial |
| `corte` | `parcial` (padrão) \| outro modo suportado pelo encoder |
| `semAcento` | boolean |
| `vias` | `{cozinha, cupom}` (só delivery) |
| `copias` | inteiro ≥ 1 (só delivery) |

### Config de impressão no tenant

| Caminho | Uso |
|---------|-----|
| `config.impressao.caixa.{suprimento, sangria, cancelamento}` | comprovantes de caixa (módulo caixa) |
| item do cardápio `cozinha: true` | entra na via da cozinha do PDV, mesa e acréscimo |

