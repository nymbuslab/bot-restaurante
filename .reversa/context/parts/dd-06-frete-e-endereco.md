## Módulo frete-e-endereco

### `empresas.config.frete` (jsonb)

| Caminho | Tipo | Regra | Conf. |
|---------|------|-------|-------|
| `modo` | `fixo` \| `raio` \| `bairro` | desconhecido vira `fixo`; `raio`/`bairro` exigem Plano Completo ao salvar | 🟢 |
| `taxaFixa` | number ≥ 0 | ausente cai em `atendimento.taxaEntrega` (legado) | 🟢 |
| `raio.faixas[]` | `{ini, fim, valor}` | km e reais; `fim ≥ ini`; vale a primeira que contém a distância | 🟢 |
| `raio.foraDaArea` | `retirada` \| `bloqueia` | padrão `retirada` | 🟢 |
| `raio.coordEmpresa` | `{lat, lon}` | gravado pelo servidor ao geocodificar o endereço da empresa | 🟢 |
| `raio.enderecoBase` | string | endereço que gerou a coordenada; muda → geocodifica de novo | 🟢 |
| `bairro.faixas[]` | `{nome, valor}` | nome ≤ 80; comparado sem acento e sem diferença de caixa | 🟢 |
| `bairro.foraDaArea` | `retirada` \| `bloqueia` | | 🟢 |

### Tabela `ceps` (cache global)

| Coluna | Tipo | Regra |
|--------|------|-------|
| `cep` | text PK | 8 dígitos |
| `logradouro`, `bairro`, `cidade`, `uf` | text | default `''` |
| `criado_em` | timestamptz | |

### Tabela `geo_cache` (cache global)

| Coluna | Tipo | Regra |
|--------|------|-------|
| `endereco_norm` | text PK | `normalizar(endereço completo)` |
| `lat`, `lon` | double precision | not null |
| `criado_em` | timestamptz | |

Ambas: RLS ligado sem policy, grants de `anon`/`authenticated` revogados. Sem expiração.

### Resultado de frete (APIs)

| Campo | Tipo | Quando |
|-------|------|--------|
| `entrega_disponivel` | boolean | sempre |
| `valor_frete` | number \| null | disponível |
| `distancia_km` | number | raio |
| `bairro` | string | bairro casado |
| `foraDaArea` | `retirada` \| `bloqueia` | sempre |
| `mensagem` | string | indisponível |
| `endereco` | `{cep, logradouro, bairro, cidade, uf, numero}` | raio, no checkout web |

