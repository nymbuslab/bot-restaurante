// ============================================================
// CLIENTES + ENDERECOS - cadastro do cliente por empresa.
//
// Alimentado pelo checkout do cardapio web e pela venda de Entrega do PDV
// (best-effort: nunca bloqueia o pedido - se falhar, o pedido ja foi salvo). Tambem usado pelo painel admin
// para cadastro manual (etapa 1 clientes-contas-receber).
//
// Isolado por empresa_id (basename do `dir` = slug), igual a pedidos.js.
// PII -> coberto pelo fluxo LGPD (export/excluir/retencao).
// ============================================================

const path = require("path");
const db = require("./db");

const slugDe = (dir) => path.basename(dir);
const idCache = {}; // slug -> empresa_id (uuid)

const COLUNAS_CLIENTE = `
  id, empresa_id, telefone, chat_id, nome, tipo, apelido, documento, ie_rg, email,
  observacoes, cep, logradouro, numero, complemento, bairro, cidade, uf,
  permite_prazo, limite_credito, ao_estourar, vencimento_tipo, vencimento_valor,
  editado_painel_em, criado_em, atualizado_em
`;

async function empresaId(dir) {
  const slug = slugDe(dir);
  if (idCache[slug]) return idCache[slug];
  const r = await db.query("SELECT id FROM empresas WHERE slug = $1", [slug]);
  if (!r.rows[0]) throw new Error("Tenant nao encontrado: " + slug);
  idCache[slug] = r.rows[0].id;
  return idCache[slug];
}

function erroNegocio(codigo, mensagem) {
  const e = new Error(mensagem);
  e.codigo = codigo;
  return e;
}

function texto(v) {
  return String(v == null ? "" : v).trim();
}

function telefoneDigitos(v) {
  return texto(v).replace(/\D/g, "").slice(0, 11);
}

function documentoDigitos(v) {
  return texto(v).replace(/\D/g, "").slice(0, 14);
}

function normalizarClienteEntrada(dados = {}) {
  const tipo = texto(dados.tipo).toUpperCase() === "PJ" ? "PJ" : "PF";
  const limite = Number(String(dados.limite_credito ?? dados.limiteCredito ?? 0).replace(",", "."));
  const vencTipo = texto(dados.vencimento_tipo || dados.vencimentoTipo) === "dias_apos" ? "dias_apos" : "dia_fixo";
  const vencValorBruto = Number(dados.vencimento_valor ?? dados.vencimentoValor ?? (vencTipo === "dia_fixo" ? 10 : 30));
  const vencValor = Number.isFinite(vencValorBruto) ? Math.trunc(vencValorBruto) : (vencTipo === "dia_fixo" ? 10 : 30);
  return {
    tipo,
    nome: texto(dados.nome),
    apelido: texto(dados.apelido),
    telefone: telefoneDigitos(dados.telefone),
    documento: documentoDigitos(dados.documento),
    ie_rg: texto(dados.ie_rg || dados.ieRg).slice(0, 30),
    email: texto(dados.email).slice(0, 254),
    observacoes: texto(dados.observacoes).slice(0, 2000),
    cep: texto(dados.cep).replace(/\D/g, "").slice(0, 8),
    logradouro: texto(dados.logradouro).slice(0, 200),
    numero: texto(dados.numero).slice(0, 30),
    complemento: texto(dados.complemento).slice(0, 120),
    bairro: texto(dados.bairro).slice(0, 120),
    cidade: texto(dados.cidade).slice(0, 120),
    uf: texto(dados.uf).toUpperCase().slice(0, 2),
    permite_prazo: !!dados.permite_prazo || !!dados.permitePrazo,
    limite_credito: Number.isFinite(limite) && limite >= 0 ? Math.round(limite * 100) / 100 : 0,
    ao_estourar: texto(dados.ao_estourar || dados.aoEstourar) === "bloquear" ? "bloquear" : "avisar",
    vencimento_tipo: vencTipo,
    vencimento_valor: vencTipo === "dia_fixo"
      ? Math.min(31, Math.max(1, vencValor || 10))
      : Math.min(365, Math.max(1, vencValor || 30)),
  };
}

