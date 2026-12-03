const $ = (id) => document.getElementById(id);
function log(m) { const c = $("registros"); c.textContent += (c.textContent ? "\n" : "") + m; c.scrollTop = c.scrollHeight; }

// Icones (Lucide, traco 2). Strings fixas do proprio app: nunca dado de fora.
const ICONES = {
  ok: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  falha: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  impressora: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  tampa: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  energia: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  semRede: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"/><path d="M5 13a10 10 0 0 1 5.24-2.76"/><path d="m2 2 20 20"/>',
  girando: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
  atualizar: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
};
function svg(nome, tam) {
  const t = tam || 18;
  return '<svg width="' + t + '" height="' + t + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONES[nome] + "</svg>";
}
function el(tag, attrs, filhos) {
  const e = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v === null || v === undefined) return;
    if (k === "texto") e.textContent = v;
    else if (k === "icone") { e.className = "icone" + (v.extra ? " " + v.extra : ""); e.innerHTML = svg(v.nome, v.tam); e.setAttribute("aria-hidden", "true"); }
    else if (k === "onclick") e.addEventListener("click", v);
    else e.setAttribute(k, v);
  });
  (filhos || []).forEach((f) => f && e.appendChild(f));
  return e;
}
document.querySelectorAll("[data-icone]").forEach((s) => { s.innerHTML = svg(s.dataset.icone, 16); });

let cfgAtual = null;      // config gravada (fonte: main)
let ocupado = false;      // busca/linhas/teste em andamento: trava os controles
let faixaLocal = null;    // estado da tela que vence o status do poller (ex.: nada configurado)

// ---------- Faixa de status ----------
const FAIXA_IMPRESSORA = {
  "papel-acabando": ["atencao", "alerta", "Papel acabando", "Troque a bobina em breve. Os pedidos continuam saindo."],
  "sem-papel": ["erro", "impressora", "Impressora sem papel", "Coloque uma bobina nova. Os pedidos estão esperando e saem sozinhos."],
  "tampa-aberta": ["erro", "tampa", "Tampa da impressora aberta", "Feche a tampa. Os pedidos estão esperando e saem sozinhos."],
  "nao-responde": ["erro", "energia", "Impressora não responde", "Confira se está ligada e se o cabo está conectado. Os pedidos estão esperando."],
  "offline": ["erro", "energia", "Impressora fora de linha", "Confira se está ligada e pronta. Os pedidos estão esperando."],
  "erro": ["erro", "falha", "A impressora indicou um erro", "Desligue e ligue a impressora. Os pedidos estão esperando."],
  "impressora-inexistente": ["erro", "falha", "Impressora não encontrada no Windows", "Escolha a impressora de novo. Os pedidos estão esperando."],
};
function porta() { return (cfgAtual && cfgAtual.alvo) || "porta"; }
function faixa(classe, icone, titulo, detalhe) {
  $("faixaStatus").className = "faixa " + classe;
  $("faixaIcone").innerHTML = svg(icone);
  $("faixaTitulo").textContent = titulo;
  $("faixaDetalhe").textContent = detalhe || "";
  $("faixaDetalhe").hidden = !detalhe;
}
function faixaDoStatus(s) {
  if (s.tipo === "ok") return ["ok", "ok", "Impressora ativa, aguardando pedidos", ""];
  if (s.tipo === "sem-conexao") return ["atencao", "semRede", "Sem conexão com o servidor", "Tentando de novo. Confira a internet deste computador."];
  if (s.tipo === "erro") return ["erro", "falha", "Erro ao falar com o servidor", "Código " + (s.http || "") + ". Tentando de novo."];
  if (s.tipo === "impressora") {
    if (s.estado === "porta-ocupada") return ["erro", "falha", "A " + porta() + " está sendo usada por outro programa", "Feche o outro sistema que usa a impressora. Os pedidos estão esperando."];
    if (s.estado === "porta-inexistente") return ["erro", "falha", "A " + porta() + " não foi encontrada", "Confira o cabo da impressora. Os pedidos estão esperando."];
    const f = FAIXA_IMPRESSORA[s.estado];
    if (f) return f;
    return ["erro", "falha", "Impressão pausada", s.mensagem || ""];
  }
  return null;
}

