// ============================================================
// EQUIPE — domínio: papéis, pessoas, sessão da pessoa e ligar/desligar.
//
// Sem rota aqui; as rotas chegam na sprint 03. Tudo é preso à empresa pelo
// empresa_id (uuid) em todo where, então uma empresa nunca lê nem altera linha
// de outra. Desenho em docs/equipe.md e docs/sprintx/features/equipe/.
//
// PIN só como hash bcrypt (D-20) e nunca em log nem em resposta. O token da
// sessão só existe no banco como SHA-256 (D-28).
//
// Erros de regra saem com `status` (400, 404, 409), como no contas-receber.js.
// ============================================================

const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const db = require("./db");
const P = require("../public/equipe-permissoes");
const PIN = require("./equipe-pin");
const auditoria = require("./auditoria-operacional");
const autorizacao = require("./autorizacao");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function erro(mensagem, status = 400) {
  return Object.assign(new Error(mensagem), { status });
}

function empresaValida(empresaId) {
  if (typeof empresaId !== "string" || !UUID.test(empresaId)) throw erro("Empresa inválida.");
  return empresaId;
}

// Id que não é uuid não existe nesta empresa: 404, sem ir ao banco.
function idValido(id, mensagem) {
  if (typeof id !== "string" || !UUID.test(id)) throw erro(mensagem, 404);
  return id;
}

function mapPapel(r) {
  return {
    id: r.id,
    nome: r.nome,
    admin: r.admin === true,
    permissoes: r.permissoes || [],
    descontoMaxPct: r.desconto_max_pct === null || r.desconto_max_pct === undefined ? null : Number(r.desconto_max_pct),
  };
}

// ------------------------------------------------------------
// Papéis
// ------------------------------------------------------------

// Os 4 papéis padrão (D-25). Idempotente pelo índice único (empresa, nome).
async function semearPapeis(empresaId, executor = db) {
  empresaValida(empresaId);
  for (const [nome, p] of Object.entries(P.PADRAO)) {
    await executor.query(
      `insert into public.equipe_papeis (empresa_id, nome, admin, permissoes, desconto_max_pct)
       values ($1, $2, $3, $4, $5)
       on conflict (empresa_id, lower(nome)) do nothing`,
      [empresaId, nome, p.admin, p.permissoes, p.desconto]
    );
  }
}

async function listarPapeis(empresaId, executor = db) {
  empresaValida(empresaId);
  const r = await executor.query(
    `select id, nome, admin, permissoes, desconto_max_pct
       from public.equipe_papeis
      where empresa_id = $1
      order by admin desc, desconto_max_pct desc nulls first, lower(nome)`,
    [empresaId]
  );
  return r.rows.map(mapPapel);
}

const NOME_MAX = 40;

// Nome de papel ou de pessoa: espaços colapsados, de 1 a 40 letras.
function nomeValido(nome, rotulo) {
  const n = typeof nome === "string" ? nome.trim().replace(/\s+/g, " ") : "";
  if (!n) throw erro("Informe o nome" + rotulo + ".");
  if (n.length > NOME_MAX) throw erro("Use até " + NOME_MAX + " letras no nome" + rotulo + ".");
  return n;
}

// Desconto máximo do papel: nulo = livre, ou número de 0 a 100 (D-08).
function descontoValido(v) {
  if (v === null) return null;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 100) throw erro("O desconto máximo vai de 0 a 100%.");
  return Math.round(n * 100) / 100;
}

// Violação do índice único (empresa, lower(nome)) vira 409 com a frase certa.
function nomeRepetido(e, mensagem) {
  if (e && e.code === "23505") return erro(mensagem, 409);
  return e;
}

async function papelDaEmpresa(executor, empresaId, papelId) {
  const r = await executor.query(
    `select id, nome, admin, permissoes, desconto_max_pct
       from public.equipe_papeis
      where empresa_id = $1 and id = $2`,
    [empresaId, idValido(papelId, "Papel não encontrado.")]
  );
  if (!r.rows.length) throw erro("Papel não encontrado.", 404);
  return r.rows[0];
}

