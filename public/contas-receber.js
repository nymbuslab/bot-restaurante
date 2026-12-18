// Botões das ações sensíveis do Receber (D-26, D-44). Com a Equipe ligada, quem
// vê o Receber vê Estornar, Editar conta e Cancelar conta: sem a permissão, o
// servidor pede a autorização na hora. Com ela desligada, só receber.estornar.
// Pura e testável no Node (module.exports); o resto do arquivo só roda no navegador.
function botoesReceber({ permissoes = [], equipeLigada = false } = {}) {
  const tem = (p) => permissoes.includes("*") || permissoes.includes(p);
  const pode = tem("receber.estornar") || (!!equipeLigada && tem("receber.ver"));
  return { estornar: pode, editarConta: pode, cancelarConta: pode };
}
// Dias de atraso que tornam a conta vencida (D-09, D-30): inteiro de 1 a 365.
// null quando o texto não serve; o servidor confere de novo (validarConfig).
function valorDiasVencida(texto) {
  const t = String(texto == null ? "" : texto).trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 365 ? n : null;
}
if (typeof module !== "undefined" && module.exports) module.exports = { botoesReceber, valorDiasVencida };

if (typeof document !== "undefined") (function () {
  const $ = (id) => document.getElementById(id);
  const rota = "/api/receber";
  const formaPrazo = "A Prazo";
  const m = (valor) => window.Dinheiro.comPrefixo(Number(valor) / 100);
  const esc = (valor) => pdvEsc(valor);
  const dia = (iso) => iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "Sem vencimento em aberto";
  const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const estado = { visivel: false, novasVendas: false, pagina: 1, cliente: null, extrato: null, requisicao: 0, marcadas: new Set(), aba: "contas", filtro: null };
  const parcelas = new Map();
  const botao = (acao, rotulo, valor = "", classe = "secundario mini") =>
    `<button type="button" class="${classe}" data-receber="${acao}" data-id="${esc(valor)}">${rotulo}</button>`;
  const tabela = (rotulos, linhas) => `<div class="tabela-wrap cli-tabela-wrap"><table class="tabela cli-tabela">
    <thead><tr>${rotulos.map((rotulo) => `<th scope="col">${rotulo}</th>`).join("")}</tr></thead>
    <tbody>${linhas.join("")}</tbody></table></div>`;
  const cel = (rotulo, valor, classe = "") => `<td data-label="${rotulo}" class="${classe}">${valor}</td>`;
  const semAcao = '<span class="sr-only">Ações</span>';
  const erroOperacao = (mensagem) => new Error(mensagem);
  const regrasBotoes = () => botoesReceber({
    permissoes: painelAtor && painelAtor.tipo === "funcionario" ? painelAtor.permissoes : ["*"],
    equipeLigada: typeof equipeLigada !== "undefined" && equipeLigada,
  });

  async function requisitar(metodo, sufixo, corpo) {
    const r = await api(metodo, rota + sufixo, corpo);
    const dados = await r?.json().catch(() => null);
    if (!r?.ok || !dados) {
      throw Object.assign(erroOperacao(dados?.erro || "Não foi possível carregar os dados. Tente novamente."), { status: r?.status });
    }
    return dados;
  }

  async function iniciar() {
    try { Object.assign(estado, await requisitar("GET", "/status")); }
    catch { Object.assign(estado, { visivel: false, novasVendas: false }); }
    $("navReceber").hidden = !estado.visivel;
    $("navFinanceiro").hidden = !estado.visivel;
    $("cliSecaoPrazo").hidden = !estado.novasVendas;
    if (!estado.visivel && $("aba-receber").classList.contains("ativa")) {
      document.querySelector('nav button[data-aba="dashboard"]')?.click();
    }
  }

  function prepararTela() {
    const detalhe = Boolean(estado.cliente);
    $("receberVoltar").hidden = !detalhe;
    $("receberFiltros").hidden = detalhe;
    $("receberEditarCliente").hidden = !detalhe || !painelPode("clientes.editar");
    $("receberAvulsa").hidden = !estado.novasVendas;
    $("btnReceberRegra").hidden = detalhe || !painelPode("configuracoes.editar");
    if (!detalhe && !$("btnReceberRegra").hidden) mostrarRegra();
    if (!detalhe) {
      $("receberTitulo").textContent = "Contas a Receber";
      $("receberSub").textContent = "Acompanhe os vencimentos e registre os pagamentos dos clientes.";
    }
    $("receberEstado").hidden = false;
    $("receberEstado").textContent = "Carregando contas…";
    $("receberDados").setAttribute("aria-busy", "true");
  }

  // ---------- Regra de conta vencida (T-05.09, prancheta dias-vencido) ----------
  const DIAS_PADRAO = 30;
  let diasSalvos = DIAS_PADRAO;

  async function lerConfig() {
    const r = await api("GET", "/api/config");
    const dados = await r?.json().catch(() => null);
    if (!r?.ok || !dados) throw new Error(dados?.erro || "Não foi possível ler a configuração. Tente de novo.");
    return dados;
  }

  async function mostrarRegra() {
    try {
      const cfg = await lerConfig();
      const d = cfg.contasReceber && cfg.contasReceber.diasVencida;
      diasSalvos = Number.isInteger(d) && d >= 1 && d <= 365 ? d : DIAS_PADRAO;
    } catch { diasSalvos = DIAS_PADRAO; }
    $("btnReceberRegraTexto").textContent = "Vence com " + diasSalvos + " dias";
  }

  function regraErro(msg) {
    $("receberRegraErro").textContent = msg || "Entre 1 e 365 dias. O padrão é 30.";
    $("receberRegraErro").classList.toggle("erro", !!msg);
    $("receberRegraCampo").classList.toggle("invalido", !!msg);
    if (msg) $("receberRegraDias").setAttribute("aria-invalid", "true"); else $("receberRegraDias").removeAttribute("aria-invalid");
  }

  function abrirRegra() {
    $("receberRegraDias").value = String(diasSalvos);
    regraErro("");
    $("receberRegraOverlay").showModal();
    $("receberRegraDias").focus();
    $("receberRegraDias").select();
  }

  function passoRegra(delta) {
    const atual = valorDiasVencida($("receberRegraDias").value) || diasSalvos;
    $("receberRegraDias").value = String(Math.min(365, Math.max(1, atual + delta)));
    regraErro("");
  }

  async function salvarRegra() {
    const dias = valorDiasVencida($("receberRegraDias").value);
    if (dias === null) { regraErro("Use um número de 1 a 365."); $("receberRegraDias").focus(); return; }
    const botao = $("receberRegraSalvar");
    botao.disabled = true;
    botao.textContent = "Salvando…";
    try {
      // A config é salva inteira: lê a atual na hora e troca só os dias.
      const cfg = await lerConfig();
      cfg.contasReceber = Object.assign({}, cfg.contasReceber, { diasVencida: dias });
      const r = await api("PUT", "/api/config", cfg);
      const dados = await r?.json().catch(() => null);
      if (!r?.ok) throw new Error(dados?.erro || "Não foi possível salvar a regra. Tente de novo.");
      diasSalvos = dias;
      $("btnReceberRegraTexto").textContent = "Vence com " + dias + " dias";
      $("receberRegraOverlay").close();
      toast("Regra salva. A conta vence depois de " + dias + " dias de atraso.");
    } catch (e) {
      regraErro(e.message);
    } finally {
      botao.disabled = false;
      botao.textContent = "Salvar regra";
    }
  }

  function ligarRegra() {
    $("btnReceberRegra").addEventListener("click", abrirRegra);
    $("receberRegraMenos").addEventListener("click", () => passoRegra(-1));
    $("receberRegraMais").addEventListener("click", () => passoRegra(1));
    $("receberRegraDias").addEventListener("input", function () {
      const limpo = this.value.replace(/\D/g, "").slice(0, 3);
      if (limpo !== this.value) this.value = limpo;
      if ($("receberRegraErro").classList.contains("erro")) regraErro("");
    });
    $("receberRegraDias").addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); passoRegra(e.key === "ArrowUp" ? 1 : -1); }
    });
    $("receberRegraForm").addEventListener("submit", (e) => { e.preventDefault(); salvarRegra(); });
    $("receberRegraCancelar").addEventListener("click", () => $("receberRegraOverlay").close());
    $("receberRegraOverlay").addEventListener("close", () => $("btnReceberRegra").focus());
  }

  function metricas(r) {
    const nomes = [["aberto", "Em aberto"], ["vencido", "Vencidas"], ["hoje", "Vencem hoje"], ["futuro", "A vencer"]];
    $("receberMetricas").innerHTML = nomes.map(([chave, nome]) =>
      `<div><span class="sub">${nome}</span><strong class="num receber-${chave}">${m(r[chave])}</strong></div>`).join("");
    $("receberMetricas").hidden = false;
  }

  function listar(dados) {
    metricas(dados.resumo);
    const linhas = dados.clientes.map((c) => `<tr>
      ${cel("Cliente", `<strong>${esc(c.nome)}</strong><span class="sub">${esc(c.telefone)}</span>`, "receber-cliente-nome")}
      ${cel("Contas", Number(c.quantidade), "num")}${cel("Em atraso", m(c.vencido), Number(c.vencido) ? "num receber-vencido" : "num")}
      ${cel("Vencimento em aberto", dia(c.vencimento))}${cel("Saldo", m(c.aberto), "num")}
      ${cel("Ações", botao("cliente", "Ver extrato", c.id), "cli-col-acoes")}</tr>`);
    if (!linhas.length) {
      $("receberDados").innerHTML = `<div class="cli-estado"><p>Nenhuma conta encontrada para estes filtros.</p>${botao("limpar", "Limpar filtros")}</div>`;
      return;
    }
    const totalPaginas = Math.max(1, Math.ceil(Number(dados.total) / 25));
    $("receberDados").innerHTML = tabela(["Cliente", "Contas", "Em atraso", "Vencimento em aberto", "Saldo", semAcao], linhas) +
      (totalPaginas > 1 ? `<div class="cli-paginacao"><span>Página ${estado.pagina} de ${totalPaginas}</span>
        <div class="cli-paginacao-acoes">${estado.pagina > 1 ? botao("pagina", "Anterior", estado.pagina - 1) : ""}
        ${estado.pagina < totalPaginas ? botao("pagina", "Próxima", estado.pagina + 1) : ""}</div></div>` : "");
  }

  function statusConta(t, data) {
    if (t.cancelado) return ["Cancelada", ""];
    if (!t.saldo) return ["Quitada", ""];
    if (t.vencimento < data) return ["Vencida", "receber-vencido"];
    if (t.vencimento === data) return ["Vence hoje", "receber-hoje"];
    return ["A vencer", ""];
  }

  const situacao = (t) => t.cancelado ? "cancelada" : t.saldo ? "aberto" : "quitada";
  const FILTROS = [["aberto", "Em aberto"], ["quitada", "Quitadas"], ["cancelada", "Canceladas"], ["todas", "Todas"]];

  // Liga "Pedido #N" da referência ao modal da venda. Quem não vê pedidos fica com o texto.
  function origemConta(t) {
    let html = esc(t.referencia);
    if (!t.vendas?.length || !painelPode("pedidos.ver")) return html;
    const extras = [];
    for (const v of t.vendas) {
      const alvo = "Pedido #" + v.numero;
      const link = `<button type="button" class="receber-venda" data-receber="venda" data-id="${v.id}" aria-label="Ver venda, pedido ${v.numero}">${alvo}</button>`;
      if (html.includes(alvo)) html = html.replace(alvo, link);
      else extras.push(link);
    }
    return html + (extras.length ? " · " + extras.join(" ") : "");
  }

  function notasConta(eventos) {
    const notas = new Map();
    for (const e of eventos) {
      const texto = e.tipo === "cancelamento" ? "Cancelada em " + dia(e.criado_em) + (e.motivo ? " · " + esc(e.motivo) : "")
        : e.tipo === "limite_confirmado" ? "Venda acima do limite confirmada em " + dia(e.criado_em) : "";
      if (texto) notas.set(Number(e.titulo_id), [...(notas.get(Number(e.titulo_id)) || []), texto]);
    }
    return notas;
  }

  function linhasHistorico(baixas, eventos) {
    const contasDe = (ids) => (ids || []).map((id) => "Conta #" + id).join(", ");
    const formaDe = new Map(baixas.map((b) => [Number(b.id), b.forma]));
    const itens = baixas.map((b) => ({
      quando: b.criado_em, titulo: "Recebimento #" + b.id,
      detalhe: [contasDe(b.titulos), b.forma, b.estornado ? "Estornado" : ""].filter(Boolean).join(" · "),
      valor: m(b.valor),
      acoes: botao("comprovante", "Reimprimir comprovante", b.id) +
        (!b.estornado && regrasBotoes().estornar ? botao("estorno", "Estornar", b.id, "perigo mini") : ""),
    }));
    const estornos = new Map();
    for (const e of eventos.filter((ev) => ev.tipo === "estorno")) {
      const atual = estornos.get(e.baixa_id) || { ...e, titulos: [], total: 0 };
      atual.titulos.push(Number(e.titulo_id));
      atual.total += Number(e.valor_centavos);
      estornos.set(e.baixa_id, atual);
    }
    for (const e of estornos.values()) {
      itens.push({ quando: e.criado_em, titulo: "Estorno do recebimento #" + e.baixa_id,
        detalhe: [contasDe(e.titulos.sort((a, b) => a - b)), formaDe.get(Number(e.baixa_id)), e.motivo].filter(Boolean).join(" · "),
        valor: '<span class="receber-vencido">− ' + m(e.total) + "</span>", acoes: "" });
    }
    for (const e of eventos.filter((ev) => ev.tipo === "ajuste")) {
      const delta = Number(e.valor_centavos);
      itens.push({ quando: e.criado_em, titulo: "Ajuste da conta #" + e.titulo_id,
        detalhe: [e.vencimento ? "Vencimento " + dia(e.vencimento) : "", e.motivo].filter(Boolean).join(" · "),
        valor: delta ? (delta < 0 ? "− " : "+ ") + m(Math.abs(delta)) : '<span class="sub">Sem mudança de valor</span>', acoes: "" });
    }
    return itens.sort((a, b) => new Date(b.quando) - new Date(a.quando)).map((h) => `<tr>
      ${cel("Data", dataHora(h.quando))}
      ${cel("Movimento", `<div><strong>${h.titulo}</strong><span class="sub">${esc(h.detalhe)}</span></div>`)}
      ${cel("Valor", h.valor, "num")}
      ${cel("Ações", h.acoes ? `<div class="receber-acoes">${h.acoes}</div>` : "", "cli-col-acoes")}</tr>`);
  }

  function renderExtrato({ cliente, contas, baixas, eventos, data }) {
    $("receberTitulo").textContent = cliente.nome;
    const telefone = cliFmtTelefone(cliente.telefone);
    $("receberSub").textContent = telefone ? "Extrato do cliente · " + telefone : "Extrato do cliente";
    const r = { aberto: 0, vencido: 0, hoje: 0, futuro: 0 };
    for (const t of contas) {
      r.aberto += t.saldo;
      r[t.vencimento < data ? "vencido" : t.vencimento === data ? "hoje" : "futuro"] += t.saldo;
    }
    metricas(r);
    const historico = linhasHistorico(baixas, eventos);
    const aba = estado.aba;
    const abas = `<div class="receber-abas" role="tablist" aria-label="Extrato do cliente">
      ${[["contas", "Contas"], ["historico", "Histórico (" + historico.length + ")"]].map(([chave, rotulo]) =>
        `<button type="button" role="tab" id="receberAba-${chave}" aria-controls="receberPainel" aria-selected="${aba === chave}"
          tabindex="${aba === chave ? 0 : -1}" class="${aba === chave ? "ativo" : ""}" data-receber="aba" data-id="${chave}">${rotulo}</button>`).join("")}
    </div>`;
    let painel;
    if (aba === "historico") {
      painel = `<p class="sub receber-historico-nota">Recebimentos, estornos e ajustes, do mais recente para o mais antigo.</p>
        ${historico.length ? tabela(["Data", "Movimento", "Valor", semAcao], historico) : '<p class="sub">Nenhuma movimentação registrada.</p>'}`;
    } else {
      const filtro = estado.filtro;
      const visiveis = contas.filter((t) => filtro === "todas" || situacao(t) === filtro);
      const abertas = contas.filter((t) => t.saldo > 0);
      const selecionadas = abertas.filter((t) => estado.marcadas.has(t.id));
      const notas = notasConta(eventos);
      const loteVisivel = abertas.length > 0 && (filtro === "aberto" || filtro === "todas");
      const linhas = visiveis.map((t) => {
        const [status, classe] = statusConta(t, data);
        const nota = (notas.get(t.id) || []).map((n) => `<span class="sub receber-nota">${n}</span>`).join("");
        return `<tr>${cel("Conta", `<div class="receber-conta">
          ${t.saldo ? `<label class="receber-check"><input type="checkbox" data-titulo="${t.id}" aria-label="Selecionar conta ${t.id}" ${estado.marcadas.has(t.id) ? "checked" : ""}></label>`
            : '<span class="receber-check" aria-hidden="true"></span>'}
          <div><strong>Conta #${t.id}${t.parcela ? ` · Parcela ${t.parcela}/${t.totalParcelas}` : ""}</strong><span class="sub">${origemConta(t)}</span>${nota}</div></div>`)}
          ${cel("Vencimento", `${dia(t.vencimento)}<span class="sub ${classe}">${status}</span>`)}
          ${cel("Valor", m(t.valor), "num")}${cel("Recebido", m(t.recebido), "num")}${cel("Saldo", m(t.saldo), "num")}
          ${cel("Ações", `<div class="receber-acoes">
            ${t.saldo ? botao("individual", "Receber", t.id) : ""}
            ${t.saldo && regrasBotoes().editarConta ? botao("ajustar", "Editar conta", t.id) : ""}
            ${t.origem === "avulsa" && !t.pedidos.length && t.saldo && regrasBotoes().cancelarConta ? botao("cancelar", "Cancelar conta", t.id, "perigo mini") : ""}
          </div>`, "cli-col-acoes")}</tr>`;
      });
      painel = `<div class="receber-barra">
          <div class="filtro-chips receber-filtro" role="group" aria-label="Situação das contas">
            ${FILTROS.map(([chave, rotulo]) => {
              const total = contas.filter((t) => chave === "todas" || situacao(t) === chave).length;
              return `<button type="button" class="filtro-chip${filtro === chave ? " ativo" : ""}" aria-pressed="${filtro === chave}" data-receber="filtro" data-id="${chave}">${rotulo} (${total})</button>`;
            }).join("")}
          </div>
          ${loteVisivel ? `<label class="receber-check"><input type="checkbox" id="receberTodas" ${selecionadas.length === abertas.length ? "checked" : ""}> Selecionar todas em aberto</label>` : ""}
        </div>
        ${!contas.length ? '<p class="sub">Este cliente ainda não tem contas.</p>'
          : linhas.length ? tabela(["Conta / origem", "Vencimento", "Valor", "Recebido", "Saldo", semAcao], linhas)
          : '<p class="sub receber-vazio">Nenhuma conta nesta situação.</p>'}
        ${loteVisivel ? `<div class="receber-lote"><div>
          ${selecionadas.length ? `<span class="sub">${selecionadas.length} selecionadas · ${m(selecionadas.reduce((total, t) => total + t.saldo, 0))}</span>` : ""}</div>
          <div class="receber-acoes">${botao("todas", "Receber todo o saldo")}
            ${selecionadas.length ? botao("selecionadas", "Receber selecionadas", "", "primario") : ""}</div>
        </div>` : ""}`;
    }
    $("receberDados").innerHTML = abas + `<div id="receberPainel" role="tabpanel" aria-labelledby="receberAba-${aba}">${painel}</div>`;
    const todas = $("receberTodas");
    if (todas) {
      const abertas = contas.filter((t) => t.saldo > 0);
      const marcadas = abertas.filter((t) => estado.marcadas.has(t.id)).length;
      todas.indeterminate = marcadas > 0 && marcadas < abertas.length;
    }
  }

  async function abrirVenda(id) {
    try {
      const r = await api("GET", "/api/pedidos/" + encodeURIComponent(id));
      const pedido = await r?.json().catch(() => null);
      if (!r?.ok || !pedido) throw erroOperacao(pedido?.erro || "Não foi possível abrir a venda.");
      abrirModalPedido(pedido, { consulta: true });
    } catch (e) { toast(e.message, "erro"); }
  }

  async function carregar({ foco = false } = {}) {
    const atual = ++estado.requisicao;
    prepararTela();
    try {
      if (estado.cliente) {
        const dados = await requisitar("GET", "/clientes/" + encodeURIComponent(estado.cliente));
        if (atual !== estado.requisicao) return;
        estado.extrato = dados;
        // Abre no que o cliente deve; sem nada em aberto, mostra todas as contas.
        if (!estado.filtro) estado.filtro = dados.contas.some((t) => t.saldo > 0) ? "aberto" : "todas";
        renderExtrato(dados);
      } else {
        const consulta = new URLSearchParams({ busca: $("receberBusca").value, situacao: $("receberSituacao").value, pagina: estado.pagina });
        const dados = await requisitar("GET", "?" + consulta);
        if (atual !== estado.requisicao) return;
        listar(dados);
      }
      $("receberEstado").hidden = true;
      if (foco) $("receberTitulo").focus();
    } catch (e) {
      if (atual !== estado.requisicao) return;
      $("receberEstado").innerHTML = `<p>${esc(e.message)}</p>${botao("recarregar", "Tentar de novo")}`;
      $("receberDados").replaceChildren();
      $("receberMetricas").hidden = true;
    } finally {
      if (atual === estado.requisicao) $("receberDados").setAttribute("aria-busy", "false");
    }
  }

  function selecionarCliente(id) {
    estado.cliente = id || null;
    estado.extrato = null;
    estado.marcadas.clear();
    estado.aba = "contas";
    estado.filtro = null;
  }

  function abrirCliente(id) {
    selecionarCliente(id);
    if (!$("aba-receber").classList.contains("ativa")) $("navReceber").click();
    else carregar({ foco: true });
  }

  function abrirVencidas() {
    $("receberBusca").value = "";
    $("receberSituacao").value = "vencido";
    estado.pagina = 1;
    abrirCliente(null);
  }

  const dialogo = $("receberDialogo");
  function abrirDialogo(titulo, html, variante) {
    dialogo.classList.toggle("receber-dialogo-form", Boolean(variante));
    dialogo.classList.toggle("receber-dialogo-avulsa", variante === "avulsa");
    $("receberDialogoTitulo").textContent = titulo;
    $("receberDialogoCorpo").innerHTML = html;
    if (!dialogo.open) dialogo.showModal();
  }

  function campo(rotulo, id, html) {
    return `<div class="campo"><label for="${id}">${rotulo}</label>${html}</div>`;
  }

  function campoValor(valor, somenteLeitura = false) {
    return campo("Valor (R$)", "receberValor",
      `<input type="text" id="receberValor" name="valor" inputmode="numeric" maxlength="14" value="${window.Dinheiro.formatar(Number(valor) / 100)}" ${somenteLeitura ? "readonly" : "required"}>`);
  }

  function campoData(valor) {
    return campo("Vencimento", "receberVence", `<input type="date" id="receberVence" name="vencimento" value="${esc(valor)}" required>`);
  }

  function formulario(acao, rotulo, conteudo, executar, classe = "primario", variante) {
    abrirDialogo(acao, `<form id="receberForm">${variante ? '<div class="receber-form-corpo">' + conteudo + '</div>' : conteudo}<p class="campo-erro" id="receberErro" role="alert"></p>
      <div class="cli-modal-acoes"><button type="button" class="secundario" data-receber="fechar">Voltar</button>${variante === "avulsa" ? '<strong id="receberAvulsaResumo" role="status"></strong>' : ""}<button type="submit" class="${classe}">${rotulo}</button></div></form>`, variante);
    const form = $("receberForm");
    window.Dinheiro.mascarar($("receberValor"));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const botaoSalvar = form.querySelector("[type=submit]");
      const fechar = $("receberDialogoFechar");
      const voltar = form.querySelector('[data-receber="fechar"]');
      if (botaoSalvar.disabled) return;
      const rotuloAtual = botaoSalvar.textContent;
      botaoSalvar.disabled = fechar.disabled = voltar.disabled = true;
      form.setAttribute("aria-busy", "true");
      botaoSalvar.textContent = "Registrando…";
      $("receberErro").textContent = "";
      try { await executar(new FormData(form)); }
      catch (e) { if (form.isConnected) $("receberErro").textContent = e.message; }
      finally {
        fechar.disabled = false;
        if (form.isConnected) {
          voltar.disabled = false;
          botaoSalvar.textContent = rotuloAtual;
          botaoSalvar.disabled = false;
          form.setAttribute("aria-busy", "false");
        }
      }
    });
    return form;
  }

  async function salvarSimples(metodo, caminho, corpo, mensagem) {
    await requisitar(metodo, caminho, corpo);
    dialogo.close();
    toast(mensagem);
    await carregar();
  }

  const valorForm = () => Math.round(window.Dinheiro.valor("receberValor") * 100);
  function motivo() {
    return campo("Motivo", "receberMotivo", '<input id="receberMotivo" name="motivo" maxlength="180" required>');
  }

  function baixa(contas, todas = false) {
    if (!contas.length) return;
    if (!estado.extrato.caixaAberto) {
      abrirDialogo("Caixa fechado", `<p class="sub">Abra o caixa para registrar o recebimento destas contas.</p>
        <div class="cli-modal-acoes">${botao("fechar", "Voltar")}${botao("caixa", "Ir para o caixa", "", "primario")}</div>`);
      return;
    }
    const chave = crypto.randomUUID();
    const total = contas.reduce((s, t) => s + t.saldo, 0);
    const itens = contas.map((t) => `<li>Conta #${t.id} · ${dia(t.vencimento)} · ${m(t.saldo)}</li>`).join("");
    formulario("Registrar recebimento", "Confirmar recebimento",
      `<p class="sub receber-baixa-cliente">${esc(estado.extrato.cliente.nome)}</p>
      <p><strong>${contas.length} ${contas.length === 1 ? "conta" : "contas"} · ${m(total)}</strong></p>
      ${campoValor(total, contas.length > 1 || todas)}
      ${contas.length === 1 && !todas ? '<p class="campo-nota">Para receber parte da conta, informe um valor menor que o saldo.</p>' : ""}
      ${campo("Forma recebida", "receberForma", `<select id="receberForma" name="forma" required><option value="">Escolha uma forma</option>
        ${Pagamentos.FORMAS_PAGAMENTO.map((f) => `<option>${esc(f)}</option>`).join("")}</select>`)}
      ${contas.length === 1 ? `<ul class="lista-dicas">${itens}</ul>` :
        `<details class="receber-baixa-contas"><summary>Ver contas selecionadas</summary><ul class="lista-dicas">${itens}</ul></details>`}`,
      async (dados) => {
        const valor = valorForm();
        if (valor <= 0 || valor > total) throw erroOperacao("Informe um valor maior que zero e até " + m(total) + ".");
        const b = await requisitar("POST", "/baixas", { chave, clienteId: estado.cliente, titulos: contas.map((t) => t.id),
          todas, saldoEsperado: total, valor, forma: dados.get("forma") });
        estado.marcadas.clear();
        toast("Recebimento registrado.");
        // Se falhar a consulta ao comprovante, reabrir o extrato permite repeti-la sem gravar outra baixa.
        dialogo.close();
        await carregar();
        await abrirComprovante(b.id).catch((e) => toast(e.message, "erro"));
      }, "primario", "baixa");
  }

  async function abrirComprovante(id) {
    const b = await requisitar("GET", "/baixas/" + id);
    abrirDialogo("Comprovante de pagamento", `<pre class="cupom-preview receber-cupom">${esc(ComprovanteCaixa.montarRecebimentoConta(b, painelNome))}</pre>
      <p class="sub" id="receberImpressao" role="status"></p>
      <div class="cli-modal-acoes">${botao("fechar", "Voltar ao extrato")}${botao("imprimir", "Imprimir comprovante", id, "primario")}</div>`);
  }

  function ligarBuscaClientes({ busca, lista, aviso, caminho, vazio, aoSelecionar, ativo, instrucao = "" }) {
    let versao = 0;
    let timer;
    busca.addEventListener("input", () => {
      const atual = ++versao;
      clearTimeout(timer);
      lista.replaceChildren();
      lista.hidden = true;
      const q = busca.value.trim();
      aviso.textContent = q ? "" : instrucao;
      if (!q) return;
      timer = setTimeout(async () => {
        const vigente = () => atual === versao && busca.isConnected && ativo();
        if (!vigente()) return;
        aviso.textContent = "Buscando clientes…";
        try {
          const dados = await requisitar("GET", caminho + "?" + new URLSearchParams({ q }));
          if (!vigente()) return;
          for (const cliente of dados) {
            const item = document.createElement("li");
            const botao = document.createElement("button");
            botao.type = "button";
            botao.className = "secundario";
            const documento = cliente.documentoFinal ? "Final " + cliente.documentoFinal
              : cliFmtDocumento(cliente.documento, cliente.tipo);
            botao.innerHTML = `<strong>${esc(cliente.nome)}</strong><span>${esc(documento || "Sem documento")}</span>
              <span>${esc(cliFmtTelefone(cliente.telefone) || "Sem telefone")}</span>`;
            botao.addEventListener("click", () => aoSelecionar(cliente));
            item.append(botao);
            lista.append(item);
          }
          lista.hidden = !dados.length;
          aviso.textContent = dados.length ? "" : vazio;
        } catch (e) {
          if (vigente()) aviso.textContent = e.message;
        }
      }, 250);
    });
    busca.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && !lista.hidden) {
        event.preventDefault();
        lista.querySelector("button")?.focus();
      }
      if (event.key === "Enter") event.preventDefault();
    });
  }

  function dataMensal(data, deslocamento) {
    const [ano, mes, dia] = data.split("-").map(Number);
    const fimDoMes = new Date(Date.UTC(ano, mes + deslocamento, 0)).getUTCDate();
    return new Date(Date.UTC(ano, mes + deslocamento - 1, Math.min(dia, fimDoMes))).toISOString().slice(0, 10);
  }

  function escolherClienteAvulsa(form, inicial, aoSelecionar) {
    const busca = $("receberAvulsaBusca");
    const lista = $("receberAvulsaLista");
    const aviso = $("receberAvulsaAviso");
    const ativo = () => form.isConnected && dialogo.open;
    let digitou = false;
    busca.addEventListener("input", () => { digitou = true; });
    const selecionar = (cliente) => {
      $("receberAvulsaBuscaArea").hidden = !!cliente;
      $("receberAvulsaCadastro").hidden = !cliente;
      if (cliente) {
        $("receberAvulsaNome").textContent = cliente.nome;
        $("receberAvulsaDocumento").textContent = cliFmtDocumento(cliente.documento, cliente.tipo) || "Não informado";
        $("receberAvulsaTelefone").textContent = cliFmtTelefone(cliente.telefone) || "Não informado";
      }
      aoSelecionar(cliente);
    };
    ligarBuscaClientes({
      busca, lista, aviso, ativo, caminho: "/avulsas/clientes",
      vazio: "Nenhum cliente encontrado.", aoSelecionar: selecionar, instrucao: "Digite para buscar no cadastro.",
    });
    $("receberAvulsaTrocar").addEventListener("click", () => {
      selecionar(null);
      busca.focus();
      busca.select();
    });
    if (inicial) {
      aviso.textContent = "Buscando cliente…";
      requisitar("GET", "/avulsas/clientes?" + new URLSearchParams({ id: inicial })).then((cliente) => {
        if (!ativo() || digitou || $("receberAvulsaBuscaArea").hidden) return;
        aviso.textContent = "";
        selecionar(cliente);
      }).catch((e) => {
        if (ativo() && !digitou) aviso.textContent = e.message;
      });
    }
  }

  function avulsa() {
    const inicial = estado.cliente;
    const dataInicial = estado.extrato?.data || "";
    let chave = crypto.randomUUID();
    let cliente = null;
    let enviada = null;
    let pedidoVinculado = null;
    const permiteVincular = painelPode("pedidos.editar") && painelPode("caixa.receber");
    const conteudo = `<section class="receber-avulsa-secao" aria-labelledby="receberAvulsaClienteTitulo">
      <h4 id="receberAvulsaClienteTitulo">Cliente</h4>
      <div id="receberAvulsaBuscaArea">
        ${campo("Buscar cliente", "receberAvulsaBusca", '<input type="search" id="receberAvulsaBusca" name="buscaCliente" autocomplete="off" placeholder="Nome, CPF, CNPJ ou telefone" autofocus>')}
        <ul class="receber-avulsa-lista" id="receberAvulsaLista" aria-label="Resultados da busca" hidden></ul>
        <p class="receber-avulsa-nota" id="receberAvulsaAviso" role="status">Digite para buscar no cadastro.</p>
      </div>
      <div id="receberAvulsaCadastro" hidden>
        <dl class="receber-avulsa-cadastro">
          <div><dt>Nome</dt><dd id="receberAvulsaNome"></dd></div>
          <div><dt>CPF ou CNPJ</dt><dd id="receberAvulsaDocumento"></dd></div>
          <div><dt>Telefone</dt><dd id="receberAvulsaTelefone"></dd></div>
        </dl>
        <button class="secundario mini" type="button" id="receberAvulsaTrocar">Trocar cliente</button>
      </div>
    </section>
    <fieldset class="receber-avulsa-secao receber-avulsa-dados" id="receberAvulsaDados" disabled hidden>
      <h4>Lançamento</h4>
      ${permiteVincular ? `<div class="receber-avulsa-pedido">
        ${campo("Número do pedido (opcional)", "receberAvulsaPedido", '<input type="search" id="receberAvulsaPedido" inputmode="numeric" maxlength="15" autocomplete="off">')}
        <div id="receberAvulsaPedidoDetalhe" class="ped-item" hidden></div>
        <p id="receberAvulsaPedidoAviso" class="receber-avulsa-nota" role="status"></p>
        ${painelAtor?.tipo === "dono" ? '<label class="caixa-alternar" id="receberAvulsaConfirmacao" hidden><input type="checkbox" name="confirmouLimite"> Confirmo a venda acima do limite</label>' : ""}
      </div>` : ""}
      <fieldset class="receber-avulsa-modos">
        <legend>Tipo de lançamento</legend>
        <div class="receber-avulsa-grid">
          <label class="receber-avulsa-modo"><input type="radio" name="modo" value="unico" checked> Único</label>
          <label class="receber-avulsa-modo"><input type="radio" name="modo" value="parcelado"> Parcelado</label>
        </div>
      </fieldset>
      <div class="receber-avulsa-grid receber-avulsa-campos">
        ${campo("Valor total (R$)", "receberValor", '<input type="text" id="receberValor" name="valor" inputmode="numeric" maxlength="14" value="0,00" required>')}
        ${campoData(dataInicial)}
        <div id="receberAvulsaQuantidadeCampo" hidden>
          ${campo("Quantidade de parcelas", "receberAvulsaQuantidade", '<input type="number" id="receberAvulsaQuantidade" name="quantidade" value="2" min="2" max="120" step="1" inputmode="numeric" required disabled>')}
        </div>
        ${campo("Referência", "receberRef", '<input id="receberRef" name="referencia" maxlength="180" placeholder="Ex.: saldo do caderno" required>')}
      </div>
      <div class="receber-avulsa-parcelas" id="receberAvulsaParcelas" hidden>
        <h4>Parcelas</h4>
        <p class="receber-avulsa-nota">Você pode ajustar datas e valores antes de lançar.</p>
        <div id="receberAvulsaLinhas"></div>
        <button type="button" class="secundario mini" id="receberAvulsaRedistribuir">Redistribuir parcelas</button>
      </div>
    </fieldset>`;

    const form = formulario("Lançar conta avulsa", "Lançar conta", conteudo, async (dados) => {
      if (!cliente) throw erroOperacao("Selecione o cliente.");
      if ($("receberAvulsaPedido")?.value.trim() && !pedidoVinculado) throw erroOperacao("Confira o número e a situação do pedido.");
      const valor = valorForm();
      if (valor <= 0) throw erroOperacao("Informe um valor maior que zero.");
      const corpo = { clienteId: cliente.id, valor, referencia: dados.get("referencia"), vencimento: dados.get("vencimento") };
      if (pedidoVinculado) {
        corpo.pedidoId = pedidoVinculado.id;
        corpo.confirmouLimite = dados.get("confirmouLimite") === "on";
      }
      const parcelas = lerParcelas();
      if (parcelado()) {
        if (parcelas.length < 2 || parcelas.some((p) => !p.vencimento || p.valor <= 0) ||
            parcelas.reduce((soma, p) => soma + p.valor, 0) !== valor) {
          throw erroOperacao("Informe os vencimentos e valores positivos. A soma das parcelas deve ser igual ao valor total.");
        }
        corpo.parcelas = parcelas;
      }
      const dadosAtuais = JSON.stringify(corpo);
      // Conserva a chave em caso de resposta perdida. Uma tentativa editada não grava outra
      // conta até o operador repetir com os dados enviados ou conferir o extrato.
      if (enviada && enviada !== dadosAtuais) throw erroOperacao("Restaure os dados da tentativa anterior ou confira o extrato antes de fazer um novo lançamento.");
      enviada = dadosAtuais;
      try {
        await requisitar("POST", pedidoVinculado ? "/avulsas/pedidos/" + pedidoVinculado.id : "/avulsas", { ...corpo, chave });
      } catch (e) {
        if (e.status === 400 || e.status === 403 || e.status === 404 || (pedidoVinculado && e.status === 409)) {
          enviada = null;
          chave = crypto.randomUUID();
        }
        if (pedidoVinculado && e.message === "Confirme a venda acima do limite de crédito." && $("receberAvulsaConfirmacao")) {
          $("receberAvulsaConfirmacao").hidden = false;
        }
        if (e instanceof TypeError) throw erroOperacao("Falha na conexão. Tente novamente com os mesmos dados.");
        throw e;
      }
      dialogo.close();
      toast(corpo.parcelas ? corpo.parcelas.length + " parcelas lançadas." : "Conta avulsa lançada.");
      abrirCliente(corpo.clienteId);
    }, "primario", "avulsa");

    const dados = $("receberAvulsaDados");
    const quantidade = $("receberAvulsaQuantidade");
    const linhas = $("receberAvulsaLinhas");
    const salvar = form.querySelector("[type=submit]");
    const parcelado = () => form.elements.modo.value === "parcelado";

    function lerParcelas() {
      return Array.from(linhas.children, (linha) => ({
        vencimento: linha.querySelector('input[type="date"]').value,
        valor: Math.round(window.Dinheiro.valor(linha.querySelector('input[inputmode="numeric"]')) * 100),
      }));
    }

    function atualizarResumo() {
      const parcelas = lerParcelas();
      const total = valorForm();
      const soma = parcelas.reduce((acumulado, parcela) => acumulado + parcela.valor, 0);
      $("receberAvulsaResumo").textContent = !cliente ? "" : parcelado() && parcelas.length
        ? parcelas.length + " parcelas · " + m(soma) : m(total);
      salvar.textContent = parcelado() ? "Lançar parcelas" : "Lançar conta";
      $("receberErro").textContent = parcelado() && parcelas.length && soma !== total
        ? "A soma das parcelas deve ser igual ao valor total." : "";
    }

    function gerarParcelas() {
      linhas.replaceChildren();
      const numero = quantidade.valueAsNumber;
      const data = $("receberVence").value;
      const valor = valorForm();
      if (parcelado() && quantidade.checkValidity() && numero >= 2 && data && valor >= numero) {
        const base = Math.floor(valor / numero);
        for (let indice = 0; indice < numero; indice++) {
          const parcela = document.createElement("div");
          parcela.className = "receber-avulsa-linha";
          const sufixo = "receberAvulsaParcela" + indice;
          const centavos = base + (indice === numero - 1 ? valor % numero : 0);
          parcela.innerHTML = `<strong>Parcela ${indice + 1}</strong>
            ${campo("Vencimento", sufixo + "Data", `<input id="${sufixo}Data" name="parcelaVencimento" type="date" value="${dataMensal(data, indice)}" required>`)}
            ${campo("Valor (R$)", sufixo + "Valor", `<input id="${sufixo}Valor" name="parcelaValor" type="text" inputmode="numeric" maxlength="14" value="${window.Dinheiro.formatar(centavos / 100)}" required>`)}`;
          linhas.append(parcela);
          window.Dinheiro.mascarar($(sufixo + "Valor"));
        }
      }
      atualizarResumo();
    }

    function mudarModo() {
      const ativo = parcelado();
      $("receberAvulsaQuantidadeCampo").hidden = !ativo;
      quantidade.disabled = !ativo;
      $("receberAvulsaParcelas").hidden = !ativo;
      form.querySelector('label[for="receberVence"]').textContent = ativo ? "Primeiro vencimento" : "Vencimento";
      gerarParcelas();
    }

    salvar.disabled = true;
    escolherClienteAvulsa(form, inicial, (selecionado) => {
      cliente = selecionado;
      dados.hidden = dados.disabled = salvar.disabled = !selecionado;
      // A regra de vencimento do cadastro preenche a data; o operador ainda pode mudar.
      if (selecionado?.vencimento) {
        $("receberVence").value = selecionado.vencimento;
        gerarParcelas();
      }
      atualizarResumo();
      if (selecionado) $("receberValor").focus();
    });
    for (const radio of form.elements.modo) radio.addEventListener("change", mudarModo);
    for (const campo of [$("receberValor"), $("receberVence"), quantidade]) campo.addEventListener("change", gerarParcelas);
    linhas.addEventListener("input", atualizarResumo);
    $("receberAvulsaRedistribuir").addEventListener("click", gerarParcelas);
    const numero = $("receberAvulsaPedido");
    if (numero) {
      const detalhe = $("receberAvulsaPedidoDetalhe");
      const aviso = $("receberAvulsaPedidoAviso");
      const valor = $("receberValor");
      const referencia = $("receberRef");
      const confirmacao = $("receberAvulsaConfirmacao");
      let versao = 0;
      let timer;
      let valorManual = "";
      let referenciaAutomatica = "";
      numero.addEventListener("input", () => {
        const atual = ++versao;
        clearTimeout(timer);
        const busca = numero.value.trim();
        pedidoVinculado = null;
        detalhe.hidden = true;
        aviso.textContent = "";
        if (confirmacao) {
          confirmacao.hidden = true;
          confirmacao.querySelector("input").checked = false;
        }
        if (!valor.readOnly && busca) valorManual = valor.value;
        valor.readOnly = !!busca;
        if (!busca) {
          valor.value = valorManual;
          if (referencia.value === referenciaAutomatica) referencia.value = "";
          gerarParcelas();
          return;
        }
        if (!/^\d+$/.test(busca)) { aviso.textContent = "Informe o número do pedido."; return; }
        aviso.textContent = "Buscando pedido…";
        timer = setTimeout(async () => {
          try {
            const pedido = await requisitar("GET", "/avulsas/pedido/" + encodeURIComponent(busca));
            if (atual !== versao || !form.isConnected || !dialogo.open) return;
            detalhe.innerHTML = `<span class="ped-item-info"><strong>Pedido #${pedido.numero}</strong>
              <span class="sub">${esc([pedido.cliente, pedido.pagamento, pedido.recebido ? "Pagamento recebido" : "Aguardando pagamento"].filter(Boolean).join(" · "))}</span></span>
              <strong class="ped-item-preco">${m(pedido.valor)}</strong>`;
            detalhe.hidden = false;
            if (pedido.mesa || pedido.cancelado || pedido.recebido) {
              aviso.textContent = pedido.mesa ? "O pagamento é tratado no fechamento da mesa."
                : pedido.cancelado ? "Pedido cancelado."
                : "Estorne o recebimento no Caixa antes de vincular este pedido.";
              return;
            }
            pedidoVinculado = pedido;
            if (!referencia.value || referencia.value === referenciaAutomatica) {
              referenciaAutomatica = "Pedido #" + pedido.numero;
              referencia.value = referenciaAutomatica;
            }
            window.Dinheiro.setValor(valor, pedido.valor / 100);
            aviso.textContent = "Ao lançar, o pedido passa para A Prazo.";
            gerarParcelas();
          } catch (e) {
            if (atual === versao && form.isConnected && dialogo.open) aviso.textContent = e.message;
          }
        }, 250);
      });
    }
  }

  function tratarAcao(acao, id) {
    const t = estado.extrato?.contas.find((conta) => conta.id === Number(id));
    switch (acao) {
      case "cliente": abrirCliente(id); break;
      case "pagina": estado.pagina = Number(id); carregar({ foco: true }); break;
      case "limpar": $("receberBusca").value = ""; $("receberSituacao").value = "aberto"; estado.pagina = 1; carregar(); break;
      case "recarregar": carregar(); break;
      case "aba": trocarAba(id); break;
      case "filtro": estado.filtro = id; renderExtrato(estado.extrato); document.querySelector(`[data-receber="filtro"][data-id="${id}"]`)?.focus(); break;
      case "venda": abrirVenda(id); break;
      case "avulsa": avulsa(); break;
      case "fechar": if ($("receberForm")?.getAttribute("aria-busy") !== "true") dialogo.close(); break;
      case "caixa": dialogo.close(); document.querySelector('nav button[data-aba="caixa"]')?.click(); break;
      case "individual": if (t) baixa([t]); break;
      case "selecionadas": baixa(estado.extrato.contas.filter((c) => c.saldo && estado.marcadas.has(c.id))); break;
      case "todas": baixa(estado.extrato.contas.filter((c) => c.saldo), true); break;
      case "ajustar":
        if (t) formulario("Editar conta #" + id, "Salvar ajuste", `<p class="sub">Já recebido: ${m(t.recebido)}</p>` +
          campoData(t.vencimento) + campoValor(t.valor) + motivo(), (f) => salvarSimples("PATCH", "/titulos/" + id,
          { valor: valorForm(), vencimento: f.get("vencimento"), motivo: f.get("motivo") }, "Ajuste registrado no extrato."));
        break;
      case "cancelar":
        formulario("Cancelar conta avulsa #" + id, "Cancelar conta", motivo(),
          (f) => salvarSimples("POST", "/titulos/" + id + "/cancelar", { motivo: f.get("motivo") }, "Conta avulsa cancelada."), "perigo");
        break;
      case "comprovante": abrirComprovante(id).catch((e) => toast(e.message, "erro")); break;
      case "estorno":
        formulario("Estornar recebimento #" + id, "Estornar recebimento",
          '<p class="sub">As contas voltam a ter saldo em aberto e o caixa registra a saída correspondente.</p>' + motivo(),
          (f) => salvarSimples("POST", "/baixas/" + id + "/estornar", { motivo: f.get("motivo") }, "Recebimento estornado."), "perigo");
        break;
    }
  }

  function trocarAba(aba) {
    estado.aba = aba;
    renderExtrato(estado.extrato);
    $("receberAba-" + aba)?.focus();
  }

  async function imprimir(btn, id) {
    const mensagem = $("receberImpressao");
    btn.disabled = true;
    mensagem.textContent = "Enviando para a impressora…";
    try {
      await requisitar("POST", "/baixas/" + id + "/imprimir", {});
      mensagem.textContent = "Comprovante enviado à fila de impressão.";
    } catch (e) { mensagem.textContent = e.message + " Você pode reimprimir pelo histórico."; }
    finally { btn.disabled = false; }
  }

  let timerBusca;
  $("receberBusca").addEventListener("input", () => {
    ++estado.requisicao; clearTimeout(timerBusca); estado.pagina = 1; timerBusca = setTimeout(carregar, 250);
  });
  $("receberSituacao").addEventListener("change", () => { estado.pagina = 1; carregar(); });
  $("receberVoltar").addEventListener("click", () => abrirCliente(null));
  $("receberAvulsa").addEventListener("click", avulsa);
  ligarRegra();
  $("receberEditarCliente").addEventListener("click", () => { if (estado.cliente) abrirModalCliente(estado.cliente); });
  $("receberDialogoFechar").addEventListener("click", () => dialogo.close());
  dialogo.addEventListener("cancel", (e) => {
    if ($("receberForm")?.getAttribute("aria-busy") === "true") e.preventDefault();
  });
  for (const raiz of [$("aba-receber"), dialogo]) {
    raiz.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-receber]");
      if (!btn) return;
      if (btn.dataset.receber === "imprimir") imprimir(btn, btn.dataset.id);
      else tratarAcao(btn.dataset.receber, btn.dataset.id);
    });
  }
  $("receberDados").addEventListener("keydown", (e) => {
    if (e.target.getAttribute("role") !== "tab" || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    trocarAba(estado.aba === "contas" ? "historico" : "contas");
  });
  $("receberDados").addEventListener("change", (e) => {
    if (e.target.id === "receberTodas") {
      estado.marcadas = new Set(e.target.checked ? estado.extrato.contas.filter((t) => t.saldo).map((t) => t.id) : []);
    } else if (e.target.dataset.titulo) {
      const id = Number(e.target.dataset.titulo);
      if (e.target.checked) estado.marcadas.add(id);
      else estado.marcadas.delete(id);
    } else return;
    renderExtrato(estado.extrato);
    (e.target.id ? $(e.target.id) : document.querySelector(`[data-titulo="${e.target.dataset.titulo}"]`))?.focus();
  });

  function formasVenda(lista) { return estado.novasVendas ? [...lista, formaPrazo] : lista; }

  function reiniciarPrazo(id) {
    parcelas.set(id, { chave: crypto.randomUUID(), credito: null, vencimento: "", confirmou: false });
  }

  function blocoPrazo(id) {
    return estado.novasVendas ? `<div id="${id}Prazo" class="cli-secao receber-prazo" hidden></div>` : "";
  }

  function montarPrazo(bloco, id, estadoPrazo) {
    bloco.innerHTML = `<div class="cli-secao-tit">Venda A Prazo</div>
      <div id="${id}BuscaArea">
        ${campo("Buscar cliente", id + "Busca", `<input type="search" id="${id}Busca"
          placeholder="Nome, CPF, CNPJ ou telefone" autocomplete="off">`)}
        <ul id="${id}ClientesEncontrados" class="receber-avulsa-lista" aria-label="Clientes encontrados" hidden></ul>
        <p class="campo-nota" id="${id}Aviso" role="status"></p>
      </div>
      <div id="${id}Cadastro" hidden>
        <div class="receber-prazo-grade">
          <div class="receber-prazo-identidade">
            <span class="ped-bloco-titulo">Cliente</span>
            <strong id="${id}Nome"></strong><p class="campo-nota" id="${id}Dados"></p>
            <button type="button" class="secundario mini" id="${id}Trocar">Trocar cliente</button>
          </div>
          ${campo("Vencimento", id + "Vence", `<input type="date" id="${id}Vence">`)}
        </div>
        <dl class="receber-prazo-resumo" id="${id}Resumo" hidden>
          <div><dt>Limite</dt><dd id="${id}Limite"></dd></div>
          <div><dt>Em aberto</dt><dd id="${id}EmAberto"></dd></div>
          <div><dt>Disponível</dt><dd id="${id}Disponivel"></dd></div>
        </dl>
        <p class="campo-nota" id="${id}Credito" role="status"></p>
        <label class="caixa-alternar" id="${id}Confirma" hidden><input type="checkbox" id="${id}ConfirmaLimite"> Confirmo a venda acima do limite</label>
      </div>`;
    const busca = $(id + "Busca");
    const vencimento = $(id + "Vence");
    const confirmou = $(id + "ConfirmaLimite");
    function mostrarCliente() {
      const cliente = estadoPrazo.cliente;
      $(id + "BuscaArea").hidden = !!cliente;
      $(id + "Cadastro").hidden = !cliente;
      if (cliente) {
        $(id + "Nome").textContent = cliente.nome;
        $(id + "Dados").textContent = [
          cliente.documentoFinal && "Documento final " + cliente.documentoFinal,
          cliFmtTelefone(cliente.telefone),
        ].filter(Boolean).join(" · ");
      }
      vencimento.disabled = !estadoPrazo.credito;
      vencimento.value = estadoPrazo.vencimento;
      confirmou.checked = estadoPrazo.confirmou;
      atualizarCredito(id, estadoPrazo);
    }
    async function selecionar(cliente) {
      const consulta = estadoPrazo.consulta = (estadoPrazo.consulta || 0) + 1;
      Object.assign(estadoPrazo, {
        cliente, credito: null, confirmou: false, vencimento: "",
        aviso: cliente ? "Consultando crédito…" : "",
      });
      mostrarCliente();
      if (!cliente) {
        busca.focus();
        busca.select();
        return;
      }
      // Mantém o foco dentro do bloco mesmo se a consulta demorar ou falhar.
      $(id + "Trocar").focus();
      try {
        const credito = await requisitar("GET", "/clientes/" + cliente.id + "/credito");
        if (!bloco.isConnected || consulta !== estadoPrazo.consulta) return;
        Object.assign(estadoPrazo, { credito, vencimento: credito.vencimento, aviso: "" });
        mostrarCliente();
        if (!bloco.hidden && document.activeElement === $(id + "Trocar")) vencimento.focus();
      } catch (e) {
        if (!bloco.isConnected || consulta !== estadoPrazo.consulta) return;
        estadoPrazo.aviso = e.message;
        atualizarCredito(id, estadoPrazo);
      }
    }
    ligarBuscaClientes({
      busca, lista: $(id + "ClientesEncontrados"), aviso: $(id + "Aviso"),
      caminho: "/clientes", vazio: "Nenhum cliente habilitado para A Prazo.",
      ativo: () => !estadoPrazo.cliente, aoSelecionar: selecionar,
    });
    $(id + "Trocar").addEventListener("click", () => selecionar(null));
    vencimento.addEventListener("change", () => { estadoPrazo.vencimento = vencimento.value; });
    confirmou.addEventListener("change", () => { estadoPrazo.confirmou = confirmou.checked; });
    mostrarCliente();
  }

  function atualizarPrazo(id, forma, pagamentos, valorEntrada = 0) {
    const bloco = $(id + "Prazo");
    if (!bloco) return;
    const total = pagamentos.filter((p) => p.forma === formaPrazo).reduce((s, p) => s + Math.round(p.valor * 100), 0);
    bloco.hidden = forma !== formaPrazo && total === 0;
    if (bloco.hidden) return;
    if (!parcelas.has(id)) reiniciarPrazo(id);
    const estadoPrazo = parcelas.get(id);
    estadoPrazo.valor = total + (forma === formaPrazo ? Math.round(Number(valorEntrada || 0) * 100) : 0);
    if (!bloco.childElementCount) montarPrazo(bloco, id, estadoPrazo);
    atualizarCredito(id, estadoPrazo);
  }

  function atualizarCredito(id, estadoPrazo) {
    const c = estadoPrazo.credito;
    const acima = c?.disponivel != null && estadoPrazo.valor > c.disponivel;
    const credito = $(id + "Credito");
    // Limite, Em aberto e Disponível em três cartões; a linha de status fica para aviso e erro.
    $(id + "Resumo").hidden = !c;
    if (c) {
      const semLimite = c.disponivel == null;
      $(id + "Limite").textContent = semLimite ? "Sem limite" : m(c.limite);
      $(id + "EmAberto").textContent = m(c.saldo || 0);
      const disponivel = $(id + "Disponivel");
      disponivel.textContent = semLimite ? "Sem limite" : m(c.disponivel);
      disponivel.classList.toggle("acima", acima || (!semLimite && c.disponivel === 0));
    }
    credito.textContent = c ? (acima ? "O valor A Prazo supera o crédito disponível." : "") : estadoPrazo.aviso || "";
    credito.classList.toggle("erro-hint", acima || (!!estadoPrazo.aviso && estadoPrazo.aviso !== "Consultando crédito…"));
    $(id + "Confirma").hidden = !(acima && c.excesso === "avisar");
  }

  function dadosPrazo(id, pagamentos) {
    const total = pagamentos.filter((p) => p.forma === formaPrazo).reduce((s, p) => s + Math.round(p.valor * 100), 0);
    if (total === 0) return undefined;
    const p = parcelas.get(id);
    if (!p?.credito || !p.vencimento) throw erroOperacao("Selecione o cliente e confirme o vencimento da venda A Prazo.");
    if (p.credito.disponivel != null && total > p.credito.disponivel) {
      if (p.credito.excesso === "bloquear") throw erroOperacao("O valor A Prazo supera o crédito disponível.");
      if (!p.confirmou) throw erroOperacao("Confirme a venda acima do limite de crédito.");
    }
    return { clienteId: p.credito.id, vencimento: p.vencimento, confirmouLimite: p.confirmou, chave: p.chave };
  }

  function montarEdicaoPagamento(raiz, pedido, atualizarPedido) {
    const rodape = $("pedidoEdicaoPgRodape");
    if (!rodape) return;
    rodape.replaceChildren();
    rodape.hidden = true;
    if (!raiz) return;
    const id = "pedidoEditarPg";
    const pendente = !pedido.recebidoEm && pedido.pagamento === formaPrazo;
    const formas = formasVenda(mesaFormasPagamento());
    const atual = formas.includes(pedido.pagamento) ? pedido.pagamento : formas[0];
    raiz.innerHTML = `<button class="secundario mini" type="button" aria-expanded="false" aria-controls="pedidoEdicaoPgForm">
      ${pendente ? "Vincular cliente" : "Alterar pagamento"}</button>
      <form id="pedidoEdicaoPgForm" class="ped-edicao-pagamento" hidden>
        ${pedido.recebidoEm
          ? '<p class="campo-nota">Estorne o recebimento no Caixa antes de alterar o pagamento.</p>'
          : `<div class="ped-edicao-pagamento-cab">${campo("Nova forma de pagamento", id + "Forma", `<select id="${id}Forma">${formas.map((forma) =>
              `<option value="${esc(forma)}" ${forma === atual ? "selected" : ""}>${esc(forma)}</option>`).join("")}</select>`)}
            <div id="${id}Vinculo" class="filtro-chips" role="group" aria-label="Vínculo do cliente" hidden>
              <button type="button" class="filtro-chip ativo" aria-pressed="true" data-vinculo="agora">Vincular agora</button>
              <button type="button" class="filtro-chip" aria-pressed="false" data-vinculo="depois">Vincular depois</button>
            </div></div>
            <p class="campo-nota" id="${id}Depois" hidden>Vincule o cliente depois para lançar a conta no extrato.</p>
            ${blocoPrazo(id)}
            <p class="campo-erro" role="alert"></p>`}
      </form>`;
    const botao = raiz.querySelector("button");
    const form = raiz.querySelector("form");
    if (!pedido.recebidoEm) $("pedidoEdicaoPgArea").append(form);
    botao.addEventListener("click", () => {
      form.hidden = !form.hidden;
      botao.setAttribute("aria-expanded", String(!form.hidden));
      if (!pedido.recebidoEm) rodape.hidden = form.hidden;
      if (!form.hidden) form.querySelector("select")?.focus();
    });
    if (pedido.recebidoEm) return;

    reiniciarPrazo(id);
    const forma = $(id + "Forma");
    const erro = form.querySelector("[role=alert]");
    const escolhas = [...form.querySelectorAll("[data-vinculo]")];
    rodape.innerHTML = '<button type="button" class="secundario" data-voltar>Voltar</button>' +
      '<button type="submit" class="primario" form="pedidoEdicaoPgForm">Salvar pagamento</button>';
    const salvar = rodape.querySelector("[type=submit]");
    let depois = false;
    function renderizar() {
      const prazo = forma.value === formaPrazo;
      $(id + "Vinculo").hidden = !prazo;
      $(id + "Depois").hidden = !prazo || !depois;
      for (const opcao of escolhas) {
        const ativa = (opcao.dataset.vinculo === "depois") === depois;
        opcao.classList.toggle("ativo", ativa);
        opcao.setAttribute("aria-pressed", String(ativa));
      }
      atualizarPrazo(id, prazo && !depois ? formaPrazo : "", [], pedido.total);
      erro.textContent = "";
    }
    forma.addEventListener("change", renderizar);
    for (const opcao of escolhas) opcao.addEventListener("click", () => {
      depois = opcao.dataset.vinculo === "depois";
      renderizar();
    });
    rodape.querySelector("[data-voltar]").addEventListener("click", () => { botao.click(); botao.focus(); });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (salvar.disabled) return;
      salvar.disabled = true;
      erro.textContent = "";
      try {
        const prazo = forma.value === formaPrazo && !depois
          ? dadosPrazo(id, [{ forma: formaPrazo, valor: pedido.total }]) : undefined;
        const resposta = await api("PATCH", "/api/pedidos/" + pedido.id + "/pagamento", {
          forma: forma.value, valor: Math.round(pedido.total * 100), prazo,
        });
        if (!resposta?.ok) throw erroOperacao((await resposta?.json())?.erro || "Não foi possível alterar o pagamento.");
        atualizarPedido(await resposta.json());
      } catch (e) {
        erro.textContent = e instanceof TypeError ? "Falha na conexão. Tente novamente." : e.message;
      } finally {
        salvar.disabled = false;
      }
    });
    renderizar();
  }

  window.ContasReceber = { iniciar, carregar, abrirCliente, abrirVencidas, formasVenda, reiniciarPrazo, blocoPrazo, atualizarPrazo, dadosPrazo, montarEdicaoPagamento,
    visivel: () => estado.visivel };
})();
