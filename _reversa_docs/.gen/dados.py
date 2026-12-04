"""Monta assets/js/data.js (window.RV_DATA), a única fonte de dados das páginas (sem fetch, abre via file://)."""
import json

from comum import DOCS, DADOS, config, estado

ROTULOS = [
    ("index", "index.html", "Visão geral"),
    ("arquitetura", "arquitetura.html", "Arquitetura 3D"),
    ("modulos", "modulos.html", "Ligações"),
    ("metricas", "metricas.html", "Métricas"),
    ("timeline", "timeline.html", "Decisões"),
    ("glossario", "glossario.html", "Glossário"),
    ("deck", "deck.html", "Apresentação"),
    ("features", "features/index.html", "Áreas do sistema"),
]


def montar():
    cfg, s = config(), estado()
    geradas = set(s.get("pagesGenerated", []))
    nav = [{"id": i, "href": h, "label": l} for i, h, l in ROTULOS if h in geradas or i == "index"]

    def j(nome):
        p = DADOS / nome
        return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}

    def svg(nome):
        p = DOCS / "assets" / "img" / nome
        return p.read_text(encoding="utf-8") if p.exists() else ""

    rv = {
        "modules": j("modules.json"), "deps": j("deps.json"), "metrics": j("metrics.json"),
        "timeline": j("timeline.json"), "glossary": j("glossary.json"), "featuresIndex": j("features-index.json"),
        "sealSvg": svg("seal.svg"), "sealMiniSvg": svg("seal-mini.svg"),
        "seedShort": cfg["seed"]["hash"].split(":")[1][:8], "nav": nav,
        "config": {k: cfg["interview"][k] for k in ("visualStyle", "readerProfile", "depth")},
    }
    destino = DOCS / "assets" / "js" / "data.js"
    destino.write_text("/* Gerado pelo Time Reversa Docs. Não editar à mão. */\nwindow.RV_DATA = "
                       + json.dumps(rv, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    return destino.stat().st_size, nav


if __name__ == "__main__":
    tam, nav = montar()
    print(f"data.js {tam // 1024} KB, nav: {', '.join(n['label'] for n in nav)}")
