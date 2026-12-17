// ============================================================
// PDV — vendas no local (Plano Completo). Helpers PUROS (sem I/O):
// recalcular a venda a partir do cardápio (fonte de verdade dos preços,
// suporta kg + opcionais + itens só-no-local), aplicar desconto, validar
// o pagamento (split) e calcular troco. Testado isolado em test/pdv.test.js.
// A orquestração (transação caixa/pedido) vive em src/caixa.js (venderLocal).
// ============================================================

const formasPag = require("../public/pagamentos"); // ehDinheiro (vocabulário único das formas)
const grupos = require("../public/grupos"); // validação da composição
const variacoes = require("../public/variacoes"); // variações (opções com preço+estoque)

const cent = (n) => Math.round((Number(n) || 0) * 100) / 100;
const mil = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// Tetos por linha da venda. Trava anti-erro de digitação, não regra de negócio:
// o operador não conhece esses números, então a venda é RECUSADA com o limite
// dito, em vez de sair cortada em silêncio.
const LIMITE_QTD = 99;
const LIMITE_KG = 100;

// Mapa id->item dos itens vendáveis (disponível e não arquivado). Inclui itens
// "só no local" e por kg — o PDV é venda de balcão.
function _mapaItens(cardapio) {
  const mapa = {};
  ((cardapio && cardapio.categorias) || []).forEach((c) => {
    ((c && c.itens) || []).forEach((it) => {
      if (it && it.disponivel !== false && it.arquivado !== true) mapa[it.id] = it;
    });
  });
  return mapa;
}

// Recalcula os itens da venda a partir do cardápio (NUNCA confia no preço do
// cliente). Suporta kg (qtd = peso decimal) e opcionais. Lança Error se um item
// não existir/indisponível. Retorna { itens (normalizados), subtotal }.
function recalcularVenda(cardapio, itensPayload) {
  const mapa = _mapaItens(cardapio);
  const itens = [];
  // Linhas que o teto cortou — quem corta é quem reporta (mesma regra do cardápio
  // web). O operador que digita 150 precisa ouvir que o máximo é 99, senão a venda
  // sai por 99 e ninguém percebe até a conferência do caixa não fechar.
  const excedentes = [];
  let subtotal = 0;
  (itensPayload || []).forEach((p) => {
    const base = mapa[p && p.id];
    if (!base) throw new Error("Item indisponível no cardápio.");
    const ehKg = base.unidade === "kg";
    let qtd;
    if (ehKg) {
      const pedido = mil(parseFloat(String(p && p.qtd).replace(",", ".")) || 0);
      if (!(pedido > 0)) throw new Error("Peso inválido para " + base.nome + ".");
      qtd = Math.min(LIMITE_KG, pedido); // teto de sanidade (kg)
      if (pedido > qtd) excedentes.push({ nome: base.nome, pedido, limite: LIMITE_KG, unidade: "kg" });
    } else {
      const pedido = Math.max(1, parseInt(p && p.qtd, 10) || 1);
      qtd = Math.min(LIMITE_QTD, pedido);
      if (pedido > qtd) excedentes.push({ nome: base.nome, pedido, limite: LIMITE_QTD, unidade: "un" });
    }
    // Só a biblioteca vale. Item sem vínculo não aceita opção nenhuma, mesmo que o
    // cliente mande: o que não está configurado hoje não pode entrar na venda.
    const resolvidos = grupos.resolverGrupos(base, cardapio && cardapio.grupos);
    const av = grupos.avaliarEscolhas(resolvidos, p && p.grupos);
    if (!av.valido) throw new Error(av.pendencias[0] || ("Escolha inválida em " + base.nome + "."));
    const composicaoSel = av.composicao;
    const opcionais = av.opcionais;
    const addUnit = av.addUnit;
    const avalVar = variacoes.avaliarVariacoes(base, p && p.variacoes);
    if (!avalVar.valido) throw new Error(avalVar.pendencias[0] || ("Escolha uma opção em " + base.nome + "."));
    const precoBase = Number(base.preco) || 0;
    subtotal += (precoBase + addUnit + avalVar.addUnit) * qtd; // composição grátis; variações somam
    itens.push({
      id: base.id, nome: base.nome, preco: precoBase, qtd,
      unidade: ehKg ? "kg" : "un",
      composicao: composicaoSel,
      opcionais,
      variacoes: avalVar.selecoes, // [{id,nome,preco,qtd}]
      observacao: String((p && p.observacao) || "").slice(0, 200),
    });
  });
  return { itens, subtotal: cent(subtotal), excedentes };
}

// Aplica o desconto ao subtotal. `desconto` = { tipo: 'valor'|'pct', valor }.
// Clampa o abatimento em [0, subtotal]. Retorna { desconto (R$ abatido), total }.
function aplicarDesconto(subtotal, desconto) {
  const sub = Math.max(0, cent(subtotal));
  let abate = 0;
  if (desconto && Number(desconto.valor) > 0) {
    abate = desconto.tipo === "pct"
      ? sub * (Math.min(100, Number(desconto.valor)) / 100)
      : Number(desconto.valor);
  }
  abate = Math.min(sub, Math.max(0, cent(abate)));
  return { desconto: abate, total: cent(sub - abate) };
}

// Percentual do subtotal que o desconto abatido representa, em duas casas: é a
// régua do limite por papel (D-08), igual para desconto em valor ou em %.
function pctDoDesconto(subtotal, abatido) {
  const sub = cent(subtotal);
  if (!(sub > 0) || !(Number(abatido) > 0)) return 0;
  return Math.round((Number(abatido) / sub) * 10000) / 100;
}

