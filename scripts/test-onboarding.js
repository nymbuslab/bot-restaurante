// Execute com Playwright disponível no Node e Chrome instalado.
// O navegador lê somente arquivos locais. Sessão, CEP, servidor e Stripe são simulados.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const raiz = path.resolve(__dirname, "../public");
const origem = "https://onboarding.test";

async function percorrer(browser, largura) {
  const pagina = await browser.newPage({
    viewport: {width: largura, height: largura < 600 ? 844 : 960},
    reducedMotion: "reduce", locale: "pt-BR"
  });
  pagina.setDefaultTimeout(3500);
  const erros = [];
  pagina.on("pageerror", e => { erros.push(e.message); console.error(e.message); });
  let falhaCartao = false, sessao = false, falhar = false, cadastros = 0, confirmacoes = 0;
  let config = {restaurante:{nome:"Casa Teste"}, atendimento:{}, pagamentos:["Dinheiro"], onboarding:{etapa:2, concluido:false}};
  await pagina.route("**/*", async rota => {
    const req = rota.request();
    const url = new URL(req.url());
    const responder = (json, status=200) => rota.fulfill({json,status});
    if (url.hostname === "js.stripe.com") return rota.fulfill({contentType:"application/javascript", body:`
      window.Stripe = () => ({
        elements: () => ({ create: () => ({
          mount: id => document.querySelector(id).innerHTML = '<label>Cartão de teste</label><div class="campo"><input disabled value="•••• 4242" /></div>',
          on: (nome, fn) => { if(nome === "ready") fn(); }
        }) }),
        confirmSetup: async () => {
          if(!window.tentou) { window.tentou = true; return {error:{message:"Cartão recusado"}}; }
          return {setupIntent:{status:"succeeded", id:"simulado"}};
        }
      });`});
    if (url.origin !== origem) return rota.abort();
    const local = url.pathname;
    if (local === "/api/refresh" || local === "/api/login") {
      if (local === "/api/login") sessao = true;
      return responder({token:"simulado",onboardingConcluido:config.onboarding.concluido},sessao?200:401);
    }
    if (local === "/api/cadastro") {
      cadastros++;
      assert.equal(req.postDataJSON().aceite,true);
      assert.equal(req.postDataJSON().versaoTermos,"teste");
      return responder({ok:true});
    }
    if (local === "/api/cep/12345678") return responder({logradouro:"Rua Exemplo",cidade:"Cidade",uf:"SP",bairro:"Centro"});
    if (local === "/api/config") {
      if(req.method()==="PUT"){
        if(falhar) { falhar=false; return responder({},503); }
        config=req.postDataJSON();
      }
      return responder(config);
    }
    if (local === "/api/assinatura/setup-intent") {
      if (falhaCartao) { falhaCartao = false; return responder({},503); }
      return responder({});
    }
    if (local === "/api/assinatura/confirmar") {
      confirmacoes++;
      assert.deepEqual(req.postDataJSON(),{setupIntentId:"simulado",plano:"completo"});
      return responder({ok:true});
    }
    if (local === "/admin.html") return rota.fulfill({body:"Painel", contentType:"text/html"});
    if (!/^\/[a-z0-9_.\/-]+$/i.test(local) || local.includes("..")) return rota.abort();
    const arquivo = path.join(raiz,local);
    if (local === "/cadastro.html") return rota.fulfill({contentType:"text/html",body:fs.readFileSync(arquivo,"utf8").replace('data-termos-versao=""','data-termos-versao="teste"')});
    if (!fs.existsSync(arquivo) || !fs.statSync(arquivo).isFile()) return rota.abort();
    return rota.fulfill({path:arquivo});
  });
  const clicar = seletor => pagina.click(seletor);
  const preencher = (id,valor) => pagina.fill("#"+id,valor);
  const conferir = async (seletor,etapa) => {
    await pagina.waitForSelector(seletor);
    await pagina.evaluate(()=>document.fonts.ready);
    await pagina.evaluate(()=>Promise.all([...document.images].map(img=>img.decode())));
    if (etapa === 5) assert.ok(await pagina.locator(".co-plano-opt").first().evaluate(el=>el.clientWidth >= Math.min(innerWidth * .85, 320)));
    assert.ok(await pagina.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), "Rolagem horizontal "+largura+" etapa "+etapa);
    if (process.argv.includes("--capturas") && [390,1440].includes(largura)) {
      await pagina.screenshot({path:path.join(__dirname,"../design/canvas/onboarding-nymbus/validacao-"+largura+"-"+etapa+".png"),fullPage:true});
    }
  };
  try {
    await pagina.goto(origem+"/cadastro.html");
    await conferir("#btnCadastrar:enabled",1);
    await clicar("#btnCadastrar");
    assert.equal(await pagina.locator('[aria-invalid=true]').count(),5);
    await preencher("nome","Casa Teste");
    await preencher("email","teste@example.com");
    await preencher("senha","senha-ficticia");
    await preencher("senha2","senha-ficticia");
    await clicar("#olhoSenha");
    assert.equal(await pagina.getAttribute("#senha","type"),"text");
    await clicar("[data-doc=privacidade]");
    await pagina.keyboard.press("Escape");
    await clicar("[data-doc=termos]");
    await clicar("#docModalAceitar");
    await pagina.locator("#senha2").press("Enter");
    await conferir("#step2",2);
    assert.equal(cadastros,1);
    await clicar("#btnDados");
    assert.equal(await pagina.locator("#step2 [aria-invalid=true]").count(),4);
    await preencher("wizTel","11999999999");
    await preencher("wizCep","12345678");
    await pagina.waitForSelector("#wizNumero:focus");
    await preencher("wizNumero","25");
    await clicar("#btnDados");
    await conferir("#step3",3);
    assert.equal(config.restaurante.cidade,"Cidade");
    await clicar("#btnVoltar3");
    assert.equal(await pagina.inputValue("#wizNumero"),"25");
    await clicar("#btnDados");
    await pagina.waitForSelector("#step3");
    await pagina.reload();
    await pagina.waitForSelector("#step3");
    await pagina.check("#wh_fechado_dom");
    assert.ok(await pagina.isDisabled("#wh_abre_dom"));
    falhar=true;
    await clicar("#btnPularHorario");
    await pagina.waitForSelector("#erro3:not(:empty)");
    await clicar("#btnHorario");
    await conferir("#step4",4);
    assert.equal(config.horarios.dom.fechado,true);
    await preencher("wizTaxa","750");
    await clicar("#wizPagamentos label:nth-child(2)");
    falhar=true;
    await clicar("#btnPularEntrega");
    await pagina.waitForSelector("#erro4:not(:empty)");
    await clicar("#btnEntrega");
    await conferir("#co-btn:enabled",5);
    assert.equal(config.onboarding.concluido,true);
    assert.equal(config.atendimento.taxaEntrega,7.5);
    assert.ok(config.pagamentos.includes("PIX"));
    await clicar('[data-plano=completo]');
    await clicar("#co-btn");
    await pagina.waitForSelector("#co-erro:not(:empty)");
    assert.equal(confirmacoes,0);
    assert.ok(await pagina.isEnabled('[value=completo]'));
    await clicar("#co-btn");
    await conferir("#ativado",6);
    assert.equal(confirmacoes,1);
    await clicar("#ativado a");
    await pagina.waitForURL("**/admin.html?assinatura=ok");
    falhaCartao = true;
    await pagina.goto(origem+"/checkout.html?plano=completo");
    await clicar("#recarregar");
    await pagina.waitForSelector("#co-btn:enabled");
    assert.ok(await pagina.isChecked("[value=completo]"));
    await pagina.goto(origem+"/cadastro.html");
    await pagina.waitForURL("**/admin.html");
    config.onboarding = {concluido:false, etapa:3};
    await pagina.goto(origem+"/cadastro.html");
    await clicar("#btnPularHorario");
    await clicar("#btnPularEntrega");
    await pagina.waitForSelector("#co-btn:enabled");
    assert.ok(config.onboarding.concluido);
    // Isola as duas superfícies do painel sem carregar nenhum dado operacional.
    const painel = fs.readFileSync(path.join(raiz,"admin.html"),"utf8");
    const gate = painel.slice(painel.indexOf('<div id="gate-overlay"'),painel.indexOf("<!-- Modal de confirmação",painel.indexOf('<div id="gate-overlay"')));
    const termo = painel.match(/<dialog id="termosReaceite"[\s\S]*?<\/dialog>/)[0];
    await pagina.goto(origem+"/admin.html");
    await pagina.setContent('<!doctype html><link rel="stylesheet" href="/style.css">'+gate+termo);
    const app = fs.readFileSync(path.join(raiz,"app.js"),"utf8");
    const aplicarGate = app.slice(app.indexOf("function aplicarGate("),app.indexOf("\n}",app.indexOf("function aplicarGate("))+2);
    await pagina.addScriptTag({content:'const $ = id => document.getElementById(id); function iniciarCheckout() {} function abrirPortal() {} '+aplicarGate});
    await pagina.evaluate(()=>aplicarGate({acessoLiberado:false}));
    await conferir("#gate-overlay.primeiro-acesso",7);
    await pagina.evaluate(()=>aplicarGate({acessoLiberado:false,status:"past_due"}));
    assert.equal(await pagina.textContent("#gate-acao"),"Atualizar pagamento");
    await pagina.evaluate(()=>{aplicarGate({acessoLiberado:true});document.getElementById("termosReaceite").showModal()});
    await conferir("#termosReaceite",9);
    assert.ok(await pagina.evaluate(()=>{const el=document.getElementById("termosReaceite");return el.scrollWidth<=el.clientWidth}));
    assert.deepEqual(erros,[]);
    console.log(largura,"ok");
  } finally { await pagina.close(); }
}
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    for(const largura of [1440,390,320,360,540,768,901,1024,1280]) await percorrer(browser,largura);
  } finally { await browser.close(); }
})().catch(erro=>{console.error(erro);process.exitCode=1;});
