## Módulo lgpd-auditoria-e-email

### Tabela `auditoria` (global)

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `id` | PK | | 🟢 |
| `evento` | text not null | `conta_criada`, `conta_excluida`, `dados_exportados`, `mesa_cancelada`, `mesa_transferida` | 🟢 |
| `slug` | text, **sem FK** | sobrevive à exclusão da conta; índice | 🟢 |
| `detalhe` | jsonb default `{}` | sem PII por convenção (mesa, total, motivo) | 🟢 |
| `criado_em` | timestamptz | índice desc; retenção 24 meses | 🟢 |

### Tabela `auditoria_operacional` (por empresa)

| Coluna | Tipo | Regra |
|--------|------|-------|
| `id` | PK | |
| `empresa_id` | uuid FK `empresas` **on delete cascade** | some junto com a empresa |
| `ator_tipo` | text | CHECK `dono` \| `funcionario` \| `sistema` |
| `ator_id` | text | |
| `evento` | text | CHECK 1..80 caracteres; ex.: `financeiro_conta_criada`, `financeiro_transferencia`, `financeiro_estorno`, eventos de equipe |
| `detalhe` | jsonb default `{}` | CHECK objeto; chaves em lista branca |
| `criado_em` | timestamptz | sem job de retenção |

### Export de `GET /api/conta/exportar`

| Chave | Conteúdo |
|-------|----------|
| `exportadoEm` | ISO |
| `empresa` | `{nome, email, slug, criadoEm}` |
| `assinatura` | `{status, trialAte, proximaCobranca}` |
| `config`, `cardapio` | jsonb inteiros |
| `pedidos` | todos |
| `clientes` | `clientes.exportar` |

### Variáveis de ambiente (só nomes)

| Nome | Uso |
|------|-----|
| `RESEND_API_KEY` | liga o envio; sem ela é no-op |
| `EMAIL_FROM` | remetente de domínio verificado |

### Prazos de retenção (`index.js`)

| Constante | Valor |
|-----------|-------|
| `DIAS_INATIVO_SESSAO` | 90 |
| `MESES_RETENCAO_PEDIDOS` | 12 (anonimiza) |
| `MESES_RETENCAO_CLIENTES` | 12 (apaga) |
| `MESES_RETENCAO_AUDITORIA` | 24 |
| `DIAS_RETENCAO_FILA_IMPRESSAO` | 7 |
| `DIAS_RETENCAO_INCIDENTES` | 90 |
| `MESES_RETENCAO_ESTOQUE` | 12 no código; a regra do produto é 60 (cinco anos) |

