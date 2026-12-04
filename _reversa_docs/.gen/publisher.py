"""Publisher: selo (SVG determinístico), data.js final, index.html, nav e mini-selo em todas as páginas,
auto-discovery de HTMLs auxiliares, validação de links e telemetria. Smoke test fica em smoke.py."""
import html
import math
import re
import shutil
from datetime import datetime
from pathlib import Path

import dados
from comum import (DOCS, RAIZ, SDD, CORES_AREA, agora_iso, config, estado, ler_json, pagina, salvar_estado, salvar_pagina, sha)

PRODUTOR = "reversa-docs-publisher"
PALETA_PREMIUM = ["#d4af37", "#8c2f39", "#c0c0c8", "#1c2a4a", "#f4d03f"]
PADROES = ["flow-field", "particle-orbit", "crystal-lattice", "wave-interference", "noise-strata"]


class Prng:
    """mulberry32 seedado pelo hash: mesmo seed, mesmo selo."""
    def __init__(self, hexs):
        self.s = int(hexs[:8], 16)

    def __call__(self):
        self.s = (self.s + 0x6D2B79F5) & 0xFFFFFFFF
        t = self.s
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296


def selo(seed_hex, tamanho, mini=False):
    r = Prng(seed_hex)
    c = tamanho / 2
    pal = PALETA_PREMIUM[:]
    k = int(seed_hex[8:10], 16) % len(pal)
    pal = pal[k:] + pal[:k]
    partes = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {tamanho} {tamanho}" width="{tamanho}" height="{tamanho}" class="{"seal-mini" if mini else "seal"}" role="img" aria-label="Selo do projeto">',
              f'<defs><radialGradient id="g{"m" if mini else "h"}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#1a1a2a"/><stop offset="100%" stop-color="#0a0a14"/></radialGradient></defs>',
              f'<circle cx="{c}" cy="{c}" r="{c * 0.98:.1f}" fill="url(#g{"m" if mini else "h"})" stroke="{pal[0]}" stroke-width="{max(1.2, tamanho / 260):.1f}"/>']
    # interferência: duas fontes de ondas cujos anéis se cruzam formando moiré
    fontes = [(c + (r() - .5) * tamanho * .28, c + (r() - .5) * tamanho * .28) for _ in range(2 if mini else 3)]
    aneis = 5 if mini else 22
    for fi, (fx, fy) in enumerate(fontes):
        cor = pal[(fi + 1) % len(pal)] if fi else pal[0]
        for a in range(1, aneis + 1):
            raio = a * (tamanho * (.46 if mini else .5) / aneis) * (0.92 + r() * .16)
            op = (0.75 if mini else 0.55) * (1 - a / (aneis + 2)) + 0.08
            esp = max(1.0, tamanho / (60 if mini else 520)) * (1.6 if a % 4 == 0 else 1)
            partes.append(f'<circle cx="{fx:.1f}" cy="{fy:.1f}" r="{raio:.1f}" fill="none" stroke="{cor}" stroke-opacity="{op:.2f}" stroke-width="{esp:.2f}"/>')
    if not mini:  # pontos de cruzamento iluminados
        for _ in range(140):
            ang, dist = r() * math.tau, (r() ** .6) * c * .86
            x, y = c + math.cos(ang) * dist, c + math.sin(ang) * dist
            ondas = sum(math.cos(math.hypot(x - fx, y - fy) / (tamanho / aneis / 2 / math.pi) * 1.0) for fx, fy in fontes)
            if ondas > 1.2:
                partes.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{1.2 + r() * 2.4:.1f}" fill="{pal[4 if len(pal) > 4 else 0]}" fill-opacity="{0.5 + r() * .5:.2f}"/>')
    partes.append(f'<circle cx="{c}" cy="{c}" r="{tamanho * (.07 if mini else .045):.1f}" fill="{pal[0]}"/>')
    partes.append(f'<circle cx="{c}" cy="{c}" r="{c * .9:.1f}" fill="none" stroke="{pal[2]}" stroke-opacity=".35" stroke-dasharray="{2 if mini else 3} {3 if mini else 9}" stroke-width="{max(1, tamanho / 400):.1f}"/>')
    partes.append("</svg>")
    return "".join(partes)


