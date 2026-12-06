const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

// ---------------------------------------------------------------------------
// Estado persistido do WhatsApp. O que importa aqui é a trava: "desconectado
// desde" marca o INÍCIO da queda (uma queda que já estava aberta não reinicia a
// data) e o e-mail é reivindicado por um chamador só. O SQL real é exercitado em
// test/integracao/whatsapp-estado.test.js; aqui o banco é um stub.
// ---------------------------------------------------------------------------

const sqls = [];
let respostas = [];
require.cache[require.resolve("../src/db")] = {
  exports: { query: async (sql, params) => { sqls.push({ sql, params }); return respostas.shift() || { rows: [], rowCount: 0 }; } },
};
const waEstado = require("../src/wa-estado");

const linha = (extra = {}) => ({ whatsapp_status: "desconectado", whatsapp_motivo: "sessao_encerrada", whatsapp_desconectado_em: "2026-12-04T02:57:00Z", whatsapp_conectado_em: null, whatsapp_aviso_em: null, ...extra });

beforeEach(() => { sqls.length = 0; respostas = []; waEstado._limparCache(); });

test("primeira queda grava a data; queda já aberta só troca o motivo", async () => {
  respostas = [{ rows: [linha({ whatsapp_motivo: "conexao_substituida" })] }];
  const a = await waEstado.marcarDesconectado("loja", "conexao_substituida");
  assert.equal(a.primeiraVez, true);
  assert.match(sqls[0].sql, /IS DISTINCT FROM 'desconectado'/, "sem esse filtro a data reinicia a cada close");

  respostas = [{ rows: [] }, { rows: [linha()] }];
  const b = await waEstado.marcarDesconectado("loja", "sessao_encerrada");
  assert.equal(b.primeiraVez, false);
  const set = sqls[2].sql.split("RETURNING")[0];
  assert.doesNotMatch(set, /desconectado_em/, "a segunda gravação não pode mexer no 'desde'");
  assert.equal(b.estado.motivo, "sessao_encerrada");
});

test("motivo fora da lista é recusado antes de ir ao banco", async () => {
  await assert.rejects(waEstado.marcarDesconectado("loja", "qualquer"));
  assert.equal(sqls.length, 0);
});

test("reivindicarAviso só devolve true quando o UPDATE pegou a linha", async () => {
  respostas = [{ rows: [linha({ whatsapp_aviso_em: "2026-12-04T03:00:00Z" })] }, { rows: [] }];
  assert.equal(await waEstado.reivindicarAviso("loja"), true);
  assert.equal(await waEstado.reivindicarAviso("loja"), false);
  assert.match(sqls[0].sql, /whatsapp_aviso_em IS NULL/);
});

test("ler usa o cache depois de uma escrita (o poll do painel não vai ao banco)", async () => {
  respostas = [{ rows: [linha({ whatsapp_status: "conectado", whatsapp_motivo: null, whatsapp_desconectado_em: null, whatsapp_conectado_em: "2026-12-06T10:00:00Z" })] }];
  await waEstado.marcarConectado("loja");
  const e = await waEstado.ler("loja");
  assert.equal(sqls.length, 1);
  assert.deepEqual(e, { status: "conectado", motivo: null, desconectadoEm: null, conectadoEm: "2026-12-06T10:00:00.000Z", avisoEm: null });
});

test("conectar e pausar zeram a queda e a trava do e-mail", async () => {
  respostas = [{ rows: [linha()] }, { rows: [linha()] }];
  await waEstado.marcarConectado("loja");
  await waEstado.marcarPausado("loja");
  for (const { sql } of sqls) {
    assert.match(sql, /whatsapp_desconectado_em = NULL/);
    assert.match(sql, /whatsapp_aviso_em = NULL/);
  }
});