// ---------- Caixa de aviso (abaixo da porta) ----------
// tipo: ok | alerta | falha | info | busca
function aviso(o) {
  const box = $("aviso");
  box.replaceChildren();
  if (!o) { box.hidden = true; return; }
  box.className = "aviso" + (["ok", "alerta", "falha"].includes(o.tipo) ? " " + o.tipo : "");
  box.setAttribute("role", o.tipo === "falha" ? "alert" : "status");
  const nomeIcone = o.icone || { ok: "ok", alerta: "alerta", falha: "falha", info: "impressora", busca: "girando" }[o.tipo];
  const extra = o.tipo === "busca" ? "gira info-icone" : (o.tipo === "info" ? "info-icone" : "");
  const corpo = el("div", { style: "flex:1" }, [el("strong", { texto: o.titulo }), o.texto ? el("p", { texto: o.texto, id: o.idTexto || null }) : null]);
  if (o.lista) corpo.appendChild(el("ul", {}, o.lista.map((t) => el("li", { texto: t }))));
  box.appendChild(el("div", { class: "aviso-topo" }, [el("span", { icone: { nome: nomeIcone, extra } }), corpo]));
  if (o.conteudo) box.appendChild(o.conteudo);
  if (o.acoes && o.acoes.length) {
    box.appendChild(el("div", { class: "acoes" }, o.acoes.map((a) => el("button", { type: "button", class: a.classe || "secundario", texto: a.rotulo, onclick: a.acao }))));
  }
  if (o.nota) box.appendChild(el("div", { class: "nota", texto: o.nota }));
  box.hidden = false;
}
function travar(sim) {
  ocupado = sim;
  ["conexao", "alvoLista", "btnAtualizar", "btnTeste", "btnProcurar", "btnSalvar", "velocidade"].forEach((id) => { $(id).disabled = sim; });
  document.querySelectorAll("#aviso button").forEach((b) => { b.disabled = sim; });
}

// ---------- Estado da serial na tela ----------
function aplicarConexao(v) {
  $("campoRede").hidden = v !== "rede";
  $("campoSerialUsb").hidden = v === "rede";
  $("rotuloAlvo").textContent = v === "usb" ? "Impressora (fila do Windows)" : "Porta da impressora";
  $("btnProcurar").hidden = v !== "serial";
  $("avancado").hidden = v !== "serial";
}

function mostrarVelocidade(cfg) {
  const sel = $("velocidade");
  if (!cfg || cfg.statusSerial !== false) { sel.value = "auto"; return; }
  sel.value = String(cfg.baud);
  if (sel.value !== String(cfg.baud)) sel.value = "auto";
}

function mostrarEstadoSerial(cfg, acabouDeAchar) {
  if (!cfg || cfg.conexao !== "serial" || !cfg.alvo || $("conexao").value !== "serial" || $("alvoLista").value !== cfg.alvo) { aviso(null); return; }
  mostrarVelocidade(cfg);
  // Verde so logo apos a busca (encontrou agora); na abertura o estado e neutro, para nao brigar
  // com a faixa quando ela mostra "sem papel" (a configuracao esta certa, falta a bobina).
  if (cfg.statusSerial === true) aviso({ tipo: acabouDeAchar ? "ok" : "info", titulo: (acabouDeAchar ? "Impressora encontrada na " : "Impressora configurada na ") + cfg.alvo, texto: "Configurada sozinha. O agente confere papel e tampa antes de cada impressão." });
  else if (cfg.statusSerial === false) aviso({ tipo: "info", titulo: "Impressora configurada na " + cfg.alvo, texto: "Esta impressora não avisa quando o papel acaba. Confira a bobina de vez em quando." });
  else aviso({ tipo: "info", titulo: "Impressora ainda não conferida", texto: "O agente confere sozinho em instantes. Se preferir, clique em Procurar de novo." });
}

