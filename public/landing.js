// Já logado? O cookie de presença "sess" (legível) indica sessão ativa. Se houver,
// tenta retomar via /api/refresh e vai direto pro painel — o dono logado não fica
// na landing pública. Após logout o cookie some e a landing volta ao normal.
(function retomarSessao() {
  var temSessao = document.cookie.split(";").some(function (c) {
    return c.trim() === "sess=1";
  });
  if (!temSessao) return;
  fetch("/api/refresh", { method: "POST" })
    .then(function (r) {
      if (!r.ok) return;
      // Onboarding incompleto → retoma o cadastro; senão, painel (espelha o login).
      return r.json().then(function (d) {
        location.replace(d && d.onboardingConcluido === false ? "cadastro.html" : "admin.html");
      });
    })
    .catch(function () {
      /* fica na landing */
    });
})();

// Reveal ao rolar: adiciona .visivel quando o bloco entra na tela.
// Respeita prefers-reduced-motion (mostra tudo direto, sem animação).
(function () {
  var reduz = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var alvos = document.querySelectorAll(".lp-reveal");
  if (reduz || !("IntersectionObserver" in window)) {
    alvos.forEach(function (el) {
      el.classList.add("visivel");
    });
    return;
  }
  var obs = new IntersectionObserver(
    function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("visivel");
          obs.unobserve(e.target);
        }
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
  );
  alvos.forEach(function (el) {
    obs.observe(el);
  });
})();

