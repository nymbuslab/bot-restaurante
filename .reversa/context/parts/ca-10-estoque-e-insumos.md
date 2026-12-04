## Módulo 10: estoque-e-insumos

**Arquivos:** `public/estoque.js` (517, puro dual-mode `window.Estoque`), `src/store.js` (297: `setCardapio`, `baixarEstoqueTx`, `devolverEstoqueTx`, `ajustarEstoqueTx`, `definirMinimoTx`, `pararControleTx`, `amarrarPedidoTx`), `src/estoque-db.js` (176, trilha), `public/extrato-estoque.js` (50), `public/insumos.js` (157, puro, **sem uso no servidor**); rotas `/api/estoque*` em `src/servidor.js:2035-2235`; job de retenção em `index.js` (via `estoqueDb.limparAntigos`). Migrações `20260813120000_estoque_movimentos`, `20260816210000_insumos`. Documentação viva do programa futuro: `docs/estoque-e-custos/`. Testes `test/estoque*.test.js`, `store-estoque.test.js`, `extrato-estoque.test.js`, `insumos.test.js`, `estoque-custos-fixtures.test.js`.

**Propósito:** controle de estoque de **produto** (Plano Completo, gate `temPdv`), com saldo no jsonb do cardápio e trilha relacional de movimentos. Insumos e ficha técnica existem só como fundação inerte.

### 10.1 Onde mora o saldo

- 🟢 **Saldo do produto:** `empresas.cardapio` → `item.estoque` / `item.estoqueMinimo`, e por opção em `item.variacoes[].estoque`. Item com variações controla **por variação**, nunca no pai.
- 🟢 "Sem controle" = campo ausente, `null` ou `""` (ilimitado). Controlado com 0 = **esgotado** e some da venda.
- 🟢 `un` é inteiro; `kg` tem 3 casas.
- 🟢 **Trilha:** `estoque_movimentos`, gravada **sempre na mesma transação** que altera o jsonb. Não é fonte de verdade do saldo, por isso a retenção de **12 meses** pode apagar linhas sem mexer em número.
- 🟢 Toda escrita de saldo trava a linha da empresa (`SELECT … FROM empresas … FOR UPDATE`) e lê a versão **fresca** do banco, nunca o cache. O cache em memória só é atualizado (`sincronizarCardapio`) depois do COMMIT.

### 10.2 Motor puro (`public/estoque.js`)

| Função | Regra | Conf. |
|--------|-------|-------|
| `statusEstoque(item)` | `{controlado, esgotado (q=0), baixo (0<q≤min), quantidade, minimo, unidade}` | 🟢 |
| `validarEstoque(cardapio, itens)` | agrega o pedido por item e por variação; esgotado → "X está esgotado."; acima → "Restam só N de X." | 🟢 |
| `calcularBaixa` / `calcularDevolucao` | motor comum `_movimentar` com sinal −1/+1; **saldo nunca fica negativo**; o movimento registra o delta efetivamente aplicado; item sem controle é ignorado | 🟢 |
| `preservarSaldos(banco, novo)` | ao salvar o cardápio inteiro, só o item marcado `_estoqueEditado` traz saldo; os demais recebem o saldo do banco (a venda feita enquanto o dono editava não é desfeita) | 🟢 |
| `saldoMudou(antes, depois)` | régua do editor para decidir se marca `_estoqueEditado` (compara pelo valor, não pela grafia) | 🟢 |
| `diffEstoque(antes, depois)` | gera movimentos `ajuste` para o que o editor mudou | 🟢 |
| `aplicarAjuste`, `acharSaldo`, `garantirControle`, `removerControle`, `definirMinimo`, `linhasDeEstoque` | operações de um alvo só | 🟢 |

### 10.3 Tipos de movimento

| Tipo | Quem gera | Sinal |
|------|-----------|-------|
| `venda` | `baixarEstoqueTx` (cardápio web, PDV, mesa, acréscimo) | − |
| `devolucao` | `devolverEstoqueTx` (cancelar pedido, item, mesa; com `devolver !== false`) | + |
| `entrada` | tela Controle de estoque | + |
| `perda` | tela Controle de estoque | − |
| `contagem` | tela Controle de estoque (delta = contado − saldo) | ± |
| `ajuste` | `setCardapio` via `diffEstoque` (obs "Editor do produto") | ± |

