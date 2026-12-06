const hoje = "2026-12-05";
const clientes = [
  { id: "laura", nome: "Laura Mendes", tel: "(11) 98888-0137", limite: 50000, prazo: true, excesso: "bloquear", regra: "fixo", dia: 10 },
  { id: "cafe", nome: "Café do Jardim Comércio de Alimentos Ltda.", tel: "(11) 98888-0242", limite: 100000, prazo: true, excesso: "avisar", regra: "dias", dia: 15 },
  { id: "diego", nome: "Diego Alves", tel: "(11) 98888-0894", limite: 25000, prazo: true, excesso: "bloquear", regra: "fixo", dia: 5 },
  { id: "nina", nome: "Nina Santos", tel: "(11) 98888-0176", limite: 0, prazo: false, excesso: "bloquear", regra: "dias", dia: 15 },
];
let contas = [
  { id: 1038, cliente: "laura", origem: "PDV · Balcão", vence: "2026-12-01", valor: 12000, pago: 3000 },
  { id: 1046, cliente: "laura", origem: "Mesa 07", vence: "2026-12-05", valor: 6500, pago: 0 },
  { id: 1051, cliente: "laura", origem: "Comanda 18", vence: "2026-12-10", valor: 11000, pago: 0 },
  { id: 1019, cliente: "laura", origem: "PDV · Balcão", vence: "2026-11-25", valor: 4200, pago: 4200 },
  { id: 1041, cliente: "cafe", origem: "Pedido · Entrega", vence: "2026-12-02", valor: 26000, pago: 0 },
  { id: 1053, cliente: "cafe", origem: "Pedido · Retirada", vence: "2026-12-10", valor: 31500, pago: 0 },
  { id: 1054, cliente: "diego", origem: "PDV · Balcão", vence: "2026-12-05", valor: 8400, pago: 0 },
];
const extrato = [
  { id: 15, cliente: "laura", forma: "Pix", valor: 4200, data: "2026-11-25", partes: [{ id: 1019, valor: 4200 }], saldo: 0 },
  { id: 24, cliente: "laura", forma: "Dinheiro", valor: 3000, data: "2026-12-03", partes: [{ id: 1038, valor: 3000 }], saldo: 9000 },
];
let tela = "receber";
let clienteId = "laura";
let canal = "PDV · Balcão";
let selecionadas = new Set();
let movimentoId = 25;
let vendaId = 1060;
let caixaAberto = true;
const ajustes = [];
const $ = (id) => document.getElementById(id);
const janela = $("janela");
const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const formato = (centavos) => moeda.format(centavos / 100);
const data = (iso) => iso.split("-").reverse().join("/");
const saldo = (conta) => conta.valor - conta.pago;
const soma = (lista, fn = saldo) => lista.reduce((total, item) => total + fn(item), 0);
const clienteAtual = () => clientes.find((c) => c.id === clienteId);
const doCliente = (id) => contas.filter((conta) => conta.cliente === id);
const clienteAberto = (id) => doCliente(id).filter((conta) => saldo(conta) > 0);
const estado = (conta) => saldo(conta) === 0 ? "quitado" : conta.vence < hoje ? "vencido" : conta.vence === hoje ? "hoje" : "futuro";
const nomes = { vencido: "Vencida", hoje: "Vence hoje", futuro: "A vencer", quitado: "Quitada" };
const valorInput = (centavos) => (centavos / 100).toFixed(2).replace(".", ",");

function escapar(texto) {
  return String(texto).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function centavos(texto) {
  const normal = texto.trim().replace(/^(?:R\$\s*)/, "");
  const decimal = normal.includes(",") ? normal.replaceAll(".", "").replace(",", ".") : normal;
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(decimal)) return NaN;
  const [reais, fração = ""] = decimal.split(".");
  return Number(reais) * 100 + Number(fração.padEnd(2, "0"));
}

function botao(texto, acao, classe = "sec", valor = "") {
  return `<button class="${classe}" type="button" data-acao="${acao}" data-valor="${valor}">${texto}</button>`;
}

