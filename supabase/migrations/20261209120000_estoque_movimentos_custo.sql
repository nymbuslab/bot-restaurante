-- ============================================================
-- estoque_movimentos — custo da entrada avulsa.
--
-- A entrada lançada no Controle de estoque passa a guardar o preço pago e o
-- efeito no custo médio do produto (D-P1-01: média ponderada com saldo
-- positivo; custo da entrada quando o saldo está zerado). O custo médio em si
-- continua no jsonb do cardápio (`precoCusto` do item ou da variação), como o
-- saldo: esta tabela é o histórico que explica de onde o número veio.
--
-- Migração só aditiva: colunas novas e anuláveis. Movimentos antigos e os de
-- venda, perda, contagem e ajuste ficam com as cinco em NULL.
--
-- Precisão (D-P1-02): valor pago em centavos (2 casas); custo unitário e médio
-- em 6 casas, sem arredondar a média no meio da conta.
-- ============================================================

ALTER TABLE public.estoque_movimentos
  ADD COLUMN IF NOT EXISTS embalagem_unidades numeric(14,3),  -- unidades (ou kg) por embalagem informadas na entrada
  ADD COLUMN IF NOT EXISTS total_pago        numeric(12,2),   -- quantidade de embalagens × preço da embalagem
  ADD COLUMN IF NOT EXISTS custo_unitario    numeric(14,6),   -- total pago ÷ unidades que entraram
  ADD COLUMN IF NOT EXISTS custo_anterior    numeric(14,6),   -- custo médio antes da entrada (NULL se não havia)
  ADD COLUMN IF NOT EXISTS custo_depois      numeric(14,6);   -- custo médio depois da entrada

COMMENT ON COLUMN public.estoque_movimentos.total_pago IS
  'Entrada com preço: valor pago (2 casas). NULL na entrada sem preço e nos demais tipos.';
COMMENT ON COLUMN public.estoque_movimentos.custo_depois IS
  'Custo médio do produto depois da entrada (6 casas). Espelha o precoCusto gravado no cardápio na mesma transação.';
