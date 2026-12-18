// ============================================================
// DASHBOARD-CALC — montagem PURA do dashboard a partir dos agregados crus do banco
// (src/pedidos.js → dashboardRaw) + o cardápio (para mapear item → grupo).
//
// Sem I/O, sem Date.now(): recebe `hojeBR` ('YYYY-MM-DD', já no fuso do dono) e
// caminha as datas em UTC (determinístico, sem drift de fuso). Testado em
// test/dashboard-calc.test.js. O front só EXIBE o que sai daqui.
// ============================================================

const MES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MES_LONGO = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const pad2 = (n) => String(n).padStart(2, "0");
const chaveDia = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const ddmm = (y, m, d) => `${pad2(d)}/${pad2(m)}`;
const dmy  = (y, m, d) => `${pad2(d)}/${pad2(m)}/${y}`;
const cap  = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Monta o objeto final do dashboard. `raw` = saída de pedidos.dashboardRaw;
// `cardapio` = { categorias:[{ nome, itens:[{ id, nome }] }] } (para o ranking de grupos).
function montarDashboard(raw, cardapio) {
  raw = raw || {};
  const diarioMap = {};
  (raw.diario || []).forEach((r) => { diarioMap[r.dia] = Number(r.valor) || 0; });
  const mensalMap = {};
  (raw.mensal || []).forEach((r) => { mensalMap[r.mes] = Number(r.valor) || 0; });

  const [hy, hm, hd] = String(raw.hojeBR || "1970-01-01").split("-").map(Number);
  const hojeUTC = Date.UTC(hy, hm - 1, hd);

  // ---- Série diária (30 dias) + janelas hoje / ontem / 7 dias ----
  const serieDia = [];
  let hoje = 0, ontem = 0, sete = 0;
  for (let i = 29; i >= 0; i--) {
    const dt = new Date(hojeUTC - i * 86400000);
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    const valor = diarioMap[chaveDia(y, m, d)] || 0;
    serieDia.push({ rotulo: ddmm(y, m, d), valor });
    if (i === 0) hoje = valor;
    if (i === 1) ontem = valor;
    if (i < 7) sete += valor; // últimos 7 dias (inclui hoje)
  }

  // ---- Série mensal (12 meses) ----
  const serieMes = [];
  for (let i = 11; i >= 0; i--) {
    let mm = hm - 1 - i, yy = hy;
    while (mm < 0) { mm += 12; yy -= 1; }
    const valor = mensalMap[`${yy}-${pad2(mm + 1)}`] || 0;
    serieMes.push({ rotulo: `${cap(MES_ABREV[mm])} de ${yy}`, valor });
  }

  // ---- Vendas por janela (faturamento de produtos, sem frete) ----
  const mes = raw.mes || {};
  const fatMes = Number(mes.fat) || 0;
  const ativos = Number(mes.ativos) || 0;
  const cancel = Number(mes.cancel) || 0;
  const totalMes = Number(mes.total) || 0;
  const vendas = { hoje, ontem, sete, mes: fatMes };

  // Legendas das datas (o front só exibe).
  const ontemDt = new Date(hojeUTC - 86400000);
  const ini7Dt  = new Date(hojeUTC - 6 * 86400000);
  const labels = {
    hoje:  dmy(hy, hm, hd),
    ontem: dmy(ontemDt.getUTCFullYear(), ontemDt.getUTCMonth() + 1, ontemDt.getUTCDate()),
    sete:  `${ddmm(ini7Dt.getUTCFullYear(), ini7Dt.getUTCMonth() + 1, ini7Dt.getUTCDate())} a ${ddmm(hy, hm, hd)}`,
    mes:   `${MES_LONGO[hm - 1]} de ${hy}`,
  };

  // ---- Top 10 produtos (por faturamento) — mescla por descrição ----
  const prod = {};
  (raw.itens || []).forEach((r) => {
    const nome = r.descricao || "—";
    prod[nome] = (prod[nome] || 0) + (Number(r.valor) || 0);
  });
  const top10 = Object.entries(prod).map(([nome, valor]) => ({ nome, valor }))
    .sort((a, b) => b.valor - a.valor).slice(0, 10);

  // ---- Ranking de grupos (por quantidade) — mapeia item → categoria pelo cardápio ----
  const catById = {}, catByNome = {};
  ((cardapio && cardapio.categorias) || []).forEach((c) => (c.itens || []).forEach((it) => {
    if (it.id != null) catById[it.id] = c.nome;
    if (it.nome) catByNome[it.nome] = c.nome;
  }));
  const grupo = {};
  (raw.itens || []).forEach((r) => {
    // item_id vem como string do bigint; as chaves de objeto são string → casa com it.id.
    const cat = catById[r.item_id] || catByNome[r.descricao] || "Outros";
    grupo[cat] = (grupo[cat] || 0) + (Number(r.qtd) || 0);
  });
  const ranking = Object.entries(grupo).map(([nome, qtd]) => ({ nome, qtd }))
    .sort((a, b) => b.qtd - a.qtd).slice(0, 6);

  // ---- Visão geral (qualidade/origem das vendas do mês) ----
  const ticket = ativos ? fatMes / ativos : 0;
  const taxaCanc = totalMes ? Math.round((cancel / totalMes) * 100) : 0;

  const canaisRows = (raw.canais || []).map((r) => ({ nome: r.canal, valor: Number(r.valor) || 0 }));
  const fatCanais = canaisRows.reduce((s, c) => s + c.valor, 0) || 1;
  const canais = canaisRows.sort((a, b) => b.valor - a.valor).slice(0, 3)
    .map((c) => ({ nome: c.nome, pct: Math.round((c.valor / fatCanais) * 100) }));

  const pagRows = (raw.pagamentos || []).map((r) => ({ nome: r.forma, qtd: Number(r.qtd) || 0 }));
  const pagTot = pagRows.reduce((s, p) => s + p.qtd, 0);
  const pagTop = pagRows.sort((a, b) => b.qtd - a.qtd)[0];
  const pagamento = (pagTop && pagTot) ? { nome: pagTop.nome, pct: Math.round((pagTop.qtd / pagTot) * 100) } : null;

  const visao = { ticket, taxaCanc, canais, pagamento };

  return { hojeBR: raw.hojeBR || null, vendas, labels, serieDia, serieMes, top10, ranking, visao };
}

