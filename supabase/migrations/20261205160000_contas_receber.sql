-- A venda fica fechada; sua obrigação a prazo e o histórico ficam separados.
create unique index if not exists clientes_empresa_id_uidx on public.clientes (empresa_id, id);

create table if not exists public.receber_titulos (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cliente_id uuid not null,
  origem text not null check (origem in ('pedido', 'mesa', 'avulsa')),
  referencia text not null,
  pedidos bigint[] not null default '{}',
  caixa_venda_id bigint references public.caixas(id) on delete set null,
  chave_venda uuid,
  valor_centavos bigint not null check (valor_centavos > 0),
  vencimento date not null,
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, chave_venda),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) deferrable initially deferred
);
create index if not exists receber_titulos_cliente_idx on public.receber_titulos (empresa_id, cliente_id, id);
create index if not exists receber_titulos_pedidos_idx on public.receber_titulos using gin (pedidos);
create index if not exists receber_titulos_caixa_idx on public.receber_titulos (caixa_venda_id);

create table if not exists public.receber_baixas (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  cliente_id uuid not null,
  caixa_id bigint not null references public.caixas(id) deferrable initially deferred,
  chave uuid not null,
  forma text not null,
  valor_centavos bigint not null check (valor_centavos > 0),
  criado_em timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, chave),
  foreign key (empresa_id, cliente_id) references public.clientes (empresa_id, id) deferrable initially deferred
);
create index if not exists receber_baixas_cliente_idx on public.receber_baixas (empresa_id, cliente_id, id desc);
create index if not exists receber_baixas_caixa_idx on public.receber_baixas (caixa_id);
alter table public.receber_baixas add column if not exists cliente_nome text;
alter table public.receber_baixas add column if not exists saldo_apos_centavos bigint check (saldo_apos_centavos >= 0);

create table if not exists public.receber_eventos (
  id bigint generated always as identity primary key,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  titulo_id bigint not null,
  baixa_id bigint,
  tipo text not null check (tipo in ('baixa', 'estorno', 'ajuste', 'cancelamento', 'limite_confirmado')),
  valor_centavos bigint not null default 0,
  vencimento date,
  motivo text,
  ator_id uuid,
  criado_em timestamptz not null default now(),
  foreign key (empresa_id, titulo_id) references public.receber_titulos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, baixa_id) references public.receber_baixas (empresa_id, id) on delete cascade,
  check ((tipo in ('baixa','estorno')) = (baixa_id is not null)),
  check (tipo not in ('baixa','estorno') or valor_centavos > 0)
);
create index if not exists receber_eventos_titulo_idx on public.receber_eventos (empresa_id, titulo_id, id);
create unique index if not exists receber_eventos_baixa_uidx
  on public.receber_eventos (empresa_id, baixa_id, titulo_id, tipo) where baixa_id is not null;

alter table public.receber_titulos enable row level security;
alter table public.receber_baixas enable row level security;
alter table public.receber_eventos enable row level security;
revoke all on public.receber_titulos, public.receber_baixas, public.receber_eventos from public, anon, authenticated;
revoke all on sequence public.receber_titulos_id_seq, public.receber_baixas_id_seq, public.receber_eventos_id_seq from public, anon, authenticated;