// Valida o pagamento (split): formas não-vazias, valores positivos e soma == total
// (tolerância de 1 centavo p/ arredondamento). Lança Error com mensagem ao usuário.
// Dinheiro? — só o dinheiro gera troco. Delega ao vocabulário de `pagamentos.js`
// em vez de repetir a regex aqui: era a terceira cópia da mesma regra no projeto.

// Normaliza valorPago/troco NO SERVIDOR (não confia no cliente): troco só existe
// no dinheiro (troco = valorPago − valor); as demais formas têm troco 0 e
// valorPago = valor. `valor` (líquido da venda) é preservado. Blinda as colunas
// Pago/Troco do caixa contra um split coerente-porém-errado vindo do cliente.
function normalizarPagamentos(pagamentos) {
  const lista = Array.isArray(pagamentos) ? pagamentos : [];
  return lista.map((p) => {
    const forma = String((p && p.forma) || "").trim();
    const valor = cent(p && p.valor);
    if (formasPag.ehDinheiro(forma)) {
      const valorPago = Math.max(valor, cent(p && p.valorPago));
      return { forma, valor, valorPago, troco: cent(valorPago - valor) };
    }
    return { forma, valor, valorPago: valor, troco: 0 };
  });
}

function validarPagamentos(total, pagamentos) {
  // Venda quitada / cortesia total (100% de desconto): nada a cobrar, sem pagamento.
  const lista = Array.isArray(pagamentos) ? pagamentos : [];
  if (cent(total) <= 0) {
    if (lista.length) throw new Error("Venda com total zero não aceita pagamento.");
    return true;
  }
  if (!lista.length) throw new Error("Informe a forma de pagamento.");
  let soma = 0;
  for (const p of lista) {
    if (!p || !String(p.forma || "").trim()) throw new Error("Forma de pagamento inválida.");
    const v = Number(p.valor) || 0;
    if (v <= 0) throw new Error("Valor de pagamento inválido.");
    soma += v;
  }
  soma = cent(soma);
  const tot = cent(total);
  if (Math.abs(soma - tot) > 0.01) {
    throw new Error("A soma das formas (R$ " + soma.toFixed(2) + ") difere do total (R$ " + tot.toFixed(2) + ").");
  }
  return true;
}

// Troco do dinheiro: max(0, recebido − valor pago em dinheiro).
function calcularTroco(recebido, totalDinheiro) {
  return Math.max(0, cent((Number(recebido) || 0) - (Number(totalDinheiro) || 0)));
}

// Frete efetivo no PDV (anti-fraude): aceita do cliente APENAS 0 (cortesia/lixeira)
// ou o valor CALCULADO pelo servidor. Qualquer outro número vira o calculado.
function freteEfetivo(freteCliente, freteCalculado) {
  if (cent(freteCliente) <= 0) return 0; // cortesia (lixeira) ou sem frete
  return Math.max(0, cent(freteCalculado));
}

// Total final somando o frete (>= 0).
function totalComFrete(total, frete) {
  return cent(Math.max(0, cent(total) + Math.max(0, cent(frete))));
}

// Resumo legível das formas, p/ o campo `pagamento` do pedido (ex.: "Dinheiro R$ 30,00 · Pix R$ 15,00").
// Espelha o `fmtBR` dos impressos (padrão único de dinheiro do projeto): com
// separador de milhar. `toFixed` não tem, então o mesmo cupom saía com
// "TOTAL: 1.234,56" e "Pagamento: Dinheiro R$ 1234,56" logo abaixo.
function _fmtBR(n) {
  n = Number(n) || 0;
  const neg = n < 0 ? "-" : "";
  const cents = Math.round(Math.abs(n) * 100);
  return neg + Math.floor(cents / 100).toLocaleString("pt-BR") + "," + String(cents % 100).padStart(2, "0");
}

function resumoPagamento(pagamentos) {
  return (Array.isArray(pagamentos) ? pagamentos : [])
    .map((p) => (p.forma || "Outros") + " R$ " + _fmtBR(p.valor))
    .join(" · ");
}

// A forma que vai para `pedidos.pagamento`. Uma forma só, ainda que lançada em duas
// parcelas, é a forma do pedido; venda dividida ENTRE formas diferentes devolve
// vazio, porque escolher uma delas seria inventar informação num registro
// financeiro. Quem guarda a verdade completa é `pedidos.pagamento_resumo`.
function formaUnica(pagamentos) {
  const formas = [];
  (Array.isArray(pagamentos) ? pagamentos : []).forEach((p) => {
    const f = (p && p.forma) || "";
    if (f && formas.indexOf(f) === -1) formas.push(f);
  });
  return formas.length === 1 ? formas[0] : "";
}

// Entrega "Pagar na entrega": a forma que o cliente vai usar e o troco ficam no pedido
// (o entregador leva o troco), mas nada entra no caixa agora. Forma fora da config ou
// A Prazo vira "" (sem forma prevista); troco só para dinheiro e acima do total.
function pagamentoPrevisto(forma, trocoPara, total, formaPermitida) {
  const f = String(forma || "").trim().slice(0, 60);
  if (!f || f === "A Prazo" || !formaPermitida(f)) return { pagamento: "", trocoPara: null };
  const troco = Math.round((Number(trocoPara) || 0) * 100) / 100;
  const temTroco = formasPag.ehDinheiro(f) && troco > (Number(total) || 0);
  return { pagamento: f, trocoPara: temTroco ? troco : null };
}

module.exports = { LIMITE_QTD, LIMITE_KG, pagamentoPrevisto, recalcularVenda, aplicarDesconto, pctDoDesconto, validarPagamentos, normalizarPagamentos, calcularTroco, resumoPagamento, formaUnica, freteEfetivo, totalComFrete };