// A consulta retorna centavos inteiros. Em períodos incompletos, os resultados
// conhecidos são calculados sobre a mesma parcela de receita e de custo.
function montarLucratividade(raw) {
  const receita = Number(raw.receita_centavos);
  const receitaConhecida = Number(raw.receita_conhecida_centavos);
  const custo = Number(raw.custo_conhecido_centavos);
  const itensComCusto = Number(raw.itens_com_custo);
  const itensSemCusto = Number(raw.itens_sem_custo);
  const pedidosSemItens = Number(raw.pedidos_sem_itens);
  const receitaSemCusto = receita - receitaConhecida;
  const custoCompleto = itensSemCusto === 0 && pedidosSemItens === 0 && receitaSemCusto === 0;
  const temCustoConhecido = itensComCusto > 0 || custoCompleto;
  const lucroConhecido = receitaConhecida - custo;
  const percentual = (numerador, denominador) => denominador > 0
    ? Math.round(numerador / denominador * 10000) / 100 : null;

  return {
    vendas: receita / 100,
    vendasComCusto: receitaConhecida / 100,
    vendasSemCusto: receitaSemCusto / 100,
    coberturaCustos: percentual(receitaConhecida, receita),
    custoCompleto,
    itensComCusto,
    itensSemCusto,
    pedidosSemItens,
    custoConhecido: temCustoConhecido ? custo / 100 : null,
    lucroBrutoConhecido: temCustoConhecido ? lucroConhecido / 100 : null,
    margemBrutaConhecida: percentual(lucroConhecido, receitaConhecida),
    custoTotal: custoCompleto ? custo / 100 : null,
    lucroBruto: custoCompleto ? lucroConhecido / 100 : null,
    margemBruta: custoCompleto ? percentual(lucroConhecido, receita) : null,
  };
}

const DIA_MS = 86400000;
const TZ_DASHBOARD = "America/Sao_Paulo";
const chaveISO = (dt) => dt.toISOString().slice(0, 10);
const somarDias = (data, dias) => new Date(data.getTime() + dias * DIA_MS);

function dataISO(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || Number(valor.slice(0, 4)) < 1900) return null;
  const data = new Date(`${valor}T00:00:00Z`);
  return Number.isFinite(data.getTime()) && chaveISO(data) === valor ? data : null;
}

