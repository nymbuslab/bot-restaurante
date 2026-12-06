const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// Indicador do WhatsApp no header (protótipo aprovado: design/canvas/whatsapp-status).
// A função de estado é pura; o teste a extrai do app.js e roda com cada resposta
// do /api/status. O ponto que mais importa: quem nunca conectou vê convite neutro,
// não alarme vermelho, e queda sempre aparece em vermelho com o "desde".
// ---------------------------------------------------------------------------

const raiz = path.join(__dirname, "..", "public");
const app = fs.readFileSync(path.join(raiz, "app.js"), "utf8").replace(/\r\n/g, "\n");
const html = fs.readFileSync(path.join(raiz, "admin.html"), "utf8");
const css = fs.readFileSync(path.join(raiz, "style.css"), "utf8");

function extrair(nome) {
  const i = app.indexOf("function " + nome + "(");
  assert.ok(i > -1, "função não encontrada: " + nome);
  const fim = app.indexOf("\n}\n", i);
  return app.slice(i, fim + 2);
}
// eslint-disable-next-line no-new-func
const estadoIndicadorWa = new Function(extrair("estadoIndicadorWa") + "; return estadoIndicadorWa;")();
const quando = () => "04/12 às 23:57";

test("conectado: verde, com texto WhatsApp (não Bot)", () => {
  const e = estadoIndicadorWa({ status: "conectado", configurado: true }, quando);
  assert.equal(e.classe, "ok");
  assert.equal(e.texto, "WhatsApp conectado");
});

test("gerando QR ou reconectando: âmbar", () => {
  for (const status of ["iniciando", "aguardando_qr"]) {
    assert.equal(estadoIndicadorWa({ status, configurado: false }, quando).classe, "wt", status);
  }
});

test("queda: vermelho com o 'desde' na dica, para qualquer motivo", () => {
  for (const motivo of ["sessao_encerrada", "conexao_substituida", "sessao_invalida", "reconexao_esgotada", "whatsapp_recusado"]) {
    const e = estadoIndicadorWa({ status: "desligado", motivo, configurado: true, desconectadoEm: "2026-12-05T02:57:00Z" }, quando);
    assert.equal(e.classe, "ko", motivo);
    assert.equal(e.texto, "WhatsApp desconectado");
    assert.match(e.dica, /desde 04\/12 às 23:57/);
  }
});

test("nunca configurado: convite neutro, nunca vermelho", () => {
  const e = estadoIndicadorWa({ status: "desligado", configurado: false }, quando);
  assert.equal(e.classe, "nt");
  assert.equal(e.texto, "Conectar WhatsApp");
});

test("pausado pelo dono: neutro, não é queda", () => {
  const e = estadoIndicadorWa({ status: "desligado", motivo: "pausado", configurado: true }, quando);
  assert.equal(e.classe, "nt");
  assert.equal(e.texto, "WhatsApp pausado");
});

test("o header tem o indicador como botão, ao lado da pílula de atendimento", () => {
  const iBadge = html.indexOf('id="badgeAtendimento"');
  const iWa = html.indexOf('id="waIndicador"');
  const iData = html.indexOf('id="headerData"');
  assert.ok(iBadge > -1 && iWa > iBadge && iWa < iData, "fica entre a pílula Aberto e a data");
  assert.match(html, /<button type="button" id="waIndicador"/);
});

test("vermelho do indicador usa o tom que passa no contraste", () => {
  const regra = css.match(/\.wa-indicador\.ko \{[^}]*\}/);
  assert.ok(regra, "regra .wa-indicador.ko");
  assert.match(regra[0], /color: var\(--error-fg\)/, "o --error sobre o fundo sutil dá 3,96:1 e reprova");
});

test("sessão encerrada: botão principal é Gerar novo QR, que limpa e já conecta", () => {
  const i = app.indexOf('s.motivo === "sessao_encerrada"');
  assert.ok(i > -1);
  const bloco = app.slice(i, app.indexOf("} else if", i + 10));
  assert.match(bloco, /Gerar novo QR/);
  assert.doesNotMatch(bloco, /Conectar ao WhatsApp/, "o Conectar reusaria a sessão morta: era o bug original");
  assert.match(bloco, /resetarBot\(\{ conectarDepois: true \}\)/);
});
