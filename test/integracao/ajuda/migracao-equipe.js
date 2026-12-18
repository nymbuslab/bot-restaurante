// ============================================================
// MIGRAÇÃO DA EQUIPE — único caminho do schema da Equipe nos testes (D-46).
//
// O banco descartável tem histórico de migrações divergente e recusa
// `supabase db push`; rodar `db push` da raiz aplicaria em produção (D-23).
// Por isso a bateria aplica o SQL da migração por aqui, e nenhum arquivo de
// teste roda DDL próprio.
//
// O runner usa --test-concurrency=2: dois arquivos podem chegar aqui juntos.
// O advisory lock de transação serializa as aplicações, e quem chega depois
// encontra o schema pronto e sai sem executar DDL (já houve timeout 57014 por
// lock quando cada arquivo aplicava a sua migração).
// ============================================================

require("./ambiente");

const fs = require("fs");
const path = require("path");
const db = require("../../../src/db");

const PASTA = path.join(__dirname, "..", "..", "..", "supabase", "migrations");
// A Equipe e o que veio em cima dela (caixa com responsável, 2026-12-17), em ordem.
const ARQUIVOS = ["20261211120000_equipe.sql", "20261218120000_caixa_responsavel.sql"].map((a) => path.join(PASTA, a));

// Número fixo do lock: o mesmo para toda aplicação da migração da Equipe.
const CHAVE_LOCK = 20261211120000;

// Presente = as três tabelas e a coluna mais recente de cada tabela existente.
// Se a migração ganhar coluna nova, ela entra aqui também.
async function schemaPresente(client) {
  const r = await client.query(
    `select
       to_regclass('public.equipe_papeis') is not null
       and to_regclass('public.equipe_usuarios') is not null
       and to_regclass('public.equipe_sessoes') is not null
       and (select count(*) from information_schema.columns
             where table_schema = 'public'
               and (table_name, column_name) in (
                 ('empresas', 'equipe_ligada'),
                 ('pedidos', 'cancelado_em'),
                 ('caixa_movimentos', 'autorizado_por_nome'),
                 ('caixas', 'fechado_por_nome'),
                 ('receber_eventos', 'autorizado_por_nome'),
                 ('caixas', 'responsavel_desde'),
                 ('caixa_movimentos', 'troca_de_nome'))) = 7
       as presente`
  );
  return r.rows[0].presente === true;
}

// `forcar` existe só para o teste de idempotência: reaplica o SQL inteiro mesmo
// com o schema presente.
async function aplicarMigracaoEquipe({ forcar = false } = {}) {
  const sqls = ARQUIVOS.map((a) => fs.readFileSync(a, "utf8"));
  return db.comTransacao(async (client) => {
    await client.query("select pg_advisory_xact_lock($1)", [CHAVE_LOCK]);
    if (!forcar && (await schemaPresente(client))) return { aplicada: false };
    for (const sql of sqls) await client.query(sql);
    return { aplicada: true };
  });
}

module.exports = { aplicarMigracaoEquipe };
