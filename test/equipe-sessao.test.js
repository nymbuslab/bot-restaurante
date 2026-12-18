// Modal de identificação da Equipe (T-05.01): lógica pura do equipe-sessao.js.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const S = require("../public/equipe-sessao");

test("filtrarPessoas acha pelo trecho do nome, sem acento e sem caixa", () => {
  assert.deepEqual(S.filtrarPessoas([{ nome: "Ana" }, { nome: "Bruno" }], "an"), [{ nome: "Ana" }]);
  assert.deepEqual(S.filtrarPessoas([{ nome: "Ana" }, { nome: "Bruno" }], "  "), [{ nome: "Ana" }, { nome: "Bruno" }]);
  assert.deepEqual(S.filtrarPessoas([{ nome: "Glória" }, { nome: "Gil" }], "GLO"), [{ nome: "Glória" }]);
  assert.deepEqual(S.filtrarPessoas([{ nome: "Ana" }], "x"), []);
});

test("mensagemIdentificacao: bloqueio, tentativas restantes e erro do servidor", () => {
  assert.match(S.mensagemIdentificacao({ bloqueado: true }).texto, /bloquead/i);
  assert.equal(S.mensagemIdentificacao({ bloqueado: true }).tipo, "bloqueio");
  const comHora = S.mensagemIdentificacao({ bloqueado: true, nome: "Bruno", bloqueadoAte: "2026-12-11T00:19:00Z" });
  assert.match(comHora.texto, /^Bruno está bloqueado até 21:19\./);
  assert.match(comHora.texto, /Admin/);

  assert.equal(S.mensagemIdentificacao({ tentativas: 3 }).texto, "PIN incorreto. Restam 2 tentativas antes do bloqueio.");
  assert.equal(S.mensagemIdentificacao({ tentativas: 4 }).texto, "PIN incorreto. Resta 1 tentativa antes do bloqueio.");
  assert.equal(S.mensagemIdentificacao({ tentativas: 3 }).tipo, "erro");
  assert.equal(S.mensagemIdentificacao({ erro: "Falhou." }).texto, "Falhou.");
  assert.equal(S.mensagemIdentificacao({}).texto, "Não foi possível identificar. Tente de novo.");
});

test("iniciais de uma ou duas palavras", () => {
  assert.equal(S.iniciais("Bruno Lima"), "BL");
  assert.equal(S.iniciais("Ana"), "A");
  assert.equal(S.iniciais("  maria da  silva "), "MS");
});

// Várias requisições levam 428 ao mesmo tempo (o painel carrega tudo junto):
// abre UM modal e todas esperam a mesma identificação.
test("portão abre um modal só para pedidos simultâneos e reabre depois", async () => {
  let aberturas = 0;
  let concluir;
  const portao = S.criarPortao(() => {
    aberturas++;
    return new Promise((r) => { concluir = r; });
  });
  const a = portao();
  const b = portao();
  assert.equal(aberturas, 1);
  assert.equal(a, b);
  concluir(true);
  assert.equal(await a, true);
  await Promise.resolve();
  portao();
  assert.equal(aberturas, 2);
});

function resposta(status, corpo) {
  return { status, clone: () => ({ json: async () => corpo }) };
}

test("comIdentificacao reenvia a requisição original depois de identificar", async () => {
  const chamadas = [];
  const respostas = [resposta(428, { codigo: "identificacao_necessaria" }), resposta(200, { ok: true })];
  let pediu = 0;
  const r = await S.comIdentificacao(
    () => { chamadas.push("fazer"); return Promise.resolve(respostas.shift()); },
    async () => { pediu++; return true; }
  );
  assert.equal(pediu, 1);
  assert.deepEqual(chamadas, ["fazer", "fazer"]);
  assert.equal(r.status, 200);
});

test("comIdentificacao não mexe em 428 de outro motivo nem em resposta comum", async () => {
  let pediu = 0;
  const pedir = async () => { pediu++; return true; };
  const termos = await S.comIdentificacao(async () => resposta(428, { codigo: "termos_pendentes" }), pedir);
  assert.equal(termos.status, 428);
  const ok = await S.comIdentificacao(async () => resposta(200, {}), pedir);
  assert.equal(ok.status, 200);
  assert.equal(pediu, 0);
});

test("comIdentificacao devolve o 428 se a identificação não aconteceu", async () => {
  let fez = 0;
  const r = await S.comIdentificacao(
    async () => { fez++; return resposta(428, { codigo: "identificacao_necessaria" }); },
    async () => false
  );
  assert.equal(fez, 1);
  assert.equal(r.status, 428);
});

