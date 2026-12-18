const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const dotenv = require("dotenv");
const { refDoProjeto, validarDestinoDescartavel } = require("./ambiente-descartavel");

const RAIZ = path.join(__dirname, "..");
const CHAVES_SUPABASE = ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
const VARIAVEIS_DO_SISTEMA = /^(path|pathext|systemroot|windir|home|userprofile|localappdata|tmp|temp|tmpdir)$/i;

function urlValida(valor) {
  try {
    return new URL(valor);
  } catch {
    return null;
  }
}

function refBanco(valor) {
  const url = urlValida(valor);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol)) return "";
  // O driver e o libpq podem aceitar um host ou usuário diferente pela query.
  const opcoesPermitidas = ["sslmode", "pgbouncer", "connect_timeout", "application_name"];
  if ([...url.searchParams.keys()].some((chave) => !opcoesPermitidas.includes(chave))) return "";
  const direto = url.hostname.match(/^db\.([a-z0-9]{20})\.supabase\.co$/);
  if (direto) return direto[1];
  if (!/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname)) return "";
  if (!/^postgres\.[a-z0-9]{20}$/.test(url.username)) return "";
  return refDoProjeto(valor);
}

function refAuth(valor) {
  const url = urlValida(valor);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port ||
      url.pathname !== "/" || url.search || url.hash) return "";
  return url.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/)?.[1] || "";
}

function ambientePainel(teste, producao, sistema = {}) {
  validarDestinoDescartavel({
    bancoDeTeste: teste.BANCO_DE_TESTE,
    databaseUrl: teste.DATABASE_URL,
    databaseUrlProducao: producao.DATABASE_URL,
  });
  const bancoTeste = refBanco(teste.DATABASE_URL);
  const authTeste = refAuth(teste.SUPABASE_URL);
  const bancoProducao = refBanco(producao.DATABASE_URL);
  const authProducao = refAuth(producao.SUPABASE_URL);
  if (!bancoProducao || !authProducao || bancoProducao !== authProducao) {
    throw new Error("Não foi possível identificar o projeto de produção pelo .env.");
  }
  if (!bancoTeste || bancoTeste !== authTeste) {
    throw new Error("Banco e Auth do .env.test devem apontar para o mesmo projeto Supabase.");
  }
  if (bancoTeste === bancoProducao) {
    throw new Error("O .env.test aponta para o projeto de produção.");
  }
  if (CHAVES_SUPABASE.some((chave) => !teste[chave])) {
    throw new Error("Preencha a configuração do Supabase em .env.test conforme o modelo.");
  }
  return {
    ...Object.fromEntries(Object.entries(sistema).filter(([chave]) => VARIAVEIS_DO_SISTEMA.test(chave))),
    ...Object.fromEntries(CHAVES_SUPABASE.map((chave) => [chave, teste[chave]])),
    NODE_ENV: "development",
    PAINEL_HOMOLOGACAO: "1",
    CONTAS_RECEBER_TENANTS: "*",
    DASHBOARD_LUCRATIVIDADE_TENANTS: "*",
  };
}

function lerConfiguracao(nome) {
  try {
    return dotenv.parse(fs.readFileSync(path.join(RAIZ, nome)));
  } catch {
    throw new Error("Não foi possível carregar " + nome + ".");
  }
}

function iniciarPainel() {
  const ambiente = ambientePainel(lerConfiguracao(".env.test"), lerConfiguracao(".env"), process.env);
  const diretorio = fs.mkdtempSync(path.join(os.tmpdir(), "nymbus-painel-dev-"));
  process.once("exit", () => {
    process.chdir(os.tmpdir());
    try { fs.rmdirSync(diretorio); } catch { /* preserva qualquer arquivo criado durante a sessão */ }
  });
  // Os módulos da aplicação ainda chamam dotenv.config(). A pasta vazia evita
  // que alguma configuração ausente seja completada com valores de produção.
  process.chdir(diretorio);
  for (const chave of Object.keys(process.env)) delete process.env[chave];
  Object.assign(process.env, ambiente);
  console.log("Painel de homologação. Banco e Auth descartáveis.");
  require("../src/servidor").iniciar(3001, "127.0.0.1");
}

if (require.main === module) {
  try {
    iniciarPainel();
  } catch (erro) {
    console.error("Painel de homologação não iniciado. " + erro.message);
    process.exitCode = 1;
  }
}

module.exports = { ambientePainel };