function mapCliente(row) {
  if (!row) return null;
  return {
    id: row.id,
    telefone: row.telefone || "",
    chatId: row.chat_id || "",
    nome: row.nome || "",
    tipo: row.tipo || "PF",
    apelido: row.apelido || "",
    documento: row.documento || "",
    ieRg: row.ie_rg || "",
    email: row.email || "",
    observacoes: row.observacoes || "",
    cep: row.cep || "",
    logradouro: row.logradouro || "",
    numero: row.numero || "",
    complemento: row.complemento || "",
    bairro: row.bairro || "",
    cidade: row.cidade || "",
    uf: row.uf || "",
    permitePrazo: !!row.permite_prazo,
    limiteCredito: Number(row.limite_credito || 0),
    aoEstourar: row.ao_estourar || "avisar",
    vencimentoTipo: row.vencimento_tipo || "dia_fixo",
    vencimentoValor: Number(row.vencimento_valor || 10),
    editadoPainelEm: row.editado_painel_em ? new Date(row.editado_painel_em).toISOString() : null,
    criadoEm: row.criado_em ? new Date(row.criado_em).toISOString() : null,
    atualizadoEm: row.atualizado_em ? new Date(row.atualizado_em).toISOString() : null,
  };
}

function veioDoWhatsApp(row) {
  return !row.editado_painel_em;
}

// Upsert por (empresa, telefone). Usado pelo checkout/bot.
// Nao sobrescreve nome de cliente ja editado no painel (editado_painel_em != NULL).
async function upsertCliente(empId, { telefone, chatId, nome }) {
  const tel = telefoneDigitos(telefone);
  const chat = texto(chatId);
  const nom = texto(nome);
  const r = await db.query(
    `INSERT INTO clientes (empresa_id, telefone, chat_id, nome)
       VALUES ($1, $2, $3, $4)
     ON CONFLICT (empresa_id, telefone) WHERE telefone <> '' DO UPDATE
       SET nome = CASE
             WHEN clientes.editado_painel_em IS NOT NULL THEN clientes.nome
             WHEN EXCLUDED.nome <> '' THEN EXCLUDED.nome
             ELSE clientes.nome
           END,
           chat_id = CASE WHEN EXCLUDED.chat_id <> '' THEN EXCLUDED.chat_id ELSE clientes.chat_id END,
           atualizado_em = now()
     RETURNING id`,
    [empId, tel, chat, nom]
  );
  return r.rows[0].id;
}

