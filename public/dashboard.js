/* Dashboard de lucratividade. A API entrega os valores; aqui só há apresentação e interação. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Dashboard = api;
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  const PERIODOS = { hoje: "Hoje", ontem: "Ontem", "7dias": "Últimos 7 dias", "30dias": "Últimos 30 dias", mes: "Este mês", "12meses": "Últimos 12 meses" };
  const SERIES = [
    { id: "vendas", nome: "Vendas", cor: "var(--dash-vendas)", icone: "wallet" },
    { id: "custoTotal", nome: "Custos", cor: "var(--dash-custos)", icone: "receipt" },
    { id: "lucroBruto", nome: "Lucro bruto", cor: "var(--dash-lucro)", icone: "line" },
  ];
  const CORES = ["var(--accent-fg)", "var(--warning)", "var(--success)", "var(--secondary)", "var(--info)"];
  const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const dinheiro = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
  const porcentagem = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const esc = valor => String(valor ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const icon = nome => `<svg aria-hidden="true"><use href="#dash-ico-${nome}"/></svg>`;
  const moeda = valor => valor == null ? "—" : dinheiro.format(valor);
  const percentual = valor => valor == null ? "—" : `${porcentagem.format(valor)}%`;
  const quantidade = valor => valor == null ? "—" : numero.format(valor);
  const formatar = (valor, id) => id === "margemBruta" ? percentual(valor) : id === "unidades" ? quantidade(valor) : moeda(valor);

  function valorSerie(linha, id) {
    if (!linha) return null;
    return id === "vendas" ? linha.vendas : linha.lucratividade?.[id] ?? null;
  }

  function variacao(atual, anterior, margem = false) {
    if (atual == null || anterior == null || (!margem && anterior === 0)) return null;
    return margem ? atual - anterior : (atual - anterior) / Math.abs(anterior) * 100;
  }

  function intervaloValido(desde, ate, hoje) {
    const parse = s => {
      if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
      const d = new Date(`${s}T00:00:00Z`);
      return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s ? +d : NaN;
    };
    const de = parse(desde), fim = parse(ate);
    return Number.isFinite(de) && Number.isFinite(fim) && de <= fim && fim <= parse(hoje) && fim - de < 366 * 86400000;
  }

  function escalaGrafico(valores) {
    const presentes = valores.filter(Number.isFinite);
    const min = Math.min(0, ...presentes), max = Math.max(0, ...presentes);
    const amplitude = Math.max(max - min, 1);
    const base = 10 ** Math.floor(Math.log10(amplitude / 4));
    const passo = [1, 2, 2.5, 5, 10].map(n => n * base).find(n => n >= amplitude / 4);
    const inferior = Math.floor(min / passo) * passo;
    const superior = Math.ceil(max / passo) * passo;
    return { inferior, superior: superior === inferior ? inferior + passo : superior, passo };
  }

  function chaveRequisicao(periodo, personalizado, ordenar) {
    const qs = new URLSearchParams({ periodo });
    if (periodo === "personalizado") { qs.set("desde", personalizado.desde); qs.set("ate", personalizado.ate); }
    if (ordenar) qs.set("ordenar", ordenar);
    return `/api/dashboard/indicadores?${qs}`;
  }

  function dataBR(iso) { return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : ""; }
  function rotuloFaixa(faixa, granularidade) {
    if (!faixa) return "";
    if (granularidade === "hora") return `${faixa.slice(11, 13)}h`;
    if (granularidade === "mes") return `${faixa.slice(5, 7)}/${faixa.slice(2, 4)}`;
    return `${faixa.slice(8, 10)}/${faixa.slice(5, 7)}`;
  }

  function dataHoje() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day}`;
  }

  let tela, contexto, dados, pendente, geracao = 0, periodo = "30dias", personalizado = {}, ordenar = null;
  let comparar = false, formato = "linhas", origem = "canais", selecionada = -1, ocultas = new Set(), larguraPlot = 0, ultimoFoco;
  const $ = id => document.getElementById(id);
  const corPonto = cor => `<i class="dash-ponto" style="--dash-cor:${cor}" aria-hidden="true"></i>`;
  const temCusto = () => dados?.podeVerLucratividade === true;
  const seriesVisiveis = () => SERIES.filter(s => (temCusto() || s.id === "vendas") && !ocultas.has(s.id));

  function limparConteudo() {
    dados = null;
    const legado = $("dashboard-legado");
    if (legado) { legado.hidden = true; legado.replaceChildren(); }
    if ($("dashboard-novo")) $("dashboard-novo").hidden = false;
    $("dashChartTip")?.classList.remove("on");
    for (const id of ["dashMetricas", "dashCobertura", "dashSeries", "dashPlot", "dashTabelaValores", "dashGraficoNota", "dashOperacao", "dashProdutos", "dashRosca", "dashHorarios", "dashPico", "dashAlertas"]) $(id)?.replaceChildren();
    if ($("dashConteudo")) $("dashConteudo").hidden = true;
    if ($("dashAlertasPainel")) $("dashAlertasPainel").hidden = true;
  }

  function limpar() {
    geracao++;
    pendente = null;
    ordenar = null;
    ocultas.clear();
    origem = "canais";
    limparConteudo();
  }

  function mostrarEstado(tipo, mensagem = "") {
    const el = $("dashEstado");
    $("dashConteudo")?.setAttribute("aria-busy", String(tipo === "carregando"));
    el.hidden = false;
    const estados = {
      carregando: ["retry", "Carregando vendas…", "", "", ""],
      erro: ["info", "Não foi possível carregar o dashboard", mensagem || "Confira sua conexão e tente novamente.", "tentar", "Tentar novamente"],
      vazio: ["receipt", "Sem vendas neste período", "Escolha outro período para ver a evolução das vendas.", "periodo", "Escolher período"],
    };
    const [ico, titulo, detalhe, acao, botao] = estados[tipo];
    if (tipo === "erro") $("dashPeriodoLegenda").textContent = "Período não carregado";
    el.innerHTML = `${icon(ico)}<h2>${esc(titulo)}</h2>${detalhe ? `<p class="dash-sub">${esc(detalhe)}</p>` : ""}${acao ? `<button type="button" data-dash-acao="${acao}">${esc(botao)}</button>` : ""}`;
  }

  function periodoTexto() {
    $("dashPeriodoTexto").textContent = periodo === "personalizado" ? `${dataBR(personalizado.desde).slice(0,5)} a ${dataBR(personalizado.ate).slice(0,5)}` : PERIODOS[periodo];
  }

  async function carregar(opcoes) {
    if (typeof document === "undefined") return;
    if (opcoes) contexto = opcoes;
    tela = $("dashboard-novo");
    if (!tela || !contexto) return;
    if (!tela.dataset.dashLigado) ligar();
    const url = chaveRequisicao(periodo, personalizado, ordenar);
    if (pendente === url) return;
    const pedido = ++geracao;
    pendente = url;
    limparConteudo();
    periodoTexto();
    $("dashPeriodoLegenda").textContent = "Consultando período…";
    mostrarEstado("carregando");
    try {
      let r = await contexto.api("GET", url);
      // O papel pode perder a lucratividade enquanto o painel está aberto.
      // Reconsulta a ordenação padrão, que o servidor resolve pela permissão atual.
      if (r?.status === 403 && ["lucro", "margem"].includes(ordenar)) {
        if (pedido !== geracao) return;
        ordenar = null;
        r = await contexto.api("GET", chaveRequisicao(periodo, personalizado, ordenar));
      }
      if (pedido !== geracao) return;
      if (!r?.ok) {
        const erro = await r?.json().catch(() => null);
        if (pedido === geracao) mostrarEstado("erro", erro?.erro);
        return;
      }
      const resposta = await r.json();
      if (pedido !== geracao) return;
      if (resposta.legado === true) {
        contexto.renderLegado(resposta);
        $("dashboard-novo").hidden = true;
        $("dashboard-legado").hidden = false;
        return;
      }
      dados = resposta;
      ordenar = resposta.ordenar;
      if (!temCusto()) ocultas.clear();
      if (!dados.atual.pagamentos) origem = "canais";
      render();
      if (ultimoFoco && document.activeElement === document.body) $(ultimoFoco)?.focus();
    } catch (_) {
      if (pedido === geracao) mostrarEstado("erro");
    } finally {
      if (pedido === geracao) { pendente = null; ultimoFoco = null; }
    }
  }

  function render() {
    const { atual, anterior } = dados;
    $("dashConteudo").setAttribute("aria-busy", "false");
    periodoTexto();
    $("dashPeriodoLegenda").textContent = `${dataBR(atual.desde)} a ${dataBR(atual.ate)}${atual.parcial ? " · Até agora" : ""}`;
    $("dashComparar").setAttribute("aria-pressed", String(comparar));
    renderAlertas();
    const temMovimento = p => p.indicadores.pedidos || p.indicadores.cancelados || p.pagamentos?.some(x => x.recebido || x.deducoes);
    if (!temMovimento(atual) && !(comparar && temMovimento(anterior))) {
      $("dashConteudo").hidden = true;
      mostrarEstado("vazio");
      return;
    }
    $("dashEstado").hidden = true;
    $("dashConteudo").hidden = false;
    $("dashGraficoTitulo").textContent = temCusto() ? "Lucratividade" : "Evolução das vendas";
    renderMetricas();
    renderOperacao();
    renderGrafico();
    renderProdutos();
    renderOrigem();
    renderHorarios();
  }

  function renderMetricas() {
    const a = dados.atual.indicadores, b = dados.anterior.indicadores;
    const campos = temCusto() ? [...SERIES, { id: "margemBruta", nome: "Margem bruta", cor: "var(--secondary)", icone: "percent" }] : [SERIES[0]];
    $("dashMetricas").classList.toggle("sem-custos", !temCusto());
    $("dashMetricas").innerHTML = campos.map(c => {
      const valor = valorSerie(a, c.id), antes = valorSerie(b, c.id);
      const margem = c.id === "margemBruta", difExata = variacao(valor, antes, margem);
      const delta = difExata == null ? null : Math.round(difExata * 10) / 10 || 0;
      const classe = c.id === "custoTotal" || delta === 0 ? "neutro" : delta < 0 ? "negativo" : "";
      const dif = delta == null ? "" : `<span class="dash-delta ${classe}">${delta > 0 ? "+" : ""}${porcentagem.format(delta)}${margem ? " p.p." : "%"}</span> `;
      const legenda = valor == null ? (a.lucratividade?.custoCompleto ? "Sem receita" : "Custo incompleto") : comparar ? `Antes: ${formatar(antes,c.id)}` : delta == null ? "Sem base de comparação" : "vs. período anterior";
      return `<article class="dash-indicador" style="--dash-cor:${c.cor}"><div class="dash-indicador-rotulo">${icon(c.icone)}${c.nome}</div><strong class="dash-indicador-valor">${formatar(valor,c.id)}</strong><div class="dash-sub">${dif}${esc(legenda)}</div></article>`;
    }).join("");
    const l = a.lucratividade;
    $("dashCobertura").hidden = !l || l.custoCompleto;
    if (l && !l.custoCompleto) {
      const cobertura = l.coberturaCustos == null ? "Há itens sem custo cadastrado. A receita líquida é zero." : `Custo informado em ${percentual(l.coberturaCustos)} da receita. ${moeda(l.vendasSemCusto)} em vendas sem custo conhecido.${l.vendasSemCusto===0 ? " Há itens sem custo registrado mesmo com receita zero." : ""}`;
      $("dashCobertura").textContent = `${cobertura} Custo, lucro e margem do período ficam indisponíveis.${l.lucroBrutoConhecido == null ? "" : ` Lucro bruto da parcela conhecida: ${moeda(l.lucroBrutoConhecido)}.`}`;
    }
  }

  function renderOperacao() {
    const d = dados.atual.indicadores;
    $("dashOperacao").innerHTML = [["Pedidos", quantidade(d.pedidos), "shopping-bag"], ["Ticket médio", moeda(d.ticketMedio), "receipt"], ["Cancelamentos", percentual(d.taxaCancelamento), "info"]]
      .map(([nome, valor, ico]) => `<article><span class="dash-operacao-ico">${icon(ico)}</span><div><span class="dash-sub">${nome}</span><strong>${valor}</strong></div></article>`).join("");
  }

  function renderGrafico() {
    if (!dados || $("dashConteudo").hidden) return;
    const { atual, anterior } = dados;
    const todas = SERIES.filter(s => temCusto() || s.id === "vendas");
    const visiveis = seriesVisiveis();
    tela.querySelectorAll("[data-dash-grafico]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.dashGrafico === formato)));
    $("dashSeries").innerHTML = todas.map(s => `<button type="button" data-dash-serie="${s.id}" aria-pressed="${!ocultas.has(s.id)}"${todas.length === 1 ? " disabled" : ""}>${corPonto(s.cor)}${s.nome}</button>`).join("");
    $("dashUnidade").textContent = `${{ hora: "A cada 2 horas", dia: "Por dia", mes: "Por mês" }[atual.granularidade]} · R$`;
    $("dashGraficoNota").innerHTML = `${icon("info")}<span>${temCusto() ? "Custos registrados no momento da venda. " : ""}Vendas de produtos sem frete e sem pedidos cancelados.${comparar ? ` Comparação de ${dataBR(anterior.desde)} a ${dataBR(anterior.ate)}. Linhas tracejadas representam o período anterior.` : ""}</span>`;
    const plot = $("dashPlot"), tabela = $("dashTabelaValores");
    plot.hidden = formato === "tabela";
    tabela.hidden = formato !== "tabela";
    if (formato === "tabela") {
      const linhas = [...atual.serie.map(p => [p, atual, false]), ...(comparar ? anterior.serie.map(p => [p, anterior, true]) : [])];
      tabela.innerHTML = `<table><thead><tr><th scope="col">Período</th>${visiveis.map(s => `<th scope="col">${s.nome}</th>`).join("")}${temCusto() ? '<th scope="col">Margem</th>' : ""}</tr></thead><tbody>${linhas.map(([p, j, ant]) => `<tr><th scope="row">${rotuloFaixa(p.faixa,j.granularidade)}${ant ? " (anterior)" : ""}</th>${visiveis.map(s => `<td>${moeda(valorSerie(p,s.id))}</td>`).join("")}${temCusto() ? `<td>${percentual(valorSerie(p,"margemBruta"))}</td>` : ""}</tr>`).join("")}</tbody></table>`;
      return;
    }
    const w = plot.clientWidth, h = plot.clientHeight;
    if (!w || !h) return;
    larguraPlot = w;
    const grupos = [{ linhas: atual.serie, anterior: false }, ...(comparar ? [{ linhas: anterior.serie, anterior: true }] : [])];
    const n = Math.max(1, ...grupos.map(g => g.linhas.length));
    const valores = grupos.flatMap(g => g.linhas.flatMap(p => visiveis.map(s => valorSerie(p,s.id))));
    const escala = escalaGrafico(valores);
    const left = w < 450 ? 38 : 54, right = 12, top = 13, base = h - 30;
    const passoX = (w - left - right) / n;
    const x = i => left + (i + .5) * passoX;
    const y = v => base - (v - escala.inferior) / (escala.superior - escala.inferior) * (base - top);
    let svg = "";
    for (let v = escala.inferior, i = 0; v <= escala.superior + escala.passo / 1000 && i < 15; v += escala.passo, i++) {
      const yy = y(v), label = Math.abs(v) >= 1000 ? `${numero.format(v/1000)}k` : numero.format(v);
      svg += `<path class="dash-grid-line${Math.abs(v)<1e-8 ? " dash-zero" : ""}" d="M${left} ${yy}H${w-right}"/><text x="${left-6}" y="${yy+4}" text-anchor="end">${label}</text>`;
    }
    const salto = Math.max(1, Math.ceil(n / (w < 450 ? 5 : 11)));
    atual.serie.forEach((p,i) => { if (i % salto === 0) svg += `<text x="${x(i)}" y="${h-6}" text-anchor="middle">${rotuloFaixa(p.faixa,atual.granularidade)}</text>`; });
    for (const grupo of [...grupos].reverse()) visiveis.forEach((s,j) => {
      let caminho = "", anteriorPonto = null;
      grupo.linhas.forEach((p,i) => {
        const valor = valorSerie(p,s.id);
        if (!Number.isFinite(valor)) { anteriorPonto = null; return; }
        const px = x(i), py = y(valor);
        if (formato === "barras" && !grupo.anterior) {
          const largura = Math.min(24, passoX * .8 / visiveis.length);
          svg += `<rect class="dash-barra" x="${px-largura*visiveis.length/2+j*largura}" y="${Math.min(py,y(0))}" width="${Math.max(.5,largura-2)}" height="${Math.abs(py-y(0))}" fill="${s.cor}" rx="2"/>`;
          return;
        }
        if (!anteriorPonto) caminho += `M${px},${py}`;
        else caminho += `C${anteriorPonto[0]+passoX*.38},${anteriorPonto[1]} ${px-passoX*.38},${py} ${px},${py}`;
        anteriorPonto = [px,py];
        if (n < 15 || i === grupo.linhas.length-1 || valorSerie(grupo.linhas[i-1],s.id) == null || valorSerie(grupo.linhas[i+1],s.id) == null) {
          svg += `<circle cx="${px}" cy="${py}" r="3" fill="${s.cor}" stroke="var(--bg-surface)"/>`;
        }
      });
      if (caminho) svg += `<path class="dash-serie${grupo.anterior ? " dash-serie-anterior" : ""}" d="${caminho}" stroke="${s.cor}"/>`;
    });
    plot.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}<g id="dashGuia"></g></svg><div class="dash-tooltip" id="dashTooltip" role="status" aria-live="polite" hidden></div>`;
    selecionada = -1;
    function consultar(indice) {
      const i = Math.max(0,Math.min(n-1,indice));
      if (i === selecionada && !$("dashTooltip").hidden) return;
      selecionada = i;
      const p = atual.serie[i], ant = comparar ? anterior.serie[i] : null;
      const tooltip = $("dashTooltip");
      const linhas = (ponto, janela) => ponto ? `<strong>${rotuloFaixa(ponto.faixa,janela.granularidade)}</strong>${visiveis.map(s => `<div class="dash-linha"><span>${s.nome}</span><b>${moeda(valorSerie(ponto,s.id))}</b></div>`).join("")}${temCusto() ? `<div class="dash-linha"><span>Margem</span><b>${percentual(valorSerie(ponto,"margemBruta"))}</b></div>` : ""}` : "";
      tooltip.innerHTML = linhas(p,atual) + (ant ? `<div class="dash-sub">Período anterior</div>${linhas(ant,anterior)}` : "");
      tooltip.hidden = false;
      tooltip.style.left = `${Math.max(0,Math.min(w - Math.min(240,w-12),x(i)+12))}px`;
      $("dashGuia").innerHTML = `<path d="M${x(i)} ${top}V${base}" stroke="var(--text-secondary-fg)" stroke-dasharray="3 4"/>`;
    }
    function esconder() { $("dashTooltip").hidden = true; $("dashGuia").replaceChildren(); selecionada = -1; }
    const porPosicao = e => consultar(Math.floor((e.clientX - plot.getBoundingClientRect().left - left) / passoX));
    plot.onpointermove = e => { if (e.pointerType === "mouse") porPosicao(e); };
    plot.onpointerdown = porPosicao;
    plot.onpointerleave = e => { if (e.pointerType === "mouse") esconder(); };
    plot.onblur = esconder;
    plot.onkeydown = e => {
      if (e.key === "Escape") esconder();
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); consultar(selecionada === -1 ? 0 : selecionada + (e.key === "ArrowLeft" ? -1 : 1)); }
    };
  }

  function renderProdutos() {
    const select = $("dashOrdenar");
    for (const o of select.options) if (["lucro","margem"].includes(o.value)) { o.disabled = !temCusto(); o.hidden = !temCusto(); }
    select.value = ordenar;
    const produtos = dados.atual.produtos;
    const campos = ["unidades", "vendas", ...(temCusto() ? ["custoTotal", "lucroBruto", "margemBruta"] : [])];
    const rotulos = { unidades: "Qtd.", vendas: "Vendas", custoTotal: "Custo", lucroBruto: "Lucro bruto", margemBruta: "Margem" };
    const selecionado = { lucro: "lucroBruto", margem: "margemBruta", vendas: "vendas", unidades: "unidades" }[ordenar] || "vendas";
    const valor = (p,c) => formatar(c === "unidades" ? p.unidades : valorSerie(p,c),c);
    const nome = p => `<span class="dash-produto-nome">${p.imagem ? `<img class="dash-produto-foto" src="${esc(p.imagem)}" alt="" width="32" height="32" loading="lazy" data-dash-foto>` : `<span class="dash-produto-foto">${icon("shopping-bag")}</span>`}<span>${esc(p.descricao || "Produto")}</span></span>`;
    const el = $("dashProdutos");
    if (!produtos.length) { el.innerHTML = '<p class="dash-sub">Sem produtos vendidos neste período.</p>'; return; }
    el.innerHTML = `<div class="dash-tabela-scroll dash-produtos-desktop"><table><thead><tr><th scope="col">Produto</th>${campos.map(c => `<th scope="col">${rotulos[c]}</th>`).join("")}</tr></thead><tbody>${produtos.map(p => `<tr><th scope="row">${nome(p)}</th>${campos.map(c => `<td>${c === selecionado ? `<strong>${valor(p,c)}</strong>` : valor(p,c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><div class="dash-produtos-mobile">${produtos.map(p => `<details><summary>${nome(p)}<strong>${valor(p,selecionado)}</strong>${icon("down")}</summary>${campos.map(c => `<div class="dash-linha"><span class="dash-sub">${rotulos[c]}</span><b>${valor(p,c)}</b></div>`).join("")}</details>`).join("")}</div>`;
  }

  function renderOrigem() {
    const a = dados.atual;
    $("dashPagamentosTab").hidden = a.pagamentos == null;
    tela.querySelectorAll("[data-dash-origem]").forEach(b => b.setAttribute("aria-pressed",String(b.dataset.dashOrigem === origem)));
    const canais = origem === "canais";
    $("dashOrigemTitulo").textContent = canais ? "Origem das vendas" : "Recebimentos por forma";
    const linhas = canais ? a.canais : a.pagamentos || [];
    const el = $("dashRosca");
    if (!linhas.length) { el.innerHTML = `<p class="dash-sub">${canais ? "Sem vendas neste período." : "Sem recebimentos neste período."}</p>`; return; }
    let offset = 0;
    const partes = linhas.map((l,i) => {
      const p = Math.max(0, l.pct || 0);
      const trecho = `<circle cx="55" cy="55" r="46" pathLength="100" stroke="${CORES[i%CORES.length]}" stroke-dasharray="${p} ${Math.max(0,100-p)}" stroke-dashoffset="${-offset}"/>`;
      offset += p;
      return trecho;
    }).join("");
    el.innerHTML = `<div class="dash-rosca"><svg viewBox="0 0 110 110" aria-hidden="true"><circle cx="55" cy="55" r="46" stroke="var(--border)"/>${partes}</svg><div class="dash-rosca-centro" id="dashRoscaCentro"></div></div>${linhas.map((l,i) => `<button type="button" data-dash-origem-item="${i}" class="dash-origem-linha" aria-pressed="${i===0}">${corPonto(CORES[i%CORES.length])}<span>${esc(l.nome)}${!canais && l.deducoes ? `<small class="dash-sub">Líquido ${moeda(l.liquido)}</small>` : ""}</span><span>${moeda(canais ? l.valor : l.recebido)}</span><b>${percentual(l.pct)}</b></button>`).join("")}${!canais ? '<p class="dash-nota">Participação nos recebimentos brutos. Estornos e cancelamentos reduzem o líquido; recebimentos podem ocorrer em outro período da venda.</p>' : ""}`;
    function escolher(i) {
      const l = linhas[i];
      if (!l) return;
      $("dashRoscaCentro").innerHTML = `<strong>${percentual(l.pct)}</strong><span>${esc(l.nome)}</span>`;
      el.querySelectorAll("[data-dash-origem-item]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.dashOrigemItem)===i)));
    }
    el.querySelectorAll("[data-dash-origem-item]").forEach(b => {
      b.addEventListener("focus",()=>escolher(Number(b.dataset.dashOrigemItem)));
      b.addEventListener("pointerenter",()=>escolher(Number(b.dataset.dashOrigemItem)));
      b.addEventListener("click",()=>escolher(Number(b.dataset.dashOrigemItem)));
    });
    escolher(0);
  }

  function renderHorarios() {
    const matriz = dados.atual.horarios;
    const pico = Math.max(0,...matriz.flat());
    const celulas = matriz.map((linha,dia) => `<span class="dash-horario-dia">${DIAS[dia]}</span>${linha.map((n,hora) => {
      const desc = `${DIAS[dia]}, das ${hora*2}h às ${hora*2+2}h`;
      return `<button type="button" data-dash-hora="${dia}:${hora}" aria-label="${desc}, ${n} pedidos" aria-pressed="false" style="--dash-intensidade:${pico ? 10+55*n/pico : 10}%">${n || "·"}</button>`;
    }).join("")}`).join("");
    const el = $("dashHorarios");
    el.innerHTML = `<span></span>${Array.from({length:12},(_,i)=>`<span>${i*2}h</span>`).join("")}${celulas}`;
    const botoes = [...el.querySelectorAll("button")];
    function selecionar(b) {
      const [dia,hora] = b.dataset.dashHora.split(":").map(Number), n = matriz[dia][hora];
      botoes.forEach(c=>c.setAttribute("aria-pressed",String(c===b)));
      $("dashPico").textContent = `${n===pico && pico>0 ? "Pico de pedidos · " : ""}${DIAS[dia]}, das ${hora*2}h às ${hora*2+2}h · ${quantidade(n)} pedidos`;
    }
    botoes.forEach(b => { b.addEventListener("click",()=>selecionar(b)); b.addEventListener("focus",()=>selecionar(b)); });
    const maior = botoes.find(b => { const [d,h] = b.dataset.dashHora.split(":").map(Number); return matriz[d][h] === pico && pico>0; });
    if (maior) selecionar(maior); else $("dashPico").textContent = "Sem pedidos neste período.";
  }

  function renderAlertas() {
    const a = dados.alertas || {}, el = $("dashAlertas");
    const tipos = [["pedidosAReceber","Pedidos a receber","receipt"],["estoqueBaixo","Saldos baixos ou esgotados","estoque"],["contasVencidas","Contas vencidas","wallet"]];
    const disponiveis = tipos.filter(([id]) => a[id] != null);
    $("dashAlertasPainel").hidden = !disponiveis.length;
    el.innerHTML = disponiveis.filter(([id]) => a[id] > 0).map(([id,nome,ico])=>`<button type="button" class="dash-alerta" data-dash-alerta="${id}">${icon(ico)}<span>${nome} (${quantidade(a[id])})</span>${icon("chevron-right")}</button>`).join("") || '<p class="dash-sub">Nenhuma pendência agora.</p>';
  }

  function abrirDialogo(tipo) {
    const d = $("dashDialogo"), conteudo = $("dashDialogoConteudo");
    $("dashDialogoTitulo").textContent = tipo === "info" ? "Como calculamos os indicadores" : "Período de análise";
    if (tipo === "info") {
      conteudo.innerHTML = `<div class="dash-sub"><p>Vendas correspondem ao valor dos produtos, após descontos. Frete e pedidos cancelados ficam fora do cálculo.</p>${temCusto() ? '<p>O custo de cada item é registrado no lançamento. Alterações no cadastro não mudam as vendas anteriores. O lucro bruto é a receita menos os custos dos produtos. Despesas e impostos não estão deduzidos.</p><p>Com custo incompleto, mostramos a cobertura da receita e o lucro da parcela conhecida. O lucro total e a margem ficam indisponíveis.</p>' : ""}<p>Comparamos com o período anterior de mesma duração. Nos últimos 12 meses, usamos as datas correspondentes do ano anterior. Se o período termina hoje, comparamos até a mesma hora.</p></div>`;
    } else {
      const hoje = dataHoje(), desde = personalizado.desde || dados?.atual.desde || hoje, ate = personalizado.ate || dados?.atual.ate || hoje;
      conteudo.innerHTML = `<div class="dash-periodos-lista">${Object.entries(PERIODOS).map(([id,nome])=>`<button type="button" data-dash-periodo="${id}" aria-pressed="${periodo===id}">${nome}</button>`).join("")}</div><form id="dashFormPeriodo" class="dash-form-periodo"><label>Início<input name="desde" type="date" required max="${hoje}" value="${esc(desde)}"></label><label>Fim<input name="ate" type="date" required max="${hoje}" value="${esc(ate)}"></label><p class="dash-periodo-erro" id="dashPeriodoErro" role="alert" hidden></p><button type="submit">Aplicar datas</button></form>`;
    }
    d.showModal();
  }

  function selecionarPeriodo(novo, datas) {
    periodo = novo;
    if (datas) personalizado = datas;
    $("dashDialogo").close();
    carregar();
  }

  function ligar() {
    tela.dataset.dashLigado = "1";
    tela.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      const acao = b.dataset.dashAcao;
      if (acao === "periodo" || acao === "info") abrirDialogo(acao);
      if (acao === "fechar") $("dashDialogo").close();
      if (acao === "tentar") carregar();
      if (acao === "comparar") { comparar = !comparar; $("dashComparar").setAttribute("aria-pressed",String(comparar)); if (dados) render(); }
      if (b.dataset.dashPeriodo) selecionarPeriodo(b.dataset.dashPeriodo);
      if (b.dataset.dashGrafico) { formato = b.dataset.dashGrafico; renderGrafico(); }
      if (b.dataset.dashSerie) {
        const id = b.dataset.dashSerie;
        if (ocultas.has(id)) ocultas.delete(id); else if (seriesVisiveis().length>1) ocultas.add(id);
        renderGrafico();
        tela.querySelector(`[data-dash-serie="${id}"]`)?.focus();
      }
      if (b.dataset.dashOrigem) { origem = b.dataset.dashOrigem; renderOrigem(); }
      if (b.dataset.dashAlerta) contexto.navegar?.(b.dataset.dashAlerta, dados.alertas);
    });
    tela.addEventListener("submit", e => {
      if (e.target.id !== "dashFormPeriodo") return;
      e.preventDefault();
      const { desde, ate } = Object.fromEntries(new FormData(e.target));
      if (!intervaloValido(desde, ate, dataHoje())) {
        $("dashPeriodoErro").hidden = false;
        $("dashPeriodoErro").textContent = "Escolha até 366 dias, com início anterior ou igual ao fim e sem datas futuras.";
        e.target.elements.desde.focus();
        return;
      }
      selecionarPeriodo("personalizado", { desde, ate });
    });
    $("dashOrdenar").addEventListener("change", e => { ordenar = e.target.value; ultimoFoco = "dashOrdenar"; carregar(); });
    tela.addEventListener("error", e => {
      if (!e.target.matches?.("img[data-dash-foto]")) return;
      const substituto = document.createElement("span"); substituto.className = "dash-produto-foto"; substituto.innerHTML = icon("shopping-bag"); e.target.replaceWith(substituto);
    }, true);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(entries => {
        const w = entries[0].contentRect.width;
        if (dados && w && Math.abs(w - larguraPlot) > 1 && formato !== "tabela") renderGrafico();
      }).observe($("dashPlot"));
    }
  }

  return { carregar, limpar, valorSerie, variacao, intervaloValido, escalaGrafico, chaveRequisicao };
});
