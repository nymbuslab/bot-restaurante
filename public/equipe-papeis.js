// ============================================================
// Equipe: papéis e permissões (T-05.06, prancheta papeis-permissoes).
// A tabela agrupa as 28 permissões editáveis por tela; as 4 exclusivas do Admin
// nunca aparecem. O papel Admin é só leitura. Tudo vem de /api/equipe/papeis e
// volta para lá ao salvar: a mudança vale na próxima ação de quem já entrou (D-03).
//
// Lógica pura (testável no Node): linhasDaTabela, editavel, alternar, lerDesconto,
// sujo e qtdPessoas. Dual-mode: window.EquipePapeis no browser, module.exports no Node.
// ============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.EquipePapeis = api;
})(this, function () {
  // Ordem e rótulos da prancheta aprovada. sensivel: sem a permissão, a pessoa
  // pede autorização na hora.
  const TELAS = [
    ["Dashboard", [["dashboard.ver", "Ver"], ["dashboard.lucratividade", "Ver custos e lucro"]]],
    ["Pedidos", [["pedidos.ver", "Ver"], ["pedidos.editar", "Editar"], ["pedidos.cancelar", "Cancelar", 1]]],
    ["PDV e comandas", [["pdv.operar", "Vender"]]],
    ["Mesas", [["mesas.operar", "Operar"]]],
    ["Caixa", [["caixa.ver", "Ver"], ["caixa.receber", "Receber"], ["caixa.abrir", "Abrir"], ["caixa.fechar", "Fechar"],
      ["caixa.sangria", "Sangria e suprimento", 1], ["caixa.estornar", "Estornar", 1],
      ["caixa.assumir", "Assumir ou fechar o caixa de outra pessoa", 1]]],
    ["Cardápio", [["cardapio.editar", "Editar produtos, categorias e complementos"]]],
    ["Estoque", [["estoque.ver", "Ver"], ["estoque.movimentar", "Movimentar"]]],
    ["Clientes", [["clientes.ver", "Ver"], ["clientes.editar", "Editar"]]],
    ["Contas a Receber", [["receber.ver", "Ver"], ["receber.receber", "Receber"], ["receber.estornar", "Estornar e ajustar", 1],
      ["receber.liberar_credito", "A Prazo acima do limite ou vencido", 1]]],
    ["Relatórios", [["relatorios.ver", "Ver"]]],
    ["Configurações", [["configuracoes.editar", "Editar"]]],
    ["Financeiro", [["financeiro.ver", "Ver"], ["financeiro.gerenciar", "Gerenciar"], ["fornecedores.gerenciar", "Fornecedores"]]],
  ];

  const DESCRICAO = {
    Admin: "Acesso total",
    Supervisor: "Gerente do turno: libera ações sensíveis",
    Atendente: "Balcão, caixa e clientes",
    "Garçom": "Pedidos, PDV e mesas",
  };

  // Só o que o catálogo diz que é editável entra; tela sem ação nenhuma some.
  function linhasDaTabela(catalogo) {
    const editaveis = (catalogo && catalogo.EDITAVEIS) || [];
    return TELAS.map(function (t) {
      return {
        tela: t[0],
        acoes: t[1].filter(function (a) { return editaveis.indexOf(a[0]) >= 0; })
          .map(function (a) { return { id: a[0], rotulo: a[1], sensivel: !!a[2] }; }),
      };
    }).filter(function (l) { return l.acoes.length > 0; });
  }

  function editavel(papel) {
    return !(papel && papel.admin);
  }

  function descricao(papel) {
    return DESCRICAO[papel && papel.nome] || "Papel criado pela loja";
  }

  // Lista nova, na ordem do catálogo.
  function alternar(lista, id, catalogo) {
    const atual = (lista || []).slice();
    const i = atual.indexOf(id);
    if (i >= 0) atual.splice(i, 1); else atual.push(id);
    const ordem = (catalogo && catalogo.EDITAVEIS) || [];
    return ordem.filter(function (p) { return atual.indexOf(p) >= 0; });
  }

  function lerDesconto(texto) {
    const t = String(texto == null ? "" : texto).trim().replace(",", ".");
    const n = t === "" ? NaN : Number(t);
    if (!Number.isFinite(n) || n < 0 || n > 100) return { erro: "Use de 0 a 100%." };
    return { valor: Math.round(n * 100) / 100 };
  }

  function mesmoConjunto(a, b) {
    if (a.length !== b.length) return false;
    return a.every(function (x) { return b.indexOf(x) >= 0; });
  }

  // atual: { permissoes, desconto (texto do campo) }.
  function sujo(original, atual) {
    if (!mesmoConjunto(original.permissoes || [], atual.permissoes || [])) return true;
    const d = lerDesconto(atual.desconto);
    if (d.erro) return true;
    return d.valor !== Number(original.descontoMaxPct || 0);
  }

  function qtdPessoas(papelId, pessoas) {
    const n = (pessoas || []).filter(function (u) { return u.ativo && u.papelId === papelId; }).length;
    if (!n) return "Ninguém";
    return n + (n === 1 ? " pessoa" : " pessoas");
  }

  function formatarDesconto(v) {
    if (v === null || v === undefined) return "";
    return String(v).replace(".", ",");
  }

  const api = {
    TELAS: TELAS,
    linhasDaTabela: linhasDaTabela, editavel: editavel, descricao: descricao, alternar: alternar,
    lerDesconto: lerDesconto, sujo: sujo, qtdPessoas: qtdPessoas, formatarDesconto: formatarDesconto,
  };

  if (typeof document !== "undefined") iniciarPapeis(api);
  return api;
});