async function listarPortas(selecionar) {
  const conexao = $("conexao").value;
  if (conexao === "rede") return;
  const sel = $("alvoLista");
  const atual = selecionar || sel.value;
  const lista = await window.api.listarImpressoras(conexao);
  sel.replaceChildren();
  if (!lista.length) {
    sel.appendChild(el("option", { value: "", texto: conexao === "serial" ? "Nenhuma porta encontrada" : "Nenhuma impressora encontrada" }));
    return;
  }
  lista.forEach((p) => { const o = el("option", { value: p.path, texto: p.path + (p.fabricante ? " (" + p.fabricante + ")" : "") }); if (p.path === atual) o.selected = true; sel.appendChild(o); });
  // Porta salva que sumiu da lista (cabo solto): mantem selecionada para a pessoa ver qual era.
  if (atual && !lista.some((p) => p.path === atual)) { const o = el("option", { value: atual, texto: atual + " (não encontrada)" }); o.selected = true; sel.prepend(o); }
}

// ---------- Busca da impressora ----------
const TITULOS_FALHA = {
  "porta-ocupada": (a) => ["A " + a + " está sendo usada por outro programa", "Feche o outro sistema que usa a impressora e clique em Procurar de novo."],
  "porta-inexistente": (a) => ["A " + a + " não foi encontrada", "Confira se o cabo está conectado e clique em Atualizar."],
};
function avisoFalha(r, alvo, tituloPadrao) {
  const t = TITULOS_FALHA[r.estado];
  const [titulo, texto] = t ? t(alvo) : [tituloPadrao, r.mensagem];
  // Sem botao proprio: o "Procurar de novo" da fileira logo abaixo ja faz isso (nao repetir acao).
  aviso({ tipo: "falha", titulo, texto });
}

async function procurar() {
  const alvo = $("alvoLista").value;
  if (!alvo || ocupado) return;
  faixaLocal = null;
  const texto = (n, total) => "Conferindo a velocidade " + n + " de " + total + ". Leva até 10 segundos. Se sair um ou dois caracteres estranhos no papel, é normal.";
  aviso({ tipo: "busca", titulo: "Procurando a impressora na " + alvo, texto: texto(1, 5), idTexto: "buscaTexto", nota: "Durante a busca a impressão automática fica pausada por alguns segundos. Os pedidos que chegarem esperam e saem logo depois." });
  const btn = $("btnProcurar"); btn.replaceChildren(el("span", { icone: { nome: "girando", tam: 16, extra: "gira" } }), document.createTextNode("Procurando…"));
  travar(true);
  window.__progresso = (p) => { const t = $("buscaTexto"); if (t) t.textContent = texto(p.n, p.total); };
  let r;
  try { r = await window.api.procurarImpressora(alvo); }
  finally { window.__progresso = null; btn.textContent = "Procurar de novo"; travar(false); }
  if (!r.ok) { avisoFalha(r, alvo, "Não foi possível procurar a impressora"); return; }
  if (r.encontrada) {
    cfgAtual = await window.api.carregarConfig();
    mostrarEstadoSerial(cfgAtual, true);
    return;
  }
  assistentePasso1(alvo);
}

// ---------- Assistente: impressora que nao responde ----------
function assistentePasso1(alvo) {
  aviso({
    tipo: "alerta", titulo: "A impressora da " + alvo + " não respondeu",
    texto: "Vamos imprimir 5 linhas curtas, cada uma numa velocidade. Algumas vão sair com letras estranhas. Depois é só dizer qual saiu legível.",
    acoes: [{ rotulo: "Imprimir as 5 linhas", classe: "primario", acao: () => imprimirLinhas(alvo) }],
  });
}

async function imprimirLinhas(alvo) {
  if (ocupado) return;
  travar(true);
  let r;
  try { r = await window.api.imprimirLinhas(alvo); } finally { travar(false); }
  if (!r.ok) { avisoFalha(r, alvo, "As linhas não foram impressas"); return; }
  const numeros = el("div", { class: "numeros" }, r.velocidades.map((baud, i) => el("button", { type: "button", class: "secundario", texto: String(i + 1), "aria-label": "Linha " + (i + 1), onclick: () => escolherVelocidade(alvo, baud) })));
  const links = el("div", { class: "acoes", style: "padding-left:0;margin-top:10px" }, [
    el("button", { type: "button", class: "link-btn", texto: "Nenhuma saiu legível", onclick: () => nenhumaLegivel(alvo) }),
    el("button", { type: "button", class: "link-btn", texto: "Imprimir as linhas de novo", onclick: () => imprimirLinhas(alvo) }),
  ]);
  const grupo = el("fieldset", {}, [el("legend", { texto: "Olhe o papel. Qual número saiu com letras normais?" }), el("p", { texto: "Cada linha começa com \"Linha\" e o número." }), numeros, links]);
  aviso({ tipo: "info", titulo: "Linhas enviadas para a " + alvo, conteudo: grupo });
}