// Papel novo nunca é Admin: o Admin nasce só na semeadura.
async function criarPapel(empresaId, dados = {}, executor = db) {
  empresaValida(empresaId);
  const nome = nomeValido(dados.nome, " do papel");
  const permissoes = P.normalizarPermissoes(dados.permissoes);
  const desconto = descontoValido(dados.descontoMaxPct === undefined ? null : dados.descontoMaxPct);
  try {
    const r = await executor.query(
      `insert into public.equipe_papeis (empresa_id, nome, permissoes, desconto_max_pct)
       values ($1, $2, $3, $4)
       returning id, nome, admin, permissoes, desconto_max_pct`,
      [empresaId, nome, permissoes, desconto]
    );
    return mapPapel(r.rows[0]);
  } catch (e) {
    throw nomeRepetido(e, "Já tem um papel com esse nome.");
  }
}

// O Admin tem tudo e desconto livre: só o nome dele muda.
async function editarPapel(empresaId, papelId, dados = {}, executor = db) {
  empresaValida(empresaId);
  const atual = await papelDaEmpresa(executor, empresaId, papelId);
  const mudaPermissoes = dados.permissoes !== undefined;
  const mudaDesconto = dados.descontoMaxPct !== undefined;
  if (atual.admin && (mudaPermissoes || mudaDesconto)) {
    throw erro("O Admin tem todas as permissões e desconto livre.");
  }
  const nome = dados.nome !== undefined ? nomeValido(dados.nome, " do papel") : atual.nome;
  const permissoes = mudaPermissoes ? P.normalizarPermissoes(dados.permissoes) : atual.permissoes;
  const desconto = mudaDesconto ? descontoValido(dados.descontoMaxPct) : atual.desconto_max_pct;
  try {
    const r = await executor.query(
      `update public.equipe_papeis
          set nome = $3, permissoes = $4, desconto_max_pct = $5
        where id = $2 and empresa_id = $1
        returning id, nome, admin, permissoes, desconto_max_pct`,
      [empresaId, atual.id, nome, permissoes, desconto]
    );
    return mapPapel(r.rows[0]);
  } catch (e) {
    throw nomeRepetido(e, "Já tem um papel com esse nome.");
  }
}

async function excluirPapel(empresaId, papelId, executor = db) {
  empresaValida(empresaId);
  const atual = await papelDaEmpresa(executor, empresaId, papelId);
  if (atual.admin) throw erro("O papel Admin não pode ser excluído.");
  const uso = await executor.query(
    "select 1 from public.equipe_usuarios where empresa_id = $1 and papel_id = $2 limit 1",
    [empresaId, atual.id]
  );
  if (uso.rows.length) throw erro("Esse papel tem pessoas. Mude o papel delas antes de excluir.", 409);
  try {
    await executor.query("delete from public.equipe_papeis where id = $2 and empresa_id = $1", [empresaId, atual.id]);
  } catch (e) {
    // Pessoa criada entre a checagem e o delete: a FK restrict segura.
    if (e && e.code === "23503") throw erro("Esse papel tem pessoas. Mude o papel delas antes de excluir.", 409);
    throw e;
  }
}

// ------------------------------------------------------------
// Pessoas
// ------------------------------------------------------------

// Mesmo custo do apoio de teste e da tentativa anterior (base/equipe-anterior-removida.md).
const RODADAS_PIN = 10;

function pinValido(pin) {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw erro("O PIN tem 6 números.");
  return pin;
}

function mapUsuario(r) {
  return { id: r.id, nome: r.nome, papelId: r.papel_id, ativo: r.ativo === true };
}