// Achado na homologação de 2026-12-17: uma consulta automática saiu sem a pessoa,
// a identificação terminou enquanto ela viajava e o 428 atrasado reabriu o modal
// com a Dora já identificada. Identificou depois do envio: só repete, sem modal.
test("comIdentificacao: 428 de requisição enviada antes de identificar só repete", async () => {
  let versao = 0;
  let pediu = 0;
  const respostas = [resposta(428, { codigo: "identificacao_necessaria" }), resposta(200, { ok: true })];
  const r = await S.comIdentificacao(
    async () => { const resp = respostas.shift(); if (resp.status === 428) versao++; return resp; },
    async () => { pediu++; return true; },
    () => versao
  );
  assert.equal(pediu, 0);
  assert.equal(r.status, 200);
  // Sem identificação no meio do caminho, o modal abre como sempre.
  const r2 = await S.comIdentificacao(
    async () => resposta(428, { codigo: "identificacao_necessaria" }),
    async () => { pediu++; return false; },
    () => versao
  );
  assert.equal(pediu, 1);
  assert.equal(r2.status, 428);
});

// PIN errado responde 401 com `tentativas`. Repetir esse pedido como se fosse
// token vencido gastava duas tentativas por PIN digitado (achado na homologação).
test("deveRenovarSessao: 401 de PIN errado não renova nem repete; 401 comum renova", () => {
  assert.equal(S.deveRenovarSessao(401, { erro: "PIN incorreto.", tentativas: 1 }), false);
  assert.equal(S.deveRenovarSessao(401, { erro: "Não autorizado" }), true);
  assert.equal(S.deveRenovarSessao(401, null), true);
  assert.equal(S.deveRenovarSessao(200, {}), false);
  assert.equal(S.deveRenovarSessao(423, { bloqueadoAte: "x" }), false);
});

// Quem digita o nome inteiro em vez de clicar na lista também fica escolhido
// (achado na homologação: o PIN completo não fazia nada, sem aviso).
test("resolverPessoa: nome igual ou um único achado viram a escolha", () => {
  const lista = [{ id: "1", nome: "Ana" }, { id: "2", nome: "Bruno" }, { id: "3", nome: "Anabela" }];
  assert.equal(S.resolverPessoa(lista, "bruno").id, "2");
  assert.equal(S.resolverPessoa(lista, " ANA ").id, "1", "nome igual vence mesmo com outro que começa igual");
  assert.equal(S.resolverPessoa(lista, "bel").id, "3");
  assert.equal(S.resolverPessoa(lista, "an"), null, "dois achados: nenhuma escolha");
  assert.equal(S.resolverPessoa(lista, ""), null);
});

// T-05.08: Esqueci meu PIN (D-37). Só o Admin recupera, com a senha do e-mail.
test("validarRecuperacao pede a senha e o PIN de 6 números", () => {
  assert.deepEqual(S.validarRecuperacao({ senha: "", pin: "123456" }), { senha: "Digite a senha do e-mail da loja." });
  assert.deepEqual(S.validarRecuperacao({ senha: "x", pin: "12a" }), { pin: "O PIN novo tem 6 números." });
  assert.deepEqual(S.validarRecuperacao({ senha: "segredo", pin: "123456" }), {});
  assert.deepEqual(Object.keys(S.validarRecuperacao({})).sort(), ["pin", "senha"]);
});

test("o modal de identificação tem o link e a tela de PIN novo", () => {
  const html = require("fs").readFileSync(require("path").join(__dirname, "..", "public", "admin.html"), "utf8");
  ["eqIdentEsqueci", "eqRecForm", "eqRecSenha", "eqRecSenhaErro", "eqRecCelulas", "eqRecPin", "eqRecPinErro",
    "eqRecErro", "eqRecSalvar", "eqRecVoltar"].forEach((id) => assert.ok(html.includes('id="' + id + '"'), id));
  assert.ok(html.includes("Criar um PIN novo"));
});

test("senha errada na recuperação não renova a sessão nem manda a senha de novo", () => {
  assert.equal(S.deveRenovarSessao(401, { erro: "Senha incorreta.", codigo: "senha_incorreta" }), false);
  const fonte = require("fs").readFileSync(require("path").join(__dirname, "..", "src", "servidor.js"), "utf8");
  const rota = fonte.slice(fonte.indexOf('app.post("/api/equipe/recuperar-pin"'));
  assert.match(rota.slice(0, rota.indexOf("\n});")), /status\(401\)\.json\(\{[^}]*codigo: "senha_incorreta"/);
});
