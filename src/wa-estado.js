// ============================================================
// WA-ESTADO — estado persistido da conexão do WhatsApp por empresa.
//
// O estado "ao vivo" (socket, QR) continua em memória no multi-bot. Aqui fica o
// que precisa sobreviver ao restart: desde quando caiu, por quê, se o dono já
// foi avisado e se o próprio dono pausou o bot. Colunas `whatsapp_*` da tabela
// `empresas` (migração 20261206180000_whatsapp_estado.sql).
//
// Processo único (ver CLAUDE.md): um cache em memória por slug evita ir ao banco
// a cada poll do painel. Toda escrita passa por aqui e atualiza o cache.
// ============================================================

const db = require("./db");

const MOTIVOS = ["sessao_encerrada", "conexao_substituida", "sessao_invalida", "reconexao_esgotada", "whatsapp_recusado"];

const cache = new Map(); // slug → estado

function iso(v) { return v ? new Date(v).toISOString() : null; }

function mapear(r) {
  if (!r) return null;
  return {
    status: r.whatsapp_status || null,
    motivo: r.whatsapp_motivo || null,
    desconectadoEm: iso(r.whatsapp_desconectado_em),
    conectadoEm: iso(r.whatsapp_conectado_em),
    avisoEm: iso(r.whatsapp_aviso_em),
  };
}

const COLUNAS = "whatsapp_status, whatsapp_motivo, whatsapp_desconectado_em, whatsapp_conectado_em, whatsapp_aviso_em";

function guardar(slug, row) {
  const e = mapear(row);
  if (e) cache.set(slug, e);
  return e;
}

async function ler(slug) {
  if (cache.has(slug)) return cache.get(slug);
  const r = await db.query(`SELECT ${COLUNAS} FROM empresas WHERE slug = $1`, [slug]);
  return guardar(slug, r.rows[0]);
}

// Conexão aberta: zera a queda e a trava do e-mail (a próxima queda avisa de novo).
async function marcarConectado(slug) {
  const r = await db.query(
    `UPDATE empresas
        SET whatsapp_status = 'conectado', whatsapp_motivo = NULL, whatsapp_desconectado_em = NULL,
            whatsapp_aviso_em = NULL, whatsapp_conectado_em = now()
      WHERE slug = $1 RETURNING ${COLUNAS}`,
    [slug]
  );
  return guardar(slug, r.rows[0]);
}

// O próprio dono pausou (botão Desconectar). Não é queda: sem aviso, e o boot não religa.
async function marcarPausado(slug) {
  const r = await db.query(
    `UPDATE empresas
        SET whatsapp_status = 'pausado', whatsapp_motivo = NULL, whatsapp_desconectado_em = NULL,
            whatsapp_aviso_em = NULL
      WHERE slug = $1 RETURNING ${COLUNAS}`,
    [slug]
  );
  return guardar(slug, r.rows[0]);
}

// O dono pediu para conectar: sai do "pausado" (para o boot voltar a religar).
async function retomar(slug) {
  const r = await db.query(
    `UPDATE empresas SET whatsapp_status = NULL
      WHERE slug = $1 AND whatsapp_status = 'pausado' RETURNING ${COLUNAS}`,
    [slug]
  );
  if (r.rows[0]) guardar(slug, r.rows[0]);
}

// Queda. O primeiro UPDATE só pega quem ainda não estava desconectado, então o
// "desde" é o início real da queda e `primeiraVez` sai verdadeiro uma vez só,
// mesmo com dois `close` em sequência ou um restart no meio. Numa queda que já
// estava aberta, só o motivo é atualizado (ex.: caiu por 440 e, no boot, tomou 401).
async function marcarDesconectado(slug, motivo) {
  if (!MOTIVOS.includes(motivo)) throw new Error("motivo inválido: " + motivo);
  const r = await db.query(
    `UPDATE empresas
        SET whatsapp_status = 'desconectado', whatsapp_motivo = $2, whatsapp_desconectado_em = now(),
            whatsapp_aviso_em = NULL
      WHERE slug = $1 AND whatsapp_status IS DISTINCT FROM 'desconectado'
      RETURNING ${COLUNAS}`,
    [slug, motivo]
  );
  if (r.rows[0]) return { primeiraVez: true, estado: guardar(slug, r.rows[0]) };
  const r2 = await db.query(
    `UPDATE empresas SET whatsapp_motivo = $2 WHERE slug = $1 RETURNING ${COLUNAS}`,
    [slug, motivo]
  );
  return { primeiraVez: false, estado: guardar(slug, r2.rows[0]) };
}

// Trava do "um e-mail por queda": devolve true para UM chamador só por queda.
async function reivindicarAviso(slug) {
  const r = await db.query(
    `UPDATE empresas SET whatsapp_aviso_em = now()
      WHERE slug = $1 AND whatsapp_status = 'desconectado' AND whatsapp_aviso_em IS NULL
      RETURNING ${COLUNAS}`,
    [slug]
  );
  if (!r.rows[0]) return false;
  guardar(slug, r.rows[0]);
  return true;
}

// Slugs que o dono pausou: a restauração do boot pula esses.
async function slugsPausados() {
  const r = await db.query("SELECT slug FROM empresas WHERE whatsapp_status = 'pausado'");
  return r.rows.map((row) => row.slug);
}

function _limparCache() { cache.clear(); }

module.exports = {
  MOTIVOS, ler, marcarConectado, marcarPausado, retomar, marcarDesconectado, reivindicarAviso, slugsPausados, _limparCache,
};
