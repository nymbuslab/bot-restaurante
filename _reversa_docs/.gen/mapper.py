"""Mapper: modules.json, deps.json, arquitetura.html (Code City 3D) e modulos.html (mapa de ligações)."""
import re
import subprocess
from collections import defaultdict
from pathlib import Path

from comum import (RAIZ, CORES_AREA, agora_iso, area_de, concluir_agente, pagina, salvar_json, salvar_pagina)

PRODUTOR = "reversa-docs-mapper"
EXCLUIR = re.compile(r"^(test/|node_modules|_reversa|\.claude/|\.agents/|docs/|design/|agente-impressora/(test|vendor|dist|node_modules)/|agente-impressora/copy-shared)")
DECISAO = re.compile(r"\b(if|for|while|case|catch)\b|&&|\|\||\?(?![.?])")


def arquivos():
    saida = subprocess.run(["git", "ls-files", "*.js"], capture_output=True, text=True, encoding="utf-8").stdout
    return sorted(f for f in saida.splitlines() if f and not EXCLUIR.match(f))


def extrair():
    modulos = []
    for f in arquivos():
        texto = (RAIZ / f).read_text(encoding="utf-8", errors="ignore")
        linhas = [l for l in texto.splitlines() if l.strip() and not l.strip().startswith("//")]
        sem_strings = re.sub(r"(['\"`])(?:\\.|(?!\1).)*\1", "''", "\n".join(linhas))
        area, unit = area_de(f)
        modulos.append({
            "id": f, "name": Path(f).stem, "folder": str(Path(f).parent).replace("\\", "/"),
            "loc": len(linhas), "language": "js",
            "complexity": 1 + len(DECISAO.findall(sem_strings)),
            "area": area, "unit": unit, "color": CORES_AREA.get(area, "#888"),
            "_texto": texto,
        })
    ids = {m["id"] for m in modulos}
    arestas = defaultdict(int)
    for m in modulos:
        for alvo in re.findall(r"require\(\s*['\"](\.{1,2}/[^'\"]+)['\"]\s*\)", m["_texto"]):
            p = (Path(m["folder"]) / alvo)
            cand = str(Path(*[x for x in p.parts])).replace("\\", "/")
            norm = []
            for parte in cand.split("/"):
                if parte == "..":
                    norm and norm.pop()
                elif parte not in (".", ""):
                    norm.append(parte)
            base = "/".join(norm)
            for c in (base, base + ".js", base + "/index.js"):
                if c in ids and c != m["id"]:
                    arestas[(m["id"], c)] += 1
                    break
    for m in modulos:
        m.pop("_texto")
    edges = [{"source": s, "target": t, "weight": w} for (s, t), w in sorted(arestas.items())]
    return modulos, edges, ciclos(ids, edges)


def ciclos(ids, edges):
    adj = defaultdict(list)
    for e in edges:
        adj[e["source"]].append(e["target"])
    idx, low, pilha, na_pilha, res, cont = {}, {}, [], set(), [], [0]

    def visita(v):
        idx[v] = low[v] = cont[0]
        cont[0] += 1
        pilha.append(v)
        na_pilha.add(v)
        for w in adj[v]:
            if w not in idx:
                visita(w)
                low[v] = min(low[v], low[w])
            elif w in na_pilha:
                low[v] = min(low[v], idx[w])
        if low[v] == idx[v]:
            comp = []
            while True:
                w = pilha.pop()
                na_pilha.discard(w)
                comp.append(w)
                if w == v:
                    break
            if len(comp) > 1:
                res.append(sorted(comp))
    for v in sorted(ids):
        if v not in idx:
            visita(v)
    return res


HEAD_3D = '<script src="assets/vendor/three.min.js"></script>\n    <script src="assets/vendor/OrbitControls.js"></script>'