// Serializa as escritas de pessoas da mesma empresa: a checagem de PIN único
// compara hashes um a um e não tem índice que a garanta.
async function travarPessoas(client, empresaId) {
  await client.query("select pg_advisory_xact_lock(hashtext('equipe_usuarios:' || $1))", [empresaId]);
}

// O PIN identifica a pessoa, então não pode repetir entre os ativos da loja.
async function pinEmUso(client, empresaId, pin, ignorarId = null) {
  const r = await client.query(
    `select pin_hash from public.equipe_usuarios
      where empresa_id = $1 and ativo and ($2::uuid is null or id <> $2::uuid)`,
    [empresaId, ignorarId]
  );
  for (const linha of r.rows) {
    if (await bcrypt.compare(pin, linha.pin_hash)) return true;
  }
  return false;
}

async function pessoaDaEmpresa(client, empresaId, usuarioId) {
  const r = await client.query(
    `select u.id, u.nome, u.papel_id, u.pin_hash, u.ativo, p.admin
       from public.equipe_usuarios u
       join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
      where u.empresa_id = $1 and u.id = $2
      for update of u`,
    [empresaId, usuarioId]
  );
  if (!r.rows.length) throw erro("Pessoa não encontrada.", 404);
  return r.rows[0];
}

const SEM_ADMIN = "A loja precisa de um Admin ativo.";

// Outro Admin ativo além desta pessoa? Sem ele a loja ficaria sem quem gerencia (D-11).
async function temOutroAdmin(client, empresaId, usuarioId) {
  const r = await client.query(
    `select count(*)::int as n
       from public.equipe_usuarios u
       join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
      where u.empresa_id = $1 and u.ativo and p.admin and u.id <> $2`,
    [empresaId, usuarioId]
  );
  return r.rows[0].n > 0;
}

// Histórico nas cinco origens que gravam quem fez ou quem autorizou (D-11, D-17, D-41).
async function temHistorico(client, empresaId, usuarioId) {
  const r = await client.query(
    `select
       exists (select 1 from public.pedidos where empresa_id = $1
                 and $2::uuid in (criado_por_id, cancelado_por_id, cancelamento_autorizado_por_id, desconto_autorizado_por_id))
       or exists (select 1 from public.caixa_movimentos where empresa_id = $1 and $2::uuid in (ator_id, autorizado_por_id))
       or exists (select 1 from public.caixas where empresa_id = $1 and $2::uuid in (aberto_por_id, fechado_por_id))
       or exists (select 1 from public.auditoria_operacional where empresa_id = $1 and ator_id = $2::text)
       or exists (select 1 from public.receber_eventos where empresa_id = $1 and $2::uuid in (ator_id, autorizado_por_id))
       as tem`,
    [empresaId, usuarioId]
  );
  return r.rows[0].tem === true;
}

const PIN_REPETIDO = "Esse PIN já é de outra pessoa da equipe. Escolha outro.";
const NOME_REPETIDO = "Já tem uma pessoa com esse nome na equipe.";

// Usa a transação de quem chama (ligar a Equipe cria o Admin junto) ou abre a sua.
function naTransacao(client, fn) {
  return client ? fn(client) : db.comTransacao(fn);
}

async function criarUsuario(empresaId, dados = {}, client = null) {
  empresaValida(empresaId);
  const nome = nomeValido(dados.nome, " da pessoa");
  const pin = pinValido(dados.pin);
  const papelId = idValido(dados.papelId, "Papel não encontrado.");
  return naTransacao(client, async (tx) => {
    await travarPessoas(tx, empresaId);
    const papel = await papelDaEmpresa(tx, empresaId, papelId);
    if (await pinEmUso(tx, empresaId, pin)) throw erro(PIN_REPETIDO, 409);
    const hash = await bcrypt.hash(pin, RODADAS_PIN);
    try {
      const r = await tx.query(
        `insert into public.equipe_usuarios (empresa_id, papel_id, nome, pin_hash)
         values ($1, $2, $3, $4)
         returning id, nome, papel_id, ativo`,
        [empresaId, papel.id, nome, hash]
      );
      return mapUsuario(r.rows[0]);
    } catch (e) {
      throw nomeRepetido(e, NOME_REPETIDO);
    }
  });
}

