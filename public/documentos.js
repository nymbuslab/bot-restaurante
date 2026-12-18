// O título no texto jurídico é a fonte do índice e da numeração.
(() => {
  if (document.documentElement.classList.contains("embed")) return;

  const indice = document.getElementById("indice");
  const lista = document.getElementById("lista");
  const titulos = Array.from(document.querySelectorAll("#texto h2"));
  const expandir = aberto => indice.setAttribute("aria-expanded", String(aberto));
  let atual = -1;

  titulos.forEach((titulo, i) => {
    const numero = String(i + 1);
    const nome = titulo.textContent.replace(/^\d+\.\s*/, "");
    titulo.id = "secao-" + numero;
    titulo.tabIndex = -1;
    const marcador = document.createElement("span");
    marcador.textContent = numero + ".";
    titulo.replaceChildren(marcador, " " + nome);

    const link = document.createElement("a");
    link.href = "#" + titulo.id;
    const item = document.createElement("span");
    item.textContent = numero.padStart(2, "0");
    link.append(item, " " + nome);
    link.addEventListener("click", () => {
      expandir(false);
      titulo.focus({ preventScroll: true });
    });
    lista.append(link);
  });

  function marcar() {
    let i = 0;
    for (let n = 0; n < titulos.length; n++) {
      if (titulos[n].getBoundingClientRect().top > 140) break;
      i = n;
    }
    if (window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2) i = titulos.length - 1;
    if (i === atual) return;
    lista.children[atual]?.removeAttribute("aria-current");
    atual = i;
    const item = lista.children[i];
    item.setAttribute("aria-current", "location");
    indice.firstElementChild.textContent = "Seção " + (i + 1) + " de " + titulos.length + " · Índice";
    if (item.offsetTop < lista.scrollTop || item.offsetTop + item.offsetHeight > lista.scrollTop + lista.clientHeight) {
      lista.scrollTop = item.offsetTop - lista.clientHeight / 2;
    }
  }

  indice.addEventListener("click", () => expandir(indice.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && indice.getAttribute("aria-expanded") === "true") {
      expandir(false);
      indice.focus();
    }
  });
  window.addEventListener("scroll", marcar, { passive: true });
  window.addEventListener("resize", marcar);
  marcar();
})();
