// Tela Equipe: lógica pura do equipe.js e os ganchos do admin.html.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const E = require("../public/equipe");

test("PIN aceita só números e para em 6", () => {
  assert.equal(E.pinSoDigitos("12a"), "12");
  assert.equal(E.pinSoDigitos(" 1-2.3 4 "), "1234");
  assert.equal(E.pinSoDigitos("12345678"), "123456");
  assert.equal(E.pinSoDigitos(null), "");
});

test("adicionar vazio cobra nome e PIN", () => {
  assert.deepEqual(E.validarFuncionario({ nome: "  ", pin: "" }), {
    nome: "Informe o nome.",
    pin: "O PIN tem 6 números.",
  });
});

// PIN de exatamente 6 dígitos (D-01, docs/equipe.md).
test("PIN só passa com exatamente 6 dígitos", () => {
  ["1", "123", "1234", "12345", "1234567", "12345a", "abcdef"].forEach((pin) => {
    assert.equal(E.validarFuncionario({ nome: "Ana", pin }).pin, "O PIN tem 6 números.", "aceitou " + pin);
  });
  assert.equal(E.validarFuncionario({ nome: "Ana", pin: "123456" }).pin, undefined);
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "123456" }), {});
  assert.equal(E.PIN_MIN, 6);
  assert.equal(E.PIN_MAX, 6);
});

test("carregado por vm como no admin.html, o formulário recusa PIN de 4 números", () => {
  const janela = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "public", "equipe.js"), "utf8"), { window: janela });
  const N = janela.Equipe;
  assert.ok(N, "window.Equipe existe");
  assert.equal(N.validarFuncionario({ nome: "Ana", pin: "1234" }).pin, "O PIN tem 6 números.");
  assert.deepEqual(Object.keys(N.validarFuncionario({ nome: "Ana", pin: "123456" })), []);
});

test("nome repetido é recusado, sem diferenciar maiúscula, exceto o próprio na edição", () => {
  // A lista agora vem do servidor (GET /api/equipe/usuarios).
  const lista = [{ id: "u1", nome: "Ana", papelId: "p1", ativo: true }];
  assert.equal(E.validarFuncionario({ nome: "ana", pin: "999999" }, { lista }).nome, "Já tem uma pessoa com esse nome.");
  assert.deepEqual(E.validarFuncionario({ nome: "Ana", pin: "" }, { lista, ignorarId: "u1", pinOpcional: true }), {});
});

test("sem aparelho de exemplo: o app do garçom ainda não existe (T-05.07)", () => {
  assert.deepEqual(E.novoEstado().aparelhos, []);
  // As operações seguem prontas para quando o app chegar.
  const est = { aparelhos: [{ id: "ap1", nome: "Android 34" }] };
  assert.equal(E.renomearAparelho(est, "ap1", "  Salão 1 ").aparelhos[0].nome, "Salão 1");
  assert.equal(E.desconectarAparelho(est, "ap1").aparelhos.length, 0);
});

test("cartão Aparelhos tem o selo Em breve e o botão de conectar travado", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
  const ini = html.indexOf('aria-labelledby="eqApTitulo"');
  const cartao = html.slice(ini, html.indexOf("</section>", ini));
  assert.match(cartao, /id="eqApEmBreve"[^>]*>Em breve</);
  assert.match(cartao, /<button[^>]*id="btnEqConectar"[^>]*disabled/);
  assert.ok(cartao.includes("Por enquanto, cada pessoa usa o painel com o próprio PIN."));
  assert.ok(!cartao.includes("Android 34"));
});

test("código de conexão tem 8 caracteres sem 0, O, 1 e I, e a contagem formata mm:ss", () => {
  const cod = E.gerarCodigo();
  assert.match(cod, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(E.formatarContagem(600), "10:00");
  assert.equal(E.formatarContagem(59), "00:59");
  assert.equal(E.formatarContagem(-3), "00:00");
});

test("a tela tem os ganchos que o equipe.js usa e carrega o script", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
  ["aba-equipe", "eqFuncLista", "eqFuncVazio", "eqFuncResumo", "btnEqAdicionar", "eqEditPapel", "eqEditPin",
    "eqApLista", "eqApVazio", "btnEqConectar", "eqEditarOverlay", "eqEditForm", "eqRenomearOverlay",
    "eqRenForm", "eqConectarOverlay", "eqConCodigo", "eqConValidade"].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), "falta #" + id);
  });
  assert.ok(html.includes('<script src="equipe.js" defer></script>'));
  assert.ok(html.includes('data-aba="equipe"'));
});