async function salvarEndereco(empId, clienteId, e) {
  if (!e || (!e.logradouro && !e.cep)) return null;
  const cep = texto(e.cep).replace(/\D/g, "").slice(0, 8);
  const logradouro = texto(e.logradouro).slice(0, 200);
  const numero = texto(e.numero).slice(0, 30);
  const dup = await db.query(
    `SELECT id FROM enderecos
       WHERE cliente_id = $1 AND cep = $2 AND logradouro = $3 AND numero = $4
       LIMIT 1`,
    [clienteId, cep, logradouro, numero]
  );
  if (dup.rows[0]) return dup.rows[0].id;
  const r = await db.query(
    `INSERT INTO enderecos
       (cliente_id, empresa_id, cep, logradouro, numero, complemento, bairro, cidade, uf)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [clienteId, empId, cep, logradouro, numero,
     texto(e.complemento).slice(0, 120), texto(e.bairro).slice(0, 120),
     texto(e.cidade).slice(0, 120), texto(e.uf).toUpperCase().slice(0, 2)]
  );
  return r.rows[0].id;
}

async function registrarDoPedido(dir, { telefone, chatId, nome, tipoEntrega, endereco }) {
  const tel = telefoneDigitos(telefone);
  if (!tel) return null;
  const empId = await empresaId(dir);
  const clienteId = await upsertCliente(empId, { telefone: tel, chatId, nome });
  if (tipoEntrega === "Entrega" && endereco) {
    await salvarEndereco(empId, clienteId, endereco);
  }
  return clienteId;
}

async function buscarCliente(dir, { chatId, telefone } = {}) {
  const chat = texto(chatId);
  const tel = telefoneDigitos(telefone);
  if (!chat && !tel) return null;
  try {
    const empId = await empresaId(dir);
    const r = await db.query(
      `SELECT nome, telefone, chat_id FROM clientes
         WHERE empresa_id = $1
           AND nome <> '' AND nome <> 'anonimizado'
           AND ( ($2 <> '' AND chat_id = $2) OR ($3 <> '' AND telefone = $3) )
         ORDER BY atualizado_em DESC
         LIMIT 1`,
      [empId, chat, tel]
    );
    return r.rows[0] ? { nome: r.rows[0].nome, telefone: r.rows[0].telefone, chatId: r.rows[0].chat_id } : null;
  } catch (e) {
    console.error("buscarCliente:", e.message);
    return null;
  }
}

// Ficha que o PDV usa para preencher a entrega: nome + endereço. O endereço vem
// do último salvo por pedido (`enderecos`); sem ele, do cadastro feito no painel.
// Pura (recebe a linha do SELECT de `buscarParaPdv`) para dar para testar sem banco.
function fichaPdv(row) {
  if (!row) return null;
  const campos = (p) => ({
    cep: texto(row[p + "cep"]), logradouro: texto(row[p + "logradouro"]), numero: texto(row[p + "numero"]),
    complemento: texto(row[p + "complemento"]), bairro: texto(row[p + "bairro"]),
    cidade: texto(row[p + "cidade"]), uf: texto(row[p + "uf"]).toUpperCase(),
  });
  const doPedido = campos("e_");
  const doCadastro = campos("");
  const endereco = doPedido.logradouro ? doPedido : (doCadastro.logradouro ? doCadastro : null);
  return { nome: texto(row.nome), telefone: texto(row.telefone), endereco };
}

async function buscarParaPdv(dir, telefone) {
  const tel = telefoneDigitos(telefone);
  if (tel.length < 10) return null;
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT c.nome, c.telefone, c.cep, c.logradouro, c.numero, c.complemento, c.bairro, c.cidade, c.uf,
            e.cep AS e_cep, e.logradouro AS e_logradouro, e.numero AS e_numero,
            e.complemento AS e_complemento, e.bairro AS e_bairro, e.cidade AS e_cidade, e.uf AS e_uf
       FROM clientes c
       LEFT JOIN LATERAL (
         SELECT cep, logradouro, numero, complemento, bairro, cidade, uf
           FROM enderecos
          WHERE cliente_id = c.id AND empresa_id = c.empresa_id
          ORDER BY criado_em DESC
          LIMIT 1
       ) e ON true
      WHERE c.empresa_id = $1 AND c.telefone = $2 AND c.nome <> 'anonimizado'
      LIMIT 1`,
    [empId, tel]
  );
  return fichaPdv(r.rows[0]);
}

function mapClienteLista(row) {
  const base = mapCliente(row);
  return {
    ...base,
    veioDoWhatsApp: veioDoWhatsApp(row),
  };
}

