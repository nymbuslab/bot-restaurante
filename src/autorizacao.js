// ============================================================
// EQUIPE — regras de autorização na hora (D-05, D-06, D-08, D-09, D-10, D-26).
//
// Lógica pura, sem banco nem rota. Quem tem a permissão da ação faz direto e o
// nome fica gravado; quem não tem pede o PIN de quem tem (D-26, D-10). O
// suprimento usa a mesma permissão da sangria, mas não oferece autorização: só a
// sangria tira dinheiro do caixa (D-05).
//
// O desconto não tem permissão própria: cada papel tem um percentual máximo
// (nulo = livre, D-08), e autoriza quem cobre o percentual pedido.
//
// `ator` tem a forma que a sessão da pessoa devolve: { admin, permissoes,
// descontoMaxPct }. Admin tem todas as permissões.
// ============================================================

const P = require("../public/equipe-permissoes");

const ACOES = {
  cancelar: { permissao: "pedidos.cancelar", autorizavel: true },
  estornar: { permissao: "caixa.estornar", autorizavel: true },
  estornar_receber: { permissao: "receber.estornar", autorizavel: true },
  sangria: { permissao: "caixa.sangria", autorizavel: true },
  suprimento: { permissao: "caixa.sangria", autorizavel: false },
  desconto: { permissao: null, autorizavel: true },
  aprazo_vencido: { permissao: "receber.liberar_credito", autorizavel: true },
  aprazo_limite: { permissao: "receber.liberar_credito", autorizavel: true },
  // Caixa de outra pessoa (troca de operador): assumir contando a gaveta, ou
  // fechar no lugar dela. Quem não tem `caixa.assumir` pede o PIN de quem tem.
  assumir_caixa: { permissao: "caixa.assumir", autorizavel: true },
  fechar_caixa_outro: { permissao: "caixa.assumir", autorizavel: true },
};

// Uma ação apontando para permissão que não existe é erro de programação:
// quebra no require, não na hora da venda.
Object.entries(ACOES).forEach(([nome, a]) => {
  if (a.permissao && !P.ehPermissao(a.permissao)) {
    throw new Error("autorizacao: a ação " + nome + " usa permissão fora do catálogo: " + a.permissao);
  }
});

function acaoDe(nome) {
  const a = Object.prototype.hasOwnProperty.call(ACOES, nome) ? ACOES[nome] : null;
  if (!a) throw new Error("autorizacao: ação desconhecida: " + nome);
  return a;
}

function tem(ator, permissao) {
  if (!P.ehPermissao(permissao)) throw new Error("autorizacao: permissão fora do catálogo: " + permissao);
  if (!ator) return false;
  if (ator.admin === true) return true;
  return Array.isArray(ator.permissoes) && ator.permissoes.indexOf(permissao) >= 0;
}

// Percentual que o ator dá sem pedir a ninguém. Admin e papel com limite nulo
// são livres; ator sem dados não dá desconto nenhum.
function limiteDesconto(ator) {
  if (!ator) return 0;
  if (ator.admin === true) return Infinity;
  if (ator.descontoMaxPct === null) return Infinity;
  const n = Number(ator.descontoMaxPct);
  return Number.isFinite(n) ? n : 0;
}

function pctDe(contexto) {
  const n = Number(contexto && contexto.pct);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// { precisa: false }                        faz direto
// { precisa: true, permissao }              pede o PIN de quem tem a permissão
// { precisa: true, permissao: null, pct }   desconto: pede quem cobre o pct
// { precisa: false, negado: true }          não pode e não há autorização
function precisaAutorizacao(nome, ator, contexto) {
  const a = acaoDe(nome);
  if (nome === "desconto") {
    const pct = pctDe(contexto);
    if (pct <= limiteDesconto(ator)) return { precisa: false };
    return { precisa: true, permissao: null, pct };
  }
  if (tem(ator, a.permissao)) return { precisa: false };
  if (!a.autorizavel) return { precisa: false, negado: true };
  return { precisa: true, permissao: a.permissao };
}

// O autorizador pode liberar esta ação? Mesma régua de quem faz direto.
function podeAutorizar(nome, autorizador, contexto) {
  const a = acaoDe(nome);
  if (!a.autorizavel || !autorizador) return false;
  if (nome === "desconto") return pctDe(contexto) <= limiteDesconto(autorizador);
  return tem(autorizador, a.permissao);
}

module.exports = { ACOES, tem, precisaAutorizacao, podeAutorizar };