// Ligar a Equipe pela primeira vez pede nome e PIN do Admin (D-02); religar com
// Admin ativo não pede nada (D-40).
test("estadoLigar: PIN de 5 dígitos erra, 6 dígitos fica pronto, e religar não pede nada", () => {
  const curto = E.estadoLigar({ nome: "Ana", pin: "12345" });
  assert.equal(curto.pronto, false);
  assert.equal(curto.erros.pin, "O PIN tem 6 números.");
  assert.deepEqual(E.estadoLigar({ nome: "Ana", pin: "123456" }), { pronto: true, erros: {} });
  assert.equal(E.estadoLigar({ nome: " ", pin: "123456" }).erros.nome, "Informe o nome.");
  assert.deepEqual(E.estadoLigar({ nome: "", pin: "" }, { religar: true }), { pronto: true, erros: {} });
});

test("a tela tem a chave de ligar, o cartão de ligar e o bloco da Equipe ligada", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "public", "admin.html"), "utf8");
  ["eqInterruptor", "eqInterruptorTexto", "eqLigarCard", "eqLigarForm", "eqLigarNome", "eqLigarPin",
    "eqLigarCampos", "eqLigada", "eqCarregando"].forEach((id) => {
    assert.ok(html.includes('id="' + id + '"'), "falta #" + id);
  });
  assert.match(html, /id="eqInterruptor"[^>]*role="switch"/);
});

// Quem tem histórico é desativado; quem nunca fez nada pode ser excluído (D-11).
test("acaoRemover e a ação da linha seguem histórico, situação e bloqueio", () => {
  assert.equal(E.acaoRemover({ temHistorico: true }), "desativar");
  assert.equal(E.acaoRemover({ temHistorico: false }), "excluir");
  assert.equal(E.acaoDaLinha({ ativo: true, bloqueado: false, temHistorico: true }), "desativar");
  assert.equal(E.acaoDaLinha({ ativo: true, bloqueado: false, temHistorico: false }), "excluir");
  assert.equal(E.acaoDaLinha({ ativo: false, bloqueado: false, temHistorico: true }), "ativar");
  assert.equal(E.acaoDaLinha({ ativo: true, bloqueado: true, temHistorico: true }), "desbloquear");
});

test("o único Admin ativo não tem botão de remover (D-11), mas ainda pode ser liberado", () => {
  const papeis = [{ id: "pa", admin: true }, { id: "pb", admin: false }];
  const dora = { id: "d", papelId: "pa", ativo: true, bloqueado: false, temHistorico: false };
  const ana = { id: "a", papelId: "pb", ativo: true, bloqueado: false, temHistorico: true };
  assert.equal(E.acaoDaLinha(dora, { pessoas: [dora, ana], papeis }), null);
  assert.equal(E.acaoDaLinha(ana, { pessoas: [dora, ana], papeis }), "desativar");
  const bia = { id: "b", papelId: "pa", ativo: true, bloqueado: false, temHistorico: false };
  assert.equal(E.acaoDaLinha(dora, { pessoas: [dora, bia], papeis }), "excluir");
  assert.equal(E.acaoDaLinha(Object.assign({}, dora, { bloqueado: true }), { pessoas: [dora], papeis }), "desbloquear");
});

test("resumoPessoas conta ativas e inativas no singular e no plural", () => {
  assert.equal(E.resumoPessoas([{ ativo: true }, { ativo: true }, { ativo: false }]), "2 ativas e 1 inativa");
  assert.equal(E.resumoPessoas([{ ativo: true }]), "1 ativa");
  assert.equal(E.resumoPessoas([]), "Ninguém cadastrado ainda");
});

test("a tela não guarda pessoas na memória: nada de adicionar, editar ou excluir local", () => {
  ["adicionarFuncionario", "editarFuncionario", "excluirFuncionario", "alternarAtivo"].forEach((f) => {
    assert.equal(E[f], undefined, f + " ainda existe");
  });
  const fonte = fs.readFileSync(path.join(__dirname, "..", "public", "equipe.js"), "utf8");
  ["/api/equipe/usuarios", "/desativar", "/ativar", "/desbloquear"].forEach((rota) => assert.ok(fonte.includes(rota), rota));
});
