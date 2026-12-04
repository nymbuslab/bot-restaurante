// Gera _reversa_sdd/traceability/code-spec-matrix.md cruzando os arquivos do legado
// (git ls-files) com as citações nas specs das units. Só leitura do legado.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const legado = execSync("git ls-files src public index.js testar-bot.js agente-impressora/main agente-impressora/renderer scripts supabase/migrations Dockerfile fly.toml .github/workflows .githooks", { encoding: "utf8" })
  .split(/\r?\n/).filter((f) => /\.(js|sql|html|css|toml|yml)$/.test(f) || f === "Dockerfile" || f.startsWith(".githooks/"));

const raiz = "_reversa_sdd";
const ignorar = new Set(["flowcharts", "adrs", "traceability", "openapi", "user-stories"]);
const specs = [];
(function andar(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (dir === raiz && ignorar.has(e.name)) continue; andar(p); }
    else if (e.name.endsWith(".md") && dir !== raiz) specs.push(p.replace(/\\/g, "/"));
  }
})(raiz);

const texto = Object.fromEntries(specs.map((s) => [s, fs.readFileSync(s, "utf8")]));
const transversais = ["code-analysis.md", "data-dictionary.md", "architecture.md", "erd-complete.md", "c4-components.md"]
  .map((f) => [f, fs.readFileSync(path.join(raiz, f), "utf8")]);

function citado(arquivo, t) {
  const base = path.basename(arquivo);
  if (t.includes(arquivo)) return true;
  // migrações e telas costumam ser citadas pelo nome curto
  const curto = base.replace(/\.(js|sql)$/, "");
  return t.includes("`" + base) || (arquivo.startsWith("supabase/") && t.includes(curto.slice(0, 14)));
}

const linhas = [];
let cobertos = 0, soTransversal = 0;
for (const f of legado) {
  const units = [...new Set(specs.filter((s) => citado(f, texto[s])).map((s) => s.slice(raiz.length + 1).split("/").slice(0, -1).join("/")))];
  let cobertura, destino;
  if (units.length) { cobertura = "🟢"; destino = units.map((u) => "`" + u + "/`").join(", "); cobertos++; }
  else if (transversais.some(([, t]) => citado(f, t))) { cobertura = "🟡"; destino = "só transversal (" + transversais.filter(([, t]) => citado(f, t)).map(([n]) => n).join(", ") + ")"; soTransversal++; }
  else { cobertura = "n/a"; destino = "sem unit"; }
  linhas.push(`| \`${f}\` | ${destino} | ${cobertura} |`);
}

const total = legado.length;
const pct = (n) => ((100 * n) / total).toFixed(1);
const md = `# Code/Spec Matrix

> Gerada pelo Redator (Reversa) em ${new Date().toISOString().slice(0, 10)} pelo script \`.reversa/context/gerar-code-spec-matrix.js\`, que cruza os arquivos versionados do legado com as citações nas specs.
>
> 🟢 citado por pelo menos uma unit · 🟡 citado só em artefato transversal · n/a sem cobertura (candidato a análise)

## Resumo

| Métrica | Valor |
|---------|-------|
| Arquivos do legado considerados | ${total} |
| Cobertos por unit (🟢) | ${cobertos} (${pct(cobertos)}%) |
| Só em artefato transversal (🟡) | ${soTransversal} (${pct(soTransversal)}%) |
| Sem cobertura (n/a) | ${total - cobertos - soTransversal} (${pct(total - cobertos - soTransversal)}%) |
| Cobertura total (🟢 + 🟡) | ${pct(cobertos + soTransversal)}% |

Escopo: \`src/\`, \`public/\` (JS, HTML, CSS), \`index.js\`, \`testar-bot.js\`, \`agente-impressora/main\` e \`renderer\`, \`scripts/\`, \`supabase/migrations/\`, Docker, Fly, workflows e hooks. Testes (\`test/\`) ficam fora: são citados nas tarefas de teste de cada unit.

## Matriz

| Arquivo do legado | Unit correspondente | Cobertura |
|-------------------|---------------------|-----------|
${linhas.join("\n")}
`;
fs.mkdirSync(path.join(raiz, "traceability"), { recursive: true });
fs.writeFileSync(path.join(raiz, "traceability", "code-spec-matrix.md"), md);
console.log(`total ${total} | unit ${cobertos} | transversal ${soTransversal} | n/a ${total - cobertos - soTransversal}`);
console.log(linhas.filter((l) => l.endsWith("| n/a |")).map((l) => l.split("|")[1].trim()).join("\n"));
