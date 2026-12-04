"""Storyteller: glossary.json (do domain.md, já que soul.md não existe), glossario.html, deck.html,
features-index.json, features/index.html e uma página por área (unit) das specs."""
import html
import json
import re

from comum import (SDD, CORES_AREA, agora_iso, concluir_agente, ler_json, markdown, pagina, primeiro_paragrafo,
                   salvar_json, salvar_pagina, sem_titulo, texto_puro, _inline)

PRODUTOR = "reversa-docs-storyteller"

AREAS = {
    "pedidos-e-clientes": ("Pedidos e clientes", "Os dois planos", "Todos os pedidos, de qualquer canal, num lugar só, e o cadastro automático de quem compra."),
    "cardapio-web-publico": ("Cardápio online", "Os dois planos", "A página onde o cliente escolhe e envia o pedido, sem precisar de conta."),
    "bot-whatsapp": ("Bot do WhatsApp", "Os dois planos", "A porta de entrada: cumprimenta, manda o link do cardápio e confirma o pedido."),
    "cardapio": ("Cardápio e configurações", "Os dois planos", "Produtos, preços, opções, horário de funcionamento e formas de pagamento."),
    "caixa": ("Caixa", "Plano Completo", "Abertura, recebimentos, sangria e o fechamento com conferência do turno."),
    "pdv": ("PDV (balcão)", "Plano Completo", "Venda no local com desconto, pagamento dividido e troco."),
    "mesas-e-comandas": ("Mesas e comandas", "Plano Completo", "Atendimento no salão: rodadas, conta, taxa de serviço e comandas abertas."),
    "estoque-e-insumos": ("Estoque", "Plano Completo", "Saldo de cada produto, baixa automática na venda e o histórico de movimentações."),
    "frete-e-endereco": ("Frete e endereço", "Fixo nos dois planos; por distância ou bairro no Completo", "Cálculo da taxa de entrega e busca de endereço pelo CEP."),
    "impressao": ("Impressão", "Plano Completo", "Vias da cozinha, cupons e relatórios impressos sozinhos por um aplicativo na loja."),
    "assinatura-e-planos": ("Assinatura e planos", "Os dois planos", "Cobrança mensal no cartão, teste grátis e troca de plano."),
    "dashboard": ("Dashboard", "Os dois planos", "Faturamento do dia, da semana e do mês, canais e produtos mais vendidos."),
    "fornecedores-e-financeiro": ("Fornecedores e financeiro", "Plano Completo (ainda sem tela)", "A base de compras e contas a pagar que está sendo construída."),
    "autenticacao-e-empresas": ("Conta e acesso", "Os dois planos", "Cadastro do restaurante, login nos aparelhos da loja e recuperação de senha."),
    "lgpd-auditoria-e-email": ("Privacidade e e-mails", "Os dois planos", "Exportar e excluir dados, prazos de guarda e os e-mails automáticos."),
    "super-admin-e-plataforma": ("Painel da Nymbus", "Uso interno da Nymbus", "Onde a Nymbus acompanha e administra todos os restaurantes."),
    "infraestrutura": ("Infraestrutura", "Uso interno", "Onde o sistema roda, como é testado, protegido e copiado todo dia."),
}
ORDEM = list(AREAS)
COR_UNIT = {"pedidos-e-clientes": "Pedidos e clientes", "cardapio-web-publico": "Cardápio online", "bot-whatsapp": "Bot do WhatsApp",
            "cardapio": "Cardápio e configurações", "caixa": "Caixa", "pdv": "PDV (balcão)", "mesas-e-comandas": "Mesas e comandas",
            "estoque-e-insumos": "Estoque", "frete-e-endereco": "Frete e endereço", "impressao": "Impressão",
            "assinatura-e-planos": "Assinatura e planos", "dashboard": "Dashboard", "fornecedores-e-financeiro": "Fornecedores e financeiro",
            "autenticacao-e-empresas": "Conta e acesso", "lgpd-auditoria-e-email": "Privacidade e e-mails",
            "super-admin-e-plataforma": "Painel da Nymbus", "infraestrutura": "Infraestrutura"}


def ler(p):
    return p.read_text(encoding="utf-8") if p.exists() else ""


