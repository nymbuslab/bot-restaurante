// ============================================================
// Equipe (padrão elprato) — POR ORA SÓ NA TELA, SEM SALVAR.
// A lista de funcionários e de aparelhos vive na memória do navegador e some ao
// recarregar: ainda não há tabela nem rota. Não publicar em produção antes do
// servidor existir (ver PROGRESSO.md, frente Equipe).
//
// Lógica pura (testável no Node): pinSoDigitos, validarFuncionario, novoEstado e
// as operações que devolvem um estado NOVO (não mutam o anterior).
// Dual-mode: window.Equipe no browser, module.exports no Node.
// ============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Equipe = api;
})(this, function () {
  // PIN de exatamente 6 dígitos (D-01, docs/equipe.md).
  const PIN_MIN = 6;
  const PIN_MAX = 6;
  const NOME_MAX = 40;

  // O campo de PIN aceita só números e para em 6 ("12a" vira "12").
  function pinSoDigitos(valor) {
    return String(valor == null ? "" : valor).replace(/\D/g, "").slice(0, PIN_MAX);
  }

  function normalizarNome(nome) {
    return String(nome == null ? "" : nome).replace(/\s+/g, " ").trim();
  }

  // Devolve { nome?, pin? } com a mensagem de cada campo errado; {} = válido.
  // pinOpcional: na edição o PIN vazio mantém o atual. ignorarId: o próprio
  // funcionário não conta como nome repetido.
  function validarFuncionario(dados, opcoes) {
    const op = opcoes || {};
    const erros = {};
    const nome = normalizarNome(dados && dados.nome);
    const pin = String((dados && dados.pin) || "");
    if (!nome) erros.nome = "Informe o nome.";
    else if (nome.length > NOME_MAX) erros.nome = "Use até " + NOME_MAX + " letras.";
    else if ((op.lista || []).some(function (f) {
      return f.id !== op.ignorarId && f.nome.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR");
    })) erros.nome = "Já tem um funcionário com esse nome.";
    const pinVazioOk = op.pinOpcional && pin === "";
    if (!pinVazioOk && !new RegExp("^\\d{" + PIN_MIN + "," + PIN_MAX + "}$").test(pin)) {
      erros.pin = "O PIN tem " + PIN_MAX + " números.";
    }
    return erros;
  }

  // Estado inicial da demonstração: sem funcionários e com um aparelho de exemplo,
  // porque o app do garçom ainda não existe para conectar um de verdade.
  function novoEstado() {
    return {
      proximoId: 1,
      funcionarios: [],
      aparelhos: [{
        id: "ap-exemplo", nome: "Android 34", online: true, sistema: "Android · versão 1.1.0",
        notificacoes: false, visto: "Visto hoje às 23:15",
      }],
    };
  }

  function adicionarFuncionario(estado, dados) {
    const f = { id: "f" + estado.proximoId, nome: normalizarNome(dados.nome), pin: String(dados.pin), ativo: true };
    return Object.assign({}, estado, { proximoId: estado.proximoId + 1, funcionarios: estado.funcionarios.concat([f]) });
  }

  function _trocarFuncionario(estado, id, fn) {
    return Object.assign({}, estado, {
      funcionarios: estado.funcionarios.map(function (f) { return f.id === id ? fn(Object.assign({}, f)) : f; }),
    });
  }

  function alternarAtivo(estado, id) {
    return _trocarFuncionario(estado, id, function (f) { f.ativo = !f.ativo; return f; });
  }

  // PIN vazio mantém o atual.
  function editarFuncionario(estado, id, dados) {
    return _trocarFuncionario(estado, id, function (f) {
      f.nome = normalizarNome(dados.nome);
      if (dados.pin) f.pin = String(dados.pin);
      return f;
    });
  }

  function excluirFuncionario(estado, id) {
    return Object.assign({}, estado, { funcionarios: estado.funcionarios.filter(function (f) { return f.id !== id; }) });
  }

  function renomearAparelho(estado, id, nome) {
    return Object.assign({}, estado, {
      aparelhos: estado.aparelhos.map(function (a) { return a.id === id ? Object.assign({}, a, { nome: normalizarNome(nome) }) : a; }),
    });
  }

  function desconectarAparelho(estado, id) {
    return Object.assign({}, estado, { aparelhos: estado.aparelhos.filter(function (a) { return a.id !== id; }) });
  }

  // Código para digitar no app: 8 caracteres sem os que confundem (0/O, 1/I).
  function gerarCodigo(aleatorio) {
    const rnd = aleatorio || Math.random;
    const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 8; i++) s += letras[Math.floor(rnd() * letras.length)];
    return s.slice(0, 4) + "-" + s.slice(4);
  }

  function formatarContagem(segundos) {
    const s = Math.max(0, Math.floor(segundos));
    return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  }

  const api = {
    PIN_MIN: PIN_MIN, PIN_MAX: PIN_MAX, NOME_MAX: NOME_MAX,
    pinSoDigitos: pinSoDigitos, normalizarNome: normalizarNome, validarFuncionario: validarFuncionario,
    novoEstado: novoEstado, adicionarFuncionario: adicionarFuncionario, alternarAtivo: alternarAtivo,
    editarFuncionario: editarFuncionario, excluirFuncionario: excluirFuncionario,
    renomearAparelho: renomearAparelho, desconectarAparelho: desconectarAparelho,
    gerarCodigo: gerarCodigo, formatarContagem: formatarContagem,
  };

  if (typeof document !== "undefined") iniciarTela(api);
  return api;
});

