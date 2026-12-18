-- Custos privados, alinhados pela posição dos itens. Null significa custo desconhecido.
ALTER TABLE public.pedidos ADD COLUMN IF NOT EXISTS custos_venda jsonb;
ALTER TABLE public.itens_venda ADD COLUMN IF NOT EXISTS custo_unitario numeric;
ALTER TABLE public.itens_venda ADD COLUMN IF NOT EXISTS custo_total numeric;

-- Impede que uma edição desalinhe a fotografia e atribua custos a outros itens.
ALTER TABLE public.pedidos DROP CONSTRAINT IF EXISTS pedidos_custos_venda_alinhados;
ALTER TABLE public.pedidos ADD CONSTRAINT pedidos_custos_venda_alinhados
  CHECK (custos_venda IS NULL OR (jsonb_typeof(custos_venda) = 'array'
    AND jsonb_array_length(custos_venda) = jsonb_array_length(itens))) NOT VALID;

CREATE OR REPLACE FUNCTION public.custos_venda_alinhados(itens jsonb, custos jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(COALESCE(custos -> (ord::int - 1), 'null'::jsonb) ORDER BY ord), '[]'::jsonb)
  FROM jsonb_array_elements(COALESCE(itens, '[]'::jsonb)) WITH ORDINALITY AS linha(item, ord);
$$;

-- Complementos ainda não têm custo cadastrado: um adicional torna a linha incompleta.
CREATE OR REPLACE FUNCTION public.custo_venda_catalogo(valor text)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN valor ~ '^[0-9]{1,12}([.][0-9]{1,6})?$' THEN NULLIF(valor::numeric, 0) END;
$$;
REVOKE ALL ON FUNCTION public.custo_venda_catalogo(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fotografar_custos_venda(empresa uuid, itens jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE
  catalogo jsonb;
  linha jsonb;
  produto jsonb;
  escolha jsonb;
  variacao jsonb;
  custo numeric;
  parte numeric;
  resultado jsonb := '[]'::jsonb;
BEGIN
  SELECT cardapio INTO catalogo FROM public.empresas WHERE id = empresa;
  FOR linha IN SELECT value FROM jsonb_array_elements(COALESCE(itens, '[]'::jsonb)) LOOP
    SELECT item INTO produto
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(catalogo->'categorias') = 'array'
                                     THEN catalogo->'categorias' ELSE '[]'::jsonb END) AS cat,
           jsonb_array_elements(CASE WHEN jsonb_typeof(cat->'itens') = 'array'
                                     THEN cat->'itens' ELSE '[]'::jsonb END) AS item
      WHERE item->>'id' = linha->>'id' LIMIT 1;
    custo := NULL;
    IF produto IS NOT NULL AND jsonb_array_length(COALESCE(linha->'opcionais', '[]'::jsonb)) = 0 THEN
      IF jsonb_array_length(COALESCE(linha->'variacoes', '[]'::jsonb)) > 0 THEN
        custo := COALESCE(public.custo_venda_catalogo(produto->>'precoCusto'),
                          CASE WHEN COALESCE((linha->>'preco')::numeric, 0) = 0 THEN 0 END);
        FOR escolha IN SELECT value FROM jsonb_array_elements(linha->'variacoes') LOOP
          SELECT v INTO variacao FROM jsonb_array_elements(CASE WHEN jsonb_typeof(produto->'variacoes') = 'array'
                                     THEN produto->'variacoes' ELSE '[]'::jsonb END) AS v
            WHERE v->>'id' = escolha->>'id' LIMIT 1;
          parte := public.custo_venda_catalogo(variacao->>'precoCusto');
          custo := custo + parte * COALESCE((escolha->>'qtd')::numeric, 1);
        END LOOP;
      ELSIF jsonb_typeof(produto->'variacoes') IS DISTINCT FROM 'array'
            OR produto->'variacoes' = '[]'::jsonb THEN
        custo := public.custo_venda_catalogo(produto->>'precoCusto');
      END IF;
    END IF;
    resultado := resultado || jsonb_build_array(CASE WHEN custo > 0 THEN custo ELSE NULL END);
  END LOOP;
  RETURN resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.fotografar_custos_venda(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.custos_venda_alinhados(jsonb, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sync_itens_venda() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  DELETE FROM public.itens_venda WHERE pedido_id = NEW.id;
  INSERT INTO public.itens_venda
    (empresa_id, pedido_id, numero, origem, item_id, descricao, unidade, qtd,
     preco_unit, adicionais, subtotal, opcionais, variacoes, composicao, observacao, criado_em, custo_unitario, custo_total)
  SELECT
    NEW.empresa_id, NEW.id, NEW.numero, NEW.origem,
    NULLIF(it->>'id','')::bigint,
    COALESCE(it->>'nome',''),
    COALESCE(NULLIF(it->>'unidade',''),'un'),
    calc.qtd, calc.preco, calc.add,
    round((calc.preco + calc.add) * calc.qtd, 2),
    COALESCE(it->'opcionais','[]'::jsonb),
    COALESCE(it->'variacoes','[]'::jsonb),
    COALESCE(it->'composicao','[]'::jsonb),
    NULLIF(it->>'observacao',''),
    NEW.criado_em,
    (NEW.custos_venda -> (ord::int - 1) #>> '{}')::numeric,
    round((NEW.custos_venda -> (ord::int - 1) #>> '{}')::numeric * calc.qtd, 2)
  FROM jsonb_array_elements(COALESCE(NEW.itens,'[]'::jsonb)) WITH ORDINALITY AS linha(it, ord)
  CROSS JOIN LATERAL (
    SELECT
      COALESCE((it->>'qtd')::numeric, 0) AS qtd,
      COALESCE((it->>'preco')::numeric, 0) AS preco,
      COALESCE((SELECT sum((o->>'preco')::numeric * COALESCE(NULLIF(o->>'qtd','')::numeric,1))
                 FROM jsonb_array_elements(COALESCE(it->'opcionais','[]'::jsonb)) o),0)
    + COALESCE((SELECT sum((v->>'preco')::numeric * COALESCE(NULLIF(v->>'qtd','')::numeric,1))
                 FROM jsonb_array_elements(COALESCE(it->'variacoes','[]'::jsonb)) v),0) AS add
  ) calc;
  RETURN NEW;
END;
$$;
