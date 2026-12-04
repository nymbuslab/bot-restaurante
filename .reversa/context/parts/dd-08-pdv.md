## Módulo pdv

### Payload de `POST /api/pdv/vender`

| Campo | Tipo | Regra no servidor | Conf. |
|-------|------|-------------------|-------|
| `itens[]` | `{id, qtd, grupos, variacoes, observacao}` | recalculado do cardápio; obrigatório não vazio | 🟢 |
| `cliente` | string | trim, ≤ 120; vazio vira `Balcão` no Balcão | 🟢 |
| `tipoEntrega` | `Balcão` \| `Entrega` \| `Retirada` \| `Comanda` | desconhecido vira `Balcão` | 🟢 |
| `endereco` | string | Entrega: ≥ 4, ≤ 300 | 🟢 |
| `enderecoCampos` | `{cep, numero, bairro, …}` | usado no cálculo do frete | 🟢 |
| `telefone` | string | só dígitos, ≤ 20; vazio no Balcão | 🟢 |
| `taxaEntrega` | number | só 0 (cortesia) ou o calculado | 🟢 |
| `desconto` | `{tipo: 'valor'\|'pct', valor}` | preso em `[0, subtotal]`, pct ≤ 100 | 🟢 |
| `pagamentos[]` | `{forma, valor, valorPago}` | só Balcão; forma na lista normalizada; soma = total | 🟢 |
| `observacao` | string | ≤ 200 | 🟢 |

### Item gravado em `pedidos.itens` (origem PDV)

| Campo | Tipo |
|-------|------|
| `id`, `nome`, `preco` | do cardápio |
| `qtd` | inteiro 1..99 ou kg 0,001..100 |
| `unidade` | `un` \| `kg` |
| `composicao`, `opcionais` | saída da biblioteca de grupos |
| `variacoes` | `[{id, nome, preco, qtd}]` |
| `observacao` | ≤ 200 |

### Colunas de `pedidos` usadas pelo PDV

| Coluna | Valor no PDV |
|--------|--------------|
| `origem` | `'pdv'` |
| `desconto` | R$ abatido |
| `recebido_em` | `now()` no Balcão; `NULL` nos demais |
| `pagamento` | `formaUnica` (vazio no split entre formas ou sem cobrança) |
| `pagamento_resumo` | `resumoPagamento` |
| `chat_id` | `''` |

