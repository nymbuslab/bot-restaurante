// ============================================================
// RESTAURAR-BACKUP — decripta um pacote gerado pelo scripts/backup.js e
// restaura public e Storage em um Supabase descartável. Pacotes com Auth
// recuperam contas em um projeto com Auth vazio e exigem novo login.
//
// Uso:
//   node scripts/restaurar-backup.js <arquivo.tar.gz.age> <chave-privada-age.txt> [--com-auth]
// ============================================================

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const { Client } = require("pg");
const dotenv = require("dotenv");
const { ambientePainel } = require("./painel-dev");
const { ambienteAuthLocal } = require("./backup-auth-local");
const { ambientePostgres, urlParaLibpq, sqlRestaurarAuth, filtrarSumarioPublico } = require("./backup-auth");
const { tipoImagemPorAssinatura } = require("../src/validacao");

const RAIZ = path.join(__dirname, "..");
const [arquivoCifrado, chavePrivada, modo, ...extras] = process.argv.slice(2);
const local = modo === "--com-auth-local";
const comAuth = modo === "--com-auth" || local;
if (!arquivoCifrado || !chavePrivada || (modo && !comAuth) || extras.length) {
  console.error("Uso: node scripts/restaurar-backup.js <arquivo.tar.gz.age> <chave-privada-age.txt> [--com-auth | --com-auth-local]");
  process.exit(1);
}
if (!fs.existsSync(arquivoCifrado)) {
  console.error(`Arquivo não encontrado: ${arquivoCifrado}`);
  process.exit(1);
}
if (!fs.existsSync(chavePrivada)) {
  console.error(`Chave privada não encontrada: ${chavePrivada}`);
  process.exit(1);
}

function lerEnv(nome) {
  const arquivo = path.join(RAIZ, nome);
  if (!fs.existsSync(arquivo)) throw new Error("Falta o arquivo " + nome + ".");
  return dotenv.parse(fs.readFileSync(arquivo));
}

function lerPacoteAuth(arquivo) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, "utf8"));
  } catch {
    throw new Error("O arquivo de contas do Auth está ilegível.");
  }
}

async function subirStorage(supabase, pastaLocal, prefixo = "") {
  const bucket = "cardapio";
  for (const nome of fs.readdirSync(pastaLocal, { withFileTypes: true })) {
    const caminhoLocal = path.join(pastaLocal, nome.name);
    const caminhoRemoto = prefixo ? `${prefixo}/${nome.name}` : nome.name;
    if (nome.isDirectory()) {
      await subirStorage(supabase, caminhoLocal, caminhoRemoto);
    } else {
      const conteudo = fs.readFileSync(caminhoLocal);
      // O bucket só aceita jpeg/png/webp (setup-storage.js); sem contentType
      // explícito o SDK manda "text/plain" por padrão e o Storage rejeita.
      const tipo = tipoImagemPorAssinatura(conteudo);
      const { error } = await supabase.storage
        .from(bucket)
        .upload(caminhoRemoto, conteudo, { upsert: true, contentType: tipo ? tipo.mime : undefined });
      if (error) throw error;
    }
  }
}

function ambienteRestauracao() {
  if (local) return ambienteAuthLocal(process.env);
  const producao = lerEnv(".env");
  const destino = lerEnv(comAuth ? ".env.restore" : ".env.test");
  const ambiente = ambientePainel(destino, producao);
  if (comAuth) ambientePainel(destino, lerEnv(".env.test"));
  return ambiente;
}

