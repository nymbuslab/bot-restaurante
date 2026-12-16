// Chrome e Playwright. Por padrão tudo é local. Com --publicado, apenas GET
// de recursos estáticos vai ao domínio. Todas as APIs continuam interceptadas.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const raiz = path.resolve(__dirname, "../public");
const publicado = process.argv.includes("--publicado");
const origem = publicado ? "https://pedidos.nymbuslab.com.br" : "https://teste.invalid";

async function testar(browser, width) {
  const p = await browser.newPage({
    viewport: {width, height: width < 600 ? 844 : 960},
    reducedMotion: "reduce", locale: "pt-BR", serviceWorkers: "block"
  });
  const erros = [];
  let resposta = "rede", envios = 0;
  p.on("pageerror", erro => erros.push(erro.message));
  p.setDefaultTimeout(publicado ? 12000 : 3500);
  await p.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origem) return route.abort();
    const local = url.pathname;
    if (local === "/api/plataforma/publico") return route.fulfill({json:{razaoSocial:"Empresa de exemplo"}});
    if (local === "/api/refresh") return route.fulfill({status:401,json:{}});
    if (local === "/api/redefinir-senha") {
      envios++;
      assert.equal(req.method(), "POST");
      assert.deepEqual(req.postDataJSON(), {token:"exemplo", novaSenha:"senha-de-teste"});
      if (resposta === "rede") return route.abort();
      if (resposta === "expirado") return route.fulfill({status:400,json:{erro:"Link inválido ou expirado. Solicite um novo."}});
      if (resposta === "limite") return route.fulfill({status:429,body:""});
      await new Promise(resolve => setTimeout(resolve,100));
      return route.fulfill({json:{ok:true}});
    }
    if (req.method() !== "GET" || local.startsWith("/api/")) return route.abort();
    if (publicado) return route.continue();
    const arquivo = path.join(raiz,local === "/redefinir-senha" ? "/redefinir-senha.html" : local);
    if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo)) return route.abort();
    return route.fulfill({path:arquivo});
  });
  const abrir = async pagina => {
    const r = await p.goto(origem + "/" + pagina);
    assert.equal(r.status(),200);
    await p.evaluate(()=>document.fonts.ready);
  };
  const conferir = async tela => {
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth <= innerWidth), tela + " em " + width);
    if (!publicado && [390,1440].includes(width) && process.argv.includes("--capturas")) {
      await p.screenshot({path:path.resolve(__dirname,"../design/canvas/documentos-acesso/implementado-"+tela+"-"+width+".png"),animations:"disabled"});
    }
  };
  const preencher = async () => {
    await p.fill("#senha","senha-de-teste");
    await p.fill("#senha2","senha-de-teste");
  };
  try {
    for(const [id,total] of [["termos",14],["privacidade",11]]) {
      await abrir(id+".html");
      assert.equal(await p.locator("#lista a").count(),total);
      assert.match(await p.locator(".lp-termos-assinatura").innerText(),/Empresa de exemplo/);
      await conferir(id);
      if (width <= 900) {
        await p.click("#indice");
        await p.keyboard.press("Escape");
        assert.equal(await p.isVisible("#lista"),false);
        await p.click("#indice");
      }
      await p.click('#lista a[href="#secao-4"]');
      await p.waitForSelector('#lista a[aria-current][href="#secao-4"]',{state:"attached"});
      const y = await p.locator("#secao-4").evaluate(e=>e.getBoundingClientRect().top);
      assert.ok(y>=0 && y<150, "Posição do título "+y);
      await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
      await p.waitForSelector('#lista a[aria-current][href="#secao-'+total+'"]',{state:"attached"});
    }
    await abrir("cadastro.html");
    await p.click('[data-doc="termos"]');
    const frame = p.frameLocator("#docModalFrame");
    await frame.locator("#t-assinatura").waitFor({state:"attached"});
    assert.ok(await frame.locator("header").isHidden());
    await frame.locator('article a[href*="privacidade.html"]').first().click();
    await frame.locator("#p-assinatura").waitFor({state:"attached"});
    await p.waitForFunction(()=>document.getElementById("docModalTitulo").textContent.includes("Privacidade"));
    assert.ok(await frame.locator("header").isHidden());
    await conferir("modal");
    await p.click("#docModalFechar");
    await p.click('[data-doc="termos"]');
    await frame.locator("#t-assinatura").waitFor({state:"attached"});
    await p.click("#docModalAceitar");
    assert.ok(await p.isChecked("#aceiteTermos"));
    await abrir("redefinir-senha");
    assert.ok(await p.isHidden("#formReset"));
    await conferir("invalido");
    await abrir("redefinir-senha?token=exemplo");
    assert.ok(await p.evaluate(()=>document.querySelector(".arte img").naturalWidth>0));
    await conferir("senha");
    await p.fill("#senha","abc");
    await p.click("#btnReset");
    assert.equal(await p.getAttribute("#senha","aria-invalid"),"true");
    await p.fill("#senha","senha-de-teste");
    await p.click("#btnReset");
    assert.equal(await p.getAttribute("#senha2","aria-invalid"),"true");
    assert.equal(envios,0);
    await preencher();
    await p.click('[aria-controls="senha"]');
    assert.equal(await p.getAttribute("#senha","type"),"text");
    await p.click("#btnReset");
    await p.waitForSelector("#erro:not(:empty)");
    await conferir("rede");
    resposta = "limite";
    await p.click("#btnReset");
    await p.waitForFunction(()=>document.getElementById("erro").textContent.includes("Aguarde"));
    resposta = "expirado";
    await p.click("#btnReset");
    await p.waitForSelector("#formReset",{state:"hidden"});
    assert.equal(await p.inputValue("#senha"),"");
    resposta = "sucesso";
    await abrir("redefinir-senha?token=exemplo");
    await preencher();
    await p.evaluate(()=>{
      const form = document.getElementById("formReset");
      form.requestSubmit();
      form.requestSubmit();
    });
    await p.waitForSelector("#concluido");
    assert.equal(envios,4);
    await conferir("sucesso");
    if(width===390 || width===1440) await p.waitForURL(origem+"/login.html");
    assert.deepEqual(erros,[]);
    console.log(width,"ok");
  } finally { await p.close(); }
}

(async()=>{
  const browser = await chromium.launch({channel:"chrome"});
  try {
    for (const largura of publicado ? [390,1440] : [1440,390,320,360,540,768,901,1024,1280]) await testar(browser,largura);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
