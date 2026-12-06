create table public.stripe_eventos_processados (
  evento_id text primary key,
  processado_em timestamptz not null default now()
);

alter table public.stripe_eventos_processados enable row level security;
revoke all on table public.stripe_eventos_processados from public, anon, authenticated;