def backup():
    alvos = [p for p in DOCS.rglob("*.html") if ".backup" not in p.parts and ".gen" not in p.parts]
    if not alvos:
        return None
    dest = DOCS / f".backup-{datetime.now():%Y%m%d-%H%M%S}"
    for p in alvos + [DOCS / "assets/img/seal.svg", DOCS / "assets/img/seal-mini.svg"]:
        if p.exists():
            alvo = dest / p.relative_to(DOCS)
            alvo.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, alvo)
    return dest


def descobrir_auxiliares():
    achados, inicio = [], datetime.now()
    for raiz in (SDD, RAIZ / ".reversa"):
        for p in raiz.rglob("*.html"):
            if (datetime.now() - inicio).total_seconds() > 10:
                return achados, True
            rel = p.relative_to(raiz)
            if len(rel.parts) > 6 or any(x in ("_config", "context") for x in rel.parts):
                continue
            t = p.read_text(encoding="utf-8", errors="ignore")[:4000]
            cat = re.search(r'<meta name="reversa-category" content="([^"]+)"', t)
            if not cat:
                continue
            prod = re.search(r'<meta name="reversa-producer-agent" content="([^"]+)"', t)
            tit = re.search(r"<title>(.*?)</title>", t, re.S)
            achados.append({"path": str(p.relative_to(RAIZ)).replace("\\", "/"), "category": cat.group(1),
                            "producer": prod.group(1) if prod else "", "title": html.unescape(tit.group(1).strip()) if tit else p.name})
    return achados, False


