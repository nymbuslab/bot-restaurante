// ============================================================
// EQUIPE — empresa descartável com papéis, pessoas e sessão prontos.
//
// O schema entra SÓ por aplicarMigracaoEquipe (D-39, D-46); nada de DDL aqui.
//
// A sessão é criada direto no banco, sem passar por POST /api/equipe/identificar
// (D-36): aquela rota tem limitador por IP, e uma bateria que identifica várias
// pessoas bateria no teto por motivo que não é o do teste. A rota é exercitada
// onde ela É o objeto do teste.
//
// PIN só como hash bcrypt (D-20). O PIN em texto fica no objeto devolvido para
// o teste usar, e nunca vai para log.
// ============================================================

require("./ambiente");

const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const db = require("../../../src/db");
const tenant = require("./tenant");
const { aplicarMigracaoEquipe } = require("./migracao-equipe");

// Nome do cookie da pessoa identificada (D-28). Se o servidor adotar outro nome
// na sprint 03, este apoio passa a ler o dele.
const COOKIE_EQUIPE = "equipe";

// Mesmo custo da tentativa anterior (RODADAS_PIN = 10, base/equipe-anterior-removida.md).
const RODADAS_PIN = 10;

// Teto da sessão da pessoa (D-03).
const HORAS_SESSAO = 12;

// Papéis padrão e permissões da tabela da D-25. Admin tem tudo (admin = true) e
// desconto livre (nulo); os outros seguem a coluna de desconto da D-08.
const PAPEIS_PADRAO = {
  Admin: { admin: true, desconto: null, permissoes: [] },
  Supervisor: {
    admin: false,
    desconto: 20,
    permissoes: [
      "dashboard.ver", "pedidos.ver", "pedidos.editar", "pedidos.cancelar", "pdv.operar", "mesas.operar",
      "caixa.ver", "caixa.receber", "caixa.abrir", "caixa.fechar", "caixa.sangria", "caixa.estornar",
      "caixa.assumir", "cardapio.editar", "estoque.ver", "estoque.movimentar", "clientes.ver", "clientes.editar",
      "receber.ver", "receber.receber", "receber.estornar", "receber.liberar_credito", "relatorios.ver",
    ],
  },
  Atendente: {
    admin: false,
    desconto: 5,
    permissoes: [
      "pedidos.ver", "pedidos.editar", "pdv.operar", "mesas.operar", "caixa.ver", "caixa.receber",
      "caixa.abrir", "caixa.fechar", "estoque.ver", "clientes.ver", "clientes.editar",
      "receber.ver", "receber.receber",
    ],
  },
  Garçom: { admin: false, desconto: 0, permissoes: ["pedidos.ver", "pdv.operar", "mesas.operar"] },
};

async function idDaEmpresa(slug) {
  const r = await db.query("select id from public.empresas where slug = $1", [slug]);
  if (!r.rows.length) throw new Error("empresa não encontrada: " + slug);
  return r.rows[0].id;
}

// Empresa descartável do tenant.js, com o id do banco junto (as tabelas da
// Equipe usam empresa_id uuid, não o slug).
async function criarEmpresa(rotulo = "equipe", opcoes = {}) {
  await aplicarMigracaoEquipe();
  const emp = await tenant.criarEmpresa(rotulo, opcoes);
  emp.empresaId = await idDaEmpresa(emp.slug);
  return emp;
}

// Liga a Equipe, cria os quatro papéis e as pessoas pedidas. `usuarios` aceita
// um objeto ou uma lista de { nome, pin, papel }. Devolve e grava em emp.equipe
// { papeis: { nome: { id } }, usuarios: { nome: { id, nome, pin, papel } } }.
async function prepararEquipe(emp, usuarios = [], { ligada = true } = {}) {
  await aplicarMigracaoEquipe();
  if (!emp.empresaId) emp.empresaId = await idDaEmpresa(emp.slug);
  const lista = Array.isArray(usuarios) ? usuarios : [usuarios];
  const hashes = await Promise.all(lista.map((u) => bcrypt.hash(String(u.pin), RODADAS_PIN)));

  const equipe = await db.comTransacao(async (client) => {
    await client.query("update public.empresas set equipe_ligada = $2 where id = $1", [emp.empresaId, ligada]);

    const papeis = {};
    for (const [nome, p] of Object.entries(PAPEIS_PADRAO)) {
      const r = await client.query(
        `insert into public.equipe_papeis (empresa_id, nome, admin, permissoes, desconto_max_pct)
         values ($1, $2, $3, $4, $5) returning id`,
        [emp.empresaId, nome, p.admin, p.permissoes, p.desconto]
      );
      papeis[nome] = { id: r.rows[0].id };
    }

    const pessoas = {};
    for (let i = 0; i < lista.length; i++) {
      const u = lista[i];
      if (!papeis[u.papel]) throw new Error("papel desconhecido no apoio: " + u.papel);
      const r = await client.query(
        `insert into public.equipe_usuarios (empresa_id, papel_id, nome, pin_hash)
         values ($1, $2, $3, $4) returning id`,
        [emp.empresaId, papeis[u.papel].id, u.nome, hashes[i]]
      );
      pessoas[u.nome] = { id: r.rows[0].id, nome: u.nome, pin: String(u.pin), papel: u.papel };
    }
    return { papeis, usuarios: pessoas };
  });

  emp.equipe = equipe;
  return equipe;
}

// Sessão da pessoa direto no banco (D-36). O token tem 32 bytes em base64url
// (43 caracteres) e só o SHA-256 dele fica gravado (D-28).
async function criarSessao(emp, usuarioId, { horas = HORAS_SESSAO } = {}) {
  const token = crypto.randomBytes(32).toString("base64url");
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  const r = await db.query(
    `insert into public.equipe_sessoes (empresa_id, usuario_id, token_hash, expira_em)
     values ($1, $2, $3, now() + make_interval(hours => $4)) returning id`,
    [emp.empresaId, usuarioId, hash, horas]
  );
  return { sessaoId: r.rows[0].id, token, cookie: { [COOKIE_EQUIPE]: token } };
}

// A exclusão da empresa leva papéis, pessoas e sessões pela cascata.
async function limparTudo() {
  await tenant.limparTudo();
}

module.exports = {
  COOKIE_EQUIPE,
  PAPEIS_PADRAO,
  criarEmpresa,
  prepararEquipe,
  criarSessao,
  limparTudo,
};
