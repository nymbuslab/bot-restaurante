const USUARIOS = [
  "instance_id", "id", "aud", "role", "email", "encrypted_password", "email_confirmed_at",
  "invited_at", "last_sign_in_at", "raw_app_meta_data", "raw_user_meta_data", "is_super_admin",
  "created_at", "updated_at", "phone", "phone_confirmed_at", "banned_until", "is_sso_user",
  "deleted_at", "is_anonymous",
];
const IDENTIDADES = [
  "id", "provider_id", "user_id", "identity_data", "provider", "last_sign_in_at",
  "created_at", "updated_at",
];

function ambientePostgres() {
  // A URL já informa o destino. Padrões herdados como PGHOSTADDR e PGSERVICE
  // não devem alterar a conexão das ferramentas PostgreSQL.
  return Object.fromEntries(Object.entries(process.env).filter(([nome]) => !/^PG/i.test(nome)));
}

function urlParaLibpq(valor) {
  const url = new URL(valor);
  // Opção usada por clientes JavaScript, desconhecida pelo pg_dump e pelo psql.
  url.searchParams.delete("pgbouncer");
  return url.toString();
}

async function exportarAuth(client, ids = null) {
  const usuarios = await client.query(
    `SELECT to_jsonb(dados) AS conta FROM (
      SELECT ${USUARIOS.join(", ")} FROM auth.users WHERE $1::uuid[] IS NULL OR id = ANY($1)
    ) dados`, [ids]
  );
  const identidades = await client.query(
    `SELECT to_jsonb(dados) AS identidade FROM (
      SELECT ${IDENTIDADES.join(", ")} FROM auth.identities WHERE $1::uuid[] IS NULL OR user_id = ANY($1)
    ) dados`, [ids]
  );
  return { versao: 1, usuarios: usuarios.rows.map((r) => r.conta), identidades: identidades.rows.map((r) => r.identidade) };
}

function sqlRestaurarAuth(pacote) {
  if (pacote?.versao !== 1 || !Array.isArray(pacote.usuarios) || !Array.isArray(pacote.identidades)) {
    throw new Error("O arquivo de contas do Auth tem formato inválido.");
  }
  function jsonSql(dados) {
    const hex = Buffer.from(JSON.stringify(dados), "utf8").toString("hex");
    return `convert_from(decode('${hex}', 'hex'), 'UTF8')::jsonb`;
  }
  // Colunas geradas ficam a cargo do Supabase. O GoTrue espera strings vazias
  // nesses campos para contas sem uma ação de autenticação em andamento.
  const tokens = ["confirmation_token", "recovery_token", "email_change", "email_change_token_new"];
  return `INSERT INTO auth.users (${USUARIOS.concat(tokens).join(", ")})
SELECT ${USUARIOS.join(", ")}, '', '', '', ''
FROM jsonb_populate_recordset(NULL::auth.users, ${jsonSql(pacote.usuarios)});
INSERT INTO auth.identities (${IDENTIDADES.join(", ")})
SELECT ${IDENTIDADES.join(", ")}
FROM jsonb_populate_recordset(NULL::auth.identities, ${jsonSql(pacote.identidades)});`;
}

function filtrarSumarioPublico(sumario) {
  // O destino já tem o schema public e os privilégios padrão da plataforma.
  // Restaure as ACLs dos objetos e os padrões da aplicação.
  return sumario.split(/\r?\n/).map((linha) => {
    const entrada = /^\d+;\s+\d+\s+\d+\s+(.*)$/.exec(linha)?.[1];
    if (entrada && (/^SCHEMA - public /.test(entrada) ||
        /^DEFAULT ACL public .* supabase_admin\s*$/.test(entrada))) {
      return ";" + linha;
    }
    return linha;
  }).join("\n");
}

module.exports = { ambientePostgres, urlParaLibpq, exportarAuth, sqlRestaurarAuth, filtrarSumarioPublico };
