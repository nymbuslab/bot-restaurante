"""Analyst: metrics.json + metricas.html, timeline.json (dos ADRs, já que chronicle.md não existe) + timeline.html."""
import re
from collections import defaultdict

from comum import (SDD, agora_iso, concluir_agente, ler_json, pagina, salvar_json, salvar_pagina, texto_puro)

PRODUTOR = "reversa-docs-analyst"
HC = "\n    ".join(f'<script src="assets/vendor/{n}.js"></script>' for n in (
    "highcharts", "highcharts-accessibility", "highcharts-exporting", "highcharts-treemap", "highcharts-sankey"))
HC_TL = "\n    ".join(f'<script src="assets/vendor/{n}.js"></script>' for n in (
    "highcharts", "highcharts-accessibility", "highcharts-timeline"))

TEMA = r"""
<script>
if (window.Highcharts) Highcharts.setOptions({
  lang: { decimalPoint: ",", thousandsSep: ".", contextButtonTitle: "Exportar", downloadPNG: "Baixar PNG", downloadSVG: "Baixar SVG", viewFullscreen: "Tela cheia", exitFullscreen: "Sair da tela cheia", printChart: "Imprimir" },
  chart: { backgroundColor: "transparent", style: { fontFamily: "Inter, system-ui, sans-serif" } },
  title: { style: { color: "#eaeaea" } }, credits: { enabled: false },
  xAxis: { labels: { style: { color: "#9b9ba3" } }, lineColor: "#2a2a38", tickColor: "#2a2a38", gridLineColor: "#1f1f2c" },
  yAxis: { labels: { style: { color: "#9b9ba3" } }, gridLineColor: "#1f1f2c", title: { style: { color: "#9b9ba3" } } },
  legend: { itemStyle: { color: "#eaeaea" }, itemHoverStyle: { color: "#d4af37" } },
  tooltip: { backgroundColor: "rgba(15,15,24,.96)", borderColor: "#d4af37", style: { color: "#eaeaea" } },
  exporting: { buttons: { contextButton: { theme: { fill: "transparent" }, symbolStroke: "#9b9ba3" } } }
});
</script>"""


def metricas():
    mods = ler_json("modules.json")["modules"]
    deps = ler_json("deps.json")["edges"]
    area = {m["id"]: m for m in mods}
    por_area = defaultdict(lambda: {"loc": 0, "modules": 0, "color": "#888"})
    for m in mods:
        a = por_area[m["area"]]
        a["loc"] += m["loc"]
        a["modules"] += 1
        a["color"] = m["color"]
    bins = [0, 50, 100, 200, 500, 1000, 3000, 10000]
    cont = [0] * (len(bins) - 1)
    for m in mods:
        for i in range(len(bins) - 1):
            if bins[i] <= m["loc"] < bins[i + 1]:
                cont[i] += 1
                break
    fluxo = defaultdict(int)
    for e in deps:
        s, t = area[e["source"]]["area"], area[e["target"]]["area"]
        if s != t:
            fluxo[(s, t)] += e["weight"]
    testes = len(list((SDD.parent / "test").glob("**/*.test.js")))
    return {
        "schemaVersion": 1, "generatedAt": agora_iso(),
        "treemap_loc_by_folder": sorted(({"folder": k, **v} for k, v in por_area.items()), key=lambda x: -x["loc"]),
        "top_complexity": [{"id": m["id"], "area": m["area"], "complexity": m["complexity"], "loc": m["loc"]}
                           for m in sorted(mods, key=lambda m: -m["complexity"])[:20]],
        "loc_histogram": {"bins": bins, "counts": cont},
        "dependency_sankey": {"nodes": sorted({x for k in fluxo for x in k}),
                              "links": [{"source": s, "target": t, "value": v} for (s, t), v in sorted(fluxo.items(), key=lambda x: -x[1])]},
        "language_distribution": [{"language": "JavaScript", "modules": len(mods), "loc": sum(m["loc"] for m in mods)}],
        "totais": {"arquivos": len(mods), "loc": sum(m["loc"] for m in mods), "areas": len(por_area),
                   "arquivos_teste": testes, "rotas_api": 135, "tabelas": 25, "migracoes": 53},
    }


