function ambienteAuthLocal(valores) {
  const { DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = valores;
  const banco = URL.parse(DATABASE_URL);
  const api = URL.parse(SUPABASE_URL);
  if (valores.BANCO_DE_TESTE !== "1" || !SUPABASE_SERVICE_ROLE_KEY ||
      !banco || !["postgres:", "postgresql:"].includes(banco.protocol) ||
      banco.hostname !== "127.0.0.1" || !banco.port || banco.pathname !== "/postgres" ||
      banco.href.includes("?") || banco.href.includes("#") ||
      !api || api.protocol !== "http:" || api.hostname !== "127.0.0.1" ||
      !api.port || api.username || api.password || api.pathname !== "/" ||
      api.href.includes("?") || api.href.includes("#")) {
    throw new Error("O ensaio exige um Supabase local em 127.0.0.1, com portas explícitas.");
  }
  return { DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY };
}

function conferirDestinosLocais(origem, destino) {
  const portas = [origem.DATABASE_URL, origem.SUPABASE_URL, destino.DATABASE_URL, destino.SUPABASE_URL]
    .map((url) => new URL(url).port);
  if (new Set(portas).size !== portas.length) {
    throw new Error("As portas de origem e destino do ensaio devem ser distintas.");
  }
}

module.exports = { ambienteAuthLocal, conferirDestinosLocais };
