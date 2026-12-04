-- ============================================================
-- CLIENTES — cadastro no painel (PF/PJ) + campos de crédito (A Prazo).
-- Etapa 1 de docs/sprintx/features/clientes-contas-receber/PLANO.md.
--
-- A tabela `clientes` já existe e é alimentada sozinha pelo checkout do cardápio
-- web (upsert por empresa+telefone, src/clientes.js). Aqui ela ganha os campos do
-- cadastro feito à mão no painel. O fiado antigo usou nomes parecidos e foi
-- dropado em 20260713120000_drop_fiado.sql; esta migração recria o cadastro do
-- zero, sem as colunas de convênio.
--
-- ADITIVA: só ADD COLUMN com default constante (no PG 17 é alteração de catálogo,
-- sem reescrever a tabela) + CHECKs + 1 índice único parcial. Nenhum dado muda:
-- cliente existente fica PF, sem documento, sem crédito e com
-- `editado_painel_em` NULL (= entrou sozinho, mostra o selo "Veio do WhatsApp").
--
-- `editado_painel_em`: preenchido quando o dono cria ou edita o cliente no painel.
-- Enquanto NULL o cliente é automático. Duas regras dependem dela (src/clientes.js):
--   1) o upsert do checkout NÃO sobrescreve o nome de quem já foi editado no painel;
--   2) a retenção LGPD de 12 meses só apaga cliente automático (NULL), nunca um
--      cadastro feito à mão.
--
-- Campos de crédito (permite_prazo, limite_credito, ao_estourar, vencimento_*)
-- entram já, mas a seção fica escondida na tela até a etapa 3 (A Prazo no PDV).
-- limite_credito = 0 significa SEM limite (decisão do dono, 2026-11-27).
--
-- RLS/grants: a tabela já tem RLS ligado sem policy + grants de anon/authenticated
-- revogados (20260617130000_clientes_enderecos.sql). Coluna nova herda isso.
-- ============================================================

ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS tipo         text NOT NULL DEFAULT 'PF';  -- 'PF' | 'PJ'
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS apelido      text NOT NULL DEFAULT '';    -- apelido (PF) / nome fantasia (PJ)
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS documento    text NOT NULL DEFAULT '';    -- CPF (PF) / CNPJ (PJ), só dígitos
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS ie_rg        text NOT NULL DEFAULT '';    -- RG (PF) / inscrição estadual (PJ)
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS email        text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS observacoes  text NOT NULL DEFAULT '';

-- Endereço do cadastro. A tabela `enderecos` (1-N) segue como histórico de entrega do web.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS cep          text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS logradouro   text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS numero       text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS complemento  text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS bairro       text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS cidade       text NOT NULL DEFAULT '';
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS uf           text NOT NULL DEFAULT '';

-- Crédito (A Prazo). Inerte até a etapa 3.
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS permite_prazo     boolean       NOT NULL DEFAULT false;
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS limite_credito    numeric(10,2) NOT NULL DEFAULT 0;      -- 0 = sem limite
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS ao_estourar       text          NOT NULL DEFAULT 'avisar'; -- 'avisar' | 'bloquear'
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS vencimento_tipo   text          NOT NULL DEFAULT 'dia_fixo'; -- 'dia_fixo' | 'dias_apos'
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS vencimento_valor  smallint      NOT NULL DEFAULT 10;     -- dia do mês (1..31) ou nº de dias (1..365)

-- Marca do cadastro feito/completado no painel (NULL = cliente automático).
ALTER TABLE public.clientes ADD COLUMN IF NOT EXISTS editado_painel_em timestamptz;

-- Coerência. DROP antes do ADD deixa a migração segura de rodar de novo.
ALTER TABLE public.clientes DROP CONSTRAINT IF EXISTS clientes_tipo_valido;
ALTER TABLE public.clientes ADD  CONSTRAINT clientes_tipo_valido CHECK (tipo IN ('PF', 'PJ'));

ALTER TABLE public.clientes DROP CONSTRAINT IF EXISTS clientes_ao_estourar_valido;
ALTER TABLE public.clientes ADD  CONSTRAINT clientes_ao_estourar_valido CHECK (ao_estourar IN ('avisar', 'bloquear'));

ALTER TABLE public.clientes DROP CONSTRAINT IF EXISTS clientes_limite_credito_valido;
ALTER TABLE public.clientes ADD  CONSTRAINT clientes_limite_credito_valido CHECK (limite_credito >= 0);

ALTER TABLE public.clientes DROP CONSTRAINT IF EXISTS clientes_vencimento_valido;
ALTER TABLE public.clientes ADD  CONSTRAINT clientes_vencimento_valido CHECK (
  (vencimento_tipo = 'dia_fixo'  AND vencimento_valor BETWEEN 1 AND 31) OR
  (vencimento_tipo = 'dias_apos' AND vencimento_valor BETWEEN 1 AND 365)
);

-- CPF/CNPJ único por empresa, só quando preenchido (mesmo padrão do telefone:
-- clientes_empresa_telefone_uidx, do qual o upsert do checkout depende e que
-- esta migração NÃO toca). Todos os documentos hoje são '' → o índice nasce vazio.
CREATE UNIQUE INDEX IF NOT EXISTS clientes_empresa_documento_uidx
  ON public.clientes (empresa_id, documento) WHERE documento <> '';

comment on column public.clientes.editado_painel_em is
  'Quando o dono criou/editou o cliente no painel. NULL = cliente automático (checkout/bot): só esses entram na retenção de 12 meses, e só deles o checkout pode atualizar o nome.';
comment on column public.clientes.limite_credito is
  'Limite de crédito para venda A Prazo. 0 = sem limite.';