PAYLOAD_M = """
<p class="lead">Um retrato do tamanho do sistema e de onde está o peso. Os números vêm direto do código. Passe o mouse em qualquer gráfico para ver o detalhe.</p>
<div class="kpis" id="kpis-m"></div>
<div class="grade-2">
  <article class="grafico"><h2>Onde está o código</h2><p class="explica">Cada retângulo é uma área do negócio. O tamanho é a quantidade de linhas.</p><div id="g-treemap" style="height:380px"></div></article>
  <article class="grafico"><h2>Arquivos que pedem mais cuidado</h2><p class="explica">Os 20 arquivos com mais decisões no código (se, senão, repetições). Quanto maior, mais caminhos para testar.</p><div id="g-complex" style="height:380px"></div></article>
  <article class="grafico"><h2>Tamanho dos arquivos</h2><p class="explica">A maioria dos arquivos é pequena, o que é saudável. Poucos gigantes concentram o risco.</p><div id="g-hist" style="height:460px"></div></article>
  <article class="grafico"><h2>Quem depende de quem</h2><p class="explica">Fluxo de dependências entre as áreas. A largura mostra quantas ligações existem.</p><div id="g-sankey" style="height:460px"></div></article>
</div>
<details class="bloco"><summary>Como interpretar estes números</summary><div>
<ul>
<li><strong>Concentração no painel e no servidor.</strong> As duas peças centrais somam metade do código. É a principal dívida técnica registrada na extração (DT-01 e DT-02): toda mudança passa por elas.</li>
<li><strong>Complexidade alta não é defeito.</strong> Ela indica onde um erro custa mais caro e onde os testes automáticos precisam ser mais completos.</li>
<li><strong>Testes.</strong> O projeto tem uma bateria de testes automáticos e outra que roda contra um banco de dados descartável, cobrindo caixa, PDV, mesas e cardápio online.</li>
</ul></div></details>
"""

SCRIPT_M = r"""
<script>
(function () {
  var M = window.RV_DATA && window.RV_DATA.metrics;
  if (!window.Highcharts || !M || !M.totais) { document.querySelector(".grade-2").innerHTML = '<p class="vazio">Gráficos indisponíveis (dados ou biblioteca ausentes).</p>'; return; }
  var T = M.totais, f = function (n) { return n.toLocaleString("pt-BR"); };
  document.getElementById("kpis-m").innerHTML = [
    [f(T.loc), "linhas de código"], [T.arquivos, "arquivos"], [T.areas, "áreas do negócio"], [T.rotas_api, "endereços na API"],
    [T.tabelas, "tabelas no banco"], [T.arquivos_teste, "arquivos de teste"]
  ].map(function (k) { return '<div class="kpi"><strong>' + k[0] + '</strong><span>' + k[1] + '</span></div>'; }).join("");
  Highcharts.chart("g-treemap", { title: { text: null }, series: [{ type: "treemap", layoutAlgorithm: "squarified", borderColor: "#0a0a14", borderWidth: 2,
    dataLabels: { style: { color: "#0a0a14", textOutline: "none", fontWeight: "600" } },
    data: M.treemap_loc_by_folder.map(function (a) { return { name: a.folder, value: a.loc, color: a.color, arquivos: a.modules }; }) }],
    tooltip: { pointFormat: "<b>{point.name}</b><br>{point.value} linhas em {point.arquivos} arquivo(s)" } });
  Highcharts.chart("g-complex", { chart: { type: "bar" }, title: { text: null }, legend: { enabled: false },
    xAxis: { categories: M.top_complexity.map(function (m) { return m.id.replace(/^(src|public)\//, ""); }) }, yAxis: { title: { text: "pontos de decisão" } },
    series: [{ name: "Complexidade", color: "#d4af37", data: M.top_complexity.map(function (m) { return { y: m.complexity, area: m.area, loc: m.loc }; }) }],
    tooltip: { pointFormat: "{point.area}<br><b>{point.y}</b> pontos de decisão em {point.loc} linhas" } });
  var b = M.loc_histogram.bins;
  Highcharts.chart("g-hist", { chart: { type: "column" }, title: { text: null }, legend: { enabled: false },
    xAxis: { categories: M.loc_histogram.counts.map(function (_, i) { return b[i] + " a " + (b[i + 1] - 1); }), title: { text: "linhas por arquivo", style: { color: "#9b9ba3" } } },
    yAxis: { title: { text: "arquivos" }, allowDecimals: false },
    series: [{ name: "Arquivos", color: "#8fa7e6", data: M.loc_histogram.counts, borderColor: "transparent" }] });
  var cores = {}; M.treemap_loc_by_folder.forEach(function (a) { cores[a.folder] = a.color; });
  Highcharts.chart("g-sankey", { title: { text: null }, series: [{ type: "sankey", name: "Ligações", keys: ["from", "to", "weight"],
    nodes: M.dependency_sankey.nodes.map(function (n) { return { id: n, color: cores[n] }; }),
    data: M.dependency_sankey.links.map(function (l) { return [l.source, l.target, l.value]; }),
    dataLabels: { style: { color: "#eaeaea", textOutline: "none", fontWeight: "400" } }, linkOpacity: 0.35 }],
    tooltip: { nodeFormat: "{point.name}", pointFormat: "{point.fromNode.name} usa {point.toNode.name}: <b>{point.weight}</b>" } });
})();
</script>
"""


