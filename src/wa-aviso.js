// ============================================================
// WA-AVISO — o que acontece quando o WhatsApp de um restaurante cai.
//
// 1. Incidente no Monitoramento do super-admin (`whatsapp_desconectado`; o 403
//    mantém o tipo antigo `whatsapp_recusado`).
// 2. Estado persistido ("desconectado desde" + motivo), para o painel mostrar o
//    aviso mesmo depois de um restart.
// 3. E-mail ao dono, uma vez por queda, só para quem tem acesso liberado.
//
// Best-effort do começo ao fim: nada aqui pode derrubar o handler do socket.
// ============================================================

const incidentes = require("./incidentes");
const waEstado = require("./wa-estado");
const empresas = require("./empresas");
const email = require("./email");

async function avisarQueda(slug, motivo, code) {
  if (motivo === "whatsapp_recusado") {
    void incidentes.registrar("whatsapp_recusado", slug, { agruparPorMensagem: true });
  } else {
    void incidentes.registrar("whatsapp_desconectado", `${slug}: ${motivo} (${code ?? "sem código"})`, { agruparPorMensagem: true });
  }

  let estado = null;
  try {
    ({ estado } = await waEstado.marcarDesconectado(slug, motivo));
  } catch (e) {
    console.error(`[${slug}] wa-aviso: não gravou o estado:`, e.message);
    return;
  }

  try {
    const emp = await empresas.buscarPorSlug(slug);
    if (!empresas.acessoLiberado(emp)) return;
    if (!(await waEstado.reivindicarAviso(slug))) return; // já avisado nesta queda
    await email.whatsappDesconectado(emp.email, emp.nome, estado && estado.desconectadoEm, motivo);
  } catch (e) {
    console.error(`[${slug}] wa-aviso: e-mail falhou:`, e.message);
  }
}

module.exports = { avisarQueda };
