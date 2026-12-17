require("./ajuda/ambiente");

const { test } = require("node:test");
const assert = require("node:assert/strict");

const db = require("../../src/db");
const { aplicarMigracaoEquipe } = require("./ajuda/migracao-equipe");

// ---------------------------------------------------------------------------
// Schema da Equipe no banco de teste (D-39, D-46).
//
// A migração entra SÓ por aplicarMigracaoEquipe, sob advisory lock. Aplicada
// duas vezes seguidas, o resultado precisa ser o schema exato da D-39, sem erro,
// e as três tabelas novas fechadas para anon e authenticated.
// ---------------------------------------------------------------------------

const NOVAS = {
  equipe_papeis: ["id", "empresa_id", "nome", "admin", "permissoes", "desconto_max_pct", "criado_em"],
  equipe_usuarios: [
    "id", "empresa_id", "papel_id", "nome", "pin_hash", "ativo",
    "tentativas_pin", "bloqueado_ate", "criado_em", "atualizado_em",
  ],
  equipe_sessoes: ["id", "empresa_id", "usuario_id", "token_hash", "criada_em", "expira_em", "encerrada_em"],
};

const EXISTENTES = {
  empresas: ["equipe_ligada"],
  pedidos: [
    "criado_por_id", "criado_por_nome", "cancelado_por_id", "cancelado_por_nome",
    "cancelamento_autorizado_por_id", "cancelamento_autorizado_por_nome",
    "desconto_autorizado_por_id", "desconto_autorizado_por_nome", "cancelado_em",
  ],
  caixa_movimentos: ["ator_id", "ator_nome", "autorizado_por_id", "autorizado_por_nome"],
  caixas: ["aberto_por_id", "aberto_por_nome", "fechado_por_id", "fechado_por_nome"],
  receber_eventos: ["ator_id", "ator_nome", "autorizado_por_id", "autorizado_por_nome"],
};

async function colunas(tabela) {
  const r = await db.query(
    "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1",
    [tabela]
  );
  return r.rows.map((l) => l.column_name).sort();
}

test("equipe-schema: aplicada duas vezes seguidas, as tabelas novas têm exatamente as colunas da D-39", async () => {
  const primeira = await aplicarMigracaoEquipe({ forcar: true });
  const segunda = await aplicarMigracaoEquipe({ forcar: true });
  assert.deepEqual(primeira, { aplicada: true });
  assert.deepEqual(segunda, { aplicada: true });

  for (const [tabela, esperadas] of Object.entries(NOVAS)) {
    assert.deepEqual(await colunas(tabela), esperadas.slice().sort(), tabela);
  }
});

test("equipe-schema: as tabelas existentes contêm cada coluna nova da D-39", async () => {
  await aplicarMigracaoEquipe();
  for (const [tabela, esperadas] of Object.entries(EXISTENTES)) {
    const tem = await colunas(tabela);
    for (const c of esperadas) assert.ok(tem.includes(c), tabela + "." + c + " ausente");
  }
});

test("equipe-schema: anon e authenticated não têm privilégio nas tabelas novas", async () => {
  await aplicarMigracaoEquipe();
  for (const tabela of Object.keys(NOVAS)) {
    for (const papel of ["anon", "authenticated"]) {
      const r = await db.query(
        `select has_table_privilege($1, $2, 'SELECT') as s,
                has_table_privilege($1, $2, 'INSERT') as i,
                has_table_privilege($1, $2, 'UPDATE') as u,
                has_table_privilege($1, $2, 'DELETE') as d`,
        [papel, "public." + tabela]
      );
      assert.deepEqual(r.rows[0], { s: false, i: false, u: false, d: false }, papel + " em " + tabela);
    }
    const rls = await db.query(
      "select relrowsecurity from pg_class where oid = to_regclass($1)",
      ["public." + tabela]
    );
    assert.equal(rls.rows[0].relrowsecurity, true, "RLS desligado em " + tabela);
  }
});

test("equipe-schema: sem forcar e com o schema presente, devolve aplicada false sem executar DDL", async () => {
  await aplicarMigracaoEquipe();

  // Espiona as consultas da conexão que o helper abre. db.comTransacao lê
  // db.pool na hora da chamada, então trocar o pool aqui alcança o helper.
  const original = db.pool;
  const executadas = [];
  db.pool = {
    connect: async () => {
      const client = await original.connect();
      const consultar = client.query.bind(client);
      client.query = (texto, ...resto) => {
        executadas.push(typeof texto === "string" ? texto : texto.text);
        return consultar(texto, ...resto);
      };
      const liberar = client.release.bind(client);
      client.release = (...a) => {
        client.query = consultar;
        client.release = liberar;
        return liberar(...a);
      };
      return client;
    },
    query: (...a) => original.query(...a),
  };
  let resultado;
  try {
    resultado = await aplicarMigracaoEquipe();
  } finally {
    db.pool = original;
  }

  assert.deepEqual(resultado, { aplicada: false });
  assert.ok(executadas.some((q) => /pg_advisory_xact_lock/i.test(q)), "rodou sem advisory lock");
  assert.deepEqual(executadas.filter((q) => /\b(create|alter|revoke|drop)\b/i.test(q)), []);
});
