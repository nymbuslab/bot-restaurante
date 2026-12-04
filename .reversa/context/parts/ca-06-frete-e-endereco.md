## Módulo 6: frete-e-endereco

**Arquivos:** `src/frete.js` (192), `src/cep.js` (54), `public/endereco-cep.js` (64); no servidor `resolverBairroDoFrete` (`src/servidor.js:857-867`), `calcularFretePdv` (`959-977`), `GET /api/cep/:cep` (`782-791`), `POST /api/c/:slug/frete` (`869-913`), `POST /api/pdv/frete` (`3015`), gate e geocodificação no `PUT /api/config` (`~1793-1830`); painel aba Entrega em `public/app.js` (`~3474-3485`, `3683-3688`, `4626-4670`); `empresas.temFreteRaio` (`src/empresas.js:340`). Migrações `20260617150000_cache_ceps`, `20260619130000_geo_cache`. Testes `test/frete.test.js`.

**Propósito:** três modos de frete (fixo, raio por distância, bairro) com a mesma fonte de verdade para cardápio web, PDV e painel; busca de CEP e geocodificação com cache global no banco.

### 6.1 Funções puras (`src/frete.js`)

| Função | Retorno | Observação |
|--------|---------|------------|
| `calcularDistanciaKm(lat1, lon1, lat2, lon2)` | km | Haversine, R = 6371 km, **linha reta** 🟢 |
| `encontrarFaixa(distKm, faixas)` | faixa \| null | **primeira** faixa com `ini ≤ d ≤ fim` (limites inclusivos); faixa sem `fim` numérico é pulada 🟢 |
| `montarEnderecoCompleto(e)` | string | `logradouro, numero, bairro, cidade, uf, Brasil`, sem partes vazias 🟢 |
| `normalizar(s)` | string | minúsculas + espaços colapsados (chave do `geo_cache`, mantém acento) 🟢 |
| `normalizarNome(s)` | string | igual + **remove acento** (NFD) para comparar bairro 🟢 |
| `encontrarBairro(nome, faixas)` | `{nome, valor}` \| null | igualdade **exata** após `normalizarNome` 🟢 |
| `resolverFreteBairro(f, bairro)` | `{entrega_disponivel, valor_frete, foraDaArea, bairro}` | 🟢 |
| `resolverFreteBairroEntre(f, candidatos)` | idem | tenta na ordem e para no primeiro que casa; nenhum → recusa com a política certa 🟢 |
| `freteDeConfig(config)` | config normalizada | modo desconhecido vira `fixo`; `taxaFixa` cai no legado `atendimento.taxaEntrega`; `foraDaArea` ∈ `retirada` (padrão) \| `bloqueia` 🟢 |
| `calcularFreteRaio(coordEmp, coordCli, faixas)` | `{entrega_disponivel, distancia_km, valor_frete}` | distância arredondada a 2 casas; sem coordenada → indisponível 🟢 |

### 6.2 Geocodificação e CEP (I/O com cache)

- 🟢 `geocodificar(endereco)`: sem `GEOAPIFY_API_KEY` devolve `null`. Cache-first em `geo_cache` pela chave normalizada; no miss chama `api.geoapify.com/v1/geocode/search?limit=1` e grava só sucesso (`ON CONFLICT DO NOTHING`). Erro de cache não derruba a resposta.
- 🟢 `buscarCep(cep)`: só 8 dígitos; cache-first em `ceps`; no miss chama ViaCEP no servidor; não cacheia "não encontrado" nem erro de rede. Saída `{logradouro, bairro, cidade, uf}`.
- 🟢 `GET /api/cep/:cep` (público, `publicoLimiter`): qualquer falha vira `{erro:true}` com 200, e o front cai no preenchimento à mão.
- 🟢 `EnderecoCep.ligarBuscaCep(ids)`: máscara `00000-000`, busca ao completar 8 dígitos, preenche só campos que vieram, foca o número. `comporEndereco` monta a string única `Rua, 10 - Bairro, Compl - Cidade/UF · CEP x`.

### 6.3 Regra de escolha do bairro

🟢 `resolverBairroDoFrete` usa **primeiro o bairro da base do CEP** e só depois o digitado. Motivo registrado no código: no modo bairro o campo é texto livre, e o cliente podia escolher um bairro mais barato; a reserva do digitado existe para CEP desatualizado ou lote novo não tirar a entrega de quem tem direito.

### 6.4 Quem calcula o frete

| Chamador | Comportamento |
|----------|---------------|
| `POST /api/c/:slug/frete` | prévia no checkout (detalhe no módulo cardapio-web-publico) 🟢 |
| `POST /api/c/:slug/pedido` | recalcula de novo; fora da área recusa 🟢 |
| `calcularFretePdv(dir, tipo, campos)` | só para `Entrega`; devolve `{taxa, entrega_disponivel, distancia?, foraDaArea?, incompleto?}`; usado por `POST /api/pdv/frete` e `POST /api/pdv/vender` 🟢 |
| `PUT /api/config` | sem Plano Completo, `raio`/`bairro` viram `fixo`; com `raio`, geocodifica o endereço da empresa só quando mudou e grava `coordEmpresa` + `enderecoBase` 🟢 |

No raio, o endereço geocodificado é **o da base do CEP + número** digitado; a rua digitada pelo cliente não entra 🟢.

### 6.5 Painel (aba Entrega)

- 🟢 Editor de faixas de raio `{ini, fim, valor}` (nova faixa começa onde a última termina, com 2 km de largura) e lista de bairros `{nome, valor}`; seletor "fora da área": oferecer retirada ou bloquear.
- 🟢 `coordEmpresa` e `enderecoBase` são preenchidos pelo servidor, nunca pelo painel.

### 6.6 Pontos de atenção

- 🟡 **Downgrade não desliga o frete avançado.** O plano só é conferido ao salvar a config; `freteDeConfig` e as rotas de frete não olham o plano. Restaurante que cai para Essencial continua cobrando por raio ou bairro até salvar a config de novo.
- 🟡 **Faixas sobrepostas ou com buraco** não são recusadas: vale a primeira da lista, e um buraco entre `fim` e o próximo `ini` vira "fora da área".
- 🟡 **CEP genérico** (cidade de CEP único, logradouro vazio no ViaCEP) geocodifica só "número, cidade", o que aponta para perto do centro e pode errar a faixa. A Geoapify devolve o primeiro resultado sem conferir a precisão.
- 🟡 Chamadas a ViaCEP e Geoapify sem timeout: lentidão externa segura o checkout e o PDV até o `fetch` desistir.
- 🟡 Bairro casa por igualdade exata sem acento; "Jd. América" e "Jardim América" não casam.
- 🟢 Caches `ceps` e `geo_cache` são globais (dado público), com RLS ligado sem policy e grants revogados.

---

