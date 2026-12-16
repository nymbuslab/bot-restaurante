const btn  = document.getElementById("btnEntrar");
const erro = document.getElementById("erro");
const campoEmail = document.getElementById("email");
const campoSenha = document.getElementById("senha");
const recuperar = document.getElementById("linkEsqueci");
const aviso = document.getElementById("avisoEsqueci");
const rotulo = btn.querySelector("span");

function erroCampo(campo, mensagem) {
  campo.setAttribute("aria-invalid", String(!!mensagem));
  document.getElementById("erro-" + campo.id).textContent = mensagem;
}

function validarEmail() {
  const valido = campoEmail.validity.valid && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(campoEmail.value.trim());
  erroCampo(campoEmail, valido ? "" : "Informe um e-mail válido.");
  if (!valido) campoEmail.focus();
  return valido;
}

for (const campo of [campoEmail, campoSenha]) {
  campo.addEventListener("input", () => {
    erroCampo(campo, "");
    erro.textContent = "";
    aviso.hidden = true;
  });
}

// Já logado? O cookie de presença "sess" (legível pelo JS) sinaliza uma sessão
// ativa. Se houver, tenta retomar via /api/refresh e cai direto no painel — sem
// piscar o formulário. Em 401 o servidor limpa os cookies e o form aparece.
(function retomarSessao() {
  var temSessao = document.cookie.split(";").some(function (c) { return c.trim() === "sess=1"; });
  if (!temSessao) return;
  document.body.style.visibility = "hidden";
  fetch("/api/refresh", { method: "POST" })
    .then(function (r) {
      if (!r.ok) { document.body.style.visibility = ""; return; }
      // Onboarding incompleto → retoma o cadastro (igual ao login manual); senão, painel.
      return r.json().then(function (d) {
        location.replace(d && !d.reaceiteNecessario && d.onboardingConcluido === false ? "cadastro.html" : "admin.html");
      });
    })
    .catch(function () { document.body.style.visibility = ""; });
})();

function toggleSenha(inputId, btnId) {
  const inp = document.getElementById(inputId);
  const isHidden = inp.type === "password";
  inp.type = isHidden ? "text" : "password";
  document.getElementById(btnId).setAttribute("aria-label", isHidden ? "Ocultar senha" : "Mostrar senha");
  document.getElementById(btnId + "-icon").innerHTML = isHidden
    ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>'
    : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
}

async function entrar() {
  if (btn.disabled) return;
  erro.textContent = "";
  aviso.hidden = true;
  const email = campoEmail.value.trim();
  const senha = campoSenha.value;
  erroCampo(campoSenha, senha ? "" : "Digite sua senha.");
  if (!validarEmail()) return;
  if (!senha) { campoSenha.focus(); return; }

  btn.disabled = true;
  recuperar.disabled = true;
  rotulo.textContent = "Entrando…";

  function falhar(msg) {
    erro.textContent = msg || "E-mail ou senha incorretos.";
    btn.disabled = false;
    recuperar.disabled = false;
    rotulo.textContent = "Entrar";
  }

  const lembrar = !!document.getElementById("lembrar")?.checked;

  async function lerErro(resp, padrao) {
    const d = await resp.json().catch(() => ({}));
    return d.erro || padrao;
  }

  try {
    // 1) Tenta login de restaurante (Supabase Auth). A sessão (refresh token)
    //    fica num cookie httpOnly setado pelo servidor — nada vai pro storage.
    const r = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha, lembrar }),
    });
    if (r.ok) {
      const { onboardingConcluido, reaceiteNecessario } = await r.json();
      // Onboarding incompleto → retoma o cadastro de onde parou. Senão, painel.
      location.href = !reaceiteNecessario && onboardingConcluido === false ? "cadastro.html" : "admin.html";
      return;
    }

    // Limite de tentativas ou erro do servidor: mostra a mensagem real e não tenta master.
    if (r.status === 429 || r.status >= 500) {
      falhar(await lerErro(r, "Erro ao conectar ao servidor."));
      return;
    }

    // 2) Não é restaurante (401) → tenta a conta master (mesma tela, auth isolada).
    //    O token master vai para sessionStorage["tokenAdmin"] (chave própria,
    //    diferente do "token" do restaurante) e cai direto no painel master.
    const ra = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, senha }),
    });
    if (ra.ok) {
      const { token, refresh } = await ra.json();
      sessionStorage.setItem("tokenAdmin", token);
      if (refresh) sessionStorage.setItem("tokenAdminRefresh", refresh);
      location.href = "admin-master.html";
      return;
    }

    // 3) Ambos falharam: prioriza mensagem de limite/servidor, senão credenciais.
    falhar(await lerErro(ra, "E-mail ou senha incorretos."));
  } catch (e) {
    falhar("Erro ao conectar ao servidor.");
  }
}

// Clique e tecla Enter seguem o mesmo caminho, com um único envio.
document.getElementById("formLogin").addEventListener("submit", (e) => { e.preventDefault(); entrar(); });
// Botão de mostrar/ocultar senha (sem onclick inline, por CSP).
document.getElementById("olhoSenha").addEventListener("click", () => toggleSenha("senha", "olhoSenha"));

// "Esqueci minha senha": usa o e-mail do campo; pede o link de redefinição.
// Resposta sempre genérica (anti-enumeração) — vale p/ cliente e master.
recuperar.addEventListener("click", async () => {
  erro.textContent = "";
  aviso.hidden = true;
  erroCampo(campoSenha, "");
  if (!validarEmail()) return;
  const email = campoEmail.value.trim();
  recuperar.disabled = true;
  recuperar.textContent = "Enviando…";
  btn.disabled = true;
  try {
    const resposta = await fetch("/api/esqueci-senha", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
    });
    if (campoEmail.value.trim() !== email) return;
    if (!resposta.ok) {
      erro.textContent = resposta.status === 429
        ? "Muitas solicitações. Aguarde antes de tentar novamente."
        : "Não foi possível solicitar o link. Tente novamente.";
      return;
    }
    aviso.textContent = "Se houver uma conta com esse e-mail, enviamos um link para redefinir a senha. Confira sua caixa de entrada.";
    aviso.hidden = false;
  } catch {
    erro.textContent = "Não foi possível conectar ao servidor. Confira sua conexão e tente novamente.";
  } finally {
    recuperar.disabled = false;
    recuperar.textContent = "Esqueci minha senha";
    btn.disabled = false;
  }
});
