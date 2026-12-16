(() => {
  const token = new URLSearchParams(location.search).get("token");
  const form = document.getElementById("formReset");
  const senha = document.getElementById("senha");
  const repetir = document.getElementById("senha2");
  const botao = document.getElementById("btnReset");
  const erro = document.getElementById("erro");

  function finalizar(sucesso) {
    form.reset();
    form.hidden = true;
    document.getElementById("cadeado").setAttribute("hidden", "");
    document.getElementById(sucesso ? "concluido" : "invalido").removeAttribute("hidden");
    const titulo = document.getElementById("chamada");
    titulo.textContent = sucesso ? "Senha redefinida!" : "Link inválido ou expirado";
    document.getElementById("apoio").textContent = sucesso
      ? "Sua nova senha já está pronta. Você será levado à tela de login."
      : "Volte ao login e selecione “Esqueci minha senha” para receber um novo link por e-mail.";
    titulo.focus();
    if (sucesso) {
      const entrar = document.getElementById("entrar");
      entrar.textContent = "Entrar no painel";
      setTimeout(() => location.replace(entrar.href), 1800);
    }
  }

  if (!token) return finalizar(false);
  form.hidden = false;

  function aviso(campo, mensagem) {
    campo.setAttribute("aria-invalid", "true");
    document.getElementById(campo.id + "Erro").textContent = mensagem;
    campo.focus();
  }
  function limpar(campo) {
    campo.removeAttribute("aria-invalid");
    document.getElementById(campo.id + "Erro").textContent = "";
  }
  form.addEventListener("input", e => {
    limpar(e.target);
    if (e.target === senha) limpar(repetir);
    erro.textContent = "";
  });
  form.querySelectorAll(".olho").forEach(controle => {
    controle.addEventListener("click", () => {
      const campo = document.getElementById(controle.getAttribute("aria-controls"));
      campo.type = campo.type === "password" ? "text" : "password";
      controle.setAttribute("aria-pressed", String(campo.type === "text"));
    });
  });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (botao.disabled || form.hidden) return;
    erro.textContent = "";
    if (senha.value.length < 6) return aviso(senha, "A senha precisa ter pelo menos 6 caracteres.");
    if (senha.value !== repetir.value) return aviso(repetir, "As senhas não conferem. Digite a mesma senha nos dois campos.");

    botao.disabled = senha.readOnly = repetir.readOnly = true;
    botao.firstElementChild.textContent = "Salvando…";
    try {
      const resposta = await fetch("/api/redefinir-senha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, novaSenha: senha.value }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (resposta.ok && dados.ok === true) return finalizar(true);
      if (resposta.status === 400 && /^Link inválido/i.test(dados.erro)) return finalizar(false);
      erro.textContent = resposta.status === 429
        ? "Muitas tentativas. Aguarde alguns minutos antes de tentar novamente."
        : "Não foi possível redefinir a senha. Tente novamente ou peça outro link pelo login.";
    } catch {
      erro.textContent = "Não foi possível conectar. Confira sua internet e tente novamente.";
    } finally {
      botao.disabled = senha.readOnly = repetir.readOnly = false;
      botao.firstElementChild.textContent = "Redefinir senha";
    }
  });
})();