def timeline():
    eventos = []
    for p in sorted((SDD / "adrs").glob("[0-9][0-9][0-9]-*.md")):
        md = p.read_text(encoding="utf-8")
        titulo = re.search(r"^#\s+ADR-\d+:\s*(.+)$", md, re.M).group(1).strip()
        campo = re.search(r"\*\*Data:\*\*([^·\n]+)", md).group(1)
        datas = re.findall(r"\d{4}-\d{2}-\d{2}", campo)
        if not datas and re.search(r"2026-06", campo):
            datas = ["2026-06-06"]  # "escopo original": primeiro commit do projeto
        status = re.search(r"\*\*Status:\*\*\s*([^·]+)", md).group(1).strip()

        def secao(nome):
            m = re.search(rf"##\s+{nome}\s*\n+(.*?)(?=\n##\s|\Z)", md, re.S)
            return m.group(1).strip() if m else ""
        contexto = texto_puro(re.sub(r"\s+", " ", secao("Contexto")))
        decisao = secao("Decisão")
        decisao_txt = texto_puro(re.sub(r"\s+", " ", re.sub(r"^\s*-\s+", "", decisao, flags=re.M)))
        consequencias = [texto_puro(l[2:]) for l in secao("Consequências").splitlines() if l.startswith("- ")]
        tipo = "remoção" if re.search(r"remo", titulo, re.I) else ("incidente" if re.search(r"incidente", contexto, re.I) else "decisão")
        eventos.append({"id": p.stem[:3], "data": datas[0] if datas else "", "datas": datas, "titulo": titulo, "status": status,
                        "tipo": tipo, "contexto": contexto, "decisao": decisao_txt[:600], "consequencias": consequencias[:4],
                        "fonte": f"_reversa_sdd/adrs/{p.name}"})
    eventos.sort(key=lambda e: (e["data"], e["id"]))
    return {"schemaVersion": 1, "generatedAt": agora_iso(), "fonte": "_reversa_sdd/adrs (chronicle.md ausente)", "events": eventos}


PAYLOAD_T = """
<p class="lead">As decisões que moldaram o sistema, em ordem. Elas foram reconstruídas do histórico do código (931 alterações registradas entre junho e novembro de 2026). Clique num ponto do gráfico para ler a decisão completa.</p>
<article class="grafico"><div id="g-timeline" style="height:420px"></div></article>
<aside class="tldr" id="detalhe-evento" aria-live="polite" style="margin-top:20px"><h2>Detalhe</h2><p>Clique num ponto da linha do tempo para ver o contexto e o que mudou.</p></aside>
<h2 style="margin-top:40px">Todas as decisões</h2>
<div class="linha" id="linha-eventos"></div>
"""

