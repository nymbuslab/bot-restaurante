alter table public.receber_titulos
  add column if not exists avulsa_grupo uuid,
  add column if not exists avulsa_parcela smallint,
  add column if not exists avulsa_total_parcelas smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = 'public.receber_titulos'::regclass
      and conname = 'receber_titulos_parcelamento_avulso_check'
  ) then
    alter table public.receber_titulos
      add constraint receber_titulos_parcelamento_avulso_check check (
        (avulsa_grupo is null and avulsa_parcela is null and avulsa_total_parcelas is null)
        or
        (origem = 'avulsa' and avulsa_grupo is not null and avulsa_parcela is not null
          and avulsa_total_parcelas is not null and avulsa_total_parcelas >= 2
          and avulsa_parcela between 1 and avulsa_total_parcelas)
      );
  end if;
end $$;

create unique index if not exists receber_titulos_avulsa_parcela_uidx
  on public.receber_titulos (empresa_id, avulsa_grupo, avulsa_parcela)
  where avulsa_grupo is not null;
