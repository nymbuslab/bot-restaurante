const fs = require('node:fs');
const { refDoProjeto } = require('./scripts/ambiente-descartavel');
function projectFromApi(value) {
  const hostname = new URL(value).hostname;
  return /^([a-z0-9]{20})\.supabase\.co$/.exec(hostname)?.[1];
}
async function main() {
  const test = projectFromApi(process.env.SUPABASE_URL);
  const production = projectFromApi(process.env.PRODUCTION_SUPABASE_URL);
  if (!test || !production || test === production || test !== refDoProjeto(process.env.DATABASE_URL)) {
    throw new Error('target_guard');
  }
  const db = require('./src/db');
  const sql = fs.readFileSync('supabase/migrations/20261206130000_stripe_eventos_processados.sql', 'utf8');
  const statements = sql.split(';').map(statement => statement.trim()).filter(Boolean);
  await db.comTransacao(async tx => {
    await tx.query("SET LOCAL lock_timeout = '5s'");
    await tx.query("SET LOCAL statement_timeout = '15s'");
    await tx.query('LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE');
    const {rows: [state]} = await tx.query("select to_regclass('public.stripe_eventos_processados') is not null as table_exists, exists(select 1 from supabase_migrations.schema_migrations where version='20261206130000') as ledger_exists");
    if (!state.table_exists && !state.ledger_exists) {
      await tx.query(sql);
      await tx.query("insert into supabase_migrations.schema_migrations(version,name,statements) values ('20261206130000','stripe_eventos_processados',$1)", [statements]);
    }
    const {rows: [verified]} = await tx.query("select c.relrowsecurity as rls,\nexists(select 1 from pg_constraint p where p.conrelid=c.oid and p.contype='p' and pg_get_constraintdef(p.oid)='PRIMARY KEY (evento_id)') as pk,\nnot has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as anon_denied,\nnot has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as authenticated_denied,\nhas_table_privilege(current_user,c.oid,'SELECT') and has_table_privilege(current_user,c.oid,'INSERT') as runtime_access,\n(select coalesce(bool_and(name='stripe_eventos_processados' and statements=$1::text[]),false) from supabase_migrations.schema_migrations where version='20261206130000') as ledger_exact\nfrom pg_class c where c.oid=to_regclass('public.stripe_eventos_processados')",[statements]);
    if (!verified || Object.values(verified).some(value => value !== true)) throw new Error('schema_guard');
    console.log(state.table_exists ? 'Migration already verified' : 'Only Stripe migration applied in integration');
  });
}
main().then(()=>process.exit(0), error=>{console.error('Integration migration failed:', /^[A-Z0-9]{5}$/.test(error.code || '') ? error.code : ['target_guard','schema_guard'].includes(error.message) ? error.message : 'unexpected');process.exit(1)});