async function escolherVelocidade(alvo, baud) {
  cfgAtual = await window.api.definirVelocidade(alvo, baud);
  faixaLocal = null;
  mostrarVelocidade(cfgAtual);
  aviso({ tipo: "ok", titulo: "Impressora configurada na " + alvo, texto: "Esta impressora não avisa quando o papel acaba. Confira a bobina de vez em quando." });
}

function nenhumaLegivel(alvo) {
  faixaLocal = ["erro", "falha", "Impressora não configurada", ""];
  faixa(...faixaLocal);
  $("avancado").open = true;
  aviso({
    tipo: "falha", titulo: "Nenhuma linha saiu legível", texto: "Antes de tentar de novo, confira:",
    lista: [
      "A impressora está ligada, com papel e com a tampa fechada.",
      "O cabo está bem encaixado nos dois lados.",
      "A porta escolhida é a da impressora. Desconecte o cabo e clique em Atualizar: a porta que sumir da lista é a dela.",
      "Nenhum outro programa está usando a impressora.",
    ],
    acoes: [{ rotulo: "Imprimir as 5 linhas de novo", acao: () => imprimirLinhas(alvo) }],
  });
}

// ---------- Teste de impressao ----------
async function testar() {
  if (ocupado) return;
  await window.api.salvarConfig(montarCfgDaUI());
  cfgAtual = await window.api.carregarConfig();
  travar(true);
  let r;
  try { r = await window.api.testeImpressao(); } finally { travar(false); }
  if (!r.ok) {
    log("Falha no teste: " + r.mensagem);
    const t = TITULOS_FALHA[r.estado];
    const [titulo, texto] = t ? t(porta()) : ["O teste não foi impresso", r.mensagem];
    aviso({ tipo: "falha", titulo, texto });
    return;
  }
  log("Teste enviado à impressora.");
  aviso({
    tipo: "info", titulo: "Teste enviado. Saiu certinho no papel?", texto: "Confira se o cupom saiu inteiro, com letras normais e acentos.",
    acoes: [
      { rotulo: "Sim, saiu certo", classe: "primario", acao: () => aviso({ tipo: "ok", titulo: "Pronto. Os próximos pedidos saem nesta impressora." }) },
      { rotulo: "Não saiu", acao: naoSaiu },
    ],
  });
}

function naoSaiu() {
  const c = cfgAtual.conexao;
  if (c === "serial") {
    aviso({ tipo: "alerta", titulo: "Vamos achar a configuração certa", texto: "Quando o cupom sai em branco ou com letras estranhas, quase sempre a velocidade da porta está diferente da impressora. O agente vai conferir sozinho." });
    setTimeout(procurar, 1500);
  } else if (c === "rede") {
    aviso({ tipo: "alerta", titulo: "Confira a impressora de rede", texto: "Veja se o IP está certo e se a impressora está ligada na mesma rede deste computador." });
  } else {
    aviso({ tipo: "alerta", titulo: "Confira a impressora escolhida", texto: "Veja se o nome escolhido é o da impressora térmica e se ela está ligada." });
  }
}

// ---------- Login / carregar ----------
async function carregar() {
  const st = await window.api.authStatus();
  if (st.logado) { mostrarApp(st); } else { $("telaLogin").hidden = false; $("telaApp").hidden = true; }
}

async function mostrarApp(st) {
  $("telaLogin").hidden = true; $("telaApp").hidden = false;
  $("nomeRest").textContent = st.nome || "Restaurante";
  $("emailRest").textContent = st.email || "";
  const cfg = await window.api.carregarConfig();
  cfgAtual = cfg;
  $("conexao").value = cfg.conexao; aplicarConexao(cfg.conexao);
  $("alvoRede").value = cfg.conexao === "rede" ? cfg.alvo : "";
  $("corte").value = cfg.corte; $("semAcento").checked = cfg.semAcento;
  $("viaCozinha").checked = cfg.vias.cozinha; $("viaCupom").checked = cfg.vias.cupom; $("copias").value = cfg.copias;
  mostrarVelocidade(cfg);
  if (cfg.conexao !== "rede") {
    // Ja deixa a impressora salva selecionada (Salvar antes da lista chegar nao grava alvo vazio).
    if (cfg.alvo) $("alvoLista").replaceChildren(el("option", { value: cfg.alvo, texto: cfg.alvo, selected: "" }));
    await listarPortas(cfg.alvo).catch(() => {});
    mostrarEstadoSerial(cfg);
  }
}