PAYLOAD_3D = """
<p class="lead">Cada prédio é um arquivo do sistema. Quanto mais alto, mais linhas de código. Os prédios ficam agrupados em bairros, um por área do negócio, e a cor mostra a qual área cada um pertence. Arraste para girar, role para aproximar e passe o mouse sobre um prédio para ver o nome.</p>
<div class="kpis" id="kpis-3d"></div>
<div class="palco" id="palco-3d">
  <div class="carregando" id="carregando-3d">Montando a cidade...</div>
  <div class="dica" id="dica-3d" role="status"></div>
</div>
<div class="legenda-areas" id="legenda-3d" aria-label="Áreas do sistema"></div>
<details class="bloco"><summary>Como ler esta cidade</summary><div>
<ul>
<li><strong>Os três arranha-céus</strong> são o painel do restaurante (<code>public/app.js</code>), o servidor que recebe todas as chamadas (<code>src/servidor.js</code>) e o cardápio online. Eles concentram muita coisa num arquivo só, o que torna mudanças mais arriscadas.</li>
<li><strong>Bairros com muitos prédios baixos</strong>, como Caixa e Estoque, são áreas onde a regra foi dividida em peças pequenas e testáveis.</li>
<li><strong>A cor "Complexidade"</strong> (controle ao lado) pinta de vermelho os arquivos com mais decisões dentro, que são os que pedem mais cuidado numa alteração.</li>
</ul></div></details>
"""

SIDEBAR_3D = """
<h2 class="sidebar-titulo">Controles</h2>
<label>Altura dos prédios
  <input type="range" id="ctl-altura" min="0.3" max="3" step="0.1" value="1">
</label>
<label>Cor
  <select id="ctl-cor"><option value="area">Por área</option><option value="complexidade">Por complexidade</option></select>
</label>
<label>Girar sozinho
  <select id="ctl-girar"><option value="sim">Sim</option><option value="nao">Não</option></select>
</label>
"""

