// Gera o esqueleto OpenAPI a partir das rotas reais de src/servidor.js (só leitura do legado).
// Saída: _reversa_sdd/openapi/nymbus-api.yaml
const fs = require("fs");
const src = fs.readFileSync("src/servidor.js", "utf8").split(/\r?\n/);
const rotas = [];
src.forEach((l, i) => {
  const m = l.match(/^app\.(get|post|put|patch|delete)\("([^"]+)"\s*,\s*(.*)$/);
  if (!m) return;
  const [, metodo, caminho, resto] = m;
  const mids = resto.split("async")[0].split("(req")[0];
  const perm = (mids.match(/exigePermissao\("([^"]+)"\)/) || [])[1] || null;
  const gates = ["exigeAuth", "exigeAssinatura", "exigeCaixa", "exigePdv", "exigeImpressao", "exigeSuperAdmin"].filter((g) => mids.includes(g));
  const lim = (mids.match(/(\w+Limiter)/) || [])[1] || null;
  rotas.push({ metodo, caminho, perm, gates, lim, linha: i + 1 });
});

function tag(c) {
  if (c.startsWith("/api/c/") || c === "/c/:slug" || c.startsWith("/api/cep")) return "cardapio-web-publico";
  const seg = c.split("/")[2] || "outros";
  const mapa = {
    admin: "super-admin", plataforma: "super-admin", agente: "impressao", stripe: "assinatura", assinatura: "assinatura",
    caixa: "caixa", pdv: "pdv", mesas: "mesas-e-comandas", comandas: "mesas-e-comandas", pedidos: "pedidos", pedido: "pedidos",
    estoque: "estoque", fornecedores: "fornecedores-e-financeiro", catalogo: "fornecedores-e-financeiro", financeiro: "fornecedores-e-financeiro",
    conta: "conta-e-lgpd", dashboard: "dashboard", cardapio: "cardapio", config: "cardapio", imagem: "cardapio",
    bot: "bot", simulador: "bot", status: "bot",
  };
  return mapa[seg] || "autenticacao";
}

const q = (s) => JSON.stringify(s);
const cabecalho = fs.readFileSync(".reversa/context/openapi-componentes.yaml", "utf8").replace("__TOTAL__", String(rotas.length));
let y = cabecalho + "paths:\n";

const porCaminho = {};
rotas.forEach((r) => { (porCaminho[r.caminho] = porCaminho[r.caminho] || []).push(r); });
const schemaReq = { "post /api/c/:slug/pedido": "PedidoWebPayload", "post /api/pdv/vender": "VendaPdvPayload" };
const schemaRes = {
  "post /api/login": '{ $ref: "#/components/schemas/LoginResposta" }',
  "get /api/pedidos": '{ type: array, items: { $ref: "#/components/schemas/Pedido" } }',
};

Object.keys(porCaminho).sort().forEach((c) => {
  y += `  ${q(c.replace(/:(\w+)/g, "{$1}"))}:\n`;
  const params = [...c.matchAll(/:(\w+)/g)].map((m) => m[1]);
  porCaminho[c].forEach((r) => {
    const auth = r.gates.includes("exigeAuth") || r.gates.includes("exigeSuperAdmin");
    const k = r.metodo + " " + c;
    y += `    ${r.metodo}:\n      tags: [${q(tag(c))}]\n      operationId: ${q(r.metodo + c.replace(/[/:.-]+/g, "_"))}\n`;
    if (auth) y += "      security: [ { bearerAuth: [] } ]\n";
    if (c === "/api/stripe/webhook") y += "      security: [ { stripeSignature: [] } ]\n";
    if (c === "/api/refresh") y += "      security: [ { cookieRefresh: [] } ]\n";
    y += `      x-permissao: ${r.perm ? q(r.perm) : "null"}\n`;
    y += `      x-gates: [${r.gates.map(q).join(", ")}]\n`;
    y += `      x-rate-limit: ${r.lim ? q(r.lim) : "null"}\n`;
    y += `      x-origem: ${q("src/servidor.js:" + r.linha)}\n`;
    if (params.length) {
      y += "      parameters:\n";
      params.forEach((p) => { y += `        - { name: ${p}, in: path, required: true, schema: { type: string } }\n`; });
    }
    if (schemaReq[k]) y += `      requestBody:\n        required: true\n        content: { application/json: { schema: { $ref: "#/components/schemas/${schemaReq[k]}" } } }\n`;
    y += "      responses:\n";
    y += `        "200": { description: OK${schemaRes[k] ? `, content: { application/json: { schema: ${schemaRes[k]} } }` : ""} }\n`;
    const err = [];
    if (r.lim) err.push(["429", "Rate limit"]);
    if (auth) err.push(["401", "Sem sessão válida ou empresa suspensa"]);
    if (r.gates.includes("exigeAssinatura")) err.push(["402", "Assinatura inativa"]);
    if (r.perm || r.gates.some((g) => ["exigeCaixa", "exigePdv", "exigeImpressao"].includes(g))) err.push(["403", "Permissão negada ou recurso do Plano Completo"]);
    err.push(["400", "Validação"], ["500", "Erro inesperado"]);
    err.forEach(([cod, d]) => {
      y += `        "${cod}": { description: ${q(d)}, content: { application/json: { schema: { $ref: "#/components/schemas/Erro" } } } }\n`;
    });
  });
});

fs.mkdirSync("_reversa_sdd/openapi", { recursive: true });
fs.writeFileSync("_reversa_sdd/openapi/nymbus-api.yaml", y);
const semGate = rotas.filter((r) => !r.gates.length).map((r) => r.metodo.toUpperCase() + " " + r.caminho);
console.log("rotas:", rotas.length, "| caminhos:", Object.keys(porCaminho).length, "| sem gate:", semGate.length);
console.log(semGate.join("\n"));
