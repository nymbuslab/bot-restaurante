// ============================================================
// PORTEIRO DE PLANO — barra no servidor o recurso que o plano não libera.
//
// `exigeCaixa`, `exigePdv` e `exigeImpressao` eram três funções idênticas em
// servidor.js, trocando só o predicado e o rótulo do log. Esta fábrica gera as
// três com o mesmo corpo.
//
// Uso nas rotas: `if (!(await exigePdv(req, res))) return;`. A função já
// respondeu quando devolve false.
//
// Os gates falam com o banco e são chamados FORA do `try` das rotas. O Express 4
// não captura rejeição de handler async: se o gate estourasse, a requisição
// ficava SEM RESPOSTA NENHUMA, e a tela girava para sempre em vez de mostrar
// erro. Por isso o erro é capturado aqui dentro e vira 500.
//
// O predicado vai pelo NOME e é lido em `empresas` na hora da chamada, como no
// código original, para os dublês de teste continuarem valendo.
// ============================================================

const empresas = require("./empresas");

function porteiroDePlano(predicado, rotulo) {
  return async function (req, res) {
    try {
      const emp = await empresas.buscarPorSlug(req.slug);
      if (!empresas[predicado](emp)) { res.status(403).json({ erro: "Recurso do Plano Completo." }); return false; }
      return true;
    } catch (e) {
      console.error(rotulo + ":", e && e.message);
      res.status(500).json({ erro: "Falha ao verificar o seu plano. Tente de novo." });
      return false;
    }
  };
}

module.exports = { porteiroDePlano };
