const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: esperar } = require("node:timers/promises");
const { createClient } = require("@supabase/supabase-js");
const { parse } = require("dotenv");
const { Client } = require("pg");
const { ambienteAuthLocal, conferirDestinosLocais } = require("./backup-auth-local");

const OBJETO = "ensaio/cardapio.png";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5rwAAAAASUVORK5CYII=", "base64");

function lerInstancia(arquivo) {
  const config = parse(fs.readFileSync(arquivo));
  const ambiente = ambienteAuthLocal({
    BANCO_DE_TESTE: "1",
    DATABASE_URL: config.DB_URL,
    SUPABASE_URL: config.API_URL,
    SUPABASE_SERVICE_ROLE_KEY: config.SERVICE_ROLE_KEY,
  });
  assert.ok(config.ANON_KEY, "Falta a chave anônima da instância local.");
  return { ambiente, anon: config.ANON_KEY };
}

function sdk(instancia, chave) {
  return createClient(instancia.ambiente.SUPABASE_URL, chave, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function banco(instancia, executar) {
  const cliente = new Client({ connectionString: instancia.ambiente.DATABASE_URL });
  try {
    await cliente.connect();
    return await executar(cliente);
  } finally {
    await cliente.end();
  }
}

async function criarBucket(admin) {
  const { error } = await admin.storage.createBucket("cardapio", { allowedMimeTypes: ["image/png"] });
  assert.ok(!error, "O bucket do ensaio deve começar vazio.");
}

async function prepararOrigem(origem, admin) {
  const contas = [
    { perfil: "dono", restaurante: "restaurante-a" },
    { perfil: "dono", restaurante: "restaurante-b" },
    { perfil: "super-admin" },
  ];
  for (const [indice, conta] of contas.entries()) {
    conta.email = `conta-${indice}@ensaio.example.com`;
    conta.password = randomBytes(24).toString("hex");
    const { data, error } = await admin.auth.admin.createUser({
      email: conta.email,
      password: conta.password,
      email_confirm: true,
      app_metadata: { perfil_ensaio: conta.perfil },
    });
    assert.ok(!error && data.user, "Falha ao criar uma conta fictícia.");
    conta.id = data.user.id;
    const login = await sdk(origem, origem.anon).auth.signInWithPassword({
      email: conta.email, password: conta.password,
    });
    assert.ok(!login.error && login.data.session, "Cada conta de origem deve ter uma sessão para excluir do backup.");
  }
  await banco(origem, async (cliente) => {
    await cliente.query(`
      CREATE TABLE public.restaurantes_ensaio (
        slug text PRIMARY KEY,
        dono_id uuid NOT NULL REFERENCES auth.users(id)
      );
      ALTER TABLE public.restaurantes_ensaio ENABLE ROW LEVEL SECURITY;
      GRANT USAGE ON SCHEMA public TO authenticator, authenticated;
      GRANT SELECT ON public.restaurantes_ensaio TO authenticated;
      CREATE POLICY acesso_do_dono ON public.restaurantes_ensaio FOR SELECT TO authenticated
        USING (dono_id = (SELECT auth.uid()));
    `);
    for (const conta of contas.filter((item) => item.restaurante)) {
      await cliente.query("INSERT INTO public.restaurantes_ensaio VALUES ($1, $2)", [conta.restaurante, conta.id]);
    }
  });
  const { error } = await admin.storage.from("cardapio").upload(OBJETO, PNG, { contentType: "image/png" });
  assert.ok(!error, "Falha ao gravar o objeto fictício.");
  return contas;
}

async function conferirRestauracao(destino, admin, contas) {
  await banco(destino, async (cliente) => {
    const { rows } = await cliente.query("SELECT user_id FROM auth.identities WHERE provider = 'email'");
    assert.deepEqual(rows.map((row) => row.user_id).sort(), contas.map((conta) => conta.id).sort(),
      "As identidades de e-mail devem pertencer aos UUIDs originais.");
    const { rows: [sessoes] } = await cliente.query("SELECT count(*)::int AS total FROM auth.sessions");
    assert.equal(sessoes.total, 0, "Nenhuma sessão deve voltar do backup.");
    await cliente.query("NOTIFY pgrst, 'reload schema'");
  });
  for (const conta of contas) {
    const supabase = sdk(destino, destino.anon);
    const { data, error } = await supabase.auth.signInWithPassword({ email: conta.email, password: conta.password });
    assert.ok(!error && data.session && data.user, "A conta restaurada deve entrar com a senha original.");
    assert.equal(data.user.id, conta.id, "O login deve preservar o UUID.");
    assert.equal(data.user.app_metadata.perfil_ensaio, conta.perfil, "O login deve preservar o perfil fictício.");

    let consulta;
    for (let tentativa = 0; tentativa < 10; tentativa++) {
      consulta = await supabase.from("restaurantes_ensaio").select("slug");
      if (consulta.error?.code !== "PGRST205") break;
      await esperar(300);
    }
    assert.ok(!consulta.error, "A API deve consultar a tabela com o usuário autenticado.");
    const esperados = conta.restaurante ? [{ slug: conta.restaurante }] : [];
    assert.deepEqual(consulta.data, esperados, "A política deve bloquear a leitura de outros restaurantes.");
  }
  const { data, error } = await admin.storage.from("cardapio").download(OBJETO);
  assert.ok(!error && data, "O objeto do Storage deve voltar com a restauração.");
  assert.ok(PNG.equals(Buffer.from(await data.arrayBuffer())), "Os bytes do objeto devem ser preservados.");
}

function executarScript(arquivo, args, ambiente) {
  execFileSync(process.execPath, [path.join(__dirname, arquivo), ...args], {
    stdio: "inherit",
    env: { ...process.env, ...ambiente, BANCO_DE_TESTE: "1" },
  });
}

async function main() {
  const [arquivoOrigem, arquivoDestino, temporario] = process.argv.slice(2);
  const origem = lerInstancia(arquivoOrigem);
  const destino = lerInstancia(arquivoDestino);
  conferirDestinosLocais(origem.ambiente, destino.ambiente);
  const adminOrigem = sdk(origem, origem.ambiente.SUPABASE_SERVICE_ROLE_KEY);
  const adminDestino = sdk(destino, destino.ambiente.SUPABASE_SERVICE_ROLE_KEY);
  console.log("Preparando contas, restaurantes e Storage fictícios...");
  await criarBucket(adminOrigem);
  await criarBucket(adminDestino);
  const contas = await prepararOrigem(origem, adminOrigem);

  const chave = path.join(temporario, "chave.agekey");
  const pacote = path.join(temporario, "backup-ensaio.age");
  execFileSync("age-keygen", ["-o", chave], { stdio: "ignore" });
  const publica = execFileSync("age-keygen", ["-y", chave], { encoding: "utf8" }).trim();
  executarScript("backup.js", ["--ensaio-auth-local", pacote], {
    ...origem.ambiente, BACKUP_AGE_PUBLIC_KEY: publica,
  });
  executarScript("restaurar-backup.js", [pacote, chave, "--com-auth-local"], destino.ambiente);
  console.log("Conferindo identidades, sessões, perfis fictícios, isolamento e Storage...");
  await conferirRestauracao(destino, adminDestino, contas);
  console.log("Ensaio completo de backup e restauração do Auth passou.");
}

main().catch((erro) => {
  console.error(erro instanceof assert.AssertionError ? erro.message : "O ensaio falhou na última etapa registrada.");
  process.exitCode = 1;
});
