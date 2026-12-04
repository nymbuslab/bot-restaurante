## Módulo cardapio-web-publico

### Resposta de `GET /api/c/:slug` (projeção pública)

| Campo | Tipo | Regra | Conf. |
|-------|------|-------|-------|
| `disponivel` | boolean | `false` quando tenant não existe ou sem acesso; resposta 200 | 🟢 |
| `motivo` | `"indisponivel"` | só com `disponivel:false` | 🟢 |
| `aberto` | boolean | `horario.abertoAgora(config)` no fuso BR | 🟢 |
| `restaurante.{nome,telefone,endereco,horario,logo,capa}` | string | `nome` cai no `empresas.nome` | 🟢 |
| `frete.modo` | `fixo` \| `raio` \| `bairro` | | 🟢 |
| `frete.taxaFixa` | number | só no `fixo` | 🟢 |
| `frete.foraDaArea`, `frete.configurado` | | só em `raio`/`bairro`; faixas e coordenadas nunca saem | 🟢 |
| `taxaEntrega` | number | compat do checkout antigo | 🟢 |
| `limites.qtd` | int | `LIMITE_QTD = 50` | 🟢 |
| `pagamentos` | string[] | lista normalizada (Dinheiro, PIX, Cartão de Crédito, Cartão de Débito) | 🟢 |
| `cardapio.categorias[].nome` | string | categoria sem item visível some | 🟢 |
| `cardapio.categorias[].itens[]` | ItemPublico | ver abaixo | 🟢 |

### ItemPublico

| Campo | Tipo | Origem |
|-------|------|--------|
| `id`, `nome`, `desc`, `imagem` | | item do cardápio |
| `preco` | number | `Number(item.preco) \|\| 0` |
| `grupos` | GrupoResolvido[] | `grupos.resolverGrupos` (só biblioteca) |
| `variacoes` | `{id,nome,preco,esgotado}[]` | sem a contagem de estoque |
| `precoAPartir` | number \| null | menor preço das variações disponíveis |
| `apenasLocal`, `destaque` | boolean | estritos (`=== true`) |
| `esgotado` | boolean | item zerado ou todas as variações zeradas |
| `unidade` | `un` \| `kg` | |

### Payload de `POST /api/c/:slug/pedido`

| Campo | Tipo | Regra | Conf. |
|-------|------|-------|-------|
| `cliente` | string | trim, ≤ 120, mínimo 2 | 🟢 |
| `telefone` | string | só dígitos, mínimo 10 | 🟢 |
| `tipoEntrega` | `Entrega` \| `Retirada` | outro valor vira `Entrega` | 🟢 |
| `endereco` | string | ≤ 300, mínimo 4 na entrega; vazio na retirada | 🟢 |
| `enderecoCampos` | `{cep,logradouro,numero,complemento,bairro,cidade,uf}` | `sanitizarEnderecoCampos`: cep 8 dígitos, logradouro 160, numero 20, complemento 80, bairro 80, cidade 80, uf 2 maiúscula | 🟢 |
| `pagamento` | string | ≤ 60, precisa estar na lista normalizada | 🟢 |
| `troco` | number | só com dinheiro; vale se `0 < t ≤ 100000` | 🟢 |
| `observacao` | string | ≤ 300 | 🟢 |
| `token` | string | legado `?p=`, HMAC 6h | 🟢 |
| `itens[].id` | number | item pedível (não kg, disponível, não arquivado, categoria ativa) | 🟢 |
| `itens[].qtd` | int | ≥ 1; acima de 50 recusa | 🟢 |
| `itens[].grupos` | `[{grupo, opcoes:[id]}]` ou `[{grupo, opcoes:[{id,qtd}]}]` | avaliado pela biblioteca | 🟢 |
| `itens[].variacoes` | `[{id, qtd}]` | | 🟢 |
| `itens[].observacao` | string | ≤ 200 | 🟢 |
| `itens[].composicao`, `itens[].opcionais` | | enviados pelo front, **ignorados** pelo servidor | 🟢 |

### Token de link legado

| Campo do corpo | Tipo |
|----------------|------|
| `slug` | string |
| `chatId` | JID do WhatsApp |
| `exp` | epoch ms (agora + 6h) |

Formato: `base64url(JSON) + "." + base64url(HMAC-SHA256(secret, corpo))`.

### Carrinho no navegador (`localStorage["cd-cart:<slug>"]`)

| Campo | Tipo |
|-------|------|
| `id`, `nome`, `preco`, `qtd` | |
| `composicao` | `{grupo, itens:[nome], ids}[]` |
| `opcionais` | `{nome, preco, qtd, id}[]` |
| `grupos` | escolhas por id (o que o servidor usa) ou `null` |
| `variacoes` | `{id, nome, preco, qtd}[]` |
| `observacao` | string |