// PIN vazio ou ausente mantém o atual; preenchido troca o hash.
async function editarUsuario(empresaId, usuarioId, dados = {}, client = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  const nome = dados.nome !== undefined ? nomeValido(dados.nome, " da pessoa") : undefined;
  const trocaPin = dados.pin !== undefined && dados.pin !== "";
  const pin = trocaPin ? pinValido(dados.pin) : null;
  const papelId = dados.papelId !== undefined ? idValido(dados.papelId, "Papel não encontrado.") : undefined;
  return naTransacao(client, async (tx) => {
    await travarPessoas(tx, empresaId);
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    const papel = papelId !== undefined ? await papelDaEmpresa(tx, empresaId, papelId) : null;
    if (papel && !papel.admin && atual.admin && atual.ativo && !(await temOutroAdmin(tx, empresaId, atual.id))) {
      throw erro(SEM_ADMIN, 409);
    }
    if (trocaPin && atual.ativo && (await pinEmUso(tx, empresaId, pin, atual.id))) throw erro(PIN_REPETIDO, 409);
    const hash = trocaPin ? await bcrypt.hash(pin, RODADAS_PIN) : atual.pin_hash;
    try {
      const r = await tx.query(
        `update public.equipe_usuarios
            set nome = $3, papel_id = $4, pin_hash = $5, atualizado_em = now()
          where id = $2 and empresa_id = $1
          returning id, nome, papel_id, ativo`,
        [empresaId, atual.id, nome === undefined ? atual.nome : nome, papel ? papel.id : atual.papel_id, hash]
      );
      return mapUsuario(r.rows[0]);
    } catch (e) {
      throw nomeRepetido(e, NOME_REPETIDO);
    }
  });
}

// Desativar tira o acesso na hora (D-03): as sessões abertas da pessoa acabam.
async function desativarUsuario(empresaId, usuarioId, client = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  return naTransacao(client, async (tx) => {
    await travarPessoas(tx, empresaId);
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    if (atual.admin && atual.ativo && !(await temOutroAdmin(tx, empresaId, atual.id))) throw erro(SEM_ADMIN, 409);
    const r = await tx.query(
      `update public.equipe_usuarios set ativo = false, atualizado_em = now()
        where id = $2 and empresa_id = $1
        returning id, nome, papel_id, ativo`,
      [empresaId, atual.id]
    );
    await tx.query(
      `update public.equipe_sessoes set encerrada_em = now()
        where empresa_id = $1 and usuario_id = $2 and encerrada_em is null`,
      [empresaId, atual.id]
    );
    return mapUsuario(r.rows[0]);
  });
}

// Lista do modal de identificação (D-16): só os ativos, com o aviso de bloqueio.
// Nada de PIN nem de hash aqui.
// Com `acao`, a lista do modal de autorização traz só quem pode liberar aquela
// ação, pela mesma régua do autorizar (P-04). O servidor continua conferindo no
// autorizar: o filtro só evita oferecer quem seria recusado.
async function listarPessoas(empresaId, { acao, pct } = {}) {
  empresaValida(empresaId);
  if (acao !== undefined && !Object.prototype.hasOwnProperty.call(autorizacao.ACOES, acao)) {
    throw erro("Ação desconhecida.", 400);
  }
  const r = await db.query(
    `select u.id, u.nome, coalesce(u.bloqueado_ate > now(), false) as bloqueado,
            p.admin, p.permissoes, p.desconto_max_pct
       from public.equipe_usuarios u
       join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
      where u.empresa_id = $1 and u.ativo
      order by lower(u.nome)`,
    [empresaId]
  );
  const linhas = acao === undefined ? r.rows : r.rows.filter((p) => {
    const admin = p.admin === true;
    const quem = {
      admin,
      permissoes: admin ? P.CATALOGO.slice() : P.normalizarPermissoes(p.permissoes),
      descontoMaxPct: admin || p.desconto_max_pct === null ? null : Number(p.desconto_max_pct),
    };
    return autorizacao.podeAutorizar(acao, quem, { pct });
  });
  return linhas.map((p) => ({ id: p.id, nome: p.nome, bloqueado: p.bloqueado === true }));
}

