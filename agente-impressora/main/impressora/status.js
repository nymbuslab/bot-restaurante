// Status em tempo real da termica (ESC/POS "DLE EOT n"), logica PURA (sem porta, sem electron).
//
// A impressora responde 1 byte por consulta. Em todas as respostas os bits 1 e 4 valem 1 e os
// bits 0 e 7 valem 0; e isso que separa uma resposta de verdade de lixo (velocidade errada,
// ruido). Bits por consulta (padrao Epson, seguido por Daruma/Elgin/Bematech):
//   DLE EOT 1 (geral):         bit 3 = offline
//   DLE EOT 2 (causa offline): bit 2 = tampa aberta, bit 5 = parou por fim de papel, bit 6 = erro
//   DLE EOT 4 (papel):         bits 2,3 = papel acabando, bits 5,6 = sem papel
// Bytes reais de uma Daruma DR700 em 2026-12-03: geral 0x16 (online), papel 0x1E (acabando).

const DLE = 0x10;
const EOT = 0x04;
const COMANDOS = {
  geral: [DLE, EOT, 1],
  offline: [DLE, EOT, 2],
  papel: [DLE, EOT, 4],
};

function respostaValida(b) {
  return Number.isInteger(b) && b >= 0 && b <= 0xff && (b & 0x93) === 0x12;
}

// Estados que SEGURAM a impressao (o pedido nao sai nem e marcado como impresso).
const BLOQUEIA = new Set(["sem-papel", "tampa-aberta", "offline", "erro", "nao-responde"]);

const MENSAGENS = {
  "ok": "Impressora pronta",
  "papel-acabando": "Papel acabando. Troque a bobina em breve.",
  "sem-papel": "Impressora sem papel. Coloque uma bobina nova.",
  "tampa-aberta": "Tampa da impressora aberta. Feche a tampa.",
  "offline": "Impressora fora de linha. Confira se ela está ligada e pronta.",
  "erro": "A impressora indicou um erro. Desligue e ligue de novo.",
  "nao-responde": "Impressora não responde. Confira se está ligada e se o cabo está conectado.",
};

// respostas: { geral, offline?, papel? } com o byte de cada consulta (ou null se nao veio).
// Devolve { estado, imprime, mensagem }.
function interpretar(respostas) {
  const r = respostas || {};
  const montar = (estado) => ({ estado, imprime: !BLOQUEIA.has(estado), mensagem: MENSAGENS[estado] });

  if (!respostaValida(r.geral)) return montar("nao-responde");

  const papel = respostaValida(r.papel) ? r.papel : null;
  if (papel !== null && (papel & 0x60)) return montar("sem-papel");

  if (r.geral & 0x08) {
    const off = respostaValida(r.offline) ? r.offline : null;
    if (off !== null) {
      if (off & 0x04) return montar("tampa-aberta");
      if (off & 0x20) return montar("sem-papel");
      if (off & 0x40) return montar("erro");
    }
    return montar("offline");
  }

  if (papel !== null && (papel & 0x0c)) return montar("papel-acabando");
  return montar("ok");
}

// Erro com estado conhecido (impressora ou porta). `estado` e estavel para o codigo (poller/tela
// decidem por ele) e `message` ja e a frase para o dono do restaurante.
class ErroImpressora extends Error {
  constructor(estado, mensagem) {
    super(mensagem || MENSAGENS[estado] || "Falha na impressora.");
    this.name = "ErroImpressora";
    this.estado = estado;
  }
}

module.exports = { COMANDOS, respostaValida, interpretar, MENSAGENS, ErroImpressora };
