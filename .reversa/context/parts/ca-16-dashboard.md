## Módulo 16: dashboard

**Arquivos:** `src/dashboard-calc.js` (114, puro), `pedidos.dashboardRaw` (`src/pedidos.js:449-540`), `pedidos.contarPedidosComItem` (`391-400`); rota `GET /api/dashboard` (`src/servidor.js:2575-2585`, `relatorios.ver`); projeção relacional `itens_venda` + trigger `sync_itens_venda` (`supabase/migrations/20260704120000_itens_venda.sql`); front da aba Dashboard em `public/app.js`. Teste `test/dashboard-calc.test.js`.

**Propósito:** visão de vendas do restaurante com agregados calculados no banco, sem baixar o histórico para o navegador.

### 16.1 Divisão de trabalho

- 🟢 `dashboardRaw` dispara **7 consultas em paralelo** (fuso `America/Sao_Paulo`): hoje BR, série diária de 30 dias, série mensal de 12 meses, agregados do mês, faturamento por canal, formas de pagamento do mês e itens do mês.
- 🟢 `montarDashboard(raw, cardapio)` é puro: recebe `hojeBR` pronto e caminha datas em UTC (determinístico, sem `Date.now()`). O front só exibe.

### 16.2 Regras de cálculo

| Indicador | Regra | Conf. |
|-----------|-------|-------|
| Faturamento | `SUM(total − taxa_entrega)` de pedidos **não cancelados**, por `criado_em` (sem frete, com desconto já abatido) | 🟢 |
| Hoje / ontem / 7 dias | janelas da série diária (7 dias incluem hoje) | 🟢 |
| Mês | desde o início do mês BR | 🟢 |
| Ticket médio | faturamento do mês ÷ pedidos não cancelados | 🟢 |
| Taxa de cancelamento | cancelados ÷ total do mês, arredondado | 🟢 |
| Canais (top 3, %) | `origem` `mesa` → Mesa, `pdv` → Balcão, `web` → WhatsApp; legado por `mesa_id`/`tipo_entrega` | 🟢 |
| Forma mais usada | contagem de `caixa_movimentos` `recebimento` por forma normalizada; split conta nas duas formas; mesa entra por `LEFT JOIN` (sem `pedido_id`) | 🟢 |
| Top 10 produtos | `itens_venda` do mês agrupado pela **descrição** (nome como vendido), por faturamento | 🟢 |
| Ranking de grupos (top 6) | quantidade por categoria, mapeando `item_id` → categoria do cardápio atual (reserva pelo nome; senão "Outros") | 🟢 |

### 16.3 Projeção `itens_venda`

- 🟢 Mantida por **trigger** em `pedidos` (`INSERT` ou `UPDATE OF itens`): apaga e reinsere as linhas do pedido. Não há escrita dupla no app.
- 🟢 Cada linha: snapshot de descrição, unidade, qtd (decimal para kg), preço base, adicionais por unidade (opcionais + variações), subtotal `(preço + adicionais) × qtd`, jsonb de opcionais/variações/composição, origem e `criado_em` do pedido.
- 🟢 Usada pelo dashboard e por `contarPedidosComItem` (aviso antes de excluir produto).
- 🟢 Conta **faturamento** (inclui item sem controle de estoque); `estoque_movimentos` conta **prateleira**. Não é escrita dupla do mesmo fato.

### 16.4 Pontos de atenção

- 🟡 **Faturamento por criação, não por recebimento.** Pedido a receber (Entrega, Retirada, Comanda, mesa aberta) já conta como venda no dia em que foi criado; o caixa só conta quando recebe. Dashboard e fechamento de caixa do mesmo dia podem não bater.
- 🟡 **Taxa de serviço da mesa fica fora do faturamento.** A taxa é calculada no fechamento e não entra em `pedidos.total`; o caixa registra o valor cheio. Mais uma fonte de diferença entre dashboard e caixa.
- 🟡 **Id de item não numérico quebra a venda.** O trigger faz `NULLIF(it->>'id','')::bigint`. O painel gera id numérico (`novoId`), mas `PUT /api/cardapio` não obriga; um item com id texto faria o INSERT do pedido falhar inteiro.
- 🟡 Top 10 agrupa por descrição: produto renomeado aparece em duas linhas; dois produtos com o mesmo nome viram uma.
- 🟡 Ranking de grupos usa a categoria **atual** do cardápio, não a da época da venda.
- 🟢 Isolamento: todas as consultas filtram `empresa_id`.

---