async function listar(dir, { busca = "", tipo = "", origem = "", page = 1, limit = 20 } = {}) {
  const empId = await empresaId(dir);
  const q = texto(busca);
  const tipoFiltro = texto(tipo).toUpperCase();
  const origemFiltro = texto(origem).toLowerCase();
  const lim = Math.min(100, Math.max(1, Number(limit) || 20));
  const pag = Math.max(1, Number(page) || 1);
  const offset = (pag - 1) * lim;
  const where = ["empresa_id = $1"];
  const params = [empId];

  if (tipoFiltro === "PF" || tipoFiltro === "PJ") {
    params.push(tipoFiltro);
    where.push(`tipo = $${params.length}`);
  }
  if (origemFiltro === "whatsapp") where.push("editado_painel_em IS NULL");
  if (origemFiltro === "painel") where.push("editado_painel_em IS NOT NULL");
  if (q) {
    const dig = q.replace(/\D/g, "");
    params.push(`%${q}%`);
    const iq = `$${params.length}`;
    if (dig) {
      params.push(`%${dig}%`);
      const dq = `$${params.length}`;
      where.push(`(nome ILIKE ${iq} OR apelido ILIKE ${iq} OR email ILIKE ${iq} OR telefone ILIKE ${dq} OR documento ILIKE ${dq})`);
    } else {
      where.push(`(nome ILIKE ${iq} OR apelido ILIKE ${iq} OR email ILIKE ${iq})`);
    }
  }

  const whereSql = where.join(" AND ");
  const count = await db.query(`SELECT COUNT(*)::int AS total FROM clientes WHERE ${whereSql}`, params);
  const total = count.rows[0] ? count.rows[0].total : 0;
  const dataParams = params.concat([lim, offset]);
  const r = await db.query(
    `SELECT ${COLUNAS_CLIENTE}
       FROM clientes
      WHERE ${whereSql}
      ORDER BY atualizado_em DESC, criado_em DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    dataParams
  );
  return { itens: r.rows.map(mapClienteLista), total, page: pag, limit: lim };
}

// clientes.id é uuid: valida o formato antes de ir ao banco (id inválido = não encontrado, nunca 500)
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idCliente(id) {
  const v = String(id ?? "").trim();
  return UUID_RE.test(v) ? v : null;
}

async function obter(dir, id) {
  const empId = await empresaId(dir);
  const clienteId = idCliente(id);
  if (!clienteId) return null;
  const r = await db.query(`SELECT ${COLUNAS_CLIENTE} FROM clientes WHERE empresa_id = $1 AND id = $2::uuid`, [empId, clienteId]);
  return r.rows[0] ? mapClienteLista(r.rows[0]) : null;
}

async function garantirUnicidade(empId, { telefone, documento }, ignoreId = null) {
  const idIgnorar = idCliente(ignoreId);
  if (telefone) {
    const r = await db.query(
      `SELECT id FROM clientes WHERE empresa_id = $1 AND telefone = $2 AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1`,
      [empId, telefone, idIgnorar]
    );
    if (r.rows[0]) throw erroNegocio("telefone_duplicado", "Já existe um cliente com esse telefone.");
  }
  if (documento) {
    const r = await db.query(
      `SELECT id FROM clientes WHERE empresa_id = $1 AND documento = $2 AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1`,
      [empId, documento, idIgnorar]
    );
    if (r.rows[0]) throw erroNegocio("documento_duplicado", "Já existe um cliente com esse CPF/CNPJ.");
  }
}

async function criar(dir, dados) {
  const empId = await empresaId(dir);
  const c = normalizarClienteEntrada(dados);
  await garantirUnicidade(empId, c);
  const r = await db.query(
    `INSERT INTO clientes (
       empresa_id, telefone, nome, tipo, apelido, documento, ie_rg, email, observacoes,
       cep, logradouro, numero, complemento, bairro, cidade, uf,
       permite_prazo, limite_credito, ao_estourar, vencimento_tipo, vencimento_valor,
       editado_painel_em, atualizado_em
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,
       $10,$11,$12,$13,$14,$15,$16,
       $17,$18,$19,$20,$21,
       now(), now()
     )
     RETURNING ${COLUNAS_CLIENTE}`,
    [empId, c.telefone, c.nome, c.tipo, c.apelido, c.documento, c.ie_rg, c.email, c.observacoes,
     c.cep, c.logradouro, c.numero, c.complemento, c.bairro, c.cidade, c.uf,
     c.permite_prazo, c.limite_credito, c.ao_estourar, c.vencimento_tipo, c.vencimento_valor]
  );
  return mapClienteLista(r.rows[0]);
}

async function atualizar(dir, id, dados) {
  const empId = await empresaId(dir);
  const clienteId = idCliente(id);
  if (!clienteId) throw erroNegocio("nao_encontrado", "Cliente não encontrado.");
  const atual = await db.query(`SELECT id FROM clientes WHERE empresa_id = $1 AND id = $2::uuid`, [empId, clienteId]);
  if (!atual.rows[0]) throw erroNegocio("nao_encontrado", "Cliente não encontrado.");
  const c = normalizarClienteEntrada(dados);
  await garantirUnicidade(empId, c, clienteId);
  const r = await db.query(
    `UPDATE clientes SET
       telefone = $3, nome = $4, tipo = $5, apelido = $6, documento = $7, ie_rg = $8, email = $9, observacoes = $10,
       cep = $11, logradouro = $12, numero = $13, complemento = $14, bairro = $15, cidade = $16, uf = $17,
       permite_prazo = $18, limite_credito = $19, ao_estourar = $20, vencimento_tipo = $21, vencimento_valor = $22,
       editado_painel_em = now(), atualizado_em = now()
     WHERE empresa_id = $1 AND id = $2::uuid
     RETURNING ${COLUNAS_CLIENTE}`,
    [empId, clienteId, c.telefone, c.nome, c.tipo, c.apelido, c.documento, c.ie_rg, c.email, c.observacoes,
     c.cep, c.logradouro, c.numero, c.complemento, c.bairro, c.cidade, c.uf,
     c.permite_prazo, c.limite_credito, c.ao_estourar, c.vencimento_tipo, c.vencimento_valor]
  );
  return mapClienteLista(r.rows[0]);
}

async function excluir(dir, id) {
  const empId = await empresaId(dir);
  const clienteId = idCliente(id);
  if (!clienteId) throw erroNegocio("nao_encontrado", "Cliente não encontrado.");
  let r;
  try {
    r = await db.query("DELETE FROM clientes WHERE empresa_id = $1 AND id = $2::uuid RETURNING id", [empId, clienteId]);
  } catch (e) {
    if (e.code === "23503" && /^receber_/.test(e.constraint || "")) {
      throw erroNegocio("tem_contas", "Este cliente tem histórico em Contas a Receber e não pode ser excluído pelo cadastro.");
    }
    throw e;
  }
  if (!r.rows[0]) throw erroNegocio("nao_encontrado", "Cliente não encontrado.");
  return { ok: true };
}

async function exportar(dir) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT ${COLUNAS_CLIENTE},
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                       'cep', e.cep, 'logradouro', e.logradouro, 'numero', e.numero,
                       'complemento', e.complemento, 'bairro', e.bairro,
                       'cidade', e.cidade, 'uf', e.uf, 'apelido', e.apelido
                     ) ORDER BY e.criado_em)
              FROM enderecos e WHERE e.cliente_id = c.id
            ), '[]'::jsonb) AS enderecos
       FROM clientes c
      WHERE c.empresa_id = $1
      ORDER BY c.criado_em`,
    [empId]
  );
  return r.rows.map((x) => ({
    nome: x.nome || "",
    telefone: x.telefone || "",
    tipo: x.tipo || "PF",
    apelido: x.apelido || "",
    documento: x.documento || "",
    ieRg: x.ie_rg || "",
    email: x.email || "",
    observacoes: x.observacoes || "",
    cep: x.cep || "",
    logradouro: x.logradouro || "",
    numero: x.numero || "",
    complemento: x.complemento || "",
    bairro: x.bairro || "",
    cidade: x.cidade || "",
    uf: x.uf || "",
    permitePrazo: !!x.permite_prazo,
    limiteCredito: Number(x.limite_credito || 0),
    aoEstourar: x.ao_estourar || "avisar",
    vencimentoTipo: x.vencimento_tipo || "dia_fixo",
    vencimentoValor: Number(x.vencimento_valor || 10),
    editadoPainelEm: x.editado_painel_em ? new Date(x.editado_painel_em).toISOString() : null,
    criadoEm: x.criado_em ? new Date(x.criado_em).toISOString() : null,
    atualizadoEm: x.atualizado_em ? new Date(x.atualizado_em).toISOString() : null,
    enderecos: x.enderecos || [],
  }));
}

// Retencao LGPD: remove clientes automaticos inativos ha mais de `meses`.
// Nao apaga cadastro feito/editado no painel (editado_painel_em IS NOT NULL).
async function removerInativos(meses = 12) {
  const r = await db.query(
    `DELETE FROM clientes c
      WHERE editado_painel_em IS NULL
        AND atualizado_em < now() - make_interval(months => $1)
        AND NOT EXISTS (SELECT 1 FROM receber_titulos t WHERE t.empresa_id = c.empresa_id AND t.cliente_id = c.id)`,
    [meses]
  );
  return r.rowCount;
}

function esquecer(slug) { delete idCache[slug]; }

module.exports = {
  registrarDoPedido,
  buscarCliente,
  buscarParaPdv,
  fichaPdv,
  exportar,
  removerInativos,
  esquecer,
  listar,
  obter,
  criar,
  atualizar,
  excluir,
  normalizarClienteEntrada,
  _interno: { empresaId, garantirUnicidade, mapCliente },
};