def secao(md, nome):
    m = re.search(rf"^##\s+{re.escape(nome)}[^\n]*\n(.*?)(?=^##\s|\Z)", md, re.S | re.M)
    return m.group(1).strip() if m else ""


# ------------------------------------------------------------ glossário
def glossario():
    md = ler(SDD / "domain.md")
    bloco = secao(md, "3. Glossário")
    termos = []
    for l in bloco.splitlines():
        m = re.match(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(.+?)\s*\|\s*$", l)
        if m:
            termos.append({"term": m.group(1), "definition": texto_puro(m.group(2)), "slug": re.sub(r"[^a-z0-9]+", "-", m.group(1).lower()).strip("-")})
    atores = []
    for l in secao(md, "2. Atores").splitlines():
        m = re.match(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|", l)
        if m:
            atores.append({"nome": m.group(1), "quem": texto_puro(m.group(2)), "entra": texto_puro(m.group(3))})
    return {"schemaVersion": 1, "generatedAt": agora_iso(), "fonte": "_reversa_sdd/domain.md (soul.md ausente)",
            "proposito": texto_puro(secao(md, "1. O negócio em uma frase").split("\n\n")[0]), "concepts": termos, "atores": atores}


PAYLOAD_G = """
<p class="lead">As palavras que aparecem no sistema e nas conversas sobre ele, explicadas em uma ou duas frases. Comece a digitar para filtrar.</p>
<label for="busca-termos" class="visually-hidden">Buscar termo</label>
<input type="search" id="busca-termos" class="busca" placeholder="Buscar termo, por exemplo caixa, comanda, frete..." autocomplete="off">
<p class="vazio" id="contagem-termos" aria-live="polite"></p>
<div class="termos" id="grade-termos"></div>
<h2 style="margin-top:48px">Quem usa o sistema</h2>
<div class="cards" id="grade-atores"></div>
"""

SCRIPT_G = r"""
<script>
(function () {
  var G = (window.RV_DATA && window.RV_DATA.glossary) || {}, T = G.concepts || [], A = G.atores || [];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var grade = document.getElementById("grade-termos"), cont = document.getElementById("contagem-termos");
  grade.innerHTML = T.map(function (t) { return '<article class="termo" id="termo-' + t.slug + '" data-busca="' + esc((t.term + " " + t.definition).toLowerCase()) + '"><h3>' + esc(t.term) + "</h3><p>" + esc(t.definition) + "</p></article>"; }).join("");
  document.getElementById("grade-atores").innerHTML = A.map(function (a) { return '<div class="card"><h3>' + esc(a.nome) + "</h3><p>" + esc(a.quem) + "</p></div>"; }).join("");
  function sem(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, ""); }
  function filtrar(q) {
    q = sem(q.trim().toLowerCase()); var n = 0;
    grade.querySelectorAll(".termo").forEach(function (el) { var ok = !q || sem(el.dataset.busca).indexOf(q) >= 0; el.hidden = !ok; if (ok) n++; });
    cont.textContent = q ? (n ? n + " termo(s) encontrado(s)." : "Nenhum termo encontrado. Tente outra palavra.") : T.length + " termos.";
  }
  document.getElementById("busca-termos").addEventListener("input", function (e) { filtrar(e.target.value); });
  filtrar("");
})();
</script>
"""


# ------------------------------------------------------------ áreas (features)
def correcoes_da(unit_md):
    return sorted({int(n) for n in re.findall(r"corre[çc][ãa]o(?: pendente)? n[ºo°]\s*(\d+)", unit_md)})


def pontos_atencao(design):
    riscos = secao(design, "Riscos e Lacunas")
    return [l[2:].strip() for l in riscos.splitlines() if l.startswith("- ")]


def pagina_area(unit):
    titulo, plano, resumo = AREAS[unit]
    pasta = SDD / unit
    req, des, tas, con = (ler(pasta / f) for f in ("requirements.md", "design.md", "tasks.md", "contracts.md"))
    casos = sorted(p for p in pasta.iterdir() if p.is_dir() and (p / "requirements.md").exists())
    tudo = req + des + tas + con + "".join(ler(c / f) for c in casos for f in ("requirements.md", "design.md", "tasks.md"))
    corr = correcoes_da(tudo)
    visao = primeiro_paragrafo(req)
    responsab = [l[2:] for l in secao(req, "Responsabilidades").splitlines() if l.startswith("- ")]
    pontos = pontos_atencao(des)

    def bloco(tit, md, aberto=False):
        return f'<details class="bloco"{" open" if aberto else ""}><summary>{html.escape(tit)}</summary><div class="prosa">{markdown(sem_titulo(md), 3)}</div></details>'

    partes = [
        f'<p class="kicker" style="font-family:var(--reversa-font-heading);text-transform:uppercase;letter-spacing:.16em;font-size:12px;color:var(--reversa-accent)">{html.escape(plano)}</p>',
        f'<section class="tldr"><h2>Em poucas palavras</h2><p>{_inline(visao)}</p></section>',
        '<div class="legenda-conf"><span><span class="conf c-verde">●</span> confirmado no código</span>'
        '<span><span class="conf c-amarelo">●</span> deduzido, pode estar errado</span>'
        '<span><span class="conf c-vermelho">●</span> lacuna, precisa de decisão</span></div>',
        '<section class="prosa"><h2>O que esta área faz</h2><ul>' + "".join(f"<li>{_inline(r)}</li>" for r in responsab) + "</ul></section>",
    ]
    if pontos or corr:
        itens = "".join(f"<li>{_inline(p)}</li>" for p in pontos)
        extra = (f"<p>Esta área aparece em {len(corr)} das correções pendentes registradas na extração (nº {', '.join(map(str, corr))}).</p>" if corr else "")
        partes.append(f'<section class="alertas prosa"><h3>Pontos de atenção</h3>{extra}<ul>{itens}</ul></section>')
    partes.append('<h2 style="margin-top:36px">Especificação completa</h2>')
    partes.append(bloco("Regras e requisitos", req, True))
    partes.append(bloco("Como funciona por dentro", des))
    partes.append(bloco("Tarefas para reconstruir ou corrigir", tas))
    if con:
        partes.append(bloco("Contratos (formatos de dados e mensagens)", con))
    for c in casos:
        nome = re.sub(r"^#\s*Caso de uso:\s*", "", ler(c / "requirements.md").splitlines()[0]).strip()
        md = ler(c / "requirements.md") + "\n\n## Como funciona\n\n" + sem_titulo(ler(c / "design.md"))
        partes.append(bloco(f"Caso de uso: {nome}", md))
    html_pag = pagina(titulo=titulo, page_id=f"feature-{unit}", template="feature", produtor=PRODUTOR,
                      payload="\n".join(partes), fonte_md=f"../../_reversa_sdd/{unit}/requirements.md", raiz_rel="../")
    salvar_pagina(f"features/{unit}.html", html_pag, PRODUTOR)
    return {"id": unit, "slug": unit, "titulo": titulo, "plano": plano, "resumo": resumo, "visao": texto_puro(visao),
            "casos": [c.name for c in casos], "correcoes": corr, "pontos": len(pontos),
            "path": f"_reversa_sdd/{unit}", "href": f"features/{unit}.html",
            "files": {"requirements": bool(req), "design": bool(des), "tasks": bool(tas), "contracts": bool(con)}}


def indice_areas(specs):
    cards = []
    for s in specs:
        cor = CORES_AREA.get(COR_UNIT[s["id"]], "#888")
        aviso = f' · {len(s["correcoes"])} correção(ões) pendente(s)' if s["correcoes"] else ""
        cards.append(f'<a class="card" href="{s["id"]}.html"><div class="faixa" style="background:{cor}"></div><span class="tag">{html.escape(s["plano"])}</span>'
                     f'<h3>{html.escape(s["titulo"])}</h3><p>{html.escape(s["resumo"])}</p>'
                     f'<p style="margin-top:8px;font-size:13px">{len(s["casos"])} caso(s) de uso detalhado(s){aviso}</p></a>')
    payload = ('<p class="lead">O sistema dividido em 17 áreas. Cada página explica, em linguagem simples, o que a área faz e onde estão os riscos, e traz a especificação completa para quem precisar do detalhe.</p>'
               f'<div class="cards">{"".join(cards)}</div>')
    salvar_pagina("features/index.html", pagina(titulo="Áreas do sistema", page_id="features", template="features-index", produtor=PRODUTOR,
                                               payload=payload, raiz_rel="../"), PRODUTOR)


# ------------------------------------------------------------ deck
def deck(gl, specs):
    m = (ler_json("metrics.json") or {}).get("totais", {})
    tl = (ler_json("timeline.json") or {}).get("events", [])
    marcos = [e for e in tl if e["id"] in ("005", "009", "010", "011", "012")]
    conf = re.search(r"\*\*Confiança geral:\*\*\s*([\d.,]+%)", ler(SDD / "confidence-report.md"))
    conf = conf.group(1).replace(".", ",") if conf else "n/d"
    def li(xs):
        return "<ul>" + "".join(f"<li>{x}</li>" for x in xs) + "</ul>"
    meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
    def d(dt):
        a, mm, dd = dt.split("-")
        return f"{int(dd)}/{meses[int(mm) - 1]}"
    slides = [
        ('<div class="seal-capa" id="seal-capa"></div><span class="kicker">Documentação do sistema</span><h2>Nymbus Pedidos</h2>'
         '<p>Gestão completa para restaurantes: pedidos, PDV, caixa, mesas e cardápio. O WhatsApp é a porta de entrada.</p>'
         '<p style="color:var(--reversa-fg-muted);font-size:16px">Use as setas do teclado para avançar. Tecla F para tela cheia.</p>'),
        ('<span class="kicker">O negócio</span><h2>Para que serve</h2>'
         f'<p>{html.escape(gl["proposito"])}</p>'),
        ('<span class="kicker">Quem usa</span><h2>Quatro tipos de pessoa</h2>' + li([
            "<strong>Dono do restaurante</strong>: uma conta só, usada ao mesmo tempo no balcão, no celular e no tablet.",
            "<strong>Cliente final</strong>: pede pelo WhatsApp e pelo cardápio online, sem criar conta.",
            "<strong>Equipe da Nymbus</strong>: administra todos os restaurantes num painel próprio.",
            "<strong>Aplicativo de impressão</strong>: instalado no computador da loja, imprime sozinho."])),
        ('<span class="kicker">Planos</span><h2>Essencial e Completo</h2>' + li([
            "<strong>Essencial, R$ 79 por mês</strong>: bot, cardápio online, pedidos e frete fixo.",
            "<strong>Completo, R$ 99 por mês</strong>: soma caixa, PDV, mesas, estoque, impressão automática e frete por distância ou bairro.",
            "Sete dias grátis com cartão. Sem comissão por pedido."])),
        ('<span class="kicker">Em números</span><h2>O tamanho do sistema</h2>' + li([
            f"<strong>{m.get('loc', 0):,}</strong> linhas de código em <strong>{m.get('arquivos', 0)}</strong> arquivos".replace(",", "."),
            f"<strong>{m.get('rotas_api', 0)}</strong> endereços na API e <strong>{m.get('tabelas', 0)}</strong> tabelas no banco",
            f"<strong>{m.get('arquivos_teste', 0)}</strong> arquivos de teste automático",
            'Detalhes na página <a href="metricas.html">Métricas</a> e no <a href="arquitetura.html">mapa 3D</a>.'])),
        ('<span class="kicker">Como funciona um pedido</span><h2>Do WhatsApp à cozinha</h2>' + li([
            "O cliente manda mensagem e recebe o link do cardápio.",
            "Monta o pedido na página e envia. O sistema recalcula o preço, nunca confia no valor que vem da tela.",
            "O estoque é baixado e o pedido é gravado no mesmo instante.",
            "O bot confirma no WhatsApp e a via sai impressa na cozinha."])),
        ('<span class="kicker">História</span><h2>Decisões que moldaram o sistema</h2>' + li(
            [f"<strong>{d(e['data'])}</strong>: {html.escape(e['titulo'])}" for e in marcos] +
            ['Todas as 19 na página <a href="timeline.html">Decisões</a>.'])),
        ('<span class="kicker">Saúde da documentação</span><h2>O que sabemos, e com que certeza</h2>' + li([
            f"<strong>{conf}</strong> das afirmações conferidas direto no código.",
            "<strong>17 correções</strong> já decididas aguardam implementação, com prioridade para dinheiro e dados.",
            "<strong>7 decisões de produto</strong> ainda em aberto, como pedir novo aceite dos Termos quando eles mudam."])),
        ('<span class="kicker">Explore</span><h2>Por onde continuar</h2>' + li([
            '<a href="features/index.html">Áreas do sistema</a>: as 17 partes explicadas uma a uma.',
            '<a href="glossario.html">Glossário</a>: o vocabulário do produto.',
            '<a href="timeline.html">Decisões</a>: por que o sistema é como é.',
            '<a href="modulos.html">Ligações</a>: como as partes conversam.'])),
    ]
    ols = "".join(f'<section class="slide{" ativo" if i == 0 else ""}" aria-roledescription="slide" aria-label="{i + 1} de {len(slides)}">{s}</section>' for i, s in enumerate(slides))
    payload = (f'<div class="deck" id="deck" tabindex="0" aria-label="Apresentação">{ols}</div>'
               '<nav class="deck-nav" aria-label="Navegação da apresentação"><button type="button" id="ant" aria-label="Slide anterior">Anterior</button>'
               '<span class="contador" id="contador" aria-live="polite"></span><button type="button" id="prox" aria-label="Próximo slide">Próximo</button>'
               '<button type="button" id="cheia" aria-label="Tela cheia">Tela cheia</button></nav>')
    script = r"""
<script>
(function () {
  var s = Array.prototype.slice.call(document.querySelectorAll(".slide")), i = 0, deck = document.getElementById("deck");
  var capa = document.getElementById("seal-capa"); if (capa && window.RV_DATA && RV_DATA.sealSvg) capa.innerHTML = RV_DATA.sealSvg;
  function ir(n) { i = Math.max(0, Math.min(s.length - 1, n)); s.forEach(function (el, k) { el.classList.toggle("ativo", k === i); }); document.getElementById("contador").textContent = (i + 1) + " / " + s.length; }
  document.getElementById("ant").addEventListener("click", function () { ir(i - 1); });
  document.getElementById("prox").addEventListener("click", function () { ir(i + 1); });
  document.getElementById("cheia").addEventListener("click", function () { if (document.fullscreenElement) document.exitFullscreen(); else if (deck.requestFullscreen) deck.requestFullscreen(); });
  document.addEventListener("keydown", function (e) {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); ir(i + 1); }
    else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); ir(i - 1); }
    else if (e.key === "f" || e.key === "F") document.getElementById("cheia").click();
  }, true);
  ir(0);
})();
</script>"""
    salvar_pagina("deck.html", pagina(titulo="Apresentação", page_id="deck", template="deck", produtor=PRODUTOR,
                                     payload=payload, scripts=script), PRODUTOR)
    return len(slides)


def main():
    gl = glossario()
    salvar_json("glossary.json", gl)
    salvar_json("soul.json", {"schemaVersion": 1, "fonte": "domain.md", "sections": {"Propósito": gl["proposito"]}, "concepts": gl["concepts"]})
    salvar_pagina("glossario.html", pagina(titulo="Glossário", page_id="glossario", template="glossario", produtor=PRODUTOR,
                                         payload=PAYLOAD_G, scripts=SCRIPT_G, fonte_md="../_reversa_sdd/domain.md"), PRODUTOR)
    specs = [pagina_area(u) for u in ORDEM if (SDD / u / "requirements.md").exists()]
    salvar_json("features-index.json", {"schemaVersion": 1, "generatedAt": agora_iso(), "sddRoot": "_reversa_sdd", "specs": specs})
    indice_areas(specs)
    n = deck(gl, specs)
    concluir_agente("storyteller")
    print(f"glossario: {len(gl['concepts'])} termos, {len(gl['atores'])} atores | deck: {n} slides | areas: {len(specs)} | casos de uso: {sum(len(s['casos']) for s in specs)}")
    print("correcoes por area:", {s["id"]: s["correcoes"] for s in specs if s["correcoes"]})


if __name__ == "__main__":
    main()