SCRIPT_3D = r"""
<script>
(function () {
  var palco = document.getElementById("palco-3d"), dica = document.getElementById("dica-3d");
  var dados = (window.RV_DATA && window.RV_DATA.modules && window.RV_DATA.modules.modules) || [];
  if (!window.THREE || !dados.length) { document.getElementById("carregando-3d").textContent = "Não foi possível montar a cidade (dados ou biblioteca ausentes)."; return; }
  var totalLoc = dados.reduce(function (s, m) { return s + m.loc; }, 0);
  var areas = {}; dados.forEach(function (m) { (areas[m.area] = areas[m.area] || []).push(m); });
  var nomesAreas = Object.keys(areas).sort(function (a, b) { return areas[b].reduce(function(s,m){return s+m.loc},0) - areas[a].reduce(function(s,m){return s+m.loc},0); });
  document.getElementById("kpis-3d").innerHTML =
    '<div class="kpi"><strong>' + dados.length + '</strong><span>arquivos de código</span></div>' +
    '<div class="kpi"><strong>' + totalLoc.toLocaleString("pt-BR") + '</strong><span>linhas de código</span></div>' +
    '<div class="kpi"><strong>' + nomesAreas.length + '</strong><span>áreas do negócio</span></div>';

  var cena = new THREE.Scene(); cena.fog = new THREE.Fog(0x0a0a14, 160, 420);
  var cam = new THREE.PerspectiveCamera(45, palco.clientWidth / palco.clientHeight, 1, 2000);
  var render = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  render.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); render.setSize(palco.clientWidth, palco.clientHeight);
  palco.appendChild(render.domElement);
  var ctl = new THREE.OrbitControls(cam, render.domElement); ctl.enableDamping = true; ctl.autoRotate = true; ctl.autoRotateSpeed = 0.5;
  cena.add(new THREE.AmbientLight(0xffffff, 0.45));
  var sol = new THREE.DirectionalLight(0xfff1c9, 0.9); sol.position.set(80, 160, 60); cena.add(sol);
  var aro = new THREE.DirectionalLight(0x8fa7e6, 0.35); aro.position.set(-120, 60, -80); cena.add(aro);

  // bairros em grade, prédios em grade dentro de cada bairro
  var colunas = Math.ceil(Math.sqrt(nomesAreas.length)), passo = 2.6, folga = 6, predios = [], maxLoc = 1, maxCx = 1;
  dados.forEach(function (m) { maxLoc = Math.max(maxLoc, m.loc); maxCx = Math.max(maxCx, m.complexity); });
  var lados = nomesAreas.map(function (a) { return Math.ceil(Math.sqrt(areas[a].length)); });
  var celula = Math.max.apply(null, lados) * passo + folga;
  nomesAreas.forEach(function (a, i) {
    var cx = (i % colunas - (colunas - 1) / 2) * celula, cz = (Math.floor(i / colunas) - (Math.ceil(nomesAreas.length / colunas) - 1) / 2) * celula;
    var lado = lados[i], cor = new THREE.Color(areas[a][0].color);
    var chao = new THREE.Mesh(new THREE.BoxGeometry(lado * passo + 2, 0.4, lado * passo + 2), new THREE.MeshStandardMaterial({ color: cor, transparent: true, opacity: 0.18 }));
    chao.position.set(cx, -0.2, cz); cena.add(chao);
    areas[a].sort(function (x, y) { return y.loc - x.loc; }).forEach(function (m, j) {
      var h = Math.max(0.6, Math.sqrt(m.loc / maxLoc) * 60);
      var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(m.color), roughness: 0.55, metalness: 0.15, emissive: new THREE.Color(m.color), emissiveIntensity: 0.08 });
      var b = new THREE.Mesh(new THREE.BoxGeometry(passo * 0.78, 1, passo * 0.78), mat);
      b.scale.y = h; b.position.set(cx + (j % lado - (lado - 1) / 2) * passo, h / 2, cz + (Math.floor(j / lado) - (lado - 1) / 2) * passo);
      b.userData = { m: m, h: h }; cena.add(b); predios.push(b);
    });
  });
  var raio = celula * colunas * 1.05; cam.position.set(raio, raio * 0.85, raio); ctl.target.set(0, 14, 0);
  document.getElementById("carregando-3d").remove();

  function pintar(modo) {
    predios.forEach(function (b) {
      var m = b.userData.m, c;
      if (modo === "complexidade") { var t = Math.min(1, m.complexity / Math.max(40, maxCx * 0.35)); c = new THREE.Color().setHSL(0.33 - 0.33 * t, 0.65, 0.5); }
      else c = new THREE.Color(m.color);
      b.material.color.copy(c); b.material.emissive.copy(c);
    });
  }
  document.getElementById("ctl-cor").addEventListener("change", function (e) { pintar(e.target.value); });
  document.getElementById("ctl-altura").addEventListener("input", function (e) {
    var k = parseFloat(e.target.value); predios.forEach(function (b) { b.scale.y = b.userData.h * k; b.position.y = b.scale.y / 2; });
  });
  document.getElementById("ctl-girar").addEventListener("change", function (e) { ctl.autoRotate = e.target.value === "sim"; });

  var leg = document.getElementById("legenda-3d");
  leg.innerHTML = nomesAreas.map(function (a) { return '<span data-area="' + a + '"><i style="background:' + areas[a][0].color + '"></i>' + a + " (" + areas[a].length + ")</span>"; }).join("");
  leg.addEventListener("click", function (e) {
    var s = e.target.closest("span[data-area]"); if (!s) return; s.classList.toggle("apagada");
    var off = s.classList.contains("apagada"); predios.forEach(function (b) { if (b.userData.m.area === s.dataset.area) b.visible = !off; });
  });

  var ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), sobre = null;
  render.domElement.addEventListener("pointermove", function (e) {
    var r = render.domElement.getBoundingClientRect(); mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(mouse, cam); var hit = ray.intersectObjects(predios.filter(function (b) { return b.visible; }))[0];
    if (sobre && (!hit || hit.object !== sobre)) { sobre.material.emissiveIntensity = 0.08; sobre = null; }
    if (hit) {
      sobre = hit.object; sobre.material.emissiveIntensity = 0.6; var m = sobre.userData.m;
      dica.innerHTML = "<strong>" + m.id + "</strong><br>" + m.area + "<br>" + m.loc.toLocaleString("pt-BR") + " linhas · complexidade " + m.complexity;
      dica.style.display = "block"; dica.style.left = Math.min(r.width - 290, e.clientX - r.left + 14) + "px"; dica.style.top = (e.clientY - r.top + 14) + "px";
    } else dica.style.display = "none";
  });
  render.domElement.addEventListener("pointerleave", function () { dica.style.display = "none"; });
  window.addEventListener("resize", function () { cam.aspect = palco.clientWidth / palco.clientHeight; cam.updateProjectionMatrix(); render.setSize(palco.clientWidth, palco.clientHeight); });
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { ctl.autoRotate = false; document.getElementById("ctl-girar").value = "nao"; }
  (function laco() { requestAnimationFrame(laco); ctl.update(); render.render(cena, cam); })();
})();
</script>
"""