SCRIPT_T = r"""
<script>
(function () {
  var E = (window.RV_DATA && window.RV_DATA.timeline && window.RV_DATA.timeline.events) || [];
  var meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function dataBR(d) { var p = d.split("-"); return +p[2] + " de " + meses[+p[1] - 1] + " de " + p[0]; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function detalhe(e) {
    return "<h2>" + dataBR(e.data) + " · ADR-" + e.id + "</h2><h3 style='font-size:22px;margin:4px 0 10px'>" + esc(e.titulo) + "</h3>" +
      "<p><strong>Por que:</strong> " + esc(e.contexto) + "</p><p style='margin-top:10px'><strong>O que mudou:</strong> " + esc(e.decisao) + "</p>" +
      (e.consequencias.length ? "<ul>" + e.consequencias.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + "</ul>" : "");
  }
  var box = document.getElementById("detalhe-evento");
  document.getElementById("linha-eventos").innerHTML = E.map(function (e) {
    return '<div class="evento" id="adr-' + e.id + '"><time datetime="' + e.data + '">' + dataBR(e.data) + '</time><span class="tag">' + e.tipo + '</span>' +
      "<h3>" + esc(e.titulo) + "</h3><p>" + esc(e.contexto) + "</p></div>";
  }).join("") || '<p class="vazio">Nenhuma decisão encontrada.</p>';
  if (!window.Highcharts || !E.length) { document.getElementById("g-timeline").innerHTML = '<p class="vazio">Gráfico indisponível.</p>'; return; }
  var cor = { "decisão": "#d4af37", "remoção": "#e36f5b", "incidente": "#c97bd6" };
  Highcharts.chart("g-timeline", {
    chart: { type: "timeline", inverted: false }, title: { text: null }, xAxis: { visible: false }, yAxis: { visible: false }, legend: { enabled: false },
    tooltip: { formatter: function () { return "<b>" + dataBR(this.point.data) + "</b><br>" + esc(this.point.titulo); } },
    plotOptions: { series: { cursor: "pointer", point: { events: { click: function () { box.innerHTML = detalhe(this.options); box.scrollIntoView({ behavior: "smooth", block: "nearest" }); } } } } },
    series: [{ dataLabels: { allowOverlap: false, color: "#eaeaea", backgroundColor: "#14141e", borderColor: "#2a2a38", connectorColor: "#2a2a38",
        style: { textOutline: "none", fontWeight: "400", fontSize: "12px" },
        format: '<span style="color:{point.color}">●</span> <b>{point.label}</b><br>{point.description}' },
      marker: { symbol: "circle", radius: 7 },
      data: E.map(function (e) { return Object.assign({}, e, { name: e.titulo, label: dataBR(e.data).replace(/ de 2026$/, ""), description: e.titulo, color: cor[e.tipo] }); }) }]
  });
})();
</script>
"""


def main():
    m = metricas()
    salvar_json("metrics.json", m)
    salvar_pagina("metricas.html", pagina(titulo="O sistema em números", page_id="metricas", template="metricas", produtor=PRODUTOR,
                                         payload=PAYLOAD_M, head_extras=HC, scripts=TEMA + SCRIPT_M,
                                         fonte_md=""), PRODUTOR)
    t = timeline()
    salvar_json("timeline.json", t)
    salvar_pagina("timeline.html", pagina(titulo="Como chegamos até aqui", page_id="timeline", template="timeline", produtor=PRODUTOR,
                                         payload=PAYLOAD_T, head_extras=HC_TL, scripts=TEMA + SCRIPT_T), PRODUTOR)
    concluir_agente("analyst")
    print(f"metricas: {m['totais']} | sankey {len(m['dependency_sankey']['links'])} fluxos")
    print(f"timeline: {len(t['events'])} eventos de {t['events'][0]['data']} a {t['events'][-1]['data']}")
    print(", ".join(f"{e['id']}:{e['data']}:{e['tipo']}" for e in t["events"]))


if __name__ == "__main__":
    main()