function mostrar(destino) {
  tela = destino;
  for (const secao of $("principal").querySelectorAll(":scope > section")) secao.hidden = secao.id !== destino;
  for (const item of document.querySelectorAll(".menu button")) {
    const menu = destino === "extrato" ? "receber" : destino;
    const ativo = item.dataset.tela === menu || (menu === "venda" && item.dataset.canal === canal);
    if (ativo) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  if (destino === "receber") renderLista();
  if (destino === "extrato") renderExtrato();
  if (destino === "cliente") renderCliente();
  if (destino === "venda") renderVenda();
}

function titulo(nome, descricao, acao = "") {
  return `<div class="titulo"><div><h1>${nome}</h1><p>${descricao}</p></div>${acao}</div>`;
}

function tabela(cabecalhos, linhas) {
  return `<table><thead><tr>${cabecalhos.map((label) => `<th scope="col">${label}</th>`).join("")}</tr></thead><tbody>${linhas.join("")}</tbody></table>`;
}

function metricas(destino, lista) {
  const abertas = lista.filter((conta) => saldo(conta) > 0);
  const totais = [
    ["Em aberto", soma(abertas), ""],
    ["Vencidas", soma(abertas.filter((conta) => estado(conta) === "vencido")), "vencido"],
    ["Vencem hoje", soma(abertas.filter((conta) => estado(conta) === "hoje")), "hoje"],
    ["A vencer", soma(abertas.filter((conta) => estado(conta) === "futuro")), ""],
  ];
  destino.innerHTML = totais.map(([nome, total, classe]) =>
    `<div><small>${nome}</small><strong class="valor ${classe}">${formato(total)}</strong></div>`).join("");
}

function renderLista() {
  metricas($("resumo"), contas);
  const busca = $("busca").value.trim().toLocaleLowerCase("pt-BR");
  const filtro = $("filtro").value;
  const linhas = [];
  for (const cliente of clientes) {
    if (!`${cliente.nome} ${cliente.tel} ${cliente.tel.replace(/\D/g, "")}`.toLocaleLowerCase("pt-BR").includes(busca)) continue;
    const resultado = doCliente(cliente.id).filter((conta) => filtro === "todos" ||
      (filtro === "aberto" ? saldo(conta) > 0 : estado(conta) === filtro));
    if (!resultado.length) continue;
    const vencida = soma(resultado.filter((conta) => estado(conta) === "vencido"));
    const vence = resultado.filter((conta) => saldo(conta) > 0).map((conta) => conta.vence).sort()[0];
    linhas.push(`<tr><td><div class="nome">${cliente.nome}<small>${cliente.tel}</small></div></td>
      <td data-label="Contas">${resultado.length}</td><td data-label="Em atraso" class="valor ${vencida ? "vencido" : ""}">${formato(vencida)}</td>
      <td data-label="Vencimento">${vence ? data(vence) : "Quitadas"}</td>
      <td data-label="Em aberto" class="valor">${formato(soma(resultado))}</td><td>${botao("Ver extrato", "extrato", "texto", cliente.id)}</td></tr>`);
  }
  $("listaClientes").innerHTML = linhas.length ? tabela(["Cliente", "Contas", "Em atraso", "Vencimento mais próximo", "Em aberto", '<span class="somente-leitor">Ações</span>'], linhas) :
    `<div class="estado"><h2 class="subtitulo">Nenhuma conta encontrada</h2><p class="muted">Tente outro nome ou mude a situação.</p>${botao("Limpar filtros", "limpar")}</div>`;
}

function renderExtrato() {
  const cliente = clienteAtual();
  const todas = doCliente(cliente.id).sort((a, b) => a.vence.localeCompare(b.vence));
  const abertas = todas.filter((conta) => saldo(conta) > 0);
  const marcadas = abertas.filter((conta) => selecionadas.has(conta.id));
  const linhas = todas.map((conta) => `<tr>
    <td><label class="check">${saldo(conta) ? `<input type="checkbox" data-conta="${conta.id}" aria-label="Selecionar conta ${conta.id}" ${selecionadas.has(conta.id) ? "checked" : ""}>` : ""}<span class="nome">Conta #${conta.id}<small>${conta.origem}</small></span></label></td>
    <td data-label="Vencimento"><span class="${estado(conta)}">${data(conta.vence)}<small>${nomes[estado(conta)]}</small></span></td>
    <td data-label="Valor" class="valor">${formato(conta.valor)}</td><td data-label="Recebido" class="valor">${formato(conta.pago)}</td>
    <td data-label="Saldo" class="valor"><strong>${formato(saldo(conta))}</strong></td>
    <td><div class="linha-acoes">${saldo(conta) ? botao("Receber", "uma", "texto", conta.id) + botao("Editar conta", "editar", "texto", conta.id) : '<span class="muted">Quitada</span>'}</div></td>
  </tr>`);
  const historico = extrato.filter((item) => item.cliente === cliente.id).slice().reverse().map((item) => `<tr>
    <td>Recebimento #${item.id}<small>${item.estornado ? "Estornado" : item.forma}</small></td>
    <td data-label="Data">${data(item.data)}</td><td data-label="Valor" class="valor">${formato(item.valor)}</td>
    <td><div class="linha-acoes">${botao("Reimprimir comprovante", "comprovante", "texto", item.id)}${!item.estornado ? botao("Estornar", "estornar", "texto", item.id) : ""}</div></td></tr>`);
  const mudancas = ajustes.filter((item) => item.cliente === cliente.id).slice().reverse();
  $("extrato").innerHTML = `${botao("Voltar para Contas a Receber", "voltar", "texto")}
    ${titulo(cliente.nome, `${cliente.tel} · Extrato do cliente`, botao("Ver cadastro", "cadastro-extrato"))}
    <div class="resumo" id="resumoCliente"></div>
    <div class="superficie">
      <div class="espaco"><h2 class="subtitulo">Contas do cliente</h2><p class="muted">Selecione as contas que o cliente quer pagar ou receba todo o saldo em aberto.</p></div>
      <div class="lista">${linhas.length ? tabela(["Conta / origem", "Vencimento", "Valor", "Recebido", "Saldo", '<span class="somente-leitor">Ações</span>'], linhas) : '<div class="estado"><p>Este cliente ainda não tem contas.</p></div>'}</div>
      <div class="selecao"><div>${abertas.length ? `<label class="check"><input id="todas" type="checkbox" ${marcadas.length === abertas.length ? "checked" : ""}> Selecionar todas em aberto</label>` : '<p class="muted">Sem saldo em aberto.</p>'}
      <span class="muted valor">${marcadas.length ? `${marcadas.length} ${marcadas.length === 1 ? "conta selecionada" : "contas selecionadas"} · ${formato(soma(marcadas))}` : ""}</span></div>
      <div class="linha-acoes">${abertas.length ? botao("Receber todo o saldo", "todas") : ""}${marcadas.length ? botao("Receber selecionadas", "selecionadas", "prim") : ""}</div></div>
    </div>
    <div class="superficie" style="margin-top:var(--space-5)">
      <div class="espaco"><h2 class="subtitulo">Histórico de pagamentos</h2><p class="muted">Abra o comprovante de uma baixa já registrada.</p></div>
      <div class="lista">${historico.length ? tabela(["Pagamento", "Data", "Valor", '<span class="somente-leitor">Ações</span>'], historico) : '<div class="estado"><p>Nenhum pagamento registrado.</p></div>'}</div>
      ${mudancas.length ? `<div class="espaco"><h2 class="subtitulo">Ajustes de contas</h2>${mudancas.map((item) => `<p class="muted">#${item.id} · ${escapar(item.descricao)}</p>`).join("")}</div>` : ""}
    </div>`;
  metricas($("resumoCliente"), todas);
  if ($("todas")) $("todas").indeterminate = marcadas.length > 0 && marcadas.length < abertas.length;
}

function opcoesClientes(selecionado) {
  return clientes.map((cliente) => `<option value="${cliente.id}" ${cliente.id === selecionado ? "selected" : ""}>${cliente.nome}</option>`).join("");
}

function renderCliente() {
  const c = clienteAtual();
  const disponivel = Math.max(0, c.limite - soma(clienteAberto(c.id)));
  $("cliente").innerHTML = `${titulo("Clientes", "Cadastro e condições para vender a prazo.", botao("Ver contas do cliente", "extrato", "sec", c.id))}
    <form class="superficie" id="creditos">
      <div class="espaco"><label>Cliente<select id="clienteFicha">${opcoesClientes(c.id)}</select></label></div>
      <div class="espaco bloco">
        <div><h2 class="subtitulo">Venda A Prazo</h2><p class="muted">${c.limite ? `Crédito disponível de ${formato(disponivel)}` : "Sem limite de crédito configurado."} · Saldo em aberto de ${formato(soma(clienteAberto(c.id)))}</p></div>
        <label class="check"><input type="checkbox" name="prazo" ${c.prazo ? "checked" : ""}> Permitir venda A Prazo</label>
        <div class="grade">
          <label>Limite de crédito (R$)<input name="limite" inputmode="decimal" value="${valorInput(c.limite)}" required><small>Use 0,00 para não limitar o crédito.</small></label>
          <label>Quando passar do limite<select name="excesso"><option value="bloquear">Bloquear a venda</option><option value="avisar" ${c.excesso === "avisar" ? "selected" : ""}>Avisar e deixar confirmar</option></select></label>
          <label>Regra de vencimento<select name="regra" id="regra"><option value="fixo">Todo mês no dia escolhido</option><option value="dias" ${c.regra === "dias" ? "selected" : ""}>Dias após a compra</option></select></label>
          <label><span id="diaLabel">${c.regra === "fixo" ? "Dia do mês" : "Dias após a compra"}</span><input name="dia" type="number" min="1" max="${c.regra === "fixo" ? 31 : 365}" value="${c.dia}" required></label>
        </div>
        <p class="erro-campo" id="erroFicha" role="alert"></p>
        <div class="linha-acoes"><button class="prim" type="submit">Salvar cadastro</button></div>
      </div>
    </form>`;
}

function abrir(tituloJanela, conteudo) {
  janela.innerHTML = `<div class="dialogo-topo"><h2 id="janelaTitulo">${tituloJanela}</h2>${botao("Fechar", "fechar", "sec")}</div>${conteudo}`;
  if (!janela.open) janela.showModal();
  janela.querySelector("h2").tabIndex = -1;
  janela.querySelector("h2").focus();
}

function baixa(ids) {
  const escolhidas = clienteAberto(clienteId).filter((conta) => ids.includes(conta.id));
  const total = soma(escolhidas);
  if (!total) return;
  const uma = escolhidas.length === 1;
  abrir("Registrar recebimento", `<form id="baixa" class="bloco" data-ids="${escolhidas.map((conta) => conta.id).join(",")}">
    <p class="muted">${clienteAtual().nome} · ${uma ? "1 conta" : `${escolhidas.length} contas`} · ${caixaAberto ? "Caixa aberto" : "Caixa fechado"}</p>
    <dl class="miniextrato">${escolhidas.map((conta) => `<dt>Conta #${conta.id} · ${data(conta.vence)}</dt><dd class="valor">${formato(saldo(conta))}</dd>`).join("")}
      <dt><strong>Saldo selecionado</strong></dt><dd class="valor"><strong>${formato(total)}</strong></dd></dl>
    <label>Valor recebido (R$)<input name="valor" inputmode="decimal" value="${valorInput(total)}" required ${uma ? "" : "readonly"}><small>${uma ? "Para dar baixa parcial, informe um valor menor que o saldo." : "Confirme o valor integral das contas selecionadas."}</small></label>
    <label>Forma recebida<select name="forma" required><option value="">Escolha a forma recebida</option><option>Pix</option><option>Dinheiro</option><option>Cartão de débito</option><option>Cartão de crédito</option></select></label>
    <p class="erro-campo" id="erroJanela" role="alert">${caixaAberto ? "" : "Abra o caixa para registrar a entrada."}</p>
    <div class="dialogo-acoes">${botao("Voltar", "fechar")}<button class="prim" type="submit" ${caixaAberto ? "" : "disabled"}>Confirmar recebimento</button></div></form>`);
}

function editar(id) {
  const conta = contas.find((item) => item.id === id);
  abrir(`Editar conta #${id}`, `<form class="bloco" id="editarConta" data-id="${id}">
    <p class="muted">${conta.origem} · Já recebido: ${formato(conta.pago)}</p>
    <div class="grade"><label>Vencimento<input name="vence" type="date" value="${conta.vence}" required></label>
    <label>Valor ajustado da conta (R$)<input name="valor" inputmode="decimal" value="${valorInput(conta.valor)}" required></label></div>
    <label>Motivo do ajuste<input name="motivo" maxlength="120" required></label>
    <p class="muted">O ajuste fica no extrato. A venda original e as baixas registradas permanecem como estão.</p>
    <p class="erro-campo" id="erroJanela" role="alert"></p><div class="dialogo-acoes">${botao("Voltar", "fechar")}<button class="prim" type="submit">Salvar ajuste</button></div></form>`);
}

function avulsa() {
  abrir("Lançar conta avulsa", `<form class="bloco" id="avulsaConta">
    <label>Cliente<select name="cliente">${opcoesClientes(clienteId)}</select></label>
    <div class="grade"><label>Vencimento<input type="date" name="vence" value="${hoje}" required></label>
      <label>Valor (R$)<input name="valor" inputmode="decimal" required></label></div>
    <label>Referência<input name="referencia" placeholder="Ex.: saldo do caderno" maxlength="90" required></label>
    <p class="muted">O lançamento aumenta o saldo a receber do cliente.</p><p class="erro-campo" id="erroJanela" role="alert"></p>
    <div class="dialogo-acoes">${botao("Voltar", "fechar")}<button class="prim" type="submit">Lançar conta</button></div></form>`);
}

function comprovante(id) {
  const item = extrato.find((rec) => rec.id === id);
  const cliente = clientes.find((c) => c.id === item.cliente);
  abrir("Comprovante de pagamento", `<div class="bloco"><div class="cupom">
    <strong>Restaurante demonstração</strong>Comprovante #${id} · ${data(item.data)}
    ${item.estornado ? "<strong>ESTORNADO</strong>" : ""}
    <hr>Cliente: ${cliente.nome}<br>Forma: ${item.forma}<hr>
    ${item.partes.map((parte) => `Conta #${parte.id}: ${formato(parte.valor)}<br>`).join("")}
    <hr><strong>Recebido: ${formato(item.valor)}</strong>Saldo após o recebimento: ${formato(item.saldo)}<hr>Comprovante não fiscal
    </div><p class="muted" id="impressaoStatus" role="status"></p><div class="dialogo-acoes">${botao("Voltar ao extrato", "fechar")}${botao("Imprimir comprovante", "imprimir", "prim")}</div></div>`);
}

function estornar(id) {
  const item = extrato.find((rec) => rec.id === id);
  abrir(`Estornar recebimento #${id}`, `<form class="bloco" id="estornarBaixa" data-id="${id}">
    <p>O saldo em aberto volta a incluir ${formato(item.valor)}. A saída correspondente fica registrada no caixa.</p>
    <label>Motivo do estorno<input name="motivo" required maxlength="120"></label>
    <p class="erro-campo" id="erroJanela" role="alert"></p><div class="dialogo-acoes">${botao("Voltar", "fechar")}<button class="prim" type="submit">Estornar recebimento</button></div></form>`);
}

function vencimento(c) {
  const momento = new Date(`${hoje}T12:00:00Z`);
  if (c.regra === "dias") {
    momento.setUTCDate(momento.getUTCDate() + c.dia);
    return momento.toISOString().slice(0, 10);
  }
  const ano = momento.getUTCFullYear();
  const mes = momento.getUTCMonth();
  const diaNoMes = (m) => new Date(Date.UTC(ano, m, Math.min(c.dia, new Date(Date.UTC(ano, m + 1, 0)).getUTCDate()), 12));
  const atual = diaNoMes(mes);
  const limite = 3 * 86400000;
  return (atual - momento <= limite ? diaNoMes(mes + 1) : atual).toISOString().slice(0, 10);
}

function renderVenda() {
  $("venda").innerHTML = `${titulo("Fechar venda", canal)}
    <form class="superficie" id="vendaPrazo">
      <div class="espaco"><h2 class="subtitulo">Pagamento · ${formato(10000)}</h2><p class="muted">A parte A Prazo vai para o saldo do cliente.</p></div>
      <div class="espaco bloco">
        ${canal.startsWith("Pedido") ? `<label>Tipo de pedido<select id="canalPedido"><option value="Pedido · Entrega">Entrega</option><option value="Pedido · Retirada" ${canal.endsWith("Retirada") ? "selected" : ""}>Retirada</option></select></label>` : ""}
        <div class="grade"><label>Cliente<select name="cliente" id="clienteVenda">${opcoesClientes(clienteId)}</select></label>
          <label>Forma de pagamento<select name="forma" id="formaVenda"><option>A Prazo</option><option>Pix</option><option>Dinheiro</option><option>Cartão de crédito</option></select></label></div>
        <div class="grade" id="dadosVenda"><label>Valor A Prazo (R$)<input name="valor" inputmode="decimal" value="70,00" required></label>
          <label>Vencimento<input type="date" name="vence" min="${hoje}" required></label>
          <label>Forma do valor pago agora<select name="avista"><option>Pix</option><option>Dinheiro</option><option>Cartão de débito</option><option>Cartão de crédito</option></select></label></div>
        <div id="previaVenda" aria-live="polite"></div>
        <p class="erro-campo" id="erroVenda" role="alert"></p>
        <div class="linha-acoes"><button class="prim" type="submit">Concluir venda</button></div>
      </div>
    </form>`;
  $("vendaPrazo").elements.vence.value = vencimento(clienteAtual());
  previaVenda();
}

function previaVenda() {
  const form = $("vendaPrazo");
  const c = clientes.find((cliente) => cliente.id === form.elements.cliente.value);
  const prazo = form.elements.forma.value === "A Prazo";
  $("dadosVenda").hidden = !prazo;
  for (const campo of $("dadosVenda").querySelectorAll("input,select")) campo.disabled = !prazo;
  const valor = prazo ? centavos(form.elements.valor.value) : 0;
  const divida = soma(clienteAberto(c.id));
  const excesso = prazo && c.limite > 0 && divida + valor > c.limite;
  const valido = Number.isSafeInteger(valor) && (prazo ? valor > 0 && valor <= 10000 && c.prazo : true);
  const nota = !prazo ? "" : !c.prazo ? "O cadastro deste cliente não permite venda A Prazo." :
    excesso ? `A venda supera o limite em ${formato(divida + valor - c.limite)}.${c.excesso === "bloquear" ? " Reduza o valor A Prazo." : ""}` : "";
  $("previaVenda").innerHTML = `<dl class="miniextrato"><dt>Pago agora</dt><dd class="valor">${formato(valido ? 10000 - valor : 0)}</dd>
    <dt>Vai para Contas a Receber</dt><dd class="valor">${formato(valido ? valor : 0)}</dd>
    ${prazo ? `<dt>Crédito disponível antes da venda</dt><dd class="valor">${c.limite ? formato(Math.max(0, c.limite - divida)) : "Sem limite"}</dd>` : ""}</dl>
    ${nota ? `<p class="${excesso && c.excesso === "avisar" ? "hoje" : "vencido"}">${nota}</p>` : ""}
    ${excesso && c.excesso === "avisar" ? '<label class="check"><input name="confirma" type="checkbox" required> Confirmar venda acima do limite</label>' : ""}`;
  form.querySelector('button[type="submit"]').disabled = !valido || (excesso && c.excesso === "bloquear");
}

let avisoTimer;
function avisar(texto) {
  clearTimeout(avisoTimer);
  $("aviso").textContent = texto;
  $("aviso").hidden = false;
  avisoTimer = setTimeout(() => { $("aviso").hidden = true; }, 5000);
}

function abrirExtrato(id) {
  clienteId = id;
  selecionadas.clear();
  mostrar("extrato");
}

document.addEventListener("click", (event) => {
  const btn = event.target.closest("button");
  if (!btn) return;
  if (btn.dataset.tela) { mostrar(btn.dataset.tela); return; }
  if (btn.dataset.canal) { canal = btn.dataset.canal; mostrar("venda"); return; }
  const id = Number(btn.dataset.valor);
  switch (btn.dataset.acao) {
    case "voltar": mostrar("receber"); break;
    case "limpar": $("busca").value = ""; $("filtro").value = "aberto"; renderLista(); $("busca").focus(); break;
    case "extrato": abrirExtrato(btn.dataset.valor); break;
    case "cadastro-extrato": mostrar("cliente"); break;
    case "uma": baixa([id]); break;
    case "todas": baixa(clienteAberto(clienteId).map((conta) => conta.id)); break;
    case "selecionadas": baixa([...selecionadas]); break;
    case "editar": editar(id); break;
    case "avulsa": avulsa(); break;
    case "comprovante": comprovante(id); break;
    case "estornar": estornar(id); break;
    case "fechar": janela.close(); break;
    case "imprimir": $("impressaoStatus").textContent = "Impressão simulada. O comprovante mantém o mesmo número."; break;
    case "simular-erro":
      mostrar("receber");
      $("listaClientes").innerHTML = `<div class="estado"><p role="alert">Não foi possível carregar as contas.</p>${botao("Tentar de novo", "voltar")}</div>`;
      break;
    case "simular-carregando":
      mostrar("receber");
      $("listaClientes").innerHTML = `<div class="estado"><p role="status">Carregando contas…</p>${botao("Exibir contas", "voltar")}</div>`;
      break;
    case "simular-caixa":
      caixaAberto = !caixaAberto;
      btn.setAttribute("aria-pressed", String(!caixaAberto));
      btn.textContent = caixaAberto ? "Simular caixa fechado" : "Voltar para caixa aberto";
      avisar(caixaAberto ? "Caixa aberto na simulação." : "Caixa fechado na simulação.");
      break;
  }
});

document.addEventListener("change", (event) => {
  const campo = event.target;
  if (campo.id === "filtro") renderLista();
  if (campo.id === "clienteFicha") { clienteId = campo.value; renderCliente(); }
  if (campo.id === "canalPedido") {
    canal = campo.value;
    $("venda").querySelector(".titulo p").textContent = canal;
  }
  if (campo.id === "regra") {
    $("diaLabel").textContent = campo.value === "fixo" ? "Dia do mês" : "Dias após a compra";
    $("creditos").elements.dia.max = campo.value === "fixo" ? "31" : "365";
  }
  if (campo.id === "clienteVenda" || campo.id === "formaVenda") {
    if (campo.id === "clienteVenda") $("vendaPrazo").elements.vence.value = vencimento(clientes.find((c) => c.id === campo.value));
    previaVenda();
  }
  if (campo.id === "todas" || campo.dataset.conta) {
    if (campo.id === "todas") selecionadas = new Set(campo.checked ? clienteAberto(clienteId).map((item) => item.id) : []);
    else if (campo.checked) selecionadas.add(Number(campo.dataset.conta));
    else selecionadas.delete(Number(campo.dataset.conta));
    renderExtrato();
    const foco = campo.id === "todas" ? $("todas") : document.querySelector(`input[data-conta="${campo.dataset.conta}"]`);
    foco?.focus();
  }
});

document.addEventListener("input", (event) => {
  if (event.target.id === "busca") renderLista();
  if (event.target.form?.id === "vendaPrazo" && event.target.name === "valor") previaVenda();
});

function receber(form, campos) {
  const ids = form.dataset.ids.split(",").map(Number);
  const escolhidas = clienteAberto(clienteId).filter((conta) => ids.includes(conta.id));
  const total = soma(escolhidas);
  const valor = centavos(campos.get("valor"));
  if (!caixaAberto || !Number.isSafeInteger(valor) || valor <= 0 || valor > total || (ids.length > 1 && valor !== total)) {
    $("erroJanela").textContent = `Informe um valor maior que zero e até ${formato(total)}.${ids.length > 1 ? " A baixa em lote quita o total selecionado." : ""}`;
    return;
  }
  const partes = escolhidas.map((conta) => {
    const recebido = ids.length === 1 ? valor : saldo(conta);
    conta.pago += recebido;
    return { id: conta.id, valor: recebido };
  });
  const id = movimentoId++;
  extrato.push({ id, cliente: clienteId, forma: campos.get("forma"), valor, data: hoje, partes, saldo: soma(clienteAberto(clienteId)) });
  selecionadas.clear();
  renderExtrato();
  comprovante(id);
  avisar(`Recebimento #${id} registrado.`);
}

document.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const campos = new FormData(form);
  if (form.id === "baixa") receber(form, campos);
  if (form.id === "editarConta") {
    const conta = contas.find((item) => item.id === Number(form.dataset.id));
    const valor = centavos(campos.get("valor"));
    if (!Number.isSafeInteger(valor) || valor <= 0 || valor < conta.pago) {
      $("erroJanela").textContent = `O valor deve ser positivo e não pode ficar abaixo de ${formato(conta.pago)}, já recebidos.`;
      return;
    }
    const vence = campos.get("vence");
    ajustes.push({ cliente: clienteId, id: conta.id, descricao: `${data(conta.vence)} para ${data(vence)} · ${formato(conta.valor)} para ${formato(valor)} · ${campos.get("motivo")}` });
    conta.valor = valor; conta.vence = vence;
    janela.close(); renderExtrato(); avisar("Ajuste registrado no extrato.");
  }
  if (form.id === "avulsaConta") {
    const valor = centavos(campos.get("valor"));
    if (!Number.isSafeInteger(valor) || valor <= 0) { $("erroJanela").textContent = "Informe um valor maior que zero."; return; }
    const cliente = campos.get("cliente");
    contas.push({ id: vendaId++, cliente, origem: escapar(campos.get("referencia")), vence: campos.get("vence"), valor, pago: 0 });
    janela.close(); abrirExtrato(cliente); avisar("Conta avulsa lançada.");
  }
  if (form.id === "estornarBaixa") {
    const item = extrato.find((rec) => rec.id === Number(form.dataset.id));
    if (item.estornado || !caixaAberto) { $("erroJanela").textContent = "Confira se o caixa está aberto e se o recebimento ainda pode ser estornado."; return; }
    for (const parte of item.partes) contas.find((conta) => conta.id === parte.id).pago -= parte.valor;
    item.estornado = true;
    ajustes.push({ cliente: clienteId, id: item.id, descricao: `Estorno de ${formato(item.valor)} · ${campos.get("motivo")}` });
    janela.close(); renderExtrato(); avisar("Recebimento estornado.");
  }
  if (form.id === "creditos") {
    const limite = centavos(campos.get("limite"));
    if (!Number.isSafeInteger(limite)) { $("erroFicha").textContent = "Informe um limite válido, como 500,00."; return; }
    Object.assign(clienteAtual(), { limite, prazo: campos.has("prazo"), excesso: campos.get("excesso"), regra: campos.get("regra"), dia: Number(campos.get("dia")) });
    renderCliente(); avisar("Cadastro salvo.");
  }
  if (form.id === "vendaPrazo") {
    const valor = campos.get("forma") === "A Prazo" ? centavos(campos.get("valor")) : 0;
    const cliente = campos.get("cliente");
    if (valor > 0) {
      contas.push({ id: vendaId++, cliente, origem: canal, vence: campos.get("vence"), valor, pago: 0 });
      abrirExtrato(cliente);
      avisar(`Venda concluída. ${formato(valor)} em Contas a Receber.`);
    } else { mostrar("receber"); avisar("Venda à vista concluída na simulação."); }
  }
});

mostrar(tela);