async function main() {
  const ambiente = ambienteRestauracao();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nymbus-restore-"));
  try {
    const pacotePath = path.join(tmp, "pacote.tar.gz");

    console.log("Decriptando...");
    execFileSync("age", ["--decrypt", "-i", chavePrivada, "-o", pacotePath, arquivoCifrado]);

    console.log("Extraindo...");
    execFileSync("tar", ["-xzf", path.basename(pacotePath)], { cwd: tmp });

    const dumpPath = path.join(tmp, "banco.dump");
    const storageDir = path.join(tmp, "storage");
    const authPath = path.join(tmp, "auth.json");
    if (fs.existsSync(authPath) !== comAuth) {
      throw new Error(comAuth ? "O pacote não contém contas do Auth." : "Use --com-auth e um destino novo para este pacote.");
    }
    const prepararSql = path.join(tmp, "preparar.sql");
    const publicoSql = path.join(tmp, "public.sql");
    const preparar = comAuth ? `
  LOCK TABLE auth.users, auth.identities IN SHARE ROW EXCLUSIVE MODE;
  DO $$
  BEGIN
    IF EXISTS (SELECT 1 FROM auth.users) THEN
      RAISE EXCEPTION 'O Auth do destino deve estar vazio';
    END IF;
    IF EXISTS (
      SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    ) THEN
      RAISE EXCEPTION 'O schema public do destino com Auth deve começar vazio';
    END IF;
  END $$;
  ${sqlRestaurarAuth(lerPacoteAuth(authPath))}
  ` : "DROP SCHEMA IF EXISTS public CASCADE;\n";
    fs.writeFileSync(prepararSql, preparar, { mode: 0o600 });
    // Valida o dump antes de transferir objetos ou alterar o banco.
    try {
      const opcoes = ["--no-owner", "--file", publicoSql];
      if (comAuth) {
        const sumario = execFileSync("pg_restore", ["--list", dumpPath], { encoding: "utf8" });
        const arquivoSumario = path.join(tmp, "sumario.list");
        fs.writeFileSync(arquivoSumario, filtrarSumarioPublico(sumario), { mode: 0o600 });
        opcoes.push("--use-list", arquivoSumario);
      } else {
        opcoes.push("--no-privileges");
      }
      execFileSync("pg_restore", [...opcoes, dumpPath], { stdio: "ignore" });
    } catch {
      throw new Error("Não foi possível preparar o dump para restauração.");
    }
    if (comAuth) {
      const cliente = new Client({ connectionString: ambiente.DATABASE_URL });
      try {
        await cliente.connect();
        const { rows: [r] } = await cliente.query("SELECT EXISTS (SELECT 1 FROM auth.users) AS ocupado");
        if (r.ocupado) throw new Error("O Auth do destino deve estar vazio.");
      } finally {
        await cliente.end();
      }
    }

    // O upload usa upsert. Se falhar, o banco ainda não mudou e o mesmo
    // pacote pode ser reaplicado no destino descartável.
    console.log("Reenviando objetos do Storage para o projeto de testes...");
    const supabaseTeste = createClient(
      ambiente.SUPABASE_URL,
      ambiente.SUPABASE_SERVICE_ROLE_KEY
    );
    if (fs.existsSync(storageDir)) {
      await subirStorage(supabaseTeste, storageDir);
    }

    console.log("Restaurando o banco descartável em uma transação...");
    try {
      execFileSync("psql", [
        "-X", "--single-transaction", "--set", "ON_ERROR_STOP=1",
        "--set", "VERBOSITY=terse", "--dbname", urlParaLibpq(ambiente.DATABASE_URL),
        "--file", prepararSql, "--file", publicoSql,
      ], { stdio: ["ignore", "ignore", local ? "pipe" : "ignore"], env: ambientePostgres() });
    } catch (erro) {
      if (local) {
        const erroSql = erro.stderr?.toString().match(/\bERROR: [^\r\n]+/);
        if (erroSql) console.error(erroSql[0]);
      }
      throw new Error("Banco não restaurado. Confira o psql, o pacote e as permissões. Para Auth, o destino precisa estar vazio.");
    }
    console.log("Restauração concluída no projeto de testes.");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((erro) => {
  console.error("Falha na restauração. " + (erro.code ? "Confira os arquivos e as ferramentas locais." : erro.message));
  process.exit(1);
});