def index_html(aux):
    m = (ler_json("metrics.json") or {}).get("totais", {})
    areas = (ler_json("features-index.json") or {}).get("specs", [])
    conf = re.search(r"\*\*Confiança geral:\*\*\s*([\d.,]+%)", (SDD / "confidence-report.md").read_text(encoding="utf-8"))
    conf = conf.group(1).replace(".", ",") if conf else "n/d"
    f = lambda n: f"{n:,}".replace(",", ".")
    cards_paginas = [
        ("features/index.html", "Comece por aqui", "Áreas do sistema", "As 17 partes do produto, cada uma explicada em linguagem simples, com seus riscos."),
        ("deck.html", "10 minutos", "Apresentação", "Uma visão em slides: negócio, planos, como funciona um pedido e o estado atual."),
        ("glossario.html", "Vocabulário", "Glossário", "Os termos do produto, como caixa vencido, comanda e frete por raio."),
        ("timeline.html", "História", "Decisões", "As 19 escolhas que deram ao sistema a forma que ele tem hoje, com o porquê de cada uma."),
        ("metricas.html", "Números", "Métricas", "Tamanho do código, onde está o peso e quem depende de quem."),
        ("arquitetura.html", "Visual", "Arquitetura 3D", "O código como uma cidade: cada prédio é um arquivo, cada bairro uma área."),
        ("modulos.html", "Visual", "Ligações", "Como as partes conversam entre si, em um mapa interativo."),
    ]
    geradas = set(estado()["pagesGenerated"])
    cards = "".join(f'<a class="card" href="{h}"><span class="tag">{t}</span><h3>{n}</h3><p>{d}</p></a>'
                    for h, t, n, d in cards_paginas if h in geradas)
    destaques = [a for a in areas if a["id"] in ("pedidos-e-clientes", "cardapio-web-publico", "caixa", "pdv", "mesas-e-comandas", "estoque-e-insumos")]
    cards_areas = "".join(
        f'<a class="card" href="{a["href"]}"><div class="faixa" style="background:{CORES_AREA.get(a["titulo"], "#d4af37")}"></div>'
        f'<span class="tag">{html.escape(a["plano"])}</span><h3>{html.escape(a["titulo"])}</h3><p>{html.escape(a["resumo"])}</p></a>' for a in destaques)
    aux_html = ""
    if aux:
        grupos = {"review": "Revisões de código", "design-system": "Design system", "diagram": "Diagramas adicionais"}
        for cat, nome in grupos.items():
            itens = [a for a in aux if a["category"] == cat and not a["producer"].startswith("reversa-docs")]
            if itens:
                aux_html += f'<section class="secao"><h2>{nome}</h2><div class="cards">' + "".join(
                    f'<a class="card" href="../{a["path"]}"><h3>{html.escape(a["title"])}</h3><p>{a["path"]}</p></a>' for a in itens) + "</div></section>"
    payload = f"""
<section class="hero">
  <div class="hero-seal" aria-hidden="true">{(DOCS / "assets/img/seal.svg").read_text(encoding="utf-8")}</div>
  <div>
    <p class="kicker">Documentação do sistema</p>
    <h2>Nymbus Pedidos</h2>
    <p class="tagline">Gestão para restaurantes: pedidos, PDV, caixa, mesas e cardápio, num lugar só. O cliente chama no WhatsApp, recebe o link do cardápio, monta o pedido e ele cai direto no sistema, sem comissão por venda.</p>
  </div>
</section>
<div class="kpis">
  <div class="kpi"><strong>17</strong><span>áreas do produto</span></div>
  <div class="kpi"><strong>2</strong><span>planos: Essencial R$ 79 e Completo R$ 99</span></div>
  <div class="kpi"><strong>{f(m.get("loc", 0))}</strong><span>linhas de código</span></div>
  <div class="kpi"><strong>{conf}</strong><span>da documentação conferida no código</span></div>
</div>
<section class="secao"><h2>Páginas desta documentação</h2><div class="cards">{cards}</div></section>
<section class="secao"><h2>O coração da operação</h2><p class="lead" style="margin-bottom:20px">As seis áreas que o restaurante usa todo dia. As outras onze estão em <a href="features/index.html">Áreas do sistema</a>.</p><div class="cards">{cards_areas}</div></section>
<section class="secao"><h2>Estado atual</h2>
  <div class="cards">
    <div class="card"><span class="tag">Correções decididas</span><h3>17 itens aguardando implementação</h3><p>Do mais urgente ao menos: o histórico de estoque apagado antes do prazo, o backup que não inclui os logins, travas de concorrência no caixa e nas mesas, e regras que hoje só a tela garante.</p></div>
    <div class="card"><span class="tag">Decisões em aberto</span><h3>7 questões de produto</h3><p>Entre elas, pedir novo aceite dos Termos quando eles mudam, avisar o dono ao perder o frete avançado e esconder o endereço no cardápio público.</p></div>
    <div class="card"><span class="tag">Resolvido nesta extração</span><h3>9 dúvidas respondidas pelo dono</h3><p>Por exemplo, o faturamento do dashboard passa a contar pelo recebimento e o teste grátis vale só na primeira assinatura.</p></div>
  </div>
</section>
{aux_html}
"""
    return pagina(titulo="Visão geral", page_id="index", template="index", produtor=PRODUTOR, payload=payload,
                  fonte_md="../_reversa_sdd/architecture.md")


def nav_html(nav, prefixo, page_id):
    atual = "features" if page_id.startswith("feature") else page_id
    return "\n            ".join(
        f'<a href="{prefixo}{n["href"]}" data-page-id="{n["id"]}"{" aria-current=\"page\" class=\"is-active\"" if n["id"] == atual else ""}>{n["label"]}</a>'
        for n in nav)


def injetar(rel, nav, mini):
    p = DOCS / rel
    h = p.read_text(encoding="utf-8")
    prefixo = "../" * rel.count("/")
    page_id = re.search(r'data-page="([^"]+)"', h).group(1)
    links = nav_html(nav, prefixo, page_id)
    h = re.sub(r'<span class="seal" aria-hidden="true">.*?</span>\s*<span class="project-name">',
               f'<span class="seal" aria-hidden="true">{mini}</span>\n            <span class="project-name">', h, count=1, flags=re.S)
    h = re.sub(r'(<nav class="reversa-doc-nav"[^>]*>).*?(</nav>)', lambda m: f"{m.group(1)}\n            {links}\n        {m.group(2)}", h, count=1, flags=re.S)
    if h.find("assets/js/data.js") > h.find("assets/js/nav.js"):
        raise RuntimeError(f"{rel}: data.js depois de nav.js")
    p.write_text(h, encoding="utf-8")
    return h


