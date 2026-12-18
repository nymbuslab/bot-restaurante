-- ============================================================
-- EQUIPE — pessoas, papéis e sessões por PIN (schema da D-39).
--
-- O e-mail do dono continua abrindo a loja. Com a Equipe ligada, cada pessoa se
-- identifica por nome e PIN de 6 dígitos, e as ações gravam quem fez e quem
-- autorizou. Desenho completo em docs/equipe.md e em
-- docs/sprintx/features/equipe/00-DECISOES.md.
--
-- IDEMPOTENTE de propósito: tabelas com o mesmo prefixo existiram entre
-- 2026-09-15 e 2026-11-20 (20261120110000_remover_equipe.sql), e o banco
-- descartável tem histórico divergente. Tudo aqui usa `if not exists`, então
-- aplicar duas vezes não falha nem duplica nada.
--
-- Colunas de ator nas tabelas existentes NÃO têm FK: o nome precisa sobreviver
-- à exclusão da pessoa (D-11, D-17).
--
-- Hardening como nas demais tabelas do schema público
-- (20260716120000_rls_hardening_2.sql): RLS ligado sem policy é deny-all para
-- anon/authenticated, e o backend usa a conexão privilegiada do DATABASE_URL.
-- ============================================================

-- 1) Papéis: Admin, Supervisor, Atendente e Garçom nascem prontos e são
--    editáveis. `desconto_max_pct` nulo = desconto livre (D-08).
create table if not exists public.equipe_papeis (
  id               uuid primary key default gen_random_uuid(),
  empresa_id       uuid not null references public.empresas(id) on delete cascade,
  nome             text not null check (char_length(nome) between 1 and 40),
  admin            boolean not null default false,
  permissoes       text[] not null default '{}',
  desconto_max_pct numeric(5,2) check (desconto_max_pct is null or (desconto_max_pct >= 0 and desconto_max_pct <= 100)),
  criado_em        timestamptz not null default now()
);
create unique index if not exists equipe_papeis_empresa_nome_idx
  on public.equipe_papeis (empresa_id, lower(nome));

-- 2) Pessoas. O PIN só existe como hash bcrypt; 5 erros bloqueiam por um tempo.
create table if not exists public.equipe_usuarios (
  id             uuid primary key default gen_random_uuid(),
  empresa_id     uuid not null references public.empresas(id) on delete cascade,
  papel_id       uuid not null references public.equipe_papeis(id) on delete restrict,
  nome           text not null check (char_length(nome) between 1 and 40),
  pin_hash       text not null,
  ativo          boolean not null default true,
  tentativas_pin smallint not null default 0 check (tentativas_pin between 0 and 5),
  bloqueado_ate  timestamptz,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create unique index if not exists equipe_usuarios_empresa_nome_idx
  on public.equipe_usuarios (empresa_id, lower(nome));
create index if not exists equipe_usuarios_papel_idx
  on public.equipe_usuarios (papel_id);

-- 3) Sessões da pessoa identificada. O token viaja num cookie httpOnly e aqui
--    fica só o SHA-256 dele (D-28).
create table if not exists public.equipe_sessoes (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references public.empresas(id) on delete cascade,
  usuario_id   uuid not null references public.equipe_usuarios(id) on delete cascade,
  token_hash   text not null unique,
  criada_em    timestamptz not null default now(),
  expira_em    timestamptz not null,
  encerrada_em timestamptz
);
create index if not exists equipe_sessoes_empresa_idx
  on public.equipe_sessoes (empresa_id);
create index if not exists equipe_sessoes_usuario_idx
  on public.equipe_sessoes (usuario_id);

-- 4) Interruptor da Equipe. Ausente ou false = tudo como antes (D-38).
alter table public.empresas add column if not exists equipe_ligada boolean not null default false;

-- 5) Quem fez e quem autorizou, sem FK (D-11, D-17).
alter table public.pedidos add column if not exists criado_por_id uuid;
alter table public.pedidos add column if not exists criado_por_nome text;
alter table public.pedidos add column if not exists cancelado_por_id uuid;
alter table public.pedidos add column if not exists cancelado_por_nome text;
alter table public.pedidos add column if not exists cancelamento_autorizado_por_id uuid;
alter table public.pedidos add column if not exists cancelamento_autorizado_por_nome text;
-- Quando foi cancelado, para o rastro na tela ("Cancelado por Ana às 21:14").
alter table public.pedidos add column if not exists cancelado_em timestamptz;
alter table public.pedidos add column if not exists desconto_autorizado_por_id uuid;
alter table public.pedidos add column if not exists desconto_autorizado_por_nome text;

alter table public.caixa_movimentos add column if not exists ator_id uuid;
alter table public.caixa_movimentos add column if not exists ator_nome text;
alter table public.caixa_movimentos add column if not exists autorizado_por_id uuid;
alter table public.caixa_movimentos add column if not exists autorizado_por_nome text;

alter table public.caixas add column if not exists aberto_por_id uuid;
alter table public.caixas add column if not exists aberto_por_nome text;
alter table public.caixas add column if not exists fechado_por_id uuid;
alter table public.caixas add column if not exists fechado_por_nome text;

-- receber_eventos já tem ator_id (D-41).
alter table public.receber_eventos add column if not exists ator_nome text;
alter table public.receber_eventos add column if not exists autorizado_por_id uuid;
alter table public.receber_eventos add column if not exists autorizado_por_nome text;

-- 6) Hardening das três tabelas novas.
alter table public.equipe_papeis   enable row level security;
alter table public.equipe_usuarios enable row level security;
alter table public.equipe_sessoes  enable row level security;

revoke all on table public.equipe_papeis   from anon, authenticated;
revoke all on table public.equipe_usuarios from anon, authenticated;
revoke all on table public.equipe_sessoes  from anon, authenticated;
