const { execFileSync } = require("node:child_process");
const path = require("node:path");

const APP = "bot-restaurante";
const RAIZ = path.join(__dirname, "..");

function executar(args, opcoes = {}) {
  return execFileSync("flyctl", args, { cwd: RAIZ, encoding: "utf8", ...opcoes });
}

function conferirFrota(rodar = executar) {
  const maquinas = JSON.parse(rodar(["machine", "list", "--app", APP, "--json"]));
  const frota = maquinas.filter((maquina) => maquina.state !== "destroyed");
  if (frota.length !== 1 || frota[0].state !== "started" || frota[0].region !== "gru") {
    throw new Error(`O app deve ter uma única máquina ativa em gru. Encontradas: ${frota.length}.`);
  }
}

async function publicar({ somenteConferir = false, rodar = executar, consultar = fetch } = {}) {
  conferirFrota(rodar);
  if (somenteConferir) return;
  rodar(["deploy", "--app", APP, "--config", "fly.toml", "--ha=false"], { stdio: "inherit" });
  conferirFrota(rodar);
  const resposta = await consultar(`https://${APP}.fly.dev/health`, { signal: AbortSignal.timeout(10000) });
  if (!resposta.ok) throw new Error(`O /health respondeu HTTP ${resposta.status} depois do deploy.`);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    console.error("Uso: npm run deploy:fly [-- --check]");
    process.exitCode = 1;
  } else {
    publicar({ somenteConferir: args[0] === "--check" }).then(() => {
      console.log(args.length ? "Frota aprovada." : "Deploy concluído. Uma máquina ativa e /health OK.");
    }).catch((erro) => {
      console.error("Verificação do deploy falhou. " + erro.message);
      process.exitCode = 1;
    });
  }
}

module.exports = { publicar };