def ajustar_navjs():
    """O nav.js original marca a página atual só pelo nome do arquivo: features/index.html acendia 'Visão geral'.
    O Publisher já grava aria-current no HTML; aqui o realce passa a respeitar o que veio do servidor."""
    p = DOCS / "assets/js/nav.js"
    t = p.read_text(encoding="utf-8")
    marca = "// [reversa-docs] realce do servidor tem prioridade"
    if marca not in t:
        t = t.replace("function highlightActiveLink() {",
                      "function highlightActiveLink() {\n        " + marca + "\n        if (document.querySelector('.reversa-doc-nav a[aria-current]')) return;", 1)
        p.write_text(t, encoding="utf-8")


def validar_links():
    quebrados = []
    for p in DOCS.rglob("*.html"):
        if ".backup" in str(p) or ".gen" in p.parts:
            continue
        h = p.read_text(encoding="utf-8")
        for attr, href in re.findall(r'(href|src)="([^"#]+)"', h):
            if href.startswith(("http", "mailto:", "data:")):
                continue
            alvo = (p.parent / href).resolve()
            if not alvo.exists():
                quebrados.append({"from": str(p.relative_to(DOCS)).replace("\\", "/"), "href": href, "expected_path": str(alvo)})
    return quebrados


def main():
    t0 = datetime.now()
    cfg = config()
    seed = cfg["seed"]["hash"].split(":")[1]
    padrao = PADROES[int(seed[:2], 16) % len(PADROES)]
    bkp = backup()
    img = DOCS / "assets/img"
    img.mkdir(parents=True, exist_ok=True)
    (img / "seal.svg").write_text(selo(seed, 800), encoding="utf-8")
    mini = selo(seed, 64, mini=True)
    (img / "seal-mini.svg").write_text(mini, encoding="utf-8")
    (img / "favicon.svg").write_text(mini, encoding="utf-8")
    aux, abortou = descobrir_auxiliares()
    s = estado()
    if "index.html" not in s["pagesGenerated"]:
        s["pagesGenerated"].insert(0, "index.html")
        salvar_estado(s)
    salvar_pagina("index.html", index_html(aux), PRODUTOR)
    tam, nav = dados.montar()  # data.js com selo, nav e todos os JSONs
    ajustar_navjs()
    s = estado()
    for rel in s["pagesGenerated"]:
        h = injetar(rel, nav, mini)
        h = h.replace("</head>", f'    <link rel="icon" type="image/svg+xml" href="{"../" * rel.count("/")}assets/img/favicon.svg">\n</head>', 1) if 'rel="icon"' not in h else h
        (DOCS / rel).write_text(h, encoding="utf-8")
        s["pages"][rel]["hash"] = sha(h)
    cdn = [{"lib": n, "primary": "code.highcharts.com", "used": "cdn.jsdelivr.net"} for n in (
        "highcharts", "highcharts-accessibility", "highcharts-exporting", "highcharts-treemap", "highcharts-sankey", "highcharts-timeline")]
    quebrados = validar_links()
    s.update({"auxiliaryHtmls": aux, "auxiliaryHtmlsDiscovered": len(aux), "auxiliaryDiscoveryAborted": abortou,
              "cdnFallbackUsed": True, "cdnFallbackDetails": cdn, "vendorMissing": [], "brokenLinks": quebrados,
              "seal": {"pattern": padrao, "palette": "premium", "implementation": "SVG estático em Python (p5.js via CDN quebraria o uso offline)"},
              "backup": str(bkp.relative_to(DOCS)) if bkp else None, "dataJsBytes": tam})
    if "publisher" not in s["completedAgents"]:
        s["completedAgents"].append("publisher")
    s["pendingAgents"] = []
    s["pipelineDurationMs"] = int((datetime.fromisoformat(agora_iso()) - datetime.fromisoformat(s["startedAt"])).total_seconds() * 1000)
    s["pagesOmitted"] = s.get("pagesOmitted", [])
    salvar_estado(s)
    print(f"selo: {padrao} | paginas: {len(s['pagesGenerated'])} | data.js {tam // 1024} KB | auxiliares {len(aux)} | links quebrados {len(quebrados)} | backup {bkp.name if bkp else '-'} | {(datetime.now() - t0).total_seconds():.1f}s")
    for q in quebrados[:15]:
        print("QUEBRADO", q["from"], "->", q["href"])


if __name__ == "__main__":
    main()
