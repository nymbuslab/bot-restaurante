// Uso: node .reversa/context/marcar-unit.js <unit> [<unit>...]  (ou "global:<arquivo>")
const fs = require("fs"); const p = ".reversa/state.json";
const s = JSON.parse(fs.readFileSync(p, "utf8")); const rp = s.redator_progress;
for (const a of process.argv.slice(2)) {
  if (a.startsWith("global:")) { const g = rp.globals.find(x => x.file === a.slice(7)); if (!g) throw new Error("global? " + a); g.done = true; continue; }
  const u = rp.units.find(x => x.unit === a); if (!u) throw new Error("unit? " + a); u.done = true;
}
rp.updated_at = new Date().toISOString();
fs.writeFileSync(p + ".tmp", JSON.stringify(s, null, 2)); fs.renameSync(p + ".tmp", p);
const feitas = rp.units.filter(u => u.done).length;
console.log(`units ${feitas}/${rp.units.length}; proxima: ${(rp.units.find(u => !u.done) || {}).unit || "globais"}`);
