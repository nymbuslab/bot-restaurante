// Identidade do projeto Supabase, das duas formas de string de conexão:
//   Session pooler → usuário `postgres.<ref>`
//   Direct         → host `db.<ref>.supabase.co`
function refDoProjeto(url) {
  try {
    const u = new URL(url);
    const usuario = decodeURIComponent(u.username).replace(/^postgres\./, "");
    if (usuario && usuario !== "postgres") return usuario;
    const m = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i);
    return m ? m[1] : u.hostname;
  } catch (_) {
    return "";
  }
}

function validarDestinoDescartavel({ bancoDeTeste, databaseUrl, databaseUrlProducao = "" }) {
  if (bancoDeTeste !== "1") {
    throw new Error(
      "Falta a marca BANCO_DE_TESTE=1.\n\n" +
        "Ela vive no .env.test e existe para que apontar um banco qualquer aqui\n" +
        "não seja suficiente para a bateria rodar. Modelo: .env.test.example"
    );
  }

  if (!databaseUrl) {
    throw new Error("DATABASE_URL vazia. Preencha o .env.test (modelo em .env.test.example).");
  }

  const refTesteValidada = refDoProjeto(databaseUrl);
  const refProducao = refDoProjeto(databaseUrlProducao);
  if (refProducao && refProducao === refTesteValidada) {
    throw new Error(
      "O .env.test aponta para o MESMO projeto Supabase do .env.\n\n" +
        "Esta bateria cria e APAGA empresas. Contra o banco de produção isso é\n" +
        "perda de dado real, não erro de teste.\n\n" +
        "Crie um projeto Supabase separado e use a string dele no .env.test."
    );
  }

  return refTesteValidada;
}

module.exports = { refDoProjeto, validarDestinoDescartavel };
