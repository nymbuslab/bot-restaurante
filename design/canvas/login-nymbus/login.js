const campo = (id) => document.getElementById(id);
const email = campo("email");
const senha = campo("senha");
const aviso = campo("aviso");
const entrar = document.querySelector(".acao");
let espera;
function limpar() {
  clearTimeout(espera);
  entrar.disabled = false;
  entrar.querySelector("span").textContent = "Entrar";
  aviso.textContent = "";
}
function erro(input, texto) {
  input.setAttribute("aria-invalid", String(Boolean(texto)));
  campo("erro-" + input.id).textContent = texto;
}
function validarEmail() {
  const valido = email.value.trim() && email.validity.valid;
  erro(email, valido ? "" : "Informe um e-mail válido.");
  if (!valido) email.focus();
  return valido;
}
for (const input of [email, senha])
  input.oninput = () => {
    limpar();
    erro(input, "");
  };
campo("olho").onclick = function () {
  const ocultar = senha.type === "text";
  senha.type = ocultar ? "password" : "text";
  this.setAttribute("aria-label", ocultar ? "Mostrar senha" : "Ocultar senha");
  this.classList.toggle("visivel", !ocultar);
};
campo("exemplo").onclick = () => {
  limpar();
  erro(email, "");
  erro(senha, "");
  email.value = "mesa@example.com";
  senha.value = "Demonstracao";
  entrar.focus();
};
campo("recuperar").onclick = () => {
  limpar();
  erro(senha, "");
  if (!validarEmail()) return;
  aviso.textContent =
    "Simulação de recuperação. Se houver uma conta com esse e-mail, você receberá um link para redefinir a senha. Nenhum e-mail foi enviado neste protótipo.";
};
document.querySelector("form").onsubmit = (evento) => {
  evento.preventDefault();
  if (entrar.disabled) return;
  limpar();
  const valido = validarEmail();
  erro(senha, senha.value ? "" : "Digite sua senha.");
  if (!valido) return;
  if (!senha.value) return senha.focus();
  entrar.disabled = true;
  entrar.querySelector("span").textContent = "Entrando…";
  espera = setTimeout(() => {
    limpar();
    senha.value = "";
    senha.type = "password";
    campo("olho").classList.remove("visivel");
    campo("olho").setAttribute("aria-label", "Mostrar senha");
    aviso.textContent = "Entrada simulada. Nenhum dado foi enviado ou salvo.";
  }, 850);
};
