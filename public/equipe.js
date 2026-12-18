// ============================================================
// Equipe: tela de ligar/desligar e das pessoas, ligada às rotas /api/equipe/*.
// Pessoas e papéis vêm do servidor a cada abertura e depois de cada mudança:
// nada vive só na memória. O cartão dos aparelhos do app do garçom fica com o
// selo Em breve e o botão travado até o app existir (T-05.07).
//
// Lógica pura (testável no Node): pinSoDigitos, validarFuncionario, estadoLigar,
// acaoRemover, acaoDaLinha, resumoPessoas e as funções dos aparelhos.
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
    })) erros.nome = "Já tem uma pessoa com esse nome.";
    const pinVazioOk = op.pinOpcional && pin === "";
    if (!pinVazioOk && !new RegExp("^\\d{" + PIN_MIN + "," + PIN_MAX + "}$").test(pin)) {
      erros.pin = "O PIN tem " + PIN_MAX + " números.";
    }
    return erros;
  }

  // Aparelhos do app do garçom: o app ainda não existe, então a lista nasce
  // vazia e o cartão fica com o selo Em breve (T-05.07).
  function novoEstado() {
    return { aparelhos: [] };
  }

  // Quem tem histórico (pedido, venda, movimento) não some: é desativado.
  function acaoRemover(u) {
    return u && u.temHistorico ? "desativar" : "excluir";
  }

  // O botão de cada linha: liberar o bloqueio vem antes; inativa volta a ativar.
  // O único Admin ativo não sai (D-11): a loja precisa de quem gerencia. null = sem botão.
  function acaoDaLinha(u, contexto) {
    if (u.bloqueado) return "desbloquear";
    if (!u.ativo) return "ativar";
    if (contexto && unicoAdminAtivo(u, contexto.pessoas || [], contexto.papeis || [])) return null;
    return acaoRemover(u);
  }

  function unicoAdminAtivo(u, pessoas, papeis) {
    const admins = papeis.filter(function (p) { return p.admin; }).map(function (p) { return p.id; });
    if (admins.indexOf(u.papelId) < 0) return false;
    return !pessoas.some(function (x) { return x.id !== u.id && x.ativo && admins.indexOf(x.papelId) >= 0; });
  }

  function resumoPessoas(lista) {
    const ativas = (lista || []).filter(function (u) { return u.ativo; }).length;
    const inativas = (lista || []).length - ativas;
    if (!ativas && !inativas) return "Ninguém cadastrado ainda";
    const partes = [];
    if (ativas) partes.push(ativas + (ativas === 1 ? " ativa" : " ativas"));
    if (inativas) partes.push(inativas + (inativas === 1 ? " inativa" : " inativas"));
    return partes.join(" e ");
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

  // Formulário de ligar (D-02): na primeira vez pede nome e PIN do Admin; ao
  // religar com Admin ativo nada é pedido (D-40). { pronto, erros }.
  function estadoLigar(dados, opcoes) {
    if (opcoes && opcoes.religar) return { pronto: true, erros: {} };
    const erros = validarFuncionario(dados || {});
    return { pronto: Object.keys(erros).length === 0, erros: erros };
  }

  const api = {
    estadoLigar: estadoLigar,
    PIN_MIN: PIN_MIN, PIN_MAX: PIN_MAX, NOME_MAX: NOME_MAX,
    pinSoDigitos: pinSoDigitos, normalizarNome: normalizarNome, validarFuncionario: validarFuncionario,
    novoEstado: novoEstado, acaoRemover: acaoRemover, acaoDaLinha: acaoDaLinha, resumoPessoas: resumoPessoas,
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

  let estado = E.novoEstado(); // aparelhos: vazio até o app do garçom existir
  let pessoas = [];
  let papeis = [];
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
  const ROTULO_ACAO = { desativar: "Desativar", excluir: "Excluir", ativar: "Ativar", desbloquear: "Liberar" };

  function iniciaisDe(nome) {
    return window.EquipeSessao && typeof window.EquipeSessao.iniciais === "function"
      ? window.EquipeSessao.iniciais(nome) : String(nome || "").slice(0, 2).toUpperCase();
  }

  function renderFuncionarios() {
    const lista = $("eqFuncLista");
    lista.replaceChildren();
    const nomePapel = {};
    papeis.forEach(function (p) { nomePapel[p.id] = p.nome; });
    pessoas.forEach(function (u) {
      const li = el("li", "eq-item eq-pessoa" + (u.ativo ? "" : " inativo"));
      li.dataset.id = u.id;
      const nome = el("span", "eq-item-nome");
      nome.appendChild(el("span", "eq-pessoa-ini", iniciaisDe(u.nome)));
      nome.appendChild(el("span", "eq-item-nome-txt", u.nome));
      const papel = el("span", "eq-pessoa-papel", nomePapel[u.papelId] || "Sem papel");
      const situacao = u.bloqueado ? "Bloqueada" : (u.ativo ? "Ativa" : "Inativa");
      const selo = el("span", "eq-selo " + (u.bloqueado ? "bloqueada" : (u.ativo ? "online" : "offline")), situacao);
      const acoes = el("div", "eq-item-acoes");
      const acao = E.acaoDaLinha(u, { pessoas: pessoas, papeis: papeis });
      if (acao) {
        const botao = el("button", "secundario eq-acao-linha", ROTULO_ACAO[acao]);
        botao.type = "button";
        botao.dataset.acao = acao;
        botao.setAttribute("aria-label", ROTULO_ACAO[acao] + " " + u.nome);
        acoes.appendChild(botao);
      }
      const editar = botaoIcone("eq-icone-btn", "Editar " + u.nome, ICO.lapis);
      editar.dataset.acao = "editar";
      acoes.appendChild(editar);
      li.append(nome, papel, selo, acoes);
      lista.appendChild(li);
    });
    // O dono (Admin) sempre aparece; "só você" é quando não há mais ninguém.
    const soVoce = pessoas.length <= 1;
    lista.hidden = pessoas.length === 0;
    $("eqFuncVazio").hidden = !soVoce;
    $("eqFuncResumo").textContent = E.resumoPessoas(pessoas);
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
    // Em breve: o app do garçom ainda não existe. O cartão mostra só o selo e
    // o botão travado, sem caixa de vazio (prancheta papeis-permissoes).
    $("eqApVazio").hidden = true;
    $("btnEqConectar").disabled = true;
  }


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

  // ---------- Adicionar e editar (mesmo modal) ----------
  function preencherPapeis(selecionado) {
    const sel = $("eqEditPapel");
    sel.replaceChildren();
    papeis.forEach(function (p) {
      const o = el("option", null, p.nome);
      o.value = p.id;
      sel.appendChild(o);
    });
    const padrao = papeis.find(function (p) { return !p.admin; });
    sel.value = selecionado || (padrao ? padrao.id : (papeis[0] ? papeis[0].id : ""));
  }

  function abrirPessoa(id) {
    const u = id ? pessoas.find(function (x) { return x.id === id; }) : null;
    if (id && !u) return;
    editandoId = u ? u.id : null;
    $("eqEditTitulo").textContent = u ? "Editar pessoa" : "Adicionar pessoa";
    $("eqEditSub").textContent = u
      ? "Trocar o PIN encerra a sessão da pessoa nos aparelhos."
      : "A pessoa entra no painel escolhendo o nome e digitando o PIN.";
    $("eqEditPinRotulo").textContent = u ? "Novo PIN" : "PIN";
    $("eqEditPin").placeholder = u ? "Deixe vazio para manter" : "6 números";
    $("eqEditPinNota").textContent = u ? "6 números. Deixe vazio para manter o atual." : "6 números. Combine com a pessoa e não repita o de outra.";
    $("eqEditSalvar").textContent = u ? "Salvar" : "Adicionar";
    $("eqEditNome").value = u ? u.nome : "";
    $("eqEditPin").value = "";
    preencherPapeis(u ? u.papelId : null);
    mostrarPin("eqEditPin", "eqEditPinVer", false);
    marcarErro("eqEditNome", "eqEditNomeErro", "");
    marcarErro("eqEditPapel", "eqEditPapelErro", "");
    marcarErro("eqEditPin", "eqEditPinErro", "");
    abrirModal("eqEditarOverlay");
    $("eqEditNome").focus();
    if (u) $("eqEditNome").select();
  }

  async function salvarPessoa() {
    const dados = { nome: $("eqEditNome").value, pin: $("eqEditPin").value, papelId: $("eqEditPapel").value };
    const erros = E.validarFuncionario(dados, { lista: pessoas, ignorarId: editandoId, pinOpcional: !!editandoId });
    marcarErro("eqEditNome", "eqEditNomeErro", erros.nome);
    marcarErro("eqEditPapel", "eqEditPapelErro", dados.papelId ? "" : "Escolha o papel.");
    marcarErro("eqEditPin", "eqEditPinErro", erros.pin);
    if (erros.nome) { $("eqEditNome").focus(); return; }
    if (!dados.papelId) { $("eqEditPapel").focus(); return; }
    if (erros.pin) { $("eqEditPin").focus(); return; }
    const corpo = { nome: E.normalizarNome(dados.nome), papelId: dados.papelId };
    if (dados.pin) corpo.pin = dados.pin;
    const botao = $("eqEditSalvar");
    botao.disabled = true;
    try {
      if (editandoId) await pedir("PUT", "/api/equipe/usuarios/" + encodeURIComponent(editandoId), corpo);
      else await pedir("POST", "/api/equipe/usuarios", corpo);
      $("eqEditPin").value = "";
      fecharModal("eqEditarOverlay");
      avisar(editandoId ? (dados.pin ? "Cadastro de " + corpo.nome + " salvo com o PIN novo." : "Cadastro de " + corpo.nome + " salvo.") : corpo.nome + " entrou na equipe.");
      await carregarPessoas();
    } catch (e) {
      $("eqEditPin").value = "";
      avisar(e.message, "erro");
    } finally {
      botao.disabled = false;
    }
  }

  // ---------- Ações da linha ----------
  const TEXTO_ACAO = {
    excluir: function (u) { return ["Excluir pessoa", "Excluir " + u.nome + "? Ainda não há nada lançado com esse nome, então o cadastro sai sem deixar histórico.", "Excluir"]; },
    desativar: function (u) { return ["Desativar pessoa", "Desativar " + u.nome + "? O acesso ao painel acaba na hora. O que já foi lançado continua no histórico, e dá para ativar de novo.", "Desativar"]; },
  };

  async function acaoNaLinha(acao, u) {
    if (TEXTO_ACAO[acao]) {
      const t = TEXTO_ACAO[acao](u);
      if (!(await confirmarAcao(t[0], t[1], t[2]))) return;
    }
    const base = "/api/equipe/usuarios/" + encodeURIComponent(u.id);
    try {
      if (acao === "excluir") await pedir("DELETE", base);
      else if (acao === "desativar") await pedir("POST", base + "/desativar");
      else if (acao === "ativar") await pedir("POST", base + "/ativar");
      else if (acao === "desbloquear") await pedir("POST", base + "/desbloquear");
      const feito = { excluir: " saiu da equipe.", desativar: " não entra mais no painel.", ativar: " voltou à equipe.", desbloquear: " pode entrar de novo." };
      avisar(u.nome + feito[acao]);
    } catch (e) {
      avisar(e.message, "erro");
    }
    await carregarPessoas();
    const linha = $("eqFuncLista").querySelector('li[data-id="' + u.id + '"] button[data-acao]');
    (linha || $("btnEqAdicionar")).focus();
  }

  // ---------- Carregar do servidor ----------
  async function carregarPessoas() {
    try {
      const r = await Promise.all([pedir("GET", "/api/equipe/usuarios"), pedir("GET", "/api/equipe/papeis")]);
      pessoas = r[0].usuarios || [];
      papeis = r[1].papeis || [];
      renderFuncionarios();
    } catch (e) {
      $("eqFuncResumo").textContent = e.message;
    }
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
    renderAparelhos();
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

  // ---------- Ligar e desligar (D-02, D-12, D-35, D-40) ----------
  let religar = false;
  let ligada = false;

  async function pedir(metodo, url, corpo) {
    const r = await window.api(metodo, url, corpo);
    const d = r ? await r.json().catch(function () { return {}; }) : {};
    if (!r || !r.ok) throw new Error((d && d.erro) || "Não foi possível falar com o servidor. Tente de novo.");
    return d;
  }

  function mostrarInterruptor() {
    const b = $("eqInterruptor");
    b.hidden = false;
    b.setAttribute("aria-checked", ligada ? "true" : "false");
    b.classList.toggle("ligada", ligada);
    $("eqInterruptorTexto").textContent = ligada ? "Equipe ligada" : "Equipe desligada";
  }

  async function carregarTela() {
    $("eqCarregando").hidden = false;
    $("eqCarregando").textContent = "Carregando a Equipe…";
    try {
      const est = await pedir("GET", "/api/equipe/estado");
      ligada = !!est.ligada;
      if (!ligada) {
        // Religar com Admin ativo não pede nome nem PIN (D-40).
        const [papeis, usuarios] = await Promise.all([pedir("GET", "/api/equipe/papeis"), pedir("GET", "/api/equipe/usuarios")]);
        const admins = (papeis.papeis || []).filter(function (p) { return p.admin; }).map(function (p) { return p.id; });
        religar = (usuarios.usuarios || []).some(function (u) { return u.ativo && admins.indexOf(u.papelId) >= 0; });
      }
      $("eqCarregando").hidden = true;
      mostrarInterruptor();
      $("eqLigarCard").hidden = ligada;
      $("eqLigada").hidden = !ligada;
      $("eqLigarCampos").hidden = religar;
      $("eqLigarReligar").hidden = !religar;
      if (ligada && typeof aoMostrarLigada === "function") aoMostrarLigada();
    } catch (e) {
      $("eqCarregando").textContent = e.message;
    }
  }

  async function ligarEquipe() {
    const dados = { nome: $("eqLigarNome").value, pin: $("eqLigarPin").value };
    const est = E.estadoLigar(dados, { religar: religar });
    marcarErro("eqLigarNome", "eqLigarNomeErro", est.erros.nome);
    marcarErro("eqLigarPin", "eqLigarPinErro", est.erros.pin);
    if (est.erros.nome) { $("eqLigarNome").focus(); return; }
    if (est.erros.pin) { $("eqLigarPin").focus(); return; }
    const botao = $("btnEqLigar");
    botao.disabled = true;
    botao.textContent = "Ligando…";
    try {
      await pedir("POST", "/api/equipe/ligar", religar ? {} : { nome: E.normalizarNome(dados.nome), pin: dados.pin });
      $("eqLigarPin").value = "";
      avisar("Equipe ligada. Cada pessoa entra com o próprio PIN.");
      // As sessões de antes acabaram (D-35): o painel recarrega e pede a pessoa.
      setTimeout(function () { location.reload(); }, 600);
    } catch (e) {
      $("eqLigarPin").value = "";
      avisar(e.message, "erro");
      botao.disabled = false;
      botao.textContent = "Ligar a Equipe";
    }
  }

  async function alternarEquipe() {
    if (!ligada) {
      $("eqLigarCard").scrollIntoView({ block: "nearest" });
      (religar ? $("btnEqLigar") : $("eqLigarNome")).focus();
      return;
    }
    const ok = await confirmarAcao("Desligar a Equipe",
      "O painel volta a funcionar só com o e-mail da loja, sem pedir PIN. Pessoas, papéis e histórico ficam guardados para quando você ligar de novo.",
      "Desligar");
    if (!ok) return;
    try {
      await pedir("POST", "/api/equipe/desligar");
      avisar("Equipe desligada. O painel funciona como antes.");
      setTimeout(function () { location.reload(); }, 600);
    } catch (e) {
      avisar(e.message, "erro");
    }
  }

  const aoMostrarLigada = carregarPessoas;
  // A aba Pessoas recarrega ao voltar dos papéis (equipe-papeis.js).
  E.recarregarPessoas = carregarPessoas;

  function ligar() {
    if (!$("aba-equipe")) return;
    renderAparelhos();

    $("eqLigarForm").addEventListener("submit", function (e) { e.preventDefault(); ligarEquipe(); });
    $("eqInterruptor").addEventListener("click", alternarEquipe);
    $("eqLigarPin").addEventListener("input", function () {
      const limpo = E.pinSoDigitos(this.value);
      if (limpo !== this.value) this.value = limpo;
    });
    [["eqLigarNome", "eqLigarNomeErro"], ["eqLigarPin", "eqLigarPinErro"]].forEach(function (par) {
      $(par[0]).addEventListener("input", function () { if ($(par[1]).textContent) marcarErro(par[0], par[1], ""); });
    });
    // A tela carrega do servidor cada vez que a aba abre.
    document.querySelectorAll('button[data-aba="equipe"]').forEach(function (b) { b.addEventListener("click", carregarTela); });
    if ($("aba-equipe").classList.contains("ativa")) carregarTela();

    // PIN: só números, até 6 (também ao colar).
    $("eqEditPin").addEventListener("input", function () {
      const limpo = E.pinSoDigitos(this.value);
      if (limpo !== this.value) this.value = limpo;
    });
    // A mensagem some quando o campo é corrigido.
    [["eqEditNome", "eqEditNomeErro"], ["eqEditPin", "eqEditPinErro"], ["eqRenNome", "eqRenNomeErro"]].forEach(function (par) {
      $(par[0]).addEventListener("input", function () { if ($(par[1]).textContent) marcarErro(par[0], par[1], ""); });
    });
    $("eqEditPapel").addEventListener("change", function () { marcarErro("eqEditPapel", "eqEditPapelErro", ""); });
    $("eqEditPinVer").addEventListener("click", function () { mostrarPin("eqEditPin", "eqEditPinVer", $("eqEditPin").type === "password"); });

    $("btnEqAdicionar").addEventListener("click", function () { abrirPessoa(null); });

    $("eqFuncLista").addEventListener("click", function (e) {
      const b = e.target.closest("button[data-acao]");
      if (!b) return;
      const u = pessoas.find(function (x) { return x.id === b.closest("li").dataset.id; });
      if (!u) return;
      if (b.dataset.acao === "editar") abrirPessoa(u.id);
      else acaoNaLinha(b.dataset.acao, u);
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
        renderAparelhos();
        avisar("Aparelho desconectado.");
        $("btnEqConectar").focus();
      }
    });

    $("btnEqConectar").addEventListener("click", abrirConectar);

    $("eqEditForm").addEventListener("submit", function (e) { e.preventDefault(); salvarPessoa(); });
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
