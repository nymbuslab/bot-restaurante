// ============================================================
// LÓGICA DO PAINEL (front-end)
// ============================================================

// Sessão segura: o refresh token vive num cookie httpOnly (o JS não lê → imune a
// XSS). O access token (JWT, ~1h) fica SÓ aqui na memória, nunca persistido.
let token = null;
let painelSlug = "", painelNome = "", painelAtor = null;
let onboardingPendente = false;

const cabecalhos = {
  "Content-Type": "application/json",
  Authorization: "",
};

// Ícone canônico de EXCLUIR/REMOVER (lixeira). X é só para FECHAR (design system).
const ICO_LIXEIRA = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>';
// Ícones de feedback (toast) — nunca emoji na UI, sempre SVG.
const ICO_CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
const ICO_ALERTA = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';

// Limpeza: o assistente de onboarding no painel foi revertido (virou wizard no
// cadastro). Remove qualquer chave residual "onbPasso:*" guardada no navegador.
try {
  Object.keys(localStorage)
    .filter((k) => k.startsWith("onbPasso:"))
    .forEach((k) => localStorage.removeItem(k));
} catch (e) { /* ignora */ }

// Boot da sessão: troca o cookie (refresh token) por um access token em memória
// via /api/refresh. Com "Lembrar de mim", o cookie sobrevive ao fechar o
// navegador → cai direto no painel. Sem cookie válido → volta pro login.
async function iniciarSessao() {
  try {
    const r = await fetch("/api/refresh", { method: "POST" });
    if (!r.ok) { location.href = "login.html"; return false; }
    const d = await r.json();
    token = d.token;
    cabecalhos.Authorization = "Bearer " + token;
    painelSlug = d.slug || "";
    painelNome = d.nome || "";
    onboardingPendente = d.onboardingConcluido === false;
    painelAtor = { tipo: "dono", permissoes: ["*"] };
    CHAVE_PEDIDO_VISTO = "pedidoVisto:" + painelSlug;
    pedidoVistoNumero = Number(localStorage.getItem(CHAVE_PEDIDO_VISTO) || 0);
    const h = document.getElementById("headerNome");
    if (h && painelNome) h.textContent = "Olá, " + painelNome;
    return true;
  } catch (e) { location.href = "login.html"; return false; }
}

// Renova o access token (expira em ~1h) usando o cookie httpOnly (refresh token),
// sem deslogar. Chamadas concorrentes são coalescidas numa única renovação.
let _renovando = null;
function renovarSessao() {
  if (!_renovando) {
    _renovando = (async () => {
      try {
        const r = await fetch("/api/refresh", { method: "POST" }); // cookie vai junto
        if (!r.ok) return false;
        const d = await r.json();
        token = d.token;
        cabecalhos.Authorization = "Bearer " + d.token;
        return true;
      } catch (e) { return false; }
    })().finally(() => { _renovando = null; });
  }
  return _renovando;
}

async function api(metodo, url, corpo) {
  const enviar = (c = corpo) => {
    const opc = { method: metodo, headers: cabecalhos };
    if (c) opc.body = JSON.stringify(c);
    return fetch(url, opc);
  };
  // Equipe ligada e ninguém identificado neste aparelho: o servidor responde 428
  // e a MESMA requisição volta depois do PIN, sem recarregar a página (D-15).
  // Ação sensível sem permissão: o servidor responde 403 autorizacao_necessaria
  // e a mesma ação volta com o PIN de quem autorizou (D-26).
  const fazer = () => {
    if (!window.EquipeSessao) return enviar();
    const autorizando = (c) => EquipeSessao.comAutorizacao(enviar, c, EquipeSessao.pedirAutorizacao);
    return EquipeSessao.comIdentificacao(() => autorizando(corpo), EquipeSessao.pedirIdentificacao);
  };
  let r = await fazer();
  if (r.status === 401) {
    // Token expirado: tenta renovar uma vez e repete a requisição.
    if (await renovarSessao()) r = await fazer();
    if (r.status === 401) {
      sessionStorage.clear();
      location.href = "login.html";
      return;
    }
  }
  if (r.status === 428) {
    const estado = await r.clone().json().catch(() => ({}));
    if (estado.codigo === "termos_pendentes") mostrarReaceiteTermos(estado.versaoAtual);
  }
  return r;
}

// O modal da Equipe fala só com rotas isentas da identificação: vai direto, sem
// passar pelo portão do api() (senão esperaria por ele mesmo).
async function apiDireta(metodo, url, corpo) {
  const fazer = () => {
    const opc = { method: metodo, headers: cabecalhos };
    if (corpo) opc.body = JSON.stringify(corpo);
    return fetch(url, opc);
  };
  let r = await fazer();
  // PIN errado também é 401, mas com `tentativas`: não renova nem repete.
  const corpo401 = r.status === 401 ? await r.clone().json().catch(() => null) : null;
  if (EquipeSessao.deveRenovarSessao(r.status, corpo401) && (await renovarSessao())) r = await fazer();
  return r;
}

if (window.EquipeSessao) {
  EquipeSessao.configurar({
    requisitar: apiDireta,
    sair: () => sair(),
    nomeLoja: () => painelNome,
    pessoaAtual: () => (painelAtor && painelAtor.tipo === "funcionario" ? painelAtor : null),
    formatarDinheiro: (v) => Dinheiro.comPrefixo(v),
    avisar: (msg) => toast(msg),
  });
}

const $ = (id) => document.getElementById(id);
let versaoReaceiteTermos;

function mostrarReaceiteTermos(versao) {
  const dialogo = $("termosReaceite");
  if (!dialogo || !versao || dialogo.open) return;
  versaoReaceiteTermos = versao;
  dialogo.showModal();
}

$("termosReaceite").addEventListener("cancel", (e) => e.preventDefault());
$("termosReaceiteSair").addEventListener("click", sair);
$("termosReaceitePortal")?.addEventListener("click", abrirPortal);
$("termosReaceiteCheck").addEventListener("change", (e) => { $("termosReaceiteEnviar").disabled = !e.target.checked; });
$("formTermosReaceite").addEventListener("submit", async (e) => {
  e.preventDefault();
  const botao = $("termosReaceiteEnviar");
  const confirma = $("termosReaceiteCheck");
  const erro = $("termosReaceiteErro");
  if (botao.disabled || !confirma.checked) return;
  botao.disabled = true;
  confirma.disabled = true;
  erro.textContent = "";
  try {
    const r = await api("POST", "/api/conta/termos", { versao: versaoReaceiteTermos, aceito: true });
    if (r?.ok) {
      if (onboardingPendente) location.replace("cadastro.html");
      else location.reload();
      return;
    }
    const resposta = await r?.json().catch(() => ({}));
    if (resposta?.versaoAtual) {
      versaoReaceiteTermos = resposta.versaoAtual;
      confirma.checked = false;
    }
    erro.textContent = resposta?.erro || "Não foi possível registrar o aceite. Tente novamente.";
  } catch {
    erro.textContent = "Não foi possível registrar o aceite. Tente novamente.";
  } finally {
    confirma.disabled = false;
    botao.disabled = !confirma.checked;
  }
});

let cardapioAtual = { categorias: [] };
let configAtual = {};

// Estado do editor de item
let editorCi = -1;
let editorIi = -1;
let editorFotoUrl = "";
let editorGrupos = [];   // vínculos do produto com a biblioteca: [{ id, obrigatorio?, min?, max? }]
let editorVariacoes = [];

// Identidade visual do cardápio (capa + logo) — estado das prévias
let identCapaUrl = "";
let identLogoUrl = "";

// ============================================================
// TOAST (substitui flash)
// ============================================================
function toast(msg, tipo = "sucesso") {
  const container = $("toast-container");
  const el = document.createElement("div");
  el.className = `toast ${tipo}`;
  if (tipo === "erro") {
    el.setAttribute("role", "alert");
  }
  const ico = document.createElement("span");
  ico.className = "toast-ico";
  ico.innerHTML = tipo === "erro" ? ICO_ALERTA : ICO_CHECK;
  const txt = document.createElement("span");
  txt.textContent = msg;
  el.append(ico, txt);
  container.appendChild(el);
  setTimeout(() => {
    el.classList.add("saindo");
    el.addEventListener("animationend", () => el.remove(), { once: true });
  }, 3800);
}

// Mantém compatibilidade com o código que usava flash()
function flash(id, msg) {
  const el = $(id);
  if (el) {
    el.textContent = msg;
    setTimeout(() => { el.textContent = ""; }, 4000);
  }
  toast(msg, "sucesso");
}

// ============================================================
// MODAL DE CONFIRMAÇÃO (substitui window.confirm)
// ============================================================
function confirmar(titulo, mensagem, txtConfirmar = "Confirmar", txtCancelar = "Cancelar") {
  return new Promise((resolve) => {
    const overlay = $("modal-overlay");
    $("modal-titulo").textContent = titulo;
    $("modal-mensagem").textContent = mensagem;
    $("modal-confirmar").textContent = txtConfirmar;
    // Rótulo do botão de dispensar é sempre reescrito (o #modal-cancelar é
    // compartilhado; o default "Cancelar" reseta o que outra chamada tiver mudado).
    $("modal-cancelar").textContent = txtCancelar;
    const gatilho = document.activeElement;
    overlay.style.display = "flex";
    overlay.classList.remove("saindo");
    $("modal-confirmar").focus();

    function fechar(resultado) {
      overlay.classList.add("saindo");
      overlay.addEventListener("animationend", () => {
        overlay.style.display = "none";
        overlay.classList.remove("saindo");
      }, { once: true });
      $("modal-cancelar").removeEventListener("click", onCancelar);
      $("modal-confirmar").removeEventListener("click", onConfirmar);
      document.removeEventListener("keydown", onKey, true);
      overlay.removeEventListener("mousedown", onFora);
      if (gatilho && gatilho.focus) gatilho.focus(); // devolve o foco ao gatilho
      resolve(resultado);
    }

    function onCancelar() { fechar(false); }
    function onConfirmar() { fechar(true); }
    function onFora(e) { if (e.target === overlay) fechar(false); }
    // Esc fecha (= Cancelar) e Tab circula pelos focáveis do modal (focus-trap). Captura +
    // stopPropagation: Esc fecha só este diálogo (por cima), não um modal por baixo.
    // A lista é montada a cada tecla: se a caixinha (confirmarComOpcao) estiver visível,
    // ela entra no meio do ciclo; escondida, o comportamento é o de sempre (só 2 botões).
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fechar(false); return; }
      if (e.key !== "Tab") return;
      const foco = [$("modal-cancelar"), $("modal-confirmar")];
      const opcaoWrap = $("modal-opcao-wrap");
      if (opcaoWrap && !opcaoWrap.hidden) foco.splice(1, 0, $("modal-opcao"));
      const freteCampo = $("modal-frete-campo");
      if (freteCampo && !freteCampo.hidden && !$("modal-frete-wrap").hidden) foco.splice(foco.length - 1, 0, $("modal-frete-taxa"));
      if ($("modal-confirmar").disabled) foco.pop(); // botão desabilitado não recebe foco
      const i = foco.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      const prox = e.shiftKey ? (i - 1 + foco.length) % foco.length : (i + 1) % foco.length;
      foco[prox].focus();
    }

    $("modal-cancelar").addEventListener("click", onCancelar);
    $("modal-confirmar").addEventListener("click", onConfirmar);
    document.addEventListener("keydown", onKey, true);
    overlay.addEventListener("mousedown", onFora);
  });
}

// Confirmação com UMA caixinha opcional (ex.: "devolver ao estoque"), marcada por
// padrão. Devolve false se cancelou, ou { opcao: boolean } se confirmou. Reusa o
// mesmo modal do confirmar() — a caixinha some de novo ao fechar, então uma
// confirmação sem opção nunca herda o estado de uma chamada anterior.
function confirmarComOpcao(titulo, mensagem, rotuloOpcao, txtConfirmar = "Confirmar", txtCancelar = "Cancelar") {
  const wrap = $("modal-opcao-wrap");
  const check = $("modal-opcao");
  $("modal-opcao-texto").textContent = rotuloOpcao;
  check.checked = true;
  wrap.hidden = false;
  return confirmar(titulo, mensagem, txtConfirmar, txtCancelar).then((ok) => {
    const marcado = check.checked;
    wrap.hidden = true;
    return ok ? { opcao: marcado } : false;
  });
}

// ============================================================
// BADGE DE ATENDIMENTO (header)
// ============================================================
function atualizarBadgeAtendimento(aberto) {
  const badge = $("badgeAtendimento");
  const texto = $("badgeAtendimentoTexto");
  badge.style.display = "inline-flex";
  badge.className = "badge-atendimento " + (aberto ? "aberto" : "fechado");
  texto.textContent = aberto ? "Aberto" : "Fechado";
}

// Data/hora no header (atualiza sozinha). Mostra "DD/MM • HH:MM".
function atualizarHeaderData() {
  const el = $("headerData");
  if (!el) return;
  const agora = new Date();
  el.textContent = agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
    + " • " + agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
atualizarHeaderData();
setInterval(atualizarHeaderData, 30000);

// "Aberto agora?" vem de public/horario.js, a MESMA regra que o servidor usa para
// aceitar (ou recusar) o pedido. A versão curta que morava aqui dizia "fechado"
// para loja aberta em quatro casos: horário que vira a noite, fechamento às 00:00
// (inclusive o 00:00–00:00 de quem abre 24h), a cauda da madrugada e a config sem
// `atendimento.aberto`. Quem lia o erro era o dono, no selo do topo e no chip de
// Configurações; o cliente sempre viu o certo, porque o cardápio web lê do servidor.
function lojaAbertaAgora(config) {
  return Horario.abertoAgora(config);
}

// ============================================================
// NAVEGAÇÃO POR ABAS
// ============================================================
// --- Grupos do sidebar (acordeão) ---------------------------------------
// Um grupo aberto por vez: abrir um recolhe os demais. Grupo não troca de tela.
function definirGrupoAberto(grupoBtn, aberto) {
  grupoBtn.setAttribute("aria-expanded", aberto ? "true" : "false");
  const sub = $(grupoBtn.getAttribute("aria-controls"));
  if (sub) sub.hidden = !aberto;
}
function alternarGrupo(grupoBtn) {
  const abrindo = grupoBtn.getAttribute("aria-expanded") !== "true";
  if (abrindo) {
    document.querySelectorAll(".nav-grupo").forEach((g) => { if (g !== grupoBtn) definirGrupoAberto(g, false); });
  }
  definirGrupoAberto(grupoBtn, abrindo);
}
document.querySelectorAll(".nav-grupo").forEach((g) => g.addEventListener("click", () => alternarGrupo(g)));

// Sub-toggle (ex.: Produtos dentro de Cadastros): expande só o próprio, sem mexer nos grupos de topo.
document.querySelectorAll(".nav-subtoggle").forEach((t) => t.addEventListener("click", () => {
  const abrindo = t.getAttribute("aria-expanded") !== "true";
  t.setAttribute("aria-expanded", abrindo ? "true" : "false");
  const sub = $(t.getAttribute("aria-controls"));
  if (sub) sub.hidden = !abrindo;
}));

// ============================================================
// TELA CATEGORIAS (Cadastros → Produtos → Categorias)
// CRUD + reordenar + contagem sobre cardapioAtual.categorias (mesmo jsonb do cardápio).
// ============================================================
function carregarCategorias() { renderCategorias(); }

// Troca o nome do card por um input e salva no blur/Enter. Mora fora do listener
// porque criar categoria também precisa abrir a edição: a nova nasce chamada
// "Nova categoria" e o dono digita o nome ali mesmo, sem procurar o lápis.
function catEditarNomeInline(idx) {
  const cont = $("categorias-lista");
  const div = cont && cont.querySelector('.cat-card-nome[data-i="' + idx + '"]');
  if (!div || div.querySelector("input")) return;
  const atual = (cardapioAtual.categorias[idx] || {}).nome || "";
  div.innerHTML = '<input class="cat-nome-edit" value="' + escapar(atual) + '" aria-label="Nome da categoria" />';
  const inp = div.querySelector("input");
  inp.focus(); inp.select();
  let feito = false;
  const salvar = async () => {
    if (feito) return; feito = true;
    const novo = inp.value.trim();
    if (!novo || novo === atual) { renderCategorias(); return; }
    cardapioAtual.categorias[idx].nome = novo;
    if (!(await salvarCardapioRemoto())) { cardapioAtual.categorias[idx].nome = atual; toast("Não foi possível renomear.", "erro"); }
    renderCategorias();
  };
  inp.addEventListener("blur", salvar);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } else if (e.key === "Escape") { feito = true; renderCategorias(); } });
}

function renderCategorias() {
  const cont = $("categorias-lista");
  if (!cont) return;
  const cats = (cardapioAtual && cardapioAtual.categorias) || [];
  if (!cats.length) {
    cont.className = "";
    cont.innerHTML = '<p class="dash-vazio">Nenhuma categoria ainda. Crie a primeira em "Nova categoria".</p>';
    return;
  }
  cont.className = "cat-cards";
  cont.innerHTML = "";
  cats.forEach((cat, i) => {
    const n = (cat.itens || []).length;
    const ativo = cat.ativo !== false;
    const card = document.createElement("div");
    card.className = "cat-card" + (ativo ? "" : " inativa");
    const icoOlho = ativo
      ? '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    card.innerHTML =
      '<div class="cat-card-linha1">' +
        '<span class="cat-card-nome" data-i="' + i + '">' + escapar(cat.nome || "") + '</span>' +
        '<div class="cat-card-acoes">' +
          '<button type="button" class="cat-ico cat-edit" data-i="' + i + '" aria-label="Editar nome" title="Editar nome"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
          '<button type="button" class="cat-ico cat-ativo" data-i="' + i + '" aria-label="' + (ativo ? "Desativar (esconder do cardápio)" : "Ativar") + '" title="' + (ativo ? "Desativar" : "Ativar") + '">' + icoOlho + '</button>' +
          '<button type="button" class="cat-ico cat-del" data-i="' + i + '" aria-label="Excluir categoria" title="Excluir"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>' +
        '</div>' +
      '</div>' +
      '<div class="cat-card-count">' + n + (n === 1 ? " item" : " itens") + (ativo ? "" : " · inativa") + '</div>';
    cont.appendChild(card);
  });
  // Ativar/desativar (ícone de olho) — desativar esconde a categoria (e seus itens) do cardápio e do PDV.
  cont.querySelectorAll(".cat-ativo").forEach((b) => b.addEventListener("click", async () => {
    const idx = +b.dataset.i, cat = cardapioAtual.categorias[idx], n = (cat.itens || []).length;
    const antes = cat.ativo;
    const novaAtiva = (cat.ativo === false);   // estava inativa → ativa; estava ativa → inativa
    cat.ativo = novaAtiva;
    if (!(await salvarCardapioRemoto())) { cat.ativo = antes; renderCategorias(); toast("Não foi possível salvar.", "erro"); return; }
    renderCategorias();
    if (!novaAtiva && n > 0) toast("Categoria desativada. Ela e seus " + n + (n === 1 ? " item somem" : " itens somem") + " do cardápio e do PDV.");
  }));
  // Editar nome (inline no card)
  cont.querySelectorAll(".cat-edit").forEach((b) =>
    b.addEventListener("click", () => catEditarNomeInline(+b.dataset.i)));
  // Excluir — bloqueia se houver itens (modal de aviso); senão confirma (destrutivo)
  cont.querySelectorAll(".cat-del").forEach((b) => b.addEventListener("click", async () => {
    const idx = +b.dataset.i, cat = cardapioAtual.categorias[idx], n = (cat.itens || []).length;
    if (n > 0) { await confirmar("Não é possível excluir", "Esta categoria tem " + n + (n === 1 ? " item vinculado" : " itens vinculados") + ". Remova ou mova os itens antes de excluir.", "Entendi"); return; }
    const ok = await confirmar("Excluir categoria \"" + (cat.nome || "sem nome") + "\"?", "Esta categoria será removida.", "Excluir");
    if (!ok) return;
    const removida = cardapioAtual.categorias.splice(idx, 1)[0];
    renderCategorias();
    if (await salvarCardapioRemoto()) toast("Categoria excluída.");
    else { cardapioAtual.categorias.splice(idx, 0, removida); renderCategorias(); toast("Não foi possível excluir.", "erro"); }
  }));
}
if ($("btnNovaCategoria")) $("btnNovaCategoria").addEventListener("click", async () => {
  cardapioAtual.categorias = cardapioAtual.categorias || [];
  cardapioAtual.categorias.push({ id: "cat_" + Date.now(), nome: "Nova categoria", itens: [] });
  renderCategorias();
  if (!(await salvarCardapioRemoto())) { cardapioAtual.categorias.pop(); renderCategorias(); toast("Não foi possível criar a categoria.", "erro"); return; }
  catEditarNomeInline(cardapioAtual.categorias.length - 1);
});

// ============================================================
// TELA COMPLEMENTOS (Cadastros → Produtos → Complementos)
// Biblioteca de grupos reutilizáveis, guardada em cardapio.grupos:
//   { id, nome, padrao: { obrigatorio, min, max }, opcoes: [{ id, nome, preco }] }
// O produto guarda só o VÍNCULO (item.grupos), então editar aqui vale em todos os
// produtos que usam o grupo. O id é ESTÁVEL: renomear não gera id novo.
// ============================================================
let grpFiltro = "todos";       // todos | uso | semuso
let grpFiltroTipo = "todos";   // todos | composicao | complemento
let grpTermoBusca = "";
let grpEditandoId = null;      // null = criando um grupo novo
let grpEditOpcoes = [];        // rascunho das opções abertas na gaveta
let grpFocoVolta = null;       // quem abriu a gaveta (devolve o foco ao fechar)
let grpTipoNovo = "composicao"; // tipo com que um grupo NOVO nasce (segue a aba de origem)

// Id estável de grupo/opção. randomUUID quando existir; senão tempo + aleatório.
function grpNovoId(prefixo) {
  const rnd = (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(16).slice(2, 10);
  return prefixo + Date.now().toString(36) + rnd;
}

// Quantos produtos usam cada grupo (chave = id do grupo).
function grpContarUso() {
  const uso = {};
  ((cardapioAtual && cardapioAtual.categorias) || []).forEach((c) => {
    ((c && c.itens) || []).forEach((it) => {
      ((it && it.grupos) || []).forEach((v) => {
        const id = v && v.id;
        if (id) uso[id] = (uso[id] || 0) + 1;
      });
    });
  });
  return uso;
}

// Regra em português, do jeito que o dono lê no card e na gaveta. Complemento conta
// UNIDADES (o cliente repete a mesma opção); composição conta escolhas.
function grpTextoRegra(r, tipo) {
  const min = Math.max(0, parseInt(r && r.min, 10) || 0);
  const max = Math.max(0, parseInt(r && r.max, 10) || 0);
  if (tipo === "complemento") {
    const limite = max > 0 ? "até " + max + (max === 1 ? " unidade" : " unidades") : "quantidade livre";
    return (r && r.obrigatorio ? "Obrigatório, " : "Opcional, ") + limite;
  }
  if (r && r.obrigatorio) {
    const piso = Math.max(1, min);
    if (max === piso) return "Obrigatório, escolha " + piso;
    if (max > piso) return "Obrigatório, de " + piso + " a " + max;
    return "Obrigatório, pelo menos " + piso;
  }
  if (max > 0) return "Opcional, até " + max;
  return "Opcional, sem limite";
}

function carregarComplementos() { renderComplementos(); }

function renderComplementos() {
  const cont = $("grupos-lista");
  if (!cont) return;
  const bib = Grupos.normalizarBiblioteca((cardapioAtual && cardapioAtual.grupos) || []);
  const uso = grpContarUso();
  const busca = grpTermoBusca.trim().toLowerCase();
  const lista = bib.filter((g) => {
    const n = uso[g.id] || 0;
    if (grpFiltroTipo !== "todos" && g.tipo !== grpFiltroTipo) return false;
    if (grpFiltro === "uso" && !n) return false;
    if (grpFiltro === "semuso" && n) return false;
    if (!busca) return true;
    return (g.nome || "").toLowerCase().indexOf(busca) >= 0
      || g.opcoes.some((o) => o.nome.toLowerCase().indexOf(busca) >= 0);
  });
  if (!lista.length) {
    cont.className = "";
    cont.innerHTML = bib.length
      ? '<p class="dash-vazio">Nenhum grupo com esse filtro. Limpe a busca ou volte para "Todos".</p>'
      : '<p class="dash-vazio">Nenhum grupo ainda. Crie o primeiro em "Novo grupo" e reaproveite ele em quantos produtos quiser.</p>';
    return;
  }
  cont.className = "grp-cards";
  cont.innerHTML = "";
  lista.forEach((g) => {
    const n = uso[g.id] || 0;
    const chips = g.opcoes.slice(0, 4).map((o) =>
      '<span class="grp-op">' + escapar(o.nome) +
      (o.preco > 0 ? '<span class="grp-op-preco">+' + Dinheiro.comPrefixo(o.preco) + '</span>' : "") + '</span>'
    ).join("");
    const resto = g.opcoes.length - 4;
    const card = document.createElement("div");
    card.className = "grp-card";
    card.innerHTML =
      '<div class="grp-card-topo">' +
        '<span class="grp-card-nome" title="' + escapar(g.nome || "") + '">' + escapar(g.nome || "Sem nome") + '</span>' +
        '<div class="cat-card-acoes">' +
          '<button type="button" class="cat-ico grp-edit" data-id="' + escapar(g.id) + '" aria-label="Editar grupo" title="Editar"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
          '<button type="button" class="cat-ico cat-del grp-del" data-id="' + escapar(g.id) + '" aria-label="Excluir grupo" title="Excluir"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>' +
        '</div>' +
      '</div>' +
      '<div class="grp-card-meta">' +
        '<span class="grp-tipo' + (g.tipo === "complemento" ? " compl" : "") + '">' + (g.tipo === "complemento" ? "Complemento" : "Composição") + '</span>' +
        '<span class="grp-card-regra">' + escapar(grpTextoRegra(g.padrao, g.tipo)) + '</span>' +
      '</div>' +
      '<div class="grp-ops">' + chips + (resto > 0 ? '<span class="grp-op-mais">+' + resto + '</span>' : "") + '</div>' +
      '<div class="grp-card-uso">' + (n ? "Usado em " + n + (n === 1 ? " produto" : " produtos") : "Nenhum produto usa este grupo") + '</div>';
    cont.appendChild(card);
  });
  cont.querySelectorAll(".grp-edit").forEach((b) =>
    b.addEventListener("click", () => grpAbrirGaveta(b.dataset.id, b)));
  cont.querySelectorAll(".grp-del").forEach((b) =>
    b.addEventListener("click", () => grpExcluir(b.dataset.id, uso[b.dataset.id] || 0)));
}

// Excluir só solta grupo sem vínculo — senão o produto ficaria sem as opções dele.
async function grpExcluir(id, emUso) {
  const grupo = (cardapioAtual.grupos || []).find((g) => g && String(g.id) === String(id));
  if (emUso > 0) {
    await confirmar("Não é possível excluir",
      "Este grupo está ligado a " + emUso + (emUso === 1 ? " produto" : " produtos") + ". Desvincule nos produtos antes de excluir.", "Entendi");
    return;
  }
  const ok = await confirmar("Excluir grupo \"" + (grupo && grupo.nome ? grupo.nome : "sem nome") + "\"?", "O grupo sai da biblioteca. Os pedidos já feitos não mudam.", "Excluir");
  if (!ok) return;
  const antes = Array.isArray(cardapioAtual.grupos) ? cardapioAtual.grupos.slice() : [];
  cardapioAtual.grupos = antes.filter((g) => g && String(g.id) !== String(id));
  renderComplementos();
  if (await salvarCardapioRemoto()) toast("Grupo excluído.");
  else { cardapioAtual.grupos = antes; renderComplementos(); toast("Não foi possível excluir.", "erro"); }
}

// ---- Gaveta do grupo ----
function grpTipoSelecionado() {
  const ativo = $("grpTipo").querySelector(".filtro-chip.ativo");
  return (ativo && ativo.dataset.grpTipo) === "complemento" ? "complemento" : "composicao";
}

function grpMarcarTipo(tipo) {
  $("grpTipo").querySelectorAll(".filtro-chip").forEach((b) =>
    b.classList.toggle("ativo", b.dataset.grpTipo === tipo));
}

// A gaveta muda de cara conforme o tipo: composição pergunta obrigatoriedade e
// mínimo de escolhas; complemento só limita unidades e é o único com preço.
function grpAplicarTipo() {
  const compl = grpTipoSelecionado() === "complemento";
  // Os dois perguntam se é obrigatório. Só a composição pede MÍNIMO de escolhas:
  // no complemento, obrigatório já quer dizer "pelo menos 1 unidade".
  $("grpCampoObrig").hidden = false;
  $("grpCampoMin").hidden = compl;
  $("grpMaxLabel").textContent = compl ? "Máximo de unidades" : "Máximo";
  $("grpNome").placeholder = compl ? "Ex.: Adicionais" : "Ex.: Guarnição";
  grpRenderOpcoes();
  grpAtualizarDicaRegra();
}

function grpObrigatorioSelecionado() {
  const ativo = $("grpSeg").querySelector(".filtro-chip.ativo");
  return !!(ativo && ativo.dataset.grpObrig === "1");
}

function grpMarcarObrigatorio(valor) {
  $("grpSeg").querySelectorAll(".filtro-chip").forEach((b) =>
    b.classList.toggle("ativo", (b.dataset.grpObrig === "1") === !!valor));
}

// Espelha a regra em texto enquanto o dono mexe nos campos (o número sozinho engana).
function grpAtualizarDicaRegra() {
  $("grpDicaRegra").textContent = grpTextoRegra({
    obrigatorio: grpObrigatorioSelecionado(),
    min: $("grpMin").value,
    max: $("grpMax").value,
  }, grpTipoSelecionado());
}

function grpRenderOpcoes() {
  const cont = $("grpOpcoes");
  const compl = grpTipoSelecionado() === "complemento";
  cont.innerHTML = "";
  grpEditOpcoes.forEach((o, i) => {
    const div = document.createElement("div");
    div.className = "opc-linha";
    div.innerHTML =
      '<input class="opc-nome grp-op-nome" placeholder="Nome da opção" aria-label="Nome da opção" value="' + escapar(o.nome || "") + '" data-oi="' + i + '" />' +
      // Só complemento tem preço: composição é escolha do que vem no prato.
      (compl
        ? '<div class="opc-preco-wrap"><span class="opc-rs">R$</span>' +
          '<input type="text" inputmode="numeric" class="opc-preco grp-op-valor" placeholder="0,00" aria-label="Preço da opção" value="' + (o.preco ? Dinheiro.formatar(o.preco) : "") + '" data-oi="' + i + '" /></div>'
        : "") +
      '<button type="button" class="perigo mini grp-op-del" data-oi="' + i + '" aria-label="Remover opção">' + ICO_LIXEIRA + '</button>';
    cont.appendChild(div);
  });
  cont.querySelectorAll(".grp-op-nome").forEach((el) => {
    el.addEventListener("input", (e) => { grpEditOpcoes[+e.target.dataset.oi].nome = e.target.value; });
    el.addEventListener("blur", (e) => {                     // padroniza ao sair (assistivo)
      const v = Texto.tituloPt(e.target.value);
      e.target.value = v;
      grpEditOpcoes[+e.target.dataset.oi].nome = v;
    });
  });
  cont.querySelectorAll(".grp-op-valor").forEach((el) => {
    Dinheiro.mascarar(el);
    el.addEventListener("input", (e) => { grpEditOpcoes[+e.target.dataset.oi].preco = Dinheiro.valor(e.target); });
  });
  cont.querySelectorAll(".grp-op-del").forEach((el) =>
    el.addEventListener("click", (e) => { grpEditOpcoes.splice(+e.currentTarget.dataset.oi, 1); grpRenderOpcoes(); }));
}

function grpAbrirGaveta(id, origem) {
  const bib = Grupos.normalizarBiblioteca((cardapioAtual && cardapioAtual.grupos) || []);
  const g = id ? bib.filter((x) => x.id === String(id))[0] : null;
  grpEditandoId = g ? g.id : null;
  grpFocoVolta = origem || null;
  // Cópia rasa: mexer na gaveta não altera o cardápio antes de salvar.
  grpEditOpcoes = g ? g.opcoes.map((o) => ({ id: o.id, nome: o.nome, preco: o.preco }))
                    : [{ id: "", nome: "", preco: 0 }];
  const padrao = g ? g.padrao : { obrigatorio: false, min: 0, max: 0 };
  $("grpGavetaTitulo").textContent = g ? "Editar grupo" : "Novo grupo";
  $("grpNome").value = g ? g.nome : "";
  $("grpMin").value = padrao.min;
  $("grpMax").value = padrao.max;
  grpMarcarObrigatorio(padrao.obrigatorio);
  // Grupo novo nasce do tipo da aba/filtro em que o dono estava (grpTipoNovo).
  grpMarcarTipo(g ? g.tipo : grpTipoNovo);
  // O tipo se escolhe ao CRIAR e não muda depois: trocar em grupo já em uso zeraria
  // preço (complemento → composição) e mudaria o comportamento em todos os produtos.
  // Para mudar de ideia, cria-se o grupo certo e troca-se o vínculo, que é explícito.
  const editando = !!g;
  $("grpTipo").hidden = editando;
  $("grpTipoDica").hidden = editando;
  $("grpTipoSelo").hidden = !editando;
  if (editando) {
    $("grpTipoSelo").textContent = (g.tipo === "complemento" ? "Complemento" : "Composição") + " · o tipo não muda depois de criado";
  }
  grpAplicarTipo();   // já chama grpRenderOpcoes + grpAtualizarDicaRegra
  $("grpGavetaOverlay").classList.add("visivel");
  $("grpGaveta").classList.add("aberto");
  document.addEventListener("keydown", grpGavetaEsc);
  // Foco inicial e focus-trap ficam com a11y.js (padrão único do painel).
}

function grpGavetaEsc(e) {
  if (e.key !== "Escape") return;
  if (!$("grpGaveta").classList.contains("aberto")) return;
  e.preventDefault();
  grpFecharGaveta();
}

function grpFecharGaveta() {
  document.removeEventListener("keydown", grpGavetaEsc);
  $("grpGaveta").classList.remove("aberto");
  $("grpGavetaOverlay").classList.remove("visivel");
  const volta = grpFocoVolta;
  grpFocoVolta = null;
  grpEditandoId = null;
  egVincularAoSalvar = false;   // cancelou a criação a partir do produto: não vincula nada
  // Devolve o foco ao card de origem; se ele sumiu no re-render, volta pro botão da tela.
  const alvo = (volta && document.contains(volta)) ? volta : $("btnNovoGrupo");
  if (alvo) { try { alvo.focus(); } catch (_) {} }
}

async function grpSalvarGaveta() {
  const tipo = grpTipoSelecionado();
  const compl = tipo === "complemento";
  const nome = Texto.tituloPt(($("grpNome").value || "").trim());
  if (!nome) { toast("Dê um nome ao grupo.", "erro"); $("grpNome").focus(); return; }
  const opcoes = grpEditOpcoes
    .map((o) => ({ id: String(o.id || ""), nome: Texto.tituloPt(String(o.nome || "").trim()), preco: compl ? Math.max(0, Number(o.preco) || 0) : 0 }))
    .filter((o) => o.nome);
  if (!opcoes.length) { toast("Adicione pelo menos uma opção.", "erro"); return; }
  opcoes.forEach((o) => { if (!o.id) o.id = grpNovoId("op_"); });  // id novo SÓ para opção nova
  // Complemento também pode ser obrigatório; o que ele não tem é MÍNIMO de escolhas.
  // Obrigatório num complemento quer dizer "pelo menos 1 unidade".
  const obrigatorio = grpObrigatorioSelecionado();
  let min = compl ? (obrigatorio ? 1 : 0) : Math.max(0, parseInt($("grpMin").value, 10) || 0);
  let max = Math.max(0, parseInt($("grpMax").value, 10) || 0);
  if (obrigatorio && min < 1) min = 1;
  if (!compl && min > opcoes.length) min = opcoes.length;   // mínimo maior que a lista é impossível
  if (max > 0 && max < min) max = min;
  const grupo = { id: grpEditandoId || grpNovoId("grp_"), nome, tipo, padrao: { obrigatorio, min, max }, opcoes };
  const antes = Array.isArray(cardapioAtual.grupos) ? cardapioAtual.grupos.slice() : [];
  const lista = antes.slice();
  const i = lista.findIndex((x) => x && String(x.id) === grupo.id);
  if (i >= 0) lista[i] = grupo; else lista.push(grupo);
  cardapioAtual.grupos = lista;
  if (!(await salvarCardapioRemoto())) {
    cardapioAtual.grupos = antes;
    toast("Não foi possível salvar o grupo.", "erro");
    return;
  }
  // Gaveta aberta pelo editor do produto ("Criar grupo novo"): já vincula ali.
  if (egVincularAoSalvar && !editorGrupos.some((v) => String(v.id) === grupo.id)) {
    editorGrupos.push({ id: grupo.id });
  }
  renderComplementos();
  grpFecharGaveta();
  if ($("editor-overlay").style.display === "flex") renderEditorGrupos();  // editor aberto atrás: reflete na hora
  toast(i >= 0 ? "Grupo salvo." : "Grupo criado.");
}

if ($("btnNovoGrupo")) {
  $("btnNovoGrupo").addEventListener("click", (e) => {
    grpTipoNovo = grpFiltroTipo === "complemento" ? "complemento" : "composicao"; // segue o filtro da tela
    grpAbrirGaveta(null, e.currentTarget);
  });
  $("grpGavetaFechar").addEventListener("click", grpFecharGaveta);
  $("grpCancelar").addEventListener("click", grpFecharGaveta);
  $("grpGavetaOverlay").addEventListener("click", grpFecharGaveta);
  $("grpSalvar").addEventListener("click", grpSalvarGaveta);
  $("grpAddOpcao").addEventListener("click", () => {
    grpEditOpcoes.push({ id: "", nome: "", preco: 0 });
    grpRenderOpcoes();
    const inputs = $("grpOpcoes").querySelectorAll(".grp-op-nome");
    if (inputs.length) inputs[inputs.length - 1].focus();
  });
  $("grpTipo").querySelectorAll(".filtro-chip").forEach((b) => b.addEventListener("click", () => {
    grpMarcarTipo(b.dataset.grpTipo);
    grpAplicarTipo();
  }));
  $("grpSeg").querySelectorAll(".filtro-chip").forEach((b) => b.addEventListener("click", () => {
    const obrig = b.dataset.grpObrig === "1";
    grpMarcarObrigatorio(obrig);
    if (obrig && (parseInt($("grpMin").value, 10) || 0) < 1) $("grpMin").value = 1;  // obrigatório pede ao menos 1
    grpAtualizarDicaRegra();
  }));
  $("grpFiltroTipo").querySelectorAll(".filtro-chip").forEach((b) => b.addEventListener("click", () => {
    grpFiltroTipo = b.dataset.grpTipoFiltro;
    $("grpFiltroTipo").querySelectorAll(".filtro-chip").forEach((x) => x.classList.toggle("ativo", x === b));
    renderComplementos();
  }));
  ["grpMin", "grpMax"].forEach((id) => $(id).addEventListener("input", grpAtualizarDicaRegra));
  $("grpBusca").addEventListener("input", (e) => { grpTermoBusca = e.target.value; renderComplementos(); });
  $("grpFiltros").querySelectorAll(".filtro-chip").forEach((b) => b.addEventListener("click", () => {
    grpFiltro = b.dataset.grpFiltro;
    $("grpFiltros").querySelectorAll(".filtro-chip").forEach((x) => x.classList.toggle("ativo", x === b));
    renderComplementos();
  }));
}

// Ao ativar uma aba dentro de um grupo, garante TODOS os níveis abertos (ex.: Cadastros → Produtos).
function abrirGrupoDaAba(btn) {
  let sub = btn.closest(".nav-sub");
  while (sub) {
    const ctrl = document.querySelector('[aria-controls="' + sub.id + '"]');
    if (!ctrl) break;
    if (ctrl.classList.contains("nav-grupo")) {                  // grupo de topo: acordeão (recolhe os outros)
      document.querySelectorAll(".nav-grupo").forEach((g) => { if (g !== ctrl) definirGrupoAberto(g, false); });
    }
    ctrl.setAttribute("aria-expanded", "true");
    sub.hidden = false;
    sub = ctrl.closest(".nav-sub");                              // sobe pro nível acima
  }
}

// ============================================================
// CONTROLE DE ESTOQUE (Cadastros → Produtos) — Plano Completo
// A lista sai de GET /api/estoque: uma linha por SALDO (o produto e, quando ele
// tem variações, cada variação com estoque próprio). O gate é decidido pela
// RESPOSTA da API (403), como no caixa, e não pelo `planoAtual` — que pode ainda
// não ter carregado na navegação inicial.
// ============================================================
let estoqueLinhas = [];
let estFiltro = "controlados";
let estTermoBusca = "";

const EST_ICO = {
  entrada: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  perda: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  contagem: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>',
  controlar: '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  variacoes: '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 21 7l-9 5-9-5 9-5z"/><polyline points="3 12 12 17 21 12"/><polyline points="3 17 12 22 21 17"/></svg>',
};

// Chave do saldo: produto sozinho termina em "::"; variação leva o id dela.
function estChave(l) { return String(l.itemId) + "::" + (l.variacaoId == null ? "" : String(l.variacaoId)); }

async function carregarEstoque() {
  // Voltar à aba sempre mostra a lista: a página de um produto ficaria com saldo velho.
  estFecharProduto(false);
  $("estoqueLock").hidden = true;
  $("estoqueConteudo").hidden = false;
  const cont = $("estoque-lista");
  if (cont) cont.innerHTML = '<div class="est-esqueleto"><span></span><span></span><span></span><span></span></div>';
  const r = await api("GET", "/api/estoque");
  if (!r) return;                                             // 401 já redirecionou
  if (r.status === 403) {                                     // sem Plano Completo
    $("estoqueConteudo").hidden = true;
    $("estoqueLock").hidden = false;
    return;
  }
  if (!r.ok) {
    if (cont) cont.innerHTML =
      '<div class="estado-vazio est-erro">' +
        '<h3>Não deu para carregar o estoque</h3>' +
        '<p class="sub">A conexão falhou no meio do caminho. Verifique a internet e tente de novo.</p>' +
        '<button type="button" class="secundario" id="btnEstTentarDeNovo">Tentar de novo</button>' +
      '</div>';
    const btn = $("btnEstTentarDeNovo");
    if (btn) btn.addEventListener("click", carregarEstoque);
    return;
  }
  const dados = await r.json();
  estoqueLinhas = Array.isArray(dados.linhas) ? dados.linhas : [];
  const c = dados.contadores || {};
  $("estContEsgotados").textContent = c.esgotados == null ? "0" : String(c.esgotados);
  $("estContBaixos").textContent = c.baixos == null ? "0" : String(c.baixos);
  $("estContControlados").textContent = c.controlados == null ? "0" : String(c.controlados);
  renderEstoque();
}

function renderEstoque() {
  const cont = $("estoque-lista");
  if (!cont) return;
  if (!estoqueLinhas.length) {
    cont.innerHTML =
      '<div class="estado-vazio">' +
        '<h3>Seu cardápio ainda está vazio</h3>' +
        '<p class="sub">Cadastre os produtos primeiro. Depois você escolhe quais quer controlar.</p>' +
        '<button type="button" class="secundario" id="btnEstIrCardapio">Ir para o Cardápio</button>' +
      '</div>';
    const b = $("btnEstIrCardapio");
    if (b) b.addEventListener("click", () => {
      const nav = document.querySelector("nav button[data-aba='cardapio']");
      if (nav) nav.click();
    });
    return;
  }

  const busca = estTermoBusca.trim().toLowerCase();
  const passa = (l) => {
    if (estFiltro === "controlados" && !l.controlado) return false;
    if (estFiltro === "esgotados" && !l.esgotado) return false;
    if (estFiltro === "baixos" && !l.baixo) return false;
    if (!busca) return true;
    return ((l.nome || "") + " " + (l.pai || "") + " " + (l.categoria || "")).toLowerCase().indexOf(busca) >= 0;
  };

  // A sub-linha não pode ficar órfã: se a variação passou, o produto dela entra
  // junto como contexto, mesmo que ele próprio não passe no filtro.
  const manter = new Set();
  estoqueLinhas.forEach((l) => { if (passa(l)) manter.add(estChave(l)); });
  estoqueLinhas.forEach((l) => {
    if (l.variacaoId != null && manter.has(estChave(l))) manter.add(String(l.itemId) + "::");
  });
  const lista = estoqueLinhas.filter((l) => manter.has(estChave(l)));

  if (!lista.length) {
    cont.innerHTML = '<p class="dash-vazio">Nenhum produto com esse filtro. Limpe a busca ou volte para "Todos".</p>';
    return;
  }

  const varPorItem = {};
  estoqueLinhas.forEach((l) => {
    if (l.variacaoId == null) return;
    varPorItem[l.itemId] = (varPorItem[l.itemId] || 0) + 1;
  });

  cont.innerHTML = lista.map((l, i) => {
    const proxima = lista[i + 1];
    const ultimaSub = l.variacaoId != null && (!proxima || proxima.variacaoId == null || String(proxima.itemId) !== String(l.itemId));
    return estLinhaHtml(l, varPorItem[l.itemId] || 0, ultimaSub);
  }).join("");

  // A linha inteira abre a página do produto (no celular é o único caminho, já
  // que as ações saem da linha); o botão abre a página JÁ no lançamento escolhido.
  cont.querySelectorAll("[data-est-chave]").forEach((linha) => {
    linha.addEventListener("click", (e) => {
      if (e.target.closest("[data-est-acao]")) return;
      estAbrirProduto(linha.dataset.estChave, linha);
    });
    linha.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("[data-est-acao]")) return;
      e.preventDefault();
      estAbrirProduto(linha.dataset.estChave, linha);
    });
  });
  cont.querySelectorAll("[data-est-acao]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const linha = btn.closest("[data-est-chave]");
      if (linha) estAbrirProduto(linha.dataset.estChave, btn, btn.dataset.estAcao);
    });
  });
}

// Uma linha da lista. Produto com variações não tem número próprio quando o
// controle está nas variações: no lugar do saldo entra quantos tamanhos ele tem.
function estLinhaHtml(l, qtdVariacoes, ultimaSub) {
  const ehSub = l.variacaoId != null;
  const maeSemSaldo = !ehSub && l.temVariacoes && !l.controlado;
  const classes = ["est-linha"];
  if (ehSub) classes.push("est-sub");
  if (ultimaSub) classes.push("est-sub-ultima");
  if (!l.controlado && !maeSemSaldo) classes.push("est-semcontrole");

  let selo = "";
  if (l.esgotado) selo = '<span class="selo-pag selo-esgotado">Esgotado</span>';
  else if (l.baixo) selo = '<span class="selo-pag selo-baixo">Baixo</span>';

  let saldo;
  if (maeSemSaldo) {
    saldo = '<div class="est-variacoes">' + EST_ICO.variacoes +
      qtdVariacoes + (qtdVariacoes === 1 ? " tamanho" : " tamanhos") + '</div>';
  } else if (l.controlado) {
    saldo =
      '<div class="est-saldo">' +
        '<span class="est-qtd">' + escapar(Estoque.formatarQtd(l.quantidade, l.unidade)) + '</span>' +
        '<span class="est-un">' + escapar(l.unidade) + '</span>' +
        '<div class="est-min">' + (l.minimo > 0
          ? "mín. " + escapar(Estoque.formatarQtd(l.minimo, l.unidade)) + (l.unidade === "kg" ? " kg" : "")
          : "sem mínimo") + '</div>' +
      '</div>';
  } else {
    saldo = '<div class="est-saldo"><span class="est-sem-marca">Sem controle</span></div>';
  }

  let acoes = "";
  if (maeSemSaldo) acoes = "";
  else if (l.controlado) {
    acoes =
      '<button type="button" class="secundario mini est-acao" data-est-acao="entrada">' + EST_ICO.entrada + 'Entrada</button>' +
      '<button type="button" class="secundario mini est-acao" data-est-acao="perda">' + EST_ICO.perda + 'Perda</button>' +
      '<button type="button" class="secundario mini est-acao" data-est-acao="contagem">' + EST_ICO.contagem + 'Contagem</button>';
  } else {
    acoes = '<button type="button" class="secundario mini est-acao" data-est-acao="controlar">' + EST_ICO.controlar + 'Controlar</button>';
  }

  // Linha-mãe de produto com variações não abre gaveta: o saldo é de cada
  // tamanho, e controlar o pai criaria dois estoques para o mesmo produto.
  if (!maeSemSaldo) classes.push("est-clicavel");
  return (
    '<div class="' + classes.join(" ") + '"' + (maeSemSaldo ? "" : ' data-est-chave="' + escapar(estChave(l)) + '" tabindex="0" role="button"') + '>' +
      '<div class="est-produto">' +
        '<div class="est-nome">' + escapar(l.nome || "Sem nome") + selo + '</div>' +
        (ehSub ? "" : '<div class="est-cat">' + escapar(l.categoria || "Sem categoria") + '</div>') +
      '</div>' +
      saldo +
      '<div class="est-acoes">' + acoes + '</div>' +
    '</div>'
  );
}

// ---- Página do produto: saldo, custo médio, extrato e lançamentos ---------
// Uma página por SALDO (produto ou variação), no lugar da lista, como o extrato
// do cliente em Contas a Receber. O extrato é paginado por cursor (data + id),
// então "Carregar mais" nunca repete nem pula linha. Lançar abre o modal
// #estModalOverlay, por cima da página.
let estProdLinha = null;
let estMovs = [];
let estExtratoFim = false;
let estCustos = [];
let estCustoFim = false;
let estAba = "mov";
let estTipoFiltro = "";
let estFocoVolta = null;
let estModalFocoVolta = null;
let estLancTipo = null;

const EST_TIPO_ROTULO = {
  venda: "Venda", devolucao: "Devolução", entrada: "Entrada",
  perda: "Perda", contagem: "Contagem", ajuste: "Ajuste",
};
// Entrada e perda MEXEM no saldo (somam e subtraem); contagem SUBSTITUI o saldo
// pelo que foi contado. A conferência (estAtualizarConferencia) mostra o
// resultado antes de gravar, nos quatro.
const EST_LANC_TEXTO = {
  entrada: { titulo: "Registrar entrada", botao: "Registrar entrada" },
  perda: { titulo: "Registrar perda", label: "Quantidade perdida", botao: "Registrar perda", dica: "Ex.: quebrou na cozinha", nota: "Subtrai do que existe hoje." },
  contagem: { titulo: "Registrar contagem", label: "Quantidade que você contou", botao: "Registrar contagem", dica: "Ex.: conferência do fim do dia", nota: "Substitui o saldo pelo que você contou." },
  controlar: { titulo: "Começar a controlar", label: "Quantidade que você tem hoje", botao: "Começar a controlar", dica: "Ex.: contagem inicial", nota: "É a contagem inicial: o saldo começa neste número." },
  minimo: { titulo: "Alterar estoque mínimo", label: "Estoque mínimo", botao: "Salvar mínimo", nota: "Abaixo disso o produto entra no contador \"Abaixo do mínimo\"." },
};

function estLinhaPorChave(chave) {
  return estoqueLinhas.filter((l) => estChave(l) === chave)[0] || null;
}

// "hoje, 19:42" / "ontem, 08:30" / "12 de agosto, 22:05" — o dono lê data do
// dia como o dia, não como carimbo.
function estQuando(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const hoje = new Date();
  const ontem = new Date(hoje.getTime() - 86400000);
  const mesmoDia = (a, b) => a.toDateString() === b.toDateString();
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (mesmoDia(d, hoje)) return "hoje, " + hora;
  if (mesmoDia(d, ontem)) return "ontem, " + hora;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long" }) + ", " + hora;
}

// Custo guardado com 6 casas, exibido com 2. Passa pelo arredondamento com folga
// antes do `Dinheiro`: 3,325 direto viraria 3,32 pelo binário.
function estMoeda(v) {
  return v == null ? "–" : "R$ " + Dinheiro.formatar(Estoque.arredondar2(Number(v) || 0));
}
function estQtdTxt(q, un) {
  return Estoque.formatarQtd(q, un) + " " + (un === "kg" ? "kg" : "un");
}

function estAbrirProduto(chave, origem, modo) {
  const l = estLinhaPorChave(chave);
  if (!l) return;
  estProdLinha = l;
  estFocoVolta = origem || null;
  estAba = "mov";
  estTipoFiltro = "";
  $("estListaTopo").hidden = true;
  $("estoqueConteudo").hidden = true;
  $("estProduto").hidden = false;
  estPintarProduto();
  estMostrarAba("mov", false);
  estMarcarFiltroTipo("");
  window.scrollTo(0, 0);
  estCarregarExtrato(true);
  if (modo) estAbrirModal(modo);
  else { try { $("estPagTitulo").focus(); } catch (_) {} }
}

// Volta para a lista. `devolverFoco` falso quando quem chama vai levar o foco
// para outro lugar (troca de aba, link do pedido).
function estFecharProduto(devolverFoco) {
  if ($("estProduto").hidden) return;
  estFecharModal(false);
  $("estProduto").hidden = true;
  $("estListaTopo").hidden = false;
  $("estoqueConteudo").hidden = false;
  const chave = estProdLinha ? estChave(estProdLinha) : null;
  estProdLinha = null;
  estMovs = [];
  estCustos = [];
  const volta = estFocoVolta;
  estFocoVolta = null;
  if (devolverFoco === false) return;
  // A linha de origem pode ter sido redesenhada: procura a nova pela chave.
  let alvo = volta && document.contains(volta) ? volta : null;
  if (!alvo && chave) alvo = document.querySelector('[data-est-chave="' + CSS.escape(chave) + '"]');
  if (!alvo) alvo = $("estBusca");
  if (alvo) { try { alvo.focus(); } catch (_) {} }
}

function estPintarProduto() {
  const l = estProdLinha;
  if (!l) return;
  const un = l.unidade === "kg" ? "kg" : "un";
  $("estPagTitulo").textContent = l.pai ? l.pai + " · " + (l.nome || "Sem nome") : (l.nome || "Sem nome");
  $("estPagSub").textContent = (l.categoria || "Sem categoria") + " · estoque em " + (un === "kg" ? "quilos" : "unidades");

  let selo = "";
  if (l.esgotado) selo = '<span class="selo-pag selo-esgotado">Esgotado</span>';
  else if (l.baixo) selo = '<span class="selo-pag selo-baixo">Abaixo do mínimo</span>';
  const bloco = (rot, valor, nota) =>
    '<div class="est-pag-num"><span class="est-pag-rot">' + rot + '</span>' +
      '<div class="est-pag-valor">' + valor + '</div>' + (nota ? '<span class="est-pag-nota-num">' + nota + '</span>' : "") + '</div>';

  if (!l.controlado) {
    $("estPagResumo").innerHTML =
      bloco("Saldo atual", '<span class="est-pag-sem">Sem controle</span>', "vendido sem limite de quantidade") +
      bloco("Custo médio", l.custo != null ? estMoeda(l.custo) : '<span class="est-pag-sem">Sem custo</span>', l.custo != null ? "por " + (un === "kg" ? "kg" : "unidade") : "");
  } else {
    const valorEstoque = l.custo != null ? estMoeda(l.quantidade * l.custo) : '<span class="est-pag-sem">–</span>';
    $("estPagResumo").innerHTML =
      bloco("Saldo atual", escapar(Estoque.formatarQtd(l.quantidade, un)) + ' <small>' + un + '</small>' + selo) +
      bloco("Custo médio",
        l.custo != null ? estMoeda(l.custo) : '<span class="est-pag-sem">Sem custo</span>',
        l.custo != null ? "por " + (un === "kg" ? "kg" : "unidade") : "registre uma entrada com preço") +
      bloco("Valor em estoque", valorEstoque, "saldo × custo médio") +
      bloco("Estoque mínimo",
        (l.minimo > 0 ? escapar(Estoque.formatarQtd(l.minimo, un)) + ' <small>' + un + '</small>' : '<span class="est-pag-sem">Sem mínimo</span>'),
        '<button type="button" class="est-link" id="btnEstAlterarMin">Alterar mínimo</button>');
    const bMin = $("btnEstAlterarMin");
    if (bMin) bMin.addEventListener("click", (e) => estAbrirModal("minimo", e.currentTarget));
  }
  $("estPagResumo").classList.toggle("est-pag-resumo-2", !l.controlado);

  const acoes = $("estPagAcoes");
  const botao = (tipo, ico, txt, classe) =>
    '<button type="button" class="' + classe + ' est-pag-acao" data-est-lanc="' + tipo + '">' + ico + txt + '</button>';
  acoes.innerHTML = l.controlado
    ? botao("entrada", EST_ICO.entrada, "Entrada", "primario") + botao("perda", EST_ICO.perda, "Perda", "secundario") + botao("contagem", EST_ICO.contagem, "Contagem", "secundario")
    : botao("controlar", EST_ICO.controlar, "Começar a controlar", "primario");
  acoes.querySelectorAll("[data-est-lanc]").forEach((b) =>
    b.addEventListener("click", () => estAbrirModal(b.dataset.estLanc, b)));
  $("estDesligarBloco").hidden = !l.controlado;
}

// "Nos últimos 30 dias: entraram 24 un, saíram 18 em vendas e 1 em perda."
function estRenderResumo30(resumo) {
  const l = estProdLinha;
  if (!l) return;
  const un = l.unidade === "kg" ? "kg" : "un";
  const n = (v) => Math.abs(Number(v) || 0);
  const q = (v) => Estoque.formatarQtd(n(v), un);
  const partes = [];
  if (n(resumo.entrada)) partes.push("entraram " + q(resumo.entrada) + " " + un);
  const saidas = [];
  if (n(resumo.venda)) saidas.push(q(resumo.venda) + " em vendas");
  if (n(resumo.perda)) saidas.push(q(resumo.perda) + " em perda");
  if (saidas.length) partes.push("saíram " + saidas.join(" e "));
  if (n(resumo.devolucao)) partes.push("voltaram " + q(resumo.devolucao) + " de pedidos cancelados");
  $("estPag30d").textContent = partes.length
    ? "Nos últimos 30 dias: " + partes.join(", ") + "."
    : "Sem entradas, vendas ou perdas nos últimos 30 dias.";
}

// ---- Abas e filtro do extrato ----
function estMostrarAba(aba, carregar) {
  estAba = aba;
  document.querySelectorAll("[data-est-aba]").forEach((b) => {
    const ativa = b.dataset.estAba === aba;
    b.classList.toggle("ativo", ativa);
    b.setAttribute("aria-selected", ativa ? "true" : "false");
    b.tabIndex = ativa ? 0 : -1;
  });
  $("estPainelMov").hidden = aba !== "mov";
  $("estPainelCusto").hidden = aba !== "custo";
  $("estPagFiltros").hidden = aba !== "mov";
  if (carregar === false) return;
  if (aba === "custo") estCarregarCustos(true);
  else estCarregarExtrato(true);
}

function estMarcarFiltroTipo(tipo) {
  estTipoFiltro = tipo;
  document.querySelectorAll("#estPagFiltros [data-est-tipo]").forEach((c) => {
    const ativo = c.dataset.estTipo === tipo;
    c.classList.toggle("ativo", ativo);
    c.setAttribute("aria-pressed", ativo ? "true" : "false");
  });
}

function estUrlMovimentos(extra) {
  const l = estProdLinha;
  let url = "/api/estoque/movimentos?itemId=" + encodeURIComponent(l.itemId) + "&limite=20";
  if (l.variacaoId != null) url += "&variacaoId=" + encodeURIComponent(l.variacaoId);
  return url + (extra || "");
}

function estTabela(rotulos, linhas) {
  return '<div class="tabela-wrap cli-tabela-wrap"><table class="tabela cli-tabela est-tabela">' +
    '<thead><tr>' + rotulos.map((r) => '<th scope="col"' + (r[1] ? ' class="num"' : "") + '>' + r[0] + '</th>').join("") + '</tr></thead>' +
    '<tbody>' + linhas.join("") + '</tbody></table></div>';
}
function estCel(rotulo, valor, classe) {
  return '<td data-label="' + rotulo + '"' + (classe ? ' class="' + classe + '"' : "") + '>' + valor + '</td>';
}

async function estCarregarExtrato(reset) {
  const cont = $("estExtrato");
  const l = estProdLinha;
  if (!l || !cont) return;
  if (reset) { estMovs = []; estExtratoFim = false; cont.innerHTML = '<p class="dash-vazio">Carregando…</p>'; $("btnEstMais").hidden = true; }
  let extra = estTipoFiltro ? "&tipo=" + encodeURIComponent(estTipoFiltro) : "";
  const ultimo = estMovs[estMovs.length - 1];
  // Manda a data E o id: o cursor do servidor desempata pelo par, senão os
  // movimentos que dividem o carimbo com a borda da página somem do extrato.
  if (!reset && ultimo) extra += "&antes=" + encodeURIComponent(ultimo.criadoEm) + "&antesId=" + encodeURIComponent(ultimo.id);
  const pedido = l;
  const r = await api("GET", estUrlMovimentos(extra));
  if (!r || estProdLinha !== pedido) return;          // trocou de produto no meio
  if (!r.ok) {
    cont.innerHTML = '<div class="cli-estado"><div class="cli-estado-tit">Não deu para carregar o histórico</div>' +
      '<p class="sub">A conexão falhou no meio do caminho.</p>' +
      '<div class="cli-estado-acoes"><button type="button" class="secundario" id="btnEstExtratoDeNovo">Tentar de novo</button></div></div>';
    $("btnEstExtratoDeNovo").addEventListener("click", () => estCarregarExtrato(true));
    return;
  }
  const dados = await r.json();
  const novos = Array.isArray(dados.movimentos) ? dados.movimentos : [];
  if (novos.length < 20) estExtratoFim = true;
  estMovs = estMovs.concat(novos);
  if (reset && dados.resumo) estRenderResumo30(dados.resumo);
  estRenderExtrato();
}

function estRenderExtrato() {
  const cont = $("estExtrato");
  const l = estProdLinha;
  if (!cont || !l) return;
  if (!estMovs.length) {
    cont.innerHTML = estTipoFiltro
      ? '<p class="dash-vazio">Nenhum movimento deste tipo. Volte para "Todos" para ver o resto.</p>'
      : '<p class="dash-vazio">Nenhuma movimentação ainda. Venda, entrada, perda e contagem aparecem aqui.</p>';
    $("btnEstMais").hidden = true;
    return;
  }
  const linhas = estMovs.map((m) => {
    const un = m.unidade || l.unidade;
    const q = Number(m.quantidade) || 0;
    let detalhe = "";
    if (m.numero) detalhe = '<button type="button" class="est-link" data-est-pedido="' + escapar(String(m.numero)) + '">Pedido #' + escapar(String(m.numero)) + '</button>';
    else if (m.tipo === "entrada" && m.totalPago != null) detalhe = "Total " + escapar(estMoeda(m.totalPago));
    else if (m.obs) detalhe = escapar(m.obs);
    else if (m.tipo === "entrada" && m.embalagemUnidades != null) detalhe = "Sem preço informado";
    return '<tr>' +
      estCel("Data", escapar(estQuando(m.criadoEm)), "est-td-data") +
      estCel("Movimento", '<strong>' + escapar(EST_TIPO_ROTULO[m.tipo] || m.tipo) + '</strong>', "est-td-tipo") +
      estCel("Detalhe", detalhe || '<span class="sub">–</span>', detalhe ? "" : "cli-td-vazio") +
      estCel("Quantidade", (q > 0 ? "+" : "−") + escapar(Estoque.formatarQtd(Math.abs(q), un)), "num est-delta " + (q > 0 ? "mais" : "menos")) +
      estCel("Custo un.", m.custoUnitario != null ? escapar(estMoeda(m.custoUnitario)) : '<span class="sub">–</span>', "num" + (m.custoUnitario != null ? "" : " cli-td-vazio")) +
      estCel("Saldo", escapar(Estoque.formatarQtd(m.saldoDepois, un)), "num") +
    '</tr>';
  });
  cont.innerHTML = estTabela([["Data"], ["Movimento"], ["Detalhe"], ["Quantidade", 1], ["Custo un.", 1], ["Saldo", 1]], linhas);
  $("btnEstMais").hidden = estExtratoFim;
  // Venda e devolução carregam o pedido: o número leva para a aba Pedidos já
  // filtrada nele (a busca da aba resolve).
  cont.querySelectorAll("[data-est-pedido]").forEach((b) => b.addEventListener("click", () => {
    const busca = $("buscaPedido");
    if (busca) { busca.value = b.dataset.estPedido; busca.dispatchEvent(new Event("input")); }
    estFecharProduto(false);
    const nav = document.querySelector("nav button[data-aba='pedidos']");
    if (nav) nav.click();
  }));
}

async function estCarregarCustos(reset) {
  const cont = $("estCustos");
  const l = estProdLinha;
  if (!l || !cont) return;
  if (reset) { estCustos = []; estCustoFim = false; cont.innerHTML = '<p class="dash-vazio">Carregando…</p>'; $("btnEstCustoMais").hidden = true; }
  let extra = "&comCusto=1";
  const ultimo = estCustos[estCustos.length - 1];
  if (!reset && ultimo) extra += "&antes=" + encodeURIComponent(ultimo.criadoEm) + "&antesId=" + encodeURIComponent(ultimo.id);
  const pedido = l;
  const r = await api("GET", estUrlMovimentos(extra));
  if (!r || estProdLinha !== pedido) return;
  if (!r.ok) {
    cont.innerHTML = '<div class="cli-estado"><div class="cli-estado-tit">Não deu para carregar as entradas</div>' +
      '<p class="sub">A conexão falhou no meio do caminho.</p>' +
      '<div class="cli-estado-acoes"><button type="button" class="secundario" id="btnEstCustoDeNovo">Tentar de novo</button></div></div>';
    $("btnEstCustoDeNovo").addEventListener("click", () => estCarregarCustos(true));
    return;
  }
  const dados = await r.json();
  const novos = Array.isArray(dados.movimentos) ? dados.movimentos : [];
  if (novos.length < 20) estCustoFim = true;
  estCustos = estCustos.concat(novos);
  estRenderCustos();
}

function estRenderCustos() {
  const cont = $("estCustos");
  const l = estProdLinha;
  if (!cont || !l) return;
  if (!estCustos.length) {
    cont.innerHTML = '<p class="dash-vazio">Nenhuma entrada com preço ainda. Ao registrar uma entrada com o preço da embalagem, o custo aparece aqui.</p>';
    $("btnEstCustoMais").hidden = true;
    return;
  }
  const linhas = estCustos.map((m) => {
    const un = m.unidade || l.unidade;
    const q = Number(m.quantidade) || 0;
    const antes = Math.round(((Number(m.saldoDepois) || 0) - q) * 1000) / 1000;
    // Custo anterior só pesou na conta quando havia estoque: com saldo zerado o
    // custo novo é o da entrada, e mostrar o velho sugeriria uma média que não houve.
    const custoAnt = antes > 0 && m.custoAnterior != null ? estMoeda(m.custoAnterior) : "–";
    return '<tr>' +
      estCel("Data", escapar(estQuando(m.criadoEm)), "est-td-data") +
      estCel("Entrou", '<strong>+' + escapar(estQtdTxt(q, un)) + '</strong>', "num est-td-tipo") +
      estCel("Estoque ant.", escapar(estQtdTxt(antes, un)), "num") +
      estCel("Estoque atual", escapar(estQtdTxt(m.saldoDepois, un)), "num") +
      estCel("Total pago", escapar(estMoeda(m.totalPago)), "num") +
      estCel("Custo ant.", escapar(custoAnt), "num") +
      estCel("Custo da entrada", escapar(estMoeda(m.custoUnitario)), "num") +
      estCel("Custo médio", '<strong>' + escapar(estMoeda(m.custoDepois)) + '</strong>', "num") +
    '</tr>';
  });
  cont.innerHTML = estTabela([["Data"], ["Entrou", 1], ["Estoque ant.", 1], ["Estoque atual", 1], ["Total pago", 1], ["Custo ant.", 1], ["Custo da entrada", 1], ["Custo médio", 1]], linhas);
  $("btnEstCustoMais").hidden = estCustoFim;
}

// ---- Relatórios → Estoque: extrato GERAL, todos os produtos juntos --------
// Mesmo padrão de paginação por cursor de estCarregarExtrato (D-07: sem teto de
// dias, só cursor). tiposPadrao() é o default D-01 (4 tipos operacionais);
// T-03.04 liga os chips que alteram relTipos/relPeriodo/relDesde/relAte e chama
// carregarExtratoGeral(true) de novo a cada mudança de filtro.
let relMovs = [];
let relFim = false;
let relTipos = ExtratoEstoque.tiposPadrao();
let relPeriodo = "hoje";
let relDesde = "";
let relAte = "";

async function carregarExtratoGeral(reset) {
  $("relatoriosLock").hidden = true;
  $("relatoriosConteudo").hidden = false;
  const cont = $("relatorios-lista");
  if (reset) {
    relMovs = [];
    relFim = false;
    if (cont) cont.innerHTML = '<p class="dash-vazio">Carregando…</p>';
  }
  const ultimo = relMovs[relMovs.length - 1];
  const qs = ExtratoEstoque.montarQueryString({
    tipos: relTipos, periodo: relPeriodo, desde: relDesde, ate: relAte, limite: 20,
    antes: ultimo ? ultimo.criadoEm : null, antesId: ultimo ? ultimo.id : null,
  });
  const r = await api("GET", "/api/estoque/geral" + (qs ? "?" + qs : ""));
  if (!r) return;                                             // 401 já redirecionou
  if (r.status === 403) {                                     // sem Plano Completo
    $("relatoriosConteudo").hidden = true;
    $("relatoriosLock").hidden = false;
    return;
  }
  if (!r.ok) {
    if (cont) cont.innerHTML =
      '<div class="estado-vazio est-erro">' +
        '<h3>Não deu para carregar o extrato</h3>' +
        '<p class="sub">A conexão falhou no meio do caminho. Verifique a internet e tente de novo.</p>' +
        '<button type="button" class="secundario" id="btnRelTentarDeNovo">Tentar de novo</button>' +
      '</div>';
    const btn = $("btnRelTentarDeNovo");
    if (btn) btn.addEventListener("click", () => carregarExtratoGeral(true));
    return;
  }
  const dados = await r.json();
  const novos = Array.isArray(dados.movimentos) ? dados.movimentos : [];
  if (novos.length < 20) relFim = true;
  relMovs = relMovs.concat(novos);
  renderExtratoGeral();
}

function renderExtratoGeral() {
  const cont = $("relatorios-lista");
  if (!cont) return;
  if (!relMovs.length) {
    cont.innerHTML =
      '<div class="estado-vazio">' +
        '<h3>Nada por aqui ainda</h3>' +
        '<p class="sub">Entrada, perda, contagem e ajuste de estoque aparecem aqui assim que acontecerem.</p>' +
      '</div>';
    $("btnRelMais").hidden = true;
    return;
  }
  cont.innerHTML = relMovs.map((m) => {
    const q = Number(m.quantidade) || 0;
    const sinal = q > 0 ? "mais" : "menos";
    const pedido = m.numero
      ? '<button type="button" class="est-g-pedido" data-est-pedido="' + escapar(String(m.numero)) + '">Pedido ' + escapar(String(m.numero)) + '</button>'
      : "";
    const obs = m.obs ? " · " + escapar(m.obs) : "";
    return (
      '<div class="est-g-mov">' +
        '<div>' +
          '<div class="est-g-mov-tipo">' + escapar(EST_TIPO_ROTULO[m.tipo] || m.tipo) + ' · ' + escapar(m.descricao || "Produto") + pedido + '</div>' +
          '<div class="est-g-mov-quando">' + escapar(estQuando(m.criadoEm)) + obs + '</div>' +
        '</div>' +
        '<div class="est-g-mov-num">' +
          '<div class="est-g-mov-delta ' + sinal + '">' + (q > 0 ? "+" : "-") + escapar(Estoque.formatarQtd(Math.abs(q), m.unidade || "un")) + '</div>' +
          '<div class="est-g-mov-ficou">ficou ' + escapar(Estoque.formatarQtd(m.saldoDepois, m.unidade || "un")) + '</div>' +
        '</div>' +
      '</div>'
    );
  }).join("");
  $("btnRelMais").hidden = relFim;
  cont.querySelectorAll("[data-est-pedido]").forEach((b) => b.addEventListener("click", () => {
    const busca = $("buscaPedido");
    if (busca) { busca.value = b.dataset.estPedido; busca.dispatchEvent(new Event("input")); }
    const nav = document.querySelector("nav button[data-aba='pedidos']");
    if (nav) nav.click();
  }));
}

// ---- Modal de lançamento ----
// Um modal para os cinco gestos: entrada (com embalagem e preço), perda,
// contagem, primeira contagem ("Começar a controlar") e mínimo.
function estAbrirModal(tipo, origem) {
  const l = estProdLinha;
  const t = EST_LANC_TEXTO[tipo];
  if (!l || !t) return;
  estLancTipo = tipo;
  estModalFocoVolta = origem || document.activeElement;
  const un = l.unidade === "kg" ? "kg" : "un";
  const nome = l.pai ? l.pai + " · " + (l.nome || "") : (l.nome || "Produto");
  $("estModalTitulo").textContent = t.titulo;
  $("estModalSub").textContent = nome + (l.controlado ? " · saldo atual " + estQtdTxt(l.quantidade, un) : " · sem controle");
  $("btnEstLancConfirmar").textContent = t.botao;
  $("estModalErro").textContent = "";

  const ehEntrada = tipo === "entrada";
  $("estEntradaCampos").hidden = !ehEntrada;
  $("estSimplesCampos").hidden = ehEntrada;
  if (ehEntrada) {
    $("estEntQtd").value = "1";
    $("estEntEmb").value = "1";
    $("estEntPreco").value = "";
    $("estEntEmbLabel").textContent = un === "kg" ? "Kg na embalagem" : "Unidades na embalagem";
    $("estEntEmbNota").textContent = un === "kg" ? "Peso de cada embalagem, ex.: 5 ou 2,5" : "Avulso: deixe 1";
    $("estEntEmb").inputMode = un === "kg" ? "decimal" : "numeric";
    $("estEntCustoRot").textContent = un === "kg" ? "Custo por kg" : "Custo por unidade";
  } else {
    $("estLancLabel").textContent = t.label;
    $("estLancNota").textContent = t.nota || "";
    $("estLancQtd").value = tipo === "minimo" && l.minimo > 0 ? Estoque.formatarQtd(l.minimo, un) : "";
    $("estLancQtd").inputMode = un === "kg" ? "decimal" : "numeric";
    $("estLancObs").value = "";
    $("estLancObs").placeholder = t.dica || "";
    $("estLancMin").value = "";
    $("estLancMinWrap").hidden = tipo !== "controlar";
    $("estLancObsWrap").hidden = tipo === "minimo";
  }
  $("estModalOverlay").style.display = "flex";
  estAtualizarConferencia();
  const foco = ehEntrada ? $("estEntQtd") : $("estLancQtd");
  try { foco.focus(); foco.select(); } catch (_) {}
}

function estFecharModal(devolverFoco) {
  const ov = $("estModalOverlay");
  if (!ov || ov.style.display !== "flex") return;
  ov.style.display = "none";
  estLancTipo = null;
  const volta = estModalFocoVolta;
  estModalFocoVolta = null;
  if (devolverFoco === false) return;
  if (volta && document.contains(volta) && !volta.closest("[hidden]")) { try { volta.focus(); } catch (_) {} }
  else if (!$("estProduto").hidden) { try { $("estPagTitulo").focus(); } catch (_) {} }
}

// Lê um número digitado com vírgula. Vazio ou lixo = NaN.
function estNumero(id) {
  const bruto = String($(id).value || "").trim().replace(/\./g, "").replace(",", ".");
  if (bruto === "") return NaN;
  const n = Number(bruto);
  return Number.isFinite(n) ? n : NaN;
}

// Os números da entrada, na mesma regra que o servidor aplica (Estoque.calcularEntrada).
function estDadosEntrada() {
  const l = estProdLinha;
  const qtd = estNumero("estEntQtd");
  const emb = estNumero("estEntEmb");
  return {
    qtd, emb,
    calc: Estoque.calcularEntrada({
      unidade: l.unidade, saldoAnterior: l.controlado ? l.quantidade : 0, custoAnterior: l.custo,
      quantidade: Number.isFinite(qtd) ? qtd : 0, porEmbalagem: Number.isFinite(emb) ? emb : 0,
      precoEmbalagem: Dinheiro.valor("estEntPreco"),
    }),
  };
}

// Conferência ANTES de gravar: estoque e custo, antes e depois, e a conta
// explicada. Sem ela entrada e perda eram digitadas no escuro.
function estAtualizarConferencia() {
  const l = estProdLinha;
  const box = $("estConferencia");
  if (!l || !estLancTipo || estLancTipo === "minimo") { box.hidden = true; return; }
  const un = l.unidade === "kg" ? "kg" : "un";
  const q = (n) => estQtdTxt(n, un);
  const tinha = l.controlado ? l.quantidade : 0;
  const mostrarCusto = (sim) => box.querySelectorAll(".est-conf-custo").forEach((e) => { e.hidden = !sim; });

  if (estLancTipo === "entrada") {
    const { calc } = estDadosEntrada();
    $("estEntCustoUn").textContent = calc.custoEntrada != null ? estMoeda(calc.custoEntrada) : "–";
    $("estConfSaldoAntes").textContent = q(tinha);
    $("estConfSaldoDepois").textContent = q(tinha + calc.entram);
    mostrarCusto(true);
    $("estConfCustoAntes").textContent = tinha > 0 && l.custo != null ? estMoeda(l.custo) : "–";
    $("estConfCustoDepois").textContent = calc.custoDepois != null ? estMoeda(calc.custoDepois) : "–";
    $("estConfTotais").hidden = false;
    $("estConfEntram").textContent = q(calc.entram);
    $("estConfTotal").textContent = calc.totalPago != null ? estMoeda(calc.totalPago) : "Sem preço";
    $("estConfCustoEntrada").textContent = calc.custoEntrada != null ? estMoeda(calc.custoEntrada) : "–";
    let regra;
    if (calc.regra === "sem-preco") regra = "Sem preço: o estoque soma e o custo continua o mesmo.";
    else if (calc.regra === "media") regra = "Custo médio: " + q(tinha) + " a " + estMoeda(l.custo) + " + " + q(calc.entram) + " a " + estMoeda(calc.custoEntrada) + ", dividido por " + q(tinha + calc.entram) + ".";
    else if (calc.regra === "zerado") regra = "Estoque zerado: o custo passa a ser o desta entrada.";
    else regra = "Ainda não havia custo registrado: o custo passa a ser o desta entrada.";
    $("estConfRegra").textContent = regra;
    box.hidden = false;
    return;
  }

  mostrarCusto(false);
  $("estConfTotais").hidden = true;
  const valor = estNumero("estLancQtd");
  if (!Number.isFinite(valor)) { box.hidden = true; return; }
  let depois, texto;
  if (estLancTipo === "controlar") {
    depois = valor;
    texto = "O saldo vai começar em " + q(valor) + ".";
  } else if (estLancTipo === "perda") {
    // O servidor trava o saldo em zero e registra o que foi de fato aplicado.
    depois = Math.max(0, tinha - valor);
    texto = valor > tinha ? "Você está perdendo mais do que tem. O saldo trava em " + q(0) + "." : "Subtrai " + q(valor) + " do saldo.";
  } else {
    depois = valor;
    const delta = Math.round((valor - tinha) * 1000) / 1000;
    texto = delta === 0 ? "O sistema também tinha " + q(valor) + ". Nada muda."
      : "Vai registrar " + (delta > 0 ? "mais " : "menos ") + q(Math.abs(delta)) + ".";
  }
  $("estConfSaldoAntes").textContent = l.controlado ? q(tinha) : "Sem controle";
  $("estConfSaldoDepois").textContent = q(depois);
  $("estConfRegra").textContent = texto;
  box.hidden = false;
}

async function estEnviarLancamento(e) {
  e.preventDefault();
  const l = estProdLinha;
  const tipo = estLancTipo;
  if (!l || !tipo) return;
  const erro = (msg, campo) => {
    $("estModalErro").textContent = msg;
    if (campo) { try { $(campo).focus(); } catch (_) {} }
  };
  $("estModalErro").textContent = "";
  const un = l.unidade === "kg" ? "kg" : "un";
  let corpo;

  if (tipo === "entrada") {
    const { qtd, emb, calc } = estDadosEntrada();
    if (!Number.isFinite(qtd) || qtd <= 0 || !Number.isInteger(qtd)) return erro("Informe quantas embalagens chegaram, em número inteiro.", "estEntQtd");
    if (!Number.isFinite(emb) || emb <= 0 || (un === "un" && !Number.isInteger(emb))) {
      return erro(un === "kg" ? "Informe o peso de cada embalagem." : "Informe quantas unidades vêm na embalagem, em número inteiro.", "estEntEmb");
    }
    if (!(calc.entram > 0)) return erro("A quantidade que entra no estoque precisa ser maior que zero.", "estEntEmb");
    corpo = { itemId: l.itemId, variacaoId: l.variacaoId, tipo: "entrada", quantidade: qtd, porEmbalagem: emb, precoEmbalagem: Dinheiro.valor("estEntPreco") };
  } else {
    const valor = estNumero("estLancQtd");
    if (!Number.isFinite(valor) || valor < 0 || (tipo === "perda" && valor <= 0)) return erro("Informe uma quantidade válida.", "estLancQtd");
    if (un === "un" && !Number.isInteger(valor)) return erro("Este produto é vendido por unidade: use um número inteiro.", "estLancQtd");
    if (tipo === "minimo") return estSalvarMinimo(valor);
    const contagem = tipo === "contagem" || tipo === "controlar";
    corpo = {
      itemId: l.itemId, variacaoId: l.variacaoId,
      tipo: contagem ? "contagem" : tipo,
      obs: $("estLancObs").value || (tipo === "controlar" ? "Controle ativado" : ""),
    };
    if (contagem) corpo.contado = valor; else corpo.quantidade = valor;
  }

  const btn = $("btnEstLancConfirmar");
  btn.disabled = true;
  let r;
  try { r = await api("POST", "/api/estoque/movimentos", corpo); }
  catch (_) { btn.disabled = false; return erro("Sem conexão. Nada foi registrado; tente de novo."); }
  btn.disabled = false;
  if (!r) return;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) return erro(dados.erro || "Não foi possível registrar.");

  // "Começar a controlar" pode trazer o mínimo junto: é o mesmo gesto para o dono.
  const min = estNumero("estLancMin");
  if (tipo === "controlar" && Number.isFinite(min) && min >= 0) {
    const rm = await api("POST", "/api/estoque/minimo", { itemId: l.itemId, variacaoId: l.variacaoId, minimo: min });
    if (rm && rm.ok) l.minimo = min;
  }
  if (dados.custo !== undefined) l.custo = dados.custo;
  estAplicarSaldoNovo(dados.quantidade);
  estFecharModal();
  const saldoTxt = l.quantidade != null ? " Saldo: " + estQtdTxt(l.quantidade, un) + "." : "";
  toast(estLancTipoMensagem(tipo) + saldoTxt);
  estMostrarAba(estAba);
}

function estLancTipoMensagem(tipo) {
  if (tipo === "entrada") return "Entrada registrada.";
  if (tipo === "perda") return "Perda registrada.";
  if (tipo === "controlar") return "Controle ligado.";
  return "Contagem registrada.";
}

async function estSalvarMinimo(min) {
  const l = estProdLinha;
  const btn = $("btnEstLancConfirmar");
  btn.disabled = true;
  let r;
  try { r = await api("POST", "/api/estoque/minimo", { itemId: l.itemId, variacaoId: l.variacaoId, minimo: min }); }
  catch (_) { btn.disabled = false; $("estModalErro").textContent = "Sem conexão. O mínimo não foi salvo."; return; }
  btn.disabled = false;
  if (!r) return;
  if (!r.ok) { const d = await r.json().catch(() => ({})); $("estModalErro").textContent = d.erro || "Não foi possível salvar o mínimo."; return; }
  l.minimo = min;
  l.baixo = l.quantidade > 0 && min > 0 && l.quantidade <= min;
  estRecalcularContadores();
  estPintarProduto();
  renderEstoque();
  estFecharModal();
  toast("Mínimo salvo.");
}

// Depois de gravar, o saldo novo volta do servidor: atualiza a linha da lista,
// os contadores e a página sem recarregar a tela inteira.
function estAplicarSaldoNovo(quantidade) {
  const l = estProdLinha;
  if (!l || quantidade == null) return;
  l.quantidade = Number(quantidade);
  l.controlado = true;
  l.esgotado = l.quantidade === 0;
  l.baixo = l.quantidade > 0 && l.minimo > 0 && l.quantidade <= l.minimo;
  estRecalcularContadores();
  estPintarProduto();
  renderEstoque();
}

// Espelho do estAplicarSaldoNovo para o caminho contrário: o produto deixou de ser
// controlado, então sai dos contadores, perde o selo e a página volta a oferecer
// só "Começar a controlar".
function estAplicarSemControle() {
  const l = estProdLinha;
  if (!l) return;
  l.controlado = false;
  l.quantidade = null;
  l.esgotado = false;
  l.baixo = false;
  l.minimo = 0;
  estRecalcularContadores();
  estPintarProduto();
  renderEstoque();
}

// Desliga o controle do produto. O saldo é descartado, então a confirmação diz o
// número que vai embora: quem clicou por engano precisa ver o que está perdendo.
async function estDesligarControle() {
  const l = estProdLinha;
  if (!l || !l.controlado) return;
  const saldo = Estoque.formatarQtd(l.quantidade, l.unidade) + " " + l.unidade;
  const ok = await confirmar(
    "Parar de controlar?",
    "O saldo de " + saldo + " será descartado e " + (l.nome || "o produto") +
      " volta a ser vendido sem limite de quantidade. A movimentação já registrada continua no histórico.",
    "Parar de controlar"
  );
  if (!ok) return;
  const btn = $("btnEstDesligar");
  btn.disabled = true;
  let r;
  try {
    r = await api("POST", "/api/estoque/controle", { itemId: l.itemId, variacaoId: l.variacaoId, ativo: false });
  } catch (_) {
    btn.disabled = false;
    toast("Sem conexão. O controle continua ligado.", "erro");
    return;
  }
  btn.disabled = false;
  if (!r) return;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) { toast(dados.erro || "Não foi possível desligar o controle.", "erro"); return; }
  estAplicarSemControle();
  toast("Controle desligado. O produto voltou a ser ilimitado.");
}

function estRecalcularContadores() {
  const ctrl = estoqueLinhas.filter((l) => l.controlado);
  $("estContControlados").textContent = String(ctrl.length);
  $("estContEsgotados").textContent = String(ctrl.filter((l) => l.esgotado).length);
  $("estContBaixos").textContent = String(ctrl.filter((l) => l.baixo).length);
}

if ($("estVoltar")) $("estVoltar").addEventListener("click", () => estFecharProduto());
if ($("estModalFechar")) $("estModalFechar").addEventListener("click", () => estFecharModal());
if ($("btnEstLancCancelar")) $("btnEstLancCancelar").addEventListener("click", () => estFecharModal());
if ($("estModalOverlay")) $("estModalOverlay").addEventListener("click", (e) => { if (e.target === $("estModalOverlay")) estFecharModal(); });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || $("estModalOverlay").style.display !== "flex") return;
  e.preventDefault();
  estFecharModal();
});
if ($("formEstLanc")) $("formEstLanc").addEventListener("submit", estEnviarLancamento);
["estLancQtd", "estEntQtd", "estEntEmb", "estEntPreco"].forEach((id) => {
  if ($(id)) $(id).addEventListener("input", estAtualizarConferencia);
});
if ($("estEntPreco")) Dinheiro.mascarar("estEntPreco");
if ($("btnEstMais")) $("btnEstMais").addEventListener("click", () => estCarregarExtrato(false));
if ($("btnEstCustoMais")) $("btnEstCustoMais").addEventListener("click", () => estCarregarCustos(false));
if ($("btnEstDesligar")) $("btnEstDesligar").addEventListener("click", estDesligarControle);
document.querySelectorAll("[data-est-aba]").forEach((b) => {
  b.addEventListener("click", () => { if (estAba !== b.dataset.estAba) estMostrarAba(b.dataset.estAba); });
  // Setas trocam de aba, como o padrão de tablist do WAI-ARIA.
  b.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const outra = estAba === "mov" ? "custo" : "mov";
    estMostrarAba(outra);
    const alvo = document.querySelector('[data-est-aba="' + outra + '"]');
    if (alvo) alvo.focus();
  });
});
if ($("estPagFiltros")) $("estPagFiltros").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-est-tipo]");
  if (!chip || chip.dataset.estTipo === estTipoFiltro) return;
  estMarcarFiltroTipo(chip.dataset.estTipo);
  estCarregarExtrato(true);
});

if ($("estBusca")) $("estBusca").addEventListener("input", (e) => {
  estTermoBusca = e.target.value || "";
  renderEstoque();
});

// Os chips e os três contadores mexem no MESMO filtro: clicar em "Esgotados" no
// card de cima é o mesmo que clicar no chip.
function estAplicarFiltro(filtro) {
  estFiltro = filtro;
  document.querySelectorAll("#estFiltros .filtro-chip").forEach((c) => {
    c.classList.toggle("ativo", c.dataset.estFiltro === filtro);
  });
  document.querySelectorAll("[data-est-contador]").forEach((m) => {
    m.setAttribute("aria-pressed", m.dataset.estContador === filtro ? "true" : "false");
  });
  renderEstoque();
}

if ($("estFiltros")) $("estFiltros").addEventListener("click", (e) => {
  const chip = e.target.closest(".filtro-chip");
  if (chip) estAplicarFiltro(chip.dataset.estFiltro);
});

document.querySelectorAll("[data-est-contador]").forEach((card) => {
  card.addEventListener("click", () => estAplicarFiltro(card.dataset.estContador));
});

if ($("btnVerPlanosEstoque")) $("btnVerPlanosEstoque").addEventListener("click", () => {
  const b = document.querySelector("nav button[data-aba='assinatura']");
  if (b) b.click();
});

if ($("btnVerPlanosRelatorios")) $("btnVerPlanosRelatorios").addEventListener("click", () => {
  const b = document.querySelector("nav button[data-aba='assinatura']");
  if (b) b.click();
});
if ($("btnRelMais")) $("btnRelMais").addEventListener("click", () => carregarExtratoGeral(false));

// Chips de tipo: multi-seleção, cada clique alterna dentro/fora de relTipos
// (ExtratoEstoque.alternarTipo) e recarrega do zero — sem misturar páginas de
// filtros diferentes (o reset limpa o cursor antes de pedir de novo).
if ($("relTipoFiltros")) $("relTipoFiltros").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-rel-tipo]");
  if (!chip) return;
  relTipos = ExtratoEstoque.alternarTipo(relTipos, chip.dataset.relTipo);
  document.querySelectorAll("#relTipoFiltros [data-rel-tipo]").forEach((c) => {
    const ativo = relTipos.includes(c.dataset.relTipo);
    c.classList.toggle("ativo", ativo);
    c.setAttribute("aria-pressed", ativo ? "true" : "false");
  });
  carregarExtratoGeral(true);
});

// Chips de período: seleção única (preset substitui preset). "Personalizado"
// só recarrega quando desde/até forem preenchidos (evita pedir sem filtro).
function relAplicarPeriodo(periodo) {
  relPeriodo = periodo;
  document.querySelectorAll("#relPeriodoFiltros [data-rel-periodo]").forEach((c) => {
    c.classList.toggle("ativo", c.dataset.relPeriodo === periodo);
  });
  $("relPeriodoCustom").hidden = periodo !== "customizado";
  if (periodo !== "customizado") carregarExtratoGeral(true);
}
if ($("relPeriodoFiltros")) $("relPeriodoFiltros").addEventListener("click", (e) => {
  const chip = e.target.closest("[data-rel-periodo]");
  if (chip) relAplicarPeriodo(chip.dataset.relPeriodo);
});
if ($("relDesde")) $("relDesde").addEventListener("change", () => {
  relDesde = $("relDesde").value;
  if (relPeriodo === "customizado" && relDesde && relAte) carregarExtratoGeral(true);
});
if ($("relAte")) $("relAte").addEventListener("change", () => {
  relAte = $("relAte").value;
  if (relPeriodo === "customizado" && relDesde && relAte) carregarExtratoGeral(true);
});

// Só os botões de aba (com data-aba) trocam de tela; os de grupo têm handler próprio.
document.querySelectorAll("nav button[data-aba]").forEach((btn) => {
  btn.addEventListener("click", () => {
    // Saindo da aba Pedidos → some o destaque "NOVO" (cliente já viu os pedidos).
    const saindoDePedidos = $("aba-pedidos").classList.contains("ativa") && btn.dataset.aba !== "pedidos";
    if (saindoDePedidos) pedidosNovosDestaque.clear();

    document.querySelectorAll("nav button").forEach((b) => { b.classList.remove("ativo"); b.removeAttribute("aria-current"); });
    document.querySelectorAll(".aba").forEach((a) => a.classList.remove("ativa"));
    const aj = $("btnAjuda");
    if (aj) aj.classList.remove("ativo");
    // Marca ativo em TODOS os botões da mesma tela (sidebar + barra inferior mobile).
    document.querySelectorAll('nav button[data-aba="' + btn.dataset.aba + '"]').forEach((b) => { b.classList.add("ativo"); b.setAttribute("aria-current", "page"); });
    abrirGrupoDaAba(btn);
    fecharDrawer();                                                // navegou → fecha a gaveta (no-op se fechada)
    $("aba-" + btn.dataset.aba).classList.add("ativa");
    if (btn.dataset.aba === "dashboard") carregarDashboard();
    if (btn.dataset.aba === "pedidos") { carregarPedidos(); marcarPedidosVistos(); }
    if (btn.dataset.aba === "assinatura") carregarAssinatura();
    if (btn.dataset.aba === "caixa") carregarCaixa();
    if (btn.dataset.aba === "receber") window.ContasReceber?.carregar();
    if (btn.dataset.aba === "pdv") carregarPdv();
    if (btn.dataset.aba === "mesas") carregarMesas();
    if (btn.dataset.aba === "categorias") carregarCategorias();
    if (btn.dataset.aba === "complementos") carregarComplementos();
    if (btn.dataset.aba === "estoque") carregarEstoque();
    if (btn.dataset.aba === "relatorios") carregarExtratoGeral(true);
    try { localStorage.setItem("ultimaAba", btn.dataset.aba); } catch (_) {}
  });
});

// --- Gaveta mobile (drawer) ---------------------------------------------
// No mobile o sidebar vira gaveta off-canvas; a barra inferior tem o botão Menu.
const drawerEl = document.querySelector(".sidebar");
const drawerBackdrop = $("drawerBackdrop");
const drawerBtnMenu = $("btnMenuMobile");
const drawerConteudo = document.querySelector(".conteudo");
const drawerBarra = document.querySelector(".mobile-bar");
function abrirDrawer() {
  if (!drawerEl) return;
  drawerEl.classList.add("aberta");
  if (drawerBackdrop) drawerBackdrop.hidden = false;
  if (drawerBtnMenu) drawerBtnMenu.setAttribute("aria-expanded", "true");
  if (drawerConteudo) drawerConteudo.inert = true;                // prende o foco na gaveta
  if (drawerBarra) drawerBarra.inert = true;
  const alvo = $("btnFecharDrawer") || drawerEl.querySelector("nav button");
  if (alvo) alvo.focus();
}
function fecharDrawer() {
  if (!drawerEl || !drawerEl.classList.contains("aberta")) return;
  drawerEl.classList.remove("aberta");
  if (drawerBackdrop) drawerBackdrop.hidden = true;
  if (drawerConteudo) drawerConteudo.inert = false;
  if (drawerBarra) drawerBarra.inert = false;
  if (drawerBtnMenu) { drawerBtnMenu.setAttribute("aria-expanded", "false"); drawerBtnMenu.focus(); }
}
if (drawerBtnMenu) drawerBtnMenu.addEventListener("click", abrirDrawer);
if (drawerBackdrop) drawerBackdrop.addEventListener("click", fecharDrawer);
const drawerBtnFechar = $("btnFecharDrawer");
if (drawerBtnFechar) drawerBtnFechar.addEventListener("click", fecharDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharDrawer(); });

// Central de Ajuda (FAQ): botão no rodapé da sidebar + atalho no topo (mobile).
function abrirAjuda() {
  document.querySelectorAll("nav button").forEach((b) => { b.classList.remove("ativo"); b.removeAttribute("aria-current"); });
  document.querySelectorAll(".aba").forEach((a) => a.classList.remove("ativa"));
  const aj = $("btnAjuda");
  if (aj) aj.classList.add("ativo");
  $("aba-ajuda").classList.add("ativa");
  fecharDrawer();                                                // Ajuda fica na gaveta no mobile → fecha ao abrir
  window.scrollTo(0, 0);
}
document.querySelectorAll(".abre-ajuda").forEach((b) => b.addEventListener("click", abrirAjuda));

// ============================================================
// NOTIFICAÇÃO DE PEDIDO NOVO (polling 15s + som + badge + modal)
// ============================================================
let CHAVE_PEDIDO_VISTO = "pedidoVisto:";                         // completada com o slug no boot
let pedidoUltimoNumero = null;                                   // último nº conhecido (servidor)
let pedidoVistoNumero = 0;                                       // nº já visto pelo usuário (lido no boot)
const pedidosNovosDestaque = new Set();                          // nºs a marcar "NOVO" na lista
let novoPedidoNumeroAtual = null;

// Som — respeita o toggle; navegadores bloqueiam autoplay até a 1ª interação,
// então destravamos o áudio no primeiro clique/tecla.
let somHabilitado = localStorage.getItem("somPedido") !== "off"; // default ligado
let audioPedido = null, audioDestravado = false;
try {
  audioPedido = new Audio("/assets/notificacao-pedido.mp3");
  audioPedido.preload = "auto";
} catch (_) { /* sem áudio: badge/modal seguem funcionando */ }

function destravarAudio() {
  if (audioDestravado || !audioPedido) return;
  audioPedido.play().then(() => {
    audioPedido.pause(); audioPedido.currentTime = 0; audioDestravado = true;
  }).catch(() => { /* navegador ainda bloqueou — tenta de novo na próxima interação */ });
}
document.addEventListener("click", destravarAudio);
document.addEventListener("keydown", destravarAudio);

function tocarSomPedido() {
  if (!somHabilitado || !audioPedido) return;
  try { audioPedido.currentTime = 0; audioPedido.play().catch(() => {}); } catch (_) {}
}

// Ícones Lucide (sino ligado/desligado) usados no botão e na pill de som.
const ICON_SINO = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
const ICON_SINO_OFF = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function atualizarBotaoSom() {
  const b = $("btnSomPedido");
  if (!b) return;
  b.innerHTML = somHabilitado ? ICON_SINO : ICON_SINO_OFF;
  b.title = somHabilitado ? "Som de novo pedido: ligado" : "Som de novo pedido: desligado";
  b.setAttribute("aria-pressed", String(somHabilitado));
}
if ($("btnSomPedido")) {
  atualizarBotaoSom();
  $("btnSomPedido").addEventListener("click", () => {
    somHabilitado = !somHabilitado;
    localStorage.setItem("somPedido", somHabilitado ? "on" : "off");
    atualizarBotaoSom();
    if (somHabilitado) tocarSomPedido(); // feedback ao religar
  });
}

function atualizarBadgePedidos() {
  const novos = pedidoUltimoNumero == null ? 0 : Math.max(0, pedidoUltimoNumero - pedidoVistoNumero);
  ["badge-pedidos", "badge-pedidos-mob"].forEach((id) => {   // sidebar + barra inferior mobile
    const badge = $(id);
    if (!badge) return;
    badge.textContent = novos > 9 ? "9+" : String(novos);
    badge.hidden = novos === 0;
  });
}

// Marca tudo como visto (zera o badge da sidebar). Chamado ao abrir a aba Pedidos.
function marcarPedidosVistos() {
  if (pedidoUltimoNumero != null) {
    pedidoVistoNumero = pedidoUltimoNumero;
    localStorage.setItem(CHAVE_PEDIDO_VISTO, String(pedidoVistoNumero));
  }
  atualizarBadgePedidos();
}

// Modal rico de "novo pedido" (cliente, nº, itens e total). Não empilha.
function extrasItemNP(i) { return (i.opcionais || []).reduce((s, o) => s + (o.preco || 0) * (o.qtd || 1), 0); }

function abrirNovoPedido(d) {
  const overlay = $("novo-pedido-overlay");
  if (!overlay || overlay.style.display === "flex") return; // já aberto → não empilha
  novoPedidoNumeroAtual = d.numero;
  $("np-cliente").textContent = d.cliente || "Cliente";
  $("np-numero").textContent = "#" + d.numero;
  const pill = $("np-som-pill");
  pill.innerHTML = (somHabilitado ? ICON_SINO : ICON_SINO_OFF) + " " + (somHabilitado ? "Som de alerta ativo" : "Som desligado");
  pill.classList.toggle("off", !somHabilitado);
  const itens = Array.isArray(d.itens) ? d.itens : [];
  $("np-itens").innerHTML = itens.length
    ? itens.map((i) => {
        const sub = ((i.preco || 0) + extrasItemNP(i)) * (i.qtd || 1);
        return `<div class="np-item">
          <span class="np-item-qtd">${escapar(String(i.qtd || 1))}×</span>
          <span class="np-item-nome">${escapar(i.nome || "")}</span>
          <span class="np-item-preco">R$ ${moedaBR(sub)}</span>
        </div>`;
      }).join("")
    : `<div class="np-item np-item-vazio">Não deu pra montar a lista aqui. Abra o pedido na aba Pedidos para ver os itens.</div>`;
  $("np-total").textContent = "R$ " + moedaBR(d.total || 0);
  const btnNpImp = $("np-imprimir");
  if (btnNpImp) { btnNpImp.hidden = false; marcarImprBloqueado(btnNpImp, planoAtual !== "completo"); }
  overlay.style.display = "flex";
}

function fecharNovoPedido() {
  const overlay = $("novo-pedido-overlay");
  if (overlay) overlay.style.display = "none";
}

async function visualizarNovoPedido() {
  fecharNovoPedido();
  const btn = document.querySelector("nav button[data-aba='pedidos']");
  if (btn) btn.click();                 // troca pra aba Pedidos (carrega lista + marca visto + NOVO)
  await carregarPedidos();
  const p = pedidosCache.find((x) => x.numero === novoPedidoNumeroAtual);
  if (p) abrirModalPedido(p);
}

if ($("np-fechar")) $("np-fechar").addEventListener("click", fecharNovoPedido);
if ($("np-visualizar")) $("np-visualizar").addEventListener("click", visualizarNovoPedido);
// Reimprimir pelo agente: abre o mini-modal p/ o operador escolher a via (evita
// gastar papel reimprimindo as duas sempre). Ao escolher, chama enviaReimpressao.
function reimprimirPedido(id) {
  if (!id) return;
  abrirReimprimirEscolha(id);
}
async function enviaReimpressao(id, via) {
  const r = await api("POST", "/api/pedidos/" + id + "/reimprimir", { via });
  if (r && r.ok) toast("Enviado para impressão.");
  else { const d = r ? await r.json().catch(() => ({})) : {}; toast(d.erro || "Não foi possível reimprimir. Confira se o agente de impressão está aberto.", "erro"); }
}
const ICO_REIMP = {
  cozinha: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2v6h6"/><path d="M4 22V4a2 2 0 0 1 2-2h8l6 6v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
  cupom: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/></svg>',
  ambas: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>',
};
function abrirReimprimirEscolha(id) {
  const X = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  $("reimprimirCaixa").innerHTML =
    '<button type="button" class="pdv-modal-x" id="reimprimirFechar" aria-label="Fechar">' + X + "</button>" +
    '<h3 class="pdv-modal-titulo">O que reimprimir?</h3>' +
    '<div class="pdv-modal-corpo">' +
      '<p class="sub" style="margin:0 0 12px">Escolha a via para não gastar papel à toa.</p>' +
      '<div class="reimp-opcoes">' +
        '<button type="button" class="reimp-op" data-via="cozinha">' + ICO_REIMP.cozinha + "<span>Comanda (cozinha)</span></button>" +
        '<button type="button" class="reimp-op" data-via="cupom">' + ICO_REIMP.cupom + "<span>Cupom (cliente)</span></button>" +
        '<button type="button" class="reimp-op" data-via="ambas">' + ICO_REIMP.ambas + "<span>Ambas</span></button>" +
      "</div>" +
    "</div>";
  $("reimprimirOverlay").hidden = false;
  const fechar = () => { $("reimprimirOverlay").hidden = true; };
  $("reimprimirFechar").addEventListener("click", fechar);
  $("reimprimirBg").addEventListener("click", fechar);
  $("reimprimirCaixa").querySelectorAll("[data-via]").forEach((b) => b.addEventListener("click", () => {
    fechar();
    enviaReimpressao(id, b.dataset.via);
  }));
}
if ($("np-imprimir")) {
  $("np-imprimir").addEventListener("click", async () => {
    if (planoAtual !== "completo") { abrirUpsell("impressao"); return; }
    await carregarPedidos();
    const p = pedidosCache.find((x) => x.numero === novoPedidoNumeroAtual);
    if (p) reimprimirPedido(p.id);
  });
}

async function checarPedidoNovo() {
  if (document.hidden) return; // aba em segundo plano → não faz poll (economia de rede/DB)
  const r = await api("GET", "/api/pedidos/ultimo");
  if (!r) return;
  const d = await r.json().catch(() => null);
  const numero = d && d.numero ? Number(d.numero) : 0;

  // 1ª checagem: estabelece a base sem alertar pedidos que já existiam.
  if (pedidoUltimoNumero == null) {
    pedidoUltimoNumero = numero;
    if (pedidoVistoNumero === 0 || pedidoVistoNumero > numero) pedidoVistoNumero = numero;
    if ($("aba-pedidos").classList.contains("ativa")) marcarPedidosVistos(); // já está na aba
    atualizarBadgePedidos();
    return;
  }

  if (numero > pedidoUltimoNumero) {
    for (let n = pedidoUltimoNumero + 1; n <= numero; n++) pedidosNovosDestaque.add(n);
    pedidoUltimoNumero = numero;
    tocarSomPedido();
    if ($("aba-pedidos").classList.contains("ativa")) {
      carregarPedidos();        // atualiza a lista (linhas novas ganham "NOVO")
      marcarPedidosVistos();    // estando na aba, o badge da sidebar fica zerado
    } else {
      // Detalhe (cliente/itens/total) buscado só AGORA, quando há pedido novo (o poll
      // de 6s trafega só o número). Modal rico só fora da aba Pedidos.
      const rf = await api("GET", "/api/pedidos/ultimo?full=1");
      const df = (rf && rf.ok) ? await rf.json().catch(() => null) : null;
      abrirNovoPedido(df || { numero });
    }
    atualizarBadgePedidos();
  }
}
// O poll de notificação começa em inicial() (depois do boot da sessão).

// Chip de teste grátis no header → abre a aba Assinatura.
const _headerTrial = $("headerTrial");
if (_headerTrial) _headerTrial.addEventListener("click", () => {
  const btn = document.querySelector("nav button[data-aba='assinatura']");
  if (btn) btn.click();
});

// Um único handler de logout, reaproveitado pelos botões Sair (sidebar + header mobile).
async function sair() {
  try { await api("POST", "/api/logout"); } catch (e) { /* ignora */ }
  sessionStorage.clear();
  location.href = "login.html";
}
document.querySelectorAll(".btn-sair").forEach((b) => b.addEventListener("click", sair));

// ============================================================
// ASSINATURA (Stripe) — status, gate e ações de checkout/portal
// ============================================================
let assinaturaAtual = null;
let planoAtual = "essencial"; // plano do tenant (essencial|completo) — gating de features no painel
let pedidoModalAtual = null; // pedido aberto no modal de detalhe (p/ impressão)
// Nome e valor de cada plano vêm de public/planos.js, a mesma fonte que o servidor
// usa para cobrar. Antes havia uma cópia dos valores escrita aqui, e era ela que
// montava a confirmação da troca de plano: um reajuste faria o card mostrar o preço
// novo e a tela que pede a autorização da cobrança, o antigo.
const planoInfo = Planos.infoDoPlano;
const precoPlano = Planos.precoPlano;

// Preço do upsell ("a partir de R$ X/mês"): mesmo módulo, senão o card de venda
// do Completo seria mais um lugar anunciando o valor antigo depois de um reajuste.
(function () {
  const el = $("upsellPreco");
  if (el) el.textContent = precoPlano(planoInfo("completo").valorMes);
})();

// Upgrade/downgrade de plano (assinatura viva). Confirma, troca no Stripe (proration)
// e recarrega o plano (gating) + a aba Assinatura.
async function trocarPlanoAcao(novoPlano) {
  const info = planoInfo(novoPlano);
  const ehUpgrade = novoPlano === "completo";
  const recursos = Planos.RECURSOS_COMPLETO;
  // Modal do painel, não `window.confirm`: era a única confirmação que ainda saía
  // como caixa crua do navegador, justamente numa ação que gera cobrança na hora.
  const msg = ehUpgrade
    ? `A diferença é cobrada proporcionalmente pelo Stripe. O plano inclui ${recursos}. ${Planos.impactoContasReceber(novoPlano)}`
    : `O ajuste é proporcional. ${Planos.impactoContasReceber(novoPlano)} O cadastro de clientes continua disponível. Os demais recursos do Completo ficam desativados.`;
  // Rebaixar com frete por raio/bairro: avisa o que passa a ser cobrado e, se a
  // taxa fixa estiver zerada, pede o valor antes de confirmar (feature 001; o
  // servidor confere de novo e responde 409 sem ela).
  const frete = ehUpgrade ? null : await freteParaRebaixar();
  const pedeTaxa = !!(frete && frete.precisaTaxa);
  if (frete) prepararAvisoFrete(frete);
  const promessa = confirmar(
    `Mudar para o ${info.nome} (${precoPlano(info.valorMes)}/mês)?`,
    msg,
    ehUpgrade ? "Fazer upgrade" : "Mudar de plano"
  );
  if (pedeTaxa) $("modal-frete-taxa").focus();
  const ok = await promessa;
  const taxaFixa = pedeTaxa ? Dinheiro.valor("modal-frete-taxa") : undefined;
  limparAvisoFrete();
  if (!ok) return;
  const corpo = { plano: novoPlano };
  if (pedeTaxa) corpo.taxaFixa = taxaFixa;
  const r = await api("POST", "/api/assinatura/plano", corpo);
  if (r && r.ok) {
    toast("Plano atualizado!");
    await carregarConta();      // atualiza planoAtual (gating da aba Entrega)
    await carregarAssinatura(); // re-renderiza a aba Assinatura com o novo plano
    await window.ContasReceber?.iniciar();
  } else {
    let d = {};
    try { d = r ? await r.json() : {}; } catch (_) { /* sem corpo */ }
    toast(d.erro || "Não foi possível trocar de plano.", "erro");
  }
}

// Lê a config para saber se o rebaixamento pausa um frete por raio/bairro.
// Mesma regra de taxa do servidor (frete.freteDeConfig): frete.taxaFixa, senão
// atendimento.taxaEntrega. Devolve null quando não há frete avançado salvo.
async function freteParaRebaixar() {
  const r = await api("GET", "/api/config");
  if (!r || !r.ok) return null;
  const c = await r.json();
  const f = c.frete || {};
  if (f.modo !== "raio" && f.modo !== "bairro") return null;
  const taxa = Number(f.taxaFixa != null ? f.taxaFixa : (c.atendimento && c.atendimento.taxaEntrega)) || 0;
  return { modo: f.modo, taxa, precisaTaxa: !(taxa > 0) };
}

// Textos aprovados em _reversa_forward/001-downgrade-frete-avancado/textos.md.
function prepararAvisoFrete(frete) {
  const nomeModo = frete.modo === "raio" ? "por raio" : "por bairro";
  $("modal-frete-texto").textContent = frete.precisaTaxa
    ? "Seu frete " + nomeModo + " fica pausado. No Essencial, as entregas cobram uma taxa fixa. Quanto você quer cobrar?"
    : "Seu frete " + nomeModo + " fica pausado, e as entregas passam a cobrar a taxa fixa de " + Dinheiro.comPrefixo(frete.taxa) + ". As faixas continuam salvas para quando você voltar.";
  $("modal-frete-campo").hidden = !frete.precisaTaxa;
  $("modal-frete-wrap").hidden = false;
  if (frete.precisaTaxa) {
    Dinheiro.mascarar("modal-frete-taxa");
    $("modal-frete-taxa").value = "";
    $("modal-frete-taxa").removeAttribute("aria-invalid");
    $("modal-frete-erro").hidden = true;
    $("modal-confirmar").disabled = true;
  }
}

// O botão só libera com valor; campo apagado depois de digitar mostra o erro.
if ($("modal-frete-taxa")) {
  $("modal-frete-taxa").addEventListener("input", () => {
    const tem = Dinheiro.valor("modal-frete-taxa") > 0;
    $("modal-confirmar").disabled = !tem;
    $("modal-frete-erro").hidden = tem;
    if (tem) $("modal-frete-taxa").removeAttribute("aria-invalid");
    else $("modal-frete-taxa").setAttribute("aria-invalid", "true");
  });
}

// O modal é compartilhado: nenhuma outra confirmação pode herdar o aviso.
function limparAvisoFrete() {
  $("modal-frete-wrap").hidden = true;
  $("modal-frete-campo").hidden = true;
  $("modal-confirmar").disabled = false;
}

function diasRestantes(iso) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86400000));
}

function fmtDataAssin(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d)) return "—";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function botaoAssin(texto, onClick, classe = "") {
  const b = document.createElement("button");
  if (classe) b.className = classe;
  b.textContent = texto;
  b.addEventListener("click", onClick);
  return b;
}

async function carregarAssinatura() {
  const r = await api("GET", "/api/assinatura");
  if (!r || !r.ok) return;
  assinaturaAtual = await r.json();
  renderAssinatura(assinaturaAtual);
  aplicarGate(assinaturaAtual);
  carregarCartoes();
  carregarPlataforma();
}

function renderAssinatura(a) {
  const badge = $("assinBadge");
  const info = $("assinInfo");
  const acoes = $("assinAcoes");
  if (!badge || !info || !acoes) return;

  const mapa = {
    trialing: ["Em teste grátis", "trial"],
    active:   ["Ativa", "ok"],
    cortesia: ["Cortesia", "cortesia"],
    past_due: ["Pagamento pendente", "alerta"],
    canceled: ["Cancelada", "alerta"],
    nenhuma:  ["Sem assinatura", "neutro"],
  };
  const [texto, cls] = mapa[a.status] || mapa.nenhuma;
  badge.textContent = texto;
  badge.className = "assin-badge " + cls;

  // Nome e valor do plano vêm da API (não fixos no HTML) — refletem Essencial/Completo.
  const valorTxt = precoPlano(a.valorMes);
  const nomeEl = $("assinPlanoNome");
  if (nomeEl && a.planoNome) nomeEl.textContent = a.planoNome;
  const valorEl = $("assinPlanoValor");
  if (valorEl) valorEl.textContent = valorTxt;
  const recursosEl = $("assinRecursosPlano");
  if (recursosEl) {
    recursosEl.textContent = a.plano === "completo"
      ? "Seu plano inclui cadastro de clientes. " + Planos.impactoContasReceber("completo")
      : "Seu plano inclui cadastro de clientes. Venda A Prazo e Contas a Receber são recursos do Plano Completo.";
    recursosEl.hidden = !a.plano;
  }

  // Próximo vencimento no card do plano (trial → fim do teste; ativa → próxima cobrança).
  const venc = $("assinVencimento");
  if (venc) {
    const iso = a.status === "trialing" ? a.trialAte : a.proximaCobranca;
    venc.textContent = iso ? fmtDataAssin(iso) : "—";
  }

  // Histórico de faturas (dados reais do Stripe).
  renderFaturas(a.faturas || []);

  // Chip de teste grátis no header (só durante o trial).
  const chip = $("headerTrial");
  if (chip) {
    if (a.status === "trialing") {
      const d = diasRestantes(a.trialAte);
      chip.textContent = `${d} dia${d === 1 ? "" : "s"} de teste`;
      chip.style.display = "";
    } else {
      chip.style.display = "none";
    }
  }

  if (a.status === "trialing") {
    const d = diasRestantes(a.trialAte);
    info.innerHTML = `Seu teste grátis termina em <strong>${d} dia${d === 1 ? "" : "s"}</strong> (${fmtDataAssin(a.trialAte)}). Depois disso a cobrança de <strong>${valorTxt}/mês</strong> é automática no cartão cadastrado.`;
  } else if (a.status === "active") {
    info.innerHTML = `Assinatura ativa. Próxima cobrança em <strong>${fmtDataAssin(a.proximaCobranca)}</strong> · ${valorTxt}/mês.`;
  } else if (a.status === "cortesia") {
    info.innerHTML = `Acesso liberado pela equipe <strong>Nymbus Lab</strong> (cortesia). Você usa o sistema <strong>sem cobrança</strong>. Não é necessário cadastrar cartão.`;
  } else if (a.status === "past_due") {
    info.innerHTML = `Houve um problema com a cobrança. Atualize sua forma de pagamento para manter o bot ativo.`;
  } else if (a.status === "canceled") {
    info.innerHTML = `Sua assinatura foi cancelada. Reative para voltar a usar o bot.`;
  } else {
    info.innerHTML = `Você ainda não ativou seu teste grátis. São 7 dias sem cobrança para usar tudo, e você pode cancelar antes sem custo.`;
  }

  acoes.innerHTML = "";
  if (a.status === "nenhuma" || a.status === "canceled") {
    acoes.appendChild(botaoAssin("Iniciar teste grátis de 7 dias", iniciarCheckout));
  } else if (a.status === "past_due") {
    acoes.appendChild(botaoAssin("Atualizar pagamento", abrirPortal));
  } else if (a.status === "cortesia") {
    // Cortesia é gerenciada pela equipe (sem assinatura no Stripe). Quem está no
    // Essencial pode assinar o Completo por autoatendimento (checkout) → vira pagante.
    if (a.plano !== "completo") {
      const completo = planoInfo("completo");
      acoes.appendChild(botaoAssin(`Assinar o ${completo.nome} (${precoPlano(completo.valorMes)}/mês)`, () => { location.href = "checkout.html?plano=completo"; }));
    }
  } else {
    acoes.appendChild(botaoAssin("Gerenciar assinatura", abrirPortal, "secundario"));
  }

  // Trocar de plano (upgrade/downgrade) — só com assinatura Stripe viva (trial/ativa).
  if ((a.status === "trialing" || a.status === "active") && a.plano) {
    const outro = a.plano === "completo" ? "essencial" : "completo";
    const infoOutro = planoInfo(outro);
    const label = (outro === "completo" ? "Fazer upgrade para o " : "Mudar para o ") + infoOutro.nome + " (" + precoPlano(infoOutro.valorMes) + "/mês)";
    acoes.appendChild(botaoAssin(label, () => trocarPlanoAcao(outro), "secundario"));
  }
}

// Histórico de faturas: tabela no desktop, cards no mobile (via CSS).
const STATUS_FATURA = {
  paid:          ["Pago", "ok"],
  open:          ["Em aberto", "alerta"],
  void:          ["Cancelada", "neutro"],
  uncollectible: ["Não paga", "alerta"],
  draft:         ["Rascunho", "neutro"],
};
function renderFaturas(faturas) {
  const lista = $("assinFaturasLista");
  if (!lista) return;
  if (!faturas.length) {
    lista.innerHTML = `<div class="estado-vazio assin-faturas-vazio">
      <p>Nenhuma fatura ainda</p>
      <span class="sub">Suas faturas aparecem aqui após a primeira cobrança.</span>
    </div>`;
    return;
  }
  const cab = `<div class="fatura-item fatura-cab">
    <span>Fatura</span><span>Data</span><span>Valor</span><span>Status</span><span class="fatura-acao-col">PDF</span>
  </div>`;
  const linhas = faturas.map((f) => {
    const [st, scls] = STATUS_FATURA[f.status] || [f.status, "neutro"];
    const numero = f.numero ? `#${escapar(f.numero)}` : `#${escapar(String(f.id).slice(-8))}`;
    const link = f.pdf || f.url;
    const acao = link
      ? `<a class="fatura-baixar" href="${escapar(link)}" target="_blank" rel="noopener" aria-label="Baixar fatura" title="Baixar fatura"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></a>`
      : `<span class="sub">—</span>`;
    return `<div class="fatura-item">
      <span class="fatura-id" data-label="Fatura">${numero}</span>
      <span class="fatura-data" data-label="Data">${fmtDataAssin(f.data)}</span>
      <span class="fatura-valor" data-label="Valor">${Dinheiro.comPrefixo(f.valor)}</span>
      <span data-label="Status"><span class="fatura-status ${scls}">${escapar(st)}</span></span>
      <span class="fatura-acao-col" data-label="PDF">${acao}</span>
    </div>`;
  }).join("");
  lista.innerHTML = cab + linhas;
}

// Info da plataforma (Nymbus): por ora só o WhatsApp de suporte. Mostra o card
// "Precisa de ajuda?" apenas quando há número configurado (nunca botão quebrado).
async function carregarPlataforma() {
  const card = $("assinAjudaCard");
  if (!card) return;
  const r = await api("GET", "/api/plataforma");
  const d = r && r.ok ? await r.json().catch(() => ({})) : {};
  const num = d && d.suporteWhatsapp;
  if (num) {
    const link = `https://wa.me/${String(num).replace(/\D/g, "")}`;
    $("btnSuporte").setAttribute("href", link);
    card.style.display = "";
  } else {
    card.style.display = "none";
  }
}

function aplicarGate(a) {
  const overlay = $("gate-overlay");
  if (!overlay) return;
  if (a.acessoLiberado) { overlay.style.display = "none"; return; }

  const titulo = $("gate-titulo");
  const msg = $("gate-mensagem");
  const acao = $("gate-acao");
  overlay.classList.toggle("primeiro-acesso", !["past_due", "canceled"].includes(a.status));
  if (a.status === "past_due") {
    titulo.textContent = "Pagamento pendente";
    msg.textContent = "Houve um problema com a cobrança da sua assinatura. Atualize sua forma de pagamento para reativar o bot.";
    acao.textContent = "Atualizar pagamento";
    acao.onclick = abrirPortal;
  } else if (a.status === "canceled") {
    titulo.textContent = "Assinatura cancelada";
    msg.textContent = "Reative sua assinatura para voltar a usar o bot e o painel.";
    acao.textContent = "Reativar assinatura";
    acao.onclick = iniciarCheckout;
  } else {
    titulo.textContent = "Ative seu teste grátis";
    msg.textContent = "Escolha o plano e cadastre um cartão para liberar o painel. São 7 dias grátis. A cobrança começa no 8º dia se você não cancelar antes.";
    acao.textContent = "Escolher meu plano";
    acao.onclick = iniciarCheckout;
  }
  overlay.style.display = "flex";
}

function iniciarCheckout(e) {
  if (e && e.currentTarget) e.currentTarget.disabled = true;
  // Checkout próprio (Stripe Elements) com a identidade do site.
  location.href = "checkout.html";
}

async function abrirPortal(e) {
  const btn = e && e.currentTarget;
  if (btn) btn.disabled = true;
  const erroReaceite = btn?.id === "termosReaceitePortal" ? $("termosReaceiteErro") : null;
  if (erroReaceite) erroReaceite.textContent = "";
  try {
    const r = await api("POST", "/api/assinatura/portal");
    const d = await r?.json();
    if (r?.ok && d?.url) { location.href = d.url; return; }
  } catch {
    // O painel e o aviso de reaceite tratam falhas do portal abaixo.
  }
  const mensagem = "Não foi possível abrir o portal de assinatura.";
  if (erroReaceite) erroReaceite.textContent = mensagem + " Para cancelar, escreva para atendimento@nymbuslab.com.br.";
  else toast(mensagem, "erro");
  if (btn) btn.disabled = false;
}

const _gateSair = $("gate-sair");
if (_gateSair) _gateSair.addEventListener("click", sair);

// ---- Gestão de cartões (Stripe) no painel ----
const MARCAS_CARTAO = {
  visa: "Visa", mastercard: "Mastercard", amex: "Amex", elo: "Elo",
  hipercard: "Hipercard", diners: "Diners", discover: "Discover", jcb: "JCB",
};
function nomeMarca(m) { return MARCAS_CARTAO[m] || (m ? m[0].toUpperCase() + m.slice(1) : "Cartão"); }

async function carregarCartoes() {
  const card = $("assinCartoesCard");
  if (!card) return;
  const r = await api("GET", "/api/assinatura/cartoes");
  if (!r || !r.ok) { card.style.display = "none"; return; }
  const { cartoes } = await r.json();
  // Sem Customer no Stripe (cortesia/sem assinatura) → não há cartões a gerenciar.
  if (!cartoes || !cartoes.length) { card.style.display = "none"; return; }
  card.style.display = "";
  renderCartoes(cartoes);
}

function renderCartoes(cartoes) {
  const lista = $("assinCartoesLista");
  lista.innerHTML = "";
  cartoes.forEach((c) => {
    const exp = c.mes && c.ano ? `${String(c.mes).padStart(2, "0")}/${String(c.ano).slice(-2)}` : "";
    const item = document.createElement("div");
    item.className = "cartao-item" + (c.padrao ? " padrao" : "");
    const acoes = c.padrao
      ? `<span class="cartao-padrao-tag">Padrão</span>`
      : `<button type="button" class="secundario mini" data-padrao="${c.id}">Tornar padrão</button>
         <button type="button" class="perigo mini" data-remover="${c.id}">Remover</button>`;
    item.innerHTML = `
      <div class="cartao-info">
        <svg class="cartao-icone" xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
        <div class="cartao-texto">
          <span class="cartao-marca">${escapar(nomeMarca(c.marca))} •••• ${escapar(c.ultimos4)}</span>
          ${exp ? `<span class="cartao-exp">Expira ${exp}</span>` : ""}
        </div>
      </div>
      <div class="cartao-item-acoes">${acoes}</div>`;
    lista.appendChild(item);
  });

  lista.querySelectorAll("[data-padrao]").forEach((b) =>
    b.addEventListener("click", () => definirPadrao(b.dataset.padrao, b)));
  lista.querySelectorAll("[data-remover]").forEach((b) =>
    b.addEventListener("click", () => removerCartao(b.dataset.remover, b)));
}

async function definirPadrao(id, btn) {
  btn.disabled = true;
  const r = await api("PATCH", `/api/assinatura/cartoes/${id}/padrao`);
  const d = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) { toast("Cartão padrão atualizado!"); await carregarCartoes(); }
  else { toast((d && d.erro) || "Não foi possível definir o cartão padrão.", "erro"); btn.disabled = false; }
}

async function removerCartao(id, btn) {
  const ok = await confirmar("Remover cartão?", "Ele deixa de ser usado nas próximas cobranças.", "Remover cartão");
  if (!ok) return;
  btn.disabled = true;
  const r = await api("DELETE", `/api/assinatura/cartoes/${id}`);
  const d = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) { toast("Cartão removido."); await carregarCartoes(); }
  else { toast((d && d.erro) || "Não foi possível remover o cartão.", "erro"); btn.disabled = false; }
}

// Modal de adicionar cartão (Payment Element, mesmo visual do checkout).
let _cartaoStripe = null, _cartaoElements = null;
function aparenciaStripe() {
  return {
    theme: "night",
    variables: {
      colorPrimary: "#6344BC", colorBackground: "#222533", colorText: "#F0F2FA",
      colorTextSecondary: "#8B92B3", colorDanger: "#EF4444",
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      borderRadius: "10px", spacingUnit: "4px",
    },
  };
}

async function abrirModalCartao() {
  const overlay = $("cartao-overlay");
  const btn = $("cartao-salvar");
  const erro = $("cartao-erro");
  erro.textContent = "";
  btn.disabled = true; btn.textContent = "Carregando…";
  overlay.style.display = "flex";
  $("cartao-payment").innerHTML = "";
  try {
    const r = await api("POST", "/api/assinatura/cartoes/setup-intent");
    if (!r || !r.ok) { erro.textContent = "Não foi possível iniciar a adição do cartão."; return; }
    const { clientSecret, publishableKey } = await r.json();
    _cartaoStripe = Stripe(publishableKey);
    _cartaoElements = _cartaoStripe.elements({ clientSecret, appearance: aparenciaStripe() });
    const pe = _cartaoElements.create("payment", { layout: "tabs" });
    pe.mount("#cartao-payment");
    pe.on("ready", () => { btn.disabled = false; btn.textContent = "Salvar cartão"; });
  } catch (e) {
    erro.textContent = "Erro ao conectar ao servidor.";
  }
}

function fecharModalCartao() {
  $("cartao-overlay").style.display = "none";
  _cartaoStripe = null; _cartaoElements = null;
}

if ($("btnAddCartao")) $("btnAddCartao").addEventListener("click", abrirModalCartao);
if ($("cartao-fechar")) $("cartao-fechar").addEventListener("click", fecharModalCartao);
if ($("cartao-cancelar")) $("cartao-cancelar").addEventListener("click", fecharModalCartao);

if ($("cartao-form")) $("cartao-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!_cartaoStripe || !_cartaoElements) return;
  const btn = $("cartao-salvar");
  const erro = $("cartao-erro");
  erro.textContent = "";
  btn.disabled = true; btn.textContent = "Salvando…";
  const { error, setupIntent } = await _cartaoStripe.confirmSetup({
    elements: _cartaoElements,
    redirect: "if_required",
  });
  if (error) { erro.textContent = error.message || "Não foi possível salvar o cartão."; btn.disabled = false; btn.textContent = "Salvar cartão"; return; }
  if (!setupIntent || setupIntent.status !== "succeeded") {
    erro.textContent = "Não foi possível confirmar o cartão. Tente novamente.";
    btn.disabled = false; btn.textContent = "Salvar cartão"; return;
  }
  fecharModalCartao();
  toast("Cartão adicionado!");
  await carregarCartoes();
});

// ============================================================
// CONEXÃO (status do bot + QR)
// ============================================================
// Formata um número do WhatsApp ("5511987654321") como "(11) 98765-4321".
function formatarNumeroWa(num) {
  let d = String(num || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.length < 10) return num; // formato inesperado — mostra como veio
  const ddd  = d.slice(0, 2);
  const resto = d.slice(2);
  const meio = resto.length > 8 ? resto.slice(0, 5) : resto.slice(0, 4);
  const fim  = resto.length > 8 ? resto.slice(5)    : resto.slice(4);
  return `(${ddd}) ${meio}-${fim}`;
}

// Estado de carregamento (spinner + texto) dentro do painel de conexão.
function painelCarregando(txt) {
  return `<div class="conexao-estado"><div class="qr-spinner"></div><p class="conexao-estado-txt">${txt}</p></div>`;
}

const SVG_CONECTAR = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`;
const SVG_RESET = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`;

let _statusKey = null; // chave do último render (status|qr|numero) — evita reescrever o DOM à toa

// ---- Indicador do WhatsApp no header (protótipo: design/canvas/whatsapp-status) ----
const SVG_WA_BASE = '<rect x="5" y="2" width="14" height="20" rx="2"/>';
const SVG_WA_MARCA = {
  ok: '<polyline points="9 11 11 13 15 9"/>',
  wt: '<path d="M9 11h.01M12 11h.01M15 11h.01" stroke-width="3"/>',
  ko: '<line x1="2" y1="2" x2="22" y2="22"/>',
  novo: '<line x1="12" y1="8" x2="12" y2="14"/><line x1="9" y1="11" x2="15" y2="11"/>',
  pausa: '<line x1="10" y1="8" x2="10" y2="14"/><line x1="14" y1="8" x2="14" y2="14"/>',
};
function svgWa(marca, tam = 16) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_WA_BASE}${SVG_WA_MARCA[marca]}</svg>`;
}

// "04/12 às 23:57" no horário de Brasília, igual ao e-mail (src/email.js).
function quandoWa(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return "";
  const tz = { timeZone: "America/Sao_Paulo" };
  return d.toLocaleDateString("pt-BR", { ...tz, day: "2-digit", month: "2-digit" }) + " às "
    + d.toLocaleTimeString("pt-BR", { ...tz, hour: "2-digit", minute: "2-digit" });
}

// Estado do indicador a partir do /api/status. Função pura (testada em
// test/whatsapp-indicador.test.js). Quem nunca conectou vê convite neutro, nunca o vermelho.
function estadoIndicadorWa(s, quando) {
  if (!s) return null;
  if (s.status === "conectado") return { classe: "ok", marca: "ok", texto: "WhatsApp conectado", dica: "Ver a conexão do WhatsApp" };
  if (s.status === "iniciando" || s.status === "aguardando_qr") return { classe: "wt", marca: "wt", texto: "Conectando WhatsApp", dica: "Ver a conexão do WhatsApp" };
  if (s.motivo === "pausado") return { classe: "nt", marca: "pausa", texto: "WhatsApp pausado", dica: "Você pausou o atendimento automático. Clique para conectar de novo." };
  if (!s.configurado) return { classe: "nt", marca: "novo", texto: "Conectar WhatsApp", dica: "Conecte o WhatsApp para o bot atender seus clientes" };
  const desde = quando ? quando(s.desconectadoEm) : "";
  return {
    classe: "ko", marca: "ko", texto: "WhatsApp desconectado",
    dica: (desde ? `Desconectado desde ${desde}. ` : "") + "O bot não responde os clientes. Clique para conectar de novo.",
  };
}

function renderIndicadorWa(s) {
  const btn = $("waIndicador");
  if (!btn) return;
  const e = estadoIndicadorWa(s, quandoWa);
  if (!e) { btn.hidden = true; return; }
  // Quem não abre Configurações (permissão) vê o estado, mas o botão não leva a lugar nenhum.
  const navConfig = document.querySelector('nav button[data-aba="config"]');
  const podeAbrir = !!navConfig && !navConfig.hidden;
  btn.hidden = false;
  btn.className = "wa-indicador " + e.classe;
  btn.disabled = !podeAbrir;
  btn.title = podeAbrir ? e.dica : e.dica.replace(/ Clique para conectar de novo\.$/, " Peça ao responsável para conectar.");
  btn.querySelector(".wa-indicador-ico").innerHTML = svgWa(e.marca);
  btn.querySelector(".wa-indicador-txt").textContent = e.texto;
}

function abrirConexaoWa() {
  const nav = document.querySelector('nav button[data-aba="config"]');
  if (!nav || nav.hidden) return;
  nav.click();
  document.querySelector('.cfg-subnav button[data-sub="conexao"]')?.click();
}
$("waIndicador")?.addEventListener("click", abrirConexaoWa);

// Toast uma vez por queda (a chave é o "desde"; uma queda nova avisa de novo).
function avisarQuedaWaUmaVez(s) {
  if (s.status !== "desligado" || !s.motivo || s.motivo === "pausado") return;
  const chave = s.desconectadoEm || s.motivo;
  let visto = null;
  try { visto = localStorage.getItem("wa-queda-vista"); } catch (_) { /* sem storage: avisa */ }
  if (visto === chave) return;
  try { localStorage.setItem("wa-queda-vista", chave); } catch (_) { /* ignora */ }
  toast(s.motivo === "whatsapp_recusado"
    ? "O WhatsApp recusou a conexão. Veja os detalhes em Configurações, na aba Conexão."
    : "Seu WhatsApp foi desconectado. Abra Configurações, na aba Conexão, para conectar de novo.", "erro");
}

const QUEDAS_OUTRAS = ["conexao_substituida", "sessao_invalida", "reconexao_esgotada"];

async function atualizarStatus() {
  try {
    const r = await api("GET", "/api/status");
    if (!r) return; // 401 → api() já redirecionou para o login
    const s = await r.json();
    const box = $("statusBox");
    renderIndicadorWa(s);
    avisarQuedaWaUmaVez(s);
    // Só reescreve o DOM quando algo muda — antes recriava o <img> do QR a cada 4s (flicker).
    const chave = s.status + "|" + (s.qr || "") + "|" + (s.numero || "") + "|" + (s.motivo || "") + "|" + (s.desconectadoEm || "");
    if (chave === _statusKey) return;
    _statusKey = chave;
    const desde = quandoWa(s.desconectadoEm);
    const desdeTxt = desde ? `Desde ${desde} o bot` : "O bot";

    if (s.status === "conectado") {
      box.innerHTML = `
        <div class="conexao-estado conectado">
          <div class="conexao-conectado-cabeca">
            <svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            <span class="conexao-conectado-titulo">Conectado</span>
          </div>
          ${s.numero ? `<p class="conexao-numero">Número: <strong>${formatarNumeroWa(s.numero)}</strong></p>` : ""}
          <div class="conexao-acoes">
            <button class="perigo" id="btnDesconectar">Desconectar</button>
            <button class="secundario" id="btnResetarQR">Gerar novo QR</button>
          </div>
        </div>`;
      $("btnDesconectar").addEventListener("click", desconectarBot);
      $("btnResetarQR").addEventListener("click", resetarBot);

    } else if (s.status === "aguardando_qr" && s.qr) {
      box.innerHTML = `
        <div class="conexao-estado">
          <div class="qr-frame"><img src="${s.qr}" alt="QR Code" class="qr-img" /></div>
          <p class="conexao-estado-txt aguardando">Aguardando leitura do QR Code...</p>
          <button class="secundario mini" id="btnResetarQR">${SVG_RESET} Gerar nova sessão</button>
        </div>`;
      $("btnResetarQR").addEventListener("click", resetarBot);

    } else if (s.status === "iniciando") {
      box.innerHTML = `
        <div class="conexao-estado">
          <div class="qr-spinner"></div>
          <p class="conexao-estado-txt">Gerando QR Code...</p>
          <button class="secundario mini" id="btnResetarQR">${SVG_RESET} Gerar nova sessão</button>
        </div>`;
      $("btnResetarQR").addEventListener("click", resetarBot);

    } else if (s.motivo === "sessao_encerrada") {
      // A. Sessão encerrada no celular (401): a credencial foi apagada no servidor,
      // então o caminho é um QR novo: o botão de conectar comum reusaria a sessão morta.
      box.innerHTML = `
        <div class="conexao-estado conexao-queda">
          <div class="conexao-icone-grande alerta">${svgWa("ko", 32)}</div>
          <p class="conexao-titulo-alerta" role="status">Seu WhatsApp foi desconectado</p>
          <p class="conexao-estado-txt conexao-texto">${desdeTxt} não responde seus clientes. <span class="so-desktop">A conexão foi encerrada pelo celular do restaurante, o que acontece quando o aparelho é removido em Aparelhos conectados ou o celular fica muitos dias sem internet.</span><span class="so-celular">A conexão foi encerrada pelo celular do restaurante.</span></p>
          <div class="conexao-passo-celular">
            ${SVG_CONECTAR}
            <span class="so-desktop">Para voltar: gere um novo QR aqui. No celular, abra o WhatsApp, toque em <strong>Aparelhos conectados</strong> e depois em <strong>Conectar um aparelho</strong>.</span>
            <span class="so-celular">Gere um novo QR. Se o painel estiver aberto neste mesmo celular, use outro aparelho para mostrar o QR, ou abra o painel no computador.</span>
          </div>
          <button id="btnGerarNovoQr" type="button">${SVG_RESET} Gerar novo QR</button>
          <button class="link-discreto" id="btnAjudaConexao" type="button">Abrir Central de Ajuda</button>
        </div>`;
      $("btnGerarNovoQr").addEventListener("click", () => resetarBot({ conectarDepois: true }));
      $("btnAjudaConexao").addEventListener("click", abrirAjuda);

    } else if (QUEDAS_OUTRAS.includes(s.motivo)) {
      // B. Caiu por outro motivo (440, 500/411 ou reconexão esgotada): a sessão
      // continua salva, então tentar de novo costuma bastar; o QR novo fica de reserva.
      box.innerHTML = `
        <div class="conexao-estado conexao-queda">
          <div class="conexao-icone-grande alerta">${svgWa("ko", 32)}</div>
          <p class="conexao-titulo-alerta" role="status">O WhatsApp saiu do ar</p>
          <p class="conexao-estado-txt conexao-texto">${desdeTxt} não responde seus clientes. Pode ter sido internet instável ou o mesmo número aberto em outro computador.</p>
          <button id="btnConectar" type="button">${SVG_CONECTAR} Conectar de novo</button>
          <button class="link-discreto" id="btnResetarDesligado" type="button">Não voltou? Gerar novo QR</button>
        </div>`;
      $("btnConectar").addEventListener("click", conectarBot);
      $("btnResetarDesligado").addEventListener("click", () => resetarBot({ conectarDepois: true }));

    } else {
      box.innerHTML = `
        <div class="conexao-estado">
          <div class="conexao-icone-grande">
            <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18.84 12.25l1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"/><path d="M5.17 11.75l-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"/><line x1="8" y1="2" x2="8" y2="5"/><line x1="2" y1="8" x2="5" y2="8"/><line x1="16" y1="19" x2="16" y2="22"/><line x1="19" y1="16" x2="22" y2="16"/></svg>
          </div>
          ${s.motivo === "whatsapp_recusado" ? '<p class="conexao-estado-txt" role="status"><strong>O WhatsApp recusou a conexão.</strong> Confira se o número pode ser usado no aplicativo oficial antes de tentar novamente.</p>' : ""}
          <button id="btnConectar">${SVG_CONECTAR} ${s.motivo === "whatsapp_recusado" ? "Tentar conectar novamente" : "Conectar ao WhatsApp"}</button>
          ${s.motivo === "whatsapp_recusado" ? '<button class="secundario" id="btnAjudaConexao" type="button">Abrir Central de Ajuda</button>' : ""}
          <button class="link-discreto" id="btnResetarDesligado">Problemas? Limpar sessão e gerar novo QR</button>
        </div>`;
      $("btnConectar").addEventListener("click", conectarBot);
      $("btnAjudaConexao")?.addEventListener("click", abrirAjuda);
      $("btnResetarDesligado").addEventListener("click", resetarBot);
    }
  } catch (e) {
    $("statusBox").innerHTML = `<div class="conexao-estado"><p class="conexao-estado-txt">Erro ao obter status.</p></div>`;
  }
}

async function conectarBot() {
  _statusKey = null; // forçamos o próximo poll a re-renderizar (saímos do placeholder)
  $("statusBox").innerHTML = painelCarregando("Iniciando...");
  const r = await api("POST", "/api/bot/conectar");
  // A rota tem dois portões que recusam: assinatura inativa (402, "Ative seu plano
  // para usar o bot") e o rate limit (429). A resposta era jogada fora, então o dono
  // via "Iniciando...", o poll voltava sozinho ao estado desconectado e ninguém dizia
  // o motivo — ele clicava de novo, e de novo. O resetarBot, logo abaixo, sempre
  // tratou isso certo; era inconsistência dentro da mesma tela.
  if (r && !r.ok) {
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível conectar agora. Tente de novo em instantes.", "erro");
    atualizarStatus();   // desfaz o "Iniciando..." na hora, sem esperar o poll de 4s
    return;
  }
  setTimeout(atualizarStatus, 1500);
}

async function desconectarBot() {
  const ok = await confirmar(
    "Desconectar o bot?",
    "O atendimento automático será pausado. Você precisará reconectar manualmente.",
    "Desconectar"
  );
  if (!ok) return;
  _statusKey = null;
  const r = await api("POST", "/api/bot/desconectar");
  if (r && !r.ok) {
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível desconectar agora. Tente de novo.", "erro");
  }
  setTimeout(atualizarStatus, 800);
}

// `conectarDepois`: o "Gerar novo QR" da sessão encerrada já pede o QR em seguida,
// sem o dono precisar achar outro botão depois de limpar.
async function resetarBot({ conectarDepois = false } = {}) {
  const ok = await confirmar(
    "Limpar sessão e gerar novo QR?",
    "Você precisará escanear o QR novamente com o celular.",
    conectarDepois ? "Gerar novo QR" : "Limpar sessão"
  );
  if (!ok) return;
  _statusKey = null;
  $("statusBox").innerHTML = painelCarregando("Limpando sessão...");
  const r = await api("POST", "/api/bot/resetar");
  if (r && !r.ok) {
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível limpar a sessão. Pare o bot e tente novamente.", "erro");
  } else if (r && conectarDepois) {
    await conectarBot();
    return;
  }
  setTimeout(atualizarStatus, 1200);
}

setInterval(() => {
  if (!document.hidden && $("cfg-sub-conexao").classList.contains("ativa")) atualizarStatus();
}, 4000);

// Fora da aba Conexão, o indicador do header também precisa saber quando o
// WhatsApp cai. Intervalo maior: o /api/status lê do cache em memória.
setInterval(() => {
  if (!document.hidden && !$("cfg-sub-conexao").classList.contains("ativa")) atualizarStatus();
}, 15000);

// ============================================================
// CARDÁPIO
// ============================================================
// Exibição monetária pt-BR unificada (ver public/dinheiro.js) — "1.234,56".
function moedaBR(v) { return Dinheiro.formatar(v); }

// Termo da busca da Gestão de Itens (estado de view efêmero — não persistido).
let cardapioBusca = "";
let mostrarArquivados = false;
const SVG_ESTRELA = `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> `;

// Modal de item COM vendas (3 botões) → resolve "arquivar" | "excluir" | null.
function modalItemComVendas(nome, vendas) {
  return new Promise((resolve) => {
    const overlay = $("item-del-overlay");
    $("idel-nome").textContent = nome || "(sem nome)";
    $("idel-vendas").textContent = vendas > 0 ? `${vendas} venda${vendas > 1 ? "s" : ""}` : "vendas";
    overlay.style.display = "flex";
    overlay.classList.remove("saindo");
    function fechar(r) {
      overlay.classList.add("saindo");
      overlay.addEventListener("animationend", () => { overlay.style.display = "none"; overlay.classList.remove("saindo"); }, { once: true });
      $("idel-cancelar").removeEventListener("click", onCancel);
      $("idel-excluir").removeEventListener("click", onExcluir);
      $("idel-arquivar").removeEventListener("click", onArquivar);
      resolve(r);
    }
    function onCancel() { fechar(null); }
    function onExcluir() { fechar("excluir"); }
    function onArquivar() { fechar("arquivar"); }
    $("idel-cancelar").addEventListener("click", onCancel);
    $("idel-excluir").addEventListener("click", onExcluir);
    $("idel-arquivar").addEventListener("click", onArquivar);
  });
}

async function salvarCardapioRemoto() {
  const r = await api("PUT", "/api/cardapio", cardapioAtual);
  return !!(r && r.ok);
}

async function excluirItem(ci, ii) {
  const removido = cardapioAtual.categorias[ci].itens.splice(ii, 1)[0];
  renderCardapio();
  if (await salvarCardapioRemoto()) toast("Item excluído.");
  else { cardapioAtual.categorias[ci].itens.splice(ii, 0, removido); renderCardapio(); toast("Erro ao excluir. Tente novamente.", "erro"); }
}

async function arquivarItem(ci, ii, valor) {
  const item = cardapioAtual.categorias[ci].itens[ii];
  const antes = item.arquivado;
  item.arquivado = valor;
  renderCardapio();
  if (await salvarCardapioRemoto()) toast(valor ? "Item arquivado." : "Item restaurado.");
  else { item.arquivado = antes; renderCardapio(); toast("Erro ao salvar. Tente novamente.", "erro"); }
}

async function fluxoExcluirItem(ci, ii) {
  const item = cardapioAtual.categorias[ci].itens[ii];
  let vendas = 0;
  if (item.id != null) {
    const r = await api("GET", `/api/cardapio/item/${item.id}/vendas`);
    if (r && r.ok) { const d = await r.json(); vendas = d.vendas || 0; }
    else vendas = -1; // falha → trata como "com vendas" (mais seguro)
  }
  if (vendas === 0) {
    const ok = await confirmar("Excluir item \"" + (item.nome || "sem nome") + "\"?", "Esta ação não pode ser desfeita.", "Excluir");
    if (ok) await excluirItem(ci, ii);
    return;
  }
  const escolha = await modalItemComVendas(item.nome, vendas);
  if (escolha === "arquivar") await arquivarItem(ci, ii, true);
  else if (escolha === "excluir") await excluirItem(ci, ii);
}

function renderCardapioMetricas() {
  const el = $("cardapioMetricas");
  if (!el) return;
  let totalItens = 0, indisp = 0;
  cardapioAtual.categorias.forEach((cat) => {
    totalItens += cat.itens.length;
    cat.itens.forEach((it) => { if (it.disponivel === false) indisp++; });
  });
  const cards = [
    { label: "Total de itens",  valor: totalItens,
      icone: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><line x1="10" y1="12" x2="14" y2="12"/></svg>` },
    { label: "Categorias",      valor: cardapioAtual.categorias.length,
      icone: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 19 8.5 16 17 8 17 5 8.5"/></svg>` },
    { label: "Indisponíveis",   valor: indisp,
      icone: `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="4.9" y1="4.9" x2="19.1" y2="19.1"/></svg>` },
  ];
  el.innerHTML = cards.map((c) => `
    <div class="metrica-card">
      <div class="metrica-topo">
        <span class="metrica-label">${c.label}</span>
        <span class="metrica-ico">${c.icone}</span>
      </div>
      <div class="metrica-valor">${c.valor}</div>
    </div>
  `).join("");
}

function renderCardapio() {
  renderCardapioMetricas();
  const c = $("cardapioContainer");
  c.innerHTML = "";
  if (!cardapioAtual.categorias || cardapioAtual.categorias.length === 0) {
    c.innerHTML =
      '<div class="estado-vazio">' +
        '<h3>Seu cardápio ainda está vazio</h3>' +
        '<p class="sub">Crie sua primeira categoria para começar a cadastrar os produtos.</p>' +
        '<button type="button" class="secundario" id="btnCardIrCategorias">Ir para Categorias</button>' +
      '</div>';
    const b = $("btnCardIrCategorias");
    if (b) b.addEventListener("click", () => {
      const nav = document.querySelector("nav button[data-aba='categorias']");
      if (nav) nav.click();
    });
    return;
  }
  const termo = cardapioBusca.trim();
  let totalMostrado = 0;
  cardapioAtual.categorias.forEach((cat, ci) => {
    if (!cat.itens || cat.itens.length === 0) return; // categoria vazia não aparece aqui (gerida na tela Categorias)
    const ativos = cat.itens.filter((it) => !it.arquivado).length;
    const itensCat = cat.itens
      .map((item, ii) => ({ item, ii }))
      .filter(({ item }) => mostrarArquivados || !item.arquivado)
      .filter(({ item }) => Busca.itemCasaBusca(item.nome, termo));
    if (cat.itens.length > 0 && itensCat.length === 0) return; // tem itens mas todos filtrados → some
    totalMostrado += itensCat.length;
    const n = ativos;
    const badge = n === 1 ? "1 item" : `${n} itens`;
    const div = document.createElement("div");
    div.className = "categoria";
    div.innerHTML = `
      <div class="categoria-cabeca">
        <div class="cat-cabeca-esq">
          <svg class="cat-icone" xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
          <span class="catNome-ro">${escapar(cat.nome)}</span>
          <span class="cat-badge">${badge}</span>
        </div>
      </div>
      <div class="itens-tabela" data-itens="${ci}">
        <div class="il-grid itens-tabela-head">
          <span>Produto</span><span>Preço</span><span>Estoque</span><span>Mínimo</span><span class="il-disp-h">Disponível</span><span></span>
        </div>
      </div>
    `;
    c.appendChild(div);
    const grid = div.querySelector(`[data-itens="${ci}"]`);
    itensCat.forEach(({ item, ii }) => {
      const linha = document.createElement("div");
      linha.className = "il-grid item-linha" + (item.disponivel ? "" : " item-linha--indisp") + (item.arquivado ? " item-linha--arquivado" : "");
      const temFoto = item.imagem && item.imagem !== "";
      const est = Estoque.statusEstoque(item);
      const un = est.unidade;
      const celEst = !est.controlado
        ? `<span class="il-vazio">—</span>`
        : `<span class="il-est ${est.esgotado ? "il-est--zero" : est.baixo ? "il-est--baixo" : "il-est--ok"}">${Estoque.formatarQtd(est.quantidade, un)}<span class="un">${un}</span></span>${est.esgotado ? `<span class="il-chip il-chip--zero">Esgotado</span>` : est.baixo ? `<span class="il-chip il-chip--baixo">Baixo</span>` : ""}`;
      const celMin = !est.controlado
        ? `<span class="il-vazio">—</span>`
        : `<span class="il-min">${Estoque.formatarQtd(est.minimo, un)}<span class="un">${un}</span></span>`;
      linha.innerHTML = `
        <div class="il-produto">
          <div class="il-foto">
            ${temFoto
              ? `<img src="${escapar(item.imagem)}" alt="${escapar(item.nome)}" loading="lazy" />`
              : `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`
            }
          </div>
          <div class="il-corpo">
            <span class="il-nome">${escapar(item.nome) || "(sem nome)"}${item.destaque ? ` <span class="il-tag-destaque">${SVG_ESTRELA}Destaque</span>` : ""}${item.apenasLocal ? ` <span class="il-tag-local">Só no local</span>` : ""}${item.arquivado ? ` <span class="il-tag-arq">Arquivado</span>` : ""}</span>
            ${item.desc ? `<span class="il-desc">${escapar(item.desc)}</span>` : ""}
          </div>
        </div>
        <span class="il-preco il-cel" data-label="Preço"><span class="il-cel-val">R$ ${moedaBR(item.preco)}${item.unidade === "kg" ? `<span class="il-un-preco">/kg</span>` : ""}</span></span>
        <span class="il-num il-cel" data-label="Estoque"><span class="il-cel-val">${celEst}</span></span>
        <span class="il-num il-cel" data-label="Mínimo"><span class="il-cel-val">${celMin}</span></span>
        <span class="il-disp il-cel" data-label="Disponível"><span class="toggle"><input type="checkbox" ${item.disponivel ? "checked" : ""} ${item.arquivado ? "disabled" : ""} class="itDisp" data-c="${ci}" data-i="${ii}" /></span></span>
        <span class="il-acoes">
          ${item.arquivado
            ? `<button class="mini mini-lista" data-restore-item="${ci}-${ii}" aria-label="Restaurar item" title="Restaurar">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
              </button>`
            : `<button class="mini mini-lista" data-edit-item="${ci}-${ii}" aria-label="Editar item">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              </button>`}
          <button class="perigo mini mini-lista" data-del-item="${ci}-${ii}" aria-label="Excluir item">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          </button>
        </span>
      `;
      grid.appendChild(linha);
    });
    const addLinha = document.createElement("button");
    addLinha.className = "item-add-linha";
    addLinha.setAttribute("data-add-item", ci);
    addLinha.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      <span>Adicionar item nesta categoria</span>
    `;
    grid.appendChild(addLinha);
  });
  if (termo && totalMostrado === 0) {
    c.innerHTML =
      '<div class="estado-vazio">' +
        '<p>Nenhum item encontrado para <strong>' + escapar(termo) + '</strong>.</p>' +
        '<span class="sub">Verifique a grafia ou tente outro termo.</span>' +
      '</div>';
  }
  ligarEventosCardapio();
}

function ligarEventosCardapio() {
  // (nome da categoria é só leitura aqui; renomear é na tela Categorias)
  document.querySelectorAll(".itDisp").forEach((el) =>
    el.addEventListener("change", async (e) => {
      // Salva NA HORA (é um interruptor — o dono espera efeito imediato). Antes só mexia
      // na memória e dependia de "Salvar cardápio"; quem esquecia deixava o item esgotado
      // ainda vendável no cardápio web. Otimista com reversão em falha (padrão do excluir).
      const it = item(e);
      const antes = it.disponivel;
      it.disponivel = e.target.checked;
      if (!(await salvarCardapioRemoto())) { it.disponivel = antes; renderCardapio(); toast("Não foi possível salvar. Tente de novo.", "erro"); }
    })
  );
  // (exclusão de categoria fica só na tela Categorias, com a trava de itens vinculados)
  document.querySelectorAll("[data-del-item]").forEach((el) =>
    el.addEventListener("click", (e) => {
      const [ci, ii] = e.currentTarget.dataset.delItem.split("-").map(Number);
      fluxoExcluirItem(ci, ii);
    })
  );
  document.querySelectorAll("[data-restore-item]").forEach((el) =>
    el.addEventListener("click", (e) => {
      const [ci, ii] = e.currentTarget.dataset.restoreItem.split("-").map(Number);
      arquivarItem(ci, ii, false);
    })
  );
  document.querySelectorAll("[data-edit-item]").forEach((el) =>
    el.addEventListener("click", (e) => {
      const [ci, ii] = e.currentTarget.dataset.editItem.split("-").map(Number);
      abrirEditorItem(ci, ii);
    })
  );
  document.querySelectorAll("[data-add-item]").forEach((el) =>
    el.addEventListener("click", (e) => {
      abrirEditorItem(+e.currentTarget.dataset.addItem, -1);
    })
  );
}

function item(e) {
  return cardapioAtual.categorias[+e.target.dataset.c].itens[+e.target.dataset.i];
}

function novoId() {
  // id ÚNICO e NUNCA reutilizado: timestamp numérico. Reusar max+1 fazia um item novo
  // herdar o id — e o histórico de vendas (itens_venda / relatório do item / dashboard) —
  // de um item excluído. Numérico porque itens_venda.item_id é bigint (o id de variação
  // é que pode ser string). Um clique por vez no editor → sem colisão de milissegundo.
  return Date.now();
}

// id único e estável para uma variação (único DENTRO do item; usado p/ casar o estoque
// na baixa). Aleatório porque novoId() repetiria entre cliques síncronos (max+1 fixo).
function novoVarId() {
  return "v" + Math.random().toString(36).slice(2, 9);
}
// Recarrega o cardápio do servidor e diz ONDE o produto está agora:
// `{ ci, ii }` quando achou, `"sumiu"` quando ele não existe mais, `"abortar"`
// quando a sessão caiu (o `api()` já está mandando para o login) e `null` quando
// a recarga não deu certo — nesse caso o editor segue com a cópia em memória,
// que é melhor que não abrir.
async function recarregarCardapioEAchar(idAlvo) {
  let rc;
  try {
    rc = await api("GET", "/api/cardapio");
  } catch (_) {
    toast("Sem conexão. Abrindo com os dados já carregados.", "erro");
    return null;
  }
  if (!rc) return "abortar";
  if (!rc.ok) {
    toast("Não foi possível atualizar o cardápio. Abrindo com os dados já carregados.", "erro");
    return null;
  }
  cardapioAtual = await rc.json();
  if (!idAlvo) return null;
  const cats = cardapioAtual.categorias || [];
  for (let c = 0; c < cats.length; c++) {
    const itens = cats[c].itens || [];
    for (let i = 0; i < itens.length; i++) {
      if (itens[i] && String(itens[i].id) === idAlvo) return { ci: c, ii: i };
    }
  }
  return "sumiu";
}

// ============================================================
// EDITOR DE ITEM (modal)
// ============================================================
// O saldo que o editor mostra vinha de `cardapioAtual`, que só recarrega no boot
// e depois de venda no PDV: abrir o produto às 15h exibia o número das 9h, e quem
// fosse corrigir a contagem por cima decidia olhando um saldo velho. Editar
// produto existente passa a recarregar o cardápio antes de preencher os campos.
// O `id` é guardado ANTES da recarga porque `ci`/`ii` vêm da tela: se o cardápio
// mudou no servidor, reusar os índices abriria OUTRO produto.
async function abrirEditorItem(ci, ii) {
  if (ii !== -1) {
    const alvo = (((cardapioAtual.categorias || [])[ci] || {}).itens || [])[ii];
    const idAlvo = alvo && alvo.id != null ? String(alvo.id) : null;
    const pos = await recarregarCardapioEAchar(idAlvo);
    if (pos === "abortar") return;
    if (pos === "sumiu") {
      toast("Este produto não está mais no cardápio.", "erro");
      renderCardapio();
      return;
    }
    if (pos) { ci = pos.ci; ii = pos.ii; renderCardapio(); }
  }
  editorCi = ci;
  editorIi = ii;

  // Popula select de categorias, pré-selecionando a categoria de origem
  const sel = $("editor-categoria");
  sel.innerHTML = "";
  cardapioAtual.categorias.forEach((cat, idx) => {
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = cat.nome || "(sem nome)";
    if (idx === ci) opt.selected = true;
    sel.appendChild(opt);
  });

  $("editor-titulo").textContent = ii === -1 ? "Novo item" : "Editar item";
  $("editor-erro").textContent = "";

  if (ii === -1) {
    $("editor-nome").value = "";
    $("editor-preco-custo").value = "";
    $("editor-preco").value = "";
    $("editor-desc").value = "";
    $("editor-disponivel").checked = true;
    $("editor-entrega").checked = true;
    $("editor-estoque").value = "";
    $("editor-estoque-min").value = "";
    $("editor-unidade").value = "un";
    $("editor-destaque").checked = false;
    $("editor-cozinha").checked = false;
    editorFotoUrl = "";
    editorGrupos = [];
    editorVariacoes = [];
  } else {
    const it = cardapioAtual.categorias[ci].itens[ii];
    $("editor-nome").value = it.nome || "";
    // Custo guardado com 6 casas; o campo mostra centavos (3,325 → 3,33, não 3,32).
    Dinheiro.setValor("editor-preco-custo", it.precoCusto ? Estoque.arredondar2(it.precoCusto) : 0);
    Dinheiro.setValor("editor-preco", it.preco);
    $("editor-desc").value = it.desc || "";
    $("editor-disponivel").checked = it.disponivel !== false;
    $("editor-entrega").checked = it.apenasLocal !== true;
    $("editor-estoque").value = it.estoque != null ? it.estoque : "";
    $("editor-estoque-min").value = it.estoqueMinimo != null ? it.estoqueMinimo : "";
    $("editor-unidade").value = it.unidade === "kg" ? "kg" : "un";
    $("editor-destaque").checked = it.destaque === true;
    $("editor-cozinha").checked = it.cozinha === true;
    editorFotoUrl = it.imagem || "";
    // Cópia rasa dos vínculos: mexer no editor não altera o cardápio antes de salvar.
    editorGrupos = (Array.isArray(it.grupos) ? it.grupos : [])
      .filter((v) => v && v.id)
      .map((v) => Object.assign({}, v));
    editorVariacoes = (typeof Variacoes !== "undefined" ? Variacoes.normalizarVariacoes(it.variacoes) : []);
  }
  // Abre na aba Principal
  $("editor-tabs-nav").querySelectorAll(".editor-tab").forEach((t) => { t.classList.remove("ativo"); t.setAttribute("aria-selected", "false"); });
  $("editor-tabs-nav").querySelector('[data-tab="principal"]').classList.add("ativo");
  $("editor-tabs-nav").querySelector('[data-tab="principal"]').setAttribute("aria-selected", "true");
  document.querySelectorAll(".editor-panel").forEach((p) => p.classList.remove("ativo"));
  document.getElementById("panel-principal").classList.add("ativo");

  egRegraAberta = -1;
  egSubTipo = "composicao";   // abre sempre na Composição
  $("egSubTabs").querySelectorAll(".filtro-chip").forEach((x) => x.classList.toggle("ativo", x.dataset.egTipo === "composicao"));
  renderEditorGrupos();
  renderEditorVariacoes();
  aplicarUnidadeEditor();

  atualizarPreviewFoto();

  const overlay = $("editor-overlay");
  overlay.style.display = "flex";
  overlay.classList.remove("saindo");
  setTimeout(() => $("editor-nome").focus(), 80);
}

// Item por kg: mostra a dica e desabilita "Disponível para entrega" (não é pedível).
function aplicarUnidadeEditor() {
  const kg = $("editor-unidade").value === "kg";
  $("editor-kg-dica").hidden = !kg;
  $("editor-entrega").disabled = kg;
}

function fecharEditorItem() {
  const overlay = $("editor-overlay");
  overlay.classList.add("saindo");
  overlay.addEventListener("animationend", () => {
    overlay.style.display = "none";
    overlay.classList.remove("saindo");
  }, { once: true });
  $("editor-foto-input").value = "";
}

function atualizarPreviewFoto() {
  const preview     = $("editor-foto-preview");
  const placeholder = $("editor-foto-placeholder");
  const remover     = $("editor-foto-remover");
  const btn         = $("editor-foto-btn");
  if (editorFotoUrl) {
    preview.src           = editorFotoUrl;
    preview.style.display = "block";
    placeholder.style.display = "none";
    remover.style.display = "";
    btn.textContent = "Trocar foto";
  } else {
    preview.src           = "";
    preview.style.display = "none";
    placeholder.style.display = "flex";
    remover.style.display = "none";
    btn.textContent = "Enviar foto";
  }
}

async function salvarEditorItem() {
  const nome  = $("editor-nome").value.trim();
  const preco = Dinheiro.valor("editor-preco");
  const varsNorm = (typeof Variacoes !== "undefined" ? Variacoes.normalizarVariacoes(editorVariacoes) : []);

  if (!nome) {
    $("editor-erro").textContent = "Informe o nome do item.";
    $("editor-nome").focus();
    return;
  }
  // Item COM variações pode ter preço base 0 (o preço vem das variações escolhidas).
  if ((!preco || preco <= 0) && !varsNorm.length) {
    $("editor-erro").textContent = "Informe um preço válido maior que zero (ou adicione variações com preço).";
    $("editor-preco").focus();
    return;
  }

  $("editor-erro").textContent = "";
  const novoCi = +$("editor-categoria").value;

  const precoCusto = Dinheiro.valor("editor-preco-custo");

  const orig = editorIi === -1 ? null : cardapioAtual.categorias[editorCi].itens[editorIi];

  const novoItem = {
    id:          orig ? orig.id : novoId(),
    nome,
    preco,
    desc:        $("editor-desc").value,
    disponivel:  $("editor-disponivel").checked,
    apenasLocal: !$("editor-entrega").checked,
    imagem:      editorFotoUrl,
  };
  // Complementos vêm da biblioteca; o produto guarda só o vínculo.
  const gruposLimpos = editorGrupos.filter((v) => v && v.id);
  if (gruposLimpos.length) novoItem.grupos = gruposLimpos;
  // Os campos do formato antigo (composicao/opcionais) NÃO são copiados: ninguém mais
  // os lê, e mantê-los fazia o produto voltar a mostrar opção que o dono achava
  // apagada. Salvar o produto limpa o resto do lixo.
  if (precoCusto > 0) novoItem.precoCusto = precoCusto;

  const unidade = $("editor-unidade").value === "kg" ? "kg" : "un";
  if (unidade === "kg") novoItem.unidade = "kg";
  if ($("editor-destaque").checked) novoItem.destaque = true;
  if ($("editor-cozinha").checked) novoItem.cozinha = true;
  const estoqueRaw = $("editor-estoque").value.trim();
  const estoqueMinRaw = $("editor-estoque-min").value.trim();
  const parseEst = (s) => unidade === "kg" ? (parseFloat(s.replace(",", ".")) || 0) : (parseInt(s, 10) || 0);
  if (estoqueRaw !== "") novoItem.estoque = Math.max(0, parseEst(estoqueRaw));
  if (estoqueMinRaw !== "") novoItem.estoqueMinimo = Math.max(0, parseEst(estoqueMinRaw));
  if (varsNorm.length) novoItem.variacoes = varsNorm;
  // Marca ESTE item como o único cujo saldo veio da tela. O salvamento manda o
  // cardápio inteiro, e os demais produtos carregam a cópia que o navegador
  // pegou ao abrir o painel — sem a marca, uma venda que caia nesse meio-tempo
  // seria desfeita. O servidor devolve o saldo do banco para todo o resto e
  // descarta esta chave antes de gravar (Estoque.preservarSaldos).
  //
  // Só carimba se o dono MEXEU no saldo. O campo abre preenchido com a cópia do
  // navegador, então carimbar sempre fazia o contrário do que a marca promete:
  // trocar só o preço às 15h reescrevia o estoque com o número das 9h e desfazia
  // as vendas do dia, ainda por cima com um "ajuste / Editor do produto" na trilha.
  if (Estoque.saldoMudou(orig, novoItem)) novoItem[Estoque.MARCA_ESTOQUE] = true;
  // Mesma régua para o custo: a entrada com preço recalcula o custo no banco, e
  // este formulário pode ter aberto antes dela. Sem a marca o servidor mantém o
  // custo do banco; com ela, vale o que o dono digitou.
  if (Estoque.custoMudou(orig, novoItem)) novoItem[Estoque.MARCA_CUSTO] = true;

  if (editorIi === -1) {
    cardapioAtual.categorias[novoCi].itens.push(novoItem);
  } else if (novoCi !== editorCi) {
    cardapioAtual.categorias[editorCi].itens.splice(editorIi, 1);
    cardapioAtual.categorias[novoCi].itens.push(novoItem);
  } else {
    cardapioAtual.categorias[editorCi].itens[editorIi] = novoItem;
  }

  const btn = $("editor-salvar");
  btn.disabled = true;
  btn.textContent = "Salvando...";

  const r = await api("PUT", "/api/cardapio", cardapioAtual);

  btn.disabled = false;
  btn.textContent = "Salvar alterações";

  if (r && r.ok) {
    // A marca é de UM envio. Ela vive dentro de `cardapioAtual`, que só recarrega no
    // boot, então deixá-la aqui contaminava todo salvamento seguinte do cardápio
    // inteiro (interruptor "Disponível", mexer em categoria, salvar grupo, "Salvar
    // cardápio"): o item ia de novo com a marca e um saldo velho, e o servidor
    // gravava por cima das vendas do meio-tempo.
    delete novoItem[Estoque.MARCA_ESTOQUE];
    delete novoItem[Estoque.MARCA_CUSTO];
    toast("Item salvo!");
    fecharEditorItem();
    renderCardapio();
  } else {
    $("editor-erro").textContent = "Erro ao salvar. Tente novamente.";
  }
}

// Busca do cardápio (fixo — o campo é estático, fora do container re-renderizado,
// por isso o foco não se perde ao digitar).
let cardapioBuscaTimer;
$("cardapioBusca").addEventListener("input", (e) => {
  cardapioBusca = e.target.value;
  clearTimeout(cardapioBuscaTimer); // debounce ~150ms: não reconstrói a lista a cada tecla
  cardapioBuscaTimer = setTimeout(renderCardapio, 150);
});
$("cardapioBusca").addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.target.value = "";
    cardapioBusca = "";
    renderCardapio();
  }
});
$("cardapioMostrarArq").addEventListener("change", (e) => {
  mostrarArquivados = e.target.checked;
  renderCardapio();
});

// Listeners do editor (fixos — não precisam ser re-ligados a cada render)
$("editor-fechar").addEventListener("click", fecharEditorItem);
$("editor-cancelar").addEventListener("click", fecharEditorItem);
$("editor-salvar").addEventListener("click", salvarEditorItem);
$("editor-unidade").addEventListener("change", aplicarUnidadeEditor);
$("editor-overlay").addEventListener("click", (e) => {
  if (e.target === $("editor-overlay")) fecharEditorItem();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || $("editor-overlay").style.display === "none") return;
  // Gaveta do grupo ou modal de vincular abertos POR CIMA: o Esc é deles, senão o
  // editor fecharia junto e levaria as alterações não salvas (mesma regra do drawer da Mesa).
  if ($("grpGaveta").classList.contains("aberto")) return;
  if ($("vincularOverlay").style.display === "flex") return;
  fecharEditorItem();
});
// Navegação entre abas do editor
$("editor-tabs-nav").addEventListener("click", (e) => {
  const tab = e.target.closest(".editor-tab");
  if (!tab) return;
  const tabName = tab.dataset.tab;
  if (!tabName) return;
  $("editor-tabs-nav").querySelectorAll(".editor-tab").forEach((t) => { t.classList.remove("ativo"); t.setAttribute("aria-selected", "false"); });
  tab.classList.add("ativo");
  tab.setAttribute("aria-selected", "true");
  document.querySelectorAll(".editor-panel").forEach((p) => p.classList.remove("ativo"));
  const panel = document.getElementById("panel-" + tabName);
  if (panel) panel.classList.add("ativo");
});

$("editor-foto-btn").addEventListener("click", () => $("editor-foto-input").click());

$("editor-foto-remover").addEventListener("click", () => {
  editorFotoUrl = "";
  $("editor-foto-input").value = "";
  atualizarPreviewFoto();
});

$("editor-foto-input").addEventListener("change", async () => {
  const file = $("editor-foto-input").files[0];
  if (!file) return;

  const btn = $("editor-foto-btn");
  btn.disabled = true;
  btn.textContent = "Enviando...";

  try {
    const form = new FormData();
    form.append("imagem", file);
    const r = await fetch("/api/imagem", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: form,
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      toast(d.erro || "Não foi possível enviar a imagem. Tente de novo.", "erro");
      return;
    }
    const { url } = await r.json();
    editorFotoUrl = url;
    atualizarPreviewFoto();
  } catch {
    toast("Não foi possível enviar a imagem. Verifique a conexão e tente de novo.", "erro");
  } finally {
    btn.disabled = false;
    btn.textContent = editorFotoUrl ? "Trocar foto" : "Enviar foto";
    $("editor-foto-input").value = "";
  }
});

// ============================================================
// IDENTIDADE VISUAL DO CARDÁPIO (capa + logo)
// Reusa POST /api/imagem (Storage). As URLs ficam na config (restaurante.capa/logo).
// ============================================================
function atualizarPreviewIdentidade() {
  const capaImg = $("identCapaImg"), capaPh = $("identCapaPh");
  if (identCapaUrl) { capaImg.src = identCapaUrl; capaImg.hidden = false; capaPh.hidden = true; }
  else { capaImg.removeAttribute("src"); capaImg.hidden = true; capaPh.hidden = false; }
  $("identCapaBtn").textContent = identCapaUrl ? "Trocar capa" : "Enviar capa";

  const logoImg = $("identLogoImg"), logoPh = $("identLogoPh");
  if (identLogoUrl) { logoImg.src = identLogoUrl; logoImg.hidden = false; logoPh.hidden = true; }
  else { logoImg.removeAttribute("src"); logoImg.hidden = true; logoPh.hidden = false; logoPh.textContent = (($("cfgNome").value || "?").trim()[0] || "?").toUpperCase(); }
  $("identLogoBtn").textContent = identLogoUrl ? "Trocar logo" : "Enviar logo";
}

// Upload genérico de uma imagem da identidade → devolve a URL pública (ou null).
async function enviarImagemIdentidade(file, btn, rotulo) {
  if (!file) return null;
  const txtOriginal = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Enviando...";
  try {
    const form = new FormData();
    form.append("imagem", file);
    const r = await fetch("/api/imagem", { method: "POST", headers: { Authorization: "Bearer " + token }, body: form });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      toast(d.erro || "Não foi possível enviar a " + rotulo + ". Tente de novo.", "erro");
      return null;
    }
    const { url } = await r.json();
    return url;
  } catch {
    toast("Não foi possível enviar a " + rotulo + ". Verifique a conexão e tente de novo.", "erro");
    return null;
  } finally {
    btn.disabled = false;
    btn.textContent = txtOriginal;
  }
}

$("identCapaBtn").addEventListener("click", () => $("identCapaInput").click());
$("identCapaInput").addEventListener("change", async () => {
  const file = $("identCapaInput").files[0];
  $("identCapaInput").value = "";
  const url = await enviarImagemIdentidade(file, $("identCapaBtn"), "capa");
  if (url) { identCapaUrl = url; atualizarPreviewIdentidade(); atualizarBarraConfig(); }
});
$("identCapaRemover").addEventListener("click", () => { identCapaUrl = ""; atualizarPreviewIdentidade(); });

$("identLogoBtn").addEventListener("click", () => $("identLogoInput").click());
$("identLogoInput").addEventListener("change", async () => {
  const file = $("identLogoInput").files[0];
  $("identLogoInput").value = "";
  const url = await enviarImagemIdentidade(file, $("identLogoBtn"), "logo");
  if (url) { identLogoUrl = url; atualizarPreviewIdentidade(); atualizarBarraConfig(); }
});
$("identLogoRemover").addEventListener("click", () => { identLogoUrl = ""; atualizarPreviewIdentidade(); });

// ============================================================
// COMPLEMENTOS DO PRODUTO — vínculos com a biblioteca (cardapio.grupos)
// O produto guarda só [{ id, obrigatorio?, min?, max? }]: as OPÇÕES moram na
// biblioteca e a REGRA pode ser sobrescrita aqui (Marmitex P/M/G usam a mesma
// lista escolhendo 1, 2 e 3). Composição e opcionais do formato antigo seguem
// no item, exibidos só para leitura até a conversão para a biblioteca.
// ============================================================
const ICO_SUBIR = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>';
const ICO_DESCER = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
const ICO_LAPIS = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';

let egSubTipo = "composicao";   // sub-aba ativa no editor: composicao | complemento
let egRegraAberta = -1;         // índice do vínculo com o painel de regra aberto
let egVincularAoSalvar = false; // gaveta aberta pelo editor: vincula o grupo novo ao produto
let vincMarcados = [];          // ids marcados no modal "Usar grupo da biblioteca"

// Regra que vale NESTE produto: a do vínculo quando ele define alguma, senão o
// padrão do grupo. `doItem` distingue as duas no selo.
function egRegraEfetiva(v, padrao) {
  const p = padrao || { obrigatorio: false, min: 0, max: 0 };
  const temRegra = v && (v.min != null || v.max != null || v.obrigatorio != null);
  if (!temRegra) return { obrigatorio: !!p.obrigatorio, min: p.min, max: p.max, doItem: false };
  const min = Math.max(0, parseInt(v.min, 10) || 0);
  let max = Math.max(0, parseInt(v.max, 10) || 0);
  if (max > 0 && max < min) max = min;
  return { obrigatorio: !!v.obrigatorio, min: min, max: max, doItem: true };
}

function egResumoGrupo(g) {
  const n = g.opcoes.length;
  const pagas = g.opcoes.filter((o) => o.preco > 0).length;
  const base = n + (n === 1 ? " opção" : " opções");
  if (!pagas) return base + ", sem custo";
  if (pagas === n) return base + ", todas com preço";
  return base + ", " + pagas + " com preço";
}

function egBiblioteca() {
  const mapa = {};
  Grupos.normalizarBiblioteca((cardapioAtual && cardapioAtual.grupos) || []).forEach((g) => { mapa[g.id] = g; });
  return mapa;
}

function renderEditorGrupos() {
  const cont = $("editorGruposLista");
  if (!cont) return;
  const bib = egBiblioteca();
  cont.innerHTML = "";
  const compl = egSubTipo === "complemento";
  $("egSubDica").innerHTML = compl
    ? "<li>Extras que o cliente acrescenta, com preço.</li><li>Ele escolhe a quantidade de cada um.</li>"
    : "<li>O que vai dentro do prato: o cliente escolhe entre as opções.</li><li>No selo, você define quantas escolhas valem neste produto.</li>";
  // Vínculo órfão (grupo saiu da biblioteca) aparece nas duas abas, pra sempre dar pra remover.
  const visiveis = editorGrupos
    .map((v, i) => ({ v: v, i: i, g: bib[String(v.id)] }))
    .filter((x) => !x.g || x.g.tipo === egSubTipo);
  if (!visiveis.length) {
    cont.innerHTML = compl
      ? '<p class="editor-dica eg-vazio">Nenhum complemento neste produto. Use "Usar grupo da biblioteca" ou "Criar grupo novo".</p>'
      : '<p class="editor-dica eg-vazio">Nenhuma composição neste produto. Use "Usar grupo da biblioteca" ou "Criar grupo novo".</p>';
    return;
  }
  visiveis.forEach((x, pos) => {
    const v = x.v, i = x.i, g = x.g;
    const linha = document.createElement("div");
    linha.className = "eg-linha" + (g ? "" : " eg-orfa");
    if (!g) {   // vínculo apontando para grupo que não existe mais na biblioteca
      linha.innerHTML =
        '<span class="eg-pos">' + (pos + 1) + '</span>' +
        '<div class="eg-info"><span class="eg-nome">Grupo fora da biblioteca</span>' +
        '<span class="eg-resumo">Recrie o grupo em Complementos ou remova este vínculo.</span></div>' +
        '<div class="eg-botoes"><button type="button" class="cat-ico cat-del eg-del" data-i="' + i + '" aria-label="Remover do produto" title="Remover do produto">' + ICO_LIXEIRA + '</button></div>';
      cont.appendChild(linha);
      return;
    }
    const regra = egRegraEfetiva(v, g.padrao);
    const aberto = egRegraAberta === i;
    linha.innerHTML =
      '<span class="eg-pos">' + (pos + 1) + '</span>' +
      '<div class="eg-info">' +
        '<span class="eg-nome">' + escapar(g.nome) + '</span>' +
        '<span class="eg-resumo">' + escapar(egResumoGrupo(g)) + '</span>' +
      '</div>' +
      '<button type="button" class="eg-selo' + (regra.doItem ? " proprio" : "") + '" data-i="' + i + '" aria-expanded="' + (aberto ? "true" : "false") + '" title="Mudar a regra só neste produto">' + escapar(grpTextoRegra(regra, g.tipo)) + '</button>' +
      '<div class="eg-botoes">' +
        '<button type="button" class="cat-ico eg-sobe" data-i="' + i + '" aria-label="Subir" title="Subir"' + (pos === 0 ? " disabled" : "") + '>' + ICO_SUBIR + '</button>' +
        '<button type="button" class="cat-ico eg-desce" data-i="' + i + '" aria-label="Descer" title="Descer"' + (pos === visiveis.length - 1 ? " disabled" : "") + '>' + ICO_DESCER + '</button>' +
        '<button type="button" class="cat-ico eg-lib" data-id="' + escapar(g.id) + '" aria-label="Editar na biblioteca" title="Editar na biblioteca">' + ICO_LAPIS + '</button>' +
        '<button type="button" class="cat-ico cat-del eg-del" data-i="' + i + '" aria-label="Remover do produto" title="Remover do produto">' + ICO_LIXEIRA + '</button>' +
      '</div>';
    cont.appendChild(linha);
    if (aberto) cont.appendChild(egPainelRegra(i, v, g));
  });
  cont.querySelectorAll(".eg-sobe").forEach((b) => b.addEventListener("click", () => egMover(+b.dataset.i, -1)));
  cont.querySelectorAll(".eg-desce").forEach((b) => b.addEventListener("click", () => egMover(+b.dataset.i, 1)));
  cont.querySelectorAll(".eg-del").forEach((b) => b.addEventListener("click", () => {
    editorGrupos.splice(+b.dataset.i, 1);
    egRegraAberta = -1;
    renderEditorGrupos();
  }));
  cont.querySelectorAll(".eg-selo").forEach((b) => b.addEventListener("click", () => {
    const i = +b.dataset.i;
    egRegraAberta = (egRegraAberta === i) ? -1 : i;
    renderEditorGrupos();
  }));
  // Editar na biblioteca abre a gaveta por cima do editor: o dono não perde o produto de vista.
  cont.querySelectorAll(".eg-lib").forEach((b) => b.addEventListener("click", () => grpAbrirGaveta(b.dataset.id, b)));
}

// Sobe/desce dentro da PRÓPRIA aba: troca com o vizinho do mesmo tipo, pulando os
// da outra aba (o array é único, a ordem é global).
function egMover(i, dir) {
  const bib = egBiblioteca();
  const mesmoTipo = (v) => { const g = bib[String(v && v.id)]; return !g || g.tipo === egSubTipo; };
  let alvo = i + dir;
  while (alvo >= 0 && alvo < editorGrupos.length && !mesmoTipo(editorGrupos[alvo])) alvo += dir;
  if (alvo < 0 || alvo >= editorGrupos.length) return;
  const t = editorGrupos[i];
  editorGrupos[i] = editorGrupos[alvo];
  editorGrupos[alvo] = t;
  egRegraAberta = -1;
  renderEditorGrupos();
}

// Painel da regra efetiva, aberto embaixo da linha. Grava SÓ no vínculo do item;
// só re-renderiza ao concluir, pra não perder o foco a cada tecla.
function egPainelRegra(i, v, g) {
  const r = egRegraEfetiva(v, g.padrao);
  const box = document.createElement("div");
  box.className = "eg-regra";
  box.innerHTML =
    '<p class="eg-regra-dica">Vale só neste produto. As opções vêm da biblioteca.</p>' +
    '<div class="filtro-chips eg-regra-seg" role="group" aria-label="Tipo de escolha">' +
      '<button type="button" class="filtro-chip' + (r.obrigatorio ? "" : " ativo") + '" data-eg-obrig="0">Opcional</button>' +
      '<button type="button" class="filtro-chip' + (r.obrigatorio ? " ativo" : "") + '" data-eg-obrig="1">Obrigatório</button>' +
    '</div>' +
    '<div class="eg-regra-num">' +
      '<label>Mínimo <input type="number" min="0" max="30" class="eg-min" value="' + r.min + '" /></label>' +
      '<label>Máximo <input type="number" min="0" max="30" class="eg-max" value="' + r.max + '" /></label>' +
    '</div>' +
    '<div class="eg-regra-acoes">' +
      '<button type="button" class="secundario mini eg-regra-padrao">Voltar ao padrão do grupo</button>' +
      '<button type="button" class="secundario mini eg-regra-ok">Pronto</button>' +
    '</div>';
  const seg = box.querySelectorAll(".filtro-chip");
  seg.forEach((b) => b.addEventListener("click", () => {
    seg.forEach((x) => x.classList.toggle("ativo", x === b));
    if (b.dataset.egObrig === "1" && (parseInt(box.querySelector(".eg-min").value, 10) || 0) < 1) {
      box.querySelector(".eg-min").value = 1;   // obrigatório pede ao menos 1
    }
  }));
  box.querySelector(".eg-regra-padrao").addEventListener("click", () => {
    delete editorGrupos[i].obrigatorio;
    delete editorGrupos[i].min;
    delete editorGrupos[i].max;
    egRegraAberta = -1;
    renderEditorGrupos();
  });
  box.querySelector(".eg-regra-ok").addEventListener("click", () => {
    const obrigatorio = box.querySelector('.filtro-chip[data-eg-obrig="1"]').classList.contains("ativo");
    let min = Math.max(0, parseInt(box.querySelector(".eg-min").value, 10) || 0);
    let max = Math.max(0, parseInt(box.querySelector(".eg-max").value, 10) || 0);
    if (obrigatorio && min < 1) min = 1;
    if (min > g.opcoes.length) min = g.opcoes.length;
    if (max > 0 && max < min) max = min;
    editorGrupos[i].obrigatorio = obrigatorio;
    editorGrupos[i].min = min;
    editorGrupos[i].max = max;
    egRegraAberta = -1;
    renderEditorGrupos();
  });
  return box;
}


// ---- Modal "Usar grupo da biblioteca" ----
function egAbrirVincular() {
  $("vincularTitulo").textContent = egSubTipo === "complemento" ? "Usar complemento da biblioteca" : "Usar composição da biblioteca";
  vincMarcados = editorGrupos.map((v) => String(v.id));
  $("vincularBusca").value = "";
  renderVincularLista();
  $("vincularOverlay").style.display = "flex";
}

function egFecharVincular() { $("vincularOverlay").style.display = "none"; }

function renderVincularLista() {
  const cont = $("vincularLista");
  const busca = ($("vincularBusca").value || "").trim().toLowerCase();
  // Só os grupos da aba atual: composição e complemento não se misturam.
  const bib = Grupos.normalizarBiblioteca((cardapioAtual && cardapioAtual.grupos) || [])
    .filter((g) => g.tipo === egSubTipo);
  const lista = bib.filter((g) => !busca
    || (g.nome || "").toLowerCase().indexOf(busca) >= 0
    || g.opcoes.some((o) => o.nome.toLowerCase().indexOf(busca) >= 0));
  if (!lista.length) {
    cont.innerHTML = bib.length
      ? '<p class="editor-dica">Nenhum grupo encontrado com essa busca.</p>'
      : '<p class="editor-dica">Nenhum grupo deste tipo na biblioteca ainda. Feche aqui e use "Criar grupo novo".</p>';
    return;
  }
  cont.innerHTML = lista.map((g) =>
    '<label class="vinc-item"><input type="checkbox" class="vinc-chk" value="' + escapar(g.id) + '"' +
    (vincMarcados.indexOf(g.id) >= 0 ? " checked" : "") + ' />' +
    '<span class="eg-info"><span class="eg-nome">' + escapar(g.nome) + '</span>' +
    '<span class="eg-resumo">' + escapar(grpTextoRegra(g.padrao, g.tipo) + " · " + egResumoGrupo(g)) + '</span></span></label>'
  ).join("");
  cont.querySelectorAll(".vinc-chk").forEach((c) => c.addEventListener("change", () => {
    const i = vincMarcados.indexOf(c.value);
    if (c.checked && i < 0) vincMarcados.push(c.value);
    if (!c.checked && i >= 0) vincMarcados.splice(i, 1);
  }));
}

// Confirma mantendo a ORDEM já definida no produto; grupo novo entra no fim.
// Só mexe nos vínculos da ABA ATUAL: desmarcar aqui não pode derrubar o outro tipo.
function egConfirmarVincular() {
  const bib = egBiblioteca();
  const daAba = (v) => { const g = bib[String(v && v.id)]; return g && g.tipo === egSubTipo; };
  const mantidos = editorGrupos.filter((v) => !daAba(v) || vincMarcados.indexOf(String(v.id)) >= 0);
  const jaTem = mantidos.map((v) => String(v.id));
  vincMarcados.forEach((id) => { if (jaTem.indexOf(id) < 0) mantidos.push({ id: id }); });
  editorGrupos = mantidos;
  egRegraAberta = -1;
  egFecharVincular();
  renderEditorGrupos();
}

$("btnVincularGrupo").addEventListener("click", egAbrirVincular);
$("vincularCancelar").addEventListener("click", egFecharVincular);
$("vincularConfirmar").addEventListener("click", egConfirmarVincular);
$("vincularOverlay").addEventListener("click", (e) => { if (e.target === $("vincularOverlay")) egFecharVincular(); });
document.addEventListener("keydown", (e) => {   // Esc fecha só o modal; o editor atrás fica
  if (e.key === "Escape" && $("vincularOverlay").style.display === "flex") { e.preventDefault(); egFecharVincular(); }
});
$("vincularBusca").addEventListener("input", renderVincularLista);
$("btnCriarGrupoNoItem").addEventListener("click", (e) => {
  egVincularAoSalvar = true;               // ao salvar a gaveta, já entra neste produto
  grpTipoNovo = egSubTipo;                 // nasce do tipo da aba em que o dono está
  grpAbrirGaveta(null, e.currentTarget);
});
$("egSubTabs").querySelectorAll(".filtro-chip").forEach((b) => b.addEventListener("click", () => {
  egSubTipo = b.dataset.egTipo;
  egRegraAberta = -1;
  $("egSubTabs").querySelectorAll(".filtro-chip").forEach((x) => x.classList.toggle("ativo", x === b));
  renderEditorGrupos();
}));

// Padroniza o nome do produto ao sair do campo (Title Case PT-BR; assistivo — o save lê este valor).
$("editor-nome").addEventListener("blur", (e) => { e.target.value = Texto.tituloPt(e.target.value); });

// ---- Variações: opções com preço E estoque próprios (ex.: sabores de refrigerante) ----
// Margem = (venda − custo) ÷ venda. Sem custo ou sem preço, fica em branco.
function varMargemTxt(v) {
  const preco = Number(v.preco) || 0;
  const custo = Number(v.precoCusto) || 0;
  if (!(preco > 0) || !(custo > 0)) return "–";
  return Math.round(((preco - custo) / preco) * 100) + "%";
}

function renderEditorVariacoes() {
  const container = $("editor-variacoes-builder");
  container.innerHTML = "";
  if (editorVariacoes.length) {
    const cab = document.createElement("div");
    cab.className = "var-linha var-cab";
    cab.setAttribute("aria-hidden", "true");
    cab.innerHTML = '<span class="var-nome">Nome</span><span class="var-cab-preco">Venda</span>' +
      '<span class="var-cab-preco">Custo</span><span class="var-margem">Margem</span>' +
      '<span class="var-est">Estoque</span><span class="var-estmin">Mín.</span>';
    container.appendChild(cab);
  }
  editorVariacoes.forEach((v, vi) => {
    const div = document.createElement("div");
    div.className = "var-linha";
    div.innerHTML = `
      <input class="var-nome" placeholder="Nome (ex.: Coca-Cola)" aria-label="Nome da variação" value="${escapar(v.nome || "")}" data-vi="${vi}" />
      <div class="opc-preco-wrap"><span class="opc-rs">R$</span>
        <input type="text" inputmode="numeric" class="opc-preco var-preco" placeholder="0,00" aria-label="Preço de venda" value="${v.preco ? Dinheiro.formatar(v.preco) : ""}" data-vi="${vi}" /></div>
      <div class="opc-preco-wrap"><span class="opc-rs">R$</span>
        <input type="text" inputmode="numeric" class="opc-preco var-custo" placeholder="Custo" aria-label="Custo" title="Custo por unidade. Atualiza sozinho quando você registra uma entrada com preço." value="${v.precoCusto ? Dinheiro.formatar(Estoque.arredondar2(v.precoCusto)) : ""}" data-vi="${vi}" /></div>
      <span class="var-margem" data-vi="${vi}" title="Margem = (venda − custo) ÷ venda">${varMargemTxt(v)}</span>
      <input class="var-est" inputmode="numeric" placeholder="Ilimitado" title="Estoque desta opção (em branco = ilimitado)" value="${escapar(v.estoque != null ? String(v.estoque) : "")}" data-vi="${vi}" />
      <input class="var-estmin" inputmode="numeric" placeholder="Mín." title="Estoque mínimo (alerta de 'baixo')" value="${escapar(v.estoqueMinimo != null ? String(v.estoqueMinimo) : "")}" data-vi="${vi}" />
      <button type="button" class="var-order" data-vi="${vi}" data-dir="up" aria-label="Subir" title="Subir"${vi === 0 ? ' disabled' : ''}>
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
      </button>
      <button type="button" class="var-order" data-vi="${vi}" data-dir="down" aria-label="Descer" title="Descer"${vi === editorVariacoes.length - 1 ? ' disabled' : ''}>
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <button type="button" class="perigo mini var-del" data-vi="${vi}" aria-label="Remover">${ICO_LIXEIRA}</button>
    `;
    container.appendChild(div);
  });
  container.querySelectorAll(".var-order").forEach((el) =>
    el.addEventListener("click", (e) => {
      const vi = +e.currentTarget.dataset.vi;
      const dir = e.currentTarget.dataset.dir;
      const target = dir === "up" ? vi - 1 : vi + 1;
      if (target < 0 || target >= editorVariacoes.length) return;
      [editorVariacoes[vi], editorVariacoes[target]] = [editorVariacoes[target], editorVariacoes[vi]];
      renderEditorVariacoes();
      const inputs = container.querySelectorAll(".var-nome");
      if (inputs[target]) inputs[target].focus();
    })
  );
  container.querySelectorAll(".var-nome").forEach((el) => {
    el.addEventListener("input", (e) => { editorVariacoes[+e.target.dataset.vi].nome = e.target.value; });
    el.addEventListener("blur", (e) => { const val = Texto.tituloPt(e.target.value); e.target.value = val; editorVariacoes[+e.target.dataset.vi].nome = val; });
  });
  const pintarMargem = (vi) => {
    const m = container.querySelector('.var-margem[data-vi="' + vi + '"]');
    if (m) m.textContent = varMargemTxt(editorVariacoes[vi]);
  };
  container.querySelectorAll(".var-preco").forEach((el) => {
    Dinheiro.mascarar(el);
    el.addEventListener("input", (e) => { editorVariacoes[+e.target.dataset.vi].preco = Dinheiro.valor(e.target); pintarMargem(+e.target.dataset.vi); });
  });
  // Custo vazio = sem custo (remove). O valor exibido tem 2 casas; se o dono não
  // mexer, `custoMudou` não carimba e o servidor mantém as 6 casas do banco.
  container.querySelectorAll(".var-custo").forEach((el) => {
    Dinheiro.mascarar(el);
    el.addEventListener("input", (e) => {
      const vi = +e.target.dataset.vi;
      const c = Dinheiro.valor(e.target);
      if (c > 0) editorVariacoes[vi].precoCusto = c; else delete editorVariacoes[vi].precoCusto;
      pintarMargem(vi);
    });
  });
  container.querySelectorAll(".var-est").forEach((el) =>
    el.addEventListener("input", (e) => { editorVariacoes[+e.target.dataset.vi].estoque = e.target.value; })
  );
  container.querySelectorAll(".var-estmin").forEach((el) =>
    el.addEventListener("input", (e) => { editorVariacoes[+e.target.dataset.vi].estoqueMinimo = e.target.value; })
  );
  container.querySelectorAll(".var-del").forEach((el) =>
    el.addEventListener("click", (e) => { editorVariacoes.splice(+e.currentTarget.dataset.vi, 1); renderEditorVariacoes(); })
  );
  atualizarEstoquePaiUI();
}

// Quando o item TEM variações, o estoque é controlado por opção — o campo de estoque do
// PAI não afeta os sabores. Desabilita e explica, matando a confusão pai×variação.
function atualizarEstoquePaiUI() {
  const temVar = editorVariacoes.length > 0;
  const inp = $("editor-estoque"), min = $("editor-estoque-min");
  if (inp) { inp.disabled = temVar; if (temVar) inp.value = ""; }
  if (min) { min.disabled = temVar; if (temVar) min.value = ""; }
  if ($("editor-estoque-var-nota")) $("editor-estoque-var-nota").hidden = !temVar;
  if ($("editor-estoque-ilim-dica")) $("editor-estoque-ilim-dica").hidden = temVar;
}

$("editor-var-add").addEventListener("click", () => {
  editorVariacoes.push({ id: novoVarId(), nome: "", preco: 0 });
  renderEditorVariacoes();
  const inputs = $("editor-variacoes-builder").querySelectorAll(".var-nome");
  if (inputs.length) inputs[inputs.length - 1].focus();
});

$("btnAddCategoria").addEventListener("click", () => {
  // Categorias são geridas na tela Categorias. Aqui só leva pra lá e já inicia uma nova.
  // (Categoria só aparece na lista de itens quando um produto for vinculado a ela.)
  const nav = document.querySelector('nav button[data-aba="categorias"]');
  if (nav) nav.click();
  const add = $("btnNovaCategoria");
  if (add) add.click();
});

$("btnNovoItem").addEventListener("click", () => {
  if (cardapioAtual.categorias.length === 0) {
    toast("Crie uma categoria antes de adicionar itens.", "erro");
    return;
  }
  abrirEditorItem(0, -1);
});

$("btnSalvarCardapio").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = "Salvando...";
  try {
    const r = await api("PUT", "/api/cardapio", cardapioAtual);
    if (!r) return; // 401 já redirecionou para o login
    if (r.ok) { toast("Cardápio salvo! Já está valendo para os clientes."); return; }
    // A mensagem do servidor vai INTEIRA para o dono: "Cardápio grande demais."
    // diz o que fazer, um "erro ao salvar" genérico não. Sem este aviso o botão
    // só voltava ao normal, ele concluía que salvou, seguia editando — e nada
    // persistia. Era a única ação importante do painel que falhava calada.
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível salvar o cardápio. Tente de novo.", "erro");
  } catch (_) {
    // `api()` LANÇA quando o fetch falha (rede caindo no meio do movimento).
    toast("Sem conexão com o servidor. O cardápio NÃO foi salvo — confira a internet e tente de novo.", "erro");
  } finally {
    // No `finally` porque a exceção acima pulava estas duas linhas e deixava o
    // botão preso em "Salvando..." até recarregar a página.
    btn.disabled = false;
    btn.textContent = "Salvar cardápio";
  }
});

// ============================================================
// CONFIGURAÇÕES
// ============================================================
const DIAS_SEMANA = [
  { key: "seg", label: "Segunda" },
  { key: "ter", label: "Terça" },
  { key: "qua", label: "Quarta" },
  { key: "qui", label: "Quinta" },
  { key: "sex", label: "Sexta" },
  { key: "sab", label: "Sábado" },
  { key: "dom", label: "Domingo" },
];

function renderHorarios() {
  const tbody = $("horariosBody");
  if (!tbody) return;
  const horarios = configAtual.horarios || {};
  tbody.innerHTML = "";
  for (const { key, label } of DIAS_SEMANA) {
    const h = horarios[key] || { abre: "11:00", fecha: "22:00", fechado: false };
    const fechado = !!h.fechado;
    const tr = document.createElement("tr");
    tr.className = "hor-linha" + (fechado ? " hor-fechado" : "");
    tr.innerHTML = `
      <td class="hor-dia" data-label="Dia">${label}</td>
      <td data-label="Abre"><input type="time" id="h_abre_${key}" class="hor-time" value="${escapar(h.abre || "11:00")}" ${fechado ? "disabled" : ""} /></td>
      <td data-label="Fecha"><input type="time" id="h_fecha_${key}" class="hor-time" value="${escapar(h.fecha || "22:00")}" ${fechado ? "disabled" : ""} /></td>
      <td data-label="Fechado" class="hor-fechado-cel"><label class="switch"><input type="checkbox" id="h_fechado_${key}" ${fechado ? "checked" : ""} /></label></td>`;
    tbody.appendChild(tr);
    tr.querySelector(`#h_fechado_${key}`).addEventListener("change", (e) => {
      const isFechado = e.target.checked;
      tr.querySelector(`#h_abre_${key}`).disabled = isFechado;
      tr.querySelector(`#h_fecha_${key}`).disabled = isFechado;
      tr.classList.toggle("hor-fechado", isFechado);
    });
  }
}

function lerHorariosDoDOM() {
  const horarios = {};
  for (const { key } of DIAS_SEMANA) {
    horarios[key] = {
      abre:    ($(`h_abre_${key}`)  || {}).value || "11:00",
      fecha:   ($(`h_fecha_${key}`) || {}).value || "22:00",
      fechado: !!($(`h_fechado_${key}`) || {}).checked,
    };
  }
  return horarios;
}

// Texto pt-BR do horário, gerado da tabela (campo read-only). Mora em
// public/horario.js porque o bot manda o mesmo texto ao cliente na mensagem de
// "fechado" — eram dois algoritmos idênticos escritos em lugares diferentes.
function resumirHorarios(horarios) {
  return Horario.textoHorario(horarios);
}

function preencherConfig() {
  const c = configAtual;
  if (!c.restaurante) c.restaurante = {};
  if (!c.atendimento) c.atendimento = {};
  if (!c.mensagens) c.mensagens = {};
  $("cfgNome").value = c.restaurante.nome || "";
  $("cfgTelefone").value = c.restaurante.telefone || "";
  $("cfgMostrarTelefone").checked = c.restaurante.ocultarTelefonePublico !== true;
  $("cfgMostrarEndereco").checked = c.restaurante.ocultarEnderecoPublico !== true;
  // Identidade visual (capa + logo do cardápio web)
  identCapaUrl = c.restaurante.capa || "";
  identLogoUrl = c.restaurante.logo || "";
  atualizarPreviewIdentidade();
  // Texto de horário é gerado automaticamente da tabela (campo read-only).
  $("cfgHorario").value = resumirHorarios(c.horarios || {}) || c.restaurante.horario || "";
  // Endereço estruturado (CEP + autofill). Tenants antigos só têm a string `endereco`.
  const r = c.restaurante;
  $("cfgCep").value = r.cep || "";
  $("cfgLogradouro").value = r.logradouro || "";
  $("cfgNumero").value = r.numero || "";
  $("cfgBairro").value = r.bairro || "";
  $("cfgComplemento").value = r.complemento || "";
  $("cfgCidade").value = r.cidade || "";
  $("cfgUf").value = r.uf || "";
  const temEstrut = !!(r.logradouro || r.cidade || r.cep);
  const cepHint = $("cfgEnderecoHint");
  if (cepHint) {
    cepHint.className = "cep-hint";
    cepHint.textContent = (!temEstrut && r.endereco)
      ? `Endereço atual: ${r.endereco}. Preencha o CEP para atualizar.`
      : "Digite o CEP para preencher o endereço automaticamente.";
  }
  $("cfgAberto").checked = !!c.atendimento.aberto;
  $("cfgTempo").value = c.atendimento.tempoEstimado || "";
  Dinheiro.setValor("cfgTaxaEntrega", c.atendimento.taxaEntrega || 0);
  // Modo de frete (Entrega): "fixo" (padrão) | "raio". Gating do raio em renderEntregaModo.
  const modo = (c.frete && c.frete.modo) || "fixo";
  const radioModo = document.querySelector(`input[name="freteModo"][value="${modo}"]`);
  if (radioModo) radioModo.checked = true;
  // Config do frete por raio (faixas + fora-da-área).
  const raioCfg = (c.frete && c.frete.raio) || {};
  faixasFrete = Array.isArray(raioCfg.faixas)
    ? raioCfg.faixas.map((f) => ({ ini: Number(f.ini) || 0, fim: Number(f.fim) || 0, valor: Number(f.valor) || 0 }))
    : [];
  if ($("freteForaArea")) $("freteForaArea").value = raioCfg.foraDaArea === "bloqueia" ? "bloqueia" : "retirada";
  renderFaixas();
  const bairroCfg = (c.frete && c.frete.bairro) || {};
  bairrosFrete = Array.isArray(bairroCfg.faixas)
    ? bairroCfg.faixas.map((b) => ({ nome: String(b.nome || ""), valor: Number(b.valor) || 0 }))
    : [];
  if ($("freteBairroForaArea")) $("freteBairroForaArea").value = bairroCfg.foraDaArea === "bloqueia" ? "bloqueia" : "retirada";
  renderBairros();
  renderEntregaModo();
  $("cfgBoasVindas").value = c.mensagens.boasVindas || "";
  $("cfgBoasVindasRetorno").value = c.mensagens.boasVindasRetorno || "";
  $("cfgFechado").value = c.mensagens.fechado || "";
  $("cfgAtendente").value = c.mensagens.atendente || "";
  $("cfgDespedida").value = c.mensagens.despedida || "";
  $("cfgConfirmado").value = c.mensagens.pedidoConfirmado || "";
  $("cfgMsgProntoEntrega").value  = c.mensagens?.pedidoPronto?.entrega  || "";
  $("cfgMsgProntoRetirada").value = c.mensagens?.pedidoPronto?.retirada || "";
  const realAberto = lojaAbertaAgora(c);
  atualizarBadgeAtendimento(realAberto);
  atualizarStatusConfig(!!c.atendimento.aberto);
  atualizarChipStatus(realAberto);
  renderHorarios();
  renderPagamentos();
  renderComprovantesCaixa();
  renderImpressoraGate(); // sub-aba Impressora: Completo vê o download; Essencial, o upsell
}

// Rótulo da chave (ABERTO/FECHADO PARA PEDIDOS) — reflete só a posição do toggle manual.
function atualizarStatusConfig(toggleAberto) {
  const lbl = $("cfgAbertoLabel");
  if (lbl) lbl.textContent = toggleAberto ? "ABERTO PARA PEDIDOS" : "FECHADO PARA PEDIDOS";
}

// Chip "Status:" do topo — reflete o estado REAL agora (toggle E horário), mesma
// fonte do badge do header, pra os dois nunca se contradizerem.
function atualizarChipStatus(real) {
  const chip = $("cfgStatusChip");
  if (chip) {
    chip.textContent = real ? "Aberto" : "Fechado";
    chip.className = "cfg-status-chip " + (real ? "aberto" : "fechado");
  }
}

// Formas de pagamento: conjunto FIXO (só liga/desliga por toggle). A lista vem de
// public/pagamentos.js, que é quem o servidor consulta para aceitar a venda. Aqui
// havia uma cópia da mesma lista "espelhando a ordem canônica": esta é a tela que
// decide o que o tenant pode ligar, então uma divergência sairia oferecendo forma
// que o servidor recusa (foi assim o incidente do PDV com dado legado).
const FORMA_SUB = {};
// Ícones SVG por forma (design system). Cartão de Crédito/Débito compartilham o cartão.
const ICO_CARTAO = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>';
const FORMA_ICONE = {
  "Dinheiro": '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
  "PIX": '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  "Cartão de Crédito": ICO_CARTAO,
  "Cartão de Débito": ICO_CARTAO,
};

function renderPagamentos() {
  const cont = $("pagamentosContainer");
  cont.innerHTML = "";
  if (!Array.isArray(configAtual.pagamentos)) configAtual.pagamentos = [];
  const ligadas = new Set(configAtual.pagamentos);
  Pagamentos.FORMAS_PAGAMENTO.forEach((forma) => {
    const card = document.createElement("label");
    card.className = "cfg-pag-card" + (ligadas.has(forma) ? " on" : "");
    const sub = FORMA_SUB[forma] ? `<span class="cfg-pag-sub">${FORMA_SUB[forma]}</span>` : "";
    card.innerHTML =
      `<span class="cfg-pag-ico">${FORMA_ICONE[forma] || ""}</span>` +
      `<span class="cfg-pag-texto"><span class="cfg-pag-nome">${escapar(forma)}</span>${sub}</span>` +
      `<span class="switch"><input type="checkbox" data-forma="${forma}"${ligadas.has(forma) ? " checked" : ""}></span>`;
    cont.appendChild(card);
  });
  cont.querySelectorAll("[data-forma]").forEach((el) =>
    el.addEventListener("change", () => {
      const set = new Set(configAtual.pagamentos);
      if (el.checked) set.add(el.dataset.forma);
      else set.delete(el.dataset.forma);
      configAtual.pagamentos = Pagamentos.FORMAS_PAGAMENTO.filter((f) => set.has(f)); // mantém a ordem canônica
      el.closest(".cfg-pag-card").classList.toggle("on", el.checked);
    })
  );
}

function configCaixaComprovantes() {
  if (!configAtual.impressao || typeof configAtual.impressao !== "object" || Array.isArray(configAtual.impressao)) {
    configAtual.impressao = {};
  }
  if (!configAtual.impressao.caixa || typeof configAtual.impressao.caixa !== "object" || Array.isArray(configAtual.impressao.caixa)) {
    configAtual.impressao.caixa = {};
  }
  return configAtual.impressao.caixa;
}

function setToggleComprovanteCaixa(id, ligado) {
  const el = $(id);
  if (!el) return;
  el.checked = !!ligado;
  const card = el.closest(".cfg-toggle-card");
  if (card) card.classList.toggle("on", !!ligado);
}

function renderComprovantesCaixa() {
  const c = configCaixaComprovantes();
  setToggleComprovanteCaixa("cfgImpCaixaSuprimento", c.suprimento === true);
  setToggleComprovanteCaixa("cfgImpCaixaSangria", c.sangria === true);
  setToggleComprovanteCaixa("cfgImpCaixaCancelamento", c.cancelamento === true);
}

function lerComprovantesCaixaDoDOM() {
  return {
    suprimento: !!(($("cfgImpCaixaSuprimento") || {}).checked),
    sangria: !!(($("cfgImpCaixaSangria") || {}).checked),
    cancelamento: !!(($("cfgImpCaixaCancelamento") || {}).checked),
  };
}

["cfgImpCaixaSuprimento", "cfgImpCaixaSangria", "cfgImpCaixaCancelamento"].forEach((id) => {
  const el = $(id);
  if (!el) return;
  el.addEventListener("change", () => {
    const card = el.closest(".cfg-toggle-card");
    if (card) card.classList.toggle("on", el.checked);
  });
});

// Recalcula AO VIVO o texto de horário (campo read-only) e o badge a partir da
// tabela de horários + toggle. O texto é gerado automaticamente — sem botão.
function sincronizarHorario() {
  const horarios = lerHorariosDoDOM();
  $("cfgHorario").value = resumirHorarios(horarios);
  const real = lojaAbertaAgora({ atendimento: { aberto: $("cfgAberto").checked }, horarios });
  atualizarBadgeAtendimento(real);
  atualizarChipStatus(real);
}

$("cfgAberto").addEventListener("change", (e) => {
  sincronizarHorario();
  atualizarStatusConfig(e.target.checked);
});

// Editar a tabela de horários atualiza o texto exibido ao cliente e o badge.
$("horariosBody").addEventListener("input", sincronizarHorario);
$("horariosBody").addEventListener("change", sincronizarHorario);

async function carregarConfig() {
  const r = await api("GET", "/api/config");
  if (r) { configAtual = await r.json(); preencherConfig(); marcarConfigLimpa(); }
}

// ---- Barra Descartar/Salvar: só aparece quando há alteração de verdade ----
// Compara o estado atual dos campos com o retrato tirado ao carregar/salvar. Ficam
// de fora a sub-aba Conexão (não tem o que salvar), os formulários da conta
// (e-mail, senha, exclusão: cada um tem o próprio botão) e os inputs de arquivo
// (a capa e a logo entram pelas URLs, que são o que o salvar grava).
let configEstadoSalvo = null;
function estadoFormConfig() {
  const partes = [identCapaUrl, identLogoUrl];
  document.querySelectorAll("#aba-config .cfg-sub:not(#cfg-sub-conexao)").forEach((sub) => {
    sub.querySelectorAll("input, select, textarea").forEach((el) => {
      if (el.type === "file" || el.closest(".cfg-conta-form")) return;
      partes.push(el.type === "checkbox" || el.type === "radio" ? (el.checked ? "1" : "0") : el.value);
    });
  });
  return JSON.stringify(partes);
}
function atualizarBarraConfig() {
  const barra = document.querySelector("#aba-config .cfg-barra");
  if (!barra) return;
  const sub = (document.querySelector(".cfg-subnav button.ativo") || {}).dataset?.sub;
  const sujo = configEstadoSalvo !== null && estadoFormConfig() !== configEstadoSalvo;
  barra.hidden = !sujo || sub === "conexao";
}
function marcarConfigLimpa() {
  configEstadoSalvo = estadoFormConfig();
  atualizarBarraConfig();
}
// Re-renderizações tardias (ex.: gating por plano) não contam como edição.
function rebaseConfigSeLimpa() {
  if (configEstadoSalvo !== null && $("aba-config").querySelector(".cfg-barra").hidden) marcarConfigLimpa();
}
["input", "change"].forEach((ev) => $("aba-config").addEventListener(ev, atualizarBarraConfig));
// Botões que mudam a lista sem digitar (adicionar/remover faixa, bairro, imagem).
$("aba-config").addEventListener("click", () => setTimeout(atualizarBarraConfig, 0));

// Máscara/busca de CEP (ViaCEP) no campo de endereço das Configurações.
if (window.EnderecoCep) {
  EnderecoCep.ligarBuscaCep({
    cep: "cfgCep", hint: "cfgEnderecoHint",
    logradouro: "cfgLogradouro", numero: "cfgNumero",
    bairro: "cfgBairro", cidade: "cfgCidade", uf: "cfgUf",
  });
}

// Máscara monetária (centavos primeiro) nos campos de dinheiro estáticos.
if (window.Dinheiro) {
  Dinheiro.mascarar("cfgTaxaEntrega");
  Dinheiro.mascarar("cfgTaxaEntregaPausado");
  Dinheiro.mascarar("editor-preco");
  Dinheiro.mascarar("editor-preco-custo");
}

$("btnDescartarConfig").addEventListener("click", async () => {
  await carregarConfig();
  toast("Alterações descartadas.");
});

$("btnSalvarConfig").addEventListener("click", async (e) => {
  configAtual.restaurante.nome = $("cfgNome").value;
  configAtual.restaurante.telefone = $("cfgTelefone").value;
  configAtual.restaurante.ocultarTelefonePublico = !$("cfgMostrarTelefone").checked;
  configAtual.restaurante.ocultarEnderecoPublico = !$("cfgMostrarEndereco").checked;
  // Identidade visual (capa + logo do cardápio web)
  configAtual.restaurante.capa = identCapaUrl || "";
  configAtual.restaurante.logo = identLogoUrl || "";
  // Horário exibido ao cliente é sempre o gerado da tabela (auto).
  configAtual.restaurante.horario = resumirHorarios(lerHorariosDoDOM());
  // Endereço: recompõe a string a partir dos campos estruturados. Se nenhum
  // estiver preenchido, preserva o endereço atual (não apaga legados).
  const endStruct = {
    cep:         $("cfgCep").value.trim(),
    logradouro:  $("cfgLogradouro").value.trim(),
    numero:      $("cfgNumero").value.trim(),
    bairro:      $("cfgBairro").value.trim(),
    complemento: $("cfgComplemento").value.trim(),
    cidade:      $("cfgCidade").value.trim(),
    uf:          $("cfgUf").value.trim().toUpperCase(),
  };
  if (endStruct.logradouro || endStruct.cidade || endStruct.cep) {
    Object.assign(configAtual.restaurante, endStruct);
    configAtual.restaurante.endereco = EnderecoCep.comporEndereco(endStruct);
  }
  configAtual.atendimento.aberto = $("cfgAberto").checked;
  configAtual.atendimento.tempoEstimado = $("cfgTempo").value;
  configAtual.atendimento.taxaEntrega = Dinheiro.valor("cfgTaxaEntrega");
  // Modo de frete. O modo marcado é GUARDADO mesmo fora do Completo (feature 001):
  // quem decide o que é cobrado é o servidor, pelo plano de agora, e o raio/bairro
  // volta a valer no Completo. Antes isto trocava para "fixo" em silêncio e a
  // escolha do dono sumia. Fora do Completo as faixas ficam ocultas na tela, então
  // não são relidas do DOM: preserva as que já estão na config.
  const modoSel = (document.querySelector('input[name="freteModo"]:checked') || {}).value || "fixo";
  if (!configAtual.frete) configAtual.frete = {};
  configAtual.frete.modo = ["raio", "bairro"].includes(modoSel) ? modoSel : "fixo";
  const completo = planoAtual === "completo";
  if (completo && configAtual.frete.modo === "raio") {
    if (!configAtual.frete.raio) configAtual.frete.raio = {};
    configAtual.frete.raio.faixas = lerFaixasDoDOM();           // coordEmpresa/enderecoBase: o servidor preenche
    configAtual.frete.raio.foraDaArea = (($("freteForaArea") || {}).value === "bloqueia") ? "bloqueia" : "retirada";
  } else if (completo && configAtual.frete.modo === "bairro") {
    if (!configAtual.frete.bairro) configAtual.frete.bairro = {};
    configAtual.frete.bairro.faixas = lerBairrosDoDOM();
    configAtual.frete.bairro.foraDaArea = (($("freteBairroForaArea") || {}).value === "bloqueia") ? "bloqueia" : "retirada";
  }
  configAtual.horarios = lerHorariosDoDOM();
  configAtual.mensagens.boasVindas = $("cfgBoasVindas").value;
  configAtual.mensagens.boasVindasRetorno = $("cfgBoasVindasRetorno").value;
  configAtual.mensagens.fechado = $("cfgFechado").value;
  configAtual.mensagens.atendente = $("cfgAtendente").value;
  configAtual.mensagens.despedida = $("cfgDespedida").value;
  configAtual.mensagens.pedidoConfirmado = $("cfgConfirmado").value;
  if (!configAtual.mensagens.pedidoPronto) configAtual.mensagens.pedidoPronto = {};
  configAtual.mensagens.pedidoPronto.entrega  = $("cfgMsgProntoEntrega").value;
  configAtual.mensagens.pedidoPronto.retirada = $("cfgMsgProntoRetirada").value;
  configCaixaComprovantes();
  configAtual.impressao.caixa = lerComprovantesCaixaDoDOM();
  // A config física da impressora (serial/corte/sem-acento) vive no app agente; o
  // painel só decide quais comprovantes de caixa o servidor deve enfileirar.
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = "Salvando...";
  try {
    const r = await api("PUT", "/api/config", configAtual);
    if (!r) return; // 401 já redirecionou
    if (r.ok) {
      let aviso = null;
      try { aviso = (await r.json()).avisoFrete; } catch (_) { /* sem corpo */ }
      toast(aviso ? "Configurações salvas. " + aviso : "Configurações salvas!");
      marcarConfigLimpa();
      return;
    }
    // Mesma regra do salvar cardápio: a mensagem do servidor diz o que corrigir.
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível salvar as configurações. Tente de novo.", "erro");
  } catch (_) {
    toast("Sem conexão com o servidor. As configurações NÃO foram salvas.", "erro");
  } finally {
    // `api()` lança quando o fetch falha; sem o finally o botão ficava preso.
    btn.disabled = false;
    btn.textContent = "Salvar alterações";
  }
});

// ---- Sub-abas das Configurações (Empresa × Bot) ----
document.querySelectorAll(".cfg-subnav button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".cfg-subnav button").forEach((b) => { b.classList.remove("ativo"); b.setAttribute("aria-selected", "false"); });
    document.querySelectorAll(".cfg-sub").forEach((s) => s.classList.remove("ativa"));
    btn.classList.add("ativo");
    btn.setAttribute("aria-selected", "true");
    $("cfg-sub-" + btn.dataset.sub).classList.add("ativa");
    if (btn.dataset.sub === "conexao") atualizarStatus();
    atualizarBarraConfig();
    // Entregas desligadas (taxa fixa zero com frete avançado pausado): foco no
    // campo que resolve, como no protótipo aprovado.
    if (btn.dataset.sub === "entrega" && $("fretePausado") && !$("fretePausadoPainel").hidden && $("fretePausado").classList.contains("alerta")) {
      $("cfgTaxaEntregaPausado").focus();
    }
  });
});

// ---- Aba Entrega: modo de frete (fixo | raio) + gating do raio por plano ----
// "Frete por raio" é feature do Plano Completo: pro Essencial aparece com cadeado.
// Raio/bairro salvo fora do Completo fica PAUSADO (feature 001): no lugar do
// upsell aparece a faixa que diz a taxa fixa que vale hoje e traz o campo dela,
// para o dono ajustar sem trocar o modo (trocar apagaria a escolha guardada).
function renderEntregaModo() {
  const completo = planoAtual === "completo";
  // Cadeado nos dois modos avançados (raio e bairro).
  [["freteRaioLock", "freteModoRaioLabel"], ["freteBairroLock", "freteModoBairroLabel"]].forEach(([lockId, labelId]) => {
    const lock = $(lockId), label = $(labelId);
    if (lock) lock.hidden = completo;
    if (label) label.classList.toggle("bloqueado", !completo);
  });

  const modoVisual = (document.querySelector('input[name="freteModo"]:checked') || {}).value || "fixo";
  // Destaque do card selecionado por classe (não :has, que reavalia o documento
  // inteiro a cada toggle de checkbox e causava flicker no modal).
  document.querySelectorAll(".cfg-frete-modo").forEach((el) => {
    const r = el.querySelector('input[name="freteModo"]');
    el.classList.toggle("selecionado", !!(r && r.checked));
  });
  const painelFixo = $("fretePainelFixo");
  const painelRaio = $("fretePainelRaio");
  const painelBairro = $("fretePainelBairro");
  if (painelFixo) painelFixo.hidden = modoVisual !== "fixo";
  if (painelRaio) painelRaio.hidden = modoVisual !== "raio";
  if (painelBairro) painelBairro.hidden = modoVisual !== "bairro";
  // Dentro de cada modo avançado: Completo vê a config; Essencial vê o upsell.
  if ($("freteUpsell")) $("freteUpsell").hidden = completo;
  if ($("freteRaioConfig")) $("freteRaioConfig").hidden = !completo;
  if ($("freteBairroUpsell")) $("freteBairroUpsell").hidden = completo;
  if ($("freteBairroConfig")) $("freteBairroConfig").hidden = !completo;
  renderFretePausado(completo, modoVisual);
}

// Faixa do frete avançado pausado. Textos aprovados em
// _reversa_forward/001-downgrade-frete-avancado/textos.md.
function renderFretePausado(completo, modoVisual) {
  const painel = $("fretePausadoPainel");
  if (!painel) return;
  const pausado = !completo && (modoVisual === "raio" || modoVisual === "bairro");
  painel.hidden = !pausado;
  if (!pausado) return;
  // A faixa substitui o upsell do modo avançado (mesmo lugar, outra mensagem).
  if ($("fretePainelRaio")) $("fretePainelRaio").hidden = true;
  if ($("fretePainelBairro")) $("fretePainelBairro").hidden = true;
  const taxa = Dinheiro.valor("cfgTaxaEntrega") || 0;
  const nomeModo = modoVisual === "raio" ? "por raio" : "por bairro";
  const semTaxa = !(taxa > 0);
  $("fretePausado").classList.toggle("alerta", semTaxa);
  $("fretePausado").setAttribute("role", semTaxa ? "alert" : "status");
  $("fretePausadoTitulo").textContent = semTaxa ? "Suas entregas estão desligadas" : "Seu frete " + nomeModo + " está pausado";
  $("fretePausadoTexto").textContent = semTaxa
    ? "No Plano Essencial, a entrega cobra uma taxa fixa, e a sua está em branco. Preencha o valor para voltar a receber pedidos de entrega. A retirada continua funcionando."
    : "No Plano Essencial, toda entrega cobra a taxa fixa de " + Dinheiro.comPrefixo(taxa) + ". Suas faixas continuam salvas e voltam a valer quando você assinar o Completo.";
  // O campo da faixa espelha o campo da taxa fixa, que é o que o salvar lê.
  if (document.activeElement !== $("cfgTaxaEntregaPausado")) Dinheiro.setValor("cfgTaxaEntregaPausado", taxa);
}

// Os dois campos de taxa fixa (painel do frete fixo e faixa do pausado) são um
// valor só: digitar em um atualiza o outro e o texto da faixa.
if ($("cfgTaxaEntregaPausado")) {
  $("cfgTaxaEntregaPausado").addEventListener("input", () => {
    Dinheiro.setValor("cfgTaxaEntrega", Dinheiro.valor("cfgTaxaEntregaPausado") || 0);
    renderEntregaModo();
  });
}
if ($("cfgTaxaEntrega")) $("cfgTaxaEntrega").addEventListener("input", renderEntregaModo);
if ($("btnVerPlanosPausado")) $("btnVerPlanosPausado").addEventListener("click", () => abrirUpsell("freteRaio"));

document.querySelectorAll('input[name="freteModo"]').forEach((r) => {
  r.addEventListener("change", renderEntregaModo);
});
// Essencial: clicar na opção "Frete por raio"/"Frete por bairro" (bloqueadas) abre o
// card de upgrade em vez de selecionar — preventDefault impede o rádio de marcar.
if ($("freteModoRaioLabel")) {
  $("freteModoRaioLabel").addEventListener("click", (e) => {
    if (planoAtual !== "completo") { e.preventDefault(); abrirUpsell("freteRaio"); }
  });
}
if ($("freteModoBairroLabel")) {
  $("freteModoBairroLabel").addEventListener("click", (e) => {
    if (planoAtual !== "completo") { e.preventDefault(); abrirUpsell("bairro"); }
  });
}

// ---- Sub-aba Impressora: Completo vê o download do agente; Essencial vê o upsell ----
function renderImpressoraGate() {
  const completo = planoAtual === "completo";
  const lock = $("impressoraLock");
  const app = $("impressora-app");
  if (lock) lock.hidden = completo;
  if (app) app.hidden = !completo;
}

if ($("btnVerPlanosImpressora")) {
  $("btnVerPlanosImpressora").addEventListener("click", () => {
    abrirUpsell("impressao");
  });
}

// ================= Caixa (Plano Completo) =================
// Exibição BR sem prefixo, padrão único (dinheiro.js) — "1.234,56" com milhar.
// Preserva o sinal (o util usa Math.abs); os chamadores que já põem "−R$" passam positivo.
function fmtBRn(n) { n = Number(n) || 0; return (n < 0 ? "-" : "") + Dinheiro.formatar(n); }

const SVG_CAIXA_REGISTRADORA = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="10" width="18" height="11" rx="1.5"/><path d="M5 10V6a2 2 0 0 1 2-2h7l3 3v3"/><line x1="7" y1="14" x2="9" y2="14"/><line x1="11.5" y1="14" x2="13.5" y2="14"/><line x1="16" y1="14" x2="18" y2="14"/><line x1="7" y1="17.5" x2="9" y2="17.5"/><line x1="11.5" y1="17.5" x2="13.5" y2="17.5"/><line x1="16" y1="17.5" x2="18" y2="17.5"/></svg>`;
const SVG_OPERADOR = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const SVG_REIMPRIMIR_CAIXA = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`;

// Modal acessível com campos (substitui window.prompt). Resolve com um objeto
// { id: valor } ou null se cancelar. Campos `dinheiro` usam a máscara e devolvem
// número; `texto` devolve string; `checkbox` (rótulo em `label`, marcado por padrão
// salvo `checked: false`) devolve boolean. `live(valores)` → texto atualizado a cada
// tecla. `cont.innerHTML` é reescrito do zero em toda chamada — um campo `checkbox`
// de uma chamada nunca sobra pra próxima, cada modalCaixa() define os seus.
function modalCaixa({ titulo, info, campos, txtConfirmar = "Confirmar", live }) {
  return new Promise((resolve) => {
    const overlay = $("caixa-modal-overlay");
    $("caixa-modal-titulo").textContent = titulo;
    const infoEl = $("caixa-modal-info");
    infoEl.hidden = !info; if (info) infoEl.textContent = info;
    const liveEl = $("caixa-modal-live"); liveEl.hidden = true; liveEl.textContent = "";
    const cont = $("caixa-modal-campos");
    cont.innerHTML = campos.map((c) => c.tipo === "checkbox"
      ? `<label class="modal-opcao"><input type="checkbox" id="${c.id}"${c.checked === false ? "" : " checked"} /><span>${escapar(c.label)}</span></label>`
      : `<div class="campo"><label for="${c.id}">${escapar(c.label)}</label>
        <input id="${c.id}" inputmode="${c.tipo === "dinheiro" ? "numeric" : "text"}" placeholder="${escapar(c.placeholder || "")}" value="${c.tipo === "dinheiro" ? "0,00" : ""}"></div>`
    ).join("");
    campos.forEach((c) => { if (c.tipo === "dinheiro" && window.Dinheiro) Dinheiro.mascarar(c.id); });
    $("caixa-modal-confirmar").textContent = txtConfirmar;

    const lerValores = () => {
      const v = {};
      campos.forEach((c) => {
        v[c.id] = c.tipo === "checkbox" ? $(c.id).checked
          : c.tipo === "dinheiro" ? (window.Dinheiro ? Dinheiro.valor(c.id) : 0) : ($(c.id).value || "").trim();
      });
      return v;
    };
    const atualizarLive = () => {
      if (!live) return;
      const txt = live(lerValores());
      liveEl.hidden = !txt; liveEl.textContent = txt || "";
    };
    if (live) cont.querySelectorAll("input").forEach((i) => i.addEventListener("input", atualizarLive));
    atualizarLive();

    overlay.style.display = "flex";
    overlay.classList.remove("saindo");
    const primeiro = cont.querySelector("input"); if (primeiro) primeiro.focus();

    function fechar(resultado) {
      overlay.classList.add("saindo");
      overlay.addEventListener("animationend", () => { overlay.style.display = "none"; overlay.classList.remove("saindo"); }, { once: true });
      document.removeEventListener("keydown", onKey);
      $("caixa-modal-cancelar").removeEventListener("click", onCancelar);
      $("caixa-modal-confirmar").removeEventListener("click", onConfirmar);
      overlay.removeEventListener("mousedown", onOverlay);
      resolve(resultado);
    }
    function onCancelar() { fechar(null); }
    function onConfirmar() { fechar(lerValores()); }
    function onKey(e) { if (e.key === "Escape") fechar(null); else if (e.key === "Enter") { e.preventDefault(); fechar(lerValores()); } }
    function onOverlay(e) { if (e.target === overlay) fechar(null); }
    $("caixa-modal-cancelar").addEventListener("click", onCancelar);
    $("caixa-modal-confirmar").addEventListener("click", onConfirmar);
    document.addEventListener("keydown", onKey);
    overlay.addEventListener("mousedown", onOverlay);
  });
}

async function carregarCaixa() {
  // O gate é decidido pela RESPOSTA da API (autoritativa), não pelo `planoAtual`
  // — que pode ainda não ter carregado na navegação inicial (evita cadeado falso).
  $("caixaLock").hidden = true;
  $("caixaAcoes").innerHTML = ""; // só o caixa aberto tem ações no cabeçalho
  $("caixaConteudo").hidden = false;
  $("caixaConteudo").innerHTML = '<p class="sub">Carregando…</p>';
  const r = await api("GET", "/api/caixa");
  if (!r) return; // 401 já redirecionou
  if (r.status === 403) { $("caixaConteudo").hidden = true; $("caixaLock").hidden = false; return; } // sem Plano Completo
  if (!r.ok) { $("caixaConteudo").innerHTML = "<p class='sub'>Falha ao carregar o caixa.</p>"; return; }
  renderCaixa(await r.json());
}

// Operador sugerido na abertura (P-06): com a Equipe ligada, quem está
// identificado; sem ela, o nome da loja, como sempre foi.
function operadorPadraoCaixa() {
  if (painelAtor && painelAtor.tipo === "funcionario" && painelAtor.nome) return painelAtor.nome;
  return painelNome || "";
}

function renderCaixa(data) {
  const cont = $("caixaConteudo");
  if (!data.caixa) {
    cont.innerHTML = `
      <form class="caixa-abertura" id="formAbrirCaixa" autocomplete="off">
        <div class="caixa-abertura-cab">
          <span class="caixa-abertura-icone">${SVG_CAIXA_REGISTRADORA}</span>
          <h3>Abertura de Caixa</h3>
          <p class="sub">Inicie seu turno informando os detalhes abaixo.</p>
        </div>

        <div class="campo">
          <label for="caixaOperador">Operador</label>
          <div class="campo-prefixo">
            <span class="campo-prefixo-icone">${SVG_OPERADOR}</span>
            <input id="caixaOperador" type="text" placeholder="Nome de quem abre o turno" value="${escapar(operadorPadraoCaixa())}">
          </div>
        </div>

        <div class="campo">
          <label for="caixaFundo">Saldo inicial (R$)</label>
          <div class="campo-prefixo">
            <span class="campo-prefixo-moeda">R$</span>
            <input id="caixaFundo" inputmode="numeric" value="0,00">
          </div>
          <p class="campo-ajuda">Insira o valor físico disponível em notas e moedas.</p>
        </div>

        <div class="campo">
          <label for="caixaObs">Observações <span class="campo-opcional">(opcional)</span></label>
          <textarea id="caixaObs" rows="3" placeholder="Ex: Problemas com a impressora, troco reduzido..."></textarea>
        </div>

        <button type="submit" id="btnAbrirCaixa" class="caixa-abertura-btn">
          Abrir Caixa
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
        </button>
      </form>`;
    if (window.Dinheiro) Dinheiro.mascarar("caixaFundo");
    $("formAbrirCaixa").addEventListener("submit", (e) => { e.preventDefault(); abrirCaixa(); });
    return;
  }
  if (data.caixa.souResponsavel === false) { renderCaixaEscolha(data); return; }
  renderCaixaAberto(data);
}

// ============================================================
// CAIXA COM RESPONSÁVEL (2026-12-17). Com a Equipe ligada, só quem está com o
// caixa mexe no dinheiro. Outra pessoa vê esta escolha: assumir (troca de
// turno, contando a gaveta), fechar o caixa ou trocar de pessoa. Quem decide é
// o servidor; a tela só não oferece o que ele vai recusar.
// ============================================================
const SVG_CX_ASSUMIR = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h11l-3-3M17 17H6l3 3"/></svg>';
const SVG_CX_FECHAR = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const SVG_CX_PESSOA = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-8 0v2"/><circle cx="12" cy="7" r="4"/></svg>';
const SVG_CX_SETA = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

function horaCaixa(iso) {
  return iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
}
function dataHoraCaixa(iso) {
  return iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
}
// "Falta R$ 5,00", "Sobra R$ 1,00" ou "Sem diferença".
function textoDiferencaCaixa(dif) {
  const v = arredCaixa(dif);
  if (Math.abs(v) < 0.005) return "Sem diferença";
  return (v < 0 ? "Falta R$ " : "Sobra R$ ") + fmtBRn(Math.abs(v));
}

function renderCaixaEscolha(data) {
  const cx = data.caixa;
  const resp = cx.responsavel;
  const nome = resp ? escapar(resp.nome) : "";
  const qtdMov = (data.movimentos || []).length;
  const podeAssumir = painelPode("caixa.abrir");
  const podeFechar = painelPode("caixa.fechar");
  const opcao = (id, icone, titulo, texto, principal) => `
      <button type="button" class="cx-opcao${principal ? " cx-opcao-principal" : ""}" id="${id}">
        <span class="cx-opcao-icone">${icone}</span>
        <span class="cx-opcao-txt"><b>${titulo}</b><span>${texto}</span></span>
        <span class="cx-opcao-seta">${SVG_CX_SETA}</span>
      </button>`;
  const opcoes = [
    podeAssumir ? opcao("cxAssumir", SVG_CX_ASSUMIR, "Assumir o caixa",
      resp ? "Troca de turno. Você conta a gaveta agora, e a diferença até aqui fica no período de " + nome + "."
        : "Você conta a gaveta agora e o caixa passa a ser seu.", true) : "",
    podeFechar ? opcao("cxFecharOutro", SVG_CX_FECHAR, resp ? "Fechar o caixa de " + nome : "Fechar o caixa",
      "Encerra o caixa com a contagem. Depois você abre um caixa seu.", !podeAssumir) : "",
    resp ? opcao("cxTrocarPessoa", SVG_CX_PESSOA, "Trocar de pessoa",
      "Se quem vai usar o caixa é " + nome + ", entre com o PIN de " + nome + ".", false) : "",
  ].join("");
  const nota = cx.assumeSemPin
    ? "Assumir e fechar ficam gravados com o seu nome. Lançar em mesas e comandas continua liberado."
    : "Assumir e fechar pedem o PIN de um Supervisor ou Admin. Lançar em mesas e comandas continua liberado.";
  $("caixaAcoes").innerHTML = "";
  $("caixaConteudo").innerHTML = `
    ${cx.vencido ? `<div class="cx-aviso-vencido"><span>Este caixa é de <b>${new Date(cx.abertoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</b>. Ele precisa ser fechado para iniciar o novo dia.</span></div>` : ""}
    <section class="cx-escolha" aria-labelledby="cxEscolhaTitulo">
      <h3 id="cxEscolhaTitulo">${resp ? "O caixa está com " + nome : "O caixa está sem responsável"}</h3>
      <p class="sub">${resp ? "Para receber, vender ou mexer na gaveta, o caixa precisa estar com você. Escolha como continuar."
        : "Ele foi aberto antes de a Equipe ser ligada. Para receber, vender ou mexer na gaveta, assuma o caixa ou feche."}</p>
      <dl class="cx-escolha-info">
        <div><dt>Aberto por</dt><dd>${escapar(cx.abertoPorNome || cx.operador || "Sem nome")}</dd></div>
        <div><dt>Aberto em</dt><dd>${dataHoraCaixa(cx.abertoEm)}</dd></div>
        <div><dt>Movimentos até agora</dt><dd>${qtdMov}</dd></div>
      </dl>
      <div class="cx-escolha-opcoes">${opcoes || '<p class="sub">Peça a quem está com o caixa, ou a um Supervisor, para continuar.</p>'}</div>
      <p class="cx-escolha-nota">${nota}</p>
    </section>`;
  if ($("cxAssumir")) $("cxAssumir").addEventListener("click", () => assumirCaixa(data));
  if ($("cxFecharOutro")) $("cxFecharOutro").addEventListener("click", () => renderFechamentoCaixa(data));
  if ($("cxTrocarPessoa")) $("cxTrocarPessoa").addEventListener("click", trocarUsuario);
  const primeiro = $("caixaConteudo").querySelector(".cx-opcao");
  if (primeiro) primeiro.focus();
}

// Passagem do caixa: a pessoa conta a gaveta sem ver o esperado (contagem cega)
// e o servidor grava a troca. Sem caixa.assumir, o próprio api() abre o pedido
// de PIN de quem pode liberar e repete a requisição.
async function assumirCaixa(data) {
  const resp = data.caixa.responsavel;
  const vals = await modalCaixa({
    titulo: resp ? "Assumir o caixa de " + resp.nome : "Assumir o caixa",
    info: resp
      ? "Conte o dinheiro da gaveta antes de assumir. O que faltar ou sobrar até agora fica no período de " + resp.nome + ". PIX e cartão não passam pela gaveta."
      : "Conte o dinheiro da gaveta antes de assumir. PIX e cartão não passam pela gaveta.",
    campos: [{ id: "cxContadoTroca", label: "Dinheiro contado na gaveta", tipo: "dinheiro", placeholder: "0,00" }],
    txtConfirmar: "Assumir o caixa",
  });
  if (!vals) return;
  const r = await api("POST", "/api/caixa/assumir", { contado: vals.cxContadoTroca });
  if (!r) return;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 403 && d.codigo === "autorizacao_necessaria") return; // desistiu do PIN
    toast(d.erro || "Não deu para assumir o caixa. Tente de novo.", "erro");
    return;
  }
  renderPassagemFeita(d);
}

function renderPassagemFeita(t) {
  const neg = t.diferenca < -0.005;
  $("caixaAcoes").innerHTML = "";
  $("caixaConteudo").innerHTML = `
    <section class="cx-escolha cx-passagem" aria-labelledby="cxPassagemTitulo">
      <h3 id="cxPassagemTitulo">O caixa agora está com você</h3>
      <p class="sub">Passagem gravada às ${horaCaixa(t.quando)}${t.autorizadoPor ? ", autorizada por " + escapar(t.autorizadoPor) : ""}. A partir de agora, o dinheiro da gaveta é conferido no seu período.</p>
      <dl class="cx-escolha-info">
        <div><dt>Esperado na gaveta</dt><dd>R$ ${fmtBRn(t.esperado)}</dd></div>
        <div><dt>Contado</dt><dd>R$ ${fmtBRn(t.contado)}</dd></div>
        <div><dt>${t.de ? "Diferença no período de " + escapar(t.de) : "Diferença"}</dt><dd class="${neg ? "cx-neg" : ""}">${textoDiferencaCaixa(t.diferenca)}</dd></div>
      </dl>
      <div><button type="button" class="cx-acao-principal" id="cxContinuar">Continuar no caixa</button></div>
    </section>`;
  $("cxContinuar").addEventListener("click", carregarCaixa);
  $("cxContinuar").focus();
}

async function abrirCaixa() {
  const fundo = window.Dinheiro ? Dinheiro.valor("caixaFundo") : 0;
  const operador = ($("caixaOperador").value || "").trim();
  const obsAbertura = ($("caixaObs").value || "").trim();
  const r = await api("POST", "/api/caixa/abrir", { fundoTroco: fundo, operador, obsAbertura });
  if (r && r.ok) { toast("Caixa aberto!"); carregarCaixa(); }
  else { const d = r ? await r.json().catch(() => ({})) : {}; toast(d.erro || "Não foi possível abrir o caixa. Confira os valores e tente de novo."); }
}

function ehMovimentoReversaoCaixa(m) {
  return m && (m.tipo === "cancelamento" || m.tipo === "estorno");
}

// Qual movimento reimprimir a partir da LINHA que o operador vê, que nem sempre é o
// movimento que tem comprovante. Numa venda cancelada a linha visível é o RECEBIMENTO
// (o cancelamento foi condensado nela e sumiu da tabela), e recebimento não tem
// comprovante: procurar só por `m.tipo` deixava a reimpressão do cancelamento
// inalcançável pela tela, que é justamente o caso para o qual o servidor reagrupa.
function idReimpressaoCaixa(m) {
  if (!m || typeof ComprovanteCaixa === "undefined" || !ComprovanteCaixa.podeReimprimirComprovante) return null;
  if (m.id != null && ComprovanteCaixa.podeReimprimirComprovante(m.tipo)) return m.id;
  const rev = (m.reversoes || []).find((r) =>
    r && r.id != null && ComprovanteCaixa.podeReimprimirComprovante(r.tipo));
  return rev ? rev.id : null;
}

function chavePedidoFormaCaixa(m) {
  if (!m || m.pedidoId == null) return "";
  return String(m.pedidoId) + "\u0001" + String(m.forma || "");
}

function idMovimentoCaixa(m) {
  if (!m || m.id == null || m.id === "") return null;
  const n = Number(m.id);
  return Number.isFinite(n) ? n : null;
}

function tempoMovimentoCaixa(m) {
  if (!m || !m.quando) return null;
  const t = Date.parse(m.quando);
  return Number.isNaN(t) ? null : t;
}

function ordemCronologicaMovimentosCaixa(lista) {
  const indices = lista.map((_, idx) => idx);
  if (indices.length && indices.every((idx) => idMovimentoCaixa(lista[idx]) != null)) {
    return indices.sort((a, b) => idMovimentoCaixa(lista[a]) - idMovimentoCaixa(lista[b]));
  }

  if (indices.length && indices.every((idx) => tempoMovimentoCaixa(lista[idx]) != null)) {
    return indices.sort((a, b) => tempoMovimentoCaixa(lista[a]) - tempoMovimentoCaixa(lista[b]) || b - a);
  }

  return indices.sort((a, b) => b - a);
}

function arredCaixa(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function movimentosCaixaVisiveis(movimentos) {
  const lista = Array.isArray(movimentos) ? movimentos : [];
  const recebimentosPorChave = new Map();
  const ajustesPorRecebimento = new Map();
  const reversoesComVenda = new Set();
  const sobraPorReversao = new Map();
  ordemCronologicaMovimentosCaixa(lista).forEach((idx) => {
    const m = lista[idx];
    const chave = chavePedidoFormaCaixa(m);
    if (!chave) return;

    if (m && m.tipo === "recebimento") {
      const pendentes = recebimentosPorChave.get(chave) || [];
      pendentes.push({ idx, restante: arredCaixa(m.valor), cancelado: 0, tipos: new Set(), reversoes: [] });
      recebimentosPorChave.set(chave, pendentes);
      return;
    }

    if (!ehMovimentoReversaoCaixa(m)) return;
    const pendentes = recebimentosPorChave.get(chave) || [];
    let restante = arredCaixa(m.valor);
    let consumido = 0;
    while (restante > 0 && pendentes.length) {
      const recebimento = pendentes[pendentes.length - 1];
      const cancelado = Math.min(recebimento.restante, restante);
      if (cancelado <= 0) {
        pendentes.pop();
        continue;
      }
      recebimento.restante = arredCaixa(recebimento.restante - cancelado);
      recebimento.cancelado = arredCaixa(recebimento.cancelado + cancelado);
      recebimento.tipos.add(m.tipo);
      // Guarda QUAL movimento reverteu esta venda. A linha condensada esconde o
      // cancelamento, e sem este rastro a tela perde o id que a reimpressão pede.
      if (m.id != null && !recebimento.reversoes.some((r) => r.id === m.id)) {
        recebimento.reversoes.push({ id: m.id, tipo: m.tipo, atorNome: m.atorNome || null, autorizadoPorNome: m.autorizadoPorNome || null });
      }
      restante = arredCaixa(restante - cancelado);
      consumido = arredCaixa(consumido + cancelado);
      ajustesPorRecebimento.set(recebimento.idx, recebimento);
      if (recebimento.restante <= 0) pendentes.pop();
    }
    if (consumido > 0) {
      const sobra = arredCaixa(restante);
      if (sobra > 0) sobraPorReversao.set(idx, sobra);
      else reversoesComVenda.add(idx);
    }
  });

  return lista.reduce((saida, m, idx) => {
    if (reversoesComVenda.has(idx)) return saida;
    if (sobraPorReversao.has(idx)) {
      saida.push(Object.assign({}, m, { valor: sobraPorReversao.get(idx) }));
      return saida;
    }
    if (!m || m.tipo !== "recebimento") {
      saida.push(m);
      return saida;
    }

    const ajuste = ajustesPorRecebimento.get(idx);
    const valor = Number(m.valor) || 0;
    const cancelado = Math.min(valor, ajuste ? (Number(ajuste.cancelado) || 0) : 0);
    if (cancelado <= 0) {
      saida.push(m);
      return saida;
    }

    const liquido = Math.max(0, arredCaixa(valor - cancelado));
    const estornado = ajuste.tipos && ajuste.tipos.has("estorno");
    saida.push(Object.assign({}, m, {
      estornavel: false,
      tipoVisual: liquido > 0 ? "venda_ajustada" : (estornado ? "venda_estornada" : "venda_cancelada"),
      valorVisual: liquido,
      valorCanceladoVisual: arredCaixa(cancelado),
      reversoes: (ajuste.reversoes || []).slice(),
    }));
    return saida;
  }, []);
}

function renderCaixaAberto(data) {
  const cont = $("caixaConteudo");
  const r = data.resumo;
  const fundo = Number(data.caixa.fundoTroco) || 0;
  const totalRecebido = Number(r.totalRecebido) || 0;
  const recebidoDinheiro = Number(r.recebidoDinheiro) || 0;
  const recebidoPorForma = r.recebidoPorForma || {};
  const canceladoPorForma = r.canceladoPorForma || {};
  const canceladoDinheiro = Number(r.canceladoDinheiro) || 0;
  const suprimentos = Number(r.suprimentos) || 0;
  const sangrias = Number(r.sangrias) || 0;
  const cancelamentos = Number(r.cancelamentos) || 0;
  const contasRecebidas = Number(r.recebidoContas || 0) - Number(r.estornadoContas || 0);
  const aPrazo = Number(r.vendidoPrazo || 0) - Number(r.canceladoPrazo || 0);
  const vendasLiquidas = totalRecebido - cancelamentos - contasRecebidas + aPrazo;
  const dinheiroLiquido = recebidoDinheiro - canceladoDinheiro;
  // Troca de operador: a gaveta parte do contado na troca (resumo.ajusteTrocas).
  const dinheiroEmCaixa = fundo + suprimentos + dinheiroLiquido - sangrias + (Number(r.ajusteTrocas) || 0);
  const periodo = data.periodoAtual || null;
  const trocas = data.trocas || [];
  const valorLiquidoForma = (f) => (Number(recebidoPorForma[f]) || 0) - (Number(canceladoPorForma[f]) || 0);
  const totalCartaoPixLiquido = Object.keys(recebidoPorForma).reduce((s, f) => (
    ehFormaDinheiro(f) ? s : s + valorLiquidoForma(f)
  ), 0);
  const totalConferencia = dinheiroEmCaixa + totalCartaoPixLiquido;

  const dataHoraCurta = (iso) => iso
    ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "—";

  // Vendas por forma: TODAS as formas configuradas (zeradas se não houve venda) +
  // qualquer forma que tenha tido recebimento fora da config. Dinheiro vem primeiro.
  const formasElet = (data.formasPagamento || []).filter((f) => !ehFormaDinheiro(f));
  Object.keys(recebidoPorForma).forEach((f) => {
    if (!ehFormaDinheiro(f) && !formasElet.includes(f)) formasElet.push(f);
  });
  const nomeDinheiro = (data.formasPagamento || []).find(ehFormaDinheiro) || "Dinheiro";
  const movsVisiveis = movimentosCaixaVisiveis(data.movimentos || []);
  // Quantas vendas cada forma recebeu: conta o recebimento que continua valendo
  // (o ajustado conta; o cancelado ou estornado por inteiro, não).
  const qtdPorForma = {};
  movsVisiveis.forEach((m) => {
    if (!m || m.tipo !== "recebimento") return;
    if (m.tipoVisual === "venda_cancelada" || m.tipoVisual === "venda_estornada") return;
    const chave = ehFormaDinheiro(m.forma) ? nomeDinheiro : (m.forma || "Outros");
    qtdPorForma[chave] = (qtdPorForma[chave] || 0) + 1;
  });
  // Cor de cada forma na barra e no ponto do card: Dinheiro sempre verde; as
  // outras seguem a paleta na ordem em que aparecem.
  const coresForma = ["var(--secondary)", "var(--accent-fg)", "var(--info)", "var(--warning)", "var(--error-fg)", "var(--text-secondary)"];
  const cards = [nomeDinheiro, ...formasElet].map((f, i) => ({
    nome: f,
    valor: ehFormaDinheiro(f) ? dinheiroLiquido : valorLiquidoForma(f),
    qtd: qtdPorForma[f] || 0,
    cor: i === 0 ? "var(--success)" : coresForma[(i - 1) % coresForma.length],
  }));
  const somaFormas = cards.reduce((s, c) => s + Math.max(0, c.valor), 0);
  const pctForma = (v) => somaFormas > 0 ? (Math.max(0, v) / somaFormas) * 100 : 0;
  const fmtPct = (p) => p.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%";
  // Venda A Prazo não gera recebimento, mas o valor dela entra em "Vendas do dia":
  // conta também a venda (a cancelada por inteiro sai), sem repetir pedido que já
  // teve parte recebida numa forma.
  const pedidosRecebidos = new Set();
  movsVisiveis.forEach((m) => {
    if (m && m.tipo === "recebimento" && m.pedidoId != null
      && m.tipoVisual !== "venda_cancelada" && m.tipoVisual !== "venda_estornada") pedidosRecebidos.add(String(m.pedidoId));
  });
  const prazoPorPedido = new Map();
  (data.movimentos || []).forEach((m, idx) => {
    if (!m || (m.tipo !== "venda_prazo" && m.tipo !== "cancelamento_prazo")) return;
    const chave = m.pedidoId != null ? String(m.pedidoId) : "mov" + idx;
    const sinal = m.tipo === "venda_prazo" ? 1 : -1;
    prazoPorPedido.set(chave, arredCaixa((prazoPorPedido.get(chave) || 0) + sinal * (Number(m.valor) || 0)));
  });
  let qtdPrazo = 0;
  prazoPorPedido.forEach((v, chave) => { if (v > 0 && !pedidosRecebidos.has(chave)) qtdPrazo += 1; });
  const qtdVendas = cards.reduce((s, c) => s + c.qtd, 0) + qtdPrazo;
  const rotuloQtd = (n) => n === 1 ? "1 venda" : n + " vendas";

  const barraSegs = cards
    .filter((c) => c.valor > 0)
    .map((c) => `<span class="cx-barra-seg" style="flex-grow:${pctForma(c.valor).toFixed(2)};background:${c.cor}"></span>`)
    .join("");
  const barraLabel = somaFormas > 0
    ? "Divisão das vendas: " + cards.filter((c) => c.valor > 0).map((c) => `${c.nome} ${fmtPct(pctForma(c.valor))}`).join(", ")
    : "Nenhuma venda ainda";
  const cardsFormas = cards.map((c) => `
      <div class="cx-forma">
        <div class="cx-forma-cab">
          <span class="cx-forma-ponto" style="background:${c.cor}" aria-hidden="true"></span>
          <span class="cx-forma-nome">${escapar(c.nome)}</span>
          <span class="cx-forma-pct">${fmtPct(pctForma(c.valor))}</span>
        </div>
        <strong class="cx-forma-valor">R$ ${fmtBRn(c.valor)}</strong>
        <span class="cx-forma-qtd">${rotuloQtd(c.qtd)}</span>
      </div>`).join("");
  // Recebimento de conta entra nas formas (é dinheiro/PIX que chegou hoje), mas
  // não é venda do dia; A Prazo é venda do dia, mas não entrou em forma nenhuma.
  // As duas notas explicam por que o total não é a soma dos cards.
  const notasVendas = [
    contasRecebidas ? `As formas incluem R$ ${fmtBRn(contasRecebidas)} de recebimento de contas.` : "",
    aPrazo ? `Vendido A Prazo: R$ ${fmtBRn(aPrazo)}. Entra no total e não nas formas.` : "",
  ].filter(Boolean).map((t) => `<p class="cx-vendas-nota">${t}</p>`).join("");

  const tipoLabel = {
    recebimento: "Venda",
    sangria: "Sangria",
    suprimento: "Suprimento",
    cancelamento: "Cancelamento",
    estorno: "Estorno",
    venda_cancelada: "Venda cancelada",
    venda_estornada: "Venda estornada",
    venda_ajustada: "Venda ajustada",
    recebimento_conta: "Recebimento de conta",
    estorno_conta: "Estorno de conta",
    venda_prazo: "Venda A Prazo",
    cancelamento_prazo: "Cancelamento A Prazo",
    troca_operador: "Troca de operador",
  };
  const ehNeg = (t) => ["sangria", "cancelamento", "estorno", "estorno_conta", "cancelamento_prazo"].includes(t);
  const horaCurta = (iso) => iso
    ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : "—";
  const linhaTroca = (m) => {
    const dif = arredCaixa((Number(m.valor) || 0) - (Number(m.valorEsperado) || 0));
    const quem = [m.atorNome ? "por " + m.atorNome : "", m.autorizadoPorNome ? "autorizado por " + m.autorizadoPorNome : ""].filter(Boolean).join(", ");
    return `<tr class="cx-row-mov cx-row-troca">
      <td class="cx-td-hora">${horaCurta(m.quando)}</td>
      <td class="cx-td-hora">—</td>
      <td><span class="cx-mov-tipo">Troca de operador: ${escapar(m.trocaDeNome || "sem responsável")} para ${escapar(m.atorNome || "")}</span>
        <span class="cx-mov-cliente">Contado R$ ${fmtBRn(m.valor)} de R$ ${fmtBRn(m.valorEsperado)} esperados</span>
        ${quem ? `<span class="cx-mov-sub">${escapar(quem)}</span>` : ""}</td>
      <td>Dinheiro</td>
      <td class="caixa-tab-valor${dif < -0.005 ? " caixa-tab-neg" : ""}"><b>${textoDiferencaCaixa(dif)}</b></td>
      <td class="caixa-tab-acao"></td>
    </tr>`;
  };
  const linhasMov = movsVisiveis.map((m) => {
    if (m && m.tipo === "troca_operador") return linhaTroca(m);
    const neg = ehNeg(m.tipo);
    const visual = m.tipoVisual || m.tipo;
    const rowCls = m.tipoVisual ? "cx-row-mov cx-row-cancelada"
      : (m.tipo === "recebimento" ? "" : ("cx-row-mov" + (neg ? " cx-row-sangria" : "")));
    const temPedido = m.tipo === "recebimento" || m.tipo === "cancelamento" || m.tipo === "estorno";
    const num = (temPedido && m.numero != null) ? "#" + m.numero : "—";
    const clienteBase = (m.tipo === "recebimento") ? escapar(m.cliente || m.descricao || "—")
      : ((m.tipo === "cancelamento" || m.tipo === "estorno") ? escapar(m.cliente || m.descricao || tipoLabel[m.tipo])
        : (m.descricao ? escapar(m.descricao) : "—"));
    // Quem cancelou e quem autorizou (P-05): a linha condensada esconde o
    // movimento de cancelamento, então o rastro dele vem junto aqui.
    const revComQuem = (m.reversoes || []).find((r) => r && r.atorNome);
    const quemReverteu = revComQuem && typeof EquipeSessao !== "undefined"
      ? EquipeSessao.textoMovimento(revComQuem, { ligada: equipeLigada }) : "";
    const detalheReversao = m.valorCanceladoVisual > 0
      ? `<span class="cx-mov-detalhe">${m.tipoVisual === "venda_estornada" ? "Estornado" : "Cancelado"}: R$ ${fmtBRn(m.valorCanceladoVisual)}${quemReverteu ? " " + escapar(quemReverteu) : ""}</span>`
      : "";
    // Quem fez o movimento e quem autorizou (P-05), só com a Equipe ligada.
    const quemFez = typeof EquipeSessao !== "undefined"
      ? EquipeSessao.textoMovimento(m, { ligada: equipeLigada }) : "";
    const linhaQuem = quemFez ? `<span class="cx-mov-sub">${escapar(quemFez)}</span>` : "";
    const valorLinha = m.valorVisual != null ? m.valorVisual : m.valor;
    const valorTxt = (neg ? "−R$ " : "R$ ") + fmtBRn(valorLinha);
    // Pago e troco só existem no recebimento em dinheiro com troco: viram uma
    // linha pequena embaixo do valor, no lugar das duas colunas quase sempre vazias.
    const pagoTroco = (m.tipo === "recebimento" && m.troco != null && m.troco > 0 && m.valorPago != null)
      ? `<span class="cx-mov-sub">Pago R$ ${fmtBRn(m.valorPago)} · troco R$ ${fmtBRn(m.troco)}</span>`
      : "";
    const forma = m.forma ? escapar(m.forma) : "—";
    const idReimpressao = idReimpressaoCaixa(m);
    const acao = m.estornavel && !m.tipoVisual
      ? `<button class="secundario mini caixa-estornar" data-id="${m.pedidoId}">Estornar</button>`
      : (idReimpressao != null
        ? `<button type="button" class="caixa-reimprimir" data-id="${idReimpressao}" aria-label="Reimprimir comprovante" title="Reimprimir comprovante">${SVG_REIMPRIMIR_CAIXA}</button>`
        : "");
    return `<tr class="${rowCls}">
      <td class="cx-td-hora">${horaCurta(m.quando)}</td>
      <td class="cx-td-hora">${num}</td>
      <td><span class="cx-mov-tipo">${tipoLabel[visual] || visual}</span><span class="cx-mov-cliente">${clienteBase}</span>${linhaQuem}${detalheReversao}</td>
      <td>${forma}</td>
      <td class="caixa-tab-valor${neg ? " caixa-tab-neg" : ""}"><b>${valorTxt}</b>${pagoTroco}</td>
      <td class="caixa-tab-acao">${acao}</td>
    </tr>`;
  }).join("");
  const linhaAbertura = fundo > 0 ? `<tr class="cx-row-mov cx-row-abertura">
      <td class="cx-td-hora">${horaCurta(data.caixa.abertoEm)}</td>
      <td class="cx-td-hora">—</td>
      <td><span class="cx-mov-tipo">Saldo inicial</span><span class="cx-mov-cliente">Abertura do caixa</span></td>
      <td>Dinheiro</td>
      <td class="caixa-tab-valor"><b>R$ ${fmtBRn(fundo)}</b></td>
      <td class="caixa-tab-acao"></td>
    </tr>` : "";
  const tabelaMov = ((data.movimentos && data.movimentos.length) || fundo > 0)
    ? `<div class="cx-tabela-rolagem"><table class="cx-tabela"><thead><tr><th>Hora</th><th>Nº</th><th>Tipo e cliente</th><th>Forma</th><th class="cx-num">Valor</th><th><span class="sr-only">Ações</span></th></tr></thead><tbody>${linhasMov}${linhaAbertura}</tbody></table></div>`
    : `<div class="cx-vazio">
        <span class="cx-vazio-icone" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10v10M7 17 17 7"/></svg></span>
        <b>Nenhum movimento ainda</b>
        <p>Receba um pedido pela aba Pedidos ou pelo PDV e a venda aparece aqui. Sangrias e suprimentos também.</p>
      </div>`;

  // As ações moram no cabeçalho fixo da aba (ao lado do título). Os outros
  // estados do caixa (abertura, fechamento, histórico) limpam esse espaço.
  $("caixaAcoes").innerHTML = `
    <button class="secundario" id="btnSuprimento"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Suprimento</button>
    <button class="secundario" id="btnSangria"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>Sangria</button>
    <button class="secundario" id="btnHistCaixa"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/></svg>Caixas anteriores</button>
    <button class="cx-acao-principal" id="btnFecharCaixa"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>Fechar caixa</button>`;

  cont.innerHTML = `
    ${data.caixa.vencido ? `<div class="cx-aviso-vencido">
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      <div>Este caixa é de <b>${new Date(data.caixa.abertoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</b>. Feche-o para iniciar o novo dia. O <b>PDV fica bloqueado</b> até o fechamento.</div>
    </div>` : ""}

    <section class="cx-sessao" aria-label="Sessão do caixa">
      <span class="cx-badge">Caixa aberto</span>
      ${data.caixa.responsavel ? `
      <div class="cx-sessao-item"><span>Aberto em</span><b>${dataHoraCurta(data.caixa.abertoEm)}${data.caixa.abertoPorNome ? " por " + escapar(data.caixa.abertoPorNome) : ""}</b></div>
      <div class="cx-sessao-item"><span>Responsável agora</span><b>${escapar(data.caixa.responsavel.nome)}${data.caixa.responsavel.desde ? ", desde " + horaCaixa(data.caixa.responsavel.desde) : ""}</b></div>` : `
      <div class="cx-sessao-item"><span>Aberto em</span><b>${dataHoraCurta(data.caixa.abertoEm)}</b></div>
      <div class="cx-sessao-item"><span>Operador</span><b>${data.caixa.operador ? escapar(data.caixa.operador) : "—"}</b></div>`}
      <div class="cx-sessao-item"><span>Fundo de troco</span><b>R$ ${fmtBRn(fundo)}</b></div>
    </section>

    <section class="cx-vendas" aria-labelledby="cxVendasTitulo">
      <div class="cx-vendas-cab">
        <h3 id="cxVendasTitulo">Vendas do dia</h3>
        <div class="cx-vendas-total"><span>${rotuloQtd(qtdVendas)}</span><strong>R$ ${fmtBRn(vendasLiquidas)}</strong></div>
      </div>
      <div class="cx-barra" role="img" aria-label="${escapar(barraLabel)}">${barraSegs}</div>
      <div class="cx-formas">${cardsFormas}</div>
      ${notasVendas}
    </section>

    <div class="cx-base">
      <section class="cx-painel cx-painel-mov" aria-labelledby="cxMovTitulo">
        <div class="cx-painel-cab">
          <div>
            <h3 id="cxMovTitulo">Movimentos do caixa</h3>
            <p class="sub">Vendas recebidas, sangrias${trocas.length ? ", suprimentos e trocas de operador" : " e suprimentos"} deste caixa.</p>
          </div>
          <div class="cx-pilulas">
            <span class="cx-pilula">Suprimentos + R$ ${fmtBRn(suprimentos)}</span>
            <span class="cx-pilula cx-pilula-neg">Sangrias − R$ ${fmtBRn(sangrias)}</span>
          </div>
        </div>
        <div class="cx-mov-corpo">${tabelaMov}</div>
      </section>

      <section class="cx-painel cx-painel-gaveta" aria-labelledby="cxGavetaTitulo">
        ${periodo ? `
        <div>
          <h3 id="cxGavetaTitulo">Esperado na gaveta</h3>
          <p class="sub">Período de ${escapar(periodo.para || "")}, desde a troca das ${horaCaixa(periodo.desde)}. Só dinheiro.</p>
        </div>
        <dl class="cx-gaveta">
          <div><dt>Contado na troca</dt><dd>R$ ${fmtBRn(periodo.contado)}</dd></div>
          <div><dt>Vendas em dinheiro</dt><dd>${periodo.dinheiro < 0 ? "−" : "+"} R$ ${fmtBRn(Math.abs(periodo.dinheiro))}</dd></div>
          <div><dt>Suprimentos</dt><dd>+ R$ ${fmtBRn(periodo.suprimentos)}</dd></div>
          <div><dt>Sangrias</dt><dd class="cx-neg">− R$ ${fmtBRn(periodo.sangrias)}</dd></div>
          <div class="cx-gaveta-total"><dt>Dinheiro na gaveta</dt><dd>R$ ${fmtBRn(periodo.esperadoEspecie)}</dd></div>
        </dl>
        <p class="cx-vendas-nota">Período de ${escapar(periodo.de || "sem responsável")} (${horaCaixa(trocas.length > 1 ? trocas[trocas.length - 2].quando : data.caixa.abertoEm)} a ${horaCaixa(periodo.desde)}): <b class="${periodo.diferencaNaTroca < -0.005 ? "cx-neg" : ""}">${textoDiferencaCaixa(periodo.diferencaNaTroca).replace(/^./, (c) => c.toLowerCase())}</b>, registrada na troca.</p>` : `
        <div>
          <h3 id="cxGavetaTitulo">Esperado na gaveta</h3>
          <p class="sub">Só dinheiro. PIX e cartão entram na conferência abaixo.</p>
        </div>
        <dl class="cx-gaveta">
          <div><dt>Fundo de troco</dt><dd>R$ ${fmtBRn(fundo)}</dd></div>
          <div><dt>Vendas em dinheiro</dt><dd>${dinheiroLiquido < 0 ? "−" : "+"} R$ ${fmtBRn(Math.abs(dinheiroLiquido))}</dd></div>
          <div><dt>Suprimentos</dt><dd>+ R$ ${fmtBRn(suprimentos)}</dd></div>
          <div><dt>Sangrias</dt><dd class="cx-neg">− R$ ${fmtBRn(sangrias)}</dd></div>
          <div class="cx-gaveta-total"><dt>Dinheiro na gaveta</dt><dd>R$ ${fmtBRn(dinheiroEmCaixa)}</dd></div>
        </dl>`}
        <div class="cx-conferencia">
          <div><span>PIX e cartão (líquido)</span><span>+ R$ ${fmtBRn(totalCartaoPixLiquido)}</span></div>
          ${cancelamentos > 0 ? `<div><span>Cancelamentos (já descontados)</span><span>R$ ${fmtBRn(cancelamentos)}</span></div>` : ""}
          <div class="cx-conferencia-total"><b>Total para conferência</b><b>R$ ${fmtBRn(totalConferencia)}</b></div>
        </div>
      </section>
    </div>`;

  cont.querySelectorAll(".caixa-estornar").forEach((b) =>
    b.addEventListener("click", () => estornarCaixa(b.dataset.id)));
  cont.querySelectorAll(".caixa-reimprimir").forEach((b) =>
    b.addEventListener("click", () => reimprimirComprovanteCaixa(b)));
  $("btnSangria").addEventListener("click", () => movimentoCaixa("sangria"));
  $("btnSuprimento").addEventListener("click", () => movimentoCaixa("suprimento"));
  $("btnHistCaixa").addEventListener("click", verHistoricoCaixa);
  $("btnFecharCaixa").addEventListener("click", () => renderFechamentoCaixa(data));
}

async function estornarCaixa(id) {
  if (!(await confirmar("Estornar este recebimento?", 'O pagamento volta para "a receber" e sai do caixa. Faça isso só se recebeu por engano.', "Estornar", "Voltar"))) return;
  try {
    const r = await api("POST", "/api/caixa/estornar/" + id, {});
    if (!r) return; // 401 já redirecionou
    if (r.ok) { toast("Estornado."); carregarCaixa(); return; }
    // O diálogo de confirmação fala em dinheiro saindo do caixa. Falhar calado
    // deixava a pessoa sem saber se o estorno aconteceu — e o motivo mais comum
    // (caixa já fechado) só o servidor sabe dizer.
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível estornar. Recarregue o caixa e tente de novo.", "erro");
  } catch (_) {
    toast("Sem conexão com o servidor. O estorno NÃO foi feito.", "erro");
  }
}

// O movimento financeiro deu certo; só o comprovante não entrou na fila. As duas
// coisas precisam ser ditas: engolir a confirmação faria o operador achar que a
// sangria ou o cancelamento também falhou, e aí ele repete a operação.
function toastResultadoComImpressao(dados, sucesso) {
  const aviso = dados && dados.avisoImpressao;
  if (aviso) toast(sucesso + " " + aviso, "erro");
  else toast(sucesso);
}

async function movimentoCaixa(tipo) {
  const titulo = tipo === "sangria" ? "Sangria (retirar dinheiro)" : "Suprimento (reforçar dinheiro)";
  const vals = await modalCaixa({
    titulo,
    campos: [
      { id: "cxMovValor", label: "Valor", tipo: "dinheiro", placeholder: "0,00" },
      { id: "cxMovMotivo", label: "Motivo (opcional)", tipo: "texto", placeholder: tipo === "sangria" ? "ex.: pagamento de fornecedor" : "ex.: reforço de troco" },
    ],
    txtConfirmar: tipo === "sangria" ? "Registrar sangria" : "Registrar suprimento",
  });
  if (!vals) return;
  if (vals.cxMovValor <= 0) { toast("Informe um valor maior que zero."); return; }
  const r = await api("POST", "/api/caixa/movimento", { tipo, valor: vals.cxMovValor, descricao: vals.cxMovMotivo });
  if (r && r.ok) {
    const d = await r.json().catch(() => ({}));
    toastResultadoComImpressao(d, "Registrado.");
    carregarCaixa();
  }
  else { const d = r ? await r.json().catch(() => ({})) : {}; toast(d.erro || "Não deu para registrar a movimentação. Tente de novo."); }
}

async function reimprimirComprovanteCaixa(botao) {
  if (!botao || !botao.dataset || !botao.dataset.id) return;
  botao.disabled = true;
  try {
    const r = await api("POST", "/api/caixa/movimento/" + botao.dataset.id + "/reimprimir", {});
    if (!r) return;
    if (r.ok) {
      toast("Comprovante enviado para impressão.");
      return;
    }
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível reimprimir o comprovante. Tente de novo.", "erro");
  } catch (_) {
    toast("Sem conexão com o servidor. O comprovante não foi enviado.", "erro");
  } finally {
    botao.disabled = false;
  }
}

// "É dinheiro?" — regra ÚNICA, a mesma que o servidor usa para validar a venda.
// Antes esta tela usava `/dinheiro/i` e o PDV usava `/dinheiro|esp[ée]cie/i`: duas
// telas do mesmo produto podiam discordar sobre a mesma forma de pagamento.
function ehFormaDinheiro(f) { return window.Pagamentos.ehDinheiro(f); }

function dataInputBR(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d).reduce((acc, p) => {
    acc[p.type] = p.value;
    return acc;
  }, {});
  return [partes.year, partes.month, partes.day].filter(Boolean).join("-");
}

// Leva à aba Pedidos já filtrada em "A receber" (atalho do bloqueio de fechamento).
function irParaPedidosAReceber(opts = {}) {
  const sel = $("filtroPagamento");
  if (sel) sel.value = "areceber";
  filtros.pagamento = "areceber";
  if (opts.desde) {
    const desde = dataInputBR(opts.desde);
    if (desde) {
      filtros.periodo = "custom";
      filtros.dataIni = desde;
      filtros.dataFim = "";
      const ini = $("dataIni");
      const fim = $("dataFim");
      if (ini) ini.value = filtros.dataIni;
      if (fim) fim.value = "";
      if ($("filtroPeriodo")) {
        $("filtroPeriodo").querySelectorAll(".filtro-chip").forEach((b) => {
          b.classList.toggle("ativo", b.dataset.periodo === "custom");
        });
      }
      if ($("filtroDatas")) $("filtroDatas").style.display = "";
    }
  }
  pedidosVisiveis = LIMITE_INICIAL_PEDIDOS;
  const btn = document.querySelector('.sidebar [data-aba="pedidos"]');
  if (btn) btn.click();
}

// Fechamento: modal de conferência por forma (Esperado x Em caixa x Diferença), sem
// contador de cédulas. O operador digita só o que está em mãos por forma; o servidor
// recalcula. Abre como .modal-overlay (centralizado + padding mobile) sobre o caixa.
function renderFechamentoCaixa(data) {
  // Guarda de reentrância: se o modal já está aberto (ex.: duplo-clique no botão), não
  // abre um 2º overlay com ids repetidos (quebraria máscara/recalc e vazaria listener).
  if (document.getElementById("fcOverlay")) return;
  const gatilho = document.activeElement; // p/ devolver o foco ao fechar (acessibilidade)
  const resumo = data.resumo || {};
  const esperadoEspecie = Number(resumo.esperadoEspecie) || 0;
  const recPorForma = resumo.recebidoPorForma || {};
  const cancPorForma = resumo.canceladoPorForma || {};

  // Todas as formas configuradas + as que receberam fora da config (raro). Dinheiro 1º.
  const configuradas = (data.formasPagamento || []).slice();
  Object.keys(recPorForma).forEach((f) => { if (!configuradas.includes(f)) configuradas.push(f); });
  const formaDin = configuradas.find(ehFormaDinheiro) || "Dinheiro";
  const formas = [formaDin, ...configuradas.filter((f) => !ehFormaDinheiro(f))];
  // Esperado por forma: Dinheiro carrega a espécie inteira; eletrônica = recebido líquido.
  const esperadoDe = (f) => ehFormaDinheiro(f)
    ? esperadoEspecie
    : ((Number(recPorForma[f]) || 0) - (Number(cancPorForma[f]) || 0));
  const linhas = formas.map((f, i) => ({ forma: f, esperado: esperadoDe(f), id: "fcEm-" + i }));

  const pendentes = Number(data.pedidosAReceber) || 0; // pedidos delivery/local a receber do turno
  const antigos = data.pedidosAReceberAntigos || {};
  const pendentesAntigos = Number(antigos.quantidade) || 0; // pedidos a receber anteriores ao turno
  const totalAntigos = Number(antigos.total) || 0;
  const mesasAbertas = Number(data.mesasAbertas) || 0; // mesas com consumo em aberto
  // Pedido antigo a receber também trava: o servidor recusa o fechamento com qualquer
  // pendência, de qualquer data (regra de 2026-09-12, `_contarAReceberTotal`).
  const bloqueado = pendentes > 0 || pendentesAntigos > 0 || mesasAbertas > 0;
  // Quem abriu e quem está fechando (P-07): as duas pessoas quando diferem.
  const fechando = typeof painelAtor !== "undefined" && painelAtor && painelAtor.tipo === "funcionario" ? painelAtor.nome : "";
  const operador = textoOperadoresCaixa((data.caixa && (data.caixa.abertoPorNome || data.caixa.operador)) || "", fechando);
  // Fechando o caixa de outra pessoa: o aviso diz de quem é. O PIN, quando
  // falta caixa.assumir, vem pelo pedido de autorização do api().
  const respFech = data.caixa && data.caixa.souResponsavel === false ? (data.caixa.responsavel || { nome: "" }) : null;
  const avisoOutro = respFech
    ? (respFech.nome
      ? `Você está fechando o caixa que está com <b>${escapar(respFech.nome)}</b>${respFech.desde ? " desde as " + horaCaixa(respFech.desde) : ""}. A diferença da contagem fica no período de ${escapar(respFech.nome)}.`
      : "Este caixa está sem responsável. O fechamento fica gravado com o seu nome.")
    : "";

  const linhaHTML = (l) => `
    <tr>
      <td class="fc-forma">${escapar(l.forma)}</td>
      <td class="fc-esp" data-rot="Esperado">R$ ${fmtBRn(l.esperado)}</td>
      <td class="fc-em" data-rot="Em caixa"><input id="${l.id}" class="fc-input" inputmode="numeric" value="0,00" aria-label="Em caixa: ${escapar(l.forma)}"></td>
      <td class="fc-dif" data-rot="Diferença" id="${l.id}-dif">R$ 0,00</td>
    </tr>`;

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "fcOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Fechamento de caixa");
  overlay.innerHTML = `
    <div class="fc-modal">
      <div class="fc-cab">
        <div class="fc-cab-tit">
          <h3>Fechamento de Caixa</h3>
          <span class="sub">Confira o que está em caixa por forma de pagamento</span>
        </div>
        ${operador ? `<span class="fc-operador">${SVG_OPERADOR}<span class="fc-op-nome">${escapar(operador)}</span></span>` : ""}
      </div>
      ${avisoOutro ? `<div class="cx-aviso-vencido fc-aviso-outro"><span>${avisoOutro}</span></div>` : ""}
      ${mesasAbertas > 0 ? `
      <div class="fc-bloqueio">
        <div class="fc-bloqueio-txt">
          <strong>${mesasAbertas} mesa${mesasAbertas > 1 ? "s" : ""} aberta${mesasAbertas > 1 ? "s" : ""}.</strong>
          <span>Feche as mesas (recebimento na aba Mesas) antes de fechar o caixa.</span>
        </div>
        <button type="button" id="fcVerMesas" class="secundario">Ir para Mesas</button>
      </div>` : ""}
      ${pendentes > 0 ? `
      <div class="fc-bloqueio">
        <div class="fc-bloqueio-txt">
          <strong>${pendentes} pedido${pendentes > 1 ? "s" : ""} com pagamento a receber.</strong>
          <span>Receba os pedidos do dia (aba Pedidos) antes de fechar o caixa.</span>
        </div>
        <button type="button" id="fcVerPedidos" class="secundario">Ver pedido${pendentes > 1 ? "s" : ""} a receber</button>
      </div>` : ""}
      ${pendentesAntigos > 0 ? `
      <div class="fc-bloqueio">
        <div class="fc-bloqueio-txt">
          <strong>${pendentesAntigos} pedido${pendentesAntigos > 1 ? "s" : ""} antigo${pendentesAntigos > 1 ? "s" : ""} a receber.</strong>
          <span>Total pendente: R$ ${fmtBRn(totalAntigos)}. Receba ${pendentesAntigos > 1 ? "esses pedidos" : "esse pedido"} (aba Pedidos) antes de fechar o caixa.</span>
        </div>
        <button type="button" id="fcVerPedidosAntigos" class="secundario">Ver pedido${pendentesAntigos > 1 ? "s" : ""} a receber</button>
      </div>` : ""}
      <div class="fc-conf">
        <table class="fc-conf-tab">
          <thead><tr><th class="fc-th-forma">Forma de pagamento</th><th>Esperado</th><th>Em caixa</th><th>Diferença</th></tr></thead>
          <tbody>${linhas.map(linhaHTML).join("")}</tbody>
          <tfoot><tr class="fc-total-linha">
            <td>Total</td>
            <td id="fcEspTotal" data-rot="Esperado">R$ 0,00</td>
            <td id="fcEmTotal" data-rot="Em caixa">R$ 0,00</td>
            <td class="fc-dif" data-rot="Diferença" id="fcDifTotal">R$ 0,00</td>
          </tr></tfoot>
        </table>
      </div>
      <div class="fc-acoes">
        <button class="secundario" id="fcCancelar">Cancelar</button>
        <button id="fcFechar"${bloqueado ? " disabled" : ""}>Fechar caixa</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  function fmtDifCell(el, dif) {
    if (!el) return;
    el.classList.remove("fc-sobra", "fc-falta");
    if (dif > 0.005) { el.textContent = "+ R$ " + fmtBRn(dif); el.classList.add("fc-sobra"); }
    else if (dif < -0.005) { el.textContent = "− R$ " + fmtBRn(-dif); el.classList.add("fc-falta"); }
    else { el.textContent = "R$ 0,00"; }
  }
  const valorDe = (id) => window.Dinheiro
    ? Dinheiro.valor(id)
    : (parseFloat(String($(id).value || "0").replace(/\./g, "").replace(",", ".")) || 0);
  function recalc() {
    let em = 0, esp = 0;
    linhas.forEach((l) => {
      const v = valorDe(l.id); em += v; esp += l.esperado;
      fmtDifCell($(l.id + "-dif"), v - l.esperado);
    });
    $("fcEspTotal").textContent = "R$ " + fmtBRn(esp);
    $("fcEmTotal").textContent = "R$ " + fmtBRn(em);
    fmtDifCell($("fcDifTotal"), em - esp);
  }
  function contadoAtual() {
    const c = {};
    linhas.forEach((l) => { c[l.forma] = valorDe(l.id); });
    return c;
  }
  const temContagem = () => linhas.some((l) => valorDe(l.id) > 0);
  let confirmando = false;
  function destruirModal() {
    document.removeEventListener("keydown", onKey);
    overlay.classList.add("saindo");
    overlay.addEventListener("animationend", () => overlay.remove(), { once: true });
    if (gatilho && gatilho.focus) gatilho.focus(); // devolve o foco ao botão que abriu
  }
  // Esc/clique-fora: confirma o descarte se já houver valores digitados (evita perder a
  // contagem por um toque acidental). "Cancelar" é intenção explícita → fecha direto.
  async function fecharComGuarda() {
    if (confirmando) return;
    if (temContagem()) {
      confirmando = true;
      const ok = await confirmar("Descartar a contagem?", "Você digitou valores que não foram salvos. Fechar mesmo assim?", "Descartar", "Continuar contando");
      confirmando = false;
      if (!ok) return;
    }
    destruirModal();
  }
  // Focus-trap: Tab/Shift+Tab circulam só dentro do modal (padrão de diálogo do painel).
  function onKey(e) {
    if (confirmando) return; // o diálogo de confirmação está por cima
    if (e.key === "Escape") { e.preventDefault(); fecharComGuarda(); return; }
    if (e.key !== "Tab") return;
    const els = Array.from(overlay.querySelectorAll("input, button")).filter((el) => !el.disabled && el.offsetParent !== null);
    if (!els.length) return;
    const primeiro = els[0], ultimo = els[els.length - 1];
    if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
  }

  linhas.forEach((l) => {
    if (window.Dinheiro) Dinheiro.mascarar(l.id); // mascarar já seleciona ao focar
    const inp = $(l.id);
    inp.addEventListener("input", recalc);
  });
  $("fcCancelar").addEventListener("click", destruirModal);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) fecharComGuarda(); });
  document.addEventListener("keydown", onKey);
  $("fcFechar").addEventListener("click", async () => {
    if (mesasAbertas > 0) { toast("Feche as mesas abertas antes de fechar o caixa."); return; }
    if (pendentes > 0 || pendentesAntigos > 0) { toast("Receba todos os pedidos antes de fechar o caixa.", "erro"); return; }
    // `confirmando` evita que o Esc/Tab do modal do caixa reajam enquanto o diálogo de
    // confirmação (por cima) está aberto.
    confirmando = true;
    const okFechar = await confirmar("Fechar o caixa agora?", "O caixa do dia será encerrado e não dá para reabrir pelo painel. Confira os valores antes de continuar.", "Fechar caixa", "Voltar");
    confirmando = false;
    if (!okFechar) return;
    const res = await fecharCaixaFinal(contadoAtual());
    if (!res) return;
    destruirModal();
    const dif = res.diferenca;
    toast(Math.abs(dif) < 0.005 ? "Caixa fechado, bateu certinho!" : (dif > 0 ? "Caixa fechado. Sobra de R$ " + fmtBRn(dif) : "Caixa fechado. Falta de R$ " + fmtBRn(-dif)));
    if (res.relatorio) verRelatorio("Relatório de fechamento", res.relatorio);
    carregarCaixa();
  });
  if (pendentes > 0 && $("fcVerPedidos")) $("fcVerPedidos").addEventListener("click", () => { destruirModal(); irParaPedidosAReceber({ desde: data.caixa && data.caixa.abertoEm }); });
  if (pendentesAntigos > 0 && $("fcVerPedidosAntigos")) $("fcVerPedidosAntigos").addEventListener("click", () => { destruirModal(); irParaPedidosAReceber({ desde: antigos.maisAntigoEm }); });
  if (mesasAbertas > 0 && $("fcVerMesas")) $("fcVerMesas").addEventListener("click", () => {
    destruirModal();
    const btn = document.querySelector("[data-aba='mesas']"); if (btn) btn.click();
  });

  recalc();
  const primeiro = linhas[0] && $(linhas[0].id); if (primeiro) primeiro.focus();
}

// Mesma regra do relatório impresso (relatorio-caixa.js, que o painel não
// carrega): as duas pessoas só quando quem fecha não é quem abriu (P-07).
function textoOperadoresCaixa(abriu, fecha) {
  const a = String(abriu || "").trim();
  const f = String(fecha || "").trim();
  if (a && f && a !== f) return "Aberto por " + a + ", fechado por " + f;
  return a || f;
}

// Visualização read-only do relatório de fechamento (a impressão é do agente).
function verRelatorio(titulo, texto) {
  const ov = $("relatorio-overlay");
  if (!ov) return;
  if ($("relatorio-titulo")) $("relatorio-titulo").textContent = titulo || "Relatório";
  if ($("relatorio-prev")) $("relatorio-prev").textContent = texto || "";
  ov.style.display = "flex";
}
function fecharRelatorio() { const ov = $("relatorio-overlay"); if (ov) ov.style.display = "none"; }
if ($("relatorio-fechar")) $("relatorio-fechar").addEventListener("click", fecharRelatorio);
if ($("relatorio-overlay")) $("relatorio-overlay").addEventListener("click", (e) => { if (e.target === $("relatorio-overlay")) fecharRelatorio(); });

// Envia a conferência por forma e devolve o resultado (relatório montado no SERVIDOR,
// fonte única e autoritativa). null em erro (já avisa). A UI/fechamento do modal fica
// no handler que chama.
async function fecharCaixaFinal(contado) {
  const r = await api("POST", "/api/caixa/fechar", { contado });
  if (!r || !r.ok) { const d = r ? await r.json().catch(() => ({})) : {}; toast(d.erro || "Não foi possível fechar o caixa. Tente de novo.", "erro"); return null; }
  return await r.json();
}

async function verHistoricoCaixa() {
  const box = $("caixaConteudo");
  // Toggle: se já está aberto, fecha (segundo clique).
  const existente = box.querySelector("#caixaHistBox");
  if (existente) { existente.remove(); return; }
  const r = await api("GET", "/api/caixa/historico");
  if (!r || !r.ok) return;
  const lista = await r.json();
  const difTxt = (c) => {
    if (c.diferenca == null) return { txt: "—", cls: "" };
    if (c.diferenca === 0) return { txt: "ok", cls: "chi-ok" };
    return c.diferenca > 0
      ? { txt: "▲ +R$ " + fmtBRn(c.diferenca), cls: "chi-sobra" }
      : { txt: "▼ −R$ " + fmtBRn(-c.diferenca), cls: "chi-falta" };
  };
  const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const html = lista.length
    ? lista.slice(0, 3).map((c) => {
        const d = difTxt(c);
        return `<div class="caixa-hist-item" data-id="${c.id}" tabindex="0" role="button" aria-label="Reabrir relatório do caixa de ${dataHora(c.fechadoEm)}">
          <div class="chi-info">
            <span class="chi-data">${dataHora(c.fechadoEm)}</span>
            <span class="chi-op">${c.operador ? escapar(c.operador) : "—"}</span>
          </div>
          <div class="chi-nums">
            <span>Caixa <b>R$ ${fmtBRn(c.totalEmCaixa || 0)}</b></span>
            <span>Fechado <b>R$ ${fmtBRn(c.contadoTotal || 0)}</b></span>
            <span class="chi-dif ${d.cls}">${d.txt}</span>
          </div>
        </div>`;
      }).join("")
    : "<p class='sub'>Nenhum caixa fechado ainda. Quando você fechar o caixa do dia, o resumo fica guardado aqui pra reabrir.</p>";
  const sec = document.createElement("div");
  sec.id = "caixaHistBox";
  sec.className = "caixa-resumo cx-hist";
  box.appendChild(sec);
  sec.innerHTML = `<h4>Caixas anteriores</h4>${lista.length ? "<p class='sub'>Os 3 últimos fechamentos. Toque para reabrir o relatório.</p>" : ""}${html}`;
  sec.querySelectorAll(".caixa-hist-item").forEach((el) => {
    const item = lista.find((c) => String(c.id) === el.dataset.id);
    const abrir = () => {
      if (item && item.relatorio) {
        verRelatorio("Relatório · " + new Date(item.fechadoEm).toLocaleString("pt-BR"), item.relatorio);
      } else {
        toast("Relatório indisponível para este fechamento.");
      }
    };
    el.addEventListener("click", abrir);
    el.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); abrir(); } });
  });
  sec.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

if ($("btnVerPlanosCaixa")) {
  $("btnVerPlanosCaixa").addEventListener("click", () => {
    abrirUpsell("caixa");
  });
}

if ($("btnVerPlanos")) {
  $("btnVerPlanos").addEventListener("click", () => {
    abrirUpsell("freteRaio");
  });
}

// ---- Faixas de frete por raio (Plano Completo) ----
let faixasFrete = []; // [{ ini, fim, valor }] em km / reais

function lerFaixasDoDOM() {
  const linhas = [];
  document.querySelectorAll("#freteFaixasBody tr").forEach((tr) => {
    const ini = parseFloat((tr.querySelector(".ff-ini") || {}).value) || 0;
    const fim = parseFloat((tr.querySelector(".ff-fim") || {}).value) || 0;
    const valorId = (tr.querySelector(".ff-valor") || {}).id;
    const valor = (valorId && window.Dinheiro) ? Dinheiro.valor(valorId) : 0;
    linhas.push({ ini, fim, valor });
  });
  return linhas;
}

function renderFaixas() {
  const body = $("freteFaixasBody");
  if (!body) return;
  body.innerHTML = faixasFrete.map((f, i) =>
    "<tr>" +
      '<td><input type="number" class="ff-ini" min="0" step="0.1" value="' + (Number(f.ini) || 0) + '" /></td>' +
      '<td><input type="number" class="ff-fim" min="0" step="0.1" value="' + (Number(f.fim) || 0) + '" /></td>' +
      '<td><input type="text" inputmode="numeric" class="ff-valor" id="ffValor' + i + '" /></td>' +
      '<td><button type="button" class="ff-remover" data-i="' + i + '" aria-label="Remover faixa">' + ICO_LIXEIRA + '</button></td>' +
    "</tr>"
  ).join("");
  faixasFrete.forEach((f, i) => {
    if (window.Dinheiro) { Dinheiro.mascarar("ffValor" + i); Dinheiro.setValor("ffValor" + i, Number(f.valor) || 0); }
  });
  body.querySelectorAll(".ff-remover").forEach((b) => {
    b.addEventListener("click", () => {
      faixasFrete = lerFaixasDoDOM();
      faixasFrete.splice(Number(b.dataset.i), 1);
      renderFaixas();
    });
  });
}

if ($("btnAddFaixa")) {
  $("btnAddFaixa").addEventListener("click", () => {
    faixasFrete = lerFaixasDoDOM();
    const ult = faixasFrete[faixasFrete.length - 1];
    const ini = ult ? (Number(ult.fim) || 0) : 0;
    faixasFrete.push({ ini, fim: ini + 2, valor: 0 });
    renderFaixas();
  });
}

// ---- Bairros de frete por bairro (Plano Completo) ----
let bairrosFrete = []; // [{ nome, valor }]

function lerBairrosDoDOM() {
  const linhas = [];
  document.querySelectorAll("#freteBairrosBody tr").forEach((tr) => {
    const nome = ((tr.querySelector(".fb-nome") || {}).value || "").trim();
    const valorId = (tr.querySelector(".fb-valor") || {}).id;
    const valor = (valorId && window.Dinheiro) ? Dinheiro.valor(valorId) : 0;
    if (nome) linhas.push({ nome, valor });
  });
  return linhas;
}

function renderBairros() {
  const body = $("freteBairrosBody");
  if (!body) return;
  body.innerHTML = bairrosFrete.map((b, i) =>
    "<tr>" +
      '<td><input type="text" class="fb-cep" id="fbCep' + i + '" inputmode="numeric" maxlength="9" placeholder="CEP (opcional)" /></td>' +
      '<td><input type="text" class="fb-nome" id="fbNome' + i + '" placeholder="Ex.: Centro" value="' + escapar(b.nome || "") + '" /></td>' +
      '<td><input type="text" inputmode="numeric" class="fb-valor" id="fbValor' + i + '" /></td>' +
      '<td><button type="button" class="ff-remover" data-i="' + i + '" aria-label="Remover bairro">' + ICO_LIXEIRA + '</button></td>' +
    "</tr>"
  ).join("");
  bairrosFrete.forEach((b, i) => {
    if (window.Dinheiro) { Dinheiro.mascarar("fbValor" + i); Dinheiro.setValor("fbValor" + i, Number(b.valor) || 0); }
    // CEP é só um AJUDANTE: preenche o campo Bairro pelo ViaCEP (não é armazenado).
    // Se o CEP não trouxer bairro (ex.: CEP único de cidade), o campo fica como está → digita à mão.
    if (window.EnderecoCep) EnderecoCep.ligarBuscaCep({ cep: "fbCep" + i, bairro: "fbNome" + i });
  });
  body.querySelectorAll(".ff-remover").forEach((btn) => {
    btn.addEventListener("click", () => {
      bairrosFrete = lerBairrosDoDOM();
      bairrosFrete.splice(Number(btn.dataset.i), 1);
      renderBairros();
    });
  });
}

if ($("btnAddBairro")) {
  $("btnAddBairro").addEventListener("click", () => {
    bairrosFrete = lerBairrosDoDOM();
    bairrosFrete.push({ nome: "", valor: 0 });
    renderBairros();
  });
}

if ($("btnVerPlanosBairro")) {
  $("btnVerPlanosBairro").addEventListener("click", () => abrirUpsell("bairro"));
}

// ============================================================
// CONTA DE ACESSO (e-mail/senha de login)
// ============================================================
async function carregarConta() {
  const r = await api("GET", "/api/conta");
  if (r && r.ok) {
    const c = await r.json();
    $("contaEmail").textContent = c.email || "—";
    planoAtual = c.plano || "essencial";
    renderEntregaModo(); // re-renderiza o gating do frete por raio com o plano já conhecido
    renderImpressoraGate(); // gating da sub-aba Impressora
    rebaseConfigSeLimpa();
    // Filtro de pagamento na lista de Pedidos só faz sentido no Completo (tem Caixa).
    const fpag = $("filtroPagamento");
    if (fpag) fpag.hidden = planoAtual !== "completo";
  }
}

// Mostra/esconde um form de conta, limpando campos e aviso ao abrir.
function alternarFormConta(formId, mostrar) {
  const form = $(formId);
  if (!form) return;
  form.hidden = !mostrar;
  // Limpa ao abrir E ao fechar: fechando, a senha digitada ficava no input até
  // alguém reabrir o formulário.
  form.querySelectorAll("input").forEach((i) => (i.value = ""));
  const aviso = form.querySelector(".aviso");
  if (aviso) { aviso.textContent = ""; aviso.className = "aviso"; }
  if (mostrar) {
    const primeiro = form.querySelector("input");
    if (primeiro) primeiro.focus();
  }
}

$("btnTrocarEmail").addEventListener("click", () => {
  alternarFormConta("formSenha", false);
  alternarFormConta("formEmail", $("formEmail").hidden);
});
$("btnTrocarSenha").addEventListener("click", () => {
  alternarFormConta("formEmail", false);
  alternarFormConta("formSenha", $("formSenha").hidden);
});
document.querySelectorAll("[data-cancelar]").forEach((b) =>
  b.addEventListener("click", () => alternarFormConta(b.dataset.cancelar, false))
);

function avisoConta(id, texto, ok) {
  const el = $(id);
  el.textContent = texto;
  el.className = "aviso " + (ok ? "" : "erro");
}

$("formEmail").addEventListener("submit", async (e) => {
  e.preventDefault();
  const novoEmail = $("emailNovo").value.trim();
  const senhaAtual = $("emailSenha").value;
  if (!novoEmail || !senhaAtual) return avisoConta("avisoEmail", "Preencha o novo e-mail e a senha atual.");
  const btn = $("btnSalvarEmail");
  btn.disabled = true; btn.textContent = "Salvando...";
  const r = await api("PATCH", "/api/conta/email", { novoEmail, senhaAtual });
  btn.disabled = false; btn.textContent = "Salvar e-mail";
  const data = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) {
    $("contaEmail").textContent = data.email || novoEmail;
    alternarFormConta("formEmail", false);
    toast("E-mail alterado!");
  } else {
    avisoConta("avisoEmail", (data && data.erro) || "Não foi possível alterar o e-mail.");
  }
});

$("formSenha").addEventListener("submit", async (e) => {
  e.preventDefault();
  const senhaAtual = $("senhaAtual").value;
  const novaSenha = $("senhaNova").value;
  const novaSenha2 = $("senhaNova2").value;
  if (!senhaAtual || !novaSenha) return avisoConta("avisoSenha", "Preencha todos os campos.");
  if (novaSenha.length < 6) return avisoConta("avisoSenha", "A nova senha deve ter ao menos 6 caracteres.");
  if (novaSenha !== novaSenha2) return avisoConta("avisoSenha", "As senhas não conferem.");
  const btn = $("btnSalvarSenha");
  btn.disabled = true; btn.textContent = "Salvando...";
  const r = await api("PATCH", "/api/conta/senha", { senhaAtual, novaSenha });
  btn.disabled = false; btn.textContent = "Salvar senha";
  const data = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) {
    alternarFormConta("formSenha", false);
    toast("Senha alterada!");
  } else {
    avisoConta("avisoSenha", (data && data.erro) || "Não foi possível alterar a senha.");
  }
});

// ============================================================
// PRIVACIDADE E DADOS (LGPD) — exportar / excluir conta
// ============================================================
$("btnExportarDados").addEventListener("click", async () => {
  const btn = $("btnExportarDados");
  const txt = btn.textContent;
  btn.disabled = true; btn.textContent = "Exportando...";
  try {
    const r = await api("GET", "/api/conta/exportar");
    if (!r || !r.ok) throw new Error();
    const dados = await r.json();
    const blob = new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const slug = (dados.empresa && dados.empresa.slug) || "conta";
    const a = document.createElement("a");
    a.href = url; a.download = "nymbus-dados-" + slug + ".json";
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
    toast("Dados exportados!");
  } catch (e) {
    toast("Não foi possível exportar os dados.", "erro");
  } finally {
    btn.disabled = false; btn.textContent = txt;
  }
});

$("btnAbrirExcluir").addEventListener("click", () => {
  const abrindo = $("formExcluir").hidden;
  alternarFormConta("formExcluir", abrindo);
  $("btnConfirmarExcluir").disabled = true;
  if (abrindo) {
    // Alerta de assinatura ativa: status com cobrança viva no Stripe.
    const st = (assinaturaAtual && assinaturaAtual.status) || "";
    const temAssinatura = ["trialing", "active", "past_due"].includes(st);
    $("excluirAvisoAssinatura").hidden = !temAssinatura;
  }
});
$("excluirConfirma").addEventListener("input", () => {
  $("btnConfirmarExcluir").disabled = $("excluirConfirma").value.trim() !== "EXCLUIR";
});
$("formExcluir").addEventListener("submit", async (e) => {
  e.preventDefault();
  const senhaAtual = $("excluirSenha").value;
  const confirmacao = $("excluirConfirma").value.trim();
  if (confirmacao !== "EXCLUIR") return avisoConta("avisoExcluir", 'Digite "EXCLUIR" para confirmar.');
  if (!senhaAtual) return avisoConta("avisoExcluir", "Informe sua senha atual.");
  const btn = $("btnConfirmarExcluir");
  btn.disabled = true; btn.textContent = "Excluindo...";
  const r = await api("DELETE", "/api/conta", { senhaAtual, confirmacao });
  const data = r ? await r.json().catch(() => ({})) : {};
  if (r && r.ok) {
    // Sem limpeza de token aqui: o painel do restaurante nunca guardou o token no
    // sessionStorage (ele vive em memória + cookie httpOnly), e o servidor já
    // derruba os cookies em `limparSessaoCookies` ao apagar a conta.
    location.href = "/";
  } else {
    btn.disabled = false; btn.textContent = "Excluir permanentemente";
    avisoConta("avisoExcluir", (data && data.erro) || "Não foi possível excluir a conta.");
  }
});

// Ícones de tendência para o comparativo do dashboard
const ICO_TREND_UP = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>`;
const ICO_TREND_DOWN = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>`;
// ============================================================
// DASHBOARD
// ============================================================
async function carregarDashboard() {
  // Agora o servidor agrega tudo (GET /api/dashboard) — o front só EXIBE. Antes isto
  // baixava o histórico inteiro e recalculava no cliente (lento e cada vez pior).
  const r = await api("GET", "/api/dashboard");
  if (!r) return;
  if (!r.ok) { toast("Não foi possível carregar o Dashboard.", "erro"); return; }
  try {
    const d = await r.json();
    const v = d.vendas || {}, L = d.labels || {};

    // ---- Vendas por janela (faturamento de produtos, sem frete) ----
    const setVendaCard = (idVal, valor, idSub, sub) => {
      if ($(idVal)) $(idVal).textContent = "R$ " + moedaBR(valor || 0);
      if ($(idSub)) $(idSub).textContent = sub || "";
    };
    setVendaCard("dashVendasHoje", v.hoje, "dashVendasHojeSub", L.hoje);
    setVendaCard("dashVendasOntem", v.ontem, "dashVendasOntemSub", L.ontem);
    setVendaCard("dashVendas7", v.sete, "dashVendas7Sub", L.sete);
    setVendaCard("dashVendaMes", v.mes, "dashVendaMesSub", L.mes);

    // ---- Gráficos (30 dias / 12 meses) ----
    renderBarras("dashChartDia", d.serieDia || []);
    renderBarras("dashChartMes", d.serieMes || []);

    // ---- 10 mais vendidos (por faturamento) ----
    const top10 = d.top10 || [];
    const elTop = $("dashTop10");
    if (elTop) elTop.innerHTML = top10.length
      ? top10.map((t) => `<li><span class="dash-top-nome">${escapar(t.nome)}</span><span class="dash-top-val">R$ ${moedaBR(t.valor)}</span></li>`).join("")
      : '<li class="dash-vazio">Ainda sem vendas no mês. Seus itens campeões aparecem aqui conforme os pedidos entram.</li>';

    // ---- Ranking de grupos (por quantidade) ----
    const ranking = d.ranking || [];
    const maxG = Math.max(1, ...ranking.map((r2) => r2.qtd));
    const elRank = $("dashRankGrupos");
    if (elRank) elRank.innerHTML = ranking.length
      ? ranking.map((r2) => `<div class="dash-rank-linha"><span class="dash-rank-nome">${escapar(r2.nome)}</span><span class="dash-rank-barra"><span style="width:${Math.round((r2.qtd / maxG) * 100)}%"></span></span><span class="dash-rank-qtd">${r2.qtd}</span></div>`).join("")
      : '<p class="dash-vazio">Ainda sem vendas no mês. O ranking por categoria aparece aqui quando as vendas começam.</p>';

    // ---- Visão geral (qualidade/origem das vendas do mês) ----
    const vg = d.visao || {};
    const canaisStr = (vg.canais && vg.canais.length) ? vg.canais.map((c) => c.nome + " " + c.pct + "%").join(" · ") : "—";
    const pagStr = vg.pagamento ? vg.pagamento.nome + " (" + vg.pagamento.pct + "%)" : "—";
    const elVisao = $("dashVisaoGeral");
    if (elVisao) elVisao.innerHTML = [
      ["Ticket médio", "R$ " + moedaBR(vg.ticket || 0), false],
      ["Taxa de cancelamento", (vg.taxaCanc || 0) + "%", false],
      ["Canais", canaisStr, true],
      ["Pagamento mais usado", pagStr, true],
    ].map(([l, val, mini]) => `<div class="dash-visao-linha"><span>${l}</span><strong${mini ? ' class="dash-visao-mini"' : ""}>${escapar(val)}</strong></div>`).join("");

  } catch (e) {
    console.error("Dashboard error:", e);
    toast("Não foi possível carregar o Dashboard.", "erro");
  }
}

// Mini gráfico de barras (SVG puro, sem lib). serie = array de números OU de
// { valor, rotulo } — quando há rótulo, o hover mostra "rótulo · R$ valor".
function renderBarras(id, serie) {
  const el = $(id);
  if (!el) return;
  const dados = (Array.isArray(serie) ? serie : []).map((d) =>
    (d && typeof d === "object") ? { valor: Number(d.valor) || 0, rotulo: String(d.rotulo || "") } : { valor: Number(d) || 0, rotulo: "" });
  const max = Math.max(1, ...dados.map((d) => d.valor));
  const n = dados.length || 1;
  const slot = 100 / n;
  const bw = slot * 0.68;
  const off = (slot - bw) / 2;
  const bars = dados.map((d, idx) => {
    const h = max > 0 ? d.valor / max * 96 : 0;
    const x = idx * slot + off;
    const y = 100 - Math.max(h, 0.6);
    const tip = (d.rotulo ? d.rotulo + " · " : "") + "R$ " + moedaBR(d.valor);
    return `<rect class="dash-bar" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${bw.toFixed(2)}" height="${Math.max(h, 0.6).toFixed(2)}" rx="0.6" data-tip="${escapar(tip)}"><title>${escapar(tip)}</title></rect>`;
  }).join("");
  el.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${bars}</svg>`;
  ligarTooltipBarras(el);
}

// Tooltip único (reaproveitado), preso ao body — segue o cursor sobre a barra.
function dashTooltipEl() {
  let t = document.getElementById("dashChartTip");
  if (!t) {
    t = document.createElement("div");
    t.id = "dashChartTip";
    t.className = "dash-tip";
    document.body.appendChild(t);
  }
  return t;
}

// Liga o tooltip UMA vez por container (delegação): os listeners ficam no container
// e sobrevivem à troca do innerHTML, então não duplicam a cada refresh do dashboard.
function ligarTooltipBarras(el) {
  if (el.dataset.tipWired) return;
  el.dataset.tipWired = "1";
  const tip = dashTooltipEl();
  const limpar = () => {
    tip.classList.remove("on");
    el.querySelectorAll(".dash-bar.hl").forEach((b) => b.classList.remove("hl"));
  };
  el.addEventListener("pointermove", (e) => {
    const r = e.target.closest(".dash-bar");
    if (!r) { limpar(); return; }
    el.querySelectorAll(".dash-bar.hl").forEach((b) => { if (b !== r) b.classList.remove("hl"); });
    r.classList.add("hl");
    tip.textContent = r.getAttribute("data-tip") || "";
    tip.classList.add("on");
    const pad = 12;
    let x = e.clientX + pad, y = e.clientY + pad;
    if (x + tip.offsetWidth > window.innerWidth - 4) x = e.clientX - tip.offsetWidth - pad;
    if (y + tip.offsetHeight > window.innerHeight - 4) y = e.clientY - tip.offsetHeight - pad;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
  });
  el.addEventListener("pointerleave", limpar);
}

// ============================================================
// PEDIDOS
// ============================================================
let pedidosCache = [];
const filtros = { periodo: "hoje", tipo: "todos", canal: "todos", busca: "", dataIni: "", dataFim: "", pagamento: "todos" };

// "Carregar mais": mostra 30 pedidos de cara e soma 20 a cada clique, sem nunca
// renderizar o período inteiro de uma vez. A conta vive em PaginacaoPedidos.
const LIMITE_INICIAL_PEDIDOS = 30;
const INCREMENTO_PEDIDOS = 20;
let pedidosVisiveis = LIMITE_INICIAL_PEDIDOS;
let listaPedidosAtual = []; // lista filtrada atual (para crescer sem refazer o cálculo)

// Só busca os pedidos do tenant; o recorte (período/tipo/busca) e as métricas
// são calculados no front em renderPedidos() a partir deste conjunto.
async function carregarPedidos() {
  $("pedidosContainer").innerHTML = '<div class="estado-vazio"><p class="sub">Carregando…</p></div>';
  try {
    // O servidor recorta pela janela do período (fuso BR) — não baixa mais o
    // histórico inteiro. Os demais filtros (tipo/canal/busca/pagamento) seguem no cliente.
    const qs = new URLSearchParams();
    if (filtros.periodo === "hoje" || filtros.periodo === "7dias") qs.set("periodo", filtros.periodo);
    else if (filtros.periodo === "custom") {
      if (filtros.dataIni) qs.set("desde", filtros.dataIni);
      if (filtros.dataFim) qs.set("ate", filtros.dataFim);
    }
    const url = "/api/pedidos" + (qs.toString() ? "?" + qs.toString() : "");
    const r = await api("GET", url);
    if (!r) return;
    if (!r.ok) throw new Error("HTTP " + r.status);
    pedidosCache = await r.json();
    renderPedidos();
  } catch (e) {
    toast("Não foi possível carregar os pedidos. Verifique a conexão e tente de novo.", "erro");
  }
}

// O que mostrar no campo "Pagamento" de um pedido: o resumo com valor por forma
// quando já foi pago (é a informação mais completa, e a única que descreve venda
// dividida), e a forma escolhida enquanto está a receber. As duas moram em colunas
// separadas desde 2026-08-24: `pagamento` é a FORMA, `pagamentoResumo` é como foi
// pago de fato.
function textoPagamento(p) {
  return (p && (p.pagamentoResumo || p.pagamento)) || "";
}

// Exporta os pedidos atualmente filtrados (período + tipo + busca) em CSV (Excel BR: ; + BOM).
function exportarPedidosCSV() {
  const lista = listaPedidosAtual || [];
  if (!lista.length) { toast("Nenhum pedido para exportar.", "erro"); return; }
  // Neutraliza injeção de fórmula (CSV injection): valores começando com = + - @
  // TAB ou CR são interpretados como fórmula no Excel/Sheets → prefixa com apóstrofo.
  const esc = (v) => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const resumoItens = (p) => (p.itens || [])
    .map((i) => `${i.qtd || 1}x ${i.nome}${i.observacao ? ` (${i.observacao})` : ""}`)
    .join(" | ");
  const cab = ["Numero", "Data", "Cliente", "Telefone", "Tipo", "Endereco", "Pagamento", "Itens", "Total", "Avisado"];
  const linhas = lista.map((p) => [
    p.numero,
    new Date(p.criadoEm).toLocaleString("pt-BR"),
    p.cliente || "",
    telefoneFmt(p),
    p.tipoEntrega || "",
    p.endereco || "",
    textoPagamento(p),
    resumoItens(p),
    "R$ " + moedaBR(p.total || 0),
    p.avisadoEm ? "Sim" : "Nao",
  ].map(esc).join(";"));
  const csv = "﻿" + [cab.map(esc).join(";"), ...linhas].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast(`${lista.length} pedido(s) exportado(s).`, "sucesso");
}

// Telefone limpo para exibição (nunca o id cru). Formata 55+DDD+número.
function telefoneFmt(p) {
  const d = (p.telefone || "").replace(/\D/g, "");
  if (!d) return "—";
  if (d.length >= 12 && d.startsWith("55")) {
    const ddd = d.slice(2, 4), resto = d.slice(4);
    if (resto.length === 9) return `(${ddd}) ${resto.slice(0, 5)}-${resto.slice(5)}`;
    if (resto.length === 8) return `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`;
  }
  // Sem o 55: é como o PDV grava o telefone digitado no caixa.
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

// Tipo de atendimento do pedido: Entrega, Retirada ou Local (consumo no local —
// cobre mesa e balcão do PDV, ambos com tipoEntrega "Balcão").
function tipoPedido(p) {
  if (p.tipoEntrega === "Entrega") return "Entrega";
  if (p.tipoEntrega === "Retirada") return "Retirada";
  if (p.tipoEntrega === "Comanda") return "Comanda";
  return "Local";
}
const ICO_TIPO = {
  Entrega: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>',
  Retirada: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>',
  Comanda: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h6"/></svg>',
  Local: '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
};
const CLS_TIPO = { Entrega: "tag-entrega", Retirada: "tag-retirada", Comanda: "tag-local", Local: "tag-local" };
function tagTipo(p) {
  const t = tipoPedido(p);
  return `<span class="tag ${CLS_TIPO[t]}">${ICO_TIPO[t]} ${t}</span>`;
}

// Selo de pagamento: mostra status do pedido (cancelado para todos; recebido/a receber para Completo).
function seloPagamento(p) {
  if (p.status === "cancelado") return '<span class="selo-pag selo-cancelado">Cancelado</span>';
  if (planoAtual !== "completo") return "";
  if (p.recebidoEm) return '<span class="selo-pag selo-pago">Recebido</span>';
  return '<span class="selo-pag selo-areceber">A receber</span>';
}

// Canal de origem do pedido, pela coluna `origem` (web/pdv/mesa):
//   Mesa     -> origem 'mesa' (salão);
//   Balcão   -> origem 'pdv' (qualquer tipo de venda no local);
//   WhatsApp -> origem 'web' (cardápio web via link).
// A borda antiga acabou: venda de PDV feita como Entrega/Retirada tem origem 'pdv'
// e já não é contada como WhatsApp. O fallback abaixo é só para registro anterior
// à coluna, que nasceu sem ela.
function canalPedido(p) {
  // Fonte de verdade: a coluna `origem` (web/pdv/mesa). Uma venda de PDV-Entrega
  // tem origem 'pdv' (canal Balcão) e tipo Entrega — sem a borda antiga.
  if (p.origem === "mesa") return "Mesa";
  if (p.tipoEntrega === "Comanda") return "Comanda";
  if (p.origem === "pdv") return "Balcão";
  if (p.origem === "web") return "WhatsApp";
  // Fallback p/ registro antigo sem origem: infere por mesa/tipo.
  if (p.mesaId != null) return "Mesa";
  if (p.tipoEntrega === "Balcão") return "Balcão";
  if (p.tipoEntrega === "Comanda") return "Comanda";
  return "WhatsApp";
}

const ICO_CANAL = {
  WhatsApp: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38c1.45.79 3.08 1.21 4.79 1.21h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2zm0 1.67c2.2 0 4.27.86 5.82 2.42a8.18 8.18 0 0 1 2.41 5.82c0 4.54-3.7 8.23-8.24 8.23-1.52 0-3.01-.41-4.3-1.18l-.31-.18-3.12.82.83-3.04-.2-.32a8.16 8.16 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.24-8.23zm4.52 9.79c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.12-.16.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.23-1.47-1.38-1.72-.14-.25-.02-.38.11-.51.11-.11.25-.29.37-.43.13-.14.17-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.42-.14 0-.31-.02-.47-.02-.17 0-.43.06-.66.31-.23.25-.86.85-.86 2.07 0 1.22.89 2.4 1.01 2.56.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.48-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.14-1.18-.06-.1-.22-.16-.47-.28z"/></svg>',
  "Balcão": '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>',
  Comanda: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h6"/></svg>',
  Mesa: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h18"/><path d="M5 10V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M6 10v10"/><path d="M18 10v10"/></svg>',
};
function canalTag(p) {
  const c = canalPedido(p);
  const cls = c === "Mesa" ? "canal-mesa" : (c === "Balcão" || c === "Comanda") ? "canal-balcao" : "canal-whats";
  return `<span class="canal-tag ${cls}">${ICO_CANAL[c] || ICO_CANAL["Balcão"]} ${c}</span>`;
}

// Ações rápidas na linha (desktop, hover) — só Plano Completo. Reimprimir (não
// cancelado) e Receber pagamento (não recebido e não cancelado). Resolve o pedido
// pelo id no cache no handler, então a célula só precisa do data-pid.
const ICO_PRINTER = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>';
const ICO_MONEY = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>';
function linhaAcoesHtml(p) {
  if (planoAtual !== "completo") return "";
  if (p.status === "cancelado") return `<td class="ped-acoes-cel"></td>`;
  let btns = `<button class="ped-acao-btn" data-acao="reimprimir" data-pid="${p.id}" title="Reimprimir comanda" aria-label="Reimprimir comanda">${ICO_PRINTER}</button>`;
  // Mesa NÃO recebe aqui — é pago na aba Mesas (Fechar Conta/Receber Parcial),
  // que escolhe a forma, aplica taxa de serviço e faz split.
  if (!p.recebidoEm && p.origem !== "mesa") {
    btns += `<button class="ped-acao-btn" data-acao="receber" data-pid="${p.id}" title="Receber pagamento" aria-label="Receber pagamento">${ICO_MONEY}</button>`;
  }
  return `<td class="ped-acoes-cel"><div class="ped-acoes">${btns}</div></td>`;
}

// Modal "Receber pagamento" (Pedidos): SPLIT de formas somando o total do pedido.
// Pré-seleciona a forma informada e já preenche o valor com o total (1 forma = 1
// clique). Ao receber, chama aoReceber(). Só para pedidos NÃO-mesa (mesa recebe na
// aba Mesas). Mesmo modelo do PDV: dinheiro pode exceder (troco), demais limitam ao restante.
let pedReceberFormaSel = null;
let pedReceberPagamentos = [];
let pedReceberAlvo = 0;
let pedReceberPedido = null;
let pedReceberCallback = null;
function pedReceberPagoTotal() { return Math.round(pedReceberPagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0) * 100) / 100; }
function abrirPedReceber(p, aoReceber) {
  window.ContasReceber?.reiniciarPrazo("pedReceber");
  if (!p) return;
  pedReceberPedido = p;
  pedReceberCallback = aoReceber;
  pedReceberAlvo = Math.round((Number(p.total) || 0) * 100) / 100;
  pedReceberPagamentos = [];
  // Sem lista de reserva aqui: `mesaFormasPagamento` já cai no vocabulário único
  // (`Pagamentos.FORMAS_PAGAMENTO`) e nunca devolve vazio. A que estava neste `||`
  // carregava as grafias antigas ("Pix", "Cartão Débito") e um "Outros" que não
  // existe no vocabulário — inalcançável, mas se voltasse a valer o servidor
  // recusaria o recebimento, porque a validação confere contra a lista canônica.
  const formas = window.ContasReceber?.formasVenda(mesaFormasPagamento()) || mesaFormasPagamento();
  // Pré-seleciona a forma informada, se estiver na lista; senão, a primeira.
  pedReceberFormaSel = formas.indexOf(p.pagamento) >= 0 ? p.pagamento : formas[0];
  const X = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  const tiles = formas.map((f) =>
    '<button type="button" class="pdv-forma' + (f === pedReceberFormaSel ? " ativo" : "") + '" data-pforma="' + pdvEsc(f) + '">' + pdvIconeForma(f) + "<span>" + pdvEsc(f) + "</span></button>"
  ).join("");
  $("pedReceberCaixa").innerHTML =
    '<button type="button" class="pdv-modal-x" id="pedReceberFechar" aria-label="Fechar">' + X + "</button>" +
    '<h3 class="pdv-modal-titulo">Receber pagamento</h3>' +
    '<div class="pdv-modal-corpo">' +
      '<div class="mesa-pagar-resumo"><div class="mesa-pagar-linha total"><span>Pedido #' + pdvEsc(String(p.numero)) + "</span><span>" + moedaBR(p.total) + "</span></div></div>" +
      '<span class="pdv-ops-tit">Forma de pagamento</span>' +
      '<div class="pdv-formas">' + tiles + "</div>" +
      '<div class="pdv-pg-add-row"><div class="campo-prefixo pdv-pg-campo"><span class="campo-prefixo-moeda">R$</span><input id="pedReceberValor" type="text" inputmode="numeric" placeholder="0,00" /></div><button type="button" class="pdv-pg-addbtn" id="pedReceberAdd">Adicionar</button></div>' +
      '<div class="pdv-pg-lista" id="pedReceberLista"></div>' +
      (window.ContasReceber?.blocoPrazo("pedReceber") || "") +
      '<div class="mesa-pagar-resumo" style="margin-top:10px">' +
        '<div class="mesa-pagar-linha"><span>Pago agora</span><span id="pedReceberPago">R$ 0,00</span></div>' +
        '<div class="mesa-pagar-linha" id="pedReceberTotalPrazo" hidden><span>A Prazo</span><span></span></div>' +
        '<div class="mesa-pagar-linha falta"><span>Falta</span><span id="pedReceberFalta">' + moedaBR(p.total) + "</span></div>" +
        '<div class="mesa-pagar-linha"><span>Troco</span><span id="pedReceberTroco">R$ 0,00</span></div>' +
      "</div>" +
      '<p class="sub" style="margin:10px 0 0">Confirme como o cliente pagou. Exige caixa aberto.</p>' +
    "</div>" +
    '<div class="pdv-modal-rodape">' +
      '<button type="button" class="secundario" id="pedReceberCancelar">Cancelar</button>' +
      '<button type="button" class="primario" id="pedReceberConfirmar" disabled>Receber</button>' +
    "</div>";
  $("pedReceberOverlay").hidden = false;
  $("pedReceberFechar").addEventListener("click", fecharPedReceber);
  $("pedReceberCancelar").addEventListener("click", fecharPedReceber);
  $("pedReceberBg").addEventListener("click", fecharPedReceber);
  $("pedReceberCaixa").querySelectorAll("[data-pforma]").forEach((b) => b.addEventListener("click", () => {
    pedReceberFormaSel = b.dataset.pforma;
    $("pedReceberCaixa").querySelectorAll("[data-pforma]").forEach((x) => x.classList.toggle("ativo", x === b));
    const inp = $("pedReceberValor"); if (inp) inp.focus();
    pedReceberRecalc();
  }));
  const valInp = $("pedReceberValor");
  if (window.Dinheiro) { Dinheiro.mascarar(valInp); Dinheiro.setValor(valInp, pedReceberAlvo); } // mascarar já seleciona ao focar
  $("pedReceberAdd").addEventListener("click", pedReceberAdd);
  valInp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); pedReceberAdd(); } });
  valInp.addEventListener("input", pedReceberRecalc);
  $("pedReceberConfirmar").addEventListener("click", pedReceberConfirmar);
  renderPedReceberLista();
}
function pedReceberAdd() {
  let v = window.Dinheiro ? Dinheiro.valor($("pedReceberValor")) : 0;
  if (!(v > 0)) { toast("Informe o valor.", "erro"); return; }
  if (!pedReceberFormaSel) { toast("Escolha a forma de pagamento.", "erro"); return; }
  const restante = Math.round((pedReceberAlvo - pedReceberPagoTotal()) * 100) / 100;
  // Só dinheiro pode exceder (gera troco); demais formas limitam ao restante.
  if (!pdvEhDinheiro(pedReceberFormaSel)) {
    if (restante <= 0) { toast("Pagamento já fechado.", "erro"); return; }
    v = Math.min(v, restante);
  }
  pedReceberPagamentos.push({ forma: pedReceberFormaSel, valor: v });
  renderPedReceberLista();
  const novoRest = Math.max(0, Math.round((pedReceberAlvo - pedReceberPagoTotal()) * 100) / 100);
  if (window.Dinheiro) Dinheiro.setValor($("pedReceberValor"), novoRest);
  pedReceberRecalc();
}
function renderPedReceberLista() {
  const box = $("pedReceberLista");
  if (box) {
    box.innerHTML = pedReceberPagamentos.map((p, i) =>
      '<div class="pdv-pg-item">' + pdvIconeForma(p.forma) + "<span>" + pdvEsc(p.forma) + "</span><strong>" + pdvMoney(p.valor) + '</strong><button type="button" data-rmppg="' + i + '" aria-label="Remover">' + ICO_LIXEIRA + '</button></div>'
    ).join("");
    box.querySelectorAll("[data-rmppg]").forEach((b) => b.addEventListener("click", () => { pedReceberPagamentos.splice(Number(b.dataset.rmppg), 1); renderPedReceberLista(); }));
  }
  pedReceberRecalc();
}
function pedReceberRecalc() {
  window.ContasReceber?.atualizarPrazo("pedReceber", pedReceberFormaSel, pedReceberPagamentos, window.Dinheiro?.valor("pedReceberValor"));
  const pago = pedReceberPagoTotal();
  const falta = Math.max(0, Math.round((pedReceberAlvo - pago) * 100) / 100);
  const troco = Math.max(0, Math.round((pago - pedReceberAlvo) * 100) / 100);
  atualizarTotalPrazo("pedReceber", pedReceberPagamentos, pago);
  if ($("pedReceberFalta")) $("pedReceberFalta").textContent = pdvMoney(falta);
  if ($("pedReceberTroco")) $("pedReceberTroco").textContent = pdvMoney(troco);
  if ($("pedReceberConfirmar")) $("pedReceberConfirmar").disabled = !(pedReceberPagamentos.length && falta <= 0.001);
}
async function pedReceberConfirmar() {
  const p = pedReceberPedido;
  if (!p || !pedReceberPagamentos.length) { toast("Adicione ao menos um pagamento.", "erro"); return; }
  // Registrados (somam o total): o troco (dinheiro) é descontado e valor_pago/troco
  // vão anexados por forma — regra única em montarPagamentosRegistrados.
  const registrados = montarPagamentosRegistrados(pedReceberPagamentos, pedReceberAlvo);
  let prazo;
  try { prazo = window.ContasReceber?.dadosPrazo("pedReceber", registrados); }
  catch (e) { toast(e.message, "erro"); return; }
  const btn = $("pedReceberConfirmar"); btn.disabled = true;
  const r = await api("POST", "/api/caixa/receber/" + p.id, { pagamentos: registrados, prazo }).catch(() => null);
  if (r && r.ok) {
    fecharPedReceber();
    toast("Recebido!");
    if (typeof pedReceberCallback === "function") pedReceberCallback();
    if (typeof carregarCaixa === "function") carregarCaixa().catch(() => {});
  } else {
    btn.disabled = false;
    const d = r ? await r.json().catch(() => ({})) : {};
    toast(d.erro || "Abra o caixa primeiro.", "erro");
  }
}
function fecharPedReceber() { $("pedReceberOverlay").hidden = true; }

// Prévia compacta dos itens do pedido p/ escanear sem abrir o modal:
// "2x Buffet Kg · 1x Coca 2L". Mostra os 3 primeiros e "+N" se houver mais.
function previaItens(itens) {
  if (!Array.isArray(itens) || !itens.length) return "";
  const partes = itens.map((i) => (i.qtd || 1) + "x " + (i.nome || "item"));
  const MAX = 3;
  let txt = partes.slice(0, MAX).join(" · ");
  if (partes.length > MAX) txt += " +" + (partes.length - MAX);
  return txt;
}

// Resumo do recorte atual (já filtrado por período/tipo/pagamento/busca). Faturamento e
// ticket consideram só pedidos NÃO cancelados (consistente com o Dashboard); "pedidos" e
// "cancelados" são disjuntos e somam o total da lista.
function resumoPedidos(lista) {
  let pedidos = 0, faturamento = 0, cancelados = 0, valorCancelado = 0;
  for (const p of lista) {
    if (p.status === "cancelado") { cancelados++; valorCancelado += p.total || 0; continue; }
    pedidos++;
    faturamento += p.total || 0;
  }
  const ticket = pedidos ? faturamento / pedidos : 0;
  return { pedidos, faturamento, ticket, cancelados, valorCancelado };
}

// O rótulo do dinheiro acompanha o filtro de pagamento. A faixa descreve a lista
// que está logo abaixo, então filtrando "A receber" a soma é justamente o que ainda
// NÃO entrou — e chamar aquilo de "Faturamento" dizia o oposto do que o número
// mostrava (medido: R$ 140,00 no período viravam R$ 40,00 com o filtro, ambos
// corretos, mas o segundo é dinheiro a receber, não faturado). Só o rótulo muda; o
// número continua sendo o do recorte, senão o card brigaria com a lista.
const ROTULO_FATURAMENTO = { areceber: "A receber", recebidos: "Recebido" };

function resumoPedidosHtml(lista) {
  const r = resumoPedidos(lista);
  const cel = (label, valor, extra) =>
    `<div class="ped-resumo-cel${extra ? " " + extra : ""}"><span class="ped-resumo-label">${label}</span><span class="ped-resumo-valor">${valor}</span></div>`;
  // Mesma condição do filtro (só o Completo tem Caixa, e é ele que recorta a lista):
  // no Essencial o seletor fica escondido e a lista não é recortada, então renomear
  // ali deixaria o rótulo prometendo um recorte que não aconteceu.
  const rotulo = (planoAtual === "completo" && ROTULO_FATURAMENTO[filtros.pagamento]) || "Faturamento";
  // Filtrando só "Cancelados", a lista inteira é de pedidos cancelados: Faturamento
  // (que soma só os NÃO cancelados) sempre bate zero, tecnicamente certo e inútil
  // nesse recorte. O número que importa ali é quanto foi cancelado.
  const naCancelados = planoAtual === "completo" && filtros.pagamento === "cancelados";
  return `<div class="pedidos-resumo">
    ${cel("Pedidos", String(r.pedidos))}
    ${naCancelados
      ? cel("Valor cancelado", "R$ " + moedaBR(r.valorCancelado))
      : cel(rotulo, "R$ " + moedaBR(r.faturamento))}
    ${cel("Ticket médio", "R$ " + moedaBR(r.ticket))}
    ${cel("Cancelados", String(r.cancelados), r.cancelados > 0 ? "alerta" : "")}
  </div>`;
}

// Data/hora relativa: "Hoje, HH:MM" / "Ontem, HH:MM" / "DD/MM/AAAA, HH:MM" (sem segundos)
function dataHoraFmt(criadoEm) {
  const d = new Date(criadoEm);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const soDia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const diff = Math.round((soDia(new Date()) - soDia(d)) / 86400000);
  if (diff === 0) return `Hoje, ${hora}`;
  if (diff === 1) return `Ontem, ${hora}`;
  return `${d.toLocaleDateString("pt-BR")}, ${hora}`;
}

// Reaplica a animação de entrada (remove a classe, força reflow, readiciona).
function animarTroca(el) {
  if (!el) return;
  el.classList.remove("fade-troca");
  void el.offsetWidth;
  el.classList.add("fade-troca");
}

function renderPedidos(animar = false) {
  // O recorte de PERÍODO é feito no servidor (carregarPedidos → janela BR); aqui
  // ficam só os filtros que operam sobre a janela já carregada (tipo/canal/busca/pagamento).
  const base = pedidosCache.filter(
    (p) => (filtros.tipo === "todos" || tipoPedido(p) === filtros.tipo)
      && (filtros.canal === "todos" || canalPedido(p) === filtros.canal)
  );

  // Lista exibida = base + busca (nome / telefone / nº do pedido).
  const termo = filtros.busca.trim().toLowerCase();
  const digitos = termo.replace(/\D/g, "");
  let lista = !termo ? base : base.filter((p) => {
    if ((p.cliente || "").toLowerCase().includes(termo)) return true;
    if (digitos) {
      if ((p.telefone || "").replace(/\D/g, "").includes(digitos)) return true;
      if (String(p.numero).includes(digitos)) return true;
    }
    return false;
  });
  // Filtro de pagamento (só Plano Completo) — não afeta as métricas acima.
  if (planoAtual === "completo" && filtros.pagamento !== "todos") {
    lista = lista.filter((p) =>
      filtros.pagamento === "recebidos" ? !!p.recebidoEm
        : filtros.pagamento === "cancelados" ? p.status === "cancelado"
        : /* areceber */ !p.recebidoEm && p.status !== "cancelado"
    );
  }

  listaPedidosAtual = lista;
  renderListaPedidos(lista);

  // Fade sutil ao trocar de filtro (período/tipo) — busca e auto-refresh não animam.
  if (animar) {
    animarTroca(document.querySelector(".metricas-cards"));
    animarTroca($("pedidosContainer"));
  }
}

function renderListaPedidos(lista) {
  const cont = $("pedidosContainer");

  if (lista.length === 0) {
    // Com o recorte de período no servidor, `pedidosCache` vazio significa "nada neste
    // período" (não "nunca") — então a mensagem é sempre period-aware. Diferencia só se
    // há outros filtros ativos além do período.
    const semFiltros = filtros.tipo === "todos" && filtros.canal === "todos"
      && filtros.pagamento === "todos" && !filtros.busca.trim();
    cont.innerHTML = `
      <div class="estado-vazio">
        <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14,2 14,8 20,8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <p>Nenhum pedido neste período</p>
        <span class="sub">${semFiltros
          ? "Experimente ampliar o período (7 dias). Os pedidos aparecem aqui assim que chegam pelo WhatsApp."
          : "Ajuste os filtros ou a busca, ou amplie o período."}</span>
      </div>`;
    return;
  }

  // "Carregar mais": mostra a contagem visível atual da lista filtrada (nunca o
  // período inteiro de uma vez). A conta vive em PaginacaoPedidos.
  const visiveis = PaginacaoPedidos.contagemInicial(lista.length, pedidosVisiveis);
  const pagina = lista.slice(0, visiveis);

  // Resumo do recorte atual (não cancelados p/ faturamento/ticket) acima da lista.
  const resumo = resumoPedidosHtml(lista);

  // Desktop: tabela escaneável. Coluna "Ações" só no Completo (ações são desse plano).
  const acoesTh = planoAtual === "completo" ? '<th class="ped-acoes-th">Ações</th>' : "";
  let tabela = `<div class="tabela-scroll"><table class="pedidos-tabela"><thead><tr>
    <th>Nº Pedido</th><th>Data/hora</th><th>Cliente</th><th>Telefone</th><th>Canal</th><th>Tipo</th><th class="col-total">Total</th>${acoesTh}
    </tr></thead><tbody>`;
  pagina.forEach((p) => {
    const novo = pedidosNovosDestaque.has(p.numero) ? ' <span class="ped-novo">NOVO</span>' : "";
    const canc = p.status === "cancelado" ? " cancelado" : "";
    tabela += `<tr class="pedido-linha${novo ? " pedido-linha-novo" : ""}${canc}" data-id="${p.id}" tabindex="0" aria-label="Ver detalhes do pedido ${p.numero}">
      <td class="ped-num">#${p.numero}${novo}</td>
      <td>${escapar(dataHoraFmt(p.criadoEm))}</td>
      <td><div class="ped-cliente-linha"><span class="ped-cli-nome">${escapar(p.cliente)}</span>${seloPagamento(p)}</div>${previaItens(p.itens) ? `<div class="ped-itens-previa">${escapar(previaItens(p.itens))}</div>` : ""}</td>
      <td>${escapar(telefoneFmt(p))}</td>
      <td>${canalTag(p)}</td>
      <td>${tagTipo(p)}</td>
      <td class="ped-total">R$ ${moedaBR(p.total)}</td>${linhaAcoesHtml(p)}
    </tr>`;
  });
  tabela += "</tbody></table></div>";

  // Mobile: cards condensados
  let cards = `<div class="pedidos-cards">`;
  pagina.forEach((p) => {
    const hora = new Date(p.criadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const novoC = pedidosNovosDestaque.has(p.numero) ? ' <span class="ped-novo">NOVO</span>' : "";
    const cancC = p.status === "cancelado" ? " cancelado" : "";
    cards += `<div class="pedido-card${novoC ? " pedido-card-novo" : ""}${cancC}" data-id="${p.id}" tabindex="0" role="button" aria-label="Ver detalhes do pedido ${p.numero}">
      <div class="pedido-card-topo">
        <span class="pedido-card-num">#${p.numero}${novoC} • ${hora}</span>
        <span class="pedido-card-tags">${canalTag(p)} ${tagTipo(p)}</span>
      </div>
      <div class="pedido-card-cliente">${escapar(p.cliente)} ${seloPagamento(p)}</div>
      ${previaItens(p.itens) ? `<div class="ped-itens-previa">${escapar(previaItens(p.itens))}</div>` : ""}
      <div class="pedido-card-rodape">
        <span class="sub">${escapar(telefoneFmt(p))}</span>
        <span class="pedido-card-total">R$ ${moedaBR(p.total)}</span>
      </div>
    </div>`;
  });
  cards += "</div>";

  // Botão "Carregar mais" no fim da lista: aparece só enquanto há pedidos além
  // dos visíveis (mesmo container para a tabela do desktop e os cards do celular).
  const temMais = PaginacaoPedidos.temMais(visiveis, lista.length);
  const paginacao = temMais
    ? `<div class="pedidos-paginacao">
        <span class="pag-info">Mostrando ${visiveis} de ${lista.length} pedidos</span>
        <button type="button" class="ped-mais" data-carregar-mais="1">Carregar mais</button>
      </div>`
    : "";

  cont.innerHTML = resumo + tabela + cards + paginacao;

  // Linha (desktop) ou card (mobile) → abre o detalhe existente. Mouse E teclado
  // (Enter/Espaço): `e.target === el` garante que o Enter num botão de ação interno
  // não dispara a abertura do detalhe (o botão trata o próprio Enter).
  const abrirDetalheDaLinha = (el) => {
    const p = pedidosCache.find((x) => String(x.id) === el.dataset.id);
    if (!p) return;
    if (pedidosNovosDestaque.delete(p.numero)) renderPedidos(); // visto → remove o "NOVO" na hora
    abrirModalPedido(p);
  };
  cont.querySelectorAll("[data-id]").forEach((el) => {
    el.addEventListener("click", () => abrirDetalheDaLinha(el));
    el.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); abrirDetalheDaLinha(el); }
    });
  });

  // Ações rápidas no hover (desktop, Plano Completo) — não abrem o modal (stopPropagation).
  cont.querySelectorAll(".ped-acao-btn").forEach((b) =>
    b.addEventListener("click", async (e) => {
      e.stopPropagation();
      const p = pedidosCache.find((x) => String(x.id) === b.dataset.pid);
      if (!p) return;
      if (b.dataset.acao === "reimprimir") { reimprimirPedido(p.id); return; }
      // Receber: abre o modal p/ confirmar/escolher a forma (mesa nem chega aqui — sem badge).
      abrirPedReceber(p, () => carregarPedidos()); // re-busca → recebidoEm E pagamento reais do servidor
    })
  );

  // "Carregar mais": cresce a contagem visível e re-renderiza a partir do array
  // já em memória (sem nova requisição ao servidor).
  const btnMais = cont.querySelector("[data-carregar-mais]");
  if (btnMais) btnMais.addEventListener("click", () => {
    pedidosVisiveis = PaginacaoPedidos.proximaContagem(pedidosVisiveis, INCREMENTO_PEDIDOS, listaPedidosAtual.length);
    renderListaPedidos(listaPedidosAtual);
  });
}

// Handlers dos filtros (recalculam sem refazer fetch; voltam para a contagem inicial).
$("filtroPeriodo").addEventListener("click", (e) => {
  const btn = e.target.closest(".filtro-chip");
  if (!btn) return;
  filtros.periodo = btn.dataset.periodo;
  $("filtroPeriodo").querySelectorAll(".filtro-chip").forEach((b) => b.classList.toggle("ativo", b === btn));
  $("filtroDatas").style.display = filtros.periodo === "custom" ? "" : "none";
  pedidosVisiveis = LIMITE_INICIAL_PEDIDOS;
  carregarPedidos(); // período mudou → re-busca a janela no servidor
});
$("dataIni").addEventListener("change", (e) => { filtros.dataIni = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; carregarPedidos(); });
$("dataFim").addEventListener("change", (e) => { filtros.dataFim = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; carregarPedidos(); });
$("filtroTipo").addEventListener("change", (e) => { filtros.tipo = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; renderPedidos(true); });
$("filtroCanal").addEventListener("change", (e) => { filtros.canal = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; renderPedidos(true); });
$("filtroPagamento").addEventListener("change", (e) => { filtros.pagamento = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; renderPedidos(true); });
$("buscaPedido").addEventListener("input", (e) => { filtros.busca = e.target.value; pedidosVisiveis = LIMITE_INICIAL_PEDIDOS; renderPedidos(); });

// Ícones neutros (Lucide) para o detalhe
const ICO_USER = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const ICO_LOCAL = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;
const ICO_PAG = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`;

// `consulta`: aberto fora da tela Pedidos (ex.: venda de uma conta no extrato do
// Contas a Receber). Mostra o pedido sem acrescentar, cancelar, receber ou trocar
// o pagamento: a conta já foi gerada a partir dele.
function abrirModalPedido(p, { consulta = false } = {}) {
  pedidoModalAtual = p;
  const btnImp = $("btnImprimirPedido");
  // Pedido cancelado vira só leitura — não faz sentido reimprimir comanda de um cancelado.
  if (btnImp) { btnImp.hidden = (p.status === "cancelado"); marcarImprBloqueado(btnImp, planoAtual !== "completo"); }
  $("pedido-numero").textContent = `Pedido #${p.numero}`;
  $("pedido-quando").textContent = new Date(p.criadoEm).toLocaleString("pt-BR");

  const taxa = p.taxaEntrega || 0;
  // Troco pedido pelo cliente no cardápio web. Duas informações diferentes: o que
  // ele vai dar na mão e o que precisa voltar em dinheiro. A segunda é a conta que
  // quem entrega faria de cabeça na porta do cliente, que é onde o erro acontece.
  const trocoPara = Number(p.trocoPara) || 0;
  const levarTroco = Math.round((trocoPara - (Number(p.total) || 0)) * 100) / 100;
  const trocoHtml = trocoPara > 0
    ? `<span class="sub">Troco para R$ ${moedaBR(trocoPara)}${levarTroco > 0 ? ` · levar R$ ${moedaBR(levarTroco)}` : ""}</span>`
    : "";
  // Soma dos extras de um item: cada opcional E cada variação conta a sua quantidade
  // (a variação carrega o preço real; o item-pai fica com preço 0 — ex.: Refrigerante).
  const extrasDe = (i) => (i.opcionais || []).reduce((s, o) => s + (o.preco || 0) * (o.qtd || 1), 0)
    + (i.variacoes || []).reduce((s, v) => s + (v.preco || 0) * (v.qtd || 1), 0);
  const subtotal = p.itens.reduce((acc, i) => acc + (i.preco + extrasDe(i)) * i.qtd, 0);

  const podeModificar = !consulta && !p.recebidoEm && p.status !== "cancelado";

  // Itens como cards de leitura — com botão de cancelar item se pedido modificável
  const itensHtml = p.itens.map((i, idx) => {
    const sub = (i.preco + extrasDe(i)) * i.qtd;
    // Variação = o produto de fato (o pai é só agrupamento) → aparece como detalhe sob o nome.
    const varHtml = (i.variacoes && i.variacoes.length)
      ? `<div class="ped-item-opc">${i.variacoes.map((v) => (v.qtd > 1 ? v.qtd + "x " : "") + escapar(v.nome)).join("<br>")}</div>`
      : "";
    const opcHtml = (i.opcionais && i.opcionais.length)
      ? `<div class="ped-item-opc">${i.opcionais.map((o) => "+ " + (o.qtd > 1 ? o.qtd + "x " : "") + escapar(o.nome)).join("<br>")}</div>`
      : "";
    const delBtn = podeModificar
      ? `<button class="ped-item-del" data-item-idx="${idx}" title="Cancelar item" aria-label="Cancelar item">${ICO_LIXEIRA}</button>`
      : "";
    return `<div class="ped-item">
      <span class="ped-item-qtd">${escapar(String(i.qtd))}x</span>
      <div class="ped-item-info">
        <div class="ped-item-nome">${escapar(i.nome)}</div>
        ${varHtml}
        ${opcHtml}
      </div>
      <span class="ped-item-preco">R$ ${moedaBR(sub)}</span>
      ${delBtn}
    </div>`;
  }).join("");

  // Observação geral do pedido (informada no checkout do cardápio web).
  let obsPedidoHtml = "";
  if (p.observacao && p.observacao.trim()) {
    obsPedidoHtml = `<div class="ped-obs"><span class="ped-obs-titulo">Observação do pedido</span><p>${escapar(p.observacao)}</p></div>`;
  }

  // Observação agregada dos itens (só aparece se houver alguma; prefixo só com >1 item)
  const comObs = p.itens.filter((i) => i.observacao && i.observacao.trim());
  let obsHtml = "";
  if (comObs.length) {
    const linhas = comObs.map((i) =>
      comObs.length > 1
        ? `<p><strong>${escapar(i.nome)}:</strong> ${escapar(i.observacao)}</p>`
        : `<p>${escapar(i.observacao)}</p>`
    ).join("");
    obsHtml = `<div class="ped-obs"><span class="ped-obs-titulo">Observação dos itens</span>${linhas}</div>`;
  }

  const tipoTag = tagTipo(p);

  // Entrega: endereço em texto (sem mapa). Local (mesa/balcão): consumo no local.
  // Retirada: local do restaurante (config) ou balcão.
  let entregaTexto;
  if (p.tipoEntrega === "Entrega") {
    entregaTexto = (p.endereco && p.endereco !== "—")
      ? escapar(p.endereco)
      : `<span class="ped-info-vazio">Endereço não informado</span>`;
  } else if (tipoPedido(p) === "Local") {
    entregaTexto = "Consumo no local";
  } else {
    const endRest = (configAtual && configAtual.restaurante && configAtual.restaurante.endereco) || "";
    entregaTexto = endRest
      ? `Retirada no local<br><span class="sub">${escapar(endRest)}</span>`
      : "Retirada no balcão";
  }

  // Rastro da Equipe (D-17): quem lançou, quem cancelou e quem autorizou.
  const rastroTexto = typeof EquipeSessao !== "undefined" && typeof equipeLigada !== "undefined"
    ? EquipeSessao.textoRastro(EquipeSessao.rastroDoPedido(p), { ligada: equipeLigada }) : "";
  const canceladoBanner = p.status === "cancelado"
    ? `<div class="ped-cancelado-banner"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>${rastroTexto && p.canceladoPor ? escapar(rastroTexto) : "Este pedido foi cancelado"}</div>`
    : (rastroTexto ? `<p class="ped-rastro">${escapar(rastroTexto)}</p>` : "");

  $("pedido-detalhe-corpo").innerHTML = `
    ${canceladoBanner}
    <div class="ped-det-grid">
      <div class="ped-det-col">
        <div class="ped-bloco">
          <div class="ped-bloco-titulo">Cliente</div>
          <div class="ped-cliente">
            <div class="ped-cliente-avatar">${ICO_USER}</div>
            <div class="ped-cliente-dados">
              <div class="ped-cliente-nome">${escapar(p.cliente) || "—"}</div>
              <div class="ped-cliente-tel">${escapar(telefoneFmt(p))}</div>
            </div>
          </div>
        </div>
        ${obsPedidoHtml}
        ${obsHtml}
        <div class="ped-bloco">
          <div class="ped-bloco-titulo">Itens do pedido</div>
          ${itensHtml}
        </div>
      </div>
      <div class="ped-det-col">
        <div class="ped-bloco">
          <div class="ped-bloco-titulo">Entrega</div>
          <div class="ped-linha-info">
            <span class="ped-info-icone">${ICO_LOCAL}</span>
            <div class="ped-info-texto">${entregaTexto}<div class="ped-info-tag">${tipoTag}</div></div>
          </div>
        </div>
        <div class="ped-bloco">
          <div class="ped-bloco-titulo">Pagamento</div>
          <div class="ped-linha-info">
            <span class="ped-info-icone">${ICO_PAG}</span>
            <div class="ped-info-texto">${escapar(textoPagamento(p)) || "—"}${trocoHtml}</div>
          </div>
          ${!p.recebidoEm && p.pagamento === "A Prazo" ? '<p class="campo-nota">Vínculo pendente</p>' : ""}
          ${!consulta && globalThis.ContasReceber?.montarEdicaoPagamento && planoAtual === "completo" && p.origem !== "mesa" && p.status !== "cancelado" &&
            painelPode("pedidos.editar") && painelPode("caixa.receber") ? '<div id="pedidoEdicaoPg"></div>' : ""}
        </div>
        <div class="ped-bloco ped-resumo">
          <div class="ped-bloco-titulo">Resumo de valores</div>
          <div class="ped-resumo-linha"><span>Subtotal</span><span>R$ ${moedaBR(subtotal)}</span></div>
          ${taxa > 0 ? `<div class="ped-resumo-linha"><span>Taxa de entrega</span><span>R$ ${moedaBR(taxa)}</span></div>` : ""}
          <div class="ped-resumo-total"><span>Total</span><span>R$ ${moedaBR(p.total)}</span></div>
        </div>
      </div>
    </div>
    <div id="pedidoEdicaoPgArea"></div>
    ${podeModificar
      ? `<div class="ped-acoes-extra">
          <button type="button" class="primario" id="btn-acrescentar-item">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Acrescentar item
          </button>
        </div>`
      : ""}`;

  globalThis.ContasReceber?.montarEdicaoPagamento?.($("pedidoEdicaoPg"), p, (atualizado) => {
    const overlay = $("pedido-overlay");
    if (pedidoModalAtual?.id === p.id && overlay.style.display !== "none" && !overlay.classList.contains("saindo")) {
      abrirModalPedido(atualizado);
    }
    carregarPedidos();
    toast("Pagamento atualizado.");
  });
  montarAcoes(p, consulta);

  // Reabre uma comanda em aberto no PDV para acrescentar mais itens (modo comanda).
  if (podeModificar) {
    const btnAdd = $("pedido-detalhe-corpo").querySelector("#btn-acrescentar-item");
    if (btnAdd) {
      btnAdd.addEventListener("click", () => {
        fecharModalPedido();
        pedidoModoAtivar({ id: p.id, numero: p.numero, cliente: p.cliente });
      });
    }
  }

  // Wiring dos botões de cancelar item individual
  if (podeModificar) {
    $("pedido-detalhe-corpo").querySelectorAll(".ped-item-del").forEach(function (btn) {
      btn.addEventListener("click", async function (e) {
        e.stopPropagation();
        var idx = Number(btn.dataset.itemIdx);
        var item = pedidoModalAtual.itens[idx] || {};
        var nome = item.nome || "item";
        // Item que já foi pra cozinha: aviso extra antes da confirmação (D-08).
        // Quem preparou pode já estar cozinhando — cancelar aqui desperdiça.
        if (item.cozinha === true) {
          var okKitchen = await confirmar(
            "Já foi para a cozinha",
            "\"" + nome + "\" já foi enviado à cozinha e pode estar em preparo. Cancelar mesmo assim?"
          );
          if (!okKitchen) return;
        }
        var r0 = await confirmarComOpcao(
          "Cancelar item?",
          "Remover \"" + nome + "\" do pedido. Esta ação não pode ser desfeita.",
          "Devolver os itens ao estoque",
          "Cancelar item"
        );
        if (!r0) return;
        var r = await api("POST", "/api/pedidos/" + pedidoModalAtual.id + "/cancelar-item", { itemIdx: idx, devolver: r0.opcao });
        if (!r || !r.ok) {
          var d = await (r && r.json().catch(function () { return {}; })) || {};
          toast(d.erro || "Erro ao cancelar o item.", "erro");
          return;
        }
        var novoPedido = await r.json();
        var ci = pedidosCache.findIndex(function (x) { return x.id === novoPedido.id; });
        if (ci !== -1) pedidosCache[ci] = novoPedido;
        pedidoModalAtual = novoPedido;
        abrirModalPedido(novoPedido);
        renderPedidos();
      });
    });
  }

  const overlay = $("pedido-overlay");
  overlay.style.display = "flex";
  overlay.classList.remove("saindo");
}

// ---- Avisar cliente ----
function podeAvisar(p) {
  const jid = p.chatId || "";
  const jidReal = jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid");
  const telOk = (p.telefone || "").replace(/\D/g, "").length >= 10;
  return jidReal || telOk; // mesma regra do backend; simulador (sem canal) → false
}

function textoAvisar(p) {
  return p.tipoEntrega === "Entrega"
    ? "Avisar que saiu para entrega"
    : "Avisar que está pronto para retirada";
}

function montarAcoes(p, consulta = false) {
  const cont = $("pedido-acoes");
  if (!cont) return;
  if (consulta) {
    cont.innerHTML = '<span class="pedido-nota-mesa">Somente consulta. Para alterar ou cancelar esta venda, use a tela Pedidos.</span>';
    return;
  }
  if (!podeAvisar(p)) {
    cont.innerHTML = ""; // sem canal: não oferece avisar
  } else if (p.avisadoEm) {
    const quando = new Date(p.avisadoEm).toLocaleString("pt-BR");
    cont.innerHTML = `
      <span class="pedido-avisado">Cliente avisado em ${quando}</span>
      <button class="secundario mini" id="btn-avisar">Avisar novamente</button>`;
  } else {
    cont.innerHTML = `<button id="btn-avisar">${escapar(textoAvisar(p))}</button>`;
  }
  const btn = $("btn-avisar");
  if (btn) btn.addEventListener("click", () => avisarCliente(p));

  // Recebimento no caixa (Plano Completo). É AQUI (no pedido) que se recebe o
  // pagamento; o estorno fica na aba Caixa.
  if (planoAtual === "completo" && p.status !== "cancelado") {
    if (p.recebidoEm) {
      const sel = document.createElement("span");
      sel.className = "pedido-avisado";
      sel.textContent = p.pagamento === "A Prazo" ? "Lançado em Contas a Receber" : "Pagamento recebido";
      cont.appendChild(sel);
    } else if (p.origem === "mesa") {
      // Mesa é paga na aba Mesas (Fechar Conta), não aqui.
      const nota = document.createElement("span");
      nota.className = "pedido-nota-mesa";
      nota.textContent = "Recebimento pela aba Mesas";
      cont.appendChild(nota);
    } else {
      const extra = document.createElement("button");
      extra.className = "secundario";
      extra.textContent = "Receber pagamento (R$ " + fmtBRn(p.total) + ")";
      extra.addEventListener("click", () => {
        abrirPedReceber(p, () => { p.recebidoEm = new Date().toISOString(); montarAcoes(p); carregarPedidos(); });
      });
      cont.appendChild(extra);
    }
  }

  // Botão de cancelar pedido — disponível se ainda não cancelado. Para pedido PAGO,
  // o cancelamento deduz no caixa (com registro) — confirmação reforçada.
  if (p.status !== "cancelado") {
    const pago = !!p.recebidoEm;
    const btnCancelar = document.createElement("button");
    btnCancelar.className = "btn-cancelar-pedido mini";
    btnCancelar.textContent = "Cancelar pedido";
    btnCancelar.addEventListener("click", async () => {
      const r0 = await confirmarComOpcao(
        "Cancelar pedido #" + p.numero + "?",
        pago
          ? "Este pedido já foi PAGO. Ao cancelar, o valor será deduzido do caixa (com registro) e o pedido fica marcado como cancelado. Exige caixa aberto. Esta ação não pode ser desfeita."
          : "O pedido será marcado como cancelado. Esta ação não pode ser desfeita.",
        "Devolver os itens ao estoque",
        "Cancelar pedido"
      );
      if (!r0) return;
      const r = await api("POST", "/api/pedidos/" + p.id + "/cancelar", { devolver: r0.opcao });
      if (!r || !r.ok) {
        const d = r ? await r.json().catch(() => ({})) : {};
        toast(d.erro || "Erro ao cancelar o pedido.", "erro");
        return;
      }
      const d = await r.json().catch(() => ({}));
      p.status = "cancelado";
      const ci = pedidosCache.findIndex((x) => x.id === p.id);
      if (ci !== -1) pedidosCache[ci].status = "cancelado";
      toastResultadoComImpressao(d, "Pedido #" + p.numero + " cancelado.");
      fecharModalPedido();
      renderPedidos();
      // Pago: o caixa mudou (dedução) — atualiza a tela do caixa se estiver carregada.
      if (pago && typeof carregarCaixa === "function") carregarCaixa().catch(() => {});
    });
    cont.appendChild(btnCancelar);
  }
}

async function avisarCliente(p) {
  const btn = $("btn-avisar");
  if (!btn) return;

  if (p.avisadoEm) {
    const ok = await confirmar(
      "Avisar novamente?",
      "O cliente vai receber outra mensagem de aviso no WhatsApp.",
      "Enviar novamente"
    );
    if (!ok) return;
  }

  const textoOrig = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Enviando...";

  const r = await api("POST", "/api/pedido/avisar", { pedidoId: p.id });
  if (!r) return; // 401 já tratado pelo api()
  const data = await r.json().catch(() => ({}));

  if (r.ok) {
    p.avisadoEm = data.avisadoEm || new Date().toISOString(); // atualiza o cache (referência)
    toast("Cliente avisado!");
    montarAcoes(p); // re-renderiza no estado "avisado"
  } else {
    const erro = data.erro || "Erro ao avisar o cliente.";
    if (/não conectado|nao conectado/i.test(erro)) {
      toast("WhatsApp não conectado. Conecte na aba Conexão para avisar.", "erro");
    } else {
      toast(erro, "erro");
    }
    btn.disabled = false;
    btn.textContent = textoOrig;
  }
}

function fecharModalPedido() {
  const overlay = $("pedido-overlay");
  overlay.classList.add("saindo");
  overlay.addEventListener("animationend", () => {
    overlay.style.display = "none";
    overlay.classList.remove("saindo");
  }, { once: true });
}

$("pedido-fechar").addEventListener("click", fecharModalPedido);
$("pedido-fechar-rodape").addEventListener("click", fecharModalPedido);
$("pedido-overlay").addEventListener("click", (e) => {
  if (e.target === $("pedido-overlay")) fecharModalPedido();
});
if ($("btnImprimirPedido")) {
  $("btnImprimirPedido").addEventListener("click", () => {
    if (planoAtual !== "completo") { abrirUpsell("impressao"); return; }
    if (pedidoModalAtual) reimprimirPedido(pedidoModalAtual.id);
  });
}

// ============================================================
// UPSELL DE IMPRESSÃO (Plano Completo)
// No Essencial o botão "Imprimir comanda" aparece bloqueado (cadeado); ao clicar,
// abre o modal de upgrade em vez de imprimir.
// ============================================================
const SVG_CADEADO_MINI = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';

function marcarImprBloqueado(btn, bloqueado) {
  if (!btn) return;
  btn.classList.toggle("bloqueado-impr", bloqueado);
  const existente = btn.querySelector(".impr-lock");
  if (bloqueado && !existente) {
    const s = document.createElement("span");
    s.className = "impr-lock";
    s.innerHTML = SVG_CADEADO_MINI;
    btn.appendChild(s);
  } else if (!bloqueado && existente) {
    existente.remove();
  }
}

// Presets do upsell, um por feature do Plano Completo. Para uma nova feature,
// basta adicionar um preset aqui e chamar abrirUpsell("nome") no controle bloqueado.
const SVG_CHECK_UPSELL = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
function _svgUpsell(inner) {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
}
const UPSELL_FEATURES = {
  mesas: {
    icone: _svgUpsell('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>'),
    titulo: "Controle as mesas do salão",
    sub: 'O <strong>controle de mesas e comandas</strong> faz parte do <strong>Plano Completo</strong>. Gerencie o salão inteiro pelo painel, do abrir ao fechar.',
    beneficios: [
      'Abra a mesa, lance rodadas e feche com <strong>pagamento dividido</strong>',
      '<strong>Transferir ou juntar</strong> comandas entre mesas. Venda A Prazo no fechamento quando liberada.',
      'Conta com <strong>valor por pessoa</strong> e taxa de serviço',
    ],
  },
  impressao: {
    icone: _svgUpsell('<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
    titulo: "Imprima seus pedidos automaticamente",
    sub: 'A impressão de comandas faz parte do <strong>Plano Completo</strong>. Imprima a via da cozinha e o cupom do cliente direto na impressora térmica, sem digitar nada.',
    beneficios: [
      'Via da <strong>cozinha</strong> + <strong>cupom do cliente</strong> em um clique',
      'Impressora térmica 80mm: <strong>USB ou serial (COM)</strong>',
      'Corte do papel <strong>automático</strong>',
    ],
  },
  pdv: {
    icone: _svgUpsell('<rect x="3" y="3" width="18" height="13" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><path d="M7 20h10"/><path d="M9 16v4"/><path d="M15 16v4"/>'),
    titulo: "Venda no balcão com o PDV",
    sub: 'O <strong>PDV (vendas no local)</strong> faz parte do <strong>Plano Completo</strong>. Monte o pedido na hora, cobre e a venda já entra no caixa com baixa de estoque.',
    beneficios: [
      'Monte a venda pelo <strong>cardápio</strong> (opcionais, observação e itens por kg)',
      'Cobre com <strong>troco, desconto e pagamento dividido</strong>. Venda A Prazo quando liberada.',
      'O valor recebido entra no <strong>caixa</strong> e a venda dá <strong>baixa no estoque</strong>',
    ],
  },
  caixa: {
    icone: _svgUpsell('<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="12" y1="12" x2="12" y2="16"/>'),
    titulo: "Controle o caixa do seu dia",
    sub: 'O <strong>caixa do dia</strong> faz parte do <strong>Plano Completo</strong>. Abra, receba por pedido e feche com conferência do dinheiro.',
    beneficios: [
      'Abertura e fechamento com <strong>conferência de cédulas</strong>',
      '<strong>Sangria, suprimento</strong> e recebimento por pedido ou conta a prazo já lançada',
      '<strong>Relatório</strong> do caixa e histórico do dia',
    ],
  },
  freteRaio: {
    icone: _svgUpsell('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    titulo: "Cobre frete por distância",
    sub: 'O <strong>frete por raio</strong> faz parte do <strong>Plano Completo</strong>. O valor é calculado pela distância real do cliente até o seu restaurante.',
    beneficios: [
      'Frete pela <strong>distância (km)</strong> até o cliente',
      'Faixas de preço por raio, calculadas pelo <strong>CEP</strong>',
      'Fora da área vira <strong>retirada</strong> automaticamente',
    ],
  },
  bairro: {
    icone: _svgUpsell('<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'),
    titulo: "Cobre frete por bairro",
    sub: 'O <strong>frete por bairro</strong> faz parte do <strong>Plano Completo</strong>. Cadastre os bairros que você atende e defina um valor fixo de entrega para cada um.',
    beneficios: [
      '<strong>Valor de entrega</strong> fixo definido por bairro',
      'Bairro <strong>identificado</strong> automaticamente pelo endereço do cliente',
      'Fora da área: oferecer <strong>retirada</strong> ou bloquear o pedido',
    ],
  },
};

// Abre o card de upgrade preenchido com o conteúdo da feature pedida.
function abrirUpsell(key) {
  const f = UPSELL_FEATURES[key] || UPSELL_FEATURES.impressao;
  const ico = $("upsell-ico"), tit = $("upsell-titulo"), sub = $("upsell-sub"), lista = $("upsell-lista");
  if (ico) ico.innerHTML = f.icone;
  if (tit) tit.textContent = f.titulo;
  if (sub) sub.innerHTML = f.sub;
  if (lista) lista.innerHTML = f.beneficios.map((b) => `<li>${SVG_CHECK_UPSELL}<span>${b}</span></li>`).join("");
  const o = $("upsell-overlay");
  if (o) o.style.display = "flex";
}
function fecharUpsell() {
  const o = $("upsell-overlay");
  if (o) o.style.display = "none";
}

if ($("upsell-fechar")) $("upsell-fechar").addEventListener("click", fecharUpsell);
if ($("upsell-agora-nao")) $("upsell-agora-nao").addEventListener("click", fecharUpsell);
if ($("upsell-overlay")) $("upsell-overlay").addEventListener("click", (e) => {
  if (e.target === $("upsell-overlay")) fecharUpsell();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("upsell-overlay") && $("upsell-overlay").style.display === "flex") fecharUpsell();
});
if ($("upsell-cta")) $("upsell-cta").addEventListener("click", () => {
  fecharUpsell();
  fecharModalPedido();
  fecharNovoPedido();
  const b = document.querySelector("nav button[data-aba='assinatura']");
  if (b) b.click();
});

// ============================================================
// PDV — vendas no local (Plano Completo)
// Usa o cardápio já carregado (cardapioAtual). A venda é gravada/recebida no
// servidor (POST /api/pdv/vender) que recalcula tudo; o front só faz a prévia.
// ============================================================
let pdvCart = [];        // [{ uid, id, nome, preco, unidade, qtd, opcionais:[{nome,preco,qtd}], observacao }]
let pdvFormasPg = ["Dinheiro"]; // formas de pagamento (config.pagamentos)
let pdvCatAtiva = null;  // null = Todos
let pdvBuscaTermo = "";
let pdvUidSeq = 1;
let pdvDesconto = null;  // { tipo:'valor'|'pct', valor } | null — aplicado no carrinho

// Desconto sobre o subtotal. Retorna { desconto (R$ abatido), total (líquido) }.
function pdvDescontoCalc(subtotal) {
  const sub = Math.max(0, Number(subtotal) || 0);
  let abate = 0;
  if (pdvDesconto && Number(pdvDesconto.valor) > 0) {
    abate = pdvDesconto.tipo === "pct"
      ? sub * (Math.min(100, Number(pdvDesconto.valor)) / 100)
      : Number(pdvDesconto.valor);
  }
  abate = Math.min(sub, Math.max(0, Math.round(abate * 100) / 100));
  return { desconto: abate, total: Math.round((sub - abate) * 100) / 100 };
}
function pdvTotalLiq() { return pdvDescontoCalc(pdvTotal()).total; }
// Frete da venda (0 fora de Entrega ou sem endereço). Total a cobrar = líquido + frete.
function pdvFreteValor() { return (pdvTipoEntrega === "Entrega" && pdvEntrega) ? (Number(pdvEntrega.taxaEntrega) || 0) : 0; }
function pdvTotalCobrar() { return Math.round((pdvTotalLiq() + pdvFreteValor()) * 100) / 100; }

function pdvMoney(v) { return Dinheiro.comPrefixo(Number(v) || 0); }
// Seleciona todo o conteúdo ao focar (deferido p/ não perder a seleção no clique
// do mouse) — o usuário digita substituindo, sem apagar. Campos monetários já
// ganham isso via Dinheiro.mascarar; esta função é só para o campo de desconto no
// modo % (percentual não passa pela máscara de dinheiro).
function pdvSelecionarAoFocar(el) {
  if (!el) return;
  el.addEventListener("focus", () => setTimeout(() => { try { el.select(); } catch (_) {} }, 0));
}
function pdvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function pdvPrecoUnit(l) {
  const add = (l.opcionais || []).reduce((s, o) => s + (Number(o.preco) || 0) * (o.qtd || 1), 0);
  const addV = (l.variacoes || []).reduce((s, v) => s + (Number(v.preco) || 0) * (v.qtd || 1), 0);
  return (Number(l.preco) || 0) + add + addV;
}
function pdvPrecoLinha(l) { return pdvPrecoUnit(l) * (Number(l.qtd) || 0); }
function pdvTotal() { return pdvCart.reduce((s, l) => s + pdvPrecoLinha(l), 0); }

async function carregarPdv() {
  $("pdvLock").hidden = true; $("pdvSemCaixa").hidden = true; $("pdvVencido").hidden = true; $("pdvErroRede").hidden = true; $("pdvConteudo").hidden = false; $("pdvFab").hidden = true;
  $("pdvCaixaOutro").hidden = true;
  $("pdvGrid").innerHTML = '<p class="pdv-vazio">Carregando…</p>';
  const r = await api("GET", "/api/caixa"); // gate (403) + status do caixa, numa chamada
  if (!r) return; // 401 já redirecionou
  if (r.status === 403) { $("pdvConteudo").hidden = true; $("pdvLock").hidden = false; return; }
  if (!r.ok) { $("pdvConteudo").hidden = true; $("pdvErroRede").hidden = false; return; }
  const data = await r.json();
  pdvFormasPg = (Array.isArray(data.formasPagamento) && data.formasPagamento.length) ? data.formasPagamento : ["Dinheiro"];
  if (!data.caixa) { $("pdvConteudo").hidden = true; $("pdvSemCaixa").hidden = false; return; } // exige caixa aberto
  if (data.caixa.vencido) { // caixa de outro dia: bloqueia venda até fechar
    const dia = new Date(data.caixa.abertoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    $("pdvVencidoSub").textContent = "Há um caixa aberto de " + dia + ". Feche-o no Caixa e abra um novo para vender hoje.";
    $("pdvConteudo").hidden = true; $("pdvVencido").hidden = false; return;
  }
  // Caixa com outra pessoa: comanda e entrega seguem; pagamento fica com quem
  // está com o caixa (o servidor recusa). O aviso evita a surpresa no fim da venda.
  if (data.caixa.souResponsavel === false) {
    const resp = data.caixa.responsavel;
    $("pdvCaixaOutroTxt").textContent = (resp ? "O caixa está com " + resp.nome + "." : "O caixa está sem responsável.")
      + " Comanda e entrega continuam liberadas. Para receber pagamento, assuma o caixa.";
    $("pdvCaixaOutro").hidden = false;
  }
  // Garante o cardápio carregado (a aba PDV pode ser a primeira a abrir).
  if (!cardapioAtual || !cardapioAtual.categorias || !cardapioAtual.categorias.length) {
    const rc = await api("GET", "/api/cardapio");
    if (rc && rc.ok) cardapioAtual = await rc.json();
  }
  $("pdvConteudo").hidden = false;
  renderPdvCategorias();
  renderPdvProdutos();
  renderPdvCarrinho();
  pdvRenderTipo();
}

function pdvCategorias() { return ((cardapioAtual && cardapioAtual.categorias) || []).filter((c) => c && c.ativo !== false); }

var IC_TAG = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>';
var IC_GRID = '<svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>';
var IC_IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';

function renderPdvCategorias() {
  const nav = $("pdvCats");
  const cats = pdvCategorias().filter((c) => c && c.nome);
  nav.innerHTML = "";
  const mk = (rotulo, val, ico) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pdv-cat" + ((pdvCatAtiva === val) ? " ativo" : "");
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", (pdvCatAtiva === val) ? "true" : "false");
    b.innerHTML = ico + "<span>" + pdvEsc(rotulo) + "</span>";
    b.addEventListener("click", () => { pdvCatAtiva = val; renderPdvCategorias(); renderPdvProdutos(); });
    nav.appendChild(b);
  };
  mk("Todos", null, IC_GRID);
  cats.forEach((c) => mk(c.nome, c.nome, IC_TAG));
}

function renderPdvProdutos() {
  const grid = $("pdvGrid");
  grid.innerHTML = "";
  let n = 0;
  const termo = pdvBuscaTermo;
  pdvCategorias().forEach((cat) => {
    if (pdvCatAtiva !== null && cat.nome !== pdvCatAtiva) return;
    (cat.itens || []).forEach((item) => {
      if (!item || item.disponivel === false || item.arquivado === true) return;
      const vars = (termo && window.Variacoes) ? window.Variacoes.normalizarVariacoes(item.variacoes) : [];
      if (termo && vars.length) {
        // Busca em item com variações: expande em tiles diretos (o operador pensa no
        // sabor, não no agrupamento). Nome-pai casa → mostra todos os sabores.
        const paiCasa = Busca.itemCasaBusca(item.nome, termo);
        const casam = paiCasa ? vars : vars.filter((v) => Busca.itemCasaBusca(v.nome, termo));
        casam.forEach((v) => { grid.appendChild(pdvMontarTile(item, v)); n++; });
      } else if (termo) {
        // Busca em item simples: casa pelo nome.
        if (Busca.itemCasaBusca(item.nome, termo)) { grid.appendChild(pdvMontarTile(item, null)); n++; }
      } else {
        // Navegação por categoria: card por item (variações escolhidas no modal).
        grid.appendChild(pdvMontarTile(item, null)); n++;
      }
    });
  });
  $("pdvVazio").hidden = n > 0;
  pdvAtualizarBadges();
}

// Monta um tile do PDV. `variacao` != null → tile de sabor (preço/estoque próprios,
// adiciona direto); null → tile do item (abre modal se tiver opcionais/composição/variações/kg).
function pdvMontarTile(item, variacao) {
  const alvo = variacao || item; // fonte de preço/estoque
  const st = window.Estoque ? window.Estoque.statusEstoque(alvo) : { esgotado: false };
  const ehKg = !variacao && item.unidade === "kg";
  const tile = document.createElement("button");
  tile.type = "button";
  tile.className = "pdv-tile" + (st.esgotado ? " esgotado" : "") + (variacao ? " pdv-tile-var" : "");
  if (!variacao) tile.dataset.id = item.id; // badge só nos tiles de item
  const img = item.imagem
    ? '<img class="pdv-tile-img" src="' + pdvEsc(item.imagem) + '" alt="" loading="lazy" />'
    : '<div class="pdv-tile-img vazia">' + IC_IMG + "</div>";
  const nome = variacao ? variacao.nome : item.nome;
  const sub = variacao ? '<span class="pdv-tile-sub">' + pdvEsc(item.nome) + "</span>" : "";
  const preco = variacao ? variacao.preco : item.preco;
  tile.innerHTML =
    img +
    '<div class="pdv-tile-corpo">' +
      '<span class="pdv-tile-nome">' + pdvEsc(nome) + "</span>" +
      sub +
      '<span class="pdv-tile-preco">' + pdvMoney(preco) + (ehKg ? "<small>/kg</small>" : "") + "</span>" +
    "</div>" +
    (st.esgotado ? '<span class="pdv-tile-selo">Esgotado</span>' : "");
  if (!st.esgotado) tile.addEventListener("click", () => (variacao ? pdvVariacaoClick(item, variacao) : pdvTileClick(item)));
  return tile;
}

// Clique num tile de sabor (resultado de busca): adiciona a variação direto ao carrinho.
// Se o pai tiver opcionais/composição, cai no modal (não dá p/ pular essas escolhas).
function pdvVariacaoClick(item, v) {
  if (pdvGruposDoItem(item).length || item.cozinha === true) { abrirPdvItemModal(item, null); return; }
  // Agrupa se já houver a MESMA variação sozinha no carrinho (soma a quantidade da linha).
  const ex = pdvCart.find((l) => l.id === item.id && !l.opcionais.length && !l.observacao
    && !(l.composicao && l.composicao.length)
    && (l.variacoes || []).length === 1 && l.variacoes[0].id === v.id && l.variacoes[0].qtd === 1);
  if (ex) ex.qtd += 1;
  else pdvCart.push({ uid: pdvUidSeq++, id: item.id, nome: item.nome, preco: Number(item.preco) || 0, unidade: "un", qtd: 1, composicao: [], opcionais: [], variacoes: [{ id: v.id, nome: v.nome, preco: v.preco, qtd: 1 }], observacao: "" });
  renderPdvCarrinho();
}

// Badge de quantidade no card: total de unidades (un) ou nº de pesagens (kg) que o
// item já tem no carrinho. 0 = sem badge.
function pdvBadgeDoItem(id) {
  const linhas = pdvCart.filter((l) => l.id === id);
  if (!linhas.length) return 0;
  if (linhas.some((l) => l.unidade === "kg")) return linhas.length;
  return linhas.reduce((s, l) => s + (l.qtd || 0), 0);
}
// Atualiza os selos sem reconstruir a grade (preserva o scroll). Chamado pela grade
// e a cada mudança do carrinho (renderPdvCarrinho).
function pdvAtualizarBadges() {
  const grid = $("pdvGrid");
  if (!grid) return;
  grid.querySelectorAll(".pdv-tile").forEach((tile) => {
    const n = pdvBadgeDoItem(tile.dataset.id);
    let badge = tile.querySelector(".pdv-tile-badge");
    if (n > 0) {
      if (!badge) { badge = document.createElement("span"); badge.className = "pdv-tile-badge"; tile.appendChild(badge); }
      badge.textContent = n;
    } else if (badge) {
      badge.remove();
    }
  });
}

function pdvTileClick(item) {
  const bib = pdvGruposDoItem(item);
  const vars = (window.Variacoes ? window.Variacoes.normalizarVariacoes(item.variacoes) : []);
  const ehKg = item.unidade === "kg";
  if (bib.length || vars.length || ehKg || item.cozinha === true) { abrirPdvItemModal(item, null); return; }
  // Item simples: soma na linha existente (sem opcionais/obs/composição) ou cria nova.
  const ex = pdvCart.find((l) => l.id === item.id && !l.opcionais.length && !l.observacao && !(l.composicao && l.composicao.length));
  if (ex) ex.qtd += 1;
  else pdvCart.push({ uid: pdvUidSeq++, id: item.id, nome: item.nome, preco: Number(item.preco) || 0, unidade: "un", qtd: 1, composicao: [], opcionais: [], observacao: "" });
  // Sem toast por item: o feedback é o próprio carrinho + o badge de quantidade no
  // card. Toast fica reservado para ações mais relevantes.
  renderPdvCarrinho();
}

// Grupos da biblioteca já resolvidos para o item (vazio = item ainda não convertido,
// que segue pelo caminho legado). Mesma regra do servidor em src/pdv.js.
function pdvGruposDoItem(item) {
  return window.Grupos ? window.Grupos.resolverGrupos(item, cardapioAtual && cardapioAtual.grupos) : [];
}

// ---- Modal de item (opcionais / peso / observação) ----
let pdvItemCtx = null; // { item, ops, grps, bib, vars, uid|null, ehKg }
let pdvGrupoCompleto = {}; // grupo → já rolou p/ o próximo (evita re-rolar ao trocar opção)

function abrirPdvItemModal(item, uid) {
  // As opções vêm SÓ da biblioteca, igual ao servidor: item sem vínculo não oferece
  // nada. Renderizar o formato antigo aqui deixaria o operador marcar opção que o
  // recálculo ignora, e a tela cobraria diferente do pedido.
  const bib = pdvGruposDoItem(item);
  const vars = (window.Variacoes ? window.Variacoes.normalizarVariacoes(item.variacoes) : []).map((v) => ({
    id: v.id, nome: v.nome, preco: v.preco,
    esgotado: window.Estoque ? window.Estoque.statusEstoque(v).esgotado : false,
  }));
  const ehKg = item.unidade === "kg";
  const linha = uid != null ? pdvCart.find((l) => l.uid === uid) : null;
  pdvItemCtx = { item, bib, vars, uid: uid != null ? uid : null, ehKg };
  pdvGrupoCompleto = {};
  // Reabrir a linha: remarca as escolhas. Composição guarda ids; complemento guarda { id, qtd }.
  const bibIni = {}, bibQtdIni = {};
  (linha && Array.isArray(linha.grupos) ? linha.grupos : []).forEach((e) => {
    const ids = [], qtds = {};
    (e.opcoes || []).forEach((x) => {
      if (x && typeof x === "object") { qtds[x.id] = x.qtd || 1; ids.push(x.id); }
      else ids.push(x);
    });
    bibIni[e.grupo] = ids;
    bibQtdIni[e.grupo] = qtds;
  });
  const varsQtd = vars.map((v) => {
    const found = linha && (linha.variacoes || []).find((x) => x.id === v.id);
    return found ? found.qtd : 0;
  });
  const qtdIni = linha ? linha.qtd : (ehKg ? "" : 1);
  const obsIni = linha ? linha.observacao : "";

  const PDV_CHECK = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const PDV_BALAO = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  let html =
    '<button class="pdv-modal-x" type="button" data-pdv-close="item" aria-label="Fechar"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
    '<div class="pdv-m-head"><h3 class="pdv-m-nome">' + pdvEsc(item.nome) + '</h3>' +
      '<div class="pdv-m-preco">' + pdvMoney(Number(item.preco) || 0) + (ehKg ? '<small>/kg</small>' : '') + '</div></div>';
  // Grupos da biblioteca: rádio quando é escolha única, caixa de seleção nos demais.
  bib.forEach((g) => {
    const unico = g.max === 1;
    const minReq = g.obrigatorio ? Math.max(1, g.min) : 0;
    // Complemento é acréscimo (stepper, máximo em unidades); composição é escolha.
    const ehCompl = g.tipo === "complemento";
    const sub = ehCompl
      ? (g.max > 0 ? "Até " + g.max + (g.max === 1 ? " unidade" : " unidades") : "Quantidade livre")
      : (unico ? "Escolha 1 opção"
        : (g.obrigatorio ? "Escolha ao menos " + minReq + (minReq > 1 ? " opções" : " opção")
                         : (g.max > 1 ? "Escolha até " + g.max + " opções" : "Opcional")));
    html += '<div class="pdv-grp-bib pdv-m-grp" data-bib="' + pdvEsc(g.id) + '" data-grupo-wrap="' + pdvEsc(g.id) + '">' +
      '<div class="pdv-m-grp-cab">' +
        '<div class="pdv-m-grp-tit">' + pdvEsc(g.nome) + '<div class="pdv-m-grp-sub" data-sub="' + pdvEsc(g.id) + '">' + pdvEsc(sub) + '</div></div>' +
        '<span class="pdv-m-grp-selo' + (g.obrigatorio ? ' obrig' : '') + '" data-selo="' + pdvEsc(g.id) + '">' + (g.obrigatorio ? 'Obrigatório' : 'Opcional') + '</span>' +
        '<span class="pdv-m-check" data-check="' + pdvEsc(g.id) + '" hidden>' + PDV_CHECK + '</span>' +
      '</div>';
    g.opcoes.forEach((o, idx) => {
      const domId = "pbib_" + String(g.id).replace(/\W/g, "") + "_" + idx;
      if (ehCompl) {
        const q = (bibQtdIni[g.id] || {})[o.id] || 0;
        html += '<div class="pdv-m-opt">' +
          '<div class="pdv-m-opt-txt"><span class="pdv-m-opt-nome">' + pdvEsc(o.nome) + '</span>' +
            (o.preco > 0 ? '<span class="pdv-m-opt-preco">+ ' + pdvMoney(o.preco) + '</span>' : '') + '</div>' +
          '<div class="pdv-stepper" data-stepper="bib" data-bibopcao="' + pdvEsc(o.id) + '">' +
            '<button type="button" data-step="-1" aria-label="Menos">−</button>' +
            '<span>' + q + '</span>' +
            '<button type="button" data-step="1" aria-label="Mais">+</button>' +
          '</div></div>';
        return;
      }
      const marcado = (bibIni[g.id] || []).indexOf(o.id) !== -1 ? " checked" : "";
      html += '<label class="pdv-m-opt pdv-m-opt-sel" for="' + domId + '">' +
        '<span class="pdv-m-opt-txt"><span class="pdv-m-opt-nome">' + pdvEsc(o.nome) + '</span></span>' +
        '<input type="' + (unico ? "radio" : "checkbox") + '" name="pbib_' + pdvEsc(g.id) + '" value="' + pdvEsc(o.id) + '" data-bib="' + pdvEsc(g.id) + '" data-max="' + g.max + '"' + marcado + ' id="' + domId + '" class="pdv-m-input" />' +
        '<span class="pdv-m-mark ' + (unico ? 'radio' : 'checkbox') + '" aria-hidden="true"></span>' +
      '</label>';
    });
    html += '</div>';
  });
  if (vars.length) {
    html += '<div class="pdv-m-grp-cab"><div class="pdv-m-grp-tit">Opções<div class="pdv-m-grp-sub">Escolha ao menos 1</div></div></div>';
    vars.forEach((v, i) => {
      if (v.esgotado) {
        html += '<div class="pdv-m-opt pdv-m-opt-esg"><div class="pdv-m-opt-txt"><span class="pdv-m-opt-nome">' + pdvEsc(v.nome) + ' <span class="pdv-m-opt-tag">Esgotado</span></span><span class="pdv-m-opt-preco">' + pdvMoney(v.preco) + '</span></div></div>';
      } else {
        html += '<div class="pdv-m-opt"><div class="pdv-m-opt-txt"><span class="pdv-m-opt-nome">' + pdvEsc(v.nome) + '</span><span class="pdv-m-opt-preco">' + pdvMoney(v.preco) + '</span></div>' +
          '<div class="pdv-stepper" data-stepper="var" data-vari="' + i + '"><button type="button" data-step="-1">−</button><span class="pdv-var-q">' + varsQtd[i] + '</span><button type="button" data-step="1">+</button></div></div>';
      }
    });
  }
  html += '<div class="pdv-m-obs-cab">' + PDV_BALAO + '<span class="pdv-m-obs-tit">Observação</span><span class="pdv-m-obs-count" id="pdvMobsCount">0/200</span></div>' +
    '<div class="pdv-m-obs-wrap"><textarea id="pdvMobs" rows="2" maxlength="200" placeholder="Ex.: sem cebola, ponto da carne…">' + pdvEsc(obsIni) + '</textarea></div>';
  html += '<div class="pdv-m-bar">';
  if (ehKg) {
    html += '<label class="pdv-m-peso"><span>Peso (kg)</span><input id="pdvMpeso" type="text" inputmode="decimal" placeholder="0,000" value="' + pdvEsc(qtdIni === "" ? "" : String(qtdIni).replace(".", ",")) + '" /></label>';
  } else {
    html += '<div class="pdv-stepper pdv-stepper-qtd"><button type="button" data-qstep="-1" aria-label="Diminuir">−</button><input id="pdvMqtd" class="pdv-qtd-input" type="text" inputmode="numeric" value="' + qtdIni + '" aria-label="Quantidade" /><button type="button" data-qstep="1" aria-label="Aumentar">+</button></div>';
  }
  html += '<button type="button" class="primario pdv-m-add" id="pdvMadd" data-rotulo="' + (uid != null ? "Salvar" : "Adicionar") + '"><span id="pdvMaddTxt">' + (uid != null ? "Salvar" : "Adicionar") + '</span><span id="pdvMtot">R$ 0,00</span></button>';
  html += '</div>';

  $("pdvItemCaixa").innerHTML = html;
  $("pdvItemOverlay").hidden = false; // a11y.js foca o modal ao abrir

  // wiring
  $("pdvItemCaixa").querySelectorAll("[data-stepper]").forEach((box) => {
    box.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => {
      const span = box.querySelector("span");
      const min = box.dataset.stepper === "qtd" ? 1 : 0;
      let v = parseInt(span.textContent, 10) || 0;
      v = Math.max(min, v + Number(b.dataset.step));
      span.textContent = v;
      pdvItemRecalc();
    }));
  });
  // Quantidade (un): input digitável + botões +/− (mínimo 1). O kg usa o próprio campo de peso.
  const qtdInput = $("pdvMqtd");
  if (qtdInput) {
    $("pdvItemCaixa").querySelectorAll("[data-qstep]").forEach((b) => b.addEventListener("click", () => {
      const v = Math.max(1, (parseInt(qtdInput.value, 10) || 0) + Number(b.dataset.qstep));
      qtdInput.value = v;
      pdvItemRecalc();
    }));
    qtdInput.addEventListener("input", () => {
      const d = qtdInput.value.replace(/\D/g, "");
      if (qtdInput.value !== d) qtdInput.value = d;
      pdvItemRecalc();
    });
    qtdInput.addEventListener("blur", () => {
      if (!(parseInt(qtdInput.value, 10) > 0)) qtdInput.value = "1";
      pdvItemRecalc();
    });
  }
  $("pdvItemCaixa").querySelectorAll(".pdv-grp-bib input").forEach((inp) => inp.addEventListener("change", () => {
    const gid = inp.dataset.bib;
    const escG = (window.CSS && CSS.escape) ? CSS.escape(gid) : gid.replace(/"/g, '\\"');
    if (inp.type === "checkbox") {
      const max = parseInt(inp.dataset.max, 10) || 0;
      const marc = $("pdvItemCaixa").querySelectorAll('.pdv-grp-bib input[data-bib="' + escG + '"]:checked');
      if (max > 1 && marc.length > max) inp.checked = false;
    }
    pdvItemRecalc();
    pdvAtualizarGrupos();
    const gm = (pdvItemCtx.bib || []).filter((x) => String(x.id) === String(gid))[0];
    if (gm) {
      const sel = $("pdvItemCaixa").querySelectorAll('.pdv-grp-bib[data-bib="' + escG + '"] input:checked').length;
      const effMax = gm.max > 0 ? gm.max : gm.opcoes.length;
      if (sel >= effMax) {
        if (!pdvGrupoCompleto[gid]) { pdvGrupoCompleto[gid] = true; pdvScrollProximaSecao(gid); }
      } else { pdvGrupoCompleto[gid] = false; }
    }
  }));
  const obs = $("pdvMobs"), obsC = $("pdvMobsCount");
  if (obs && obsC) { obsC.textContent = obs.value.length + "/200"; obs.addEventListener("input", () => { obsC.textContent = obs.value.length + "/200"; }); }
  const peso = $("pdvMpeso"); if (peso) peso.addEventListener("input", pdvItemRecalc);
  $("pdvMadd").addEventListener("click", pdvConfirmarItem);
  const xb = $("pdvItemCaixa").querySelector('[data-pdv-close="item"]');
  if (xb) xb.addEventListener("click", fecharPdvItemModal);
  pdvItemRecalc();
  pdvAtualizarGrupos();
}
function fecharPdvItemModal() { $("pdvItemOverlay").hidden = true; pdvItemCtx = null; }

// Atualiza o check verde + selo + subtítulo (contador) de cada grupo do modal PDV
// conforme as escolhas — só apresentação (a validação segue em avaliarEscolhas).
function pdvAtualizarGrupos() {
  const cx = $("pdvItemCaixa");
  ((pdvItemCtx && pdvItemCtx.bib) || []).forEach((g) => {
    const escG = (window.CSS && CSS.escape) ? CSS.escape(g.id) : String(g.id).replace(/"/g, '\\"');
    const sel = cx.querySelectorAll('.pdv-grp-bib[data-bib="' + escG + '"] input:checked').length;
    const min = g.obrigatorio ? Math.max(1, g.min) : 0;
    const max = g.max > 0 ? g.max : g.opcoes.length;
    const ok = g.obrigatorio ? (sel >= min && sel <= max) : (sel >= 1 && sel <= max);
    const check = cx.querySelector('.pdv-m-check[data-check="' + escG + '"]');
    const selo = cx.querySelector('.pdv-m-grp-selo[data-selo="' + escG + '"]');
    if (check) check.hidden = !ok;
    if (selo) selo.hidden = ok;
    if (!g.obrigatorio && g.max > 1) {
      const sub = cx.querySelector('.pdv-m-grp-sub[data-sub="' + escG + '"]');
      if (sub) sub.textContent = "Escolha até " + g.max + " opções · " + sel + "/" + g.max;
    }
  });
}
// Rola o modal PDV até a seção seguinte à do grupo (próximo grupo/adicionais/observação).
function pdvScrollProximaSecao(nomeGrupo) {
  const cx = $("pdvItemCaixa");
  const escG = (window.CSS && CSS.escape) ? CSS.escape(nomeGrupo) : nomeGrupo.replace(/"/g, '\\"');
  const wrap = cx.querySelector('.pdv-m-grp[data-grupo-wrap="' + escG + '"]');
  if (!wrap) return;
  const cab = wrap.querySelector(".pdv-m-grp-cab");
  const headers = Array.prototype.slice.call(cx.querySelectorAll(".pdv-m-grp-cab, .pdv-m-obs-cab"));
  const idx = headers.indexOf(cab);
  if (idx === -1 || idx + 1 >= headers.length) return;
  const alvo = headers[idx + 1];
  const suave = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  setTimeout(() => { cx.scrollTo({ top: Math.max(0, alvo.offsetTop - 8), behavior: suave ? "smooth" : "auto" }); }, 60);
}

function _pdvLerModalItem() {
  const { item, vars, ehKg } = pdvItemCtx;
  let qtd;
  if (ehKg) {
    qtd = parseFloat(String(($("pdvMpeso").value || "")).replace(",", ".")) || 0;
  } else {
    qtd = parseInt($("pdvMqtd").value, 10) || 1;
  }
  // Escolhas nos grupos da biblioteca (ids), no formato de `avaliarEscolhas`.
  const grupos = [];
  ($("pdvItemCaixa").querySelectorAll(".pdv-grp-bib")).forEach((box) => {
    const gid = box.getAttribute("data-bib");
    const steppers = box.querySelectorAll('[data-stepper="bib"]');
    if (steppers.length) {   // complemento: quantidade por opção
      const opcoes = [];
      steppers.forEach((s) => {
        const q = parseInt(s.querySelector("span").textContent, 10) || 0;
        if (q > 0) opcoes.push({ id: s.dataset.bibopcao, qtd: q });
      });
      grupos.push({ grupo: gid, opcoes });
      return;
    }
    const opcoes = Array.prototype.slice.call(box.querySelectorAll("input:checked")).map((c) => c.value);
    grupos.push({ grupo: gid, opcoes });
  });
  const variacoes = [];
  $("pdvItemCaixa").querySelectorAll('[data-stepper="var"]').forEach((box) => {
    const i = Number(box.dataset.vari);
    const q = parseInt(box.querySelector("span").textContent, 10) || 0;
    if (q > 0 && vars[i]) variacoes.push({ id: vars[i].id, nome: vars[i].nome, preco: vars[i].preco, qtd: q });
  });
  const observacao = ($("pdvMobs").value || "").trim().slice(0, 200);
  return { item, qtd, grupos, variacoes, observacao, ehKg };
}
function pdvItemRecalc() {
  const { item, qtd, grupos, variacoes } = _pdvLerModalItem();
  const bib = (pdvItemCtx && pdvItemCtx.bib) || [];
  const av = window.Grupos.avaliarEscolhas(bib, grupos);
  const addV = (variacoes || []).reduce((s, v) => s + v.preco * v.qtd, 0);
  const tot = ((Number(item.preco) || 0) + av.addUnit + addV) * (Number(qtd) || 0);
  const el = $("pdvMtot"); if (el) el.textContent = pdvMoney(tot);
  // O botão diz o que falta (padrão de mercado): enquanto houver obrigatório pendente,
  // ele avisa no próprio lugar, em vez de só reclamar depois do clique.
  const falta = !av.valido || ((pdvItemCtx.vars || []).length && !(variacoes || []).length);
  const btn = $("pdvMadd"), txt = $("pdvMaddTxt");
  if (btn && txt) {
    btn.classList.toggle("pendente", !!falta);
    txt.textContent = falta ? "Escolha os obrigatórios" : btn.dataset.rotulo;
  }
}
// Leva o operador ao primeiro grupo obrigatório ainda incompleto (selo "Obrigatório" visível).
function pdvIrParaPendente() {
  const cx = $("pdvItemCaixa");
  const selo = cx.querySelector(".pdv-m-grp-selo.obrig:not([hidden])");
  const cab = selo ? selo.closest(".pdv-m-grp-cab") : null;
  if (!cab) return;
  const suave = !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  cx.scrollTo({ top: Math.max(0, cab.offsetTop - 8), behavior: suave ? "smooth" : "auto" });
  const primeiro = cab.parentElement && cab.parentElement.querySelector("input:not(:disabled), button");
  if (primeiro) primeiro.focus({ preventScroll: true });
}
function pdvConfirmarItem() {
  const { item, qtd, grupos, variacoes, observacao, ehKg } = _pdvLerModalItem();
  if (ehKg && !(qtd > 0)) { toast("Informe o peso.", "erro"); return; }
  const bib = (pdvItemCtx && pdvItemCtx.bib) || [];
  // avaliarEscolhas valida E devolve composição/adicionais no formato do pedido: o
  // carrinho, a comanda e o caixa seguem iguais, sem nada saber de id.
  const av = window.Grupos.avaliarEscolhas(bib, grupos);
  if (!av.valido) { pdvIrParaPendente(); toast(av.pendencias[0] || "Complete as escolhas.", "erro"); return; }
  const compLinha = av.composicao;
  const opsLinha = av.opcionais;
  const gruposLinha = grupos.filter((e) => e.opcoes && e.opcoes.length);
  // item COM variações exige ≥1 escolha (senão o total seria só o preço base)
  if ((pdvItemCtx.vars || []).length && !(variacoes || []).length) { toast("Escolha ao menos 1 opção.", "erro"); return; }
  const linha = { uid: pdvItemCtx.uid != null ? pdvItemCtx.uid : pdvUidSeq++, id: item.id, nome: item.nome, preco: Number(item.preco) || 0, unidade: ehKg ? "kg" : "un", qtd, composicao: compLinha, opcionais: opsLinha, grupos: gruposLinha, variacoes, observacao };
  const idx = pdvItemCtx.uid != null ? pdvCart.findIndex((l) => l.uid === pdvItemCtx.uid) : -1;
  if (idx >= 0) pdvCart[idx] = linha; else pdvCart.push(linha);
  fecharPdvItemModal();
  renderPdvCarrinho();
}

// ---- Carrinho ----
function renderPdvCarrinho() {
  const cont = $("pdvCartItens");
  cont.innerHTML = "";
  if (!pdvCart.length) {
    cont.innerHTML = '<p class="pdv-cart-vazio">Toque nos produtos para montar a venda.</p>';
  } else {
    pdvCart.forEach((l) => {
      const div = document.createElement("div");
      div.className = "pdv-linha";
      const opsTxt = (l.opcionais || []).map((o) => (o.qtd > 1 ? o.qtd + "x " : "") + o.nome).join(", ");
      const varsTxt = (l.variacoes || []).map((v) => (v.qtd > 1 ? v.qtd + "x " : "") + v.nome).join(", ");
      const compTxt = (l.composicao || []).map((c) => c.itens.join(", ")).filter(Boolean).join(" · ");
      const ehKg = l.unidade === "kg";
      const unit = pdvMoney(pdvPrecoUnit(l)) + (ehKg ? "/kg" : "");
      const ctrl = ehKg
        ? '<span class="pdv-linha-kg" data-edit="' + l.uid + '">' + window.Estoque.formatarQtd(l.qtd, "kg") + " kg</span>"
        : '<button class="pdv-linha-step" type="button" data-dec="' + l.uid + '" aria-label="Diminuir ' + pdvEsc(l.nome) + '">−</button>' +
          '<span class="pdv-linha-qtd">' + l.qtd + "</span>" +
          '<button class="pdv-linha-step" type="button" data-inc="' + l.uid + '" aria-label="Aumentar ' + pdvEsc(l.nome) + '">+</button>';
      div.innerHTML =
        '<div class="pdv-linha-info" data-edit="' + l.uid + '" tabindex="0" role="button" aria-label="Editar ' + pdvEsc(l.nome) + '">' +
          '<span class="pdv-linha-nome">' + pdvEsc(l.nome) + "</span>" +
          (varsTxt ? '<span class="pdv-linha-ops">' + pdvEsc(varsTxt) + "</span>" : "") +
          (compTxt ? '<span class="pdv-linha-ops">' + pdvEsc(compTxt) + "</span>" : "") +
          (opsTxt ? '<span class="pdv-linha-ops">' + pdvEsc(opsTxt) + "</span>" : "") +
          (l.observacao ? '<span class="pdv-linha-obs">' + pdvEsc(l.observacao) + "</span>" : "") +
          '<span class="pdv-linha-unit">' + unit + " · " + pdvMoney(pdvPrecoLinha(l)) + "</span>" +
        "</div>" +
        '<div class="pdv-linha-ctrl">' +
          ctrl +
          '<button class="pdv-linha-rm" type="button" data-rm="' + l.uid + '" aria-label="Remover ' + pdvEsc(l.nome) + '"><svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>' +
        "</div>";
      cont.appendChild(div);
    });
    cont.querySelectorAll("[data-inc]").forEach((b) => b.addEventListener("click", () => { const l = pdvCart.find((x) => x.uid == b.dataset.inc); if (l) { l.qtd++; renderPdvCarrinho(); } }));
    cont.querySelectorAll("[data-dec]").forEach((b) => b.addEventListener("click", () => { const l = pdvCart.find((x) => x.uid == b.dataset.dec); if (l) { l.qtd = Math.max(1, l.qtd - 1); renderPdvCarrinho(); } }));
    cont.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { pdvCart = pdvCart.filter((x) => x.uid != b.dataset.rm); renderPdvCarrinho(); }));
    cont.querySelectorAll("[data-edit]").forEach((el) => {
      const editar = () => {
        const l = pdvCart.find((x) => x.uid == el.dataset.edit);
        if (!l) return;
        const item = pdvAcharItem(l.id) || { id: l.id, nome: l.nome, preco: l.preco, unidade: l.unidade, opcionais: "" };
        abrirPdvItemModal(item, l.uid);
      };
      el.addEventListener("click", editar);
      el.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === el) { e.preventDefault(); editar(); } });
    });
  }
  // Rodapé: Subtotal aparece quando há desconto ou entrega, para mostrar a composição do total.
  const sub = pdvTotal();
  const { desconto } = pdvDescontoCalc(sub);
  const temDesc = !!pdvDesconto && desconto > 0;
  const temEntrega = pdvTipoEntrega === "Entrega" && !!(pdvEntrega && pdvEntrega.endereco) && !pdvEmModo();
  const frete = pdvFreteValor();
  const total = pdvTotalCobrar();
  $("pdvSubtotal").textContent = pdvMoney(sub);
  $("pdvDescValor").textContent = "− " + pdvMoney(desconto);
  $("pdvSubLinha").hidden = !(temDesc || temEntrega);
  $("pdvDescLinha").hidden = !temDesc;
  if ($("pdvFreteLinha")) {
    $("pdvFreteLinha").hidden = !temEntrega;
    $("pdvFreteValor").textContent = frete > 0 ? "+ " + pdvMoney(frete) : "Grátis";
    $("pdvFreteZerar").hidden = !(frete > 0);
  }
  $("pdvTotal").textContent = pdvMoney(total);
  const qtdItens = pdvCart.reduce((s, l) => s + (l.unidade === "kg" ? 1 : l.qtd), 0);
  if ($("pdvCartQtd")) $("pdvCartQtd").textContent = qtdItens ? qtdItens + (qtdItens === 1 ? " item" : " itens") : "";
  $("pdvCobrar").disabled = !pdvCart.length || pdvEnviando;
  if (!pdvEmModo() && !pdvEnviando) $("pdvCobrar").textContent = pdvRotuloCobrar();
  const fab = $("pdvFab");
  if (pdvCart.length) {
    fab.hidden = false;
    $("pdvFabCount").textContent = qtdItens;
    $("pdvFabTotal").textContent = pdvMoney(total);
  } else { fab.hidden = true; fab.classList.remove("oculto"); $("pdvCarrinho").classList.remove("aberto"); pdvDesconto = null; }
  renderPdvCheckout();
  pdvAtualizarBadges(); // reflete a quantidade nos cards da grade
}

function pdvAcharItem(id) {
  for (const c of pdvCategorias()) {
    for (const it of (c.itens || [])) if (it && it.id === id) return it;
  }
  return null;
}

// ---- Fechamento da venda no próprio carrinho (protótipo design/canvas/pdv-elprato) ----
// Tipo de venda em tiles, pagamento em tiles, dividir, desconto e CPF ficam na coluna
// do carrinho; o botão do rodapé registra direto. Entrega abre os dados num clique e
// escolhe entre pagar agora (entra no caixa) e pagar na entrega (fica a receber).
const PDV_PRAZO = "A Prazo";
let pdvPagamentos = []; // modo dividir: [{ forma, valor }]
let pdvFormaSel = null; // forma única (modo normal)
let pdvDividir = false;
let pdvRecebido = 0; // Dinheiro em forma única: quanto o cliente entregou (opcional)
let pdvTrocoPara = 0; // Pagar na entrega em Dinheiro: troco para (opcional)
let pdvPagarAgora = true; // Entrega: true = paga agora no caixa; false = paga na entrega
let pdvPrazoInfo = null; // { nome, vencimento } do cliente confirmado no modal A Prazo
let pdvFormaAntesPrazo = null; // forma a restaurar se o modal A Prazo for cancelado
let pdvDescTipoSel = "valor"; // tipo do desconto no modal ('valor'|'pct')
let pdvTipoEntrega = "Balcão"; // 'Balcão' | 'Entrega' | 'Comanda' (Retirada não existe no PDV)
let pdvTipoAntesEntrega = "Balcão"; // volta para ele se o modal de entrega for cancelado
let pdvEntrega = null; // { endereco, enderecoCampos, nome, telefone, referencia, taxaEntrega } | null
let pdvComandaId = ""; // identificação opcional da Comanda (nome/mesa/referência) → pedidos.cliente
let pdvCpf = "";
let pdvEnviando = false;

function pdvEhDinheiro(f) { return window.Pagamentos.ehDinheiro(f); } // mesma regra do servidor (public/pagamentos.js)

// Fonte ÚNICA da regra de pagamento (PDV, Receber-Pedidos e Mesa). A partir das formas
// lançadas na tela, desconta o TROCO (só do dinheiro; o troco volta pro cliente, não
// entra no caixa) e anexa por forma: `valor` (líquido que entra), `valorPago` (entregue)
// e `troco`. Invariante por linha: valorPago = valor + troco. `alvo` = valor a cobrir
// (total no PDV/Pedidos; restante/total na Mesa — pagamento parcial não gera troco).
function montarPagamentosRegistrados(pagamentos, alvo) {
  var round = function (n) { return Math.round((Number(n) || 0) * 100) / 100; };
  var lista = Array.isArray(pagamentos) ? pagamentos : [];
  var pago = round(lista.reduce(function (s, p) { return s + (Number(p.valor) || 0); }, 0));
  var trocoRest = Math.max(0, round(pago - alvo)); // troco total sai do(s) dinheiro(s)
  var registrados = [];
  lista.forEach(function (p) {
    if (pdvEhDinheiro(p.forma) && trocoRest > 0) {
      var corte = Math.min(p.valor, trocoRest);
      trocoRest = round(trocoRest - corte);
      var valor = round(p.valor - corte);
      if (valor > 0) registrados.push({ forma: p.forma, valor: valor, valorPago: round(p.valor), troco: round(corte) });
    } else {
      registrados.push({ forma: p.forma, valor: round(p.valor), valorPago: round(p.valor), troco: 0 });
    }
  });
  return registrados;
}
function atualizarTotalPrazo(id, pagamentos, pago) {
  const credito = pagamentos.filter((p) => p.forma === "A Prazo").reduce((total, p) => total + p.valor, 0);
  const total = $(id + "TotalPrazo");
  if (total) {
    total.hidden = !(credito > 0);
    total.lastElementChild.textContent = pdvMoney(credito);
  }
  if ($(id + "Pago")) $(id + "Pago").textContent = pdvMoney(pago - credito);
}
function pdvIconeForma(f) {
  const s = (f || "").toLowerCase();
  const w = (inner) => '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + "</svg>";
  if (s === "a prazo") return w('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-10 4h4"/>');
  if (pdvEhDinheiro(s)) return w('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>');
  if (/pix/.test(s)) return w('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>');
  if (/cart|cr[eé]dito|d[eé]bito/.test(s)) return w('<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>');
  if (/aliment|vale|vr\b|va\b|ticket|sodexo|alelo/.test(s)) return w('<path d="M3 2v7c0 1.1.9 2 2 2h0a2 2 0 0 0 2-2V2"/><path d="M5 11v11"/><path d="M19 2v20"/><path d="M19 8c-1.7 0-3-1.8-3-4s1.3-2 3-2"/>');
  return w('<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><circle cx="16" cy="14" r="1.5"/>');
}

function pdvRound(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function pdvEmModo() {
  return !!((typeof mesaModoId !== "undefined" && mesaModoId) || (typeof pedidoModoId !== "undefined" && pedidoModoId));
}
// Balcão sempre paga na hora; Entrega só quando "Pagar agora". Comanda paga ao fechar a conta.
function pdvPagaAgora() { return pdvTipoEntrega === "Balcão" || (pdvTipoEntrega === "Entrega" && pdvPagarAgora); }
// Pagar na entrega não tem A Prazo: a venda fica a receber e o dinheiro chega com o entregador.
function pdvFormasCheckout() {
  const base = pdvFormasPg.slice();
  return pdvPagaAgora() ? (window.ContasReceber?.formasVenda(base) || base) : base;
}
function pdvPagoTotal() { return pdvRound(pdvPagamentos.reduce((s, p) => s + (Number(p.valor) || 0), 0)); }

// Pagamentos como o cliente entregou (antes de separar o troco). Forma única cobre o
// total; em Dinheiro com valor recebido maior, o excedente vira troco.
function pdvPagamentosBrutos() {
  const total = pdvTotalCobrar();
  if (pdvDividir) return pdvPagamentos.filter((p) => p.forma && Number(p.valor) > 0).map((p) => ({ forma: p.forma, valor: pdvRound(p.valor) }));
  if (!pdvFormaSel || total <= 0) return [];
  if (pdvEhDinheiro(pdvFormaSel) && pdvRecebido > total) return [{ forma: pdvFormaSel, valor: pdvRound(pdvRecebido) }];
  return [{ forma: pdvFormaSel, valor: total }];
}

// O que impede registrar a venda agora (texto para o operador) ou null.
function pdvPendenciaVenda() {
  if (!pdvCart.length) return "Adicione itens à venda.";
  if (pdvTipoEntrega === "Entrega" && !(pdvEntrega && pdvEntrega.endereco)) return "Informe os dados da entrega.";
  if (!pdvPagaAgora()) return null;
  const total = pdvTotalCobrar();
  if (total <= 0.001) return null;
  if (!pdvDividir) {
    if (!pdvFormaSel) return "Escolha a forma de pagamento.";
    if (pdvEhDinheiro(pdvFormaSel) && pdvRecebido > 0 && pdvRecebido < total) return "O valor recebido é menor que o total.";
    return null;
  }
  const brutos = pdvPagamentosBrutos();
  if (!brutos.length) return "Informe os valores do pagamento.";
  const pago = pdvRound(brutos.reduce((s, p) => s + p.valor, 0));
  const falta = pdvRound(total - pago);
  if (falta > 0.001) return "Falta " + pdvMoney(falta) + " para fechar o total.";
  if (falta < -0.001 && !brutos.some((p) => pdvEhDinheiro(p.forma))) return "Os pagamentos passam do total. Ajuste os valores.";
  return null;
}

function pdvRotuloCobrar() {
  if (pdvTipoEntrega === "Comanda") return "Abrir comanda";
  if (pdvTipoEntrega === "Entrega") return "Registrar entrega";
  if (!pdvDividir && pdvFormaSel === PDV_PRAZO) return "Registrar venda A Prazo";
  return "Registrar venda";
}

// Tipo de venda: tiles com ícone no carrinho (Balcão/Entrega/Comanda no PDV).
// Retirada continua existindo no cardápio web e no histórico, só não no PDV.
const pdvTipos = ["Balcão", "Entrega", "Comanda"];
const PDV_ICO_TIPO = {
  "Balcão": '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M10 20v-6h4v6"/>',
  "Entrega": '<circle cx="5.5" cy="17.5" r="3"/><circle cx="18.5" cy="17.5" r="3"/><path d="M15 6h2l3 7.5"/><path d="M5.5 17.5 9 10h6l3.5 7.5"/><path d="M12 6h-2"/>',
  "Comanda": '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 12h6M9 16h6"/>',
};
function pdvTipoHtml() {
  return pdvTipos.map((t) =>
    '<button type="button"' + (pdvTipoEntrega === t ? ' class="ativo"' : "") + ' data-tipo="' + t + '" aria-pressed="' + (pdvTipoEntrega === t) + '">' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PDV_ICO_TIPO[t] + "</svg>" +
      "<span>" + t + "</span></button>"
  ).join("");
}
function pdvRenderTipo() {
  const cont = $("pdvTipo");
  if (!cont) return;
  cont.innerHTML = pdvTipoHtml();
  cont.querySelectorAll("[data-tipo]").forEach((b) => b.addEventListener("click", () => pdvEscolherTipo(b.dataset.tipo)));
}
// Entrega sem endereço abre o formulário no mesmo clique (antes eram 2 a 3 cliques).
function pdvEscolherTipo(tipo) {
  if (tipo === "Entrega" && !(pdvEntrega && pdvEntrega.endereco)) {
    if (pdvTipoEntrega !== "Entrega") pdvTipoAntesEntrega = pdvTipoEntrega;
    pdvTipoEntrega = "Entrega";
    pdvRenderTipo();
    renderPdvCarrinho();
    abrirPdvEntrega();
    return;
  }
  if (pdvTipoEntrega === tipo) return;
  pdvTipoEntrega = tipo;
  pdvAjustarFormaAoTipo();
  pdvRenderTipo();
  renderPdvCarrinho();
}
// A Prazo some em "Pagar na entrega": não deixa a forma escolhida apontando para ele.
function pdvAjustarFormaAoTipo() {
  const formas = pdvFormasCheckout();
  if (pdvFormaSel && !formas.includes(pdvFormaSel)) pdvFormaSel = null;
  if (!pdvPagaAgora()) pdvDividir = false;
}
// Nos modos Mesa e Acrescentar à Comanda o tipo é fixo (não faz sentido trocar) e a
// cobrança acontece depois, então o seletor e o fechamento somem e voltam ao sair do modo.
function pdvOcultarTipoVenda() {
  const b = $("pdvTipoBloco"); if (b) b.hidden = true;
  const c = $("pdvCheckout"); if (c) c.hidden = true;
}
function pdvMostrarTipoVenda() { const b = $("pdvTipoBloco"); if (b) { b.hidden = false; pdvRenderTipo(); } }

const PDV_ICO_LAPIS = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';

function pdvEntregaCardHtml() {
  if (!(pdvEntrega && pdvEntrega.endereco)) {
    return '<div class="pdv-ck-sec"><button type="button" class="pdv-entrega-btn" id="pdvEntEditar">Informar dados da entrega</button></div>';
  }
  const contato = [pdvEntrega.nome, pdvEntrega.telefone ? cliFmtTelefone(pdvEntrega.telefone) : ""].filter(Boolean).join(" · ");
  return '<div class="pdv-ck-sec">' +
    '<div class="pdv-ck-entrega">' +
      '<div class="pdv-ck-entrega-info">' +
        (contato ? "<strong>" + pdvEsc(contato) + "</strong>" : "") +
        "<span>" + pdvEsc(pdvEntrega.endereco) + "</span>" +
      "</div>" +
      '<button type="button" class="pdv-ck-icone" id="pdvEntEditar" aria-label="Editar dados da entrega" title="Editar dados da entrega">' + PDV_ICO_LAPIS + "</button>" +
    "</div>" +
    '<div class="pdv-seg" role="group" aria-label="Quando o cliente paga">' +
      '<button type="button" data-pagar="agora" aria-pressed="' + pdvPagarAgora + '"' + (pdvPagarAgora ? ' class="ativo"' : "") + ">Pagar agora</button>" +
      '<button type="button" data-pagar="entrega" aria-pressed="' + !pdvPagarAgora + '"' + (!pdvPagarAgora ? ' class="ativo"' : "") + ">Pagar na entrega</button>" +
    "</div>" +
  "</div>";
}

function pdvTilesFormasHtml() {
  return '<div class="pdv-formas pdv-ck-formas">' + pdvFormasCheckout().map((f) =>
    '<button type="button" class="pdv-forma' + (f === pdvFormaSel ? " ativo" : "") + '" data-forma="' + pdvEsc(f) + '" aria-pressed="' + (f === pdvFormaSel) + '">' + pdvIconeForma(f) + "<span>" + pdvEsc(f) + "</span></button>"
  ).join("") + "</div>";
}

function pdvCampoMoeda(id, rotulo, nota) {
  return '<label class="pdv-campo pdv-ck-campo"><span>' + rotulo + '</span><div class="campo-prefixo"><span class="campo-prefixo-moeda">R$</span><input id="' + id + '" type="text" inputmode="numeric" placeholder="0,00" autocomplete="off" /></div>' +
    (nota ? '<span class="pdv-ck-info" id="' + id + 'Info" role="status"></span>' : "") + "</label>";
}

// Cartão do cliente A Prazo (forma única ou uma das linhas do dividir).
function pdvPrazoCardHtml() {
  const temPrazo = pdvDividir ? pdvPagamentos.some((p) => p.forma === PDV_PRAZO) : pdvFormaSel === PDV_PRAZO;
  if (!temPrazo) return "";
  if (!pdvPrazoInfo) {
    return '<div class="pdv-ck-prazo"><span>Venda A Prazo sem cliente definido.</span><button type="button" class="secundario mini" data-prazo-abrir>Escolher cliente</button></div>';
  }
  const venc = pdvPrazoInfo.vencimento ? String(pdvPrazoInfo.vencimento).split("-").reverse().join("/") : "";
  return '<div class="pdv-ck-prazo">' +
    '<div class="pdv-ck-prazo-info"><strong>' + pdvEsc(pdvPrazoInfo.nome || "Cliente") + "</strong>" +
      (venc ? "<span>Vence em " + venc + "</span>" : "") + "</div>" +
    '<button type="button" class="secundario mini" data-prazo-abrir>Trocar</button>' +
  "</div>";
}

function pdvSplitHtml() {
  const formas = pdvFormasCheckout();
  const linhas = pdvPagamentos.map((p, i) =>
    '<div class="pdv-split-linha">' +
      '<div class="pdv-split-cab"><span>Pagamento ' + (i + 1) + "</span>" +
        (pdvPagamentos.length > 1 ? '<button type="button" class="pdv-ck-icone" data-split-rm="' + i + '" aria-label="Remover pagamento ' + (i + 1) + '">' + ICO_LIXEIRA + "</button>" : "") +
      "</div>" +
      '<div class="pdv-split-campos">' +
        '<select data-split-forma="' + i + '" aria-label="Forma do pagamento ' + (i + 1) + '">' +
          formas.map((f) => '<option value="' + pdvEsc(f) + '"' + (f === p.forma ? " selected" : "") + ">" + pdvEsc(f) + "</option>").join("") +
        "</select>" +
        '<div class="campo-prefixo"><span class="campo-prefixo-moeda">R$</span><input type="text" inputmode="numeric" placeholder="0,00" data-split-valor="' + i + '" aria-label="Valor do pagamento ' + (i + 1) + '" /></div>' +
      "</div>" +
    "</div>"
  ).join("");
  return '<div class="pdv-split">' + linhas + "</div>" +
    '<button type="button" class="pdv-ck-add" id="pdvSplitAdd">+ Adicionar pagamento</button>' +
    '<p class="pdv-ck-info" id="pdvSplitStatus" role="status"></p>';
}

function renderPdvCheckout() {
  const box = $("pdvCheckout");
  if (!box) return;
  box.hidden = pdvEmModo() || !pdvCart.length;
  if (box.hidden) { box.innerHTML = ""; return; }
  const ehComanda = pdvTipoEntrega === "Comanda";
  const pagaAgora = pdvPagaAgora();
  let html = "";
  if (pdvTipoEntrega === "Entrega") html += pdvEntregaCardHtml();
  if (ehComanda) {
    html += '<div class="pdv-ck-sec">' +
      '<label class="pdv-campo pdv-comanda-id"><span>Identificação da comanda (opcional)</span><input id="pdvComandaId" type="text" placeholder="Nome, mesa ou referência" autocomplete="off" maxlength="120" value="' + pdvEsc(pdvComandaId || "") + '" /></label>' +
      '<p class="pdv-ck-nota">A comanda fica aberta em Mesas / Comandas. O pagamento é feito ao fechar a conta.</p>' +
    "</div>";
  } else {
    html += '<div class="pdv-ck-sec">' +
      '<span class="pdv-ops-tit">' + (pagaAgora ? "Pagamento" : "Como vai pagar na entrega") + "</span>";
    if (pagaAgora && pdvDividir) {
      html += pdvSplitHtml();
    } else {
      html += pdvTilesFormasHtml();
      if (pdvFormaSel && pdvEhDinheiro(pdvFormaSel)) {
        html += pagaAgora ? pdvCampoMoeda("pdvRecebido", "Valor recebido (opcional)", true) : pdvCampoMoeda("pdvTrocoPara", "Troco para (opcional)", true);
      }
    }
    if (pagaAgora) html += pdvPrazoCardHtml();
    html += '<div class="pdv-ck-links">' +
      (pagaAgora ? '<button type="button" class="pdv-ck-link" id="pdvDividirBtn">' + (pdvDividir ? "Uma forma só" : "Dividir pagamento") + "</button>" : "") +
      '<button type="button" class="pdv-ck-link' + (pdvDesconto ? " ativo" : "") + '" id="pdvDescBtn">' + (pdvDesconto ? "Editar desconto" : "Desconto") + "</button>" +
    "</div></div>" +
    '<div class="pdv-ck-sec"><label class="pdv-campo pdv-cpf"><span>CPF na nota (opcional)</span><input id="pdvCpf" type="text" inputmode="numeric" placeholder="000.000.000-00" autocomplete="off" value="' + pdvEsc(pdvCpf) + '" /></label></div>';
  }
  box.innerHTML = html;
  pdvLigarCheckout(box);
  pdvCheckoutRecalc();
}

function pdvLigarCheckout(box) {
  const ed = $("pdvEntEditar"); if (ed) ed.addEventListener("click", abrirPdvEntrega);
  box.querySelectorAll("[data-pagar]").forEach((b) => b.addEventListener("click", () => {
    const agora = b.dataset.pagar === "agora";
    if (pdvPagarAgora === agora) return;
    pdvPagarAgora = agora;
    pdvAjustarFormaAoTipo();
    renderPdvCarrinho();
    const alvo = document.querySelector('#pdvCheckout [data-pagar="' + b.dataset.pagar + '"]'); if (alvo) alvo.focus();
  }));
  const cid = $("pdvComandaId"); if (cid) cid.addEventListener("input", () => { pdvComandaId = cid.value; });
  const cpf = $("pdvCpf"); if (cpf) cpf.addEventListener("input", () => { cpf.value = cliMascaraDocumento(cpf.value, "PF"); pdvCpf = cpf.value; });
  box.querySelectorAll("[data-forma]").forEach((b) => b.addEventListener("click", () => {
    const f = b.dataset.forma;
    if (f === PDV_PRAZO) {
      if (pdvFormaSel !== PDV_PRAZO) pdvFormaAntesPrazo = pdvFormaSel;
      pdvFormaSel = f;
      renderPdvCheckout();
      abrirPdvPrazo();
      return;
    }
    if (pdvFormaSel === f) return;
    pdvFormaSel = f;
    pdvRecebido = 0; pdvTrocoPara = 0;
    renderPdvCheckout();
    const novo = $("pdvRecebido") || $("pdvTrocoPara");
    if (novo) novo.focus(); else { const t = box.querySelector('[data-forma="' + CSS.escape(f) + '"]'); if (t) t.focus(); }
  }));
  const rec = $("pdvRecebido");
  if (rec) {
    Dinheiro.mascarar(rec);
    if (pdvRecebido > 0) Dinheiro.setValor(rec, pdvRecebido);
    rec.addEventListener("input", () => { pdvRecebido = Dinheiro.valor(rec); pdvCheckoutRecalc(); });
  }
  const tp = $("pdvTrocoPara");
  if (tp) {
    Dinheiro.mascarar(tp);
    if (pdvTrocoPara > 0) Dinheiro.setValor(tp, pdvTrocoPara);
    tp.addEventListener("input", () => { pdvTrocoPara = Dinheiro.valor(tp); pdvCheckoutRecalc(); });
  }
  box.querySelectorAll("[data-split-valor]").forEach((inp) => {
    const i = Number(inp.dataset.splitValor);
    Dinheiro.mascarar(inp);
    if (pdvPagamentos[i] && pdvPagamentos[i].valor > 0) Dinheiro.setValor(inp, pdvPagamentos[i].valor);
    inp.addEventListener("input", () => {
      pdvPagamentos[i].valor = Dinheiro.valor(inp);
      // Com duas formas, a outra completa o total: o operador digita um valor só.
      if (pdvPagamentos.length === 2) {
        const j = i === 0 ? 1 : 0;
        pdvPagamentos[j].valor = Math.max(0, pdvRound(pdvTotalCobrar() - pdvPagamentos[i].valor));
        const outro = box.querySelector('[data-split-valor="' + j + '"]');
        if (outro) Dinheiro.setValor(outro, pdvPagamentos[j].valor);
      }
      pdvCheckoutRecalc();
    });
  });
  box.querySelectorAll("[data-split-forma]").forEach((sel) => sel.addEventListener("change", () => {
    const i = Number(sel.dataset.splitForma);
    pdvPagamentos[i].forma = sel.value;
    renderPdvCheckout();
    if (sel.value === PDV_PRAZO && !pdvPrazoInfo) abrirPdvPrazo();
  }));
  box.querySelectorAll("[data-split-rm]").forEach((b) => b.addEventListener("click", () => {
    pdvPagamentos.splice(Number(b.dataset.splitRm), 1);
    if (pdvPagamentos.length === 1) { pdvDividir = false; pdvFormaSel = pdvPagamentos[0].forma; pdvPagamentos = []; }
    renderPdvCheckout();
  }));
  const add = $("pdvSplitAdd");
  if (add) add.addEventListener("click", () => {
    const usadas = pdvPagamentos.map((p) => p.forma);
    const forma = pdvFormasCheckout().find((f) => f !== PDV_PRAZO && !usadas.includes(f)) || pdvFormasPg[0] || "Dinheiro";
    pdvPagamentos.push({ forma, valor: Math.max(0, pdvRound(pdvTotalCobrar() - pdvPagoTotal())) });
    renderPdvCheckout();
    const ult = box.querySelector('[data-split-valor="' + (pdvPagamentos.length - 1) + '"]'); if (ult) ult.focus();
  });
  const dv = $("pdvDividirBtn");
  if (dv) dv.addEventListener("click", () => {
    if (pdvDividir) {
      pdvDividir = false;
      pdvFormaSel = (pdvPagamentos.find((p) => Number(p.valor) > 0) || pdvPagamentos[0] || {}).forma || null;
      pdvPagamentos = [];
    } else {
      const formas = pdvFormasCheckout().filter((f) => f !== PDV_PRAZO);
      const primeira = pdvFormaSel || formas[0] || "Dinheiro";
      const segunda = formas.find((f) => f !== primeira) || primeira;
      pdvDividir = true;
      pdvPagamentos = [{ forma: primeira, valor: 0 }, { forma: segunda, valor: 0 }];
    }
    pdvRecebido = 0;
    renderPdvCheckout();
    const foco = box.querySelector('[data-split-valor="0"]') || $("pdvDividirBtn"); if (foco) foco.focus();
  });
  const db = $("pdvDescBtn"); if (db) db.addEventListener("click", abrirPdvDescModal);
  box.querySelectorAll("[data-prazo-abrir]").forEach((b) => b.addEventListener("click", abrirPdvPrazo));
}

// Atualiza o que depende de valor digitado, sem redesenhar (o foco fica no campo).
function pdvCheckoutRecalc() {
  const total = pdvTotalCobrar();
  const ri = $("pdvRecebidoInfo");
  if (ri) {
    const troco = pdvRound(pdvRecebido - total);
    ri.classList.toggle("erro", pdvRecebido > 0 && troco < 0);
    ri.textContent = pdvRecebido <= 0 ? "" : troco >= 0 ? "Troco " + pdvMoney(troco) : "Faltam " + pdvMoney(-troco);
  }
  const ti = $("pdvTrocoParaInfo");
  if (ti) {
    const troco = pdvRound(pdvTrocoPara - total);
    ti.classList.toggle("erro", pdvTrocoPara > 0 && troco <= 0);
    ti.textContent = pdvTrocoPara <= 0 ? "" : troco > 0 ? "Levar " + pdvMoney(troco) + " de troco" : "Troco para precisa ser maior que o total.";
  }
  const st = $("pdvSplitStatus");
  if (st) {
    const pago = pdvPagoTotal();
    const falta = pdvRound(total - pago);
    const temDinheiro = pdvPagamentos.some((p) => pdvEhDinheiro(p.forma) && Number(p.valor) > 0);
    st.classList.toggle("ok", Math.abs(falta) <= 0.001 || (falta < 0 && temDinheiro));
    st.classList.toggle("erro", falta < -0.001 && !temDinheiro);
    st.textContent = Math.abs(falta) <= 0.001 ? "Fecha o total"
      : falta > 0 ? "Falta " + pdvMoney(falta)
      : temDinheiro ? "Troco " + pdvMoney(-falta) : "Passa do total em " + pdvMoney(-falta);
  }
  const cobrar = $("pdvCobrar");
  if (cobrar && !pdvEmModo() && !pdvEnviando) cobrar.textContent = pdvRotuloCobrar();
}

// ---- Venda A Prazo (modal: cliente, crédito, valor e vencimento) ----
function abrirPdvPrazo() {
  const total = pdvTotalCobrar();
  const linha = pdvDividir ? pdvPagamentos.find((p) => p.forma === PDV_PRAZO) : null;
  const sugerido = linha && linha.valor > 0 ? linha.valor : total;
  const html =
    '<h3 class="pdv-modal-titulo">Venda A Prazo</h3>' +
    '<p class="pdv-modal-sub">O valor vai para Contas a Receber no nome do cliente.</p>' +
    (window.ContasReceber?.blocoPrazo("pdvReceber") || "") +
    '<label class="pdv-campo"><span>Valor A Prazo</span><div class="campo-prefixo"><span class="campo-prefixo-moeda">R$</span><input id="pdvPrazoValor" type="text" inputmode="numeric" placeholder="0,00" autocomplete="off" /></div>' +
      '<span class="pdv-ck-info">Total da venda: ' + pdvMoney(total) + ". Se for menos, o restante vai para outra forma.</span></label>" +
    '<div class="pdv-pg-acoes">' +
      '<button type="button" class="secundario" data-pdv-close="prazo">Cancelar</button>' +
      '<button type="button" class="pdv-pg-confirmar" id="pdvPrazoLancar">Lançar A Prazo</button>' +
    "</div>";
  $("pdvPrazoCaixa").innerHTML = html;
  const inp = $("pdvPrazoValor");
  Dinheiro.mascarar(inp);
  Dinheiro.setValor(inp, sugerido);
  const atualizar = () => window.ContasReceber?.atualizarPrazo("pdvReceber", PDV_PRAZO, [], Dinheiro.valor(inp));
  inp.addEventListener("input", atualizar);
  atualizar();
  $("pdvPrazoLancar").addEventListener("click", pdvLancarPrazo);
  $("pdvPrazoCaixa").querySelectorAll('[data-pdv-close="prazo"]').forEach((b) => b.addEventListener("click", () => fecharPdvPrazo()));
  $("pdvPrazoOverlay").hidden = false; // a11y.js foca o modal ao abrir
}

function pdvLancarPrazo() {
  const total = pdvTotalCobrar();
  const v = Dinheiro.valor($("pdvPrazoValor"));
  if (!(v > 0)) { toast("Informe o valor A Prazo.", "erro"); $("pdvPrazoValor").focus(); return; }
  if (v > total + 0.001) { toast("O valor A Prazo passa do total da venda (" + pdvMoney(total) + ").", "erro"); $("pdvPrazoValor").focus(); return; }
  // Mesma conferência do envio (cliente, vencimento, limite), com a mensagem do módulo.
  try { window.ContasReceber?.dadosPrazo("pdvReceber", [{ forma: PDV_PRAZO, valor: v }]); }
  catch (e) { toast(e.message, "erro"); return; }
  pdvPrazoInfo = { nome: (($("pdvReceberNome") || {}).textContent || "").trim(), vencimento: ($("pdvReceberVence") || {}).value || "" };
  if (v >= total - 0.001 && !pdvDividir) {
    pdvFormaSel = PDV_PRAZO;
  } else {
    const resto = Math.max(0, pdvRound(total - v));
    if (!pdvDividir) {
      const outra = pdvFormasCheckout().find((f) => f !== PDV_PRAZO) || "Dinheiro";
      pdvDividir = true;
      pdvPagamentos = resto > 0 ? [{ forma: PDV_PRAZO, valor: v }, { forma: outra, valor: resto }] : [{ forma: PDV_PRAZO, valor: v }];
    } else {
      const linha = pdvPagamentos.find((p) => p.forma === PDV_PRAZO);
      if (linha) linha.valor = v; else pdvPagamentos.push({ forma: PDV_PRAZO, valor: v });
      const outras = pdvPagamentos.filter((p) => p.forma !== PDV_PRAZO);
      if (outras.length === 1) outras[0].valor = resto;
    }
  }
  $("pdvPrazoOverlay").hidden = true;
  renderPdvCarrinho();
  const cobrar = $("pdvCobrar"); if (cobrar) cobrar.focus();
}

// Cancelar sem confirmar cliente desfaz a escolha do tile A Prazo.
function fecharPdvPrazo() {
  $("pdvPrazoOverlay").hidden = true;
  if (!pdvPrazoInfo && !pdvDividir && pdvFormaSel === PDV_PRAZO) {
    pdvFormaSel = pdvFormaAntesPrazo;
    renderPdvCheckout();
  }
}

// ---- Desconto (modal aberto pelo botão ao lado do recebimento) ----
function abrirPdvDescModal() {
  pdvDescTipoSel = (pdvDesconto && pdvDesconto.tipo) || "valor";
  renderPdvDescModal();
  $("pdvDescOverlay").hidden = false; // a11y.js foca o modal ao abrir
}
function fecharPdvDescModal() { $("pdvDescOverlay").hidden = true; }

function renderPdvDescModal() {
  const pref = pdvDescTipoSel === "pct" ? "%" : "R$";
  const html =
    '<button class="pdv-modal-x" type="button" data-pdv-close="desc" aria-label="Fechar"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>' +
    '<h3 class="pdv-modal-titulo">Desconto na venda</h3>' +
    '<div class="pdv-desc-linha">' +
      '<div class="pdv-desc-tipo">' +
        '<button type="button" class="' + (pdvDescTipoSel === "valor" ? "ativo" : "") + '" data-dt="valor">R$</button>' +
        '<button type="button" class="' + (pdvDescTipoSel === "pct" ? "ativo" : "") + '" data-dt="pct">%</button>' +
      "</div>" +
      '<div class="campo-prefixo pdv-desc-campo"><span class="campo-prefixo-moeda" id="pdvDescPrefixo">' + pref + '</span><input id="pdvDescInput" type="text" inputmode="numeric" placeholder="0,00" /></div>' +
    "</div>" +
    '<div class="pdv-pg-acoes">' +
      (pdvDesconto ? '<button type="button" class="secundario" id="pdvDescRemover">Remover</button>' : "") +
      '<button type="button" class="pdv-pg-confirmar" id="pdvDescAplicar">Aplicar</button>' +
    "</div>";
  $("pdvDescCaixa").innerHTML = html;
  const inp = $("pdvDescInput");
  if (pdvDescTipoSel === "valor") {
    Dinheiro.mascarar(inp);
    if (pdvDesconto && pdvDesconto.tipo === "valor") Dinheiro.setValor(inp, pdvDesconto.valor);
  } else if (pdvDesconto && pdvDesconto.tipo === "pct") {
    inp.value = String(pdvDesconto.valor).replace(".", ",");
  }
  pdvSelecionarAoFocar(inp); // modo % não é mascarado → precisa do select ao focar aqui
  $("pdvDescCaixa").querySelectorAll("[data-dt]").forEach((b) => b.addEventListener("click", () => {
    if (pdvDescTipoSel === b.dataset.dt) return;
    pdvDescTipoSel = b.dataset.dt;
    renderPdvDescModal(); // re-renderiza: troca o nó do input e zera a máscara antiga (sem vazar listener)
    $("pdvDescInput").focus();
  }));
  $("pdvDescAplicar").addEventListener("click", pdvAplicarDesconto);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); pdvAplicarDesconto(); } });
  if ($("pdvDescRemover")) $("pdvDescRemover").addEventListener("click", () => { pdvDesconto = null; pdvAposDesconto(); fecharPdvDescModal(); toast("Desconto removido."); });
  const xb = $("pdvDescCaixa").querySelector('[data-pdv-close="desc"]'); if (xb) xb.addEventListener("click", fecharPdvDescModal);
}

function pdvAplicarDesconto() {
  const inp = $("pdvDescInput");
  const valor = pdvDescTipoSel === "valor"
    ? Dinheiro.valor(inp)
    : (parseFloat(String(inp.value || "").replace(",", ".")) || 0);
  pdvDesconto = valor > 0 ? { tipo: pdvDescTipoSel, valor } : null;
  pdvAposDesconto();
  fecharPdvDescModal();
  toast(pdvDesconto ? "Desconto aplicado." : "Desconto removido.");
}

// Refresca tudo após mudar o desconto: o total a cobrar muda, então o carrinho
// (rodapé e fechamento) é redesenhado.
function pdvAposDesconto() {
  renderPdvCarrinho();
}

// ---- Dados da entrega (modal aberto direto pelo tile Entrega) ----
function abrirPdvEntrega() {
  const e = pdvEntrega || {};
  const ec = e.enderecoCampos || {};
  const v = (x) => pdvEsc(ec[x] || "");
  const taxa = pdvEntrega ? (Number(pdvEntrega.taxaEntrega) > 0 ? pdvMoney(pdvEntrega.taxaEntrega) : "Grátis") : "Calculada ao usar estes dados";
  const html =
    '<h3 class="pdv-modal-titulo">Dados da entrega</h3>' +
    '<p class="pdv-modal-sub">Para quem e para onde levar o pedido.</p>' +
    '<div class="pdv-ent-grid">' +
      '<label class="pdv-campo pdv-ent-tel"><span>Telefone *</span><input id="pdvEntTelefone" type="tel" inputmode="numeric" placeholder="(00) 00000-0000" autocomplete="off" aria-describedby="pdvEntTelHint" value="' + pdvEsc(e.telefone ? cliFmtTelefone(e.telefone) : "") + '" /></label>' +
      '<label class="pdv-campo pdv-ent-nome"><span>Nome do cliente *</span><input id="pdvEntNome" type="text" autocomplete="off" maxlength="120" value="' + pdvEsc(e.nome || "") + '" /></label>' +
      '<p class="cep-hint pdv-ent-hint" id="pdvEntTelHint" aria-live="polite"></p>' +
      '<label class="pdv-campo pdv-ent-cep"><span>CEP</span><input id="pdvEntCep" type="text" inputmode="numeric" placeholder="00000-000" autocomplete="off" aria-describedby="pdvEntCepHint" value="' + v("cep") + '" /></label>' +
      '<label class="pdv-campo pdv-ent-logr"><span>Rua ou avenida *</span><input id="pdvEntLogradouro" type="text" autocomplete="off" maxlength="160" value="' + v("logradouro") + '" /></label>' +
      '<p class="cep-hint pdv-ent-hint" id="pdvEntCepHint" aria-live="polite"></p>' +
      '<label class="pdv-campo pdv-ent-num"><span>Número *</span><input id="pdvEntNumero" type="text" autocomplete="off" maxlength="20" value="' + v("numero") + '" /></label>' +
      '<label class="pdv-campo pdv-ent-compl"><span>Complemento</span><input id="pdvEntComplemento" type="text" placeholder="Apto, bloco" autocomplete="off" maxlength="80" value="' + v("complemento") + '" /></label>' +
      '<label class="pdv-campo pdv-ent-bairro"><span>Bairro *</span><input id="pdvEntBairro" type="text" autocomplete="off" maxlength="80" value="' + v("bairro") + '" /></label>' +
      '<label class="pdv-campo pdv-ent-ref"><span>Ponto de referência</span><input id="pdvEntReferencia" type="text" placeholder="Perto de, em frente a" autocomplete="off" maxlength="100" value="' + pdvEsc(e.referencia || "") + '" /></label>' +
      '<input id="pdvEntCidade" type="hidden" value="' + v("cidade") + '" /><input id="pdvEntUf" type="hidden" value="' + v("uf") + '" />' +
    "</div>" +
    '<div class="pdv-ent-taxa"><span>Taxa de entrega</span><strong id="pdvEntTaxa">' + taxa + "</strong></div>" +
    '<p class="pdv-ck-info">Calculada pela regra de frete das Configurações (taxa fixa, raio ou bairro).</p>' +
    '<div class="pdv-pg-acoes">' +
      '<button type="button" class="secundario" data-pdv-close="entrega">Cancelar</button>' +
      '<button type="button" class="pdv-pg-confirmar" id="pdvEntConfirmar">Usar estes dados</button>' +
    "</div>";
  $("pdvEntregaCaixa").innerHTML = html;
  if (window.EnderecoCep) {
    window.EnderecoCep.ligarBuscaCep({ cep: "pdvEntCep", hint: "pdvEntCepHint", hintClass: "cep-hint pdv-ent-hint", logradouro: "pdvEntLogradouro", numero: "pdvEntNumero", bairro: "pdvEntBairro", cidade: "pdvEntCidade", uf: "pdvEntUf" });
  }
  const tel = $("pdvEntTelefone");
  let timerBusca = null;
  tel.addEventListener("input", () => {
    tel.value = cliMascaraTelefone(tel.value);
    clearTimeout(timerBusca);
    pdvEntHint("pdvEntTelHint", "");
    const dig = tel.value.replace(/\D/g, "");
    // Espera o operador parar de digitar: 10 dígitos podem ser o começo de um celular.
    if (dig.length === 10 || dig.length === 11) timerBusca = setTimeout(() => pdvBuscarClienteEntrega(dig), 400);
  });
  $("pdvEntConfirmar").addEventListener("click", pdvConfirmarEntrega);
  $("pdvEntregaCaixa").querySelectorAll("input").forEach((i) => i.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); pdvConfirmarEntrega(); } }));
  $("pdvEntregaCaixa").querySelectorAll('[data-pdv-close="entrega"]').forEach((b) => b.addEventListener("click", () => fecharPdvEntrega()));
  $("pdvEntregaOverlay").hidden = false; // a11y.js foca o 1º campo (o telefone) ao abrir
}

function pdvEntHint(id, txt, cls) {
  const el = $(id); if (!el) return;
  el.textContent = txt;
  el.className = "cep-hint pdv-ent-hint" + (cls ? " " + cls : "");
}

// Telefone completo → traz nome e último endereço do cliente já cadastrado.
// Só preenche campo vazio ou que a própria busca preencheu antes (trocar o
// telefone troca os dados), nunca o que o operador digitou.
let pdvEntBuscaSeq = 0;
async function pdvBuscarClienteEntrega(telefone) {
  const seq = ++pdvEntBuscaSeq;
  pdvEntHint("pdvEntTelHint", "Buscando cliente…");
  const r = await api("POST", "/api/pdv/cliente", { telefone }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : {};
  if (seq !== pdvEntBuscaSeq || $("pdvEntregaOverlay").hidden) return; // resposta velha ou modal fechado
  if (!r || !r.ok) { pdvEntHint("pdvEntTelHint", "Não foi possível buscar o cliente. Preencha os dados à mão.", "erro-hint"); return; }
  const preencher = (id, valor) => {
    const el = $(id); if (!el) return;
    if (el.value && el.value !== el.dataset.auto) return;
    el.value = valor || ""; el.dataset.auto = el.value;
    el.removeAttribute("aria-invalid");
  };
  const cli = d.cliente;
  if (!cli) {
    ["pdvEntNome", "pdvEntCep", "pdvEntLogradouro", "pdvEntNumero", "pdvEntComplemento", "pdvEntBairro", "pdvEntCidade", "pdvEntUf"].forEach((id) => preencher(id, ""));
    pdvEntHint("pdvEntTelHint", "Cliente novo. Complete os dados e ele fica cadastrado.");
    $("pdvEntNome").focus();
    return;
  }
  const en = cli.endereco || {};
  preencher("pdvEntNome", cli.nome);
  preencher("pdvEntCep", en.cep ? (en.cep.length === 8 ? en.cep.slice(0, 5) + "-" + en.cep.slice(5) : en.cep) : "");
  preencher("pdvEntLogradouro", en.logradouro);
  preencher("pdvEntNumero", en.numero);
  preencher("pdvEntComplemento", en.complemento);
  preencher("pdvEntBairro", en.bairro);
  preencher("pdvEntCidade", en.cidade);
  preencher("pdvEntUf", en.uf);
  pdvEntHint("pdvEntTelHint", cli.endereco ? "Cliente cadastrado. Confira o endereço." : "Cliente cadastrado. Informe o endereço.", "ok-hint");
  const vazio = ["pdvEntNome", "pdvEntLogradouro", "pdvEntNumero", "pdvEntBairro"].find((id) => !$(id).value.trim());
  (vazio ? $(vazio) : $("pdvEntConfirmar")).focus();
}
// Fechar sem dados salvos desfaz a escolha de Entrega (volta ao tipo anterior).
function fecharPdvEntrega() {
  $("pdvEntregaOverlay").hidden = true;
  if (pdvTipoEntrega === "Entrega" && !(pdvEntrega && pdvEntrega.endereco)) {
    pdvTipoEntrega = pdvTipoAntesEntrega && pdvTipoAntesEntrega !== "Entrega" ? pdvTipoAntesEntrega : "Balcão";
    pdvRenderTipo();
    renderPdvCarrinho();
  }
}

async function pdvConfirmarEntrega() {
  const g = (id) => ($(id) ? $(id).value.trim() : "");
  const campos = {
    cep: g("pdvEntCep").replace(/\D/g, "").slice(0, 8),
    logradouro: g("pdvEntLogradouro"), numero: g("pdvEntNumero"),
    complemento: g("pdvEntComplemento"), bairro: g("pdvEntBairro"),
    cidade: g("pdvEntCidade"), uf: g("pdvEntUf").toUpperCase().slice(0, 2),
  };
  const nome = g("pdvEntNome");
  const telefone = g("pdvEntTelefone").replace(/\D/g, "");
  const referencia = g("pdvEntReferencia");
  const faltas = [
    ["pdvEntNome", !nome, "Informe o nome do cliente."],
    ["pdvEntTelefone", !(telefone.length === 10 || telefone.length === 11), "Informe o telefone com DDD."],
    ["pdvEntLogradouro", !campos.logradouro, "Informe a rua ou avenida."],
    ["pdvEntNumero", !campos.numero, "Informe o número."],
    ["pdvEntBairro", !campos.bairro, "Informe o bairro."],
  ];
  faltas.forEach(([id, falta]) => { if ($(id)) $(id).setAttribute("aria-invalid", String(falta)); });
  const primeira = faltas.find((f) => f[1]);
  if (primeira) { toast(primeira[2], "erro"); $(primeira[0]).focus(); return; }
  const btn = $("pdvEntConfirmar"); btn.disabled = true; btn.textContent = "Calculando a entrega…";
  const r = await api("POST", "/api/pdv/frete", { cep: campos.cep, numero: campos.numero, bairro: campos.bairro }).catch(() => null);
  btn.disabled = false; btn.textContent = "Usar estes dados";
  if (!r) { toast("Não foi possível calcular a entrega. Confira a conexão e tente de novo.", "erro"); return; }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { toast(d.erro || "Não foi possível calcular a entrega. Confira o endereço e tente de novo.", "erro"); return; }
  if (d.incompleto) { toast("Para o frete por raio, informe CEP e número.", "erro"); $("pdvEntCep").focus(); return; }
  // Fora da área: não prossegue com frete grátis em silêncio. O operador decide
  // (outro endereço ou Balcão) e o modal continua aberto.
  if (d.naoConfigurado) { toast("Entrega não configurada. Configure em Configurações > Entrega.", "erro"); return; }
  if (d.foraDaArea) { toast("Endereço fora da área de entrega. Ajuste o endereço ou use Balcão.", "erro"); return; }
  const base = window.EnderecoCep ? window.EnderecoCep.comporEndereco(campos) : (campos.logradouro + ", " + campos.numero);
  const endereco = referencia ? base + " · Ref.: " + referencia : base;
  pdvEntrega = { endereco, enderecoCampos: campos, nome, telefone, referencia, taxaEntrega: Number(d.valor_frete) || 0 };
  pdvTipoEntrega = "Entrega";
  $("pdvEntregaOverlay").hidden = true;
  pdvAjustarFormaAoTipo();
  pdvRenderTipo();
  renderPdvCarrinho();
  const seg = document.querySelector("#pdvCheckout [data-pagar].ativo"); if (seg) seg.focus();
}

// Volta o PDV ao estado de venda nova (depois de registrar ou ao limpar).
function pdvNovaVenda() {
  pdvCart = []; pdvDesconto = null; pdvPagamentos = []; pdvFormaSel = null; pdvDividir = false;
  pdvRecebido = 0; pdvTrocoPara = 0; pdvPagarAgora = true; pdvPrazoInfo = null; pdvFormaAntesPrazo = null;
  pdvTipoEntrega = "Balcão"; pdvTipoAntesEntrega = "Balcão"; pdvEntrega = null; pdvComandaId = ""; pdvCpf = "";
  window.ContasReceber?.reiniciarPrazo("pdvReceber");
  pdvRenderTipo();
}

// Leva o operador ao que falta: dados da entrega ou o bloco de pagamento.
function pdvFocarPendencia() {
  if (pdvTipoEntrega === "Entrega" && !(pdvEntrega && pdvEntrega.endereco)) { abrirPdvEntrega(); return; }
  const box = $("pdvCheckout");
  if (!box) return;
  const alvo = box.querySelector("[data-split-valor]") || box.querySelector("[data-forma]");
  if (alvo) { alvo.scrollIntoView({ block: "center", behavior: "smooth" }); alvo.focus({ preventScroll: true }); }
}

async function finalizarVendaPdv() {
  if (pdvEnviando) return;
  const pendencia = pdvPendenciaVenda();
  if (pendencia) { toast(pendencia, "erro"); pdvFocarPendencia(); return; }
  const tipo = pdvTipoEntrega;
  const ehComanda = tipo === "Comanda";
  const ehEntrega = tipo === "Entrega";
  const pagaAgora = pdvPagaAgora();
  const total = pdvTotalCobrar();
  // Pagamentos REGISTRADOS (somam o total): o troco do dinheiro é descontado e
  // valor_pago/troco vão por forma (regra única em montarPagamentosRegistrados).
  const registrados = pagaAgora && total > 0.001 ? montarPagamentosRegistrados(pdvPagamentosBrutos(), total) : [];
  const cpf = ehComanda ? "" : pdvCpf.replace(/\D/g, "");
  const naEntrega = ehEntrega && !pdvPagarAgora;
  const body = {
    // Entrega: nome do formulário. Comanda: identificação opcional (nome/mesa/referência).
    cliente: ((ehEntrega && pdvEntrega && pdvEntrega.nome) || (ehComanda && pdvComandaId) || "").trim(),
    itens: pdvCart.map((l) => ({ id: l.id, qtd: l.qtd, composicao: (l.composicao || []), opcionais: (l.opcionais || []).map((o) => ({ nome: o.nome, qtd: o.qtd })), grupos: (l.grupos || []), variacoes: (l.variacoes || []).map((v) => ({ id: v.id, qtd: v.qtd })), observacao: l.observacao })),
    desconto: pdvDesconto,
    pagamentos: registrados,
    observacao: cpf ? "CPF na nota: " + cpf : "",
    tipoEntrega: tipo,
    pagarAgora: ehEntrega ? pdvPagarAgora : undefined,
    pagamentoPrevisto: naEntrega ? (pdvFormaSel || "") : "",
    trocoPara: naEntrega && pdvFormaSel && pdvEhDinheiro(pdvFormaSel) ? pdvTrocoPara : 0,
    endereco: ehEntrega && pdvEntrega ? pdvEntrega.endereco : "",
    enderecoCampos: ehEntrega && pdvEntrega ? pdvEntrega.enderecoCampos : null,
    telefone: (ehEntrega && pdvEntrega && pdvEntrega.telefone) || "",
    taxaEntrega: pdvFreteValor(),
  };
  try { body.prazo = pagaAgora ? window.ContasReceber?.dadosPrazo("pdvReceber", registrados) : undefined; }
  catch (e) { toast(e.message, "erro"); abrirPdvPrazo(); return; }
  const btn = $("pdvCobrar");
  pdvEnviando = true;
  btn.disabled = true; btn.textContent = ehComanda ? "Abrindo comanda…" : "Registrando…";
  let r = null;
  try { r = await api("POST", "/api/pdv/vender", body); } catch (_) { r = null; }
  pdvEnviando = false;
  btn.disabled = false; btn.textContent = pdvRotuloCobrar();
  if (!r) { toast("Não foi possível registrar a venda. Confira a conexão e tente de novo.", "erro"); return; }
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    toast(d.erro || "Não foi possível registrar a venda. Confira os itens e tente de novo.", "erro"); return;
  }
  // O servidor só abre o alerta de "novo pedido" para o cardápio web (origem='web').
  toast(ehComanda ? "Comanda aberta com os itens lançados."
    : naEntrega ? "Entrega registrada. Fica a receber em Pedidos."
    : ehEntrega ? "Entrega registrada e paga. Já está em Pedidos."
    : "Venda registrada. Já está em Pedidos.");
  // Comanda avulsa: o servidor devolve o pedido criado; leva o operador direto para
  // o card em Mesas / Comandas (D-05). A criação NÃO é refeita se a abertura falhar.
  const criada = ehComanda ? ((await r.json().catch(() => ({}))).pedido || null) : null;
  // Impressão (cupom/cozinha conforme o tipo) é enfileirada no servidor e sai pelo agente.
  pdvNovaVenda();
  $("pdvCarrinho").classList.remove("aberto");
  const rc = await api("GET", "/api/cardapio"); if (rc && rc.ok) cardapioAtual = await rc.json();
  renderPdvProdutos();
  renderPdvCarrinho();
  if (criada && criada.id) abrirComandaNaTela(criada.id, criada.numero);
}

/* ---- Modo PDV acrescentando à comanda (pedido em aberto) ---- */
var pedidoModoId = null; // id do pedido em aberto sendo acrescentado
var pedidoModoNumero = ""; // número da comanda (rótulo do banner)
var pedidoModoViaComanda = false; // aberto pelo detalhe da Comanda (aba Mesas)

function pedidoModoAtivar(d) {
  if (!d || !d.id) return;
  pedidoModoId = d.id;
  pedidoModoNumero = d.numero;
  pedidoModoViaComanda = !!d.viaComanda;
  // Banner no topo do PDV (mesma tarja visual do modo mesa).
  if (!$("pdvPedidoBanner")) {
    var abaPdv = $("aba-pdv");
    var banner = document.createElement("div");
    banner.id = "pdvPedidoBanner";
    banner.className = "pdv-mesa-banner";
    banner.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M9 12h6M9 16h6"/></svg>' +
      pedidoModoBannerSpan(pedidoModoNumero, d.cliente) +
      '<button type="button" class="secundario mini" id="pdvPedidoCancelar">Cancelar</button>';
    if (abaPdv) abaPdv.insertBefore(banner, abaPdv.firstChild);
    var cancelBtn = $("pdvPedidoCancelar");
    if (cancelBtn) cancelBtn.addEventListener("click", function () { pedidoModoDesativar(true); });
  }
  var cobrar = $("pdvCobrar");
  if (cobrar) cobrar.textContent = "Acrescentar à Comanda";
  pdvOcultarTipoVenda();
  pdvTituloModoPedido(true);
  pdvCart = []; pdvDesconto = null; renderPdvCarrinho();
  pdvLimparBusca(); // contexto novo: não herda o filtro da venda anterior
  var pdvBtn = document.querySelector("nav button[data-aba='pdv']");
  if (pdvBtn) pdvBtn.click();
}

// Texto do banner do modo acréscimo: o número sempre, a identificação quando existe
// (confirma ao atendente que é a comanda certa antes de lançar a rodada).
function pedidoModoBannerSpan(numero, cliente) {
  return '<span>Acrescentando à Comanda <strong>#' + pdvEsc(numero) + '</strong>' + (cliente ? " · " + pdvEsc(cliente) : "") + '</span>';
}

function pedidoModoDesativar(voltarParaPedidos) {
  var idPedido = pedidoModoId;
  var viaComanda = pedidoModoViaComanda;
  var numero = pedidoModoNumero;
  pedidoModoId = null;
  pedidoModoNumero = "";
  pedidoModoViaComanda = false;
  pdvCart = []; pdvDesconto = null;
  pdvLimparBusca(); // sai do modo: PDV volta com a grade limpa
  var banner = $("pdvPedidoBanner");
  if (banner) banner.remove();
  var cobrar = $("pdvCobrar");
  if (cobrar) cobrar.textContent = "Registrar venda";
  pdvMostrarTipoVenda();
  pdvTituloModoPedido(false);
  renderPdvCarrinho();
  if (voltarParaPedidos !== false && idPedido) {
    // Cancelar o acréscimo a uma Comanda volta para o detalhe dela (não para
    // Pedidos), mesmo destino do caminho de sucesso em pedidoLancarDoPdv.
    if (viaComanda) { abrirComandaNaTela(idPedido, numero); return; }
    var pedNavBtn = document.querySelector("nav button[data-aba='pedidos']");
    if (pedNavBtn) pedNavBtn.click();
    if (typeof carregarPedidos === "function") carregarPedidos();
  }
}

// Cabeçalho da aba PDV troca no modo comanda (o HTML estático é o estado de balcão,
// para onde a tela volta ao sair do modo — mesmo princípio de pdvTituloModoMesa).
function pdvTituloModoPedido(ligado) {
  var h = $("pdvTitulo");
  var s = $("pdvSubtitulo");
  if (h) h.textContent = ligado ? "Acrescentar à comanda" : "Venda no balcão";
  if (s) {
    s.textContent = ligado
      ? "Monte a rodada e acrescente à comanda. Ela continua em aberto na aba Pedidos."
      : "Monte o pedido, cobre e a venda entra no caixa.";
  }
}

async function pedidoLancarDoPdv() {
  if (!pdvCart.length) { toast("Carrinho vazio.", "aviso"); return; }
  var btn = $("pdvCobrar");
  if (btn) btn.disabled = true;
  try {
    var itens = pdvCart.map(function (l) {
      return {
        id: l.id, qtd: l.qtd,
        composicao: l.composicao || [],
        opcionais: (l.opcionais || []).map(function (o) { return { nome: o.nome, qtd: o.qtd }; }),
        grupos: l.grupos || [],
        variacoes: (l.variacoes || []).map(function (v) { return { id: v.id, qtd: v.qtd }; }),
        observacao: l.observacao || ""
      };
    });
    // Duas origens, dois contratos: a Comanda usa pdv.operar (+ caixa) e a aba
    // Pedidos usa pedidos.editar. O endpoint de Comanda já reusa o mesmo serviço.
    var rota = pedidoModoViaComanda ? "/api/comandas/" : "/api/pedidos/";
    var voltarComanda = pedidoModoViaComanda ? pedidoModoId : null;
    var voltarNumero = pedidoModoNumero;
    var r = await api("POST", rota + pedidoModoId + "/itens", { itens: itens });
    if (!r || !r.ok) {
      var e = (r && await r.json().catch(function () { return {}; })) || {};
      toast(e.erro || "Erro ao acrescentar à comanda. Confira os itens e tente de novo.", "erro");
      return;
    }
    toast("Itens acrescentados à comanda!");
    // A via da cozinha (só a rodada nova) é enfileirada no servidor e impressa pelo agente.
    pedidoModoDesativar(false);
    if (voltarComanda) { abrirComandaNaTela(voltarComanda, voltarNumero); return; }
    var pedNavBtn = document.querySelector("nav button[data-aba='pedidos']");
    if (pedNavBtn) pedNavBtn.click();
    if (typeof carregarPedidos === "function") carregarPedidos();
  } catch (err) {
    toast("Erro ao acrescentar à comanda.", "erro");
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Volta para a aba Mesas / Comandas já com o card destacado e o detalhe aberto.
// Se o detalhe não abrir, o card fica com a ação de tentar de novo (sem refazer
// o POST que acabou de gravar).
function abrirComandaNaTela(id, numero) {
  comandaState.destaqueId = id;
  comandaState.abrirAposCarregar = id;
  // falhaAbertura só é setado se a abertura de fato falhar (ver carregarComandasAbertas);
  // setá-lo aqui antes da tentativa pisca o aviso de "não abriu aqui" no caminho normal.
  var btn = document.querySelector("nav button[data-aba='mesas']");
  if (btn) btn.click();
}

// ---- Wiring do PDV ----
if ($("btnVerPlanosPdv")) $("btnVerPlanosPdv").addEventListener("click", () => abrirUpsell("pdv"));
if ($("btnPdvIrCaixa")) $("btnPdvIrCaixa").addEventListener("click", () => { const b = document.querySelector("nav button[data-aba='caixa']"); if (b) b.click(); });
if ($("btnPdvVencidoCaixa")) $("btnPdvVencidoCaixa").addEventListener("click", () => { const b = document.querySelector("nav button[data-aba='caixa']"); if (b) b.click(); });
if ($("btnPdvErroRede")) $("btnPdvErroRede").addEventListener("click", () => carregarPdv().catch(() => {}));
if ($("pdvBusca")) {
  let pdvBuscaTimer;
  $("pdvBusca").addEventListener("input", (e) => {
    pdvBuscaTermo = e.target.value || "";
    clearTimeout(pdvBuscaTimer); // debounce ~150ms: não reconstrói a grade a cada tecla
    pdvBuscaTimer = setTimeout(renderPdvProdutos, 150);
  });
}
// Zera o filtro do PDV (busca + categoria). Usado ao entrar/sair do modo mesa, pra que
// a venda do PDV e o lançamento da mesa não herdem o filtro um do outro (contextos independentes).
function pdvLimparBusca() {
  pdvBuscaTermo = "";
  pdvCatAtiva = null;
  if ($("pdvBusca")) $("pdvBusca").value = "";
}
if ($("pdvCobrar")) $("pdvCobrar").addEventListener("click", function () { if (mesaModoId) mesaLancarDoPdv(); else if (pedidoModoId) pedidoLancarDoPdv(); else finalizarVendaPdv(); });
if ($("pdvCancelar")) $("pdvCancelar").addEventListener("click", async () => {
  if (pdvCart.length) {
    const ok = await confirmar("Limpar a venda?", "O carrinho, o pagamento e os dados da entrega desta venda são apagados.", "Limpar venda");
    if (!ok) return;
  }
  pdvNovaVenda(); renderPdvCarrinho();
});
// Cortesia: zera a taxa de entrega (o servidor aceita só 0 ou o valor calculado).
if ($("pdvFreteZerar")) $("pdvFreteZerar").addEventListener("click", () => {
  if (!pdvEntrega) return;
  pdvEntrega.taxaEntrega = 0;
  renderPdvCarrinho();
  toast("Entrega sem cobrança nesta venda.");
});
if ($("pdvFab")) $("pdvFab").addEventListener("click", () => { $("pdvCarrinho").classList.add("aberto"); $("pdvFab").classList.add("oculto"); });
if ($("pdvCartFechar")) $("pdvCartFechar").addEventListener("click", () => { $("pdvCarrinho").classList.remove("aberto"); $("pdvFab").classList.remove("oculto"); });
document.querySelectorAll("[data-pdv-close]").forEach((el) => el.addEventListener("click", (e) => {
  if (e.target !== el) return;
  if (el.dataset.pdvClose === "item") fecharPdvItemModal();
  if (el.dataset.pdvClose === "prazo") fecharPdvPrazo();
  if (el.dataset.pdvClose === "entrega") fecharPdvEntrega();
  if (el.dataset.pdvClose === "desc") fecharPdvDescModal();
}));
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("pdvItemOverlay").hidden) fecharPdvItemModal();
  else if (!$("pdvEntregaOverlay").hidden) fecharPdvEntrega();
  else if (!$("pdvDescOverlay").hidden) fecharPdvDescModal();
  else if (!$("pdvPrazoOverlay").hidden) fecharPdvPrazo();
});

$("btnAtualizarPedidos").addEventListener("click", carregarPedidos);
$("btnExportarPedidos").addEventListener("click", exportarPedidosCSV);

// Auto-refresh de pedidos enquanto a aba estiver ativa (e a página visível)
setInterval(() => {
  if (!document.hidden && $("aba-pedidos").classList.contains("ativa")) carregarPedidos();
}, 15000);

// Aba em segundo plano não faz polling (economia de rede/DB — escala com nº de tenants).
// Ao voltar a ficar visível, atualiza na hora o que ficou pausado.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  checarPedidoNovo();
  if ($("cfg-sub-conexao").classList.contains("ativa")) atualizarStatus();
  if ($("aba-pedidos").classList.contains("ativa")) carregarPedidos();
});

// ============================================================
// Utilidades + carga inicial
// ============================================================
function escapar(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function altEnterInsere(e, insercao) {
  if (e.key === "Enter" && e.altKey) {
    e.preventDefault();
    const ta = e.target;
    const ini = ta.selectionStart, fim = ta.selectionEnd;
    ta.value = ta.value.slice(0, ini) + insercao + ta.value.slice(fim);
    ta.selectionStart = ta.selectionEnd = ini + insercao.length;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

// ============================================================
// SIMULADOR DE CONVERSA
// ============================================================
const simChat  = $("simChat");
const simInput = $("simInput");

const SIM_AVATAR = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V5"/><circle cx="12" cy="4" r="1"/><circle cx="9" cy="13" r="1"/><circle cx="15" cy="13" r="1"/><path d="M9 17h6"/></svg>`;

function simHora() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function simFormatarTexto(txt) {
  return escapar(txt)
    .replace(/\*(.*?)\*/g, "<strong>$1</strong>")
    .replace(/_(.*?)_/g, "<em>$1</em>");
}

function simAdicionarMensagemUser(texto) {
  const div = document.createElement("div");
  div.className = "sim-balao-user";
  div.innerHTML = `
    <div class="sim-bubble-user">${escapar(texto)}</div>
    <span class="sim-hora">${simHora()}</span>`;
  simChat.appendChild(div);
  simRolarParaBaixo();
}

function simAdicionarMensagensBot(respostas) {
  for (const r of respostas) {
    if (!r || !r.trim()) continue;
    const div = document.createElement("div");
    div.className = "sim-balao-bot";
    div.innerHTML = `
      <div class="sim-avatar">${SIM_AVATAR}</div>
      <div class="sim-msg-col">
        <span class="sim-msg-nome">Nymbus Bot</span>
        <div class="sim-bubble-bot">${simFormatarTexto(r)}</div>
        <span class="sim-hora">${simHora()}</span>
      </div>`;
    simChat.appendChild(div);
  }
  simRolarParaBaixo();
}

function simMostrarTyping() {
  const div = document.createElement("div");
  div.className = "sim-typing";
  div.id = "simTyping";
  div.innerHTML = `
    <div class="sim-avatar">${SIM_AVATAR}</div>
    <div class="sim-typing-dots"><span></span><span></span><span></span></div>`;
  simChat.appendChild(div);
  simRolarParaBaixo();
  return div;
}

// Rótulo amigável da etapa do bot (o fluxo só tem MENU/ATENDENTE).
function simRotuloEtapa(estado) {
  if (estado === "ATENDENTE") return "Atendente";
  if (estado === "MENU" || estado === "INICIO") return "Menu";
  return estado || "—";
}

function simAtualizarEstado(estado) {
  const etapa = $("simCtxEtapa");
  if (etapa) etapa.textContent = simRotuloEtapa(estado);
}

function simRolarParaBaixo() {
  simChat.scrollTop = simChat.scrollHeight;
}

function simAdicionarSeparador(texto) {
  const div = document.createElement("div");
  div.className = "sim-separador";
  div.textContent = texto;
  simChat.appendChild(div);
}

$("simForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = simInput.value.trim();
  if (!msg) return;
  simInput.value = "";
  simInput.disabled = true;

  simAdicionarMensagemUser(msg);

  const typing = simMostrarTyping();

  try {
    const r = await fetch("/api/simulador/mensagem", {
      method: "POST",
      headers: cabecalhos,
      body: JSON.stringify({ mensagem: msg }),
    });
    const data = await r.json();
    typing.remove();
    simAdicionarMensagensBot(data.respostas || []);
    simAtualizarEstado(data.estado);
  } catch {
    typing.remove();
    simAdicionarMensagensBot(["Erro ao conectar com o servidor."]);
  }

  simInput.disabled = false;
  simInput.focus();
});

$("btnSimReset").addEventListener("click", async () => {
  await fetch("/api/simulador/reset", { method: "POST", headers: cabecalhos });
  simChat.innerHTML = `<div class="sim-hint">Digite <strong>oi</strong> para começar o atendimento.</div>`;
  simAdicionarSeparador("Conversa reiniciada");
  simAtualizarEstado("INICIO");
  simInput.focus();
});

// Foca no input ao entrar na aba simulador
document.querySelector("[data-aba='simulador']").addEventListener("click", () => {
  setTimeout(() => simInput.focus(), 80);
});

// Envia com Enter (já é o padrão do form), permite Shift+Enter para nova linha no futuro
simInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("simForm").dispatchEvent(new Event("submit"));
  }
});

// ============================================================
// LINK + QR DO CARDÁPIO DIGITAL (aba Cardápio)
// ============================================================
let _linkCardapio = ""; // URL pública do cardápio; preenchida por carregarLinkCardapio()
let _qrCardapio = "";   // data URL (PNG) do QR Code

async function carregarLinkCardapio() {
  const elUrl = $("cardapioLinkUrl");
  try {
    const r = await api("GET", "/api/cardapio/link");
    if (!r || !r.ok) throw new Error("falha");
    const d = await r.json();
    _linkCardapio = d.url || "";
    _qrCardapio = d.qr || "";
    if (elUrl) elUrl.textContent = _linkCardapio || "—";
  } catch (e) {
    if (elUrl) elUrl.textContent = "Não foi possível carregar o link.";
  }
}

// Copiar link (Clipboard API com fallback p/ contexto não seguro).
$("btnCopiarLink").addEventListener("click", async () => {
  if (!_linkCardapio) return;
  try {
    await navigator.clipboard.writeText(_linkCardapio);
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = _linkCardapio;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (_) { /* ignora */ }
    document.body.removeChild(ta);
  }
  const txt = $("btnCopiarLinkTxt");
  if (txt) {
    txt.textContent = "Copiado!";
    setTimeout(() => { txt.textContent = "Copiar link"; }, 1600);
  }
  toast("Link copiado!");
});

// Modal do QR Code.
function abrirQr() {
  if (!_qrCardapio) { toast("QR ainda carregando, tente de novo.", "erro"); return; }
  $("qr-img").src = _qrCardapio;
  $("qr-url").textContent = _linkCardapio;
  const slug = (_linkCardapio.split("/c/")[1] || "cardapio").replace(/[^\w-]/g, "");
  const baixar = $("qr-baixar");
  baixar.href = _qrCardapio;
  baixar.download = "cardapio-" + slug + ".png";
  $("qr-overlay").style.display = "flex";
}
function fecharQr() { $("qr-overlay").style.display = "none"; }

$("btnVerQr").addEventListener("click", abrirQr);
$("qr-fechar").addEventListener("click", fecharQr);
$("qr-fechar-rodape").addEventListener("click", fecharQr);
$("qr-overlay").addEventListener("click", (e) => { if (e.target === $("qr-overlay")) fecharQr(); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("qr-overlay").style.display === "flex") fecharQr();
});

// Versão mais recente do agente publicada no GitHub (via proxy do servidor) — exibe
// ao lado do botão de download em Configurações → Impressora.
async function carregarVersaoAgente() {
  const el = $("agente-versao");
  if (!el) return;
  try {
    const r = await fetch("/api/agente/versao-publicada");
    const d = r.ok ? await r.json() : null;
    el.textContent = d && d.versao ? "Versão mais recente: " + d.versao : "";
  } catch (_) { el.textContent = ""; }
}


async function inicial() {
  await window.ContasReceber?.iniciar();
  const dono = !painelAtor || painelAtor.tipo === "dono";
  const pode = (permissao) => dono || (painelAtor.permissoes || []).includes(permissao);
  if (pode("pedidos.ver")) setTimeout(checarPedidoNovo, 3000);   // base do poll de notificação (logo após o boot)
  carregarVersaoAgente();               // versão do agente publicada (aba Configurações → Impressora)
  if (pode("pedidos.ver")) setInterval(checarPedidoNovo, 6000);  // poll a cada 6s — pedido novo aparece em ~6s (era 15s)

  // Restaura a última aba visitada: a troca VISUAL já ocorreu no boot (evita piscar o
  // Dashboard); aqui, com a sessão pronta, disparamos o carregador da aba certa primeiro.
  let ultimaAba = null;
  try { ultimaAba = localStorage.getItem("ultimaAba"); } catch (_) {}
  if (ultimaAba && ultimaAba !== "dashboard") {
    const btnUltimaAba = document.querySelector("nav button[data-aba='" + ultimaAba + "']");
    if (btnUltimaAba && !btnUltimaAba.hidden) btnUltimaAba.click();
  }
  if (!dono) {
    const atual = document.querySelector('nav button.ativo[data-aba]');
    if (!atual || atual.hidden) {
      const primeira = Array.from(document.querySelectorAll('nav button[data-aba]')).find((b) => !b.hidden);
      if (primeira) primeira.click();
    }
  }

  if (pode("relatorios.ver")) carregarDashboard();
  if (pode("pedidos.ver")) carregarPedidos();
  atualizarStatus();   // mantém status/badge atualizados
  if (dono || pode("cardapio.editar") || pode("pdv.operar") || pode("mesas.operar")) {
    const rc = await api("GET", "/api/cardapio");
    if (rc && rc.ok) { cardapioAtual = await rc.json(); renderCardapio(); renderCategorias(); renderComplementos(); }
    carregarLinkCardapio();
  }
  aplicarAbasPermitidas();
  if (painelVeAba("clientes")) { carregarClientes(); cliAtualizarContadores(); }
  await carregarConfig();
  if (dono) {
    await carregarConta();        // e-mail de acesso (aba Empresa)
    await carregarAssinatura();   // aplica o gate de billing
  }

  // Volta do Stripe Checkout: avisa e, se o webhook ainda não chegou, re-tenta
  // algumas vezes até a assinatura virar ativa (evita gate piscando após pagar).
  const params = new URLSearchParams(location.search);
  const ret = params.get("assinatura");
  if (ret === "ok") {
    for (let i = 0; i < 5 && assinaturaAtual && !assinaturaAtual.acessoLiberado; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      await carregarAssinatura();
    }
    toast("Assinatura iniciada! Aproveite seu teste grátis.");
    history.replaceState(null, "", location.pathname);
  } else if (ret === "cancelado") {
    toast("Pagamento não concluído. Você pode tentar de novo quando quiser.", "erro");
    history.replaceState(null, "", location.pathname);
  }
}
// ============================================================
// MESAS / COMANDAS
// ============================================================
var mesaState = {
  lista: [],
  selecionadaId: null,
  detalhe: null,
  mostrarInfo: false,
  tamanho: 110,
  cart: [],
  modo: "itens",
  cfgPendentes: [],
  alertaParadaMin: 30, // minutos sem novo pedido p/ marcar "mesa parada" (0 = off)
  caixaVencido: false, // caixa do dia anterior aberto → modo "só fechar" (fecha/recebe, não abre/lança)
};
var mesasPdvCatAtual = "";
var mesasInitDone = false;
var mesaPagarModo = "fechar";
var mesaModoId = null;
var mesaModoNome = "";
var comandaState = {
  lista: [],
  operacao: { caixaAberto: false, caixaVencido: false, permissoes: {} },
  selecionada: null,
  destaqueId: null,
  abrirAposCarregar: null,
  falhaAbertura: null,
  semPlano: false, // 403 do Plano Completo: a tela inteira vira o gate de plano
};

function painelPode(permissao) {
  if (typeof painelAtor === "undefined" || !painelAtor || painelAtor.tipo === "dono") return true;
  return (painelAtor.permissoes || []).includes(permissao);
}

function atualizarBadgeComandas(total) {
  [$("badge-comandas"), $("badge-comandas-mob"), $("comandasContador")].forEach(function (badge) {
    if (!badge) return;
    badge.textContent = String(total || 0);
    badge.hidden = !(total > 0);
  });
}

async function carregarComandasAbertas(opts) {
  opts = opts || {};
  comandaState.semPlano = false;
  if (!painelPode("pdv.operar")) {
    comandaState.lista = [];
    atualizarBadgeComandas(0);
    if ($("comandasAbertas")) $("comandasAbertas").hidden = true;
    return true;
  }
  if ($("comandasAbertas")) $("comandasAbertas").hidden = false;
  if (!opts.somenteBadge && $("comandasGrade")) {
    $("comandasGrade").innerHTML = '<p class="sub comandas-estado">Carregando comandas…</p>';
  }
  var r = await api("GET", "/api/comandas/abertas");
  // 403 aqui é o gate do Plano Completo (a permissão já foi conferida acima), não
  // falha de rede: esconde a seção e deixa a tela mostrar o gate de plano.
  if (r && r.status === 403) {
    comandaState.semPlano = true;
    comandaState.lista = [];
    atualizarBadgeComandas(0);
    if ($("comandasAbertas")) $("comandasAbertas").hidden = true;
    return false;
  }
  if (!r || !r.ok) {
    if (!opts.somenteBadge && $("comandasGrade")) {
      $("comandasGrade").innerHTML = '<div class="comandas-estado"><p>Não deu para carregar as comandas.</p><button type="button" class="secundario mini" id="comandasTentar">Tentar de novo</button></div>';
      var tentar = $("comandasTentar");
      if (tentar) tentar.addEventListener("click", function () { carregarComandasAbertas(); });
    }
    return false;
  }
  var dados = await r.json();
  comandaState.lista = dados.comandas || [];
  comandaState.operacao = dados.operacao || comandaState.operacao;
  atualizarBadgeComandas(comandaState.lista.length);
  if (!opts.somenteBadge) renderComandasAbertas();
  if (comandaState.abrirAposCarregar) {
    var abrirId = comandaState.abrirAposCarregar;
    comandaState.abrirAposCarregar = null;
    var abriu = await abrirComandaPainel(abrirId);
    if (!abriu) {
      var alvo = comandaState.lista.find(function (c) { return Number(c.id) === Number(abrirId); });
      comandaState.falhaAbertura = { id: abrirId, numero: alvo ? alvo.numero : abrirId };
      renderComandasAbertas();
    }
  }
  return true;
}

// Contador de comandas no menu: poll leve (só o número) para a pendência aparecer
// em qualquer tela. Na aba Mesas a própria lista se atualiza, então não duplica.
setInterval(function () {
  if (document.hidden) return;
  if (!painelPode("pdv.operar")) return;
  if ($("aba-mesas") && $("aba-mesas").classList.contains("ativa")) return;
  carregarComandasAbertas({ somenteBadge: true }).catch(function () {});
}, 30000);

function comandaDuracao(iso) {
  var mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 60) return mins + " min";
  var horas = Math.floor(mins / 60);
  if (horas < 24) return horas + "h" + (mins % 60 ? " " + (mins % 60) + "min" : "");
  var dias = Math.floor(horas / 24);
  return dias + (dias === 1 ? " dia" : " dias") + (horas % 24 ? " e " + (horas % 24) + "h" : "");
}

function renderComandasAbertas() {
  var grade = $("comandasGrade");
  if (!grade) return;
  grade.innerHTML = "";
  if (comandaState.falhaAbertura) {
    var aviso = document.createElement("div");
    aviso.className = "comanda-retry";
    aviso.innerHTML = '<span>A Comanda ' + pdvEsc(String(comandaState.falhaAbertura.numero)) + ' foi criada, mas não abriu aqui.</span><button type="button" class="secundario mini">Tentar abrir</button>';
    aviso.querySelector("button").addEventListener("click", function () { abrirComandaPainel(comandaState.falhaAbertura.id); });
    grade.appendChild(aviso);
  }
  if (!comandaState.lista.length) {
    var vazio = document.createElement("p");
    vazio.className = "sub comandas-estado";
    vazio.textContent = "Nenhuma comanda aberta.";
    grade.appendChild(vazio);
    return;
  }
  comandaState.lista.forEach(function (c) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "comanda-card" + (Number(c.id) === Number(comandaState.destaqueId) ? " destaque" : "");
    btn.dataset.comandaId = c.id;
    var qtdItens = (c.itens || []).reduce(function (s, i) { return s + (Number(i.qtd) || 1); }, 0);
    btn.innerHTML =
      '<span class="comanda-card-topo"><strong>Comanda ' + pdvEsc(String(c.numero)) + '</strong><span class="comanda-aberta-badge">Aberta</span></span>' +
      '<span class="comanda-identificacao">' + pdvEsc(c.cliente || "Sem identificação") + '</span>' +
      '<span class="comanda-card-meta"><span>' + pdvEsc(comandaDuracao(c.criadoEm)) + '</span><span>' + qtdItens + (qtdItens === 1 ? " item" : " itens") + '</span><strong>' + pdvMoney(c.total || 0) + "</strong></span>";
    btn.addEventListener("click", function () { abrirComandaPainel(c.id); });
    grade.appendChild(btn);
  });
}

async function abrirComandaPainel(id) {
  var r = await api("GET", "/api/comandas/" + id);
  if (!r || !r.ok) {
    toast("A comanda continua salva, mas não foi possível abrir agora.", "erro");
    return false;
  }
  var dados = await r.json();
  comandaState.selecionada = dados.comanda;
  comandaState.operacao = dados.operacao || comandaState.operacao;
  comandaState.destaqueId = dados.comanda.id;
  comandaState.falhaAbertura = null;
  renderComandasAbertas();
  renderComandaPainel();
  $("comandaPainelOverlay").classList.add("visivel");
  $("comandaPainel").classList.add("aberto");
  $("comandaPainel").setAttribute("tabindex", "-1");
  $("comandaPainel").focus();
  document.addEventListener("keydown", comandaPainelEsc);
  return true;
}

function fecharComandaPainel() {
  document.removeEventListener("keydown", comandaPainelEsc);
  $("comandaPainel").classList.remove("aberto");
  $("comandaPainelOverlay").classList.remove("visivel");
}

function comandaPainelEsc(e) {
  if (e.key === "Escape" && $("comandaPainel").classList.contains("aberto")) {
    e.preventDefault();
    fecharComandaPainel();
  }
}

function renderComandaPainel() {
  var c = comandaState.selecionada;
  if (!c) return;
  $("comandaPainelNome").textContent = "Comanda " + c.numero;
  var rastroComanda = typeof EquipeSessao !== "undefined" && typeof equipeLigada !== "undefined"
    ? EquipeSessao.textoRastro(EquipeSessao.rastroDoPedido(c), { ligada: equipeLigada }) : "";
  $("comandaPainelSub").textContent = "Aberta há " + comandaDuracao(c.criadoEm) + " · " + (c.cliente || "Sem identificação") +
    (rastroComanda ? " · " + rastroComanda : "");
  var itens = c.itens || [];
  var qtd = itens.reduce(function (s, i) { return s + (Number(i.qtd) || 1); }, 0);
  $("comandaItensQtd").textContent = qtd + (qtd === 1 ? " item" : " itens");
  $("comandaTotal").textContent = pdvMoney(c.total || 0);
  var lista = $("comandaItensLista");
  lista.innerHTML = itens.length ? "" : '<p class="sub comandas-estado">Nenhum item lançado.</p>';
  itens.forEach(function (item, idx) {
    var linha = document.createElement("div");
    linha.className = "comanda-item";
    linha.innerHTML =
      '<span class="comanda-item-qtd">' + (item.qtd || 1) + '×</span>' +
      '<span class="comanda-item-nome">' + pdvEsc(item.nome || "Item") + '</span>' +
      '<strong>' + pdvMoney(pdvPrecoLinha(item)) + '</strong>' +
      (comandaState.operacao.permissoes.cancelar ? '<button type="button" class="comanda-item-cancelar" aria-label="Cancelar item" title="Cancelar item">' + ICO_LIXEIRA + "</button>" : "");
    var cancelar = linha.querySelector(".comanda-item-cancelar");
    if (cancelar) cancelar.addEventListener("click", function () { cancelarItemComanda(idx, item.nome); });
    lista.appendChild(linha);
  });
  var op = comandaState.operacao || {};
  var permissoes = op.permissoes || {};
  var caixaOk = !!op.caixaAberto && !op.caixaVencido;
  // Caixa de outro dia: receber entra no caixa antigo (como a mesa), para ele poder
  // fechar; só o acréscimo espera o caixa novo.
  var podeReceber = caixaOk || !!op.caixaVencido;
  var avisoCaixa = $("comandaCaixaAviso");
  if (avisoCaixa) {
    avisoCaixa.hidden = caixaOk;
    var avisoTxt = avisoCaixa.querySelector("span");
    if (avisoTxt) {
      avisoTxt.textContent = op.caixaVencido
        ? "Há um caixa de outro dia aberto. Receba esta comanda para poder fechar o caixa. Para adicionar produtos, feche o caixa e abra um novo."
        : "Abra o caixa para adicionar produtos ou receber esta comanda.";
    }
  }
  $("btnComandaAdicionar").hidden = !permissoes.acrescentar;
  $("btnComandaAdicionar").disabled = !caixaOk;
  $("btnComandaReceber").hidden = !permissoes.receber;
  $("btnComandaReceber").disabled = !podeReceber;
  $("btnComandaPreConta").hidden = !permissoes.imprimir;
  $("btnComandaCancelar").hidden = !permissoes.cancelar;
}

function adicionarProdutosComanda() {
  var c = comandaState.selecionada;
  if (!c) return;
  fecharComandaPainel();
  // viaComanda: o acréscimo usa a rota de Comandas (pdv.operar + caixa), não a de
  // Pedidos (pedidos.editar), e ao terminar volta para o detalhe desta comanda.
  pedidoModoAtivar({ id: c.id, numero: c.numero, cliente: c.cliente, viaComanda: true });
}

async function imprimirPreContaComanda() {
  var c = comandaState.selecionada;
  if (!c) return;
  var r = await api("POST", "/api/comandas/" + c.id + "/imprimir-pre-conta");
  if (r && r.ok) toast("Pré-conta enviada para impressão.");
  else { var e = r ? await r.json().catch(function () { return {}; }) : {}; toast(e.erro || "Não foi possível imprimir a pré-conta.", "erro"); }
}

function receberComanda() {
  var c = comandaState.selecionada;
  if (!c) return;
  abrirPedReceber(c, async function () {
    fecharComandaPainel();
    await carregarComandasAbertas();
  });
}

async function cancelarComandaAberta() {
  var c = comandaState.selecionada;
  if (!c) return;
  var conf = await confirmarComOpcao("Cancelar comanda?", "A comanda sairá da lista de abertas e continuará no histórico de Pedidos.", "Devolver os itens ao estoque", "Cancelar comanda");
  if (!conf) return;
  var r = await api("POST", "/api/pedidos/" + c.id + "/cancelar", { devolver: conf.opcao });
  if (!r || !r.ok) { var e = r ? await r.json().catch(function () { return {}; }) : {}; toast(e.erro || "Não foi possível cancelar a comanda.", "erro"); return; }
  fecharComandaPainel();
  toast("Comanda cancelada.");
  await carregarComandasAbertas();
}

async function cancelarItemComanda(itemIdx, nome) {
  var c = comandaState.selecionada;
  if (!c) return;
  var conf = await confirmarComOpcao("Cancelar item?", "Remover \"" + (nome || "item") + "\" desta comanda.", "Devolver o item ao estoque", "Cancelar item");
  if (!conf) return;
  var r = await api("POST", "/api/pedidos/" + c.id + "/cancelar-item", { itemIdx: itemIdx, devolver: conf.opcao });
  if (!r || !r.ok) { var e = r ? await r.json().catch(function () { return {}; }) : {}; toast(e.erro || "Não foi possível cancelar o item.", "erro"); return; }
  var abriu = await abrirComandaPainel(c.id);
  if (!abriu) { fecharComandaPainel(); await carregarComandasAbertas(); }
}

function mostrarMesasFisicas(mostrar) {
  [$("btnConfigurarMesas"), $("mesasSecaoTitulo"), $("mesasResumo"), $("mesasGrade")].forEach(function (el) { if (el) el.hidden = !mostrar; });
  var controles = document.querySelector("#mesasConteudo .mesas-controles");
  if (controles) controles.hidden = !mostrar;
}

async function carregarMesas() {
  mesasInitListeners();
  $("mesasLock").hidden = true;
  $("mesasSemCaixa").hidden = true;
  $("mesasVencido").hidden = true;
  $("mesasErroRede").hidden = true;
  $("mesasConteudo").hidden = false;
  $("mesasGrade").innerHTML = '<p class="sub" style="text-align:center;padding:32px 0">Carregando…</p>';
  if ($("mesasSoFecharAviso")) $("mesasSoFecharAviso").hidden = true;
  mesaState.caixaVencido = false;

  try {
    // Comandas e mesas têm gates separados (D-08): quem só tem pdv.operar vê as
    // comandas abertas, sem ganhar a grade de mesas físicas.
    var comandasOk = await carregarComandasAbertas();
    if (comandaState.semPlano) { $("mesasConteudo").hidden = true; $("mesasLock").hidden = false; return; }
    var podeMesas = painelPode("mesas.operar");
    mostrarMesasFisicas(podeMesas);
    if (!podeMesas) {
      if (!comandasOk) { $("mesasConteudo").hidden = true; $("mesasErroRede").hidden = false; }
      return;
    }
    // Gate das mesas físicas: caixa fechado ou vencido bloqueia a mesa, não a comanda.
    const rCaixa = await api("GET", "/api/caixa");
    if (!rCaixa) return; // 401 já redirecionou
    if (rCaixa.status === 403) { $("mesasConteudo").hidden = true; $("mesasLock").hidden = false; return; }
    if (!rCaixa.ok) {
      mostrarMesasFisicas(false);
      $("mesasErroRede").hidden = false;
      $("mesasConteudo").hidden = !comandasOk;
      return;
    }
    const caixaData = await rCaixa.json();
    if (!caixaData.caixa) {
      mostrarMesasFisicas(false);
      $("mesasSemCaixa").hidden = false;
      return;
    }
    // Caixa do dia anterior aberto (vencido): modo "só fechar" — carrega as mesas para
    // fechar/receber as abertas (quebra o deadlock caixa↔mesa), mas bloqueia abrir/lançar.
    mesaState.caixaVencido = !!caixaData.caixa.vencido;
    if (mesaState.caixaVencido && $("mesasSoFecharAviso")) $("mesasSoFecharAviso").hidden = false;

    const rMesas = await api("GET", "/api/mesas");
    if (!rMesas || rMesas.status === 403) {
      mostrarMesasFisicas(false);
      $("mesasErroRede").hidden = false;
      $("mesasConteudo").hidden = !comandasOk;
      return;
    }
    if (!rMesas.ok) {
      mostrarMesasFisicas(false);
      $("mesasErroRede").hidden = false;
      $("mesasConteudo").hidden = !comandasOk;
      return;
    }
    const mesasData = await rMesas.json();
    mesaState.lista = mesasData.mesas || [];
    if (mesasData.alertaParadaMin != null) mesaState.alertaParadaMin = mesasData.alertaParadaMin;
    $("mesasConteudo").hidden = false;
    renderMesasGrade();
  } catch (e) {
    mostrarMesasFisicas(false);
    $("mesasConteudo").hidden = true;
    $("mesasErroRede").hidden = false;
  }
}

function renderMesasGrade() {
  const grade = $("mesasGrade");
  if (!grade) return;
  grade.style.setProperty("--mesa-sz", mesaState.tamanho + "px");
  const labelMap = { livre: "ABRIR", ocupada: "OCUPADA", pediu_conta: "CONTA", fechando: "FECHANDO" };
  grade.innerHTML = "";
  if (!mesaState.lista.length) {
    grade.innerHTML = '<p class="sub" style="text-align:center;padding:32px 0;grid-column:1/-1">Nenhuma mesa cadastrada. Clique em <strong>Configurar</strong> para adicionar.</p>';
    return;
  }
  mesaState.lista.forEach(function (m) {
    var btn = document.createElement("button");
    btn.type = "button";
    var parada = mesaParadaMin(m);
    btn.className = "mesa-card" + (m.status !== "livre" ? " s-" + m.status : "") + (parada != null ? " parada" : "") + (m.id === mesaState.selecionadaId ? " ativa" : "") + (mesaState.caixaVencido && m.status === "livre" ? " mesa-bloqueada" : "");
    btn.dataset.id = m.id;
    var infoHtml = "";
    if (mesaState.mostrarInfo && m.status !== "livre") {
      var tot = pdvMoney(m.totalConsumido || 0);
      var dur = m.abertaEm ? mesaDuracao(m.abertaEm) : "";
      infoHtml = '<span class="mesa-card-info">' + tot + (dur ? "<br>" + dur : "") + "</span>";
    }
    var alertaHtml = parada != null
      ? '<span class="mesa-card-alerta" title="Parada há ' + parada + ' min sem novo pedido"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span>'
      : "";
    btn.innerHTML =
      alertaHtml +
      '<span class="mesa-card-status">' + (labelMap[m.status] || m.status.toUpperCase()) + "</span>" +
      '<span class="mesa-card-num">' + pdvEsc(m.nome) + "</span>" +
      infoHtml;
    btn.addEventListener("click", function () { mesaSelecionarCard(m.id); });
    grade.appendChild(btn);
  });
  renderMesasResumo();
}

// Minutos que a mesa está "parada" (ocupada, sem novo pedido além do limiar).
// Retorna null quando não está parada / alerta desligado (limiar 0). Só vale para
// mesa ocupada — pediu_conta/fechando já estão em outro fluxo.
function mesaParadaMin(m) {
  var lim = Number(mesaState.alertaParadaMin) || 0;
  if (lim <= 0 || !m || m.status !== "ocupada" || !m.ultimoPedidoEm) return null;
  var mins = Math.floor((Date.now() - new Date(m.ultimoPedidoEm).getTime()) / 60000);
  return mins >= lim ? mins : null;
}

// Barra de resumo/legenda acima da grade: contagem por status + total em aberto.
// Os pontos coloridos são a própria legenda das cores dos cards (fonte única).
function renderMesasResumo() {
  var box = $("mesasResumo");
  if (!box) return;
  var lista = mesaState.lista || [];
  if (!lista.length) { box.hidden = true; return; }
  var livres = 0, ocupadas = 0, conta = 0, paradas = 0, aberto = 0;
  lista.forEach(function (m) {
    if (m.status === "livre") livres++;
    else {
      aberto += Number(m.totalConsumido) || 0;
      if (m.status === "ocupada") ocupadas++;
      else conta++; // pediu_conta / fechando
      if (mesaParadaMin(m) != null) paradas++;
    }
  });
  var item = function (cls, n, rot) {
    return '<span class="mesa-resumo-item"><span class="mesa-resumo-dot ' + cls + '"></span><strong>' + n + "</strong> " + rot + "</span>";
  };
  box.innerHTML =
    item("d-livre", livres, livres === 1 ? "Livre" : "Livres") +
    item("d-ocupada", ocupadas, "Ocupada" + (ocupadas === 1 ? "" : "s")) +
    item("d-pediu_conta", conta, "Pediu conta") +
    (paradas > 0 ? item("d-parada", paradas, paradas === 1 ? "Parada" : "Paradas") : "") +
    '<span class="mesa-resumo-total">Em aberto: <strong>' + pdvMoney(aberto) + "</strong></span>";
  box.hidden = false;
}

function mesaDuracao(iso) {
  var mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return mins + "min";
  var h = Math.floor(mins / 60), m2 = mins % 60;
  return h + "h" + (m2 ? String(m2).padStart(2, "0") : "");
}

function mesaFmtHora(iso) {
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  } catch (_) { return ""; }
}

// Texto do "valor por pessoa": usa o rateio igualitário do servidor (`porPessoa`,
// que fecha no total); mostra a faixa quando sobra 1 centavo. Fallback total÷pessoas.
function mesaPorPessoaTxt(pp, total, pes) {
  if (pp && pp.min != null) return pp.min === pp.max ? pdvMoney(pp.max) : pdvMoney(pp.min) + " a " + pdvMoney(pp.max);
  return pdvMoney(Math.round(((Number(total) || 0) / Math.max(1, pes)) * 100) / 100);
}

async function mesaSelecionarCard(id) {
  // Modo "só fechar" (caixa vencido): não deixa ABRIR mesa livre; só fechar as abertas.
  if (mesaState.caixaVencido) {
    var mSel = (mesaState.lista || []).find(function (x) { return x.id === id; });
    if (mSel && mSel.status === "livre") { toast("Feche o caixa do dia anterior para abrir novas mesas.", "erro"); return; }
  }
  mesaState.selecionadaId = id;
  renderMesasGrade();
  var r = await api("GET", "/api/mesas/" + id);
  if (!r.ok) { toast("Erro ao carregar mesa.", "erro"); return; }
  mesaState.detalhe = await r.json();
  mesaState.modo = "itens";
  mesaState.cart = [];
  abrirMesaPainel();
}

function abrirMesaPainel() {
  var d = mesaState.detalhe;
  if (!d) return;
  $("mesaPainelNome").textContent = "Mesa " + d.nome;
  $("mesaPainelSub").textContent = (d.status !== "livre" && d.abertaEm) ? "Aberta às " + mesaFmtHora(d.abertaEm) : "Livre";
  var badge = $("mesaPainelBadge");
  badge.className = "mesa-status-badge s-" + d.status;
  var badgeLabel = { livre: "LIVRE", ocupada: "OCUPADA", pediu_conta: "PEDIU CONTA", fechando: "FECHANDO" };
  badge.textContent = badgeLabel[d.status] || d.status.toUpperCase();
  $("mesasPainelOverlay").classList.add("visivel");
  $("mesasPainel").classList.add("aberto");
  // Modo "só fechar" (caixa vencido): esconde a aba Lançar (não lança itens novos).
  var lancarBtn = $("mesaAbaLancarBtn");
  if (lancarBtn) lancarBtn.hidden = mesaState.caixaVencido;
  if (mesaState.caixaVencido && mesaState.modo === "lancar") mesaState.modo = "itens";
  mesaMudarAba(mesaState.modo || "itens");
  renderMesaAcoes();
  renderMesaTotais();
  // Foco entra no drawer (a11y: não fica preso atrás do overlay) e o Esc fecha,
  // igual aos demais modais. Sem isso o Esc não fechava e o foco ficava solto.
  var _painel = $("mesasPainel");
  _painel.setAttribute("tabindex", "-1");
  _painel.focus();
  document.addEventListener("keydown", mesaPainelEsc);
}

// Esc fecha o drawer da mesa — mas se um modal do PDV (aba Lançar) estiver aberto
// por cima, deixa o Esc dele fechar primeiro (não fecha o drawer junto).
function mesaPainelEsc(e) {
  if (e.key !== "Escape") return;
  if (!$("mesasPainel").classList.contains("aberto")) return;
  if (!$("pdvItemOverlay").hidden || !$("pdvPrazoOverlay").hidden ||
      !$("pdvEntregaOverlay").hidden || !$("pdvDescOverlay").hidden) return;
  e.preventDefault();
  fecharMesaPainel();
}

function fecharMesaPainel() {
  document.removeEventListener("keydown", mesaPainelEsc);
  mesaState.selecionadaId = null;
  $("mesasPainel").classList.remove("aberto");
  $("mesasPainelOverlay").classList.remove("visivel");
  renderMesasGrade();
}

function mesaMudarAba(aba) {
  mesaState.modo = aba;
  document.querySelectorAll(".mesa-aba-btn").forEach(function (b) {
    b.classList.toggle("ativo", b.dataset.mesaAba === aba);
  });
  $("mesaAbaItens").hidden = aba !== "itens";
  $("mesaAbaLancar").hidden = true;
  if (aba === "itens") renderMesaItens();
  if (aba === "lancar") ativarMesaModoPdv();
}

function renderMesaItens() {
  var d = mesaState.detalhe;
  var lista = $("mesaItensLista");
  var peds = (d && d.pedidos || []).filter(function (p) { return p.status !== "cancelado"; });
  var todos = [];
  peds.forEach(function (p) {
    (p.itens || []).forEach(function (item, idx) {
      todos.push({ item: item, pedidoId: p.id, idx: idx });
    });
  });
  if (!todos.length) {
    lista.innerHTML = '<p class="sub" style="text-align:center;padding:32px 0">Nenhum item lançado ainda. Os pedidos que você lançar na mesa aparecem aqui.</p>';
    return;
  }
  var canDel = d && d.status !== "fechando";
  var html = "";
  todos.forEach(function (entry) {
    var item = entry.item;
    // Preço da linha soma opcionais E variações (a variação carrega o preço; o pai fica com 0).
    var preco = pdvMoney(pdvPrecoLinha(item));
    var det = (item.variacoes || []).map(function (v) { return (v.qtd > 1 ? v.qtd + "x " : "") + (v.nome || ""); }).join(", ");
    var delBtn = canDel
      ? '<button class="mesa-item-del" data-pedido-id="' + entry.pedidoId + '" data-item-idx="' + entry.idx + '" data-nome-item="' + pdvEsc(item.nome || "") + '" title="Cancelar item" aria-label="Cancelar item">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>' +
        '</button>'
      : '';
    html +=
      '<div class="mesa-rodada-item">' +
      '<span class="mesa-rodada-item-esq"><span class="mesa-rodada-item-qtd">' + (item.qtd || 1) + "x </span>" +
      '<span class="mesa-rodada-item-nome">' + pdvEsc(item.nome || "") + (det ? ' <small class="mesa-rodada-item-det">(' + pdvEsc(det) + ")</small>" : "") + "</span></span>" +
      '<span class="mesa-rodada-item-preco">' + preco + "</span>" +
      delBtn +
      "</div>";
  });
  lista.innerHTML = html;
  lista.querySelectorAll(".mesa-item-del").forEach(function (btn) {
    btn.addEventListener("click", function () {
      mesaCancelarItem(Number(btn.dataset.pedidoId), Number(btn.dataset.itemIdx), btn.dataset.nomeItem);
    });
  });
}

async function mesaCancelarItem(pedidoId, itemIdx, nomeItem) {
  var conf = await confirmarComOpcao(
    "Cancelar item?",
    "Remover \"" + (nomeItem || "item") + "\" da conta da mesa. Esta ação não pode ser desfeita.",
    "Devolver os itens ao estoque",
    "Cancelar item"
  );
  if (!conf) return;
  var d = mesaState.detalhe;
  if (!d) return;
  var r = await api("POST", "/api/mesas/" + d.id + "/cancelar-item", { pedidoId: pedidoId, itemIdx: itemIdx, devolver: conf.opcao });
  if (!r || !r.ok) {
    var e = await (r && r.json().catch(function () { return {}; })) || {};
    toast(e.erro || "Erro ao cancelar o item.", "erro");
    return;
  }
  mesaState.detalhe = await r.json();
  renderMesaItens();
  renderMesaTotais();
}

function renderMesaTotais() {
  var d = mesaState.detalhe;
  var el = $("mesaTotais");
  if (!d || d.status === "livre") { el.innerHTML = ""; return; }
  var resumo = d.resumo || {};
  var recebido = d.recebido || 0;
  var falta = d.falta || 0;
  var pes = Number(d.pessoas) || 1;
  var editIco = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  var html = "";
  html += '<div class="mesa-tot-linha mesa-tot-pessoas"><span>Pessoas</span><span>' + pes + ' <button type="button" class="mesa-pessoas-edit" id="mesaPessoasEdit" aria-label="Editar nº de pessoas">' + editIco + "</button></span></div>";
  html += '<div class="mesa-tot-linha"><span>Subtotal</span><span>' + pdvMoney(resumo.subtotal || 0) + "</span></div>";
  if ((resumo.taxaServico || 0) > 0) {
    html += '<div class="mesa-tot-linha"><span>Taxa serviço (' + (d.taxaServico || 0) + '%)</span><span>' + pdvMoney(resumo.taxaServico) + "</span></div>";
  }
  html += '<div class="mesa-tot-linha total"><span>TOTAL</span><span>' + pdvMoney(resumo.total || 0) + "</span></div>";
  if (pes > 1) {
    html += '<div class="mesa-tot-linha mesa-tot-porpessoa"><span>Por pessoa (' + pes + ')</span><span>' + mesaPorPessoaTxt(d.porPessoa, resumo.total, pes) + "</span></div>";
  }
  if (recebido > 0) {
    html += '<div class="mesa-tot-linha recebido"><span>Recebido</span><span>' + pdvMoney(recebido) + "</span></div>";
    html += '<div class="mesa-tot-linha falta"><span>Falta</span><span>' + pdvMoney(falta) + "</span></div>";
  }
  el.innerHTML = html;
  var edit = $("mesaPessoasEdit");
  if (edit) edit.addEventListener("click", function () { abrirModalPessoas("editar"); });
}

function renderMesaAcoes() {
  var d = mesaState.detalhe;
  if (!d) return;
  var row = $("mesaAcoesRow");
  var imprimir = $("btnMesaImprimirConta");
  var parcial = $("btnMesaReceberParcial");
  var fechar = $("btnMesaFecharConta");
  row.innerHTML = "";
  if (d.status === "livre") {
    var btnAbrir = document.createElement("button");
    btnAbrir.type = "button";
    btnAbrir.className = "primario";
    btnAbrir.textContent = "Abrir Mesa";
    btnAbrir.addEventListener("click", mesaAbrir);
    row.appendChild(btnAbrir);
    imprimir.hidden = true; parcial.hidden = true; fechar.hidden = true;
  } else {
    imprimir.hidden = false; parcial.hidden = false; fechar.hidden = false;
    if (d.status === "ocupada") {
      var btnSol = document.createElement("button");
      btnSol.type = "button"; btnSol.className = "secundario";
      btnSol.textContent = "Solicitar Conta";
      btnSol.addEventListener("click", mesaSolicitarConta);
      var btnTransf = document.createElement("button");
      btnTransf.type = "button"; btnTransf.className = "secundario";
      btnTransf.textContent = "Transferir";
      btnTransf.addEventListener("click", abrirMesaTransferir);
      var btnCan = document.createElement("button");
      btnCan.type = "button"; btnCan.className = "secundario";
      btnCan.style.color = "var(--error)"; btnCan.style.borderColor = "var(--error)";
      btnCan.textContent = "Cancelar";
      btnCan.addEventListener("click", mesaCancelar);
      row.appendChild(btnSol); row.appendChild(btnTransf); row.appendChild(btnCan);
    } else if (d.status === "pediu_conta" || d.status === "fechando") {
      var btnRe = document.createElement("button");
      btnRe.type = "button"; btnRe.className = "secundario";
      btnRe.textContent = "Reabrir";
      btnRe.addEventListener("click", mesaReabrir);
      row.appendChild(btnRe);
    }
  }
}

function mesaAbrir() {
  var d = mesaState.detalhe;
  if (!d) return;
  abrirModalPessoas("abrir"); // pergunta o nº de pessoas antes de abrir (opcional)
}

async function mesaConfirmarAbrir(pessoas) {
  var d = mesaState.detalhe;
  if (!d) return;
  var r = await api("POST", "/api/mesas/" + d.id + "/abrir", { pessoas: pessoas });
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Erro ao abrir mesa.", "erro"); return; }
  var m = await r.json();
  mesaState.detalhe = Object.assign({}, mesaState.detalhe, m, { pedidos: [], resumo: { subtotal: 0, taxaServico: 0, total: 0 }, recebido: 0, falta: 0 });
  await mesaAtualizarLista();
  abrirMesaPainel();
}

/* ---- Nº de pessoas (modal ao abrir / editar) ---- */
var mesaPessoasVal = 1;
var mesaPessoasModo = "abrir";

function abrirModalPessoas(modo) {
  var d = mesaState.detalhe;
  if (!d) return;
  mesaPessoasModo = modo;
  mesaPessoasVal = modo === "editar" ? (Number(d.pessoas) || 1) : 1;
  var X = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var titulo = modo === "editar" ? "Nº de pessoas — Mesa " + pdvEsc(d.nome) : "Abrir Mesa " + pdvEsc(d.nome);
  var rodape = modo === "editar"
    ? '<button type="button" class="secundario" id="mesaPessoasCancelar">Cancelar</button><button type="button" class="primario" id="mesaPessoasConfirmar">Salvar pessoas</button>'
    : '<button type="button" class="secundario" id="mesaPessoasPular">Abrir sem informar</button><button type="button" class="primario" id="mesaPessoasConfirmar">Abrir mesa</button>';
  $("mesasPessoasCaixa").innerHTML =
    '<button type="button" class="pdv-modal-x" id="mesaPessoasFechar" aria-label="Fechar">' + X + "</button>" +
    '<h3 class="pdv-modal-titulo">' + titulo + "</h3>" +
    '<div class="pdv-modal-corpo">' +
      '<p class="sub" style="margin:0 0 16px">Quantas pessoas nesta mesa? Usado para o <strong>valor por pessoa</strong> na conta.</p>' +
      '<div class="mesa-pessoas-stepper">' +
        '<button type="button" id="mesaPessoasMenos" aria-label="Menos uma pessoa">−</button>' +
        '<span id="mesaPessoasNum">' + mesaPessoasVal + "</span>" +
        '<button type="button" id="mesaPessoasMais" aria-label="Mais uma pessoa">+</button>' +
      "</div>" +
    "</div>" +
    '<div class="pdv-modal-rodape">' + rodape + "</div>";
  $("mesasPessoasOverlay").hidden = false;
  var setNum = function (v) {
    mesaPessoasVal = Math.max(1, Math.min(99, v));
    $("mesaPessoasNum").textContent = mesaPessoasVal;
  };
  $("mesaPessoasMenos").addEventListener("click", function () { setNum(mesaPessoasVal - 1); });
  $("mesaPessoasMais").addEventListener("click", function () { setNum(mesaPessoasVal + 1); });
  $("mesaPessoasFechar").addEventListener("click", fecharModalPessoas);
  $("mesasPessoasBg").addEventListener("click", fecharModalPessoas);
  if ($("mesaPessoasCancelar")) $("mesaPessoasCancelar").addEventListener("click", fecharModalPessoas);
  if ($("mesaPessoasPular")) $("mesaPessoasPular").addEventListener("click", function () { fecharModalPessoas(); mesaConfirmarAbrir(1); });
  $("mesaPessoasConfirmar").addEventListener("click", mesaPessoasConfirmar);
}
function fecharModalPessoas() { $("mesasPessoasOverlay").hidden = true; }

async function mesaPessoasConfirmar() {
  var d = mesaState.detalhe;
  if (!d) return;
  if (mesaPessoasModo === "editar") {
    var r = await api("POST", "/api/mesas/" + d.id + "/pessoas", { pessoas: mesaPessoasVal });
    if (!r || !r.ok) { var e = (r && await r.json().catch(function () { return {}; })) || {}; toast(e.erro || "Erro ao salvar.", "erro"); return; }
    var m = await r.json();
    mesaState.detalhe = Object.assign({}, mesaState.detalhe, { pessoas: m.pessoas });
    fecharModalPessoas();
    renderMesaTotais();
    toast("Nº de pessoas atualizado.");
  } else {
    fecharModalPessoas();
    mesaConfirmarAbrir(mesaPessoasVal);
  }
}

async function mesaSolicitarConta() {
  var d = mesaState.detalhe;
  if (!d) return;
  var r = await api("POST", "/api/mesas/" + d.id + "/solicitar-conta");
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Não foi possível pedir a conta. Tente de novo.", "erro"); return; }
  await mesaRecarregarDetalhe(d.id);
}

async function mesaReabrir() {
  var d = mesaState.detalhe;
  if (!d) return;
  var r = await api("POST", "/api/mesas/" + d.id + "/reabrir");
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Não foi possível reabrir a mesa. Tente de novo.", "erro"); return; }
  await mesaRecarregarDetalhe(d.id);
  toast("Mesa reaberta.");
}

async function mesaCancelar() {
  var d = mesaState.detalhe;
  if (!d) return;
  var total = (d.resumo && d.resumo.total) || 0;
  var motivo = "";
  var devolver = true;
  if (total > 0) {
    // Reforço anti-fraude: mesa COM consumo exige MOTIVO (fica na auditoria) e mostra o valor.
    // É justo o caso em que HÁ itens lançados (estoque baixado) — a caixinha de devolução
    // precisa estar aqui tanto quanto no ramo sem consumo.
    var r0 = await modalCaixa({
      titulo: "Cancelar mesa " + d.nome + "?",
      info: "Esta mesa tem " + pdvMoney(total) + " em consumo. Cancelar marca os pedidos como cancelados e libera a mesa SEM receber. Informe o motivo (fica registrado).",
      campos: [
        { id: "mesaCancelMotivo", label: "Motivo do cancelamento", tipo: "texto", placeholder: "Ex.: cliente desistiu, mesa aberta por engano" },
        { id: "mesaCancelDevolver", label: "Devolver os itens ao estoque", tipo: "checkbox" },
      ],
      txtConfirmar: "Cancelar mesa",
    });
    if (!r0) return;
    motivo = (r0.mesaCancelMotivo || "").trim();
    if (!motivo) { toast("Informe o motivo para cancelar uma mesa com consumo.", "erro"); return; }
    devolver = r0.mesaCancelDevolver;
  } else {
    var conf = await confirmarComOpcao(
      "Cancelar mesa " + d.nome + "?",
      "A mesa será liberada.",
      "Devolver os itens ao estoque",
      "Cancelar mesa",
      "Voltar"
    );
    if (!conf) return;
    devolver = conf.opcao;
  }
  var r = await api("POST", "/api/mesas/" + d.id + "/cancelar", { motivo: motivo, devolver: devolver });
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Não foi possível cancelar a mesa. Tente de novo.", "erro"); return; }
  toast("Mesa " + d.nome + " cancelada.");
  fecharMesaPainel();
  await mesaAtualizarLista();
}

async function mesaRecarregarDetalhe(id) {
  var r = await api("GET", "/api/mesas/" + id);
  if (!r.ok) return;
  mesaState.detalhe = await r.json();
  abrirMesaPainel();
  await mesaAtualizarLista();
}

/* ---- Transferir / Juntar comanda ---- */
function abrirMesaTransferir() {
  var d = mesaState.detalhe;
  if (!d) return;
  // Destinos: demais mesas livres ou ocupadas (destino ocupado = juntar comandas).
  var destinos = (mesaState.lista || []).filter(function (m) {
    return m.id !== d.id && (m.status === "livre" || m.status === "ocupada");
  });
  if (!destinos.length) { toast("Nenhuma mesa disponível para transferir.", "erro"); return; }
  var X = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var opcoes = destinos.map(function (m) {
    var rotulo = m.status === "ocupada"
      ? pdvEsc(m.nome) + " (ocupada · " + pdvMoney(m.totalConsumido || 0) + ")"
      : pdvEsc(m.nome) + " (livre)";
    return '<option value="' + m.id + '">Mesa ' + rotulo + "</option>";
  }).join("");
  $("mesasTransferirCaixa").innerHTML =
    '<button type="button" class="pdv-modal-x" id="mesaTransfFechar" aria-label="Fechar">' + X + "</button>" +
    '<h3 class="pdv-modal-titulo">Transferir Mesa ' + pdvEsc(d.nome) + "</h3>" +
    '<div class="pdv-modal-corpo">' +
      '<p class="sub" style="margin:0 0 14px">Move toda a comanda (' + pdvMoney((d.resumo && d.resumo.total) || 0) + ') para outra mesa.</p>' +
      '<label class="pdv-campo"><span>Mesa de destino</span><select id="mesaTransfDestino">' + opcoes + "</select></label>" +
      '<div class="mesa-transf-aviso" id="mesaTransfAviso" hidden></div>' +
    "</div>" +
    '<div class="pdv-modal-rodape">' +
      '<button type="button" class="secundario" id="mesaTransfCancelar">Cancelar</button>' +
      '<button type="button" class="primario" id="mesaTransfConfirmar">Transferir</button>' +
    "</div>";
  $("mesasTransferirOverlay").hidden = false;
  $("mesaTransfFechar").addEventListener("click", fecharMesaTransferir);
  $("mesaTransfCancelar").addEventListener("click", fecharMesaTransferir);
  $("mesasTransferirBg").addEventListener("click", fecharMesaTransferir);
  $("mesaTransfDestino").addEventListener("change", mesaTransfAtualizarAviso);
  $("mesaTransfConfirmar").addEventListener("click", mesaConfirmarTransferir);
  mesaTransfAtualizarAviso();
}
function fecharMesaTransferir() { $("mesasTransferirOverlay").hidden = true; }

// Reflete a intenção conforme o destino: destino OCUPADO = juntar contas (aviso +
// botão "Juntar contas"); destino LIVRE = transferência simples.
function mesaTransfAtualizarAviso() {
  var destinoId = Number(($("mesaTransfDestino") || {}).value);
  var destino = (mesaState.lista || []).find(function (m) { return m.id === destinoId; });
  var juntar = destino && destino.status !== "livre";
  var aviso = $("mesaTransfAviso");
  var btn = $("mesaTransfConfirmar");
  if (juntar) {
    aviso.innerHTML = '<strong>Juntar as contas.</strong> A Mesa ' + pdvEsc(destino.nome) + ' já está ocupada. As duas viram <strong>uma conta só</strong> (um serviço, um pagamento). Para pagar separado, mantenha as mesas abertas (cancele aqui).';
    aviso.hidden = false;
    if (btn) btn.textContent = "Juntar contas";
  } else {
    aviso.hidden = true;
    if (btn) btn.textContent = "Transferir";
  }
}

async function mesaConfirmarTransferir() {
  var d = mesaState.detalhe;
  if (!d) return;
  var destinoId = Number(($("mesaTransfDestino") || {}).value);
  if (!destinoId) { toast("Escolha a mesa de destino.", "erro"); return; }
  var destino = (mesaState.lista || []).find(function (m) { return m.id === destinoId; });
  var juntar = destino && destino.status !== "livre";
  var btn = $("mesaTransfConfirmar"); btn.disabled = true;
  var r = await api("POST", "/api/mesas/" + d.id + "/transferir/" + destinoId, {});
  if (!r || !r.ok) { btn.disabled = false; var e = (r && await r.json().catch(function () { return {}; })) || {}; toast(e.erro || "Não foi possível transferir a mesa. Tente de novo.", "erro"); return; }
  fecharMesaTransferir();
  fecharMesaPainel();
  toast(juntar
    ? "Comanda da Mesa " + d.nome + " juntada à Mesa " + (destino ? destino.nome : "") + "."
    : "Mesa " + d.nome + " transferida para " + (destino ? destino.nome : "") + ".");
  await mesaAtualizarLista();
}

async function mesaAtualizarLista() {
  var r = await api("GET", "/api/mesas");
  if (!r.ok) return;
  var data = await r.json();
  mesaState.lista = data.mesas || [];
  if (data.alertaParadaMin != null) mesaState.alertaParadaMin = data.alertaParadaMin;
  renderMesasGrade();
}

/* ---- Modo PDV para mesa ---- */

// A tela do PDV é reusada para lançar na mesa, então o cabeçalho tem que trocar
// junto com a tarja. Textos aqui e não no HTML porque o HTML é o estado de balcão,
// que é para onde a tela volta ao sair do modo.
function pdvTituloModoMesa(ligado) {
  var h = $("pdvTitulo");
  var s = $("pdvSubtitulo");
  if (h) h.textContent = ligado ? "Lançar na mesa" : "Venda no balcão";
  if (s) {
    s.textContent = ligado
      ? "Monte a rodada e envie para a conta. A cobrança fica para o fechamento da mesa."
      : "Monte o pedido, cobre e a venda entra no caixa.";
  }
}

function ativarMesaModoPdv() {
  var d = mesaState.detalhe;
  if (!d || d.status === "livre") { toast("Abra a mesa antes de lançar.", "aviso"); mesaMudarAba("itens"); return; }
  if (d.status === "pediu_conta" || d.status === "fechando") { toast("Mesa em fechamento. Reabra para lançar.", "aviso"); mesaMudarAba("itens"); return; }
  mesaModoId = d.id;
  mesaModoNome = d.nome;
  // Banner no topo do PDV
  if (!$("pdvMesaBanner")) {
    var abaPdv = $("aba-pdv");
    var banner = document.createElement("div");
    banner.id = "pdvMesaBanner";
    banner.className = "pdv-mesa-banner";
    banner.innerHTML =
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>' +
      '<span>Lançando para <strong>Mesa ' + pdvEsc(mesaModoNome) + '</strong></span>' +
      '<button type="button" class="secundario mini" id="pdvMesaCancelar">Cancelar</button>';
    if (abaPdv) abaPdv.insertBefore(banner, abaPdv.firstChild);
    var cancelBtn = $("pdvMesaCancelar");
    if (cancelBtn) cancelBtn.addEventListener("click", desativarMesaModoPdv);
  }
  var cobrar = $("pdvCobrar");
  if (cobrar) cobrar.textContent = "Enviar para Mesa";
  pdvOcultarTipoVenda();
  // O cabeçalho é do balcão e prometia "cobre e a venda entra no caixa", que é
  // justamente o que NÃO acontece aqui: a rodada vai para a conta e só é cobrada
  // no fechamento da mesa.
  pdvTituloModoMesa(true);
  pdvCart = []; pdvDesconto = null; renderPdvCarrinho();
  pdvLimparBusca(); // contexto novo: não herda o filtro da venda anterior do PDV
  fecharMesaPainel();
  var pdvBtn = document.querySelector("nav button[data-aba='pdv']");
  if (pdvBtn) pdvBtn.click();
}

function desativarMesaModoPdv(voltarParaMesa) {
  var idMesa = mesaModoId;
  mesaModoId = null;
  mesaModoNome = "";
  pdvCart = []; pdvDesconto = null;
  pdvLimparBusca(); // sai do modo mesa: PDV volta com a grade limpa
  var banner = $("pdvMesaBanner");
  if (banner) banner.remove();
  var cobrar = $("pdvCobrar");
  if (cobrar) cobrar.textContent = "Registrar venda";
  pdvMostrarTipoVenda();
  pdvTituloModoMesa(false);
  renderPdvCarrinho();
  if (voltarParaMesa !== false && idMesa) {
    var mesaNavBtn = document.querySelector("nav button[data-aba='mesas']");
    if (mesaNavBtn) mesaNavBtn.click();
    setTimeout(function () { mesaSelecionarCard(idMesa); }, 200);
  }
}

async function mesaLancarDoPdv() {
  if (!pdvCart.length) { toast("Carrinho vazio.", "aviso"); return; }
  var btn = $("pdvCobrar");
  if (btn) btn.disabled = true;
  try {
    var itens = pdvCart.map(function (l) {
      return {
        id: l.id, qtd: l.qtd,
        composicao: l.composicao || [],
        opcionais: (l.opcionais || []).map(function (o) { return { nome: o.nome, qtd: o.qtd }; }),
        grupos: l.grupos || [],
        variacoes: (l.variacoes || []).map(function (v) { return { id: v.id, qtd: v.qtd }; }),
        observacao: l.observacao || ""
      };
    });
    var r = await api("POST", "/api/mesas/" + mesaModoId + "/pedido", { itens: itens });
    if (!r.ok) {
      var e = await r.json().catch(function () { return {}; });
      toast(e.erro || "Erro ao lançar na mesa.", "erro");
      return;
    }
    toast("Itens lançados na mesa!");
    // A comanda da cozinha da rodada é enfileirada no servidor e impressa pelo agente.
    var idMesa = mesaModoId;
    desativarMesaModoPdv(false);
    var mesaNavBtn = document.querySelector("nav button[data-aba='mesas']");
    if (mesaNavBtn) mesaNavBtn.click();
    setTimeout(function () { mesaSelecionarCard(idMesa); }, 200);
  } catch (err) {
    toast("Erro ao lançar na mesa.", "erro");
  } finally {
    if (btn) btn.disabled = false;
  }
}

/* ---- Aba Lançar (legado — mantido para não quebrar referências) ---- */
function mesaCarregarGrade() {
  var cats = $("mesaCats");
  var grade = $("mesaGrid");
  if (!cats || !grade) return;
  cats.innerHTML = "";
  grade.innerHTML = "";
  mesasPdvCatAtual = mesasPdvCatAtual || "";
  mesaRenderGrade(mesasPdvCatAtual);
  $("mesaBusca").value = "";
}

function mesaRenderGrade(cat) {
  mesasPdvCatAtual = cat || "";
  var grade = $("mesaGrid");
  var cats = $("mesaCats");
  var busca = (($("mesaBusca") || {}).value || "").trim().toLowerCase();
  var cardapio = cardapioAtual || { categorias: [] };
  // render cat pills
  cats.innerHTML = "";
  var catNomes = cardapio.categorias.map(function (c) { return c.nome; }).filter(function (n, i, a) { return a.indexOf(n) === i; });
  catNomes.forEach(function (cn) {
    var b = document.createElement("button");
    b.type = "button"; b.role = "tab";
    b.className = "pdv-cat" + (cn === mesasPdvCatAtual ? " ativo" : "");
    b.textContent = cn;
    b.addEventListener("click", function () { mesasPdvCatAtual = cn; mesaRenderGrade(cn); });
    cats.appendChild(b);
  });
  // render items
  grade.innerHTML = "";
  var itens = cardapio.categorias.reduce(function (acc, c) {
    (c.itens || []).forEach(function (i) { acc.push(Object.assign({}, i, { _cat: c.nome })); });
    return acc;
  }, []);
  if (busca) {
    itens = itens.filter(function (i) { return (i.nome || "").toLowerCase().indexOf(busca) !== -1; });
  } else if (mesasPdvCatAtual) {
    itens = itens.filter(function (i) { return i._cat === mesasPdvCatAtual; });
  }
  itens.forEach(function (item) {
    if (!item.disponivel) return;
    var tile = document.createElement("button");
    tile.type = "button";
    tile.className = "pdv-tile";
    tile.innerHTML = '<div class="pdv-tile-corpo"><span class="pdv-tile-nome">' + pdvEsc(item.nome) + "</span>" +
      '<span class="pdv-tile-preco">' + pdvMoney(item.preco) + "</span></div>";
    tile.addEventListener("click", function () { mesaAdicionarItem(item); });
    grade.appendChild(tile);
  });
}

function mesaAdicionarItem(item) {
  var d = mesaState.detalhe;
  if (!d || d.status === "livre") { toast("Abra a mesa antes de lançar.", "erro"); return; }
  if (d.status === "pediu_conta" || d.status === "fechando") { toast("Mesa em fechamento. Reabra para lançar.", "erro"); return; }
  var idx = mesaState.cart.findIndex(function (c) { return c.id === item.id; });
  if (idx >= 0) {
    mesaState.cart[idx].qtd++;
  } else {
    mesaState.cart.push(Object.assign({}, item, { qtd: 1, opcionais: [], variacoes: [] }));
  }
  renderMesaCart();
}

function renderMesaCart() {
  var cart = mesaState.cart;
  var el = $("mesaCarrinho");
  var itensEl = $("mesaCartItens");
  if (!el) return;
  el.hidden = cart.length === 0;
  if (!cart.length) return;
  itensEl.innerHTML = cart.map(function (c, i) {
    return '<div class="mesa-cart-linha">' +
      '<span class="mesa-cart-linha-nome">' + c.qtd + "x " + pdvEsc(c.nome) + "</span>" +
      '<span class="mesa-cart-linha-preco">' + pdvMoney(c.preco * c.qtd) + "</span>" +
      '<button type="button" class="mesa-cart-rm" data-idx="' + i + '" aria-label="Remover">' + ICO_LIXEIRA + '</button>' +
      "</div>";
  }).join("");
  itensEl.querySelectorAll(".mesa-cart-rm").forEach(function (b) {
    b.addEventListener("click", function () {
      mesaState.cart.splice(Number(b.dataset.idx), 1);
      renderMesaCart();
    });
  });
}

async function mesaLancarRodada() {
  var d = mesaState.detalhe;
  if (!d || !mesaState.cart.length) return;
  var obs = (($("mesaObs") || {}).value || "").trim();
  var btn = $("mesaLancarRodada");
  btn.disabled = true; btn.textContent = "Lançando…";
  var r = await api("POST", "/api/mesas/" + d.id + "/pedido", {
    itens: mesaState.cart.map(function (c) {
      return { id: c.id, nome: c.nome, preco: c.preco, qtd: c.qtd, opcionais: c.opcionais || [], variacoes: c.variacoes || [] };
    }),
    observacao: obs,
  });
  btn.disabled = false; btn.textContent = "Lançar Rodada";
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Erro ao lançar rodada.", "erro"); return; }
  toast("Rodada lançada!");
  mesaState.cart = [];
  if ($("mesaObs")) $("mesaObs").value = "";
  renderMesaCart();
  await mesaRecarregarDetalhe(d.id);
  mesaMudarAba("itens");
}

/* ---- Configurar Mesas ---- */
function abrirConfigurarMesas() {
  mesaState.cfgPendentes = [];
  if ($("mesasTaxaCfg")) $("mesasTaxaCfg").value = "";
  if ($("mesasAlertaCfg")) $("mesasAlertaCfg").value = mesaState.alertaParadaMin != null ? mesaState.alertaParadaMin : "";
  if ($("mesasAddInput")) $("mesasAddInput").value = "";
  renderMesasConfigLista();
  $("mesasConfigOverlay").hidden = false;
}

function fecharConfigurarMesas() {
  $("mesasConfigOverlay").hidden = true;
}

function mesasAdicionarNomes() {
  var raw = (($("mesasAddInput") || {}).value || "").trim();
  if (!raw) return;
  var n = Number(raw);
  var nomes = [];
  if (!isNaN(n) && n > 0 && n <= 50) {
    for (var i = 1; i <= n; i++) nomes.push(String(i).padStart(2, "0"));
  } else {
    nomes = raw.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
  }
  mesaState.cfgPendentes = mesaState.cfgPendentes.concat(nomes);
  if ($("mesasAddInput")) $("mesasAddInput").value = "";
  renderMesasConfigLista();
}

function renderMesasConfigLista() {
  var el = $("mesasConfigLista");
  if (!el) return;
  var existentes = mesaState.lista.map(function (m) {
    return '<span class="mesa-tag">' + pdvEsc(m.nome) +
      (m.status === "livre"
        ? '<button type="button" class="mesa-tag-rm" data-id="' + m.id + '" aria-label="Remover mesa ' + pdvEsc(m.nome) + '">' + ICO_LIXEIRA + '</button>'
        : "") +
      "</span>";
  }).join("");
  var pendentes = mesaState.cfgPendentes.map(function (n, i) {
    return '<span class="mesa-tag" style="opacity:.7">' + pdvEsc(n) +
      '<button type="button" class="mesa-tag-rm" data-idx="' + i + '" aria-label="Remover">' + ICO_LIXEIRA + '</button>' +
      "</span>";
  }).join("");
  el.innerHTML = existentes + pendentes;
  el.querySelectorAll(".mesa-tag-rm[data-id]").forEach(function (b) {
    b.addEventListener("click", async function () {
      var id = Number(b.dataset.id);
      var mesa = mesaState.lista.find(function (m) { return m.id === id; });
      if (!(await confirmar("Remover mesa \"" + (mesa && mesa.nome ? mesa.nome : "sem nome") + "\"?", "A mesa sai da configuração. Você pode criar de novo depois.", "Remover", "Voltar"))) return;
      var ok = await api("DELETE", "/api/mesas/" + id);
      if (!ok.ok) { var e2 = await ok.json().catch(function () { return {}; }); toast(e2.erro || "Não foi possível remover a mesa. Ela pode estar ocupada. Feche ou esvazie antes de remover.", "erro"); return; }
      mesaState.lista = mesaState.lista.filter(function (m) { return m.id !== id; });
      renderMesasConfigLista();
      renderMesasGrade();
    });
  });
  el.querySelectorAll(".mesa-tag-rm[data-idx]").forEach(function (b) {
    b.addEventListener("click", function () {
      mesaState.cfgPendentes.splice(Number(b.dataset.idx), 1);
      renderMesasConfigLista();
    });
  });
}

async function salvarConfigurarMesas() {
  var taxa = (($("mesasTaxaCfg") || {}).value || "").trim();
  var alerta = (($("mesasAlertaCfg") || {}).value || "").trim();
  var body = {};
  if (mesaState.cfgPendentes.length) body.nomes = mesaState.cfgPendentes.slice();
  if (taxa !== "") body.taxaServico = Number(taxa);
  if (alerta !== "") body.alertaParadaMin = Number(alerta);
  if (!body.nomes && body.taxaServico == null && body.alertaParadaMin == null) { fecharConfigurarMesas(); return; }
  var r = await api("POST", "/api/mesas/config", body);
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Erro ao salvar.", "erro"); return; }
  mesaState.cfgPendentes = [];
  toast("Configurações salvas!");
  await mesaAtualizarLista();
  fecharConfigurarMesas();
}

/* ---- Pagamento / Recebimento (split — reusa o do PDV: formas em tiles, várias
   formas numa tela só, troco) ---- */
var mesaPagamentos = [];   // [{forma, valor}] adicionados nesta tela
var mesaPgFormaSel = null; // forma selecionada
var mesaPagarAlvo = 0;     // alvo a cobrir (falta a receber), em reais

// Formas de pagamento: prioriza a config do tenant (configAtual.pagamentos), com
// fallback pro que o PDV carregou e, por fim, um padrão.
function mesaFormasPagamento() {
  if (configAtual && Array.isArray(configAtual.pagamentos) && configAtual.pagamentos.length) return configAtual.pagamentos;
  if (typeof pdvFormasPg !== "undefined" && pdvFormasPg && pdvFormasPg.length > 1) return pdvFormasPg;
  // Reserva vinda do vocabulário ÚNICO. A lista literal que estava aqui carregava
  // as grafias antigas ("Cartão Débito", "Pix") e um "Outros" que nem existe no
  // vocabulário — se caísse em uso, reintroduziria a sujeira limpa em 22/08.
  return window.Pagamentos.FORMAS_PAGAMENTO.slice();
}
function mesaPagoTotal() { return Math.round(mesaPagamentos.reduce(function (s, p) { return s + (Number(p.valor) || 0); }, 0) * 100) / 100; }

function abrirMesaPagar(modo, preservar) {
  var d = mesaState.detalhe;
  if (!d) return;
  mesaPagarModo = modo || "fechar";
  var resumo = d.resumo || {};
  var recebido = d.recebido || 0;
  var falta = d.falta != null ? d.falta : Math.max(0, (resumo.total || 0) - recebido);
  mesaPagarAlvo = Math.round(falta * 100) / 100;
  var semSaldo = mesaPagarModo === "fechar" && mesaPagarAlvo === 0;
  mesaPagamentos = [];
  window.ContasReceber?.reiniciarPrazo("mesaReceber");
  var formas = mesaFormasPagamento();
  if (mesaPagarModo === "fechar") formas = window.ContasReceber?.formasVenda(formas) || formas;
  if (!formas.includes(mesaPgFormaSel)) mesaPgFormaSel = formas[0];
  if (!preservar) { mesaPgFormaSel = formas[0] || "Dinheiro"; }
  var titulo = mesaPagarModo === "parcial" ? "Receber Parcial" : "Fechar Conta";
  var btnLabel = mesaPagarModo === "parcial" ? "Registrar" : "Fechar conta";
  var X = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
  var tiles = semSaldo ? "" : formas.map(function (f) {
    return '<button type="button" class="pdv-forma' + (f === mesaPgFormaSel ? " ativo" : "") + '" data-mforma="' + pdvEsc(f) + '">' + pdvIconeForma(f) + "<span>" + pdvEsc(f) + "</span></button>";
  }).join("");
  $("mesasPagarCaixa").innerHTML =
    '<button type="button" class="pdv-modal-x" id="mesasPagarFechar" aria-label="Fechar">' + X + "</button>" +
    '<h3 class="pdv-modal-titulo">' + titulo + "</h3>" +
    '<div class="pdv-modal-corpo">' +
      '<div class="mesa-pagar-resumo">' +
        '<div class="mesa-pagar-linha"><span>Subtotal</span><span>' + pdvMoney(resumo.subtotal || 0) + "</span></div>" +
        ((resumo.taxaServico || 0) > 0 ? '<div class="mesa-pagar-linha"><span>Taxa serviço (' + (d.taxaServico || 0) + '%)</span><span>' + pdvMoney(resumo.taxaServico) + "</span></div>" : "") +
        '<div class="mesa-pagar-linha total"><span>Total</span><span>' + pdvMoney(resumo.total || 0) + "</span></div>" +
        ((d.pessoas || 1) > 1 ? '<div class="mesa-pagar-linha"><span>Por pessoa (' + d.pessoas + ')</span><span>' + mesaPorPessoaTxt(d.porPessoa, resumo.total, d.pessoas) + "</span></div>" : "") +
        (recebido > 0 ? '<div class="mesa-pagar-linha recebido"><span>Já recebido</span><span>' + pdvMoney(recebido) + "</span></div>" : "") +
        '<div class="mesa-pagar-linha falta"><span>Falta</span><span>' + pdvMoney(falta) + "</span></div>" +
      "</div>" +
      (semSaldo ? "" : '<span class="pdv-ops-tit">Forma de pagamento</span>' +
      '<div class="pdv-formas">' + tiles + "</div>" +
      '<div class="pdv-pg-add-row"><div class="campo-prefixo pdv-pg-campo"><span class="campo-prefixo-moeda">R$</span><input id="mesaPgValor" type="text" inputmode="numeric" placeholder="0,00" /></div><button type="button" class="pdv-pg-addbtn" id="mesaPgAdd">Adicionar</button></div>' +
      '<div class="pdv-pg-lista" id="mesaPgLista"></div>' +
      (mesaPagarModo === "fechar" ? window.ContasReceber?.blocoPrazo("mesaReceber") || "" : "") +
      '<div class="mesa-pagar-resumo" style="margin-top:10px">' +
        '<div class="mesa-pagar-linha"><span>Pago agora</span><span id="mesaPgPago">R$ 0,00</span></div>' +
        '<div class="mesa-pagar-linha" id="mesaPgTotalPrazo" hidden><span>A Prazo</span><span></span></div>' +
        // "Restante" nos dois modos: o "Falta" lá de cima é o que a MESA ainda deve,
        // este é o que sobra depois dos pagamentos lançados aqui. Mesmo rótulo com
        // números diferentes na mesma tela fazia o operador duvidar dos dois.
        '<div class="mesa-pagar-linha falta"><span>Restante</span><span id="mesaPgRestante">' + pdvMoney(falta) + "</span></div>" +
        '<div class="mesa-pagar-linha"><span>Troco</span><span id="mesaPgTroco">R$ 0,00</span></div>' +
      "</div>") +
    "</div>" +
    '<div class="pdv-modal-rodape">' +
      '<button type="button" class="secundario" id="mesasPagarFechar2">Cancelar</button>' +
      '<button type="button" class="primario" id="btnMesaConfirmarPag"' + (semSaldo ? "" : " disabled") + ">" + btnLabel + "</button>" +
    "</div>";
  $("mesasPagarOverlay").hidden = false;
  $("mesasPagarFechar").addEventListener("click", function () { $("mesasPagarOverlay").hidden = true; });
  $("mesasPagarFechar2").addEventListener("click", function () { $("mesasPagarOverlay").hidden = true; });
  $("btnMesaConfirmarPag").addEventListener("click", mesaConfirmarPagamento);
  if (semSaldo) return;
  $("mesasPagarCaixa").querySelectorAll("[data-mforma]").forEach(function (b) {
    b.addEventListener("click", function () {
      mesaPgFormaSel = b.dataset.mforma;
      $("mesasPagarCaixa").querySelectorAll("[data-mforma]").forEach(function (x) { x.classList.toggle("ativo", x === b); });
      var inp = $("mesaPgValor"); if (inp) inp.focus();
      mesaPagRecalc();
    });
  });
  var valInp = $("mesaPgValor");
  if (window.Dinheiro) { Dinheiro.mascarar(valInp); Dinheiro.setValor(valInp, mesaPagarAlvo); } // mascarar já seleciona ao focar
  $("mesaPgAdd").addEventListener("click", mesaPagAdd);
  valInp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); mesaPagAdd(); } });
  valInp.addEventListener("input", mesaPagRecalc);
  renderMesaPgLista();
}

function mesaPagAdd() {
  var v = window.Dinheiro ? Dinheiro.valor($("mesaPgValor")) : 0;
  if (!(v > 0)) { toast("Informe o valor.", "erro"); return; }
  if (!mesaPgFormaSel) { toast("Escolha a forma de pagamento.", "erro"); return; }
  var restante = Math.round((mesaPagarAlvo - mesaPagoTotal()) * 100) / 100;
  // Só dinheiro pode exceder (gera troco); demais formas limitam ao restante.
  if (!pdvEhDinheiro(mesaPgFormaSel)) {
    if (restante <= 0) { toast("Pagamento já fechado.", "erro"); return; }
    v = Math.min(v, restante);
  }
  mesaPagamentos.push({ forma: mesaPgFormaSel, valor: v });
  renderMesaPgLista();
  var novoRest = Math.max(0, Math.round((mesaPagarAlvo - mesaPagoTotal()) * 100) / 100);
  if (window.Dinheiro) Dinheiro.setValor($("mesaPgValor"), novoRest);
  mesaPagRecalc();
}

function renderMesaPgLista() {
  var box = $("mesaPgLista");
  if (box) {
    box.innerHTML = mesaPagamentos.map(function (p, i) {
      return '<div class="pdv-pg-item">' + pdvIconeForma(p.forma) + "<span>" + pdvEsc(p.forma) + "</span><strong>" + pdvMoney(p.valor) + '</strong><button type="button" data-rmmpg="' + i + '" aria-label="Remover">' + ICO_LIXEIRA + '</button></div>';
    }).join("");
    box.querySelectorAll("[data-rmmpg]").forEach(function (b) {
      b.addEventListener("click", function () { mesaPagamentos.splice(Number(b.dataset.rmmpg), 1); renderMesaPgLista(); });
    });
  }
  mesaPagRecalc();
}

function mesaPagRecalc() {
  window.ContasReceber?.atualizarPrazo("mesaReceber", mesaPgFormaSel, mesaPagamentos, window.Dinheiro?.valor("mesaPgValor"));
  var pago = mesaPagoTotal();
  var restante = Math.max(0, Math.round((mesaPagarAlvo - pago) * 100) / 100);
  var troco = Math.max(0, Math.round((pago - mesaPagarAlvo) * 100) / 100);
  atualizarTotalPrazo("mesaPg", mesaPagamentos, pago);
  if ($("mesaPgRestante")) $("mesaPgRestante").textContent = pdvMoney(restante);
  if ($("mesaPgTroco")) $("mesaPgTroco").textContent = pdvMoney(troco);
  // Parcial: qualquer valor > 0 já registra. Fechar: precisa cobrir a falta.
  var pode = mesaPagarModo === "parcial" ? (pago > 0) : (pago > 0 && pago + 0.001 >= mesaPagarAlvo);
  if ($("btnMesaConfirmarPag")) $("btnMesaConfirmarPag").disabled = !pode;
}

async function mesaConfirmarPagamento() {
  var d = mesaState.detalhe;
  if (!d) return;
  var semSaldo = mesaPagarModo === "fechar" && mesaPagarAlvo === 0;
  if (!semSaldo && !mesaPagamentos.length) { toast("Adicione ao menos um pagamento.", "erro"); return; }
  var registrados = montarPagamentosRegistrados(mesaPagamentos, mesaPagarAlvo);
  var pagoAgora = Math.round(registrados.reduce(function (s, p) { return s + p.valor; }, 0) * 100) / 100;
  var btn = $("btnMesaConfirmarPag");
  btn.disabled = true;
  if (mesaPagarModo === "parcial") {
    var r = await api("POST", "/api/mesas/" + d.id + "/receber-parcial", { pagamentos: registrados });
    if (!r || !r.ok) { btn.disabled = false; var e = (r && await r.json().catch(function () { return {}; })) || {}; toast(e.erro || "Não foi possível receber o pagamento. Tente de novo.", "erro"); return; }
    mesaState.detalhe = await r.json();
    $("mesasPagarOverlay").hidden = true;
    toast("Recebido " + pdvMoney(pagoAgora) + ".");
    abrirMesaPainel();
    await mesaAtualizarLista();
  } else {
    let prazo;
    try { prazo = window.ContasReceber?.dadosPrazo("mesaReceber", registrados); }
    catch (e) { btn.disabled = false; toast(e.message, "erro"); return; }
    var r2 = await api("POST", "/api/mesas/" + d.id + "/pagar", { pagamentos: registrados, prazo }).catch(() => null);
    if (!r2 || !r2.ok) { btn.disabled = false; var e2 = (r2 && await r2.json().catch(function () { return {}; })) || {}; toast(e2.erro || "Não foi possível fechar a mesa. Tente de novo.", "erro"); return; }
    $("mesasPagarOverlay").hidden = true;
    toast("Mesa " + d.nome + " fechada!");
    fecharMesaPainel();
    await mesaAtualizarLista();
  }
}

async function mesaIniciarFechamento() {
  var d = mesaState.detalhe;
  if (!d) return;
  var r = await api("POST", "/api/mesas/" + d.id + "/fechar-conta");
  if (!r.ok) { var e = await r.json().catch(function () { return {}; }); toast(e.erro || "Não foi possível iniciar o fechamento. Tente de novo.", "erro"); return; }
  mesaState.detalhe = await r.json();
  abrirMesaPainel();
  abrirMesaPagar("fechar");
}

async function mesaImprimirConta() {
  var d = mesaState.detalhe;
  if (!d || !d.id) return;
  // O servidor monta a pré-conta e enfileira para o agente imprimir.
  var r = await api("POST", "/api/mesas/" + d.id + "/imprimir-conta");
  if (r && r.ok) toast("Conta enviada para impressão.");
  else { var e = r ? await r.json().catch(function () { return {}; }) : {}; toast(e.erro || "Falha ao enviar a conta.", "erro"); }
}

/* ---- Init (wired once) ---- */
function mesasInitListeners() {
  if (mesasInitDone) return;
  mesasInitDone = true;
  $("mesasPainelFechar").addEventListener("click", fecharMesaPainel);
  $("mesasPainelOverlay").addEventListener("click", fecharMesaPainel);
  $("mesaAbaItensBtn").addEventListener("click", function () { mesaMudarAba("itens"); });
  $("mesaAbaLancarBtn").addEventListener("click", function () { mesaMudarAba("lancar"); });
  $("btnMesaImprimirConta").addEventListener("click", mesaImprimirConta);
  $("btnMesaReceberParcial").addEventListener("click", function () { abrirMesaPagar("parcial"); });
  $("btnMesaFecharConta").addEventListener("click", mesaIniciarFechamento);
  if ($("mesasIrCaixa")) $("mesasIrCaixa").addEventListener("click", function () { var b = document.querySelector("nav button[data-aba='caixa']"); if (b) b.click(); });
  $("mesasMostrarInfo").addEventListener("change", function (e) {
    mesaState.mostrarInfo = e.target.checked;
    renderMesasGrade();
  });
  $("mesasTamanho").addEventListener("input", function (e) {
    mesaState.tamanho = Number(e.target.value);
    renderMesasGrade();
  });
  $("btnConfigurarMesas").addEventListener("click", abrirConfigurarMesas);
  $("comandaPainelFechar").addEventListener("click", fecharComandaPainel);
  $("comandaPainelOverlay").addEventListener("click", fecharComandaPainel);
  $("btnComandaAdicionar").addEventListener("click", adicionarProdutosComanda);
  $("btnComandaReceber").addEventListener("click", receberComanda);
  $("btnComandaPreConta").addEventListener("click", imprimirPreContaComanda);
  $("btnComandaCancelar").addEventListener("click", cancelarComandaAberta);
  $("mesasConfigBg").addEventListener("click", fecharConfigurarMesas);
  $("mesasConfigFechar").addEventListener("click", fecharConfigurarMesas);
  $("mesasConfigFechar2").addEventListener("click", fecharConfigurarMesas);
  $("btnMesasAdd").addEventListener("click", mesasAdicionarNomes);
  $("mesasAddInput").addEventListener("keydown", function (e) { if (e.key === "Enter") mesasAdicionarNomes(); });
  $("btnMesasSalvarCfg").addEventListener("click", salvarConfigurarMesas);
  $("mesasPagarBg").addEventListener("click", function () { $("mesasPagarOverlay").hidden = true; });
  $("btnMesasIrCaixa").addEventListener("click", function () { document.querySelector("[data-aba='caixa']").click(); });
  $("btnMesasVencidoCaixa").addEventListener("click", function () { document.querySelector("[data-aba='caixa']").click(); });
  $("btnMesasErroRede").addEventListener("click", function () { carregarMesas().catch(function () {}); });
  $("btnVerPlanosMesas").addEventListener("click", function () { abrirUpsell("mesas"); });
}

// Antes do boot: mostra imediatamente a última aba visitada (só a troca VISUAL, sem
// carregador — a sessão ainda não existe). Evita piscar o Dashboard no refresh; os dados
// da aba são carregados em inicial(), assim que a sessão estiver pronta.
try {
  var _ultimaAbaBoot = localStorage.getItem("ultimaAba");
  if (_ultimaAbaBoot && _ultimaAbaBoot !== "dashboard") {
    var _btnBoot = document.querySelector("nav button[data-aba='" + _ultimaAbaBoot + "']");
    var _abaBoot = document.getElementById("aba-" + _ultimaAbaBoot);
    if (_btnBoot && _abaBoot) {
      document.querySelectorAll("nav button").forEach(function (x) { x.classList.remove("ativo"); });
      document.querySelectorAll(".aba").forEach(function (x) { x.classList.remove("ativa"); });
      document.querySelectorAll('nav button[data-aba="' + _ultimaAbaBoot + '"]').forEach(function (x) { x.classList.add("ativo"); }); // sidebar + barra inferior
      _abaBoot.classList.add("ativa");
      if (typeof abrirGrupoDaAba === "function") abrirGrupoDaAba(_btnBoot); // grupo do item ativo já aberto (sem flash)
    }
  }
} catch (_) {}

// Boot: obtém a sessão pelo cookie (refresh) e só então carrega o painel.
iniciarSessao().then(async (ok) => {
  if (!ok) return;
  const estado = await api("GET", "/api/conta/termos").then((r) => r?.ok ? r.json() : null).catch(() => null);
  if (estado?.obrigatorio && estado.reaceiteNecessario) mostrarReaceiteTermos(estado.versaoAtual);
  else { await carregarEquipe(); inicial(); }
});

// ============================================================
// EQUIPE: quem está no painel (D-02, D-15, D-32)
// Com a Equipe ligada, a pessoa identificada aparece no rodapé do menu (e no
// selo do topo, no celular) e o menu mostra só as telas que ela pode usar. O
// servidor recusa o resto de qualquer jeito; esconder é para não oferecer.
// ============================================================
let equipeLigada = false;

function definirAtorDaEquipe(eu) {
  painelAtor = equipeLigada && eu
    ? { tipo: "funcionario", nome: eu.nome, papel: eu.papel, permissoes: eu.permissoes || [], descontoMaxPct: eu.descontoMaxPct }
    : { tipo: "dono", permissoes: ["*"] };
  const comPessoa = painelAtor.tipo === "funcionario";
  $("sidebarPessoa").hidden = !comPessoa;
  $("headerPessoa").hidden = !comPessoa;
  if (comPessoa) {
    const ini = EquipeSessao.iniciais(eu.nome);
    $("sidebarPessoaIniciais").textContent = ini;
    $("sidebarPessoaNome").textContent = eu.nome;
    $("sidebarPessoaPapel").textContent = eu.papel || "";
    $("headerPessoaIniciais").textContent = ini;
    $("headerPessoaNome").textContent = eu.nome.split(/\s+/)[0];
  }
  aplicarAbasPermitidas();
}

// Esconde só o que ela mesma escondeu (data-eq-oculta): o Financeiro, por
// exemplo, tem regra própria de visibilidade em contas-receber.js.
function ocultarPelaEquipe(el, ocultar) {
  if (!el) return;
  if (ocultar) {
    if (!el.hidden) { el.hidden = true; el.dataset.eqOculta = "1"; }
  } else if (el.dataset.eqOculta) {
    el.hidden = false;
    delete el.dataset.eqOculta;
  }
}

function aplicarAbasPermitidas() {
  const permitidas = EquipeSessao.abasPermitidas(painelAtor && painelAtor.tipo !== "dono" ? painelAtor.permissoes : ["*"]);
  document.querySelectorAll("button[data-aba]").forEach((b) => ocultarPelaEquipe(b, !permitidas.includes(b.dataset.aba)));
  // Produtos sem Cardápio (Atendente vê o Estoque): a linha do pai sai e os
  // filhos permitidos ficam à mostra.
  const linhaProdutos = document.querySelector(".nav-produtos-row");
  const subProdutos = $("navsub-produtos");
  const semCardapio = !permitidas.includes("cardapio");
  ocultarPelaEquipe(linhaProdutos, semCardapio);
  if (subProdutos && semCardapio) subProdutos.hidden = !subProdutos.querySelector("button[data-aba]:not([hidden])");
  // Grupo do menu sem nenhum item visível também sai.
  document.querySelectorAll(".nav-grupo-wrap").forEach((g) => {
    const algum = g.querySelector(".nav-sub button[data-aba]:not([hidden])");
    if (!algum && !g.hidden) ocultarPelaEquipe(g, true);
    else if (algum) ocultarPelaEquipe(g, false);
  });
}

function painelVeAba(aba) {
  if (!painelAtor || painelAtor.tipo === "dono") return true;
  return EquipeSessao.abasPermitidas(painelAtor.permissoes).includes(aba);
}

async function lerEstadoEquipe() {
  try {
    const r = await apiDireta("GET", "/api/equipe/estado");
    return r && r.ok ? await r.json() : null;
  } catch (_) { return null; }
}

// Boot: sem ninguém identificado, o modal abre antes de o painel carregar.
async function carregarEquipe() {
  const d = await lerEstadoEquipe();
  equipeLigada = !!(d && d.ligada);
  if (equipeLigada && !d.eu) {
    await EquipeSessao.pedirIdentificacao();
    return carregarEquipe();
  }
  definirAtorDaEquipe(d && d.eu);
}

// Identificou no meio do uso (a sessão de 12 horas venceu, por exemplo): pode
// ser outra pessoa, então o menu se ajusta a ela. Se a tela aberta não vale
// para ela, vai para a primeira que vale.
async function atualizarPessoaDaEquipe() {
  const d = await lerEstadoEquipe();
  if (!d) return;
  equipeLigada = !!d.ligada;
  definirAtorDaEquipe(d.eu);
  const atual = document.querySelector("nav button.ativo[data-aba]");
  if (atual && atual.hidden) {
    const primeira = Array.from(document.querySelectorAll(".sidebar nav button[data-aba]")).find((b) => !b.hidden);
    if (primeira) primeira.click();
  }
}
if (window.EquipeSessao) EquipeSessao.configurar({ aoIdentificar: () => { atualizarPessoaDaEquipe(); } });

// Trocar usuário encerra só a pessoa; a conta da loja continua (D-15). Depois
// do PIN a página recarrega: nada do que a pessoa anterior abriu fica na tela.
async function trocarUsuario() {
  try { await apiDireta("POST", "/api/equipe/trocar"); } catch (_) { /* a sessão vence de qualquer jeito */ }
  EquipeSessao.configurar({ aoIdentificar: () => location.reload() });
  await EquipeSessao.pedirIdentificacao();
}
$("btnTrocarUsuario").addEventListener("click", trocarUsuario);
$("headerPessoa").addEventListener("click", trocarUsuario);
if ($("btnPdvCaixaOutro")) $("btnPdvCaixaOutro").addEventListener("click", () => { const b = document.querySelector("nav button[data-aba='caixa']"); if (b) b.click(); });


// ============================================================
// CLIENTES (Cadastros)
// ============================================================
var cliState = { itens: [], total: 0, page: 1, limit: 20, busca: "", filtro: "todos", carregando: false, erro: null, buscaTimer: null, voltaFoco: null, foto: "", fechando: false };

function cliDigitos(v) { return String(v == null ? "" : v).replace(/\D/g, ""); }
function cliMascaraTelefone(v) {
  var d = cliDigitos(v).slice(0, 11);
  if (d.length <= 2) return d ? "(" + d : "";
  if (d.length <= 6) return "(" + d.slice(0, 2) + ") " + d.slice(2);
  if (d.length <= 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
  return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7, 11);
}
function cliMascaraDocumento(v, tipo) {
  var d = cliDigitos(v);
  if (tipo === "PJ") {
    d = d.slice(0, 14);
    if (d.length <= 2) return d;
    if (d.length <= 5) return d.slice(0, 2) + "." + d.slice(2);
    if (d.length <= 8) return d.slice(0, 2) + "." + d.slice(2, 5) + "." + d.slice(5);
    if (d.length <= 12) return d.slice(0, 2) + "." + d.slice(2, 5) + "." + d.slice(5, 8) + "/" + d.slice(8);
    return d.slice(0, 2) + "." + d.slice(2, 5) + "." + d.slice(5, 8) + "/" + d.slice(8, 12) + "-" + d.slice(12, 14);
  }
  d = d.slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return d.slice(0, 3) + "." + d.slice(3);
  if (d.length <= 9) return d.slice(0, 3) + "." + d.slice(3, 6) + "." + d.slice(6);
  return d.slice(0, 3) + "." + d.slice(3, 6) + "." + d.slice(6, 9) + "-" + d.slice(9, 11);
}
function cliMascaraCep(v) {
  var d = cliDigitos(v).slice(0, 8);
  if (d.length <= 5) return d;
  return d.slice(0, 5) + "-" + d.slice(5);
}
function cliFmtTelefone(v) { var d = cliDigitos(v); return d ? cliMascaraTelefone(d) : ""; }
function cliFmtDocumento(v, tipo) { var d = cliDigitos(v); return d ? cliMascaraDocumento(d, tipo) : ""; }

function cliValidarCpf(valor) {
  var c = cliDigitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  var soma = 0, i, d1, d2;
  for (i = 0; i < 9; i++) soma += Number(c[i]) * (10 - i);
  d1 = (soma * 10) % 11; if (d1 === 10) d1 = 0;
  if (d1 !== Number(c[9])) return false;
  soma = 0;
  for (i = 0; i < 10; i++) soma += Number(c[i]) * (11 - i);
  d2 = (soma * 10) % 11; if (d2 === 10) d2 = 0;
  return d2 === Number(c[10]);
}
function cliValidarCnpj(valor) {
  var c = cliDigitos(valor);
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  function dig(base) { var len = base.length, pos = len - 7, soma = 0, i, r; for (i = 0; i < len; i++) { soma += Number(base[i]) * pos--; if (pos < 2) pos = 9; } r = soma % 11; return r < 2 ? 0 : 11 - r; }
  if (dig(c.slice(0, 12)) !== Number(c[12])) return false;
  return dig(c.slice(0, 13)) === Number(c[13]);
}
function cliValidarDocumento(tipo, valor) {
  var d = cliDigitos(valor);
  if (!d) return true;
  return tipo === "PJ" ? cliValidarCnpj(d) : cliValidarCpf(d);
}
function cliValidarTelefone(v) { var d = cliDigitos(v); return d.length === 10 || d.length === 11; }

async function carregarClientes(opts) {
  opts = opts || {};
  if (!painelVeAba("clientes")) return;
  if (opts.silencioso && cliState.carregando) return;
  cliState.carregando = true;
  cliState.erro = null;
  if (!opts.silencioso) renderClientes();
  var params = new URLSearchParams();
  if (cliState.busca) params.set("busca", cliState.busca);
  if (cliState.filtro === "PF" || cliState.filtro === "PJ") params.set("tipo", cliState.filtro);
  if (cliState.filtro === "whatsapp") params.set("origem", "whatsapp");
  params.set("page", String(cliState.page));
  params.set("limit", String(cliState.limit));
  try {
    var r = await api("GET", "/api/clientes?" + params.toString());
    if (!r || !r.ok) throw new Error("Falha ao listar clientes.");
    var d = await r.json();
    cliState.itens = d.itens || [];
    cliState.total = Number(d.total || 0);
    cliState.page = Number(d.page || cliState.page);
    cliState.limit = Number(d.limit || cliState.limit);
  } catch (e) {
    cliState.erro = e.message || "Não foi possível carregar os clientes.";
  } finally {
    cliState.carregando = false;
    renderClientes();
  }
}

function renderClientes() {
  var tbody = $("cliLista");
  var estado = $("cliEstado");
  var pag = $("cliPaginacao");
  if (!tbody || !estado) return;
  $("cliCountTodos").textContent = cliState.filtro === "todos" && !cliState.busca ? String(cliState.total) : $("cliCountTodos").textContent || "0";
  if (cliState.carregando) {
    tbody.innerHTML = "";
    estado.hidden = false;
    estado.innerHTML = '<div class="cli-estado-tit">Carregando clientes…</div><p class="sub">Um instante.</p>';
    if (pag) pag.hidden = true;
    return;
  }
  if (cliState.erro) {
    tbody.innerHTML = "";
    estado.hidden = false;
    estado.innerHTML = '<div class="cli-estado-tit">Não foi possível carregar os clientes</div><p class="sub">' + escapar(cliState.erro) + '</p><div class="cli-estado-acoes"><button type="button" class="secundario mini" id="cliTentar">Tentar de novo</button></div>';
    var btn = $("cliTentar"); if (btn) btn.addEventListener("click", function () { carregarClientes(); });
    if (pag) pag.hidden = true;
    return;
  }
  if (!cliState.itens.length) {
    tbody.innerHTML = "";
    estado.hidden = false;
    var temFiltro = !!cliState.busca || cliState.filtro !== "todos";
    if (temFiltro) {
      estado.innerHTML = '<div class="cli-estado-tit">Nenhum cliente encontrado</div><p class="sub">Tente outro nome, telefone ou documento.</p><div class="cli-estado-acoes"><button type="button" class="secundario mini" id="cliLimparBusca">Limpar busca</button></div>';
      var bl = $("cliLimparBusca"); if (bl) bl.addEventListener("click", function () { cliState.busca = ""; if ($("cliBusca")) $("cliBusca").value = ""; cliState.page = 1; carregarClientes(); });
    } else {
      estado.innerHTML = '<div class="cli-estado-tit">Nenhum cliente cadastrado</div><p class="sub">Quando alguém pedir pelo WhatsApp, o cliente aparece aqui. Você também pode cadastrar na mão.</p><div class="cli-estado-acoes"><button type="button" class="primario mini" id="cliVazioNovo">Novo cliente</button></div>';
      var bn = $("cliVazioNovo"); if (bn) bn.addEventListener("click", function () { abrirModalCliente(); });
    }
    if (pag) pag.hidden = true;
    return;
  }

  estado.hidden = true;
  estado.innerHTML = "";
  tbody.innerHTML = cliState.itens.map(function (c) {
    var nome = escapar(c.nome || "Sem nome");
    var sub = c.apelido ? '<div class="cli-sub">' + escapar(c.apelido) + '</div>' : (!c.editadoPainelEm ? '' : '<div class="cli-sub cli-vazio">Sem apelido</div>');
    var selos = '';
    if (c.tipo === "PJ") selos += '<span class="cli-selo cli-selo-pj">PJ</span>';
    if (c.veioDoWhatsApp) selos += '<span class="cli-selo cli-selo-whats">Veio do WhatsApp</span>';
    var tel = c.telefone ? escapar(cliFmtTelefone(c.telefone)) : '<span class="cli-vazio">Não informado</span>';
    var doc = c.documento ? '<span class="num">' + escapar(cliFmtDocumento(c.documento, c.tipo)) + '</span>' : '<span class="cli-vazio">Não informado</span>';
    var local = (c.bairro || c.cidade) ? escapar([c.bairro, c.cidade].filter(Boolean).join(" · ")) : '<span class="cli-vazio">Não informado</span>';
    return '<tr data-cli-id="' + c.id + '">' +
      '<td><div class="cli-nome">' + nome + selos + '</div>' + sub + '</td>' +
      '<td class="num cli-td-tel' + (c.telefone ? '' : ' cli-td-vazio') + '">' + tel + '</td>' +
      '<td class="cli-td-doc' + (c.documento ? '' : ' cli-td-vazio') + '">' + doc + '</td>' +
      '<td class="cli-td-local' + ((c.bairro || c.cidade) ? '' : ' cli-td-vazio') + '">' + local + '</td>' +
      '<td class="cli-acoes"><button type="button" class="cli-acao-btn" data-cli-editar="' + c.id + '" aria-label="Editar ' + escapar(c.nome || "cliente") + '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg></button></td>' +
      '</tr>';
  }).join("");

  tbody.querySelectorAll("[data-cli-editar]").forEach(function (btn) {
    btn.addEventListener("click", function (e) { e.stopPropagation(); abrirModalCliente(btn.dataset.cliEditar); });
  });
  tbody.querySelectorAll("tr[data-cli-id]").forEach(function (tr) {
    tr.addEventListener("click", function (e) { if (e.target.closest("button")) return; abrirModalCliente(tr.dataset.cliId); });
    tr.style.cursor = "pointer";
  });

  var total = cliState.total;
  var ini = total ? ((cliState.page - 1) * cliState.limit + 1) : 0;
  var fim = Math.min(cliState.page * cliState.limit, total);
  if (pag) {
    pag.hidden = total <= cliState.limit;
    $("cliPaginacaoInfo").textContent = "Mostrando " + ini + " a " + fim + " de " + total;
    $("cliPrev").disabled = cliState.page <= 1;
    $("cliNext").disabled = fim >= total;
  }
}

function cliSetFiltro(filtro) {
  cliState.filtro = filtro;
  cliState.page = 1;
  document.querySelectorAll("#cliFiltros [data-cli-filtro]").forEach(function (b) { var on = b.dataset.cliFiltro === filtro; b.classList.toggle("ativo", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
  carregarClientes();
}

function cliAtualizarContadores() {
  // contadores simples: recarrega totais por filtro sem bloquear a UI principal
  ["todos", "PF", "PJ", "whatsapp"].forEach(function (f) {
    var params = new URLSearchParams();
    if (f === "PF" || f === "PJ") params.set("tipo", f);
    if (f === "whatsapp") params.set("origem", "whatsapp");
    params.set("page", "1"); params.set("limit", "1");
    api("GET", "/api/clientes?" + params.toString()).then(function (r) { return r && r.ok ? r.json() : null; }).then(function (d) {
      if (!d) return;
      var id = f === "todos" ? "cliCountTodos" : f === "PF" ? "cliCountPF" : f === "PJ" ? "cliCountPJ" : "cliCountWhats";
      var el = $(id); if (el) el.textContent = String(d.total || 0);
    }).catch(function () {});
  });
}

var cliAberturaModal = 0;

function abrirModalCliente(id) {
  if (!painelVeAba("clientes")) return;
  var abertura = ++cliAberturaModal;
  var form = $("cliForm");
  var status = $("cliModalStatus");
  cliState.voltaFoco = document.activeElement;
  cliLimparErros();
  $("cliId").value = id ? String(id) : "";
  $("cliModalTitulo").textContent = id ? "Editar cliente" : "Novo cliente";
  $("cliBtnExcluir").hidden = !id;
  if ($("cliVerContas")) $("cliVerContas").hidden = !id || !window.ContasReceber?.visivel();
  $("cliErroGeral").textContent = "";
  form.reset();
  $("cliOpcionais").open = false;
  form.hidden = Boolean(id);
  $("cliModalSub").hidden = Boolean(id);
  status.textContent = id ? "Carregando cadastro…" : "";
  cliSetTipo("PF");
  $("cliLimiteCredito").value = "0,00";
  $("cliVencimentoTipo").value = "dia_fixo";
  $("cliVencimentoValor").value = "10";
  $("cliAoEstourar").value = "avisar";
  $("cliPermitePrazo").checked = false;
  $("cliCepNota").textContent = "Digite o CEP para preencher o endereço.";
  $("cliCepNota").className = "campo-nota";
  $("cliModalOverlay").style.display = "flex";
  cliState.foto = cliFotoForm();
  if (id) {
    $("cliBtnSalvar").disabled = true;
    api("GET", "/api/clientes/" + id).then(function (r) { return r && r.ok ? r.json() : Promise.reject(); }).then(function (c) {
      if (abertura !== cliAberturaModal) return;
      cliPreencherForm(c);
      cliState.foto = cliFotoForm();
      form.hidden = false;
      $("cliModalSub").hidden = false;
      status.textContent = "";
      $("cliBtnSalvar").disabled = false;
    }).catch(function () {
      if (abertura !== cliAberturaModal) return;
      status.textContent = "Não foi possível carregar este cliente. Feche a janela e tente novamente.";
    });
  } else {
    $("cliBtnSalvar").disabled = false;
  }
}

// Foto do formulário: compara antes de fechar para não descartar digitação sem avisar.
function cliFotoForm() { try { return JSON.stringify(cliLerForm()); } catch (_) { return ""; } }

async function fecharModalCliente(forcar) {
  var ov = $("cliModalOverlay");
  if (!ov || ov.style.display === "none" || cliState.fechando) return;
  var perguntou = false;
  if (forcar !== true && cliFotoForm() !== cliState.foto) {
    perguntou = true;
    cliState.fechando = true;
    var sair = await confirmar("Descartar alterações?", "O que você digitou neste cliente ainda não foi salvo.", "Descartar", "Continuar editando");
    cliState.fechando = false;
    if (!sair) return;
  }
  cliAberturaModal++;
  ov.style.display = "none";
  var volta = cliState.voltaFoco;
  cliState.voltaFoco = null;
  var devolver = function () { if (volta && document.contains(volta) && typeof volta.focus === "function") { try { volta.focus(); } catch (_) {} } };
  // depois do confirmar, espera a animação de saída dele (0,15s): enquanto visível, o a11y.js prende o foco lá
  if (perguntou) setTimeout(devolver, 220); else devolver();
}

function cliPreencherForm(c) {
  $("cliId").value = String(c.id || "");
  cliSetTipo(c.tipo || "PF");
  $("cliNome").value = c.nome || "";
  $("cliApelido").value = c.apelido || "";
  $("cliTelefone").value = cliFmtTelefone(c.telefone || "");
  $("cliDocumento").value = cliFmtDocumento(c.documento || "", c.tipo || "PF");
  $("cliIeRg").value = c.ieRg || "";
  $("cliEmail").value = c.email || "";
  $("cliCep").value = cliMascaraCep(c.cep || "");
  $("cliLogradouro").value = c.logradouro || "";
  $("cliNumero").value = c.numero || "";
  $("cliComplemento").value = c.complemento || "";
  $("cliBairro").value = c.bairro || "";
  $("cliCidade").value = c.cidade || "";
  $("cliUf").value = c.uf || "";
  $("cliObservacoes").value = c.observacoes || "";
  $("cliPermitePrazo").checked = !!c.permitePrazo;
  $("cliLimiteCredito").value = Dinheiro.formatar(Number(c.limiteCredito || 0));
  $("cliAoEstourar").value = c.aoEstourar || "avisar";
  $("cliVencimentoTipo").value = c.vencimentoTipo || "dia_fixo";
  $("cliVencimentoValor").value = String(c.vencimentoValor || (c.vencimentoTipo === "dias_apos" ? 30 : 10));
  cliSyncVencimento();
}

function cliSetTipo(tipo) {
  var t = tipo === "PJ" ? "PJ" : "PF";
  document.querySelectorAll('input[name="cliTipo"]').forEach(function (r) { r.checked = r.value === t; var chip = r.closest(".cli-tipo-chip"); if (chip) chip.classList.toggle("ativo", r.checked); });
  $("cliNomeLabel").innerHTML = (t === "PJ" ? "Razão social" : "Nome completo") + ' <span class="obrig">*</span>';
  $("cliApelidoLabel").textContent = t === "PJ" ? "Nome fantasia" : "Apelido";
  $("cliApelidoNota").textContent = t === "PJ" ? "Como a empresa é conhecida." : "Como a equipe chama no balcão.";
  $("cliDocumentoLabel").textContent = t === "PJ" ? "CNPJ" : "CPF";
  $("cliDocumento").placeholder = t === "PJ" ? "00.000.000/0000-00" : "000.000.000-00";
  $("cliDocumento").maxLength = t === "PJ" ? 18 : 14;
  $("cliIeRgLabel").textContent = t === "PJ" ? "Inscrição estadual" : "RG";
  $("cliDocumento").value = cliMascaraDocumento($("cliDocumento").value, t);
}

function cliSyncVencimento() {
  var tipo = $("cliVencimentoTipo").value;
  var lbl = $("cliVencimentoValorLabel");
  var inp = $("cliVencimentoValor");
  if (tipo === "dias_apos") { lbl.textContent = "Quantidade de dias"; inp.min = "1"; inp.max = "365"; if (Number(inp.value) > 31) inp.value = inp.value; else if (!inp.value) inp.value = "30"; }
  else { lbl.textContent = "Dia do mês"; inp.min = "1"; inp.max = "31"; if (Number(inp.value) > 31) inp.value = "10"; if (!inp.value) inp.value = "10"; }
}

function cliLimparErros() {
  ["cliErroNome","cliErroTelefone","cliErroDocumento","cliErroEmail","cliErroGeral"].forEach(function (id) { var el = $(id); if (el) el.textContent = ""; });
  document.querySelectorAll("#cliForm .campo.invalido").forEach(function (el) { el.classList.remove("invalido"); });
  document.querySelectorAll("#cliForm [aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });
}
function cliErroCampo(idCampo, idErro, msg) {
  var opcionais = $(idCampo).closest("#cliOpcionais");
  if (opcionais && msg) opcionais.open = true;
  var e = $(idErro); if (e) e.textContent = msg || "";
  var c = $(idCampo); if (c) { var campo = c.closest(".campo"); if (campo) campo.classList.toggle("invalido", !!msg); if (msg) c.setAttribute("aria-invalid", "true"); else c.removeAttribute("aria-invalid"); }
}

function cliLerForm() {
  var tipo = document.querySelector('input[name="cliTipo"]:checked');
  tipo = tipo ? tipo.value : "PF";
  return {
    tipo: tipo,
    nome: $("cliNome").value.trim(),
    apelido: $("cliApelido").value.trim(),
    telefone: cliDigitos($("cliTelefone").value),
    documento: cliDigitos($("cliDocumento").value),
    ieRg: $("cliIeRg").value.trim(),
    email: $("cliEmail").value.trim(),
    cep: cliDigitos($("cliCep").value),
    logradouro: $("cliLogradouro").value.trim(),
    numero: $("cliNumero").value.trim(),
    complemento: $("cliComplemento").value.trim(),
    bairro: $("cliBairro").value.trim(),
    cidade: $("cliCidade").value.trim(),
    uf: $("cliUf").value.trim().toUpperCase(),
    observacoes: $("cliObservacoes").value.trim(),
    permitePrazo: !!$("cliPermitePrazo").checked,
    limiteCredito: Dinheiro.valor("cliLimiteCredito"),
    aoEstourar: $("cliAoEstourar").value,
    vencimentoTipo: $("cliVencimentoTipo").value,
    vencimentoValor: parseInt($("cliVencimentoValor").value, 10) || 10,
  };
}

function cliValidarForm(d) {
  cliLimparErros();
  var ok = true;
  if (!d.nome) { cliErroCampo("cliNome", "cliErroNome", "Informe o nome do cliente."); ok = false; }
  if (!d.telefone) { cliErroCampo("cliTelefone", "cliErroTelefone", "Informe o telefone com DDD."); ok = false; }
  else if (!cliValidarTelefone(d.telefone)) { cliErroCampo("cliTelefone", "cliErroTelefone", "Telefone inválido. Use DDD + número."); ok = false; }
  if (d.documento && !cliValidarDocumento(d.tipo, d.documento)) { cliErroCampo("cliDocumento", "cliErroDocumento", d.tipo === "PJ" ? "CNPJ inválido. Confira os números." : "CPF inválido. Confira os números."); ok = false; }
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) { cliErroCampo("cliEmail", "cliErroEmail", "E-mail inválido."); ok = false; }
  if (!Number.isFinite(d.limiteCredito) || d.limiteCredito < 0) { $("cliErroGeral").textContent = "Limite de crédito inválido."; ok = false; }
  if (d.vencimentoTipo === "dia_fixo" && (d.vencimentoValor < 1 || d.vencimentoValor > 31)) { $("cliErroGeral").textContent = "Dia de vencimento inválido."; ok = false; }
  if (d.vencimentoTipo === "dias_apos" && (d.vencimentoValor < 1 || d.vencimentoValor > 365)) { $("cliErroGeral").textContent = "Quantidade de dias inválida."; ok = false; }
  return ok;
}

async function salvarClienteForm(e) {
  e.preventDefault();
  if ($("cliForm").hidden) return;
  var d = cliLerForm();
  if (!cliValidarForm(d)) { var inv = document.querySelector("#cliForm [aria-invalid=\"true\"]"); if (inv) inv.focus(); return; }
  var id = $("cliId").value.trim();
  var btn = $("cliBtnSalvar");
  btn.disabled = true; btn.textContent = "Salvando…";
  try {
    var r = await api(id ? "PUT" : "POST", id ? "/api/clientes/" + id : "/api/clientes", d);
    var body = r ? await r.json().catch(function () { return {}; }) : {};
    if (!r || !r.ok) {
      if (r && r.status === 409) {
        if (body.codigo === "telefone_duplicado") cliErroCampo("cliTelefone", "cliErroTelefone", body.erro || "Já existe um cliente com esse telefone.");
        else if (body.codigo === "documento_duplicado") cliErroCampo("cliDocumento", "cliErroDocumento", body.erro || "Já existe um cliente com esse CPF/CNPJ.");
        else $("cliErroGeral").textContent = body.erro || "Já existe um cliente com esses dados.";
        var inv409 = document.querySelector("#cliForm [aria-invalid=\"true\"]"); if (inv409) inv409.focus();
        return;
      }
      if (r && r.status === 400) {
        $("cliErroGeral").textContent = body.erro || "Confira os dados do cliente.";
        return;
      }
      throw new Error(body.erro || "Falha ao salvar cliente.");
    }
    toast(id ? "Cliente atualizado." : "Cliente cadastrado.");
    fecharModalCliente(true);
    cliAtualizarContadores();
    carregarClientes({ silencioso: true });
  } catch (err) {
    $("cliErroGeral").textContent = err.message || "Não foi possível salvar o cliente.";
  } finally {
    btn.disabled = false; btn.textContent = "Salvar cliente";
  }
}

async function excluirClienteAtual() {
  if ($("cliForm").hidden) return;
  var id = $("cliId").value.trim();
  if (!id) return;
  var nome = $("cliNome").value.trim() || "este cliente";
  var ok = await confirmar("Excluir cliente", 'Excluir "' + nome + '"? Os dados do cadastro serão removidos.', "Excluir", "Cancelar");
  if (!ok) return;
  var btn = $("cliBtnExcluir"); btn.disabled = true;
  try {
    var r = await api("DELETE", "/api/clientes/" + id);
    var body = r ? await r.json().catch(function () { return {}; }) : {};
    if (!r || !r.ok) throw new Error(body.erro || "Falha ao excluir cliente.");
    toast("Cliente excluído.");
    fecharModalCliente(true);
    cliAtualizarContadores();
    carregarClientes({ silencioso: true });
  } catch (e) {
    $("cliErroGeral").textContent = e.message || "Não foi possível excluir o cliente.";
  } finally {
    btn.disabled = false;
  }
}

function initClientesUI() {
  if ($("btnNovoCliente")) $("btnNovoCliente").addEventListener("click", function () { abrirModalCliente(); });
  $("cliVerContas")?.addEventListener("click", async () => {
    const id = $("cliId").value;
    await fecharModalCliente();
    if (id && $("cliModalOverlay").style.display === "none") window.ContasReceber?.abrirCliente(id);
  });
  if ($("cliModalFechar")) $("cliModalFechar").addEventListener("click", function () { fecharModalCliente(); });
  if ($("cliBtnCancelar")) $("cliBtnCancelar").addEventListener("click", function () { fecharModalCliente(); });
  if ($("cliModalOverlay")) $("cliModalOverlay").addEventListener("click", function (e) { if (e.target === $("cliModalOverlay")) fecharModalCliente(); });
  if ($("cliForm")) $("cliForm").addEventListener("submit", salvarClienteForm);
  if ($("cliBtnExcluir")) $("cliBtnExcluir").addEventListener("click", excluirClienteAtual);
  document.querySelectorAll('input[name="cliTipo"]').forEach(function (r) { r.addEventListener("change", function () { cliSetTipo(r.value); }); });
  if ($("cliTelefone")) $("cliTelefone").addEventListener("input", function (e) { e.target.value = cliMascaraTelefone(e.target.value); });
  if ($("cliDocumento")) $("cliDocumento").addEventListener("input", function (e) { var t = document.querySelector('input[name="cliTipo"]:checked'); e.target.value = cliMascaraDocumento(e.target.value, t ? t.value : "PF"); });
  // CEP pelo util do projeto: passa pelo nosso /api/cep (a CSP não libera o ViaCEP direto no navegador)
  if (window.EnderecoCep) EnderecoCep.ligarBuscaCep({ cep: "cliCep", hint: "cliCepNota", hintClass: "campo-nota", logradouro: "cliLogradouro", numero: "cliNumero", bairro: "cliBairro", cidade: "cliCidade", uf: "cliUf" });
  if (window.Dinheiro) Dinheiro.mascarar("cliLimiteCredito");
  if ($("cliVencimentoTipo")) $("cliVencimentoTipo").addEventListener("change", cliSyncVencimento);
  if ($("cliBusca")) $("cliBusca").addEventListener("input", function (e) { clearTimeout(cliState.buscaTimer); var v = e.target.value; cliState.buscaTimer = setTimeout(function () { cliState.busca = v.trim(); cliState.page = 1; carregarClientes(); }, 300); });
  document.querySelectorAll("#cliFiltros [data-cli-filtro]").forEach(function (b) { b.addEventListener("click", function () { cliSetFiltro(b.dataset.cliFiltro); }); });
  if ($("cliPrev")) $("cliPrev").addEventListener("click", function () { if (cliState.page > 1) { cliState.page--; carregarClientes(); } });
  if ($("cliNext")) $("cliNext").addEventListener("click", function () { var max = Math.ceil(cliState.total / cliState.limit); if (cliState.page < max) { cliState.page++; carregarClientes(); } });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && $("cliModalOverlay") && $("cliModalOverlay").style.display === "flex") fecharModalCliente(); });
}
initClientesUI();