HEAD_D3 = '<script src="assets/vendor/d3.v7.min.js"></script>'

PAYLOAD_D3 = """
<p class="lead">Cada bolinha é um arquivo, e cada linha mostra que um arquivo usa outro. Bolinhas maiores têm mais código. Arquivos que dependem uns dos outros ficam próximos, e por isso as áreas do negócio formam ilhas. Arraste uma bolinha para soltá-la do lugar, role para aproximar e clique numa área da legenda para escondê-la.</p>
<div class="kpis" id="kpis-d3"></div>
<div class="palco" id="palco-d3"><svg id="d3-canvas" aria-label="Mapa de ligações entre os arquivos"></svg><div class="dica" id="dica-d3" role="status"></div></div>
<div class="legenda-areas" id="legenda-d3"></div>
<details class="bloco"><summary>O que este mapa revela</summary><div>
<ul>
<li><strong>O servidor (<code>src/servidor.js</code>) é o centro de quase tudo.</strong> Ele recebe todas as chamadas do painel e do cardápio e distribui para as áreas. Por isso as linhas convergem para ele.</li>
<li><strong>Regras compartilhadas</strong>, como grupos de opções, variações e estoque, ficam na pasta <code>public/</code> e são usadas tanto pelo navegador quanto pelo servidor. Assim a conta de preço é a mesma nos dois lados.</li>
<li><strong>O agente de impressão</strong> é uma ilha separada: é um aplicativo instalado no computador da loja, que conversa com o sistema pela internet.</li>
<li>Bolinhas com borda vermelha indicam arquivos que dependem um do outro em círculo. <span id="ciclos-d3"></span></li>
</ul></div></details>
"""

SIDEBAR_D3 = """
<h2 class="sidebar-titulo">Controles</h2>
<label>Força de afastamento
  <input type="range" id="ctl-forca" min="20" max="400" step="10" value="90">
</label>
<label>Distância das ligações
  <input type="range" id="ctl-dist" min="10" max="160" step="5" value="45">
</label>
<label>Rótulos
  <select id="ctl-rotulos"><option value="grandes">Só arquivos grandes</option><option value="todos">Todos</option><option value="nenhum">Nenhum</option></select>
</label>
"""

