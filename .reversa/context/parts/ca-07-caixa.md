## Módulo 7: caixa

**Arquivos:** `src/caixa.js` (790), `src/caixa-calc.js` (114, puro), `public/relatorio-caixa.js` (141, dual-mode), `public/comprovante-caixa.js` (98, dual-mode); rotas `/api/caixa/*` em `src/servidor.js:2773-2958`; cancelamento de pedido pago em `POST /api/pedidos/:id/cancelar` (`src/servidor.js:2600-2620`); front `carregarCaixa`/`renderCaixa`/`renderCaixaAberto`/`renderFechamentoCaixa`/`verHistoricoCaixa` em `public/app.js` (`~3818-4600`). Migrações `20260620120000_caixa`, `20260620130000_caixa_abertura`, `20260620140000_caixa_fechamento_detalhe`, `20260704130000_caixa_valor_pago_troco`, `20260830150000_indice_caixa_movimentos_pedido`; `caixa_movimentos.mesa_id` vem de `20260628130000_mesas`. Testes `test/caixa-*.test.js`, `relatorio-caixa.test.js`, `comprovante-caixa.test.js`.

**Propósito:** caixa do turno do Plano Completo. Abre com fundo de troco, recebe pedidos a receber (o ato de receber nasce na aba Pedidos), registra sangria e suprimento, estorna e cancela com rastro, e fecha com conferência por forma de pagamento e relatório 80mm montado no servidor.

### 7.1 Ciclo de vida

```
(sem caixa) --abrirCaixa--> aberto --fecharCaixa--> fechado
                              |
                              +-- vira "vencido" quando o dia BR muda (só cálculo, não status)
```

- 🟢 No máximo **um caixa aberto por empresa**: índice único parcial `caixas_um_aberto_por_empresa`. `abrirCaixa` faz pré-check e traduz a violação `23505` da corrida para "Já existe um caixa aberto."
- 🟢 `vencido` é calculado na leitura: `(aberto_em AT TIME ZONE 'America/Sao_Paulo')::date < hoje BR`. Não existe status `vencido` no banco.
- 🟢 Caixa vencido bloqueia: venda no PDV (`venderLocal`), recebimento de **Comanda** (`receberPedido`, D-09). Entrega/Retirada a receber continuam recebíveis num caixa vencido.

### 7.2 Funções (`src/caixa.js`)

| Função | Efeito | Trava |
|--------|--------|-------|
| `caixaAberto(dir)` | último caixa `aberto` + `vencido` | sem trava |
| `_travarCaixaAberto(client, empId)` | relê o caixa aberto com `FOR UPDATE`; lança se fechado | dentro da transação do chamador 🟢 |
| `abrirCaixa(dir, {fundoTroco, operador, obsAbertura})` | INSERT; fundo < 0 recusa | índice único 🟢 |
| `receberPedido(dir, pedidoId, {pagamentos \| forma,valor})` | split normalizado por `pdv.normalizarPagamentos`; soma precisa bater com `pedidos.total` (±0,01); 1 movimento `recebimento` por forma; grava `recebido_em`, `pagamento`, `pagamento_resumo` | caixa + pedido `FOR UPDATE` 🟢 |
| `venderLocal(dir, venda)` | venda Balcão do PDV: baixa de estoque atômica, INSERT do pedido já recebido (`origem='pdv'`, número `MAX+1`), movimentos por forma | caixa `FOR UPDATE` + trava do tenant no estoque 🟢 |
| `estornarRecebimento(dir, pedidoId)` | pedido volta a "a receber"; insere `estorno` do líquido por forma neste caixa | pedido `FOR UPDATE`; **caixa lido fora da transação** 🟡 |
| `cancelarRecebido(dir, pedidoId, {devolver})` | insere `cancelamento` do líquido por forma, devolve estoque, `status='cancelado'` | pedido `FOR UPDATE`; **caixa lido fora da transação** 🟡 |
| `registrarMovimento(dir, {tipo, valor, descricao})` | `sangria`/`suprimento`; sangria limitada ao dinheiro em gaveta | `_travarCaixaAberto` (serializa sangrias) 🟢 |
| `resumo(dir)` | caixa + resumo calculado + extrato do turno (com `estornavel`) + pendências | leitura |
| `lerMovimentoComprovante(dir, id)` | dados para reimprimir; cancelamento com várias formas é reagrupado | leitura |
| `fecharCaixa(dir, {contado \| contagem,eletronico})` | gates, conferência, relatório, UPDATE `status='fechado'` | caixa `FOR UPDATE` + `AND status='aberto'` 🟢 |
| `listarCaixas(dir)` | **3** últimos fechados, com relatório guardado | leitura |
| `detalheCaixa(dir, id)` | caixa + movimentos + resumo | leitura |

### 7.3 Cálculos (`src/caixa-calc.js`, puro)

- 🟢 `resumoCaixa(caixa, movs)`: vendas ficam **brutas** por forma (`recebidoPorForma`); `cancelamento` e `estorno` somam em `canceladoPorForma`. Forma vazia vira `"Outros"`.
- 🟢 `esperadoEspecie = fundo + recebidoDinheiro + suprimentos − sangrias − canceladoDinheiro`. "Dinheiro" é a única forma da gaveta (`ehDinheiro`: comparação `trim().toLowerCase() === "dinheiro"`).
- 🟢 `totalEmCaixa = fundo + suprimentos + totalRecebido − sangrias − cancelamentos`.
- 🟢 `esperadoPorForma`: Dinheiro carrega a espécie inteira; cada outra forma é recebido − cancelado. A soma bate com `totalEmCaixa`.
- 🟢 `totalContagem({centavos: qtd})` soma em centavos inteiros (fluxo legado de cédulas).
- 🟢 `diferencaPorForma`, `contagemPorForma` (só `recebimento`), `esperadoEletronico`.

