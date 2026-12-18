// Montagem PURA do relatório de fechamento de caixa (térmica 80mm, 48 colunas).
// Dual-mode: window.Relatorio no browser; module.exports no node --test.
// Helpers de formatação espelham public/comanda.js (duplicados de propósito p/
// não acoplar os dois módulos de impressão; comanda.js segue intacto).
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Relatorio = api;
})(typeof self !== "undefined" ? self : this, function () {
  const LARGURA = 48;
  // Formato BR único (espelha public/dinheiro.js): milhar com ponto — "1.234,56".
  function fmtBR(n) {
    n = Number(n) || 0;
    var neg = n < 0 ? "-" : "";
    var cents = Math.round(Math.abs(n) * 100);
    var dec = String(cents % 100).padStart(2, "0");
    return neg + Math.floor(cents / 100).toLocaleString("pt-BR") + "," + dec;
  }
  function sep(ch) { return (ch || "-").repeat(LARGURA); }
  // Quem abriu e quem fecha (P-07): as duas pessoas só quando são diferentes.
  function textoOperadores(abriu, fecha) {
    const a = String(abriu || "").trim();
    const f = String(fecha || "").trim();
    if (a && f && a !== f) return "Aberto por " + a + ", fechado por " + f;
    return a || f ? "Operador: " + (a || f) : "";
  }
  function centro(txt) {
    const t = String(txt || "");
    if (t.length >= LARGURA) return t.slice(0, LARGURA);
    return " ".repeat(Math.floor((LARGURA - t.length) / 2)) + t;
  }
  function linhaValor(rotulo, valor) {
    let r = String(rotulo || "");
    const v = String(valor || "");
    const maxR = Math.max(1, LARGURA - v.length - 1);
    if (r.length > maxR) r = r.slice(0, maxR);
    return r + " ".repeat(Math.max(1, LARGURA - r.length - v.length)) + v;
  }
  function dataHoraBR(iso) {
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit",
        hour: "2-digit", minute: "2-digit",
      });
    } catch (_) { return ""; }
  }
  function horaBR(iso) {
    try {
      return new Date(iso).toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit",
      });
    } catch (_) { return ""; }
  }
  // Diferença com sinal por extenso: "- R$ 5,00", "+ R$ 1,00" ou "R$ 0,00".
  function valorDiferenca(n) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    if (Math.abs(v) < 0.005) return "R$ " + fmtBR(0);
    return (v > 0 ? "+ R$ " : "- R$ ") + fmtBR(Math.abs(v));
  }

  // Estado do caixa no fechamento (D-08): a MESMA fórmula de CONFERIDO/SOBROU/
  // FALTOU usada pelo cupom impresso, exportada para reuso sem divergir do
  // papel em nenhum caso de borda. Devolve { estado, diferenca }, onde
  // `diferenca` é operador − conferência (positiva = sobrou, negativa = faltou).
  function estadoCaixa(totalOperador, totalConferencia) {
    const op = Number(totalOperador) || 0;
    const conf = Number(totalConferencia) || 0;
    const diferenca = Math.round((op - conf) * 100) / 100;
    const bateu = Math.abs(diferenca) < 0.005;
    return {
      estado: bateu ? "CONFERIDO" : (diferenca > 0 ? "SOBROU" : "FALTOU"),
      diferenca,
    };
  }

  function montarRelatorioFechamento(d) {
    d = d || {};
    const recebido = d.recebidoPorForma || {};
    const cancelado = d.canceladoPorForma || {};
    const formas = d.formas || [];
    const formaDin = d.formaDinheiro || "Dinheiro";
    // Vendas LÍQUIDAS por forma: o recebido menos o que foi cancelado NAQUELA forma.
    // Assim a linha de cada forma reflete o que de fato entrou (ex.: Pix cancelado
    // não infla o Pix). O rastro dos cancelamentos fica na seção CANCELAMENTOS.
    const liquido = (f) => (Number(recebido[f]) || 0) - (Number(cancelado[f]) || 0);
    const L = [];

    L.push(centro("*" + String(d.restaurante || "Caixa").toUpperCase() + "*"));
    L.push(centro("FECHAMENTO DE CAIXA"));
    L.push(centro(dataHoraBR(d.abertoEm) + "  ->  " + dataHoraBR(d.fechadoEm)));
    const operadores = textoOperadores(d.operador, d.fechadoPor);
    if (operadores) L.push(centro(operadores));
    L.push(sep("="));

    // VENDAS — dinheiro + cada forma eletrônica configurada + "Outros" (legado), LÍQUIDAS
    L.push(d.contasRecebidas ? "ENTRADAS POR FORMA" : "VENDAS");
    L.push(linhaValor(formaDin, "R$ " + fmtBR(liquido(formaDin))));
    const contadas = new Set([formaDin]);
    formas.forEach((f) => {
      L.push(linhaValor(f, "R$ " + fmtBR(liquido(f))));
      contadas.add(f);
    });
    let outros = 0;
    for (const k in recebido) if (!contadas.has(k)) outros += liquido(k);
    if (outros > 0) L.push(linhaValor("Outros", "R$ " + fmtBR(outros)));
    L.push(sep("-"));

    // Movimentos
    L.push(linhaValor("Saldo Inicial", "R$ " + fmtBR(d.fundoTroco)));
    L.push(linhaValor("Suprimento", "R$ " + fmtBR(d.suprimentos)));
    L.push(linhaValor("Retirada", "- R$ " + fmtBR(d.sangrias)));
    L.push(sep("-"));

    let totalVendas = 0;
    for (const k in recebido) totalVendas += liquido(k); // vendas LÍQUIDAS (já sem cancelados)
    const dinheiroEmCaixa = (Number(d.fundoTroco) || 0) + (Number(d.suprimentos) || 0)
      + liquido(formaDin) - (Number(d.sangrias) || 0);
    const totalConferencia = (Number(d.fundoTroco) || 0) + (Number(d.suprimentos) || 0)
      + totalVendas - (Number(d.sangrias) || 0);
    if (d.contasRecebidas) L.push(linhaValor("Recebimento de contas", "R$ " + fmtBR(d.contasRecebidas)));
    if (d.vendidoPrazo) L.push(linhaValor("Vendido A Prazo", "R$ " + fmtBR(d.vendidoPrazo)));
    L.push(linhaValor("Total de Vendas", "R$ " + fmtBR(totalVendas - (Number(d.contasRecebidas) || 0) + (Number(d.vendidoPrazo) || 0))));
    L.push(linhaValor("Dinheiro em Caixa", "R$ " + fmtBR(dinheiroEmCaixa)));
    L.push(linhaValor("Total Conferencia", "R$ " + fmtBR(totalConferencia)));
    L.push(sep("="));

    // TROCAS DE OPERADOR: cada passagem do caixa, com a gaveta contada na hora.
    // A diferença de cada troca fica com quem saiu. Sem troca, o bloco não sai.
    const trocas = Array.isArray(d.trocas) ? d.trocas : [];
    if (trocas.length) {
      L.push("TROCAS DE OPERADOR");
      trocas.forEach((t) => {
        L.push((horaBR(t.quando) + "  " + (t.de || "Sem responsável") + " -> " + (t.para || "")).slice(0, LARGURA));
        L.push(linhaValor("  Esperado", "R$ " + fmtBR(t.esperado)));
        L.push(linhaValor("  Contado", "R$ " + fmtBR(t.contado)));
        L.push(linhaValor("  Diferença (" + (t.de || "Sem responsável") + ")", valorDiferenca(t.diferenca)));
        if (t.autorizadoPor) L.push(linhaValor("  Autorizado por", t.autorizadoPor));
      });
      L.push(sep("="));
    }

    // DIFERENÇA POR PERÍODO: quem respondeu pela gaveta em cada trecho do dia.
    const periodos = Array.isArray(d.periodos) ? d.periodos : [];
    if (periodos.length) {
      L.push("DIFERENÇA POR PERÍODO");
      periodos.forEach((p) => {
        const nome = String(p.nome || "").slice(0, 15).padEnd(16, " ");
        L.push(linhaValor(nome + horaBR(p.de) + " a " + horaBR(p.ate), valorDiferenca(p.diferenca)));
      });
      L.push(sep("="));
    }

    // CANCELAMENTOS/ESTORNOS (detalhe) — rastro anti-fraude: cada dedução do caixa.
    const cancs = Array.isArray(d.cancelamentos) ? d.cancelamentos : [];
    if (cancs.length) {
      L.push("CANCELAMENTOS/ESTORNOS");
      cancs.forEach((c) => {
        const rotulo = (c.descricao || "Cancelamento/estorno") + (c.forma ? " (" + c.forma + ")" : "");
        L.push(linhaValor(rotulo, "- R$ " + fmtBR(c.valor)));
      });
      L.push(sep("="));
    }

    // RECEBIDO POR PESSOA (Equipe ligada): quem recebeu quanto no turno. Sem
    // Equipe a lista vem vazia e a seção não sai.
    const pessoas = Array.isArray(d.porOperador) ? d.porOperador : [];
    if (pessoas.length) {
      L.push("RECEBIDO POR PESSOA");
      pessoas.forEach((p) => L.push(linhaValor(p.nome, "R$ " + fmtBR(p.total))));
      L.push(sep("="));
    }

    // FECHAMENTO OPERADOR — dinheiro contado + eletrônico informado
    L.push("FECHAMENTO OPERADOR");
    const elet = d.eletronicoPorForma || {};
    L.push(linhaValor(formaDin, "R$ " + fmtBR(d.contadoDinheiro)));
    let totalElet = 0;
    formas.forEach((f) => {
      const v = Number(elet[f]) || 0; totalElet += v;
      L.push(linhaValor(f, "R$ " + fmtBR(v)));
    });
    L.push(sep("-"));
    const totalOperador = (Number(d.contadoDinheiro) || 0) + totalElet;
    // Estado reutilizado do helper (D-08): mesmo veredito do cupom físico. A
    // tolerância de arredondamento segue aqui (float 0,1+0,2 não pode virar
    // "R$ -0,00").
    const st = estadoCaixa(totalOperador, totalConferencia);
    L.push(linhaValor("Total", "R$ " + fmtBR(totalOperador)));
    L.push(centro(st.estado));
    const bateu = Math.abs(st.diferenca) < 0.005;
    const sinal = bateu ? "R$ " : (st.diferenca > 0 ? "+ R$ " : "- R$ ");
    L.push(linhaValor("Diferença", sinal + fmtBR(bateu ? 0 : Math.abs(st.diferenca))));
    L.push(sep("="));

    return L.join("\n");
  }

  return { montarRelatorioFechamento, fmtBR, estadoCaixa, textoOperadores };
});
