// ============================================================
// SEMENTE DA HOMOLOGAÇÃO DA EQUIPE (T-05.00, D-34, D-42, D-43)
//
// Prepara, no banco DESCARTÁVEL do .env.test, a loja da conta PAINEL_LOJA_EMAIL
// para validar as telas da Equipe no `npm run dev`:
//   - Plano Completo (e acesso liberado, se ainda não estiver);
//   - os 4 papéis padrão;
//   - Dora Admin, Bruno Supervisor, Ana Atendente e Gil Garçom, com os PINs
//     EQUIPE_PIN_* do .env.test;
//   - Equipe ligada e caixa aberto.
//
// Rodar de novo não duplica papel, pessoa nem caixa: quem já existe é
// reativado e recebe o PIN do .env.test.
//
// Antes de qualquer escrita, três travas:
//   1. o .env.test não pode apontar para o projeto do .env (mesma regra do
//      painel de homologação, `ambientePainel`);
//   2. design/canvas/equipe/APROVADO.md precisa existir, com a data e os 5
//      identificadores de D-43 (portão da sprint 05);
//   3. PAINEL_LOJA_EMAIL e os quatro PINs precisam estar no .env.test.
//
// Imprime só e-mail e slug. PIN, senha e chave nunca saem daqui.
//
// Uso: node scripts/semear-homologacao-equipe.js
// ============================================================

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { ambientePainel } = require("./painel-dev");

const RAIZ = path.join(__dirname, "..");
const ARQUIVO_APROVADO = path.join(RAIZ, "design", "canvas", "equipe", "APROVADO.md");

const IDENTIFICADORES = ["identificacao", "rodape-menu", "autorizacao", "papeis-permissoes", "dias-vencido"];

const PESSOAS = [
  { nome: "Dora", papel: "Admin", chave: "EQUIPE_PIN_ADMIN" },
  { nome: "Bruno", papel: "Supervisor", chave: "EQUIPE_PIN_SUPERVISOR" },
  { nome: "Ana", papel: "Atendente", chave: "EQUIPE_PIN_ATENDENTE" },
  { nome: "Gil", papel: "Garçom", chave: "EQUIPE_PIN_GARCOM" },
];

const STATUS_LIBERADOS = ["trialing", "active", "cortesia"];

function conferirAprovado(texto) {
  if (typeof texto !== "string" || !texto.trim()) {
    throw new Error("design/canvas/equipe/APROVADO.md não existe. Sem a aprovação das pranchetas a sprint 05 não começa.");
  }
  if (!/\d{4}-\d{2}-\d{2}/.test(texto)) {
    throw new Error("APROVADO.md sem a data da aprovação do dono.");
  }
  const faltam = IDENTIFICADORES.filter((id) => !texto.includes("`" + id + "`"));
  if (faltam.length) throw new Error("APROVADO.md não lista: " + faltam.join(", ") + ".");
}

function lerPins(env) {
  const pins = {};
  for (const p of PESSOAS) {
    const valor = String(env[p.chave] || "").trim();
    if (!valor) throw new Error("Falta " + p.chave + " no .env.test.");
    if (!/^\d{6}$/.test(valor)) throw new Error(p.chave + " no .env.test precisa ter 6 dígitos.");
    pins[p.nome] = valor;
  }
  return pins;
}

// Travas na ordem: banco, aprovação, conta e PINs. Só depois delas `semear`
// recebe o ambiente; nada antes disso abre conexão.
async function executar({ teste, producao, aprovado, semear, sistema = {} }) {
  const ambiente = ambientePainel(teste, producao, sistema);
  conferirAprovado(aprovado);
  const email = String(teste.PAINEL_LOJA_EMAIL || "").trim().toLowerCase();
  if (!email) throw new Error("Falta PAINEL_LOJA_EMAIL no .env.test.");
  const pins = lerPins(teste);
  return semear({ ambiente, email, pins });
}

function resumo({ email, slug }) {
  return "Homologação da Equipe pronta. Conta: " + email + " | loja: " + slug;
}