// Lista da tela de Equipe: ativos e inativos, com bloqueio e histórico, que
// decide entre Excluir e Desativar (D-11). Nada de PIN nem de hash.
async function listarUsuarios(empresaId) {
  empresaValida(empresaId);
  const r = await db.query(
    `select id, nome, papel_id, ativo, coalesce(bloqueado_ate > now(), false) as bloqueado
       from public.equipe_usuarios
      where empresa_id = $1
      order by ativo desc, lower(nome)`,
    [empresaId]
  );
  const lista = [];
  for (const u of r.rows) {
    lista.push(Object.assign(mapUsuario(u), { bloqueado: u.bloqueado === true, temHistorico: await temHistorico(db, empresaId, u.id) }));
  }
  return lista;
}

// Reativar não confere PIN repetido: só o hash existe. A identificação escolhe
// a pessoa pelo nome antes do PIN (D-16), então um PIN igual não confunde quem é.
async function ativarUsuario(empresaId, usuarioId, client = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  return naTransacao(client, async (tx) => {
    await travarPessoas(tx, empresaId);
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    const r = await tx.query(
      `update public.equipe_usuarios set ativo = true, tentativas_pin = 0, bloqueado_ate = null, atualizado_em = now()
        where id = $2 and empresa_id = $1
        returning id, nome, papel_id, ativo`,
      [empresaId, atual.id]
    );
    return mapUsuario(r.rows[0]);
  });
}

// Só quem nunca fez nada é apagado; quem tem histórico é desativado (D-11).
async function excluirUsuario(empresaId, usuarioId, client = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  return naTransacao(client, async (tx) => {
    await travarPessoas(tx, empresaId);
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    if (atual.admin && atual.ativo && !(await temOutroAdmin(tx, empresaId, atual.id))) throw erro(SEM_ADMIN, 409);
    if (await temHistorico(tx, empresaId, atual.id)) {
      throw erro("Essa pessoa tem histórico na loja. Desative em vez de excluir.", 409);
    }
    await tx.query("delete from public.equipe_usuarios where id = $2 and empresa_id = $1", [empresaId, atual.id]);
  });
}

// ------------------------------------------------------------
// Sessão da pessoa identificada (D-03, D-28)
// ------------------------------------------------------------

// Teto da sessão, aplicado no servidor (D-03).
const HORAS_SESSAO = 12;

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// A tentativa errada vai para a auditoria como evento do sistema, com a pessoa
// em funcionarioId: quem digitou não é necessariamente ela, e gravar o id como
// ator daria "histórico" a quem só teve o nome escolhido (D-11).
async function auditarPin(tx, empresaId, usuarioId, evento, tentativas) {
  await auditoria.registrar(tx, {
    empresaId,
    ator: { tipo: "sistema" },
    evento,
    detalhe: { funcionarioId: usuarioId, tentativas },
  });
}

