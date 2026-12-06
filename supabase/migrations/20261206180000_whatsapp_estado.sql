-- Estado persistido da conexão do WhatsApp por empresa.
--
-- Até aqui o estado vivia só em memória (src/multi-bot.js): um restart apagava a
-- informação de que o WhatsApp tinha caído, e ninguém ficava sabendo. Estas
-- colunas guardam "desconectado desde", o motivo e se o dono já foi avisado por
-- e-mail, para o aviso sobreviver ao restart e sair uma vez só por queda.
--
-- Colunas novas, todas anuláveis e sem default: no Postgres isso é só metadado
-- (sem reescrever a tabela). `empresas` já tem RLS ligado sem policy; nada muda
-- no acesso, o backend continua usando a conexão privilegiada.

alter table public.empresas
  add column if not exists whatsapp_status text,
  add column if not exists whatsapp_motivo text,
  add column if not exists whatsapp_desconectado_em timestamptz,
  add column if not exists whatsapp_conectado_em timestamptz,
  add column if not exists whatsapp_aviso_em timestamptz;

alter table public.empresas
  add constraint empresas_whatsapp_status_check
    check (whatsapp_status is null or whatsapp_status in ('conectado', 'desconectado', 'pausado')),
  add constraint empresas_whatsapp_motivo_check
    check (whatsapp_motivo is null or whatsapp_motivo in (
      'sessao_encerrada', 'conexao_substituida', 'sessao_invalida', 'reconexao_esgotada', 'whatsapp_recusado'
    ));

-- Quem já tem credencial salva já conectou alguma vez: marca como "configurado",
-- para o painel não mostrar o convite neutro "Conectar WhatsApp" a quem só caiu.
-- Usa a última gravação da credencial como melhor estimativa.
update public.empresas e
   set whatsapp_conectado_em = w.atualizado_em
  from (select slug, max(atualizado_em) as atualizado_em
          from public.wa_auth where chave = 'creds' group by slug) w
 where w.slug = e.slug
   and e.whatsapp_conectado_em is null;

comment on column public.empresas.whatsapp_status is
  'Último estado conhecido do WhatsApp: conectado, desconectado (queda) ou pausado (pelo dono). Null = nunca registrado.';
comment on column public.empresas.whatsapp_motivo is
  'Motivo da última queda: sessao_encerrada (401), conexao_substituida (440), sessao_invalida (500/411), reconexao_esgotada, whatsapp_recusado (403).';
comment on column public.empresas.whatsapp_desconectado_em is
  'Início da queda atual. Zerado ao reconectar.';
comment on column public.empresas.whatsapp_conectado_em is
  'Última conexão bem-sucedida. Null = o restaurante nunca conectou depois desta migração.';
comment on column public.empresas.whatsapp_aviso_em is
  'Quando o e-mail desta queda saiu. Trava de "um e-mail por queda"; zerado ao reconectar.';
