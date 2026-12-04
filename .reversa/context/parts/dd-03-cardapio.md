## Módulo cardapio

### `empresas.cardapio` (jsonb)

| Caminho | Tipo | Regra | Conf. |
|---------|------|-------|-------|
| `categorias[]` | array (≤ 200) | | 🟢 |
| `categorias[].nome` | string | título pt-BR | 🟢 |
| `categorias[].itens[]` | array (≤ 500) | | 🟢 |
| `itens[].id` | number | inteiro, usado em `/api/cardapio/item/:id/vendas` | 🟢 |
| `itens[].nome`, `desc`, `imagem` | string | `desc` é a descrição (não `descricao`); `imagem` = URL pública do Storage | 🟢 |
| `itens[].destaque`, `apenasLocal`, `arquivado` | boolean | destaque no carrossel; só no local não sai para entrega; arquivado some do cardápio web | 🟢 |
| `categorias[].ativo` | boolean | `false` esconde a categoria e seus itens no cardápio web | 🟢 |
| `itens[].preco` | number | ≥ 0 | 🟢 |
| `itens[].unidade` | `un` \| `kg` | `kg` aceita estoque decimal | 🟢 |
| `itens[].disponivel` | boolean | filtro de `itensDisponiveis` | 🟢 |
| `itens[].estoque` | number | ausente = ilimitado; 0 = esgotado | 🟢 |
| `itens[].estoqueMinimo` | number | alerta de baixo | 🟢 |
| `itens[].variacoes[]` | `{id,nome,preco,estoque?,estoqueMinimo?}` (≤ 100) | com variações o pai não tem estoque | 🟢 |
| `itens[].grupos[]` | `{id, obrigatorio?, min?, max?}` | vínculo com a biblioteca | 🟢 |
| `itens[].composicao`, `itens[].opcionais` | legado | apagados ao salvar | 🟢 |
| `grupos[]` | biblioteca | ver abaixo | 🟢 |

### Grupo da biblioteca (`cardapio.grupos[]`)

| Campo | Tipo | Regra |
|-------|------|-------|
| `id` | string | estável; prefixo `g_` na conversão |
| `nome` | string | |
| `tipo` | `composicao` \| `complemento` | inferido pelo preço se ausente |
| `padrao.obrigatorio` | boolean | |
| `padrao.min` / `padrao.max` | int ≥ 0 | `max < min` vira `min`; `max 0` = sem limite |
| `opcoes[]` | `{id, nome, preco}` | id `o_...`; composição com preço 0 |

### Saída de escolhas no item do pedido (formato legado)

| Campo | Forma |
|-------|-------|
| `composicao[]` | `{ grupo: nome, itens: [nomes], ids: [ids] }` |
| `opcionais[]` | `{ nome, preco, qtd, id }` |
| `variacoes[]` (seleções) | `{ id, nome, preco, qtd }` |

### `empresas.config` (campos além do valor inicial)

| Caminho | Tipo | Regra |
|---------|------|-------|
| `horarios.{dom..sab}` | `{ fechado?, abre:"HH:MM", fecha:"HH:MM" }` | fuso BR |
| `restaurante.capa`, `restaurante.logo` | URL http(s) | sanitizada |
| `restaurante.cep/rua/numero/bairro/cidade/uf` | string | base do endereço do frete 🟡 |
| `frete.modo` | `fixo` \| `raio` \| `bairro` | raio/bairro só no Completo |
| `frete.raio.faixas[]` | `{ini, fim, valor}` km | `fim ≥ ini` |
| `frete.raio.coordEmpresa`, `enderecoBase` | `{lat,lon}`, string | cache da geocodificação |
| `frete.bairro.faixas[]` | `{nome ≤ 80, valor}` | |
| `impressao.caixa` | `{suprimento, sangria, cancelamento}` boolean | comprovantes avulsos |
| `pagamentos` | string[] canônico | 4 formas fixas |

### Limites de payload (`src/validacao.js`)

| Constante | Valor |
|-----------|-------|
| `LIMITE_CONFIG_BYTES` | 256 KB |
| `LIMITE_CARDAPIO_BYTES` | 512 KB |
| `MAX_CATEGORIAS` | 200 |
| `MAX_ITENS_POR_CATEGORIA` | 500 |
| `MAX_VARIACOES_POR_ITEM` | 100 |
| Imagem | 2 MB, JPEG/PNG/WebP por magic bytes |

---