// Demonstrações locais, sem envio de pedidos ou pagamentos.
(function iniciarPagina() {
  const buscar = (id) => document.getElementById(id);
  const dinheiro = (valor) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const mensalidade = Planos.infoDoPlano("completo").valorMes;
  document.querySelectorAll("[data-mensalidade]").forEach((el) => {
    el.textContent = Planos.infoDoPlano(el.dataset.mensalidade).valorMes.toLocaleString("pt-BR");
  });
  const segmentos = [
    [
      "Hamburgueria",
      "Brasa Burger",
      "Duplo da casa",
      "Dois hambúrgueres, cheddar, cebola roxa e molho da casa.",
      34.9,
      "1568901346375-23c9450c58cd",
    ],
    [
      "Pizzaria",
      "Forno Alto",
      "Pizza da casa",
      "Massa de longa fermentação, molho de tomate, queijo e manjericão.",
      54.9,
      "1565299624946-b28f40a0ae38",
    ],
    [
      "Bar",
      "Bar da Vila",
      "Trio de drinques",
      "Três coquetéis de frutas da estação com gelo e hortelã.",
      45,
      "1551024709-8f23befc6f87",
    ],
    [
      "Restaurante",
      "Mesa 12",
      "Costela ao molho",
      "Costela assada, batata rústica e molho barbecue.",
      59.9,
      "1544025162-d76694265947",
    ],
    [
      "Lanchonete",
      "Ponto do Lanche",
      "Sanduíche natural",
      "Pão integral com folhas frescas, tomate e queijo.",
      19.9,
      "1553909489-cd47e0907980",
    ],
  ];
  let atual = 0,
    quantidade = 1,
    passo = 0,
    entrega = false;
  const movimento = matchMedia("(prefers-reduced-motion: reduce)");
  function animar(elemento) {
    if (!movimento.matches)
      elemento.animate(
        [
          { opacity: 0.35, transform: "translateY(10px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 340, easing: "ease-out" },
      );
  }
  const extras = ["Bacon crocante", "Borda recheada", "Porção de frutas", "Batata extra", "Queijo extra"];
  function atualizar() {
    const [, loja, prato, descricao, preco, foto] = segmentos[atual];
    const base = quantidade * Math.round(preco * 100);
    const adicional = buscar("extra").checked ? 400 * quantidade : 0;
    const total = base + adicional + (entrega ? 500 : 0);
    buscar("loja").textContent = buscar("casa").textContent = loja;
    buscar("nome").textContent = buscar("produto").textContent = prato;
    buscar("descricao").textContent = descricao;
    buscar("prato").src = buscar("imagem").src = "assets/inicio/" + foto + ".jpg";
    buscar("prato").alt = prato;
    buscar("valor").textContent = dinheiro(base / 100);
    buscar("total").textContent = dinheiro(total / 100);
    buscar("item").title = [adicional ? extras[atual] : "", entrega ? "Entrega" : "Retirada"]
      .filter(Boolean)
      .join(" · ");
    buscar("item").textContent =
      quantidade + "x " + prato + (adicional ? " + extra" : "") + (entrega ? " + frete" : "");
    buscar("qtd").textContent = buscar("unidades").textContent = quantidade;
    buscar("menos").disabled = buscar("reduzir").disabled = quantidade === 1;
    buscar("mais").disabled = buscar("aumentar").disabled = quantidade === 9;
    buscar("numero").textContent = "Pedido #04" + (2 + atual);
    buscar("aviso").textContent = "Novo pedido #04" + (2 + atual);
    buscar("unitario").textContent = dinheiro(preco) + " cada";
    buscar("adicional").textContent = extras[atual] + (quantidade > 1 ? " por item" : "");
    buscar("frete").textContent = entrega ? "Entrega · R$ 5,00" : "Retirada no balcão";
    buscar("soma").textContent = dinheiro(total / 100);
    buscar("confirmado").textContent = "";
    buscar("enviar").disabled = false;
  }
  segmentos.forEach(([tipo, , , , , foto], indice) => {
    const botao = document.createElement("button");
    botao.innerHTML = '<img alt="" width="44" height="44" src="assets/inicio/' + foto + '.jpg">' + tipo;
    botao.setAttribute("aria-pressed", indice === 0);
    botao.onclick = () => {
      buscar("opcoes").children[atual].setAttribute("aria-pressed", false);
      atual = indice;
      quantidade = 1;
      buscar("extra").checked = false;
      botao.setAttribute("aria-pressed", true);
      atualizar();
      [buscar("prato"), document.querySelector(".papel"), document.querySelector(".aviso")].forEach(animar);
      if (matchMedia("(max-width:780px)").matches) buscar("palco").scrollIntoView({ block: "center" });
    };
    buscar("opcoes").append(botao);
  });
  for (const id of ["menos", "reduzir"])
    buscar(id).onclick = () => {
      quantidade--;
      atualizar();
    };
  for (const id of ["mais", "aumentar"])
    buscar(id).onclick = () => {
      quantidade++;
      atualizar();
    };
  buscar("adicionar").onclick = () => {
    document.querySelector(".pedido").scrollIntoView({ block: "center" });
    buscar("extra").focus({ preventScroll: true });
  };
  buscar("extra").onchange = atualizar;
  const formas = [...document.querySelectorAll(".formas button")];
  formas.forEach(
    (botao, i) =>
      (botao.onclick = () => {
        entrega = i === 1;
        formas.forEach((el) => el.setAttribute("aria-pressed", el === botao));
        atualizar();
      }),
  );
  buscar("enviar").onclick = () => {
    buscar("confirmado").textContent =
      buscar("numero").textContent +
      " recebido no painel. Total de " +
      buscar("soma").textContent +
      ". Nenhum pedido real foi enviado.";
    buscar("enviar").disabled = true;
    animar(buscar("confirmado"));
  };
  const passos = [...buscar("passos").children];
  const turnos = [
    [
      "Venda no balcão",
      "Registre os itens no PDV e receba o pagamento.",
      "Duplo da casa",
      "R$ 34,90",
      "Suco de laranja",
      "R$ 8,00",
      "Total recebido",
      "R$ 42,90",
    ],
    [
      "Mesa 08",
      "Lance outra rodada na mesma conta e imprima a comanda.",
      "2 × Duplo da casa",
      "R$ 69,80",
      "3 × Suco de laranja",
      "R$ 24,00",
      "Conta da mesa",
      "R$ 93,80",
    ],
    [
      "Fechamento do caixa",
      "Confira quanto entrou em cada forma de pagamento ao fim do turno.",
      "Pix",
      "R$ 93,80",
      "Dinheiro",
      "R$ 42,90",
      "Vendas recebidas",
      "R$ 136,70",
    ],
    [
      "Controle de estoque",
      "Acompanhe a baixa dos itens vendidos no balcão e nas mesas.",
      "Sucos no início",
      "24 un.",
      "Sucos vendidos",
      "4 un.",
      "Saldo em estoque",
      "20 un.",
    ],
    [
      "Vendas a prazo",
      "Consulte o saldo do cliente e registre os recebimentos.",
      "Saldo anterior",
      "R$ 85,00",
      "Pagamento parcial",
      "R$ 50,00",
      "Falta receber",
      "R$ 35,00",
    ],
  ];
  function mostrarPasso(indice) {
    passo = indice;
    passos.forEach((botao, i) => botao.setAttribute("aria-pressed", i === indice));
    const [titulo, descricao, ...valores] = turnos[indice];
    buscar("cena").innerHTML =
      "<small>Exemplo de atendimento</small><h3>" +
      titulo +
      "</h3><p>" +
      descricao +
      "</p>" +
      [0, 2, 4]
        .map((n) => '<div class="linha"><span>' + valores[n] + "</span><b>" + valores[n + 1] + "</b></div>")
        .join("");
    buscar("avancar").firstElementChild.textContent =
      "Ver " + ["mesas", "caixa", "estoque", "contas a receber", "balcão"][indice];
  }
  passos.forEach(
    (botao, i) =>
      (botao.onclick = () => {
        mostrarPasso(i);
        if (matchMedia("(max-width:780px)").matches) buscar("cena").scrollIntoView({ block: "center" });
      }),
  );
  buscar("avancar").onclick = () => mostrarPasso((passo + 1) % passos.length);
  mostrarPasso(0);
  function calcular() {
    const vendas = Number(buscar("vendas").value);
    const taxa = Number(buscar("percentual").value);
    const diferenca = (vendas * taxa - Math.round(mensalidade * 100)) / 100;
    buscar("volume").textContent = dinheiro(vendas);
    buscar("taxa").textContent = taxa + "%";
    buscar("resultado").textContent =
      diferenca === 0
        ? "Mesmo custo mensal"
        : dinheiro(Math.abs(diferenca)) + (diferenca > 0 ? " a menos por mês" : " a mais por mês");
  }
  buscar("percentual").oninput = buscar("vendas").oninput = calcular;
  function menu(aberto) {
    buscar("menu").setAttribute("aria-expanded", aberto);
    buscar("links").classList.toggle("aberto", aberto);
  }
  buscar("menu").onclick = () => menu(!buscar("links").classList.contains("aberto"));
  buscar("links").onclick = () => menu(false);
  document.addEventListener("keydown", (evento) => {
    if (evento.key === "Escape" && buscar("links").classList.contains("aberto")) {
      menu(false);
      buscar("menu").focus();
    }
  });
  buscar("links").append(document.querySelector(".acessos a").cloneNode(true));
  atualizar();
  calcular();
})();
