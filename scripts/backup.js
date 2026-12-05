// ============================================================
// BACKUP — dump criptografado do Postgres + objetos do Storage,
// enviado para o bucket R2 (Cloudflare, S3-compatible).
//
// Sem Supabase Pro não há PITR nem backup automático do projeto, então
// esta é a proteção própria: `pg_dump` (schema `public`) + download de todo o
// bucket `cardapio` do Storage, empacotados num .tar.gz, criptografados
// com `age` (chave assimétrica — só quem tem a privada restaura) e
// enviados ao R2 via AWS CLI (endpoint compatível com S3).
//
// Roda todo dia pelo `.github/workflows/backup.yml`, mas também dá pra
// rodar manualmente com as mesmas variáveis de ambiente no `.env`:
//   node scripts/backup.js
//
// Restauração/ensaio: ver scripts/restaurar-backup.js.
// --incluir-auth acrescenta auth.json ao pacote cifrado, sem sessões e tokens.
// ============================================================

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const { Client } = require("pg");
const { ambientePostgres, urlParaLibpq, exportarAuth } = require("./backup-auth");
const { ambientePainel } = require("./painel-dev");
const { ambienteAuthLocal } = require("./backup-auth-local");

function exigirEnv(nome) {
  const valor = process.env[nome];
  if (!valor) {
    console.error(`Falta a variável de ambiente ${nome}.`);
    process.exit(1);
  }
  return valor;
}

async function listarArquivosStorage(supabase, bucket, prefixo = "") {
  const { data, error } = await supabase.storage.from(bucket).list(prefixo, { limit: 1000 });
  if (error) throw error;

  let arquivos = [];
  for (const item of data) {
    const caminho = prefixo ? `${prefixo}/${item.name}` : item.name;
    // Pastas vêm sem `id` na listagem do Storage; arquivos sempre têm.
    if (item.id === null) {
      arquivos = arquivos.concat(await listarArquivosStorage(supabase, bucket, caminho));
    } else {
      arquivos.push(caminho);
    }
  }
  return arquivos;
}

async function baixarStorage(destino, ambiente) {
  const supabase = createClient(ambiente.SUPABASE_URL, ambiente.SUPABASE_SERVICE_ROLE_KEY);
  const bucket = "cardapio";

  const arquivos = await listarArquivosStorage(supabase, bucket);
  console.log(`Storage: ${arquivos.length} arquivo(s) para baixar.`);

  for (const caminho of arquivos) {
    const { data, error } = await supabase.storage.from(bucket).download(caminho);
    if (error) throw error;
    const destinoArquivo = path.join(destino, caminho);
    fs.mkdirSync(path.dirname(destinoArquivo), { recursive: true });
    fs.writeFileSync(destinoArquivo, Buffer.from(await data.arrayBuffer()));
  }
}

async function gerarDump(databaseUrl, diretorio, incluirAuth) {
  const args = ["--format=custom", "--schema=public",
    "--file", path.join(diretorio, "banco.dump")];
  if (!incluirAuth) args.push("--no-privileges");
  const cliente = incluirAuth ? new Client({ connectionString: databaseUrl }) : null;
  try {
    if (cliente) {
      await cliente.connect();
      await cliente.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const { rows: [snapshot] } = await cliente.query("SELECT pg_export_snapshot() AS id");
      args.push("--snapshot", snapshot.id);
      const auth = await exportarAuth(cliente);
      fs.writeFileSync(path.join(diretorio, "auth.json"), JSON.stringify(auth), { mode: 0o600 });
    }
    execFileSync("pg_dump", [...args, urlParaLibpq(databaseUrl)], { stdio: "ignore", env: ambientePostgres() });
    if (cliente) await cliente.query("COMMIT");
  } catch {
    throw new Error("Falha ao gerar o dump de banco. Confira a conexão, a versão do pg_dump e as permissões da conta de backup.");
  } finally {
    if (cliente) await cliente.end();
  }
}

