    // ====== Estado do wizard ======
    let token = null;   // token de sessão após o login da Etapa 1
    let cfg = null;     // config do tenant (GET após login; mutada e salva por etapa)
    let stepAtual = 1;

    const DIAS = [
      ["seg", "Segunda"], ["ter", "Terça"], ["qua", "Quarta"], ["qui", "Quinta"],
      ["sex", "Sexta"], ["sab", "Sábado"], ["dom", "Domingo"],
    ];
    const NOMES = ["Conta", "Dados", "Horário", "Entrega"];
    const $ = (id) => document.getElementById(id);
    const authHeaders = () => ({ "Content-Type": "application/json", Authorization: "Bearer " + token });
    // Moeda: máscara/leitura via util compartilhado (window.Dinheiro — dinheiro.js).

    function toggleSenha(inputId, btnId) {
      const inp = $(inputId);
      $(btnId).setAttribute("aria-pressed", String(inp.type === "password"));
      const isHidden = inp.type === "password";
      inp.type = isHidden ? "text" : "password";
      $(btnId + "-icon").innerHTML = isHidden
        ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
        : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
    }

    // A ilustração acompanha a configuração, sem salvar dados no navegador.
    const cenas = [
      ["Seu negócio.", "Do seu jeito.", "store", "Cardápio digital", "left"],
      ["Onde fica", "sua loja?", "map-pin", "Local de atendimento", "center"],
      ["De segunda", "a domingo.", "clock", "Funcionamento", "right"],
      ["Do balcão", "até a porta.", "bike", "Entrega e retirada", "left"]
    ];

    function atualizarResumo() {
      $("loja").textContent = $("nome").value.trim() || cfg?.restaurante?.nome || "Seu restaurante";
      let linhas;
      if (stepAtual === 1) {
        linhas = ["Pedido #042", "1x Risoto da casa\n1x Suco de laranja", "Total   R$ 42,90"];
      } else if (stepAtual === 2) {
        linhas = ["Endereço", ($("wizLogradouro").value || "Rua das Flores").slice(0, 18) + "\n" +
          ($("wizCidade").value || "São Paulo").slice(0, 18), $("wizUf").value.toUpperCase() || "SP"];
      } else if (stepAtual === 3) {
        const dias = DIAS.filter(([dia]) => !$("wh_fechado_" + dia).checked);
        const [dia, nome] = dias[0] || [];
        linhas = ["Atendimento", dia ? nome + "\n" + $("wh_abre_" + dia).value + " às " +
          $("wh_fecha_" + dia).value : "Nenhum dia aberto", dias.length === 1 ? "1 dia aberto" : dias.length + " dias abertos"];
      } else {
        const taxa = Dinheiro.valor("wizTaxa");
        const texto = taxa ? Dinheiro.comPrefixo(taxa) : "Grátis";
        $("taxaNota").textContent = taxa ? "Taxa por entrega de " + texto + "." : "Com a taxa em R$ 0,00, a entrega é grátis.";
        const n = document.querySelectorAll("#wizPagamentos input:checked").length;
        linhas = ["Entrega fixa", "Taxa de entrega\n" + texto, n === 1 ? "1 forma de pagar" : n + " formas de pagar"];
      }
      ["cupom", "itens", "total"].forEach((id, i) => $(id).textContent = linhas[i]);
    }

    // ====== Navegação entre etapas ======
    function irPara(n) {
      const mudou = n !== stepAtual;
      stepAtual = n;
      const [frase, destaque, icone, resumo, posicao] = cenas[n - 1];
      $("frase").textContent = frase;
      $("destaque").textContent = destaque;
      $("sinal").innerHTML = '<svg><use href="#ico-' + icone + '"/></svg>';
      $("resumo").textContent = resumo;
      $("foto").style.objectPosition = posicao;
      for (let i = 1; i <= 4; i++) $("step" + i).style.display = i === n ? "" : "none";
      $("wizEtapaLabel").textContent = `Etapa ${n} de 4`;
      $("wizEtapaNome").textContent = NOMES[n - 1];
      document.querySelectorAll(".wiz-bar").forEach((b, i) => b.classList.toggle("ativa", i < n));
      if (n === 3) renderHorariosWiz();
      if (n === 4) renderEntregaWiz();
      atualizarResumo();
      if (n === 1) btn.disabled = false;
      else $("erro" + n).textContent = "";
      if (mudou) {
        $("step" + n).querySelector("h1").focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
    }

    // ====== Persistência (reusa PUT /api/config do painel) ======
    async function salvarConfig() {
      const botoes = document.querySelectorAll("#step" + stepAtual + " button");
      botoes.forEach(b => b.disabled = true);
      try {
        const r = await fetch("/api/config", { method: "PUT", headers: authHeaders(), body: JSON.stringify(cfg) });
        return r.ok;
      } catch (e) { return false; }
      finally { botoes.forEach(b => b.disabled = false); }
    }

    // Fim do onboarding: vai para o checkout próprio (cartão + trial de 7 dias).
    // Se o cliente abandonar, o gate de assinatura no painel pede a ativação.
    function irParaPlano() {
      location.href = "checkout.html";
    }

    // ====== ETAPA 1 — cadastro + login (lógica atual, só envolvida no wizard) ======
    const btn  = $("btnCadastrar");
    const erro = $("erro");

    async function cadastrar(e) {
      e.preventDefault();
      if (btn.disabled) return;
      erro.textContent = "";
      const nome   = $("nome").value.trim();
      const email  = $("email").value.trim();
      const senha  = $("senha").value;
      const senha2 = $("senha2").value;

      const problemas = [
        ["nome", !nome && "Informe o nome do estabelecimento."],
        ["email", (!email || !$("email").validity.valid) && "Informe um e-mail válido."],
        ["senha", senha.length < 6 && "Use pelo menos 6 caracteres."],
        ["senha2", (!senha2 || senha !== senha2) && "Repita a mesma senha."],
        ["aceiteTermos", !$("aceiteTermos").checked && "Aceite os termos e a política para continuar."]
      ];
      if (!validarCampos(problemas)) return;
      btn.disabled = true;
      btn.textContent = "Criando conta...";

      try {
        const r = await fetch("/api/cadastro", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nome, email, senha, aceite: true, versaoTermos: $("aceiteTermos").dataset.termosVersao }),
        });
        const data = await r.json();
        if (!r.ok) {
          // Conta completa já existe → tenta logar com a senha e retomar de onde parou.
          if (/j[áa] cadastrado/i.test(data.erro || "")) {
            const reab = await tentarRetomarComLogin(email, senha);
            if (reab) return; // retomou o wizard ou foi pro painel
            erro.textContent = "E-mail já cadastrado. Entre com sua senha para continuar.";
            btn.disabled = false; btn.textContent = "Criar conta e continuar →";
            return;
          }
          erro.textContent = data.erro || "Erro ao criar conta.";
          btn.disabled = false; btn.textContent = "Criar conta e continuar →";
          return;
        }

        // Login automático (idêntico ao fluxo atual)
        const lr = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, senha }),
        });
        const ld = await lr.json();
        if (!lr.ok) { erro.textContent = "Conta criada, mas falha ao entrar. Faça login."; btn.disabled = false; btn.textContent = "Criar conta e continuar →"; return; }

        token = ld.token; // access token em memória; a sessão (refresh) veio no cookie do /api/login

        // Carrega a config limpa do tenant recém-criado (mutada e salva nas próximas etapas)
        const cr = await fetch("/api/config", { headers: authHeaders() });
        if (!cr.ok) throw new Error();
        cfg = await cr.json();
        $("senha").value = $("senha2").value = "";
        irPara(2);
      } catch (e) {
        erro.textContent = "Erro ao conectar ao servidor.";
        btn.disabled = false;
        btn.textContent = "Criar conta e continuar →";
      }
    }

    // Conta já existe: loga com a senha digitada e retoma o wizard (ou vai ao
    // painel se o onboarding já terminou). Retorna true se conseguiu seguir.
    async function tentarRetomarComLogin(email, senha) {
      try {
        const lr = await fetch("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, senha }),
        });
        if (!lr.ok) return false; // senha não confere → deixa o chamador avisar
        const ld = await lr.json();
        if (ld.reaceiteNecessario) { location.replace("admin.html"); return true; }
        token = ld.token; // sessão (refresh) no cookie httpOnly; access token em memória
        if (ld.onboardingConcluido === false) {
          const cr = await fetch("/api/config", { headers: authHeaders() });
          cfg = await cr.json();
          cfg.onboarding = cfg.onboarding || { concluido: false, etapa: 2 };
          preencherDados();
          irPara(cfg.onboarding.etapa || 2);
        } else {
          location.href = "admin.html";
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    function limparCampo(input) {
      input.removeAttribute("aria-invalid");
      input.removeAttribute("aria-describedby");
      $(input.id + "Erro")?.remove();
    }

    function validarCampos(campos) {
      let primeiro;
      for (const [id, mensagem] of campos) {
        const input = $(id);
        limparCampo(input);
        if (!mensagem) continue;
        const aviso = document.createElement("small");
        aviso.className = "erro";
        aviso.id = id + "Erro";
        aviso.textContent = mensagem;
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", aviso.id);
        const campo = input.closest(".auth-campo");
        if (campo) campo.append(aviso);
        else input.closest(".auth-aceite").after(aviso);
        primeiro ||= input;
      }
      primeiro?.focus();
      return !primeiro;
    }

    document.addEventListener("input", ({ target }) => {
      if (target.hasAttribute("aria-invalid")) limparCampo(target);
      atualizarResumo();
    });
    $("formCadastro").addEventListener("submit", cadastrar);

    // ====== ETAPA 2 — Dados (obrigatória) ======

    // Máscara/busca de CEP (ViaCEP) + composição vêm do util compartilhado.
    EnderecoCep.ligarBuscaCep({
      cep: "wizCep", hint: "wizCepHint",
      logradouro: "wizLogradouro", numero: "wizNumero",
      bairro: "wizBairro", cidade: "wizCidade", uf: "wizUf",
    });

    $("btnDados").addEventListener("click", async (e) => {
      const tel         = $("wizTel").value.trim();
      const cep         = $("wizCep").value.trim();
      const logradouro  = $("wizLogradouro").value.trim();
      const numero      = $("wizNumero").value.trim();
      const bairro      = $("wizBairro").value.trim();
      const complemento = $("wizComplemento").value.trim();
      const cidade      = $("wizCidade").value.trim();
      const uf          = $("wizUf").value.trim().toUpperCase();
      const e2 = $("erro2");
      e2.textContent = "";
      if (!validarCampos([
        ["wizTel", !tel && "Informe o telefone."],
        ["wizLogradouro", !logradouro && "Informe a rua ou avenida."],
        ["wizNumero", !numero && "Informe o número."],
        ["wizCidade", !cidade && "Informe a cidade."]
      ])) return;

      // Campos estruturados + string composta (a que o resto do sistema usa).
      Object.assign(cfg.restaurante, { telefone: tel, cep, logradouro, numero, bairro, complemento, cidade, uf });
      cfg.restaurante.endereco = EnderecoCep.comporEndereco({ logradouro, numero, bairro, complemento, cidade, uf, cep });
      marcarEtapa(3);

      const b = e.currentTarget;
      b.disabled = true; b.textContent = "Salvando...";
      const ok = await salvarConfig();
      b.disabled = false; b.textContent = "Continuar →";
      if (ok) irPara(3);
      else e2.textContent = "Não foi possível salvar. Tente de novo.";
    });

    // ====== ETAPA 3 — Horário (pulável) ======
    function renderHorariosWiz() {
      const tb = $("wizHorariosBody");
      if (tb.dataset.pronto) return; // monta uma vez (preserva edições ao voltar)
      tb.dataset.pronto = "1";
      const h = cfg.horarios || {};
      tb.innerHTML = "";
      for (const [key, label] of DIAS) {
        const d = h[key] || { abre: "11:00", fecha: "22:00", fechado: false };
        const fechado = !!d.fechado;
        const tr = document.createElement("tr");
        tr.className = "hor-linha" + (fechado ? " hor-fechado" : "");
        tr.innerHTML = `
          <td class="hor-dia" data-label="Dia">${label}</td>
          <td data-label="Abre"><input type="time" aria-label="Abertura, ${label}" id="wh_abre_${key}" class="hor-time" value="${d.abre || "11:00"}" ${fechado ? "disabled" : ""} /></td>
          <td data-label="Fecha"><input type="time" aria-label="Fechamento, ${label}" id="wh_fecha_${key}" class="hor-time" value="${d.fecha || "22:00"}" ${fechado ? "disabled" : ""} /></td>
          <td data-label="Fechado" class="hor-fechado-cel"><label class="switch"><input type="checkbox" aria-label="Fechado, ${label}" id="wh_fechado_${key}" ${fechado ? "checked" : ""} /></label></td>`;
        tb.appendChild(tr);
        tr.querySelector(`#wh_fechado_${key}`).addEventListener("change", (ev) => {
          const f = ev.target.checked;
          tr.querySelector(`#wh_abre_${key}`).disabled = f;
          tr.querySelector(`#wh_fecha_${key}`).disabled = f;
          tr.classList.toggle("hor-fechado", f);
        });
      }
    }
    function lerHorariosWiz() {
      const h = {};
      for (const [key] of DIAS) {
        h[key] = {
          abre:    ($("wh_abre_" + key)  || {}).value || "11:00",
          fecha:   ($("wh_fecha_" + key) || {}).value || "22:00",
          fechado: !!($("wh_fechado_" + key) || {}).checked,
        };
      }
      return h;
    }

    $("btnVoltar3").addEventListener("click", () => irPara(2));
    $("btnPularHorario").addEventListener("click", async () => {
      marcarEtapa(4);
      if (await salvarConfig()) irPara(4);
      else $("erro3").textContent = "Não foi possível salvar. Tente de novo.";
    });
    $("btnHorario").addEventListener("click", async (e) => {
      cfg.horarios = lerHorariosWiz();
      marcarEtapa(4);
      const b = e.currentTarget;
      b.disabled = true; b.textContent = "Salvando...";
      const ok = await salvarConfig();
      b.disabled = false; b.textContent = "Salvar e continuar →";
      if (ok) irPara(4);
      else $("erro3").textContent = "Não foi possível salvar. Tente de novo.";
    });

    // ====== ETAPA 4 — Entrega (pulável) ======
    function renderEntregaWiz() {
      if ($("wizPagamentos").childElementCount) return;
      Dinheiro.setValor("wizTaxa", cfg.atendimento.taxaEntrega || 0);
      Dinheiro.mascarar("wizTaxa");
      renderPagsWiz();
    }
    // Formas de pagamento: cards individuais (liga/desliga), igual ao painel.
    // Espelha public/pagamentos.js.
    const WIZ_FORMAS = ["Dinheiro", "PIX", "Cartão de Crédito", "Cartão de Débito"];
    const WIZ_CARTAO = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>';
    const WIZ_FORMA_ICONE = {
      "Dinheiro": '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>',
      "PIX": '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
      "Cartão de Crédito": WIZ_CARTAO,
      "Cartão de Débito": WIZ_CARTAO,
    };
    function renderPagsWiz() {
      const cont = $("wizPagamentos");
      cont.innerHTML = "";
      if (!Array.isArray(cfg.pagamentos)) cfg.pagamentos = [];
      const ligadas = new Set(cfg.pagamentos);
      WIZ_FORMAS.forEach((forma) => {
        const card = document.createElement("label");
        card.className = "cfg-pag-card" + (ligadas.has(forma) ? " on" : "");
        const ico = document.createElement("span");
        ico.className = "cfg-pag-ico";
        ico.innerHTML = WIZ_FORMA_ICONE[forma] || "";
        const texto = document.createElement("span");
        texto.className = "cfg-pag-texto";
        const nome = document.createElement("span");
        nome.className = "cfg-pag-nome";
        nome.textContent = forma;
        texto.appendChild(nome);
        const sw = document.createElement("span");
        sw.className = "switch";
        const inp = document.createElement("input");
        inp.type = "checkbox";
        inp.checked = ligadas.has(forma);
        inp.addEventListener("change", () => {
          const set = new Set(cfg.pagamentos);
          if (inp.checked) set.add(forma); else set.delete(forma);
          cfg.pagamentos = WIZ_FORMAS.filter((f) => set.has(f)); // ordem canônica
          card.classList.toggle("on", inp.checked);
        });
        sw.appendChild(inp);
        card.appendChild(ico);
        card.appendChild(texto);
        card.appendChild(sw);
        cont.appendChild(card);
      });
    }

    $("btnVoltar4").addEventListener("click", () => irPara(3));
    $("btnPularEntrega").addEventListener("click", async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      concluirMarca();
      if (await salvarConfig()) return irParaPlano();
      b.disabled = false;
      $("erro4").textContent = "Não foi possível salvar. Tente de novo.";
    });
    $("btnEntrega").addEventListener("click", async (e) => {
      cfg.atendimento.taxaEntrega = Dinheiro.valor("wizTaxa");
      const b = e.currentTarget;
      b.disabled = true; b.textContent = "Salvando...";
      concluirMarca();
      const ok = await salvarConfig();
      if (ok) { irParaPlano(); return; }
      b.disabled = false; b.textContent = "Escolher plano →";
      $("erro4").textContent = "Não foi possível salvar. Tente de novo.";
    });

    // ====== Onboarding: progresso e retomada ======
    function marcarEtapa(n) {
      cfg.onboarding = cfg.onboarding || { concluido: false, etapa: 2 };
      cfg.onboarding.etapa = n;
      cfg.onboarding.concluido = false;
    }
    function concluirMarca() {
      cfg.onboarding = cfg.onboarding || { concluido: false, etapa: 4 };
      cfg.onboarding.concluido = true;
    }


    // Preenche a Etapa 2 a partir do config salvo (usado ao retomar o cadastro).
    function preencherDados() {
      const r = (cfg && cfg.restaurante) || {};
      $("wizTel").value = r.telefone || "";
      $("wizCep").value = r.cep || "";
      $("wizLogradouro").value = r.logradouro || "";
      $("wizNumero").value = r.numero || "";
      $("wizBairro").value = r.bairro || "";
      $("wizComplemento").value = r.complemento || "";
      $("wizCidade").value = r.cidade || "";
      $("wizUf").value = r.uf || "";
    }

    // Boot: se já há sessão (veio do login ou recarregou), retoma o wizard de onde
    // parou; se o onboarding já terminou, vai pro painel. Sem sessão → Etapa 1.
    async function boot() {
      // Recarregou a página: tenta a sessão pelo cookie httpOnly (refresh token).
      try {
        const rr = await fetch("/api/refresh", { method: "POST" });
        if (!rr.ok) { irPara(1); return; }
        const sessao = await rr.json();
        if (sessao.reaceiteNecessario) { location.replace("admin.html"); return; }
        token = sessao.token;
      } catch (e) { irPara(1); return; }
      try {
        const cr = await fetch("/api/config", { headers: authHeaders() });
        if (!cr.ok) { irPara(1); return; }
        cfg = await cr.json();
        cfg.onboarding = cfg.onboarding || { concluido: false, etapa: 2 };
        if (cfg.onboarding.concluido) { location.href = "admin.html"; return; }
        preencherDados();
        irPara(cfg.onboarding.etapa || 2);
      } catch (e) {
        irPara(1);
      }
    }
    $("wizNumero").addEventListener("focus", () => {
      for (const id of ["wizLogradouro", "wizCidade"]) {
        if ($(id).value && $(id).hasAttribute("aria-invalid")) limparCampo($(id));
      }
      atualizarResumo();
    });
    irPara(1);
    btn.disabled = true;
    boot();

    // Abre Termos/Privacidade em modal (iframe) sem tirar o usuário do cadastro.
    // Fonte única de verdade: carrega a própria página em modo ?embed (sem nav/footer).
    (function () {
      const modal = document.getElementById("docModal");
      const frame = document.getElementById("docModalFrame");
      const loading = document.getElementById("docModalLoading");
      const titulo = document.getElementById("docModalTitulo");
      let ultimoFoco = null;
      let carregado = "";

      function abrir(doc) {
        const src = (doc === "privacidade" ? "privacidade.html" : "termos.html") + "?embed=1";
        titulo.textContent = doc === "privacidade" ? "Política de Privacidade" : "Termos de Uso";
        if (carregado !== src) {
          loading.style.display = "flex";
          frame.style.visibility = "hidden";
          frame.src = src;
          carregado = src;
        }
        ultimoFoco = document.activeElement;
        modal.showModal();
        document.body.style.overflow = "hidden";
        document.getElementById("docModalX").focus();
      }
      function fechar() {
        modal.close();
        document.body.style.overflow = "";
        if (ultimoFoco && ultimoFoco.focus) ultimoFoco.focus();
      }

      frame.addEventListener("load", function () {
        if (!frame.src || frame.src === "about:blank") return;
        // Um link interno pode ter trocado o documento sem reabrir o diálogo.
        const pagina = frame.contentDocument?.location.pathname.split("/").pop();
        if (pagina === "termos.html" || pagina === "privacidade.html") {
          carregado = pagina + "?embed=1";
          titulo.textContent = pagina === "privacidade.html" ? "Política de Privacidade" : "Termos de Uso";
          frame.title = titulo.textContent;
        }
        loading.style.display = "none";
        frame.style.visibility = "visible";
      });

      document.querySelectorAll("[data-doc]").forEach(function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          abrir(a.getAttribute("data-doc"));
        });
      });
      document.getElementById("docModalX").addEventListener("click", fechar);
      document.getElementById("docModalFechar").addEventListener("click", fechar);
      document.getElementById("docModalAceitar").addEventListener("click", function () {
        const cb = document.getElementById("aceiteTermos");
        if (cb) { cb.checked = true; limparCampo(cb); }
        fechar();
      });
      modal.addEventListener("click", function (e) { if (e.target === modal) fechar(); });
      modal.addEventListener("cancel", fechar);
    })();

// ============================================================
// Bindings sem handlers inline (CSP): form sem onsubmit, botoes de senha sem onclick.
// ============================================================
document.getElementById("olhoSenha").addEventListener("click", function () { toggleSenha("senha", "olhoSenha"); });
document.getElementById("olhoSenha2").addEventListener("click", function () { toggleSenha("senha2", "olhoSenha2"); });