function montarCfgDaUI() {
  const conexao = $("conexao").value;
  const alvo = conexao === "rede" ? $("alvoRede").value : ($("alvoLista").value || "");
  // A velocidade so muda pelo Avancado/assistente; aqui mantem a gravada.
  return { conexao, alvo, baud: (cfgAtual && cfgAtual.baud) || 9600, corte: $("corte").value, semAcento: $("semAcento").checked,
    vias: { cozinha: $("viaCozinha").checked, cupom: $("viaCupom").checked }, copias: parseInt($("copias").value, 10) || 1 };
}

// Servidor fixo (produção) — sem campo na UI. Se um dia mudar, é aqui.
const API_BASE = "https://bot-restaurante.fly.dev";
async function fazerLogin() {
  $("erroLogin").textContent = "";
  try { const s = await window.api.login(API_BASE, $("email").value, $("senha").value); s.email = $("email").value; mostrarApp(s); }
  catch (e) { $("erroLogin").textContent = e.message || "Falha no login."; }
}
$("btnLogin").addEventListener("click", fazerLogin);
// Enter em qualquer campo do login envia.
["email", "senha"].forEach((id) => $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") fazerLogin(); }));
$("btnSair").addEventListener("click", async () => { await window.api.sair(); location.reload(); });

$("conexao").addEventListener("change", async (e) => {
  aplicarConexao(e.target.value);
  aviso(null);
  $("alvoLista").replaceChildren();
  await listarPortas(cfgAtual && cfgAtual.conexao === e.target.value ? cfgAtual.alvo : "");
  mostrarEstadoSerial(cfgAtual);
});
$("btnAtualizar").addEventListener("click", async () => {
  await listarPortas();
  const n = [...$("alvoLista").options].filter((o) => o.value && !/não encontrada/.test(o.textContent)).length;
  const serialSel = $("conexao").value === "serial";
  log(n ? (n + (serialSel ? " porta(s) encontrada(s)." : " impressora(s) encontrada(s).")) : (serialSel ? "Nenhuma porta encontrada." : "Nenhuma impressora encontrada."));
});
$("alvoLista").addEventListener("change", () => {
  if ($("conexao").value === "serial") procurar();
  else aviso(null);
});
$("btnProcurar").addEventListener("click", procurar);
$("btnTeste").addEventListener("click", testar);
$("btnSalvar").addEventListener("click", async () => {
  await window.api.salvarConfig(montarCfgDaUI());
  cfgAtual = await window.api.carregarConfig();
  log("Configuração salva.");
  const b = $("btnSalvar"); b.textContent = "Salvo"; setTimeout(() => { b.textContent = "Salvar"; }, 1500);
});
$("velocidade").addEventListener("change", async (e) => {
  const alvo = $("alvoLista").value;
  if (!alvo) return;
  if (e.target.value === "auto") { procurar(); return; }
  cfgAtual = await window.api.definirVelocidade(alvo, parseInt(e.target.value, 10));
  faixaLocal = null;
  aviso({ tipo: "info", titulo: "Velocidade definida em " + cfgAtual.baud, texto: "Escolhida à mão, o agente não confere papel e tampa antes de imprimir. Use Imprimir teste para conferir." });
});

window.api.onLog(log);
window.api.onBusca((p) => { if (window.__progresso) window.__progresso(p); });
window.api.onStatus((s) => {
  // Sessão expirada (refresh morto) → volta à tela de login em vez de ficar em "Erro 401".
  if (s.tipo === "deslogado") { $("telaLogin").hidden = false; $("telaApp").hidden = true; return; }
  if (faixaLocal) { faixa(...faixaLocal); return; }
  const f = faixaDoStatus(s);
  if (f) faixa(...f);
});

carregar();