// Confere o PIN de uma pessoa ativa dentro da transação de quem chama, contando
// a tentativa, o bloqueio e a auditoria do erro (D-01, D-14). Devolve:
//   { ok: true, pessoa: { id, nome } }
//   { ok: false, bloqueado: false, tentativas }       PIN errado
//   { ok: false, bloqueado: true, bloqueadoAte }      bloqueio vigente ou recém-aplicado
async function conferirPin(tx, empresaId, usuarioId, pin) {
  const r = await tx.query(
    `select u.id, u.nome, u.pin_hash, u.bloqueado_ate, now() as agora
       from public.equipe_usuarios u
      where u.empresa_id = $1 and u.id = $2 and u.ativo`,
    [empresaId, usuarioId]
  );
  if (!r.rows.length) throw erro("Pessoa não encontrada.", 404);
  const pessoa = r.rows[0];
  const ate = pessoa.bloqueado_ate ? new Date(pessoa.bloqueado_ate) : null;
  const bloqueadoAgora = ate && ate.getTime() > new Date(pessoa.agora).getTime();
  const acertou = bloqueadoAgora ? false : await bcrypt.compare(pin, pessoa.pin_hash);

  const res = await PIN.registrarTentativa(tx, empresaId, pessoa.id, acertou);
  if (!res) throw erro("Pessoa não encontrada.", 404);
  if (res.bloqueado) return { ok: false, bloqueado: true, bloqueadoAte: res.bloqueadoAte };

  if (!acertou) {
    await auditarPin(tx, empresaId, pessoa.id, "pin_incorreto", res.tentativas);
    if (res.bloqueadoAte) {
      await auditarPin(tx, empresaId, pessoa.id, "pin_bloqueado", res.tentativas);
      return { ok: false, bloqueado: true, bloqueadoAte: res.bloqueadoAte };
    }
    return { ok: false, bloqueado: false, tentativas: res.tentativas };
  }
  return { ok: true, pessoa: { id: pessoa.id, nome: pessoa.nome } };
}

// Confere o PIN e abre a sessão. Devolve o resultado do conferirPin com, no
// acerto, { ok: true, token, usuario: { id, nome }, expiraEm }.
// O token só sai daqui; no banco fica o SHA-256 dele.
async function identificar(empresaId, usuarioId, pin) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  pinValido(pin);
  return db.comTransacao(async (tx) => {
    const c = await conferirPin(tx, empresaId, usuarioId, pin);
    if (!c.ok) return c;
    const token = crypto.randomBytes(32).toString("base64url");
    const s = await tx.query(
      `insert into public.equipe_sessoes (empresa_id, usuario_id, token_hash, expira_em)
       values ($1, $2, $3, now() + make_interval(hours => $4))
       returning criada_em, expira_em`,
      [empresaId, c.pessoa.id, hashToken(token), HORAS_SESSAO]
    );
    return { ok: true, token, usuario: c.pessoa, expiraEm: s.rows[0].expira_em };
  });
}

const NAO_AUTORIZA = "Essa pessoa não pode autorizar.";
const BLOQUEADO = "Usuário bloqueado por excesso de tentativas. Espere alguns minutos ou peça a um Admin para liberar.";

// Autorização na hora (D-10, D-26): confere o PIN de quem autoriza, com as
// mesmas tentativas do identificar, e se ele pode liberar a ação (ver
// src/autorizacao.js). Não abre sessão. Devolve { id, nome } ou lança:
//   401 com e.tentativas   PIN errado
//   423 com e.bloqueadoAte bloqueado
//   403                    a pessoa não tem a permissão (ou o desconto) da ação
// A tentativa grava na transação daqui, mesmo quando a ação de quem chama falhar.
async function autorizar(empresaId, { usuarioId, pin, acao, contexto } = {}) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  pinValido(pin);
  const r = await db.comTransacao(async (tx) => {
    const c = await conferirPin(tx, empresaId, usuarioId, pin);
    if (!c.ok) return c;
    const p = await tx.query(
      `select p.admin, p.permissoes, p.desconto_max_pct
         from public.equipe_usuarios u
         join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
        where u.empresa_id = $1 and u.id = $2`,
      [empresaId, c.pessoa.id]
    );
    const papel = p.rows[0];
    const admin = papel.admin === true;
    const quem = {
      admin,
      permissoes: admin ? P.CATALOGO.slice() : P.normalizarPermissoes(papel.permissoes),
      descontoMaxPct: admin || papel.desconto_max_pct === null ? null : Number(papel.desconto_max_pct),
    };
    if (!autorizacao.podeAutorizar(acao, quem, contexto)) return { ok: false, negado: true };
    return { ok: true, pessoa: c.pessoa };
  });
  if (r.ok) return r.pessoa;
  if (r.negado) throw erro(NAO_AUTORIZA, 403);
  if (r.bloqueado) throw Object.assign(erro(BLOQUEADO, 423), { bloqueadoAte: r.bloqueadoAte });
  throw Object.assign(erro("PIN incorreto. Confira e tente de novo.", 401), { tentativas: r.tentativas });
}

