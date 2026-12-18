// ============================================================
// EQUIPE — loja operando: Plano Completo, cardápio de um item, caixa aberto e
// pessoas identificadas. Base das baterias da sprint 04 (autorização e rastreio).
//
// O caixa abre com o JWT do dono ANTES de ligar a Equipe: depois dela ligada,
// toda rota fora das isentas pede a pessoa identificada.
// ============================================================

require("./ambiente");

const db = require("../../../src/db");
const app = require("./app");
const tenant = require("./tenant");
const equipe = require("./equipe");

const PRECO = 10;
const ID_ITEM = 101;

// Ana Atendente, Bruno Supervisor e Gil Garçom, com PINs conhecidos.
const PESSOAS = [
  { nome: "Ana", pin: "333333", papel: "Atendente" },
  { nome: "Bruno", pin: "222222", papel: "Supervisor" },
  { nome: "Gil", pin: "444444", papel: "Garçom" },
  { nome: "Dora", pin: "111111", papel: "Admin" },
];

// Caixa com responsável (2026-12-17): com a Equipe ligada, só quem está com o
// caixa movimenta dinheiro. As baterias da sprint 04 testam permissão e rastro,
// não a posse do caixa, e põem pessoas diferentes recebendo no mesmo turno. Para
// elas, `caixaCompartilhado` (padrão) passa o caixa para quem vai agir logo
// antes de cada requisição. A regra da posse tem bateria própria
// (caixa-responsavel.test.js), que desliga essa preparação.
async function lojaOperando(rotulo, { caixa = true, ligada = true, pessoas = PESSOAS, preco = PRECO, caixaCompartilhado = true } = {}) {
  const emp = await equipe.criarEmpresa(rotulo, { plano: "completo" });
  await tenant.prepararLoja(emp, { cardapio: tenant.cardapioDeUmItem({ idItem: ID_ITEM, preco }) });
  if (caixa) {
    const r = await app.pedir("/api/caixa/abrir", { token: emp.token, corpo: { fundoTroco: 0 } });
    if (r.status !== 200) throw new Error("caixa não abriu: " + JSON.stringify(r.corpo));
  }
  await equipe.prepararEquipe(emp, pessoas, { ligada });
  emp.pin = {};
  emp.id = {};
  emp.como = {};
  for (const p of pessoas) {
    const u = emp.equipe.usuarios[p.nome];
    const s = await equipe.criarSessao(emp, u.id);
    emp.pin[p.nome] = p.pin;
    emp.id[p.nome] = u.id;
    const passarCaixa = caixaCompartilhado
      ? () => db.query(
        "update public.caixas set responsavel_id = $2, responsavel_nome = $3 where empresa_id = $1 and status = 'aberto'",
        [emp.empresaId, u.id, p.nome])
      : undefined;
    emp.como[p.nome] = (extra = {}) => Object.assign({ token: emp.token, cookie: s.cookie, antes: passarCaixa }, extra);
  }
  emp.dono = (extra = {}) => Object.assign({ token: emp.token }, extra);
  // { usuarioId, pin } de quem autoriza, no formato do corpo das rotas.
  emp.autorizacaoDe = (nome) => ({ usuarioId: emp.id[nome], pin: emp.pin[nome] });
  return emp;
}

// Venda Comanda (a receber) ou Balcão paga em dinheiro, pelo PDV.
async function vender(emp, opcoes, { pago = false, qtd = 1, extra = {} } = {}) {
  const corpo = pago
    ? { itens: [{ id: ID_ITEM, qtd }], tipoEntrega: "Balcão", pagamentos: [{ forma: "Dinheiro", valor: PRECO * qtd }] }
    : { itens: [{ id: ID_ITEM, qtd }], tipoEntrega: "Comanda", cliente: "Cliente Teste" };
  const r = await app.pedir("/api/pdv/vender", Object.assign({}, opcoes, { corpo: Object.assign(corpo, extra) }));
  if (r.status !== 200) throw new Error("venda falhou " + r.status + ": " + JSON.stringify(r.corpo));
  return r.corpo.pedido;
}

module.exports = { PRECO, ID_ITEM, PESSOAS, lojaOperando, vender };
