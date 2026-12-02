// ============================================================
// LANÇAMENTO — o fluxo comum de toda rodada que baixa estoque.
//
// Cardápio web, PDV (Entrega/Retirada/Comanda), acréscimo em comanda e rodada de
// mesa faziam a mesma sequência copiada em cada rota: recalcular no servidor,
// conferir o estoque antes, e baixar + gravar + amarrar o movimento ao pedido
// numa transação só. Bug de estoque era corrigido rota por rota. Agora mora aqui.
//
// Nenhuma função daqui decide resposta HTTP. O `e.code === "ESTOQUE"` da baixa e
// o tratamento de erro continuam em cada rota, porque hoje elas respondem
// diferente (ver test/integracao/lancamento-status.test.js).
// ============================================================

const db = require("./db");
const store = require("./store");
const pdv = require("./pdv");
const cardapioWeb = require("./cardapio-web");
const estoque = require("../public/estoque"); // dual-mode Node/browser

// Passos 1 e 2 das rotas internas (PDV, comanda, mesa): recalcula a rodada a
// partir do cardápio (nunca confia no preço do cliente) e confere o estoque
// sobre o que a rodada vai REALMENTE tirar, não sobre o payload cru.
// `recalcularVenda` lança em item indisponível ou escolha inválida, e isso
// continua subindo para o catch da rota, como antes.
// Retorna { itens, subtotal } ou { erro: { status, mensagem } }.
function prepararRodada(cardapio, itensPayload) {
  const recalc = pdv.recalcularVenda(cardapio, itensPayload);
  if (recalc.excedentes.length) {
    return { erro: { status: 400, mensagem: cardapioWeb.mensagemExcedente(recalc.excedentes) } };
  }
  const estCheck = estoque.validarEstoque(cardapio, recalc.itens);
  if (!estCheck.ok) return { erro: { status: 409, mensagem: estCheck.erro } };
  return { itens: recalc.itens, subtotal: recalc.subtotal };
}

// Passo 3 das quatro rotas: baixa o estoque, grava e amarra os movimentos ao
// pedido na MESMA transação. A baixa trava o tenant (FOR UPDATE), revalida na
// versão fresca e lança `code: "ESTOQUE"` se a corrida esgotou o item; aí nada é
// gravado. A trava também serializa o MAX(numero)+1 de quem grava pedido novo.
//
// `gravar(client)` grava dentro da transação e devolve { id, numero } do pedido
// a que os movimentos se amarram. O cache do cardápio só é atualizado depois do
// COMMIT. Retorna o que `gravar` devolveu.
//
// `opcoes.antes(client)`, opcional, roda dentro da transação ANTES da baixa. É
// por ele que o PDV trava o caixa (ordem caixa → estoque → pedido, a mesma do
// venderLocal); se lançar, nada é baixado nem gravado.
async function gravarComBaixa(dir, itens, gravar, opcoes = {}) {
  const { registro, cardapio } = await db.comTransacao(async (client) => {
    if (opcoes.antes) await opcoes.antes(client);
    const baixa = await store.baixarEstoqueTx(client, dir, itens);
    const gravado = await gravar(client);
    await store.amarrarPedidoTx(client, baixa.movimentoIds, gravado.id, gravado.numero);
    return { registro: gravado, cardapio: baixa.cardapio };
  });
  store.sincronizarCardapio(dir, cardapio);
  return registro;
}

module.exports = { prepararRodada, gravarComBaixa };