// Valida a sessão a cada uso (D-03): encerrada, vencida ou de pessoa desativada
// não vale, e papel e permissões vêm do banco agora, não de quando ela nasceu.
// Devolve null ou { sessaoId, usuario, papel, admin, permissoes, descontoMaxPct }.
async function resolverSessao(empresaId, token) {
  if (typeof empresaId !== "string" || !UUID.test(empresaId)) return null;
  if (typeof token !== "string" || !token) return null;
  const r = await db.query(
    `select s.id as sessao_id, s.expira_em, s.encerrada_em, now() as agora,
            u.id as usuario_id, u.nome, u.ativo,
            p.id as papel_id, p.nome as papel_nome, p.admin, p.permissoes, p.desconto_max_pct
       from public.equipe_sessoes s
       join public.equipe_usuarios u on u.id = s.usuario_id and u.empresa_id = s.empresa_id
       join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
      where s.empresa_id = $1 and s.token_hash = $2`,
    [empresaId, hashToken(token)]
  );
  const s = r.rows[0];
  if (!s || s.encerrada_em || s.ativo !== true) return null;
  if (new Date(s.expira_em).getTime() <= new Date(s.agora).getTime()) return null;
  const admin = s.admin === true;
  return {
    sessaoId: s.sessao_id,
    usuario: { id: s.usuario_id, nome: s.nome },
    papel: { id: s.papel_id, nome: s.papel_nome },
    admin,
    permissoes: admin ? P.CATALOGO.slice() : P.normalizarPermissoes(s.permissoes),
    descontoMaxPct: admin || s.desconto_max_pct === null ? null : Number(s.desconto_max_pct),
  };
}

// Sair e Trocar usuário (D-33). Devolve true se havia sessão aberta.
async function encerrarSessao(empresaId, token) {
  if (typeof empresaId !== "string" || !UUID.test(empresaId)) return false;
  if (typeof token !== "string" || !token) return false;
  const r = await db.query(
    `update public.equipe_sessoes set encerrada_em = now()
      where empresa_id = $1 and token_hash = $2 and encerrada_em is null`,
    [empresaId, hashToken(token)]
  );
  return r.rowCount > 0;
}

// ------------------------------------------------------------
// Ligar, desligar e desbloquear (D-02, D-12, D-35, D-40)
// ------------------------------------------------------------

async function temAdminAtivo(client, empresaId) {
  const r = await client.query(
    `select count(*)::int as n
       from public.equipe_usuarios u
       join public.equipe_papeis p on p.id = u.papel_id and p.empresa_id = u.empresa_id
      where u.empresa_id = $1 and u.ativo and p.admin`,
    [empresaId]
  );
  return r.rows[0].n > 0;
}