### 7.4 Estorno × cancelamento

| | Estorno | Cancelamento |
|---|---------|--------------|
| Para quê | recebimento errado (forma trocada) | desistência do pedido pago |
| Pedido depois | volta a **a receber**, segue válido | `status='cancelado'` |
| Estoque | intocado | devolvido (padrão `devolver=true`) |
| Movimento | `estorno` do líquido por forma | `cancelamento` do líquido por forma |
| Exige | recebimento neste caixa aberto | idem |
| Comprovante impresso | não tem | opcional (`config.impressao.caixa.cancelamento`) |

🟢 O líquido é `Σ recebimento − Σ(estorno + cancelamento)` **por forma, neste caixa**, com `HAVING > 0`. Isso impede deduzir duas vezes o mesmo pedido.
🟢 No extrato, `estornavel` só vale para recebimento de pedido ainda recebido, não cancelado, e que **não** seja PDV Balcão (venda paga na hora se corrige cancelando).

### 7.5 Fechamento

1. 🟢 Trava o caixa (`FOR UPDATE`).
2. 🟢 Recusa com **mesa não livre** ("Feche as mesas na aba Mesas").
3. 🟢 Recusa com **qualquer pedido a receber de qualquer data** (`_contarAReceberTotal`: `recebido_em IS NULL`, não cancelado, `mesa_id IS NULL`). Regra endurecida em 2026-09-12 (OC-2026-0001); antes valia só o turno.
4. 🟢 Lê os movimentos dentro da transação. Venda concorrente que commitou antes entra; a que vier depois encontra `status='fechado'` e é desfeita.
5. 🟢 Contado: fluxo novo `contado: {forma: valor}` (negativo vira 0); fallback legado `contagem` (cédulas) + `eletronico[]`.
6. 🟢 `diferenca = (contadoDinheiro + contadoEletronico) − totalEmCaixa`, arredondada a centavos.
7. 🟢 Relatório 80mm montado **no servidor** por `relatorioCaixa.montarRelatorioFechamento` e guardado em `detalhe_fechamento.relatorio`; formas eletrônicas = configuradas ∪ recebidas ∪ lançadas na conferência.
8. 🟢 UPDATE com `AND status='aberto'` + `rowCount`: duplo clique só grava uma vez. A rota enfileira o relatório na impressão (`tipo 'caixa'`); falha da fila não desfaz o fechamento.

🟢 Relatório: veredito `CONFERIDO` / `SOBROU` / `FALTOU` por `estadoCaixa(totalOperador, totalConferencia)` com tolerância de meio centavo. Vendas aparecem **líquidas** por forma e os cancelamentos/estornos têm seção própria.

### 7.6 Rotas e gates

| Rota | Permissão | Gate |
|------|-----------|------|
| `GET /api/caixa` | `caixa.movimentar` | `temCaixa` |
| `POST /api/caixa/abrir` | `caixa.abrir` | `temCaixa` |
| `POST /api/caixa/receber/:pedidoId` | `caixa.movimentar` | `temCaixa` + `formaPermitida` contra a lista normalizada |
| `POST /api/caixa/estornar/:pedidoId` | `caixa.movimentar` | `temCaixa` |
| `POST /api/caixa/movimento` | `caixa.movimentar` | `temCaixa`; comprovante se ligado |
| `POST /api/caixa/movimento/:id/reimprimir` | `caixa.movimentar` | `temCaixa` + `exigeImpressao`; janela anti-repetição por (slug, movimento) em memória |
| `POST /api/caixa/fechar` | `caixa.fechar` | `temCaixa` |
| `GET /api/caixa/historico`, `GET /api/caixa/:id` | `relatorios.ver` | `temCaixa` |

🟢 `exigeCaixa` captura erro do banco e responde 500 (o Express 4 não captura rejeição de handler async; sem isso a requisição ficava sem resposta).

### 7.7 Pontos de atenção

- 🟡 **Estorno e cancelamento não travam o caixa.** `estornarRecebimento` e `cancelarRecebido` leem `caixaAberto` antes do `BEGIN` e usam esse id. Um `fecharCaixa` concorrente pode fechar o turno no meio; o movimento entra num caixa já conferido e o relatório guardado diverge do banco. É a mesma janela que `_travarCaixaAberto` fechou em `receberPedido` e `registrarMovimento`.
- 🟡 No fechamento, as contagens de mesas abertas e pedidos a receber usam `db.query` (fora da transação). Um pedido a receber criado entre a contagem e o COMMIT não barra o fechamento.
- 🟡 `POST /api/pedidos/:id/cancelar` decide entre `cancelarRecebido` e `cancelarPedido` por `pedido.recebidoEm` lido fora de transação.
- 🟡 Histórico mostra só os **3** últimos caixas fechados; não há busca de caixa mais antigo pela UI (o `GET /api/caixa/:id` aceita qualquer id da empresa).
- 🟢 Banco exige `valor_pago = valor + troco` e `troco ≥ 0` quando informados (rede de segurança do bug da Mesa que gravava o entregue como venda).
- 🟢 Isolamento: toda query filtra `empresa_id`; `detalheCaixa` confere o caixa da empresa antes de ler movimentos.

---