// ------------------------------------------------------------
// Tela (só no navegador)
// ------------------------------------------------------------
function iniciarPapeis(EP) {
  const $ = function (id) { return document.getElementById(id); };
  const avisar = function (msg, tipo) { if (typeof window.toast === "function") window.toast(msg, tipo); };
  const confirmarAcao = function (titulo, msg, ok) {
    return typeof window.confirmar === "function" ? window.confirmar(titulo, msg, ok) : Promise.resolve(window.confirm(msg));
  };

  let papeis = [];
  let pessoas = [];
  let selecionadoId = null;
  let rascunho = null; // { permissoes, desconto }
  let voltaFoco = null;

  function el(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }

  async function pedir(metodo, url, corpo) {
    const r = await window.api(metodo, url, corpo);
    const d = r ? await r.json().catch(function () { return {}; }) : {};
    if (!r || !r.ok) throw new Error((d && d.erro) || "Não foi possível falar com o servidor. Tente de novo.");
    return d;
  }

  function catalogo() { return window.EquipePermissoes || { EDITAVEIS: [] }; }
  function selecionado() { return papeis.find(function (p) { return p.id === selecionadoId; }) || null; }
  function estaSujo() {
    const p = selecionado();
    return !!(p && rascunho && EP.editavel(p) && EP.sujo(p, rascunho));
  }

  function marcarErroDesconto(msg) {
    $("eqPapelDescontoErro").textContent = msg || "";
    const campo = $("eqPapelDesconto").closest(".eq-desconto");
    if (campo) campo.classList.toggle("invalido", !!msg);
    if (msg) $("eqPapelDesconto").setAttribute("aria-invalid", "true"); else $("eqPapelDesconto").removeAttribute("aria-invalid");
  }

  // ---------- Render ----------
  function renderLista() {
    const lista = $("eqPapeisLista");
    lista.replaceChildren();
    papeis.forEach(function (p) {
      const b = el("button", "eq-papel-item" + (p.id === selecionadoId ? " sel" : ""));
      b.type = "button";
      b.dataset.id = p.id;
      b.setAttribute("aria-pressed", p.id === selecionadoId ? "true" : "false");
      b.appendChild(el("span", "eq-papel-item-nome", p.nome));
      b.appendChild(el("span", "eq-papel-item-qtd", EP.qtdPessoas(p.id, pessoas)));
      lista.appendChild(b);
    });
    // No celular a lista rola de lado: o papel escolhido fica à vista.
    const sel = lista.querySelector(".eq-papel-item.sel");
    if (sel && typeof sel.scrollIntoView === "function" && lista.scrollWidth > lista.clientWidth) {
      sel.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  function renderSujo() {
    const s = estaSujo();
    $("eqPapelSujo").hidden = !s;
    $("btnEqPapelDescartar").disabled = !s;
    $("btnEqPapelSalvar").disabled = !s;
  }

  function renderDetalhe() {
    const p = selecionado();
    if (!p) return;
    const pode = EP.editavel(p);
    $("eqPapelNome").textContent = p.nome;
    $("eqPapelDesc").textContent = EP.descricao(p);
    $("eqPapelDescontoCampo").hidden = !pode;
    $("eqPapelTabela").hidden = !pode;
    $("eqPapelRodape").hidden = !pode;
    $("eqPapelAdmin").hidden = pode;
    marcarErroDesconto("");
    const tabela = $("eqPapelTabela");
    tabela.replaceChildren();
    if (!pode) { renderSujo(); return; }
    $("eqPapelDesconto").value = rascunho.desconto;
    EP.linhasDaTabela(catalogo()).forEach(function (linha) {
      const grupo = el("div", "eq-perm-linha");
      grupo.setAttribute("role", "group");
      const titulo = el("span", "eq-perm-tela", linha.tela);
      titulo.id = "eqPerm-" + linha.tela.replace(/\W+/g, "-");
      grupo.setAttribute("aria-labelledby", titulo.id);
      const acoes = el("span", "eq-perm-acoes");
      linha.acoes.forEach(function (a) {
        const rot = el("label", "eq-perm-acao");
        const cb = el("input");
        cb.type = "checkbox";
        cb.dataset.perm = a.id;
        cb.checked = rascunho.permissoes.indexOf(a.id) >= 0;
        rot.appendChild(cb);
        rot.appendChild(document.createTextNode(a.rotulo));
        if (a.sensivel) {
          const s = el("span", "eq-perm-sens", "*");
          s.title = "Ação sensível";
          rot.appendChild(s);
        }
        acoes.appendChild(rot);
      });
      grupo.append(titulo, acoes);
      tabela.appendChild(grupo);
    });
    renderSujo();
  }

  function escolher(id) {
    const p = papeis.find(function (x) { return x.id === id; });
    if (!p) return;
    selecionadoId = id;
    rascunho = { permissoes: (p.permissoes || []).slice(), desconto: EP.formatarDesconto(p.descontoMaxPct === null ? 0 : p.descontoMaxPct) };
    renderLista();
    renderDetalhe();
  }

  async function carregar(manterId) {
    try {
      const r = await Promise.all([pedir("GET", "/api/equipe/papeis"), pedir("GET", "/api/equipe/usuarios")]);
      papeis = r[0].papeis || [];
      pessoas = r[1].usuarios || [];
      const alvo = papeis.find(function (p) { return p.id === manterId; }) ||
        papeis.find(function (p) { return !p.admin; }) || papeis[0];
      if (alvo) escolher(alvo.id); else renderLista();
    } catch (e) {
      avisar(e.message, "erro");
    }
  }

  // ---------- Trocar de papel com alteração pendente ----------
  async function podeSair() {
    if (!estaSujo()) return true;
    return confirmarAcao("Descartar alterações",
      "As mudanças em " + selecionado().nome + " ainda não foram salvas. Sair sem salvar?", "Descartar");
  }

  // ---------- Salvar ----------
  async function salvar() {
    const p = selecionado();
    if (!p || !EP.editavel(p)) return;
    const d = EP.lerDesconto($("eqPapelDesconto").value);
    if (d.erro) { marcarErroDesconto(d.erro); $("eqPapelDesconto").focus(); return; }
    const botao = $("btnEqPapelSalvar");
    botao.disabled = true;
    botao.textContent = "Salvando…";
    try {
      await pedir("PUT", "/api/equipe/papeis/" + encodeURIComponent(p.id), { permissoes: rascunho.permissoes, descontoMaxPct: d.valor });
      avisar("Papel " + p.nome + " salvo. Vale na próxima ação de quem já entrou.");
      await carregar(p.id);
    } catch (e) {
      avisar(e.message, "erro");
      renderSujo();
    } finally {
      botao.textContent = "Salvar alterações";
    }
  }

  // ---------- Papel novo ----------
  function abrirNovo() {
    voltaFoco = document.activeElement;
    $("eqNovoPapelNome").value = "";
    $("eqNovoPapelNomeErro").textContent = "";
    $("eqNovoPapelNome").removeAttribute("aria-invalid");
    $("eqNovoPapelNome").closest(".campo").classList.remove("invalido");
    $("eqNovoPapelOverlay").style.display = "flex";
    $("eqNovoPapelNome").focus();
  }
  function fecharNovo() {
    const ov = $("eqNovoPapelOverlay");
    if (ov.style.display === "none") return;
    ov.style.display = "none";
    const v = voltaFoco;
    voltaFoco = null;
    if (v && document.contains(v) && typeof v.focus === "function") v.focus();
  }
  function erroNovo(msg) {
    $("eqNovoPapelNomeErro").textContent = msg || "";
    $("eqNovoPapelNome").closest(".campo").classList.toggle("invalido", !!msg);
    if (msg) $("eqNovoPapelNome").setAttribute("aria-invalid", "true"); else $("eqNovoPapelNome").removeAttribute("aria-invalid");
  }
  async function criarPapel() {
    const nome = String($("eqNovoPapelNome").value || "").replace(/\s+/g, " ").trim();
    if (!nome) { erroNovo("Informe o nome do papel."); $("eqNovoPapelNome").focus(); return; }
    if (papeis.some(function (p) { return p.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"); })) {
      erroNovo("Já tem um papel com esse nome."); $("eqNovoPapelNome").focus(); return;
    }
    const botao = $("eqNovoPapelSalvar");
    botao.disabled = true;
    try {
      const r = await pedir("POST", "/api/equipe/papeis", { nome: nome, permissoes: [], descontoMaxPct: 0 });
      fecharNovo();
      avisar("Papel " + nome + " criado. Marque o que ele pode fazer e salve.");
      await carregar(r.papel && r.papel.id);
    } catch (e) {
      erroNovo(e.message);
    } finally {
      botao.disabled = false;
    }
  }

  // ---------- Abas ----------
  async function mostrarAba(qual) {
    const papeisAba = qual === "papeis";
    if (!papeisAba && !(await podeSair())) return;
    $("eqAbaPessoas").setAttribute("aria-selected", papeisAba ? "false" : "true");
    $("eqAbaPapeis").setAttribute("aria-selected", papeisAba ? "true" : "false");
    $("eqAbaPessoas").tabIndex = papeisAba ? -1 : 0;
    $("eqAbaPapeis").tabIndex = papeisAba ? 0 : -1;
    $("eqPainelPessoas").hidden = papeisAba;
    $("eqPainelPapeis").hidden = !papeisAba;
    if (papeisAba) carregar(selecionadoId);
    else if (window.Equipe && typeof window.Equipe.recarregarPessoas === "function") window.Equipe.recarregarPessoas();
  }

  function ligar() {
    if (!$("eqPainelPapeis")) return;
    $("eqAbaPessoas").addEventListener("click", function () { mostrarAba("pessoas"); });
    $("eqAbaPapeis").addEventListener("click", function () { mostrarAba("papeis"); });
    // Setas trocam de aba, como pede o padrão de tablist.
    [$("eqAbaPessoas"), $("eqAbaPapeis")].forEach(function (b) {
      b.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const outra = b.id === "eqAbaPessoas" ? $("eqAbaPapeis") : $("eqAbaPessoas");
        outra.focus();
        outra.click();
      });
    });
    $("eqPapeisLista").addEventListener("click", async function (e) {
      const b = e.target.closest("button[data-id]");
      if (!b || b.dataset.id === selecionadoId) return;
      if (!(await podeSair())) return;
      escolher(b.dataset.id);
      const novo = $("eqPapeisLista").querySelector('button[data-id="' + b.dataset.id + '"]');
      if (novo) novo.focus();
    });
    $("eqPapelTabela").addEventListener("change", function (e) {
      const cb = e.target.closest("input[data-perm]");
      if (!cb || !rascunho) return;
      rascunho.permissoes = EP.alternar(rascunho.permissoes, cb.dataset.perm, catalogo());
      renderSujo();
    });
    $("eqPapelDesconto").addEventListener("input", function () {
      if (!rascunho) return;
      const limpo = this.value.replace(/[^\d,]/g, "");
      if (limpo !== this.value) this.value = limpo;
      rascunho.desconto = this.value;
      if ($("eqPapelDescontoErro").textContent) marcarErroDesconto("");
      renderSujo();
    });
    $("btnEqPapelDescartar").addEventListener("click", function () {
      if (selecionadoId) escolher(selecionadoId);
    });
    $("btnEqPapelSalvar").addEventListener("click", salvar);
    $("btnEqNovoPapel").addEventListener("click", abrirNovo);
    $("eqNovoPapelForm").addEventListener("submit", function (e) { e.preventDefault(); criarPapel(); });
    $("eqNovoPapelNome").addEventListener("input", function () { if ($("eqNovoPapelNomeErro").textContent) erroNovo(""); });
    document.querySelectorAll('[data-eq-fechar="eqNovoPapelOverlay"]').forEach(function (b) { b.addEventListener("click", fecharNovo); });
    $("eqNovoPapelOverlay").addEventListener("mousedown", function (e) { if (e.target === this) fecharNovo(); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || $("eqNovoPapelOverlay").style.display !== "flex") return;
      const conf = document.getElementById("modal-overlay");
      if (conf && conf.style.display === "flex") return;
      e.preventDefault();
      fecharNovo();
    });
    // Sair do painel com alteração pendente pede confirmação do navegador.
    window.addEventListener("beforeunload", function (e) {
      if (estaSujo()) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar);
  else ligar();
}