// A primeira ligação semeia os papéis e cria o Admin com nome e PIN (D-02).
// Religar com Admin ativo não cria outro nem pede PIN (D-40): pessoas, papéis e
// histórico voltam como estavam (D-12). Em toda ligação, as sessões de pessoa
// que estavam abertas acabam, e cada aparelho pede identificação de novo (D-35).
// Devolve { ligada: true, adminCriado }.
async function ligar(empresaId, dados = {}) {
  empresaValida(empresaId);
  return db.comTransacao(async (tx) => {
    await semearPapeis(empresaId, tx);
    await travarPessoas(tx, empresaId);
    let adminCriado = false;
    if (!(await temAdminAtivo(tx, empresaId))) {
      const nome = nomeValido(dados.nome, " do Admin");
      const pin = pinValido(dados.pin);
      const papel = await tx.query(
        "select id from public.equipe_papeis where empresa_id = $1 and admin order by criado_em, id limit 1",
        [empresaId]
      );
      await criarUsuario(empresaId, { nome, pin, papelId: papel.rows[0].id }, tx);
      adminCriado = true;
    }
    await tx.query(
      "update public.equipe_sessoes set encerrada_em = now() where empresa_id = $1 and encerrada_em is null",
      [empresaId]
    );
    const r = await tx.query("update public.empresas set equipe_ligada = true where id = $1", [empresaId]);
    if (!r.rowCount) throw erro("Empresa não encontrada.", 404);
    return { ligada: true, adminCriado };
  });
}

// Desligar volta ao comportamento de antes e guarda tudo para religar (D-12).
async function desligar(empresaId) {
  empresaValida(empresaId);
  const r = await db.query("update public.empresas set equipe_ligada = false where id = $1", [empresaId]);
  if (!r.rowCount) throw erro("Empresa não encontrada.", 404);
  return { ligada: false };
}

// Esqueci meu PIN (D-37): só para um Admin ativo. Quem chama já conferiu a
// senha do e-mail do dono. O bloqueio cai junto, e a troca fica na auditoria
// na mesma transação (D-14).
async function redefinirPinAdmin(empresaId, usuarioId, novoPin, ator = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  const pin = pinValido(novoPin);
  return db.comTransacao(async (tx) => {
    await travarPessoas(tx, empresaId);
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    if (!atual.admin || !atual.ativo) throw erro("Escolha uma pessoa ativa com papel Admin.");
    if (await pinEmUso(tx, empresaId, pin, atual.id)) throw erro(PIN_REPETIDO, 409);
    const hash = await bcrypt.hash(pin, RODADAS_PIN);
    await tx.query(
      `update public.equipe_usuarios
          set pin_hash = $3, tentativas_pin = 0, bloqueado_ate = null, atualizado_em = now()
        where id = $2 and empresa_id = $1`,
      [empresaId, atual.id, hash]
    );
    await auditoria.registrar(tx, {
      empresaId,
      ator: ator || { tipo: "dono" },
      evento: "pin_redefinido",
      detalhe: { funcionarioId: atual.id },
    });
  });
}

// O Admin libera antes dos 5 minutos (D-01). Fica na auditoria com quem liberou.
async function desbloquear(empresaId, usuarioId, ator = null) {
  empresaValida(empresaId);
  idValido(usuarioId, "Pessoa não encontrada.");
  return db.comTransacao(async (tx) => {
    const atual = await pessoaDaEmpresa(tx, empresaId, usuarioId);
    await tx.query(
      `update public.equipe_usuarios set tentativas_pin = 0, bloqueado_ate = null, atualizado_em = now()
        where id = $2 and empresa_id = $1`,
      [empresaId, atual.id]
    );
    await auditoria.registrar(tx, {
      empresaId,
      ator: ator || { tipo: "dono" },
      evento: "pin_desbloqueado",
      detalhe: { funcionarioId: atual.id },
    });
  });
}

module.exports = {
  erro,
  HORAS_SESSAO,
  semearPapeis,
  listarPapeis,
  criarPapel,
  editarPapel,
  excluirPapel,
  criarUsuario,
  editarUsuario,
  desativarUsuario,
  ativarUsuario,
  excluirUsuario,
  listarPessoas,
  listarUsuarios,
  temHistorico,
  identificar,
  autorizar,
  resolverSessao,
  encerrarSessao,
  ligar,
  desligar,
  desbloquear,
  redefinirPinAdmin,
};