async function main() {
  const [modo, saida, ...extras] = process.argv.slice(2);
  const local = modo === "--ensaio-auth-local";
  const ensaio = modo === "--ensaio-auth" || local;
  if (extras.length || (modo && modo !== "--incluir-auth" && !ensaio) ||
      (ensaio ? !saida?.endsWith(".age") : Boolean(saida))) {
    console.error("Uso: node scripts/backup.js [--incluir-auth | --ensaio-auth arquivo.age | --ensaio-auth-local arquivo.age]");
    process.exitCode = 1;
    return;
  }
  const incluirAuth = ensaio || modo === "--incluir-auth";
  if (!local) require("dotenv").config();
  const ambiente = local ? ambienteAuthLocal(process.env) : ensaio ? ambientePainel(
    require("dotenv").parse(fs.readFileSync(path.join(__dirname, "..", ".env.test"))),
    require("dotenv").parse(fs.readFileSync(path.join(__dirname, "..", ".env")))
  ) : {
    DATABASE_URL: exigirEnv("DATABASE_URL"),
    SUPABASE_URL: exigirEnv("SUPABASE_URL"),
    SUPABASE_SERVICE_ROLE_KEY: exigirEnv("SUPABASE_SERVICE_ROLE_KEY"),
  };
  const chavePublica = exigirEnv("BACKUP_AGE_PUBLIC_KEY");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nymbus-backup-"));
  try {
    const storageDir = path.join(tmp, "storage");
    fs.mkdirSync(storageDir);

    console.log(incluirAuth ? "Gerando dump do Postgres e das contas do Auth..." : "Gerando dump do Postgres...");
    await gerarDump(ambiente.DATABASE_URL, tmp, incluirAuth);

    console.log("Baixando objetos do Storage...");
    await baixarStorage(storageDir, ambiente);

    const dataHora = new Date().toISOString().replace(/[:.]/g, "-");
    const nomePacote = `backup-${dataHora}.tar.gz`;
    const pacotePath = path.join(tmp, nomePacote);
    console.log("Empacotando dump + storage...");
    const arquivos = incluirAuth ? ["banco.dump", "storage", "auth.json"] : ["banco.dump", "storage"];
    // Nome relativo funciona tanto no GNU tar quanto no bsdtar do Windows.
    execFileSync("tar", ["-czf", nomePacote, ...arquivos], { cwd: tmp });

    const cifradoPath = `${pacotePath}.age`;
    console.log("Criptografando com age...");
    execFileSync("age", ["-r", chavePublica, "-o", cifradoPath, pacotePath]);

    if (ensaio) {
      fs.copyFileSync(cifradoPath, saida, fs.constants.COPYFILE_EXCL);
      console.log("Pacote de ensaio gravado localmente.");
      return;
    }

    const bucketR2 = exigirEnv("R2_BUCKET");
    const accountId = exigirEnv("R2_ACCOUNT_ID");
    const accessKeyId = exigirEnv("R2_ACCESS_KEY_ID");
    const secretAccessKey = exigirEnv("R2_SECRET_ACCESS_KEY");
    const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;
    const destinoS3 = `s3://${bucketR2}/${path.basename(cifradoPath)}`;
    console.log(`Enviando para ${destinoS3}...`);
    execFileSync("aws", ["s3", "cp", cifradoPath, destinoS3, "--endpoint-url", endpoint], {
      stdio: "inherit",
      env: {
        ...process.env,
        AWS_ACCESS_KEY_ID: accessKeyId,
        AWS_SECRET_ACCESS_KEY: secretAccessKey,
        AWS_DEFAULT_REGION: "auto",
      },
    });

    console.log("Backup concluído: " + nomePacote + ".age");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch(() => {
  console.error("Falha no backup. O pacote não foi confirmado no destino.");
  process.exit(1);
});