// ------------------------------------------------------------
// Escrita no banco de teste
// ------------------------------------------------------------

async function semearNoBanco({ ambiente, email, pins }) {
  // Os módulos da aplicação chamam dotenv.config(): uma pasta vazia impede que
  // o .env de produção complete o ambiente (mesmo cuidado do painel-dev).
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "nymbus-semente-"));
  process.chdir(pasta);
  for (const chave of Object.keys(process.env)) delete process.env[chave];
  Object.assign(process.env, ambiente);

  const db = require("../src/db");
  const empresas = require("../src/empresas");
  const equipe = require("../src/equipe");
  const caixa = require("../src/caixa");

  try {
    const schema = await db.query("select to_regclass('public.equipe_usuarios') is not null as ok");
    if (!schema.rows[0].ok) {
      throw new Error("O banco de teste ainda não tem o schema da Equipe. Rode npm run test:integracao -- equipe-migracao.");
    }

    const emp = await db.query(
      "select id, slug, plano, assinatura_status from public.empresas where lower(email) = $1",
      [email]
    );
    if (!emp.rows.length) {
      throw new Error("Nenhuma loja com o e-mail de PAINEL_LOJA_EMAIL no banco de teste. Cadastre em /cadastro.html no npm run dev.");
    }
    const { id: empresaId, slug, assinatura_status: status } = emp.rows[0];

    const assinatura = { plano: "completo" };
    if (!STATUS_LIBERADOS.includes(status)) assinatura.status = "cortesia";
    await empresas.atualizarAssinatura(slug, assinatura);

    await equipe.semearPapeis(empresaId);
    const papeis = await equipe.listarPapeis(empresaId);
    const papelId = (nome) => {
      const p = papeis.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
      if (!p) throw new Error("Papel padrão ausente: " + nome);
      return p.id;
    };

    for (const p of PESSOAS) {
      const atual = await db.query(
        "select id, ativo from public.equipe_usuarios where empresa_id = $1 and lower(nome) = lower($2)",
        [empresaId, p.nome]
      );
      if (!atual.rows.length) {
        await equipe.criarUsuario(empresaId, { nome: p.nome, pin: pins[p.nome], papelId: papelId(p.papel) });
        continue;
      }
      const u = atual.rows[0];
      if (!u.ativo) await equipe.ativarUsuario(empresaId, u.id);
      await equipe.editarUsuario(empresaId, u.id, { papelId: papelId(p.papel), pin: pins[p.nome] });
    }

    await equipe.ligar(empresaId);

    const dir = empresas.tenantDir(slug);
    const aberto = await caixa.caixaAberto(dir);
    if (!aberto) {
      await caixa.abrirCaixa(dir, { fundoTroco: 0, operador: "Dora" });
    } else if (aberto.vencido) {
      console.log("Aviso: o caixa aberto é de um dia anterior. Feche e abra um novo no painel antes de vender.");
    }

    return { email, slug };
  } finally {
    await db.pool.end().catch(() => {});
  }
}

function lerEnv(nome) {
  const dotenv = require("dotenv");
  const caminho = path.join(RAIZ, nome);
  if (!fs.existsSync(caminho)) throw new Error("Não foi possível carregar " + nome + ".");
  return dotenv.parse(fs.readFileSync(caminho));
}

async function principal() {
  const aprovado = fs.existsSync(ARQUIVO_APROVADO) ? fs.readFileSync(ARQUIVO_APROVADO, "utf8") : null;
  const r = await executar({
    teste: lerEnv(".env.test"),
    producao: lerEnv(".env"),
    aprovado,
    semear: semearNoBanco,
    sistema: process.env,
  });
  console.log(resumo(r));
}

if (require.main === module) {
  principal().catch((erro) => {
    console.error("Semente não aplicada. " + erro.message);
    process.exitCode = 1;
  });
}

module.exports = { IDENTIFICADORES, PESSOAS, conferirAprovado, lerPins, executar, resumo };