function momentoLocal(agora) {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ_DASHBOARD, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(agora);
  const p = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}:${p.second}.${String(agora.getUTCMilliseconds()).padStart(3, "0")}` };
}

function anoAnterior(data) {
  const ano = data.getUTCFullYear() - 1;
  const mes = data.getUTCMonth();
  const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes, Math.min(data.getUTCDate(), ultimoDia)));
}

function resolverPeriodoDashboard(query = {}, agora = new Date()) {
  const local = momentoLocal(agora);
  const hoje = dataISO(local.data);
  const periodo = query.periodo ?? "30dias";
  let inicio, fim = hoje;
  switch (periodo) {
    case "hoje": inicio = hoje; break;
    case "ontem": inicio = fim = somarDias(hoje, -1); break;
    case "7dias": inicio = somarDias(hoje, -6); break;
    case "30dias": inicio = somarDias(hoje, -29); break;
    case "mes": inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)); break;
    case "12meses": inicio = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - 11, 1)); break;
    case "personalizado": inicio = dataISO(query.desde); fim = dataISO(query.ate); break;
    default: throw new Error("Período inválido.");
  }
  if (!inicio || !fim || inicio > fim || fim > hoje || (fim - inicio) / DIA_MS >= 366) {
    throw new Error("Escolha datas válidas de até 366 dias, sem incluir datas futuras.");
  }
  const dias = (fim - inicio) / DIA_MS + 1;
  const granularidade = dias === 1 ? "hora" : dias <= 61 ? "dia" : "mes";
  const parcial = chaveISO(fim) === local.data;
  const janela = (de, ate) => ({
    desde: chaveISO(de), ate: chaveISO(ate), granularidade, parcial,
    inicioLocal: `${chaveISO(de)}T00:00:00`,
    fimLocal: parcial ? `${chaveISO(ate)}T${local.hora}` : `${chaveISO(somarDias(ate, 1))}T00:00:00`,
  });
  const inicioAnterior = periodo === "12meses" ? anoAnterior(inicio) : somarDias(inicio, -dias);
  const fimAnterior = periodo === "12meses" ? anoAnterior(fim) : somarDias(inicio, -1);
  return { periodo, atual: janela(inicio, fim), anterior: janela(inicioAnterior, fimAnterior) };
}

function faixasDashboard(janela) {
  const inicio = dataISO(janela.desde);
  const fim = dataISO(janela.ate);
  if (janela.granularidade === "hora") {
    return Array.from({ length: 12 }, (_, i) => `${janela.desde}T${pad2(i * 2)}:00:00`);
  }
  const faixas = [];
  const mensal = janela.granularidade === "mes";
  for (let d = mensal ? new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), 1)) : inicio;
    d <= fim; d = mensal ? new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)) : somarDias(d, 1)) {
    faixas.push(`${chaveISO(d)}T00:00:00`);
  }
  return faixas;
}

const AGREGADOS_VAZIOS = { receita_centavos: 0, receita_conhecida_centavos: 0, custo_conhecido_centavos: 0,
  itens_com_custo: 0, itens_sem_custo: 0, pedidos_sem_itens: 0 };

function montarDashboardPeriodo(raw, janela, { comCusto, comPagamentos, cardapio }) {
  const total = raw.totais;
  const vendas = Number(total.receita_centavos) / 100;
  const pedidos = Number(total.pedidos);
  const cancelados = Number(total.cancelados);
  const pct = (valor, base) => base > 0 ? Math.round(valor / base * 10000) / 100 : null;
  const indicadores = {
    vendas, pedidos, cancelados,
    ticketMedio: pedidos ? Math.round(Number(total.receita_centavos) / pedidos) / 100 : null,
    taxaCancelamento: pct(cancelados, pedidos + cancelados),
  };
  if (comCusto) indicadores.lucratividade = montarLucratividade(total);
  const porFaixa = new Map(raw.serie.map(r => [r.faixa, r]));
  const serie = faixasDashboard(janela).map(faixa => {
    const r = porFaixa.get(faixa) || AGREGADOS_VAZIOS;
    const ponto = { faixa, vendas: Number(r.receita_centavos) / 100 };
    if (comCusto) ponto.lucratividade = montarLucratividade(r);
    return ponto;
  });
  const fotos = new Map();
  for (const categoria of cardapio?.categorias || []) {
    for (const item of categoria.itens || []) if (item.imagem) fotos.set(String(item.id), item.imagem);
  }
  const produtos = raw.produtos.map(r => {
    const p = { itemId: r.item_id == null ? null : String(r.item_id), descricao: r.descricao,
      unidades: Number(r.unidades), vendas: Number(r.receita_centavos) / 100,
      imagem: r.item_id == null ? null : fotos.get(String(r.item_id)) || null };
    if (comCusto) p.lucratividade = montarLucratividade(r);
    return p;
  });
  const canais = raw.canais.map(r => ({ nome: r.nome, valor: Number(r.centavos) / 100,
    pct: pct(Number(r.centavos), Number(total.receita_centavos)) }));
  const recebido = raw.pagamentos.reduce((s, p) => s + Number(p.recebidos), 0);
  const pagamentos = comPagamentos ? raw.pagamentos.map(p => ({ nome: p.nome,
    recebido: Number(p.recebidos) / 100, deducoes: Number(p.deducoes) / 100,
    liquido: (Number(p.recebidos) - Number(p.deducoes)) / 100, pct: pct(Number(p.recebidos), recebido) })) : null;
  const horarios = Array.from({ length: 7 }, () => Array(12).fill(0));
  raw.horarios.forEach(h => { horarios[h.dia - 1][h.hora / 2] = Number(h.pedidos); });
  return { desde: janela.desde, ate: janela.ate, parcial: janela.parcial, granularidade: janela.granularidade,
    indicadores, serie, produtos, canais, pagamentos, horarios };
}

module.exports = { montarDashboard, montarLucratividade, resolverPeriodoDashboard, montarDashboardPeriodo };