// ------------------------------------------------------------
// Tela (só no navegador)
// ------------------------------------------------------------
function iniciarTela(E) {
  const VALIDADE_CODIGO = 600; // 10 minutos, como no elprato
  const ICO = {
    pessoa: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
    lapis: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>',
    lixeira: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    celular: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>',
    desconectar: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m19 5 3-3"/><path d="m2 22 3-3"/><path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z"/><path d="M7.5 13.5 10 11"/><path d="M10.5 16.5 13 14"/><path d="m12 6 6 6 2.3-2.3a2.4 2.4 0 0 0 0-3.4l-2.6-2.6a2.4 2.4 0 0 0-3.4 0Z"/></svg>',
    sinoOff: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/></svg>',
  };

  let estado = E.novoEstado();
  let editandoId = null;
  let renomeandoId = null;
  let voltaFoco = null;
  let cronometro = null;

  const $ = function (id) { return document.getElementById(id); };
  const avisar = function (msg, tipo) { if (typeof window.toast === "function") window.toast(msg, tipo); };
  const confirmarAcao = function (titulo, msg, ok) {
    return typeof window.confirmar === "function" ? window.confirmar(titulo, msg, ok) : Promise.resolve(window.confirm(msg));
  };

  function el(tag, classe, texto) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texto != null) n.textContent = texto;
    return n;
  }
  function botaoIcone(classe, rotulo, icone, texto) {
    const b = el("button", classe);
    b.type = "button";
    b.setAttribute("aria-label", rotulo);
    b.innerHTML = icone; // ícone estático; o texto vem por textContent abaixo
    if (texto) b.appendChild(document.createTextNode(texto));
    return b;
  }

  // ---------- Erros de campo ----------
  function marcarErro(campoId, erroId, msg) {
    const input = $(campoId);
    const p = $(erroId);
    if (!input || !p) return;
    const campo = input.closest(".campo");
    p.textContent = msg || "";
    if (campo) campo.classList.toggle("invalido", !!msg);
    if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  }

  // ---------- Render ----------
  function renderFuncionarios() {
    const lista = $("eqFuncLista");
    lista.replaceChildren();
    estado.funcionarios.forEach(function (f) {
      const li = el("li", "eq-item eq-func" + (f.ativo ? "" : " inativo"));
      li.dataset.id = f.id;
      const nome = el("span", "eq-item-nome");
      nome.innerHTML = ICO.pessoa;
      nome.appendChild(el("span", "eq-item-nome-txt", f.nome));
      const acoes = el("div", "eq-item-acoes");
      const chave = el("label", "eq-chave");
      const cb = el("input", "itDisp");
      cb.type = "checkbox";
      cb.setAttribute("role", "switch");
      cb.checked = f.ativo;
      cb.setAttribute("aria-label", f.nome + " ativo");
      cb.dataset.acao = "ativo";
      chave.append(cb, el("span", null, f.ativo ? "Ativo" : "Inativo"));
      const editar = botaoIcone("eq-icone-btn", "Editar " + f.nome, ICO.lapis);
      editar.dataset.acao = "editar";
      const excluir = botaoIcone("eq-icone-btn", "Excluir " + f.nome, ICO.lixeira);
      excluir.dataset.acao = "excluir";
      acoes.append(chave, editar, excluir);
      li.append(nome, acoes);
      lista.appendChild(li);
    });
    const vazio = estado.funcionarios.length === 0;
    lista.hidden = vazio;
    $("eqFuncVazio").hidden = !vazio;
  }

  function renderAparelhos() {
    const lista = $("eqApLista");
    lista.replaceChildren();
    estado.aparelhos.forEach(function (a) {
      const li = el("li", "eq-item eq-ap");
      li.dataset.id = a.id;
      const linha = el("div", "eq-ap-linha");
      const nome = el("span", "eq-item-nome");
      nome.innerHTML = ICO.celular;
      nome.appendChild(el("span", "eq-item-nome-txt", a.nome));
      const selo = el("span", "eq-selo " + (a.online ? "online" : "offline"), a.online ? "Online" : "Offline");
      const acoes = el("div", "eq-item-acoes");
      const renomear = botaoIcone("eq-icone-btn", "Renomear " + a.nome, ICO.lapis);
      renomear.dataset.acao = "renomear";
      const desc = botaoIcone("eq-desconectar", "Desconectar " + a.nome, ICO.desconectar, "Desconectar");
      desc.dataset.acao = "desconectar";
      acoes.append(renomear, desc);
      linha.append(nome, selo, acoes);
      const meta = el("div", "eq-ap-meta");
      meta.appendChild(el("span", null, a.sistema));
      const notif = el("span", "eq-ap-notif");
      notif.innerHTML = a.notificacoes ? "" : ICO.sinoOff;
      notif.appendChild(document.createTextNode(a.notificacoes ? "Notificações ligadas" : "Notificações desligadas"));
      meta.append(notif, el("span", null, a.visto));
      li.append(linha, meta);
      lista.appendChild(li);
    });
    const vazio = estado.aparelhos.length === 0;
    lista.hidden = vazio;
    $("eqApVazio").hidden = !vazio;
  }

  function render() { renderFuncionarios(); renderAparelhos(); }

  // ---------- Modais ----------
  function abrirModal(id) {
    voltaFoco = document.activeElement;
    $(id).style.display = "flex";
  }
  function fecharModal(id) {
    const ov = $(id);
    if (!ov || ov.style.display === "none") return;
    ov.style.display = "none";
    if (id === "eqConectarOverlay") pararCronometro();
    const volta = voltaFoco;
    voltaFoco = null;
    if (volta && document.contains(volta) && typeof volta.focus === "function") volta.focus();
  }
  function modalAberto() {
    return ["eqEditarOverlay", "eqRenomearOverlay", "eqConectarOverlay"].find(function (id) {
      const ov = $(id);
      return ov && ov.style.display === "flex";
    });
  }

  // ---------- Adicionar ----------
  function adicionar() {
    const dados = { nome: $("eqFuncNome").value, pin: $("eqFuncPin").value };
    const erros = E.validarFuncionario(dados, { lista: estado.funcionarios });
    marcarErro("eqFuncNome", "eqFuncNomeErro", erros.nome);
    marcarErro("eqFuncPin", "eqFuncPinErro", erros.pin);
    if (erros.nome) { $("eqFuncNome").focus(); return; }
    if (erros.pin) { $("eqFuncPin").focus(); return; }
    estado = E.adicionarFuncionario(estado, dados);
    $("eqFuncNome").value = "";
    $("eqFuncPin").value = "";
    render();
    avisar(E.normalizarNome(dados.nome) + " adicionado à equipe.");
    $("eqFuncNome").focus();
  }

  // ---------- Editar ----------
  function abrirEditar(id) {
    const f = estado.funcionarios.find(function (x) { return x.id === id; });
    if (!f) return;
    editandoId = id;
    $("eqEditNome").value = f.nome;
    $("eqEditPin").value = "";
    mostrarPin("eqEditPin", "eqEditPinVer", false);
    marcarErro("eqEditNome", "eqEditNomeErro", "");
    marcarErro("eqEditPin", "eqEditPinErro", "");
    abrirModal("eqEditarOverlay");
    $("eqEditNome").focus();
    $("eqEditNome").select();
  }
  function salvarEditar() {
    const dados = { nome: $("eqEditNome").value, pin: $("eqEditPin").value };
    const erros = E.validarFuncionario(dados, { lista: estado.funcionarios, ignorarId: editandoId, pinOpcional: true });
    marcarErro("eqEditNome", "eqEditNomeErro", erros.nome);
    marcarErro("eqEditPin", "eqEditPinErro", erros.pin);
    if (erros.nome) { $("eqEditNome").focus(); return; }
    if (erros.pin) { $("eqEditPin").focus(); return; }
    estado = E.editarFuncionario(estado, editandoId, dados);
    fecharModal("eqEditarOverlay");
    render();
    avisar(dados.pin ? "Funcionário salvo com o PIN novo." : "Funcionário salvo.");
  }

  // ---------- Renomear aparelho ----------
  function abrirRenomear(id) {
    const a = estado.aparelhos.find(function (x) { return x.id === id; });
    if (!a) return;
    renomeandoId = id;
    $("eqRenNome").value = a.nome;
    marcarErro("eqRenNome", "eqRenNomeErro", "");
    abrirModal("eqRenomearOverlay");
    $("eqRenNome").focus();
    $("eqRenNome").select();
  }
  function salvarRenomear() {
    const nome = E.normalizarNome($("eqRenNome").value);
    if (!nome) { marcarErro("eqRenNome", "eqRenNomeErro", "Informe o nome."); $("eqRenNome").focus(); return; }
    estado = E.renomearAparelho(estado, renomeandoId, nome);
    fecharModal("eqRenomearOverlay");
    render();
    avisar("Aparelho renomeado.");
  }

  // ---------- Conectar aparelho ----------
  function pararCronometro() { if (cronometro) { clearInterval(cronometro); cronometro = null; } }
  function novoCodigo() {
    let resta = VALIDADE_CODIGO;
    $("eqConCodigo").textContent = E.gerarCodigo();
    $("eqConValidade").textContent = E.formatarContagem(resta);
    pararCronometro();
    cronometro = setInterval(function () {
      resta -= 1;
      if (resta <= 0) { novoCodigo(); return; } // venceu: troca o código e recomeça
      $("eqConValidade").textContent = E.formatarContagem(resta);
    }, 1000);
  }
  function abrirConectar() {
    novoCodigo();
    abrirModal("eqConectarOverlay");
  }

  // ---------- Mostrar/ocultar PIN ----------
  function mostrarPin(inputId, botaoId, mostrar) {
    const input = $(inputId);
    const b = $(botaoId);
    input.type = mostrar ? "text" : "password";
    b.setAttribute("aria-pressed", mostrar ? "true" : "false");
    b.setAttribute("aria-label", mostrar ? "Ocultar PIN" : "Mostrar PIN");
  }

  function ligar() {
    if (!$("aba-equipe")) return;
    render();

    // PIN: só números, até 6 (também ao colar).
    ["eqFuncPin", "eqEditPin"].forEach(function (id) {
      $(id).addEventListener("input", function () {
        const limpo = E.pinSoDigitos(this.value);
        if (limpo !== this.value) this.value = limpo;
      });
    });
    // A mensagem some quando o campo é corrigido.
    [["eqFuncNome", "eqFuncNomeErro"], ["eqFuncPin", "eqFuncPinErro"], ["eqEditNome", "eqEditNomeErro"],
      ["eqEditPin", "eqEditPinErro"], ["eqRenNome", "eqRenNomeErro"]].forEach(function (par) {
      $(par[0]).addEventListener("input", function () { if ($(par[1]).textContent) marcarErro(par[0], par[1], ""); });
    });
    [["eqFuncPinVer", "eqFuncPin"], ["eqEditPinVer", "eqEditPin"]].forEach(function (par) {
      $(par[0]).addEventListener("click", function () { mostrarPin(par[1], par[0], $(par[1]).type === "password"); });
    });

    $("eqFuncForm").addEventListener("submit", function (e) { e.preventDefault(); adicionar(); });

    $("eqFuncLista").addEventListener("change", function (e) {
      const cb = e.target.closest("[data-acao=ativo]");
      if (!cb) return;
      const id = cb.closest("li").dataset.id;
      estado = E.alternarAtivo(estado, id);
      render();
      const novo = $("eqFuncLista").querySelector('li[data-id="' + id + '"] [data-acao=ativo]');
      if (novo) novo.focus();
    });
    $("eqFuncLista").addEventListener("click", async function (e) {
      const b = e.target.closest("button[data-acao]");
      if (!b) return;
      const id = b.closest("li").dataset.id;
      const f = estado.funcionarios.find(function (x) { return x.id === id; });
      if (!f) return;
      if (b.dataset.acao === "editar") abrirEditar(id);
      if (b.dataset.acao === "excluir") {
        const ok = await confirmarAcao("Excluir funcionário",
          "Excluir " + f.nome + "? Essa pessoa não consegue mais entrar no app do garçom. Os pedidos que ela lançou continuam no histórico.",
          "Excluir");
        if (!ok) return;
        estado = E.excluirFuncionario(estado, id);
        render();
        avisar(f.nome + " saiu da equipe.");
        $("eqFuncNome").focus();
      }
    });

    $("eqApLista").addEventListener("click", async function (e) {
      const b = e.target.closest("button[data-acao]");
      if (!b) return;
      const id = b.closest("li").dataset.id;
      const a = estado.aparelhos.find(function (x) { return x.id === id; });
      if (!a) return;
      if (b.dataset.acao === "renomear") abrirRenomear(id);
      if (b.dataset.acao === "desconectar") {
        const ok = await confirmarAcao("Desconectar aparelho",
          "Desconectar \"" + a.nome + "\"? O app nele sai na hora e só volta com um novo QR code.", "Desconectar");
        if (!ok) return;
        estado = E.desconectarAparelho(estado, id);
        render();
        avisar("Aparelho desconectado.");
        $("btnEqConectar").focus();
      }
    });

    $("btnEqConectar").addEventListener("click", abrirConectar);

    $("eqEditForm").addEventListener("submit", function (e) { e.preventDefault(); salvarEditar(); });
    $("eqRenForm").addEventListener("submit", function (e) { e.preventDefault(); salvarRenomear(); });

    // Fechar: X, Cancelar, clique fora e Esc.
    document.querySelectorAll("[data-eq-fechar]").forEach(function (b) {
      b.addEventListener("click", function () { fecharModal(b.dataset.eqFechar); });
    });
    ["eqEditarOverlay", "eqRenomearOverlay", "eqConectarOverlay"].forEach(function (id) {
      $(id).addEventListener("mousedown", function (e) { if (e.target === this) fecharModal(id); });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      const aberto = modalAberto();
      if (!aberto) return;
      // a confirmação (z-index acima) trata o próprio Esc
      const conf = document.getElementById("modal-overlay");
      if (conf && conf.style.display === "flex") return;
      e.preventDefault();
      fecharModal(aberto);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ligar);
  else ligar();
}
