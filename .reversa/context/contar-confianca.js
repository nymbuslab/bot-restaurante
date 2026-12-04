// Conta 🟢/🟡/🔴 por spec em _reversa_sdd e confere os 3 arquivos canônicos por unit.
// Uso: node .reversa/context/contar-confianca.js [--json]
const fs = require("fs");
const path = require("path");
const raiz = "_reversa_sdd";
const ignorar = new Set(["flowcharts", "openapi"]);
const marcas = { verde: /🟢/gu, amarelo: /🟡/gu, vermelho: /🔴/gu };

const arquivos = [];
const units = [];
(function andar(dir) {
  const itens = fs.readdirSync(dir, { withFileTypes: true });
  const nomes = itens.filter((e) => e.isFile()).map((e) => e.name);
  if (nomes.includes("requirements.md") || nomes.includes("design.md") || nomes.includes("tasks.md")) {
    units.push({ unit: dir.slice(raiz.length + 1).replace(/\\/g, "/"), faltando: ["requirements.md", "design.md", "tasks.md"].filter((f) => !nomes.includes(f)) });
  }
  for (const e of itens) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!(dir === raiz && ignorar.has(e.name))) andar(p); }
    else if (e.name.endsWith(".md")) arquivos.push(p);
  }
})(raiz);

const porSpec = arquivos.map((p) => {
  const t = fs.readFileSync(p, "utf8")
    // não conta a legenda da escala
    .replace(/.*🟢 CONFIRMADO.*🟡 INFERIDO.*🔴 LACUNA.*\n?/g, "")
    .replace(/.*🟢 citado.*🟡 citado.*\n?/g, "")
    // nem títulos de seção que só nomeiam a escala
    .replace(/Lacunas Pendentes \(🔴\)|Lacunas 🔴 deste artefato|Lacunas Pendentes 🔴|Lacunas pendentes \(🔴\)/g, "")
    // nem a legenda de cobertura da code-spec matrix
    .replace(/.*🟢 \+ 🟡.*\n?/g, "");
  const c = { verde: (t.match(marcas.verde) || []).length, amarelo: (t.match(marcas.amarelo) || []).length, vermelho: (t.match(marcas.vermelho) || []).length };
  const tot = c.verde + c.amarelo + c.vermelho;
  return { spec: p.slice(raiz.length + 1).replace(/\\/g, "/"), ...c, total: tot, conf: tot ? Math.round((100 * (c.verde + c.amarelo / 2)) / tot) : null };
});

const soma = porSpec.reduce((a, s) => ({ verde: a.verde + s.verde, amarelo: a.amarelo + s.amarelo, vermelho: a.vermelho + s.vermelho }), { verde: 0, amarelo: 0, vermelho: 0 });
const total = soma.verde + soma.amarelo + soma.vermelho;
const saida = { soma, total, confianca: +(100 * (soma.verde + soma.amarelo / 2) / total).toFixed(1), units, porSpec };
if (process.argv.includes("--json")) fs.writeFileSync(".reversa/context/confianca.json", JSON.stringify(saida, null, 2));
console.log(`specs ${porSpec.length} | units ${units.length} | incompletas ${units.filter((u) => u.faltando.length).length}`);
console.log(`🟢 ${soma.verde} | 🟡 ${soma.amarelo} | 🔴 ${soma.vermelho} | total ${total} | confiança ${saida.confianca}%`);
units.filter((u) => u.faltando.length).forEach((u) => console.log("FALTA", u.unit, u.faltando.join(",")));
