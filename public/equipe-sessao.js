// ============================================================
// Equipe: quem está usando o painel (identificação por nome e PIN).
//
// Com a Equipe ligada, o servidor responde 428 `identificacao_necessaria` a
// qualquer rota enquanto ninguém se identificou neste aparelho (D-02, D-15).
// O `api()` do app.js passa a requisição por `comIdentificacao`: abre o modal,
// espera a pessoa entrar e reenvia a MESMA requisição. A página não recarrega,
// então o que estava montado na tela (o carrinho do PDV, um formulário) fica.
//
// Lógica pura (testável no Node): filtrarPessoas, mensagemIdentificacao,
// iniciais, criarPortao e comIdentificacao.
// Dual-mode: window.EquipeSessao no browser, module.exports no Node.
// ============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.EquipeSessao = api;
})(this, function () {
  const PIN_TAMANHO = 6;
  const MAX_TENTATIVAS = 5; // espelha src/equipe-pin.js
  const FUSO = "America/Sao_Paulo";

  function semAcento(texto) {
    return String(texto == null ? "" : texto)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase();
  }

  // Trecho do nome, sem acento e sem caixa. Termo vazio devolve todos.
  function filtrarPessoas(lista, termo) {
    const t = semAcento(termo).trim();
    if (!t) return (lista || []).slice();
    return (lista || []).filter((p) => semAcento(p.nome).includes(t));
  }

  // Nome igual (sem acento e sem caixa) ou um único achado; senão, ninguém.
  function resolverPessoa(lista, termo) {
    const t = semAcento(termo).trim();
    if (!t) return null;
    const igual = (lista || []).find((p) => semAcento(p.nome).trim() === t);
    if (igual) return igual;
    const achados = filtrarPessoas(lista, termo);
    return achados.length === 1 ? achados[0] : null;
  }

  function iniciais(nome) {
    const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return "";
    const primeira = partes[0][0];
    const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
    return (primeira + ultima).toUpperCase();
  }

  function hora(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO }).format(d);
  }

  // Resposta do POST /api/equipe/identificar (ou a pessoa bloqueada da lista)
  // vira { tipo: "bloqueio" | "erro", texto }.
  function mensagemIdentificacao(r) {
    const d = r || {};
    if (d.bloqueado || d.bloqueadoAte) {
      const h = d.bloqueadoAte ? hora(d.bloqueadoAte) : "";
      const quem = d.nome ? d.nome + " está bloqueado" : "Este nome está bloqueado";
      return {
        tipo: "bloqueio",
        texto: quem + (h ? " até " + h : "") + ". Foram " + MAX_TENTATIVAS +
          " PINs errados seguidos. Peça ao Admin para desbloquear na tela Equipe ou escolha outro nome.",
      };
    }
    if (typeof d.tentativas === "number") {
      const restam = Math.max(MAX_TENTATIVAS - d.tentativas, 0);
      return {
        tipo: "erro",
        texto: restam === 1
          ? "PIN incorreto. Resta 1 tentativa antes do bloqueio."
          : "PIN incorreto. Restam " + restam + " tentativas antes do bloqueio.",
      };
    }
    return { tipo: "erro", texto: d.erro || "Não foi possível identificar. Tente de novo." };
  }

  // Um modal para muitos pedidos: quem chega enquanto ele está aberto recebe a
  // mesma promessa. Resolvida, a próxima chamada abre de novo.
  function criarPortao(abrir) {
    let pendente = null;
    return function () {
      if (!pendente) {
        let aberto;
        try { aberto = abrir(); } catch (e) { aberto = Promise.reject(e); }
        pendente = Promise.resolve(aberto).finally(() => { pendente = null; });
      }
      return pendente;
    };
  }

  async function precisaIdentificar(r) {
    if (!r || r.status !== 428) return false;
    const corpo = await r.clone().json().catch(() => ({}));
    return corpo && corpo.codigo === "identificacao_necessaria";
  }

  // Sobe a cada identificação que deu certo neste aparelho.
  let identificacoes = 0;
  function versaoIdentificacao() { return identificacoes; }

  // `fazer` repete a requisição; `pedir` abre o modal e resolve true quando a
  // pessoa entrou. Um reenvio só: se o servidor ainda pedir, a resposta volta.
  // Uma requisição que saiu antes da identificação terminar volta com 428
  // atrasado: se alguém se identificou nesse meio-tempo, só repete, sem modal.
  async function comIdentificacao(fazer, pedir, versao = versaoIdentificacao) {
    const antes = versao();
    const r = await fazer();
    if (!(await precisaIdentificar(r))) return r;
    if (versao() !== antes) return fazer();
    const identificou = await pedir();
    if (!identificou) return r;
    return fazer();
  }

  // Aba do menu → permissões que a abrem (qualquer uma basta). Segue o mapa de
  // rotas da D-32: a tela aparece para quem o servidor deixa usar. Clientes
  // abre por clientes.ver ou receber.ver (Contas a Receber mora nela).
  const ABAS = [
    { aba: "dashboard", permissoes: ["dashboard.ver"] },
    { aba: "pedidos", permissoes: ["pedidos.ver"] },
    { aba: "pdv", permissoes: ["pdv.operar"] },
    { aba: "mesas", permissoes: ["mesas.operar"] },
    { aba: "caixa", permissoes: ["caixa.ver"] },
    { aba: "cardapio", permissoes: ["cardapio.editar"] },
    { aba: "categorias", permissoes: ["cardapio.editar"] },
    { aba: "complementos", permissoes: ["cardapio.editar"] },
    { aba: "estoque", permissoes: ["estoque.ver"] },
    { aba: "clientes", permissoes: ["clientes.ver", "receber.ver"] },
    { aba: "equipe", permissoes: ["equipe.gerenciar"] },
    { aba: "receber", permissoes: ["receber.ver"] },
    { aba: "relatorios", permissoes: ["relatorios.ver"] },
    { aba: "config", permissoes: ["configuracoes.editar"] },
    { aba: "simulador", permissoes: ["configuracoes.editar"] },
    { aba: "assinatura", permissoes: ["assinatura.gerenciar"] },
  ];
  // A lista vem do servidor: ["*"] é o dono do e-mail (Equipe desligada) e o
  // Admin recebe o catálogo inteiro. As exclusivas do Admin nunca chegam a outro
  // papel (normalizarPermissoes), então o menu confia no que recebeu.
  function abasPermitidas(permissoes) {
    const lista = permissoes || [];
    const tudo = lista.indexOf("*") >= 0;
    return ABAS.filter((a) => tudo || a.permissoes.some((p) => lista.indexOf(p) >= 0)).map((a) => a.aba);
  }

  // ------------------------------------------------------------
  // Autorização na hora (D-26): 403 `autorizacao_necessaria` abre o modal, quem
  // pode liberar digita o próprio PIN e a MESMA ação volta com
  // `autorizacao: { usuarioId, pin }` no corpo.
  // ------------------------------------------------------------
  const TEXTO_ACAO = {
    cancelar: "Cancelar",
    estornar: "Estornar recebimento",
    estornar_receber: "Estornar baixa de conta",
    sangria: "Sangria do caixa",
    aprazo_vencido: "A Prazo com conta vencida",
    aprazo_limite: "A Prazo acima do limite",
    assumir_caixa: "Assumir o caixa",
    fechar_caixa_outro: "Fechar o caixa de outra pessoa",
  };

  // Com o alvo que o servidor manda no 403 (P-08), o texto diz qual pedido.
  const TEXTO_ACAO_ALVO = {
    "cancelar:pedido": "Cancelar pedido #",
    "cancelar:item": "Cancelar item do pedido #",
    "estornar:pedido": "Estornar recebimento do pedido #",
  };

  function textoAcao(info) {
    const d = info || {};
    if (d.acao === "desconto") return typeof d.pct === "number" ? "Desconto de " + d.pct + "%" : "Desconto acima do limite";
    const alvo = d.alvo || {};
    // Caixa de outra pessoa: o alvo traz o nome de quem responde por ele.
    if (alvo.tipo === "caixa" && alvo.nome && (d.acao === "assumir_caixa" || d.acao === "fechar_caixa_outro")) {
      return (d.acao === "assumir_caixa" ? "Assumir o caixa de " : "Fechar o caixa de ") + alvo.nome;
    }
    const comAlvo = alvo.numero != null && TEXTO_ACAO_ALVO[d.acao + ":" + alvo.tipo];
    if (comAlvo) return comAlvo + alvo.numero;
    return TEXTO_ACAO[d.acao] || "Ação que pede autorização";
  }

  // Lista do "Quem autoriza": só quem pode liberar esta ação (P-04).
  function urlAutorizadores(info) {
    const d = info || {};
    if (!d.acao) return "/api/equipe/pessoas";
    return "/api/equipe/pessoas?acao=" + encodeURIComponent(d.acao) +
      (d.acao === "desconto" && typeof d.pct === "number" ? "&pct=" + d.pct : "");
  }

  function corpoComAutorizacao(corpo, autorizacao) {
    return Object.assign({}, corpo || {}, { autorizacao: { usuarioId: autorizacao.usuarioId, pin: autorizacao.pin } });
  }

  // "pin" e "bloqueio" e "nao_pode" deixam o modal aberto; "final" é o resultado
  // da ação (sucesso ou outro erro) e volta para quem chamou. 401 sem
  // `tentativas` é token vencido, que o api() renova.
  function classificarAutorizacao(status, corpo) {
    const d = corpo || {};
    if (status === 401 && typeof d.tentativas === "number") return "pin";
    if (status === 423) return "bloqueio";
    if (status === 403 && d.codigo !== "autorizacao_necessaria" && /autorizar/i.test(d.erro || "")) return "nao_pode";
    return "final";
  }

  // Estado de um modal aberto. O PIN sai do estado ANTES da resposta chegar.
  function criarAutorizacao(tentar) {
    const s = {
      usuarioId: null,
      pin: "",
      escolher(id) { s.usuarioId = id || null; },
      digitar(valor) { s.pin = String(valor == null ? "" : valor).replace(/\D/g, "").slice(0, PIN_TAMANHO); },
      async enviar() {
        if (!s.usuarioId || s.pin.length !== PIN_TAMANHO) return { tipo: "incompleto" };
        const aut = { usuarioId: s.usuarioId, pin: s.pin };
        s.pin = "";
        const r = await tentar(aut);
        const corpo = r && r.clone ? await r.clone().json().catch(() => ({})) : {};
        return { tipo: classificarAutorizacao(r && r.status, corpo), resposta: r, corpo };
      },
    };
    return s;
  }

  function respostaCancelada() {
    const corpo = { codigo: "autorizacao_cancelada", erro: "Nada foi enviado. Tudo continua como estava." };
    if (typeof Response === "function") {
      return new Response(JSON.stringify(corpo), { status: 403, headers: { "Content-Type": "application/json" } });
    }
    return { status: 403, ok: false, json: async () => corpo, clone() { return this; } };
  }

  // `enviar(corpo)` faz a requisição; `pedir(info, tentar)` abre o modal e
  // devolve a resposta final, ou null se a pessoa desistiu (Esc ou Voltar).
  async function comAutorizacao(enviar, corpo, pedir) {
    const r = await enviar(corpo);
    if (!r || r.status !== 403) return r;
    const info = await r.clone().json().catch(() => ({}));
    if (!info || info.codigo !== "autorizacao_necessaria") return r;
    const final = await pedir(info, (aut) => enviar(corpoComAutorizacao(corpo, aut)), corpo);
    return final || respostaCancelada();
  }

  // 401 é token vencido (renova e repete) ou PIN errado, que traz `tentativas`
  // e nunca se repete: cada repetição gastaria mais uma tentativa da pessoa.
  function deveRenovarSessao(status, corpo) {
    if (status !== 401) return false;
    if (corpo && corpo.codigo === "senha_incorreta") return false;
    return !(corpo && typeof corpo.tentativas === "number");
  }

  // Rastro visível (T-05.10, D-14, D-17): "Cancelado por Ana às 21:14, autorizado
  // por Bruno" ou "Lançado por Gil". Hora de São Paulo, qualquer que seja o fuso
  // da máquina. Com a Equipe desligada não aparece nada.
  function textoRastro(r, opcoes) {
    if (opcoes && opcoes.ligada === false) return "";
    const d = r || {};
    if (d.canceladoPor) {
      const quando = d.em ? hora(d.em) : "";
      return "Cancelado por " + d.canceladoPor + (quando ? " às " + quando : "") +
        (d.autorizadoPor ? ", autorizado por " + d.autorizadoPor : "");
    }
    return d.criadoPor ? "Lançado por " + d.criadoPor : "";
  }

  // Movimento do caixa (P-05): "por Carla" ou "por Carla, autorizado por Bruno".
  function textoMovimento(m, opcoes) {
    if (opcoes && opcoes.ligada === false) return "";
    const d = m || {};
    if (!d.atorNome) return "";
    return "por " + d.atorNome + (d.autorizadoPorNome ? ", autorizado por " + d.autorizadoPorNome : "");
  }

  // Pedido do servidor ({ criadoPor: { nome } ... }) vira a entrada do textoRastro.
  function rastroDoPedido(p) {
    const nome = (x) => (x && x.nome) || "";
    const d = p || {};
    return { criadoPor: nome(d.criadoPor), canceladoPor: nome(d.canceladoPor), autorizadoPor: nome(d.cancelamentoAutorizadoPor), em: d.canceladoEm || null };
  }

  // Esqueci meu PIN (D-37): senha do e-mail da loja e o PIN novo. {} = válido.
  function validarRecuperacao(dados) {
    const d = dados || {};
    const erros = {};
    if (typeof d.senha !== "string" || !d.senha) erros.senha = "Digite a senha do e-mail da loja.";
    if (!new RegExp("^\\d{" + PIN_TAMANHO + "}$").test(String(d.pin == null ? "" : d.pin))) erros.pin = "O PIN novo tem 6 números.";
    return erros;
  }

  const puro = {
    deveRenovarSessao, resolverPessoa, validarRecuperacao, textoRastro, textoMovimento, rastroDoPedido,
    PIN_TAMANHO, MAX_TENTATIVAS, ABAS, filtrarPessoas, mensagemIdentificacao, iniciais, criarPortao,
    comIdentificacao, abasPermitidas, textoAcao, urlAutorizadores, corpoComAutorizacao, classificarAutorizacao, criarAutorizacao,
    comAutorizacao,
  };
  if (typeof document === "undefined") return puro;

  // ------------------------------------------------------------
  // Navegador: o modal #eqIdent
  // ------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  let opcoes = { requisitar: null, sair: null, nomeLoja: () => "", aoIdentificar: null };
  let pessoas = [];
  let escolhida = null;
  let resolver = null;
  let enviando = false;
  let carregandoPessoas = false;

  function configurar(o) {
    opcoes = Object.assign(opcoes, o || {});
  }

  function mostrarAviso(m) {
    const erro = $("eqIdentErro");
    const bloqueio = $("eqIdentBloqueio");
    erro.hidden = true;
    bloqueio.hidden = true;
    erro.querySelector("span").textContent = "";
    bloqueio.querySelector("span").textContent = "";
    if (!m) return;
    const alvo = m.tipo === "bloqueio" ? bloqueio : erro;
    alvo.querySelector("span").textContent = m.texto;
    alvo.hidden = false;
  }

  function bloqueada() {
    return !!(escolhida && escolhida.bloqueado);
  }

  function desenharCelulas(estado) {
    const valor = $("eqIdentPin").value;
    const foco = document.activeElement === $("eqIdentPin");
    document.querySelectorAll("#eqIdentCelulas .pin-cel").forEach((cel, i) => {
      cel.className = "pin-cel";
      if (estado === "travada") cel.classList.add("travada");
      else if (estado === "erro" && !valor) cel.classList.add("erro");
      else if (i < valor.length) cel.classList.add("cheia");
      else if (foco && i === valor.length) cel.classList.add("foco");
    });
  }

  function atualizarBotao() {
    const b = $("eqIdentEntrar");
    b.disabled = enviando || bloqueada() || !escolhida || $("eqIdentPin").value.length !== PIN_TAMANHO;
  }

  function desenharLista() {
    const lista = $("eqIdentLista");
    const termo = $("eqIdentNome").value;
    const achados = filtrarPessoas(pessoas, escolhida && escolhida.nome === termo ? "" : termo);
    lista.innerHTML = "";
    if (!achados.length) {
      const vazio = document.createElement("li");
      vazio.className = "eq-ident-vazio";
      vazio.textContent = carregandoPessoas ? "Carregando nomes…"
        : pessoas.length ? "Nenhum nome com esse trecho." : "Nenhuma pessoa ativa na equipe.";
      lista.appendChild(vazio);
      return;
    }
    achados.forEach((p, i) => {
      const li = document.createElement("li");
      li.id = "eqIdentOpcao" + i;
      li.setAttribute("role", "option");
      li.dataset.id = p.id;
      li.setAttribute("aria-selected", escolhida && escolhida.id === p.id ? "true" : "false");
      const ini = document.createElement("span");
      ini.className = "eq-ident-iniciais";
      ini.textContent = iniciais(p.nome);
      const nome = document.createElement("span");
      nome.className = "eq-ident-nome";
      nome.textContent = p.nome;
      li.append(ini, nome);
      if (p.bloqueado) {
        const tag = document.createElement("span");
        tag.className = "eq-ident-tag";
        tag.textContent = "Bloqueado";
        li.appendChild(tag);
      }
      li.addEventListener("mousedown", (e) => { e.preventDefault(); escolher(p); });
      lista.appendChild(li);
    });
  }

  function abrirLista(abrir) {
    const lista = $("eqIdentLista");
    lista.hidden = !abrir;
    $("eqIdentNome").setAttribute("aria-expanded", abrir ? "true" : "false");
    if (abrir) desenharLista();
  }

  function escolher(p) {
    escolhida = p;
    $("eqIdentNome").value = p.nome;
    abrirLista(false);
    $("eqIdentPin").value = "";
    if (p.bloqueado) {
      mostrarAviso(mensagemIdentificacao({ bloqueado: true, nome: p.nome }));
      desenharCelulas("travada");
    } else {
      mostrarAviso(null);
      $("eqIdentPin").focus();
      desenharCelulas();
    }
    atualizarBotao();
  }

  async function carregarPessoas() {
    pessoas = [];
    carregandoPessoas = true;
    try {
      const r = await opcoes.requisitar("GET", "/api/equipe/pessoas");
      const d = r && r.ok ? await r.json() : null;
      pessoas = (d && d.pessoas) || [];
      if (!r || !r.ok) mostrarAviso({ tipo: "erro", texto: "Não foi possível carregar os nomes. Feche e tente de novo." });
    } catch (_) {
      mostrarAviso({ tipo: "erro", texto: "Sem conexão com o servidor. Confira a internet e tente de novo." });
    } finally {
      carregandoPessoas = false;
      // A lista pode ter aberto no foco, antes de os nomes chegarem.
      if (!$("eqIdentLista").hidden) desenharLista();
    }
  }

  async function entrar() {
    if (enviando || !escolhida || bloqueada()) return;
    const pin = $("eqIdentPin").value;
    if (pin.length !== PIN_TAMANHO) return;
    enviando = true;
    atualizarBotao();
    $("eqIdentEntrar").textContent = "Entrando…";
    // O PIN sai do campo antes da resposta: não fica na tela nem na memória.
    $("eqIdentPin").value = "";
    try {
      const r = await opcoes.requisitar("POST", "/api/equipe/identificar", { usuarioId: escolhida.id, pin });
      const d = r ? await r.json().catch(() => ({})) : {};
      if (r && r.ok) {
        fechar(true, d.usuario || null);
        return;
      }
      if (r && r.status === 423) {
        escolhida.bloqueado = true;
        mostrarAviso(mensagemIdentificacao({ bloqueado: true, nome: escolhida.nome, bloqueadoAte: d.bloqueadoAte }));
        desenharCelulas("travada");
      } else if (r && r.status === 404) {
        await carregarPessoas();
        escolhida = null;
        $("eqIdentNome").value = "";
        mostrarAviso({ tipo: "erro", texto: "Esse nome saiu da equipe. Escolha outro." });
        desenharCelulas();
      } else {
        mostrarAviso(mensagemIdentificacao(d));
        desenharCelulas("erro");
        $("eqIdentPin").focus();
      }
    } catch (_) {
      mostrarAviso({ tipo: "erro", texto: "Sem conexão com o servidor. Confira a internet e tente de novo." });
    } finally {
      enviando = false;
      $("eqIdentEntrar").textContent = "Entrar";
      atualizarBotao();
    }
  }

  function fechar(ok, usuario) {
    const d = $("eqIdent");
    if (d.open) d.close();
    document.body.classList.remove("eq-identificando");
    const r = resolver;
    resolver = null;
    if (ok) identificacoes++;
    if (ok && typeof opcoes.aoIdentificar === "function") opcoes.aoIdentificar(usuario);
    if (r) r(!!ok);
  }

  async function abrir() {
    const d = $("eqIdent");
    if (!d || typeof opcoes.requisitar !== "function") return false;
    escolhida = null;
    recPessoa = null;
    if ($("eqRecForm")) mostrarRecuperacao(false);
    $("eqIdentSub").textContent = "Digite seu nome e seu PIN para continuar.";
    $("eqIdentNome").value = "";
    $("eqIdentPin").value = "";
    $("eqIdentLoja").textContent = opcoes.nomeLoja() || "";
    mostrarAviso(null);
    abrirLista(false);
    desenharCelulas();
    atualizarBotao();
    document.body.classList.add("eq-identificando");
    const promessa = new Promise((r) => { resolver = r; });
    if (!d.open) d.showModal();
    await carregarPessoas();
    if (pessoas.length === 1 && !pessoas[0].bloqueado) escolher(pessoas[0]);
    else $("eqIdentNome").focus();
    return promessa;
  }

  const pedirIdentificacao = criarPortao(abrir);

  function moverDestaque(passo) {
    const itens = Array.from(document.querySelectorAll("#eqIdentLista [role=option]"));
    if (!itens.length) return;
    let i = itens.findIndex((li) => li.classList.contains("ativo"));
    itens.forEach((li) => li.classList.remove("ativo"));
    i = (i + passo + itens.length) % itens.length;
    itens[i].classList.add("ativo");
    itens[i].scrollIntoView({ block: "nearest" });
    $("eqIdentNome").setAttribute("aria-activedescendant", itens[i].id);
  }

  function ligarEventos() {
    const d = $("eqIdent");
    if (!d) return;
    // Identificar é obrigatório: Esc não fecha. A saída é "Sair da conta".
    d.addEventListener("cancel", (e) => e.preventDefault());

    const nome = $("eqIdentNome");
    nome.addEventListener("focus", () => abrirLista(true));
    nome.addEventListener("click", () => abrirLista(true));
    nome.addEventListener("blur", () => setTimeout(() => abrirLista(false), 120));
    nome.addEventListener("input", () => {
      if (escolhida && nome.value !== escolhida.nome) {
        escolhida = null;
        mostrarAviso(null);
        desenharCelulas();
      }
      abrirLista(true);
      atualizarBotao();
    });
    nome.addEventListener("keydown", (e) => {
      // Esc fecha só a lista de nomes (o modal não fecha: identificar é obrigatório).
      if (e.key === "Escape" && !$("eqIdentLista").hidden) {
        e.preventDefault();
        abrirLista(false);
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if ($("eqIdentLista").hidden) abrirLista(true);
        moverDestaque(e.key === "ArrowDown" ? 1 : -1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const ativo = document.querySelector("#eqIdentLista [role=option].ativo");
        const achados = filtrarPessoas(pessoas, nome.value);
        const alvo = ativo ? pessoas.find((p) => p.id === ativo.dataset.id) : achados.length === 1 ? achados[0] : null;
        if (alvo) escolher(alvo);
      }
    });

    const pin = $("eqIdentPin");
    pin.addEventListener("input", () => {
      if (!escolhida) {
        // Digitou o nome em vez de clicar na lista: vale se só uma pessoa bate.
        const p = resolverPessoa(pessoas, $("eqIdentNome").value);
        if (p) {
          escolhida = p;
          $("eqIdentNome").value = p.nome;
          abrirLista(false);
        }
      }
      if (bloqueada()) {
        pin.value = "";
        mostrarAviso(mensagemIdentificacao({ bloqueado: true, nome: escolhida.nome }));
        desenharCelulas("travada");
        return;
      }
      pin.value = pin.value.replace(/\D/g, "").slice(0, PIN_TAMANHO);
      if (pin.value) mostrarAviso(null);
      desenharCelulas();
      atualizarBotao();
      if (pin.value.length !== PIN_TAMANHO) return;
      if (escolhida) entrar();
      else mostrarAviso({ tipo: "erro", texto: "Escolha seu nome na lista." });
    });
    pin.addEventListener("focus", () => desenharCelulas(bloqueada() ? "travada" : undefined));
    pin.addEventListener("blur", () => desenharCelulas(bloqueada() ? "travada" : undefined));
    $("eqIdentCelulas").addEventListener("click", () => pin.focus());

    $("eqIdentForm").addEventListener("submit", (e) => { e.preventDefault(); entrar(); });
    $("eqIdentSair").addEventListener("click", () => { if (typeof opcoes.sair === "function") opcoes.sair(); });
  }

  // ------------------------------------------------------------
  // Navegador: Esqueci meu PIN, dentro do modal #eqIdent (T-05.08, D-37)
  // ------------------------------------------------------------
  let recPessoa = null;
  let recEnviando = false;

  function recErroCampo(campo, msg) {
    const input = $(campo === "senha" ? "eqRecSenha" : "eqRecPin");
    const p = $(campo === "senha" ? "eqRecSenhaErro" : "eqRecPinErro");
    p.textContent = msg || "";
    p.hidden = !msg;
    if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    if (campo === "senha") input.classList.toggle("invalido", !!msg);
    else recCelulas(msg ? "erro" : undefined);
  }

  function recErroGeral(msg) {
    const e = $("eqRecErro");
    e.querySelector("span").textContent = msg || "";
    e.hidden = !msg;
  }

  function recCelulas(estado) {
    const valor = $("eqRecPin").value;
    const foco = document.activeElement === $("eqRecPin");
    document.querySelectorAll("#eqRecCelulas .pin-cel").forEach((cel, i) => {
      cel.className = "pin-cel";
      if (estado === "erro" && !valor) cel.classList.add("erro");
      else if (i < valor.length) cel.classList.add("cheia");
      else if (foco && i === valor.length) cel.classList.add("foco");
    });
  }

  function mostrarRecuperacao(sim) {
    $("eqIdentForm").hidden = sim;
    $("eqRecForm").hidden = !sim;
    $("eqIdent").setAttribute("aria-labelledby", sim ? "eqRecTitulo" : "eqIdentTitulo");
    $("eqIdent").setAttribute("aria-describedby", sim ? "eqRecSub" : "eqIdentSub");
  }

  function abrirRecuperacao() {
    const p = escolhida || resolverPessoa(pessoas, $("eqIdentNome").value);
    if (!p) {
      mostrarAviso({ tipo: "erro", texto: "Escolha seu nome na lista antes." });
      $("eqIdentNome").focus();
      return;
    }
    recPessoa = p;
    $("eqRecPara").textContent = "PIN novo de " + p.nome;
    $("eqRecSenha").value = "";
    $("eqRecPin").value = "";
    recErroCampo("senha", "");
    recErroCampo("pin", "");
    recErroGeral("");
    mostrarRecuperacao(true);
    $("eqRecSenha").focus();
  }

  function voltarDaRecuperacao(pinSalvo) {
    $("eqRecSenha").value = "";
    $("eqRecPin").value = "";
    mostrarRecuperacao(false);
    if (recPessoa) {
      const p = pessoas.find((x) => x.id === recPessoa.id) || recPessoa;
      if (pinSalvo) p.bloqueado = false;
      escolher(p);
    }
    $("eqIdentSub").textContent = pinSalvo ? "PIN novo salvo. Digite o PIN novo para entrar." : "Digite seu nome e seu PIN para continuar.";
    recPessoa = null;
  }

  async function salvarRecuperacao() {
    if (recEnviando || !recPessoa) return;
    const senha = $("eqRecSenha").value;
    const pin = $("eqRecPin").value;
    const erros = validarRecuperacao({ senha, pin });
    recErroCampo("senha", erros.senha);
    recErroCampo("pin", erros.pin);
    recErroGeral("");
    if (erros.senha) { $("eqRecSenha").focus(); return; }
    if (erros.pin) { $("eqRecPin").focus(); return; }
    recEnviando = true;
    $("eqRecSalvar").disabled = true;
    $("eqRecSalvar").textContent = "Salvando…";
    // Senha e PIN saem dos campos antes da resposta: não ficam na tela.
    $("eqRecSenha").value = "";
    $("eqRecPin").value = "";
    recCelulas();
    try {
      const r = await opcoes.requisitar("POST", "/api/equipe/recuperar-pin", { usuarioId: recPessoa.id, senha, novoPin: pin });
      const d = r ? await r.json().catch(() => ({})) : {};
      if (r && r.ok) { voltarDaRecuperacao(true); return; }
      const msg = (d && d.erro) || "Não foi possível salvar o PIN novo. Tente de novo.";
      if (r && r.status === 401) { recErroCampo("senha", msg); $("eqRecSenha").focus(); }
      else if (/PIN/.test(msg) && !/Admin/.test(msg)) { recErroCampo("pin", msg); $("eqRecPin").focus(); }
      else recErroGeral(msg);
    } catch (_) {
      recErroGeral("Sem conexão com o servidor. Confira a internet e tente de novo.");
    } finally {
      recEnviando = false;
      $("eqRecSalvar").disabled = false;
      $("eqRecSalvar").textContent = "Salvar PIN novo";
    }
  }

  function ligarEventosRecuperacao() {
    if (!$("eqRecForm")) return;
    $("eqIdentEsqueci").addEventListener("click", abrirRecuperacao);
    $("eqRecVoltar").addEventListener("click", () => voltarDaRecuperacao(false));
    $("eqRecForm").addEventListener("submit", (e) => { e.preventDefault(); salvarRecuperacao(); });
    $("eqRecSenha").addEventListener("input", () => { if ($("eqRecSenhaErro").textContent) recErroCampo("senha", ""); });
    const pin = $("eqRecPin");
    pin.addEventListener("input", () => {
      pin.value = pin.value.replace(/\D/g, "").slice(0, PIN_TAMANHO);
      if ($("eqRecPinErro").textContent) recErroCampo("pin", "");
      recCelulas();
    });
    pin.addEventListener("focus", () => recCelulas());
    pin.addEventListener("blur", () => recCelulas());
    $("eqRecCelulas").addEventListener("click", () => pin.focus());
  }

  // ------------------------------------------------------------
  // Navegador: o modal #eqAut (autorização na hora)
  // ------------------------------------------------------------
  const BOTAO_ACAO = {
    cancelar: "Autorizar e cancelar",
    estornar: "Autorizar estorno",
    estornar_receber: "Autorizar estorno",
    sangria: "Autorizar sangria",
    desconto: "Autorizar desconto",
    aprazo_vencido: "Autorizar venda",
    aprazo_limite: "Autorizar venda",
    assumir_caixa: "Autorizar e assumir",
    fechar_caixa_outro: "Autorizar e fechar",
  };
  let aut = null; // { sessao, resolver, pessoas, rotuloBotao }

  function autAviso(m) {
    const erro = $("eqAutErro");
    const bloqueio = $("eqAutBloqueio");
    erro.hidden = true;
    bloqueio.hidden = true;
    if (!m) return;
    const alvo = m.tipo === "bloqueio" ? bloqueio : erro;
    alvo.querySelector("span").textContent = m.texto;
    alvo.hidden = false;
  }

  function autPessoa() {
    const id = $("eqAutQuem").value;
    return aut && aut.pessoas.find((p) => p.id === id);
  }

  function autCelulas(estado) {
    const valor = $("eqAutPin").value;
    const foco = document.activeElement === $("eqAutPin");
    document.querySelectorAll("#eqAutCelulas .pin-cel").forEach((cel, i) => {
      cel.className = "pin-cel";
      if (estado === "erro" && !valor) cel.classList.add("erro");
      else if (i < valor.length) cel.classList.add("cheia");
      else if (foco && i === valor.length) cel.classList.add("foco");
    });
  }

  function autBotao(enviando) {
    const p = autPessoa();
    const b = $("eqAutEnviar");
    b.disabled = !!enviando || !p || p.bloqueado || $("eqAutPin").value.length !== PIN_TAMANHO;
    b.textContent = enviando ? "Enviando…" : (aut ? aut.rotuloBotao : "Autorizar");
  }

  function autEscolheu() {
    const p = autPessoa();
    if (!aut) return;
    aut.sessao.escolher(p ? p.id : null);
    $("eqAutPin").value = "";
    $("eqAutPinRotulo").textContent = p ? "PIN de " + p.nome : "PIN de quem autoriza";
    autAviso(p && p.bloqueado ? mensagemIdentificacao({ bloqueado: true, nome: p.nome }) : null);
    autCelulas();
    autBotao();
  }

  function autLinha(rotulo, valor) {
    const div = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = rotulo;
    dd.textContent = valor;
    div.append(dt, dd);
    return div;
  }

  function autFechar(resposta) {
    const d = $("eqAut");
    if (d && d.open) d.close();
    $("eqAutPin").value = "";
    const atual = aut;
    aut = null;
    if (atual) atual.resolver(resposta || null);
  }

  async function pedirAutorizacao(info, tentar, corpo) {
    const d = $("eqAut");
    if (!d || typeof opcoes.requisitar !== "function") return null;
    if (aut) autFechar(null);
    const quem = typeof opcoes.pessoaAtual === "function" ? opcoes.pessoaAtual() : null;
    const promessa = new Promise((resolver) => {
      aut = { sessao: criarAutorizacao(tentar), resolver, pessoas: [], rotuloBotao: BOTAO_ACAO[info.acao] || "Autorizar" };
    });
    $("eqAutSub").textContent = (quem && quem.nome ? quem.nome.split(/\s+/)[0] : "Você") +
      " não tem permissão para esta ação. Quem pode liberar digita o próprio PIN aqui.";
    const resumo = $("eqAutResumo");
    resumo.innerHTML = "";
    resumo.appendChild(autLinha("Ação", textoAcao(info)));
    const c = corpo || {};
    const valor = Number(c.valor);
    if (Number.isFinite(valor) && valor > 0 && typeof opcoes.formatarDinheiro === "function") {
      resumo.appendChild(autLinha("Valor", opcoes.formatarDinheiro(valor)));
    }
    if (typeof c.motivo === "string" && c.motivo.trim()) resumo.appendChild(autLinha("Motivo", c.motivo.trim()));
    if (quem && quem.nome) resumo.appendChild(autLinha("Pedido por", quem.nome + (quem.papel ? " · " + quem.papel : "")));

    const sel = $("eqAutQuem");
    sel.innerHTML = '<option value="">Carregando nomes…</option>';
    $("eqAutPin").value = "";
    autAviso(null);
    autCelulas();
    autBotao();
    if (!d.open) d.showModal();
    try {
      const r = await opcoes.requisitar("GET", urlAutorizadores(info));
      const lista = r && r.ok ? ((await r.json()).pessoas || []) : [];
      if (aut) aut.pessoas = lista.filter((p) => !quem || p.nome !== quem.nome);
    } catch (_) { /* a lista vazia explica abaixo */ }
    if (aut) {
      sel.innerHTML = "";
      const vazio = document.createElement("option");
      vazio.value = "";
      vazio.textContent = aut.pessoas.length ? "Escolha quem autoriza" : "Ninguém disponível para autorizar";
      sel.appendChild(vazio);
      // Sem ninguém com a permissão, a saída é ajustar os papéis (P-04).
      if (!aut.pessoas.length) {
        autAviso({ texto: "Ninguém da equipe pode liberar esta ação. Peça a um Admin para ajustar os papéis em Equipe." });
      }
      aut.pessoas.forEach((p) => {
        const o = document.createElement("option");
        o.value = p.id;
        o.textContent = p.nome + (p.bloqueado ? " (bloqueado)" : "");
        sel.appendChild(o);
      });
      sel.focus();
    }
    return promessa;
  }

  async function autEnviar() {
    if (!aut) return;
    const p = autPessoa();
    aut.sessao.digitar($("eqAutPin").value);
    // O PIN sai do campo antes da resposta: só a sessão do envio o tem.
    $("eqAutPin").value = "";
    autBotao(true);
    let r;
    try {
      r = await aut.sessao.enviar();
    } catch (_) {
      autAviso({ tipo: "erro", texto: "Sem conexão com o servidor. Confira a internet e tente de novo." });
      autBotao();
      return;
    }
    if (!aut) return;
    if (r.tipo === "final") {
      const nome = p ? p.nome : "";
      autFechar(r.resposta);
      if (r.resposta && r.resposta.ok && nome && typeof opcoes.avisar === "function") opcoes.avisar("Autorizado por " + nome + ".");
      return;
    }
    if (r.tipo === "pin") {
      const restam = Math.max(MAX_TENTATIVAS - r.corpo.tentativas, 0);
      autAviso({ tipo: "erro", texto: "PIN incorreto. " + (p ? p.nome : "Essa pessoa") + " tem mais " + restam + (restam === 1 ? " tentativa." : " tentativas.") });
      autCelulas("erro");
    } else if (r.tipo === "bloqueio") {
      if (p) p.bloqueado = true;
      autAviso(mensagemIdentificacao({ bloqueado: true, nome: p && p.nome, bloqueadoAte: r.corpo.bloqueadoAte }));
      autCelulas();
    } else if (r.tipo === "nao_pode") {
      autAviso({ tipo: "erro", texto: (p ? p.nome + " não pode" : "Essa pessoa não pode") + " autorizar esta ação. Escolha outra pessoa." });
      autCelulas();
    }
    autBotao();
    $("eqAutPin").focus();
  }

  function ligarEventosAutorizacao() {
    const d = $("eqAut");
    if (!d) return;
    // Esc e Voltar fecham sem enviar nada (prancheta autorizacao).
    d.addEventListener("cancel", (e) => { e.preventDefault(); autFechar(null); });
    // Esc fecha sem enviar mesmo com o foco fora do modal (um aviso ou drawer
    // por baixo pode ter ficado com ele): captura antes de qualquer outro.
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !aut || !d.open) return;
      e.preventDefault();
      e.stopPropagation();
      autFechar(null);
    }, true);
    $("eqAutVoltar").addEventListener("click", () => autFechar(null));
    $("eqAutQuem").addEventListener("change", () => { autEscolheu(); if (autPessoa()) $("eqAutPin").focus(); });
    const pin = $("eqAutPin");
    pin.addEventListener("input", () => {
      pin.value = pin.value.replace(/\D/g, "").slice(0, PIN_TAMANHO);
      if (pin.value) autAviso(null);
      autCelulas();
      autBotao();
    });
    pin.addEventListener("focus", () => autCelulas());
    pin.addEventListener("blur", () => autCelulas());
    $("eqAutCelulas").addEventListener("click", () => pin.focus());
    $("eqAutForm").addEventListener("submit", (e) => { e.preventDefault(); autEnviar(); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ligarEventos);
    document.addEventListener("DOMContentLoaded", ligarEventosAutorizacao);
    document.addEventListener("DOMContentLoaded", ligarEventosRecuperacao);
  } else {
    ligarEventos();
    ligarEventosAutorizacao();
    ligarEventosRecuperacao();
  }

  return Object.assign({}, puro, { configurar, pedirIdentificacao, pedirAutorizacao });
});