🟢 Movimento de quantidade zero não é gravado. 🟢 A venda só conhece o `pedido_id` depois de salvar o pedido: `baixarEstoqueTx` devolve os IDs e `amarrarPedidoTx` carimba **por chave primária** (o filtro antigo "órfão do tenant" podia roubar movimento velho).

### 10.4 Rotas

| Rota | Permissão | Regra |
|------|-----------|-------|
| `GET /api/estoque` | `estoque.ver` | linhas do **cache** + contadores (controlados, esgotados, baixos) |
| `GET /api/estoque/movimentos?itemId&variacaoId&antes&antesId` | `estoque.ver` | extrato de um saldo, cursor `(criado_em, id)`, limite 1..100 (padrão 30) + resumo por tipo em 30 dias |
| `GET /api/estoque/geral?tipos&periodo&desde&ate` | `estoque.ver` | extrato de todos os produtos, mesmo cursor; `periodo` `hoje`/`7dias` no fuso BR vence `desde`/`ate` |
| `POST /api/estoque/movimentos` | `estoque.movimentar` | `entrada`/`perda` exigem quantidade > 0 e alvo já controlado; `contagem` exige `contado` numérico (ausente é **recusado**, não vira zero) e **liga o controle** mesmo contando zero |
| `POST /api/estoque/minimo` | `estoque.movimentar` | mínimo numérico; não gera movimento |
| `POST /api/estoque/controle` `{ativo:false}` | `estoque.movimentar` | só desliga; ligar é pela contagem inicial |

Todas com gate `exigePdv` (Plano Completo). 🟢 Item com variações recusa movimento sem `variacaoId`.

### 10.5 Insumos e ficha técnica (inertes)

- 🟢 Tabela `insumos` criada (saldo em coluna `numeric(14,3)`, **pode ficar negativo** por decisão do dono: falta avisa e não bloqueia; nome único por empresa entre os não arquivados; insumo nunca é apagado, só arquivado).
- 🟢 Ficha no jsonb: `item.ficha` e `cardapio.grupos[].opcoes[].ficha`, `[{insumoId, qtd}]` na unidade do insumo.
- 🟢 `public/insumos.js` calcula o consumo (`calcularConsumo`: item por kg consome por quilo, item com variações multiplica pelas unidades escolhidas, opcionais pela `qtd`) e define o prefixo `ins_` dos movimentos de insumo em `estoque_movimentos`.
- 🟢 **Não há `src/insumos-db.js`, rota nem tela ligada.** O comentário do módulo cita `src/insumos-db.js` como quem aplica o consumo, mas o arquivo não existe. Nenhuma venda baixa ingrediente hoje. O PROGRESSO registra isso como fundação preservada para a entrega 4/4.

### 10.6 Pontos de atenção

- 🟡 **Todo o estoque de produto vive no jsonb do cardápio.** Cada venda reescreve o cardápio inteiro sob a trava da empresa: serializa todas as vendas do restaurante e encosta no teto de 512 KB do cardápio (`LIMITE_CARDAPIO_BYTES`).
- 🟡 `estoque_movimentos.pedido_id` **sem FK**: pedido apagado (juntar contas de mesa) deixa o movimento apontando para id inexistente; o extrato mostra o número gravado em `numero`.
- 🟡 Baixa nunca negativa: venda concorrente que passou na validação prévia é recusada dentro da transação (`code 'ESTOQUE'`), mas uma devolução de item que o dono "parou de controlar" é ignorada em silêncio.
- 🟡 **Retenção da trilha em 12 meses está errada.** A regra do produto é guardar cinco anos, confirmada pelo dono em 2026-11-29 para o histórico de estoque. Hoje `estoqueDb.limparAntigos(12)` apaga antes do prazo.
- 🟡 Comentário de `public/insumos.js` aponta para arquivo inexistente (`src/insumos-db.js`).
- 🟢 `estoque_movimentos` e `insumos`: RLS ligado sem policy, grants revogados.

---

