const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Planos = require("../public/planos");

const publico = path.join(__dirname, "..", "public");
const html = fs.readFileSync(path.join(publico, "index.html"), "utf8");
const script = fs.readFileSync(path.join(publico, "landing.js"), "utf8");

// Executa o script público sem rede. A ausência de fetch também protege a simulação
// contra o envio acidental de pedidos a partir da página de apresentação.
function iniciar(planos = Planos) {
  const elemento = () => ({
    children: [],
    firstElementChild: {},
    append(filho) {
      this.children.push(filho);
    },
    setAttribute() {},
  });
  const ids = Object.fromEntries([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, elemento()]));
  const precos = [...html.matchAll(/data-mensalidade="([^"]+)"/g)].map(([, mensalidade]) => ({
    dataset: { mensalidade },
  }));
  const formas = [elemento(), elemento()];
  const document = {
    cookie: "",
    getElementById: (id) => ids[id],
    createElement: elemento,
    addEventListener() {},
    querySelector: () => ({ cloneNode: elemento }),
    querySelectorAll: (seletor) =>
      ({ "[data-mensalidade]": precos, ".formas button": formas })[seletor] || [],
  };
  const matchMedia = () => ({ matches: true });
  vm.runInNewContext(script, { document, window: { matchMedia }, matchMedia, Planos: planos });
  return { ids, precos, formas };
}

test("landing informa a exigência de cartão, o início da cobrança e os destinos da conta", () => {
  assert.match(html, /Cartão obrigatório/i);
  assert.match(html, /8º dia/);
  assert.doesNotMatch(html, /sem cartão/i);
  for (const destino of ["login", "cadastro", "termos", "privacidade"]) {
    assert.ok(html.includes('href="' + destino + '.html"'));
  }
});

test("landing reflete um reajuste do checkout nos planos e na comparação de comissões", () => {
  const { ids, precos } = iniciar({
    infoDoPlano: (chave) => ({ valorMes: { essencial: 85, completo: 120 }[chave] }),
  });
  assert.deepEqual(precos.map((p) => p.textContent).sort(), ["120", "120", "85"]);
  ids.vendas.value = 1000;
  for (const [taxa, esperado] of [
    [12, /Mesmo custo/],
    [0, /120,00 a mais/],
    [15, /30,00 a menos/],
  ]) {
    ids.percentual.value = taxa;
    ids.percentual.oninput();
    assert.match(ids.resultado.textContent, esperado);
  }
});

test("demonstração soma adicional por unidade, cobra um frete e permite refazer o pedido", () => {
  const { ids, formas } = iniciar();
  assert.equal(ids.opcoes.children.length, 5);
  ids.aumentar.onclick();
  ids.extra.checked = true;
  ids.extra.onchange();
  formas[1].onclick();
  ids.enviar.onclick();
  assert.match(ids.confirmado.textContent, /82,80/);
  assert.equal(ids.enviar.disabled, true);
  formas[0].onclick();
  assert.match(ids.soma.textContent, /77,80/);
  assert.equal(ids.enviar.disabled, false);
  assert.equal(ids.confirmado.textContent, "");
});
