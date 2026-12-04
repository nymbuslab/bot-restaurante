// Monta .reversa/context/modules.json a partir dos parciais em .reversa/context/modules/
// e atualiza o checkpoint do Arqueólogo no state.json. Uso: node .reversa/context/montar-modules.js
const fs = require("fs");
const path = require("path");
const dir = path.join(__dirname, "modules");
const arquivos = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
const modules = arquivos.map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
fs.writeFileSync(path.join(__dirname, "modules.json"), JSON.stringify({ generated_at: new Date().toISOString(), modules }, null, 2));

const stateFile = path.join(__dirname, "..", "state.json");
const s = JSON.parse(fs.readFileSync(stateFile, "utf8"));
const todos = JSON.parse(fs.readFileSync(path.join(__dirname, "surface.json"), "utf8")).modules;
const feitos = modules.map((m) => m.name);
s.checkpoints = s.checkpoints || {};
s.checkpoints.archaeologist = Object.assign({}, s.checkpoints.archaeologist, {
  modules_analyzed: feitos,
  modules_pending: todos.filter((m) => !feitos.includes(m)),
  updated_at: new Date().toISOString(),
});
fs.writeFileSync(stateFile, JSON.stringify(s, null, 2));

const planFile = path.join(__dirname, "..", "plan.md");
let plan = fs.readFileSync(planFile, "utf8");
for (const m of feitos) plan = plan.replace("- [ ] **Arqueólogo** — Análise do módulo `" + m + "`", "- ✅ **Arqueólogo** — Análise do módulo `" + m + "`");
fs.writeFileSync(planFile, plan);
console.log("analisados:", feitos.length, "pendentes:", s.checkpoints.archaeologist.modules_pending.length);

// Monta code-analysis.md e data-dictionary.md a partir das partes por módulo.
const partsDir = path.join(__dirname, "parts");
const raiz = path.join(__dirname, "..", "..", "_reversa_sdd");
for (const [prefixo, destino] of [["ca-", "code-analysis.md"], ["dd-", "data-dictionary.md"]]) {
  const partes = fs.readdirSync(partsDir).filter((f) => f.startsWith(prefixo)).sort();
  fs.writeFileSync(path.join(raiz, destino), partes.map((f) => fs.readFileSync(path.join(partsDir, f), "utf8")).join(""));
}