SCRIPT_D3 = r"""
<script>
(function () {
  var M = (window.RV_DATA && window.RV_DATA.modules && window.RV_DATA.modules.modules) || [];
  var D = (window.RV_DATA && window.RV_DATA.deps) || { edges: [], cycles: [] };
  var palco = document.getElementById("palco-d3"), dica = document.getElementById("dica-d3");
  if (!window.d3 || !M.length) { palco.insertAdjacentHTML("beforeend", '<div class="carregando">Não foi possível montar o mapa (dados ou biblioteca ausentes).</div>'); return; }
  var emCiclo = {}; (D.cycles || []).forEach(function (c) { c.forEach(function (id) { emCiclo[id] = true; }); });
  document.getElementById("ciclos-d3").textContent = (D.cycles || []).length ? "Foram encontrados " + D.cycles.length + " círculos desse tipo." : "Nenhum círculo foi encontrado, o que é um bom sinal.";
  document.getElementById("kpis-d3").innerHTML =
    '<div class="kpi"><strong>' + M.length + '</strong><span>arquivos</span></div>' +
    '<div class="kpi"><strong>' + D.edges.length + '</strong><span>ligações entre eles</span></div>' +
    '<div class="kpi"><strong>' + (D.cycles || []).length + '</strong><span>dependências em círculo</span></div>';
  var nos = M.map(function (m) { return Object.assign({}, m); }), porId = {};
  nos.forEach(function (n) { porId[n.id] = n; });
  var lig = D.edges.filter(function (e) { return porId[e.source] && porId[e.target]; }).map(function (e) { return { source: e.source, target: e.target, weight: e.weight }; });
  var W = palco.clientWidth, H = palco.clientHeight, svg = d3.select("#d3-canvas").attr("viewBox", [0, 0, W, H]);
  var g = svg.append("g");
  svg.call(d3.zoom().scaleExtent([0.2, 5]).on("zoom", function (ev) { g.attr("transform", ev.transform); }));
  var r = d3.scaleSqrt().domain([0, d3.max(nos, function (n) { return n.loc; })]).range([3, 26]);
  var areas = Array.from(new Set(nos.map(function (n) { return n.area; }))).sort();
  var cx = {}, cy = {}; areas.forEach(function (a, i) { var ang = 2 * Math.PI * i / areas.length; cx[a] = W / 2 + Math.cos(ang) * W * 0.3; cy[a] = H / 2 + Math.sin(ang) * H * 0.32; });
  var sim = d3.forceSimulation(nos)
    .force("link", d3.forceLink(lig).id(function (d) { return d.id; }).distance(45).strength(0.25))
    .force("charge", d3.forceManyBody().strength(-90).distanceMax(260))
    .force("x", d3.forceX(function (d) { return cx[d.area]; }).strength(0.07))
    .force("y", d3.forceY(function (d) { return cy[d.area]; }).strength(0.07))
    .force("colide", d3.forceCollide().radius(function (d) { return r(d.loc) + 2; }));
  var linhas = g.append("g").attr("stroke", "#5a5a70").attr("stroke-opacity", 0.45).selectAll("line").data(lig).join("line").attr("stroke-width", function (d) { return Math.min(3, 0.6 + d.weight * 0.4); });
  var bolas = g.append("g").selectAll("circle").data(nos).join("circle")
    .attr("r", function (d) { return r(d.loc); }).attr("fill", function (d) { return d.color; })
    .attr("stroke", function (d) { return emCiclo[d.id] ? "#e36f5b" : "#0a0a14"; }).attr("stroke-width", function (d) { return emCiclo[d.id] ? 3 : 1.2; })
    .style("cursor", "grab")
    .call(d3.drag().on("start", function (ev, d) { if (!ev.active) sim.alphaTarget(0.3).restart(); d.fx = d.x; d.fy = d.y; })
      .on("drag", function (ev, d) { d.fx = ev.x; d.fy = ev.y; }).on("end", function (ev, d) { if (!ev.active) sim.alphaTarget(0); }));
  var rotulos = g.append("g").selectAll("text").data(nos).join("text").text(function (d) { return d.name; })
    .attr("font-size", 11).attr("font-family", "Inter, system-ui, sans-serif").attr("fill", "#eaeaea").attr("pointer-events", "none");
  function filtrarRotulos(modo) { rotulos.attr("display", function (d) { return modo === "todos" || (modo === "grandes" && d.loc > 400) ? null : "none"; }); }
  filtrarRotulos("grandes");
  bolas.on("mouseenter", function (ev, d) {
    var viz = {}; lig.forEach(function (l) { if (l.source.id === d.id) viz[l.target.id] = 1; if (l.target.id === d.id) viz[l.source.id] = 1; });
    linhas.attr("stroke-opacity", function (l) { return l.source.id === d.id || l.target.id === d.id ? 0.95 : 0.06; }).attr("stroke", function (l) { return l.source.id === d.id || l.target.id === d.id ? "#d4af37" : "#5a5a70"; });
    bolas.attr("opacity", function (n) { return n.id === d.id || viz[n.id] ? 1 : 0.25; });
    var usa = lig.filter(function (l) { return l.source.id === d.id; }).length, usado = lig.filter(function (l) { return l.target.id === d.id; }).length;
    dica.innerHTML = "<strong>" + d.id + "</strong><br>" + d.area + "<br>" + d.loc.toLocaleString("pt-BR") + " linhas<br>usa " + usa + " arquivo(s), é usado por " + usado;
    var b = palco.getBoundingClientRect(); dica.style.display = "block"; dica.style.left = Math.min(b.width - 290, ev.clientX - b.left + 14) + "px"; dica.style.top = (ev.clientY - b.top + 14) + "px";
  }).on("mouseleave", function () { linhas.attr("stroke-opacity", 0.45).attr("stroke", "#5a5a70"); bolas.attr("opacity", 1); dica.style.display = "none"; });
  sim.on("tick", function () {
    linhas.attr("x1", function (d) { return d.source.x; }).attr("y1", function (d) { return d.source.y; }).attr("x2", function (d) { return d.target.x; }).attr("y2", function (d) { return d.target.y; });
    nos.forEach(function (d) { var m = r(d.loc) + 4; d.x = Math.max(m, Math.min(W - m, d.x)); d.y = Math.max(m, Math.min(H - m, d.y)); });
    bolas.attr("cx", function (d) { return d.x; }).attr("cy", function (d) { return d.y; });
    rotulos.attr("x", function (d) { return d.x + r(d.loc) + 3; }).attr("y", function (d) { return d.y + 4; });
  });
  document.getElementById("ctl-forca").addEventListener("input", function (e) { sim.force("charge").strength(-e.target.value); sim.alpha(0.6).restart(); });
  document.getElementById("ctl-dist").addEventListener("input", function (e) { sim.force("link").distance(+e.target.value); sim.alpha(0.6).restart(); });
  document.getElementById("ctl-rotulos").addEventListener("change", function (e) { filtrarRotulos(e.target.value); });
  var cores = {}; nos.forEach(function (n) { cores[n.area] = n.color; });
  var leg = document.getElementById("legenda-d3");
  leg.innerHTML = areas.map(function (a) { return '<span data-area="' + a + '"><i style="background:' + cores[a] + '"></i>' + a + "</span>"; }).join("");
  var ocultas = {};
  leg.addEventListener("click", function (e) {
    var s = e.target.closest("span[data-area]"); if (!s) return; s.classList.toggle("apagada"); ocultas[s.dataset.area] = s.classList.contains("apagada");
    bolas.attr("display", function (d) { return ocultas[d.area] ? "none" : null; }); rotulos.attr("display", function (d) { return ocultas[d.area] ? "none" : null; });
    linhas.attr("display", function (l) { return ocultas[l.source.area] || ocultas[l.target.area] ? "none" : null; });
  });
})();
</script>
"""


