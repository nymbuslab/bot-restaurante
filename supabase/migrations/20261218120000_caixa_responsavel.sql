-- ============================================================
-- CAIXA COM RESPONSÁVEL E TROCA DE OPERADOR.
--
-- Com a Equipe ligada, só o responsável pelo caixa mexe no dinheiro (receber,
-- vender com pagamento, sangria, suprimento, estorno, fechar). Outra pessoa
-- assume o caixa contando a gaveta, com o PIN de quem pode liberar; a diferença
-- até ali fica no período de quem saiu. Desenho em
-- docs/planos-e-frete.md (caixa do dia) e design/canvas/caixa-troca-operador/.
--
-- Só acréscimos, idempotente. O código anterior ignora tudo isto.
-- ============================================================

-- 1) Quem responde pelo caixa agora. Sem FK, como o resto do rastro (D-11):
--    o nome precisa sobreviver à exclusão da pessoa.
alter table public.caixas add column if not exists responsavel_id uuid;
alter table public.caixas add column if not exists responsavel_nome text;
alter table public.caixas add column if not exists responsavel_desde timestamptz;

-- 2) A troca é um movimento 'troca_operador': `valor` = dinheiro contado na
--    gaveta, `valor_esperado` = o que o sistema esperava naquela hora, e quem
--    entregou o caixa. Quem assumiu e quem autorizou vão nas colunas de rastro.
alter table public.caixa_movimentos add column if not exists valor_esperado numeric(10,2);
alter table public.caixa_movimentos add column if not exists troca_de_id uuid;
alter table public.caixa_movimentos add column if not exists troca_de_nome text;

-- 3) Caixa já aberto por uma pessoa identificada: ela é a responsável.
update public.caixas
   set responsavel_id = aberto_por_id,
       responsavel_nome = aberto_por_nome,
       responsavel_desde = aberto_em
 where status = 'aberto' and responsavel_id is null and aberto_por_id is not null;

-- 4) Permissão nova `caixa.assumir` (assumir ou fechar o caixa de outra pessoa)
--    no papel Supervisor que nasceu pronto. Admin já tem tudo; papel renomeado
--    ou criado pelo dono fica como está, e o dono marca em Equipe > Papéis.
update public.equipe_papeis
   set permissoes = array_append(permissoes, 'caixa.assumir')
 where lower(nome) = 'supervisor' and not admin
   and not ('caixa.assumir' = any(permissoes));
