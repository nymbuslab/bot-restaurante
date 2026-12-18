// ============================================================
// EQUIPE — rastro de quem fez e quem autorizou (D-14, D-17).
//
// Sempre dentro da transação da ação: se o rastro falhar, a ação também não
// vale. O nome é o do momento (sobrevive a renomear e desativar, D-11).
//
// rastro = { ator: { id, nome } | null, autorizador: { id, nome } | null }
// Sem ator (Equipe desligada) nada é gravado e as colunas ficam null.
// ============================================================

const { AsyncLocalStorage } = require("node:async_hooks");
const auditoria = require("./auditoria-operacional");

// A requisição em curso, aberta pelo exigeAuth. Serve aos pontos que gravam
// movimento de caixa sem receber o rastro pela assinatura (venda, recebimento,
// mesa, A Prazo): são nove, espalhados por quatro módulos. Fora de requisição
// (jobs, testes de domínio) não há store e o rastro fica vazio.
const requisicao = new AsyncLocalStorage();

function comRequisicao(req, fn) {
  return requisicao.run({ req }, fn);
}

// Lido na hora da gravação, para enxergar o autorizador que o porteiro
// definiu depois de o exigeAuth abrir o contexto.
function rastroAtual() {
  const store = requisicao.getStore();
  return store ? rastroDe(store.req) : { ator: null, autorizador: null };
}

// O servidor monta o rastro a partir da requisição: só a pessoa identificada
// com a Equipe ligada vira ator; o dono do e-mail não deixa rastro de pessoa.
function rastroDe(req) {
  const ator = req && req.equipeLigada && req.ator && req.ator.tipo === "funcionario"
    ? { id: req.ator.id, nome: req.ator.nome } : null;
  return { ator, autorizador: ator && req.autorizador ? { id: req.autorizador.id, nome: req.autorizador.nome } : null };
}

function temAtor(rastro) {
  return !!(rastro && rastro.ator);
}

// Quem cancelou e quem autorizou, nos pedidos indicados.
async function gravarCancelamentoTx(client, empresaId, pedidoIds, rastro) {
  if (!temAtor(rastro) || !pedidoIds.length) return;
  const z = rastro.autorizador || {};
  await client.query(
    `UPDATE pedidos
        SET cancelado_por_id = $3, cancelado_por_nome = $4,
            cancelamento_autorizado_por_id = $5, cancelamento_autorizado_por_nome = $6,
            cancelado_em = now()
      WHERE empresa_id = $1 AND id = ANY($2::bigint[])`,
    [empresaId, pedidoIds, rastro.ator.id, rastro.ator.nome, z.id || null, z.nome || null]
  );
}

// Item cancelado não tem coluna própria: vai para a auditoria operacional (D-39).
async function auditarItemCanceladoTx(client, empresaId, pedidoId, itemIndice, rastro) {
  if (!temAtor(rastro)) return;
  await auditoria.registrar(client, {
    empresaId,
    ator: { tipo: "funcionario", id: rastro.ator.id },
    evento: "item_cancelado",
    detalhe: {
      pedidoId: Number(pedidoId),
      itemIndice: Number(itemIndice),
      autorizadoPorId: rastro.autorizador ? rastro.autorizador.id : undefined,
    },
  });
}

// As quatro colunas de rastro de caixa_movimentos, na ordem ator_id, ator_nome,
// autorizado_por_id, autorizado_por_nome. Sem rastro explícito, vale o da
// requisição em curso; sem ator, quatro nulls.
function valoresMovimento(rastro) {
  if (rastro == null) rastro = rastroAtual();
  if (!temAtor(rastro)) return [null, null, null, null];
  const z = rastro.autorizador || {};
  return [rastro.ator.id, rastro.ator.nome, z.id || null, z.nome || null];
}

// Quem criou o pedido (D-14): [criado_por_id, criado_por_nome] da pessoa da
// requisição em curso. Cardápio web e jobs não têm pessoa: dois nulls.
function valoresCriadoPor() {
  const { ator } = rastroAtual();
  return ator ? [ator.id, ator.nome] : [null, null];
}

module.exports = { rastroDe, temAtor, comRequisicao, rastroAtual, valoresCriadoPor, valoresMovimento, gravarCancelamentoTx, auditarItemCanceladoTx };