def main():
    modulos, edges, cyc = extrair()
    salvar_json("modules.json", {"schemaVersion": 1, "generatedAt": agora_iso(), "rootPath": ".", "modules": modulos})
    salvar_json("deps.json", {"schemaVersion": 1, "generatedAt": agora_iso(),
                              "nodes": [{"id": m["id"]} for m in modulos], "edges": edges, "cycles": cyc})
    salvar_pagina("arquitetura.html", pagina(
        titulo="Arquitetura em 3D", page_id="arquitetura", template="arquitetura", produtor=PRODUTOR,
        payload=PAYLOAD_3D, head_extras=HEAD_3D, scripts=SCRIPT_3D, sidebar=SIDEBAR_3D), PRODUTOR)
    salvar_pagina("modulos.html", pagina(
        titulo="Como as partes se ligam", page_id="modulos", template="modulos", produtor=PRODUTOR,
        payload=PAYLOAD_D3, head_extras=HEAD_D3, scripts=SCRIPT_D3, sidebar=SIDEBAR_D3), PRODUTOR)
    concluir_agente("mapper", [{"page": "topologia.html", "reason": "architecture.md descreve uma topologia so (monolito atual), sem variante moderna ou hibrida para comparar"}])
    print(f"modulos {len(modulos)} | loc {sum(m['loc'] for m in modulos)} | arestas {len(edges)} | ciclos {len(cyc)} | areas {len(set(m['area'] for m in modulos))}")
    for c in cyc:
        print("ciclo:", " -> ".join(c))


if __name__ == "__main__":
    main()
