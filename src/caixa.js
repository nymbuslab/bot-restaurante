// ============================================================
// CAIXA — abertura/fechamento + recebimento por pedido + sangria/
// suprimento. Isolado por empresa_id (padrão do pedidos.js).
// Cálculos puros ficam em caixa-calc.js.
// ============================================================
const path = require("path");
const db = require("./db");
const calc = require("./caixa-calc");
const store = require("./store");
const pdv = require("./pdv"); // normalizarPagamentos (troco só no dinheiro; não confia no cliente)
const formasPag = require("../public/pagamentos"); // normalizarFormasPagamento (descarta legado "A Prazo")
const relatorioCaixa = require("../public/relatorio-caixa"); // dual-mode Node/browser
const receber = require("./contas-receber");
const rastroEquipe = require("./equipe-rastro"); // quem fez e quem autorizou (D-17)

const slugDe = (dir) => path.basename(dir);
const idCache = {};

async function empresaId(dir) {
  const slug = slugDe(dir);
  if (idCache[slug]) return idCache[slug];
  const r = await db.query("SELECT id FROM empresas WHERE slug = $1", [slug]);
  if (!r.rows[0]) throw new Error("Tenant não encontrado: " + slug);
  idCache[slug] = r.rows[0].id;
  return idCache[slug];
}

// Conta pedidos do turno (criados desde a abertura do caixa) ainda NÃO recebidos.
// Usado pelo RESUMO da tela (pendência do turno); o gate de fechamento usa
// _contarAReceberTotal (qualquer data). Pedidos de DELIVERY/local (mesa_id NULL)
// ainda a receber no turno. Exclui cancelados (nunca recebem → travavam o
// fechamento) e mesas (contadas à parte: mesa se recebe na própria mesa).
async function _contarAReceber(empId, abertoEm) {
  const r = await db.query(
    `SELECT COUNT(*)::int AS n FROM pedidos
      WHERE empresa_id = $1 AND recebido_em IS NULL AND status <> 'cancelado'
        AND mesa_id IS NULL AND criado_em >= $2`,
    [empId, abertoEm]
  );
  return r.rows[0].n;
}

// Conta QUALQUER pedido a receber (do turno ou de dias anteriores). Base da regra
// "todos os pedidos precisam ser recebidos antes de fechar": o caixa não fecha com
// pendência em aberto de nenhuma data. Antes (até 2026-09-12) o fechamento só
// considerava o turno; a contagem nova é usada APENAS no gate (OC-2026-0001).
async function resumoAReceberTotal(empId) {
  const r = await db.query(
    `SELECT COUNT(*)::int AS n, MIN(criado_em) AS mais_antigo_em FROM pedidos
      WHERE empresa_id = $1 AND recebido_em IS NULL AND status <> 'cancelado'
        AND mesa_id IS NULL`,
    [empId]
  );
  return { quantidade: r.rows[0].n, maisAntigoEm: r.rows[0].mais_antigo_em ? new Date(r.rows[0].mais_antigo_em).toISOString() : null };
}

async function _contarAReceberTotal(empId) {
  return (await resumoAReceberTotal(empId)).quantidade;
}

// Pedidos a receber anteriores ao turno atual aparecem no resumo (o recebimento
// deles entra no caixa aberto quando for feito): se ficassem invisiveis, uma
// pendencia velha passaria como se nao existisse. O FECHAMENTO, porem, considera
// QUALQUER pendencia via _contarAReceberTotal — o caixa só fecha com tudo recebido.
async function _resumoAReceberAntigos(empId, abertoEm) {
  const r = await db.query(
    `SELECT COUNT(*)::int AS quantidade,
            COALESCE(SUM(total), 0)::numeric AS total,
            MIN(criado_em) AS mais_antigo_em
       FROM pedidos
      WHERE empresa_id = $1 AND recebido_em IS NULL AND status <> 'cancelado'
        AND mesa_id IS NULL AND criado_em < $2`,
    [empId, abertoEm]
  );
  const row = r.rows[0] || {};
  return {
    quantidade: Number(row.quantidade) || 0,
    total: Number(row.total) || 0,
    maisAntigoEm: row.mais_antigo_em ? new Date(row.mais_antigo_em).toISOString() : null,
  };
}

// Mesas com consumo em aberto (não-livres) — bloqueiam o fechamento do caixa
// (o consumo ainda não entrou), mas com mensagem própria (feche na aba Mesas).
async function _contarMesasAbertas(empId) {
  const r = await db.query(
    "SELECT COUNT(*)::int AS n FROM mesas WHERE empresa_id = $1 AND status <> 'livre'",
    [empId]
  );
  return r.rows[0].n;
}

// `vencido` = caixa aberto num dia-calendário anterior (fuso BR). Regra: o caixa
// deve ser fechado ao fim do expediente / ao virar o dia; enquanto vencido, o PDV
// fica bloqueado (não inicia venda) até fechar e abrir um novo.
async function caixaAberto(dir) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT *,
            (aberto_em AT TIME ZONE 'America/Sao_Paulo')::date
              < (now() AT TIME ZONE 'America/Sao_Paulo')::date AS vencido
       FROM caixas WHERE empresa_id = $1 AND status = 'aberto' ORDER BY id DESC LIMIT 1`,
    [empId]
  );
  return r.rows[0] || null;
}

// Relê o caixa aberto TRAVANDO a linha, dentro da transação do chamador. Ler
// antes do BEGIN e carregar o id até o fim deixa uma janela onde `fecharCaixa`
// passa no meio: o movimento entra num turno já conferido, já relatado e já
// impresso, e o relatório guardado passa a divergir do banco. Também serializa
// quem depende do saldo (a sangria lê o teto DEPOIS desta trava, então duas
// sangrias simultâneas viram uma fila em vez de passarem as duas).
//
// `dinheiro` (padrão true): o chamador vai movimentar dinheiro, então só o
// responsável pelo caixa passa (exigirResponsavel). Quem não mexe na gaveta
// (comanda, entrega sem pagamento, assumir o caixa) passa { dinheiro: false }.
async function _travarCaixaAberto(client, empId, { dinheiro = true } = {}) {
  const r = await client.query(
    `SELECT *,
            (aberto_em AT TIME ZONE 'America/Sao_Paulo')::date
              < (now() AT TIME ZONE 'America/Sao_Paulo')::date AS vencido
       FROM caixas WHERE empresa_id = $1 AND status = 'aberto'
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [empId]
  );
  if (!r.rows[0]) throw new Error("O caixa foi fechado. Abra um novo caixa antes de continuar.");
  if (dinheiro) exigirResponsavel(r.rows[0]);
  return r.rows[0];
}

// Caixa com responsável (2026-12-17): com a Equipe ligada, só quem está com o
// caixa movimenta dinheiro nele. Outra pessoa precisa ASSUMIR (troca de
// operador, com a gaveta contada) ou fechar o caixa. Sem pessoa identificada
// (Equipe desligada, ou o dono do e-mail) nada muda.
function exigirResponsavel(cx, rastro) {
  const ator = (rastro || rastroEquipe.rastroAtual()).ator;
  if (!ator || !cx) return;
  if (cx.responsavel_id && cx.responsavel_id === ator.id) return;
  const nome = String(cx.responsavel_nome || "").trim();
  const e = new Error(nome
    ? "Este caixa está com " + nome + ". Assuma o caixa para continuar."
    : "Este caixa está sem responsável. Assuma o caixa para continuar.");
  e.code = "caixa_de_outra_pessoa";
  e.status = 409;
  throw e;
}

// Data DD/MM (fuso BR) de um timestamp — usada em mensagens ("caixa de 23/06").
function _dataBR(ts) {
  return new Date(ts).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
}

// Regra do PDV para os QUATRO tipos de venda (Balcão, Entrega, Retirada, Comanda):
// caixa aberto E do dia. Decisão de 2026-11-29; antes só o Balcão conferia, e uma
// requisição direta criava pedido "a receber" sem caixa nenhum.
//
// `conferirCaixaParaVender` é a conferência cedo, fora da transação, só para dar
// o erro claro. Quem vale é `travarCaixaParaVender`, dentro da transação e ANTES
// da baixa de estoque (ordem caixa → estoque → pedido): serializa a venda com o
// `fecharCaixa`, que trava a mesma linha.
async function conferirCaixaParaVender(dir) {
  const cx = await caixaAberto(dir);
  if (!cx) throw new Error("Abra o caixa antes de vender no PDV.");
  if (cx.vencido) throw new Error("O caixa de " + _dataBR(cx.aberto_em) + " precisa ser fechado antes de vender. Feche o caixa do dia anterior e abra um novo.");
  return cx;
}

async function travarCaixaParaVender(client, dir, opts) {
  const empId = await empresaId(dir);
  const cx = await _travarCaixaAberto(client, empId, opts);
  if (cx.vencido) throw new Error("O caixa precisa ser fechado antes de vender. Feche o caixa do dia anterior e abra um novo.");
  return cx;
}

async function abrirCaixa(dir, { fundoTroco, operador, obsAbertura }) {
  const empId = await empresaId(dir);
  const fundo = Number(fundoTroco) || 0;
  if (fundo < 0) throw new Error("Fundo de troco inválido.");
  const aberto = await caixaAberto(dir);
  if (aberto) throw new Error("Já existe um caixa aberto.");
  // Com a Equipe ligada, quem abre é o operador (D-14); o texto do corpo vale
  // só sem pessoa identificada, como antes.
  const [abertoPorId, abertoPorNome] = rastroEquipe.valoresCriadoPor();
  try {
    const r = await db.query(
      `INSERT INTO caixas (empresa_id, fundo_troco, operador, obs_abertura, aberto_por_id, aberto_por_nome,
                           responsavel_id, responsavel_nome, responsavel_desde)
       VALUES ($1, $2, $3, $4, $5, $6, $5, $6, CASE WHEN $5::uuid IS NULL THEN NULL ELSE now() END) RETURNING *`,
      [empId, fundo, abertoPorNome || (operador || "").trim() || null, (obsAbertura || "").trim() || null, abertoPorId, abertoPorNome]
    );
    return r.rows[0];
  } catch (e) {
    // Corrida: o pré-check passou mas o índice único (caixas_um_aberto_por_empresa)
    // barrou o 2º INSERT → mensagem amigável em vez do erro cru do Postgres.
    if (e && e.code === "23505") throw new Error("Já existe um caixa aberto.");
    throw e;
  }
}

// Recebe um pedido a-receber. Aceita SPLIT (`pagamentos: [{forma, valor}]`) ou uma
// forma única (`{forma, valor}`, compat). A soma tem de bater com o total do pedido
// (anti-fraude — não confia no cliente); insere um movimento por forma e grava o
// resumo em `pedido.pagamento` (reflete como foi pago de fato).
async function receberPedido(dir, pedidoId, opts) {
  const empId = await empresaId(dir);
  const raw = (opts && Array.isArray(opts.pagamentos) && opts.pagamentos.length)
    ? opts.pagamentos
    : [{ forma: opts && opts.forma, valor: opts && opts.valor }];
  // Normaliza no SERVIDOR (troco só no dinheiro; valorPago = valor nas demais formas) —
  // mesma regra do PDV/Mesas, não confia no valorPago/troco do cliente.
  const pagamentos = pdv.normalizarPagamentos(raw).filter((p) => p.valor > 0);
  if (!pagamentos.length) throw new Error("Valor deve ser positivo.");
  const soma = Math.round(pagamentos.reduce((s, p) => s + p.valor, 0) * 100) / 100;
  // Confere cedo para dar erro claro antes de abrir conexão; a decisão que vale
  // é a releitura travada lá dentro.
  if (!(await caixaAberto(dir))) throw new Error("Abra o caixa antes de receber.");
  // Transação + FOR UPDATE: evita duplo recebimento em caso de corrida/falha
  // (os INSERTs dos movimentos e o UPDATE do pedido viram tudo-ou-nada).
  return db.comTransacao(async (client) => {
    const caixa = await _travarCaixaAberto(client, empId);
    const ped = await client.query(
      "SELECT id, numero, recebido_em, total, origem, tipo_entrega, status FROM pedidos WHERE empresa_id = $1 AND id = $2 FOR UPDATE",
      [empId, pedidoId]
    );
    if (!ped.rows[0]) throw new Error("Pedido não encontrado.");
    // Mesa se recebe na aba Mesas (com taxa de serviço/fechamento). Trava no servidor,
    // não só no front — evita desencontrar a conta da mesa por requisição forjada.
    if (ped.rows[0].origem === "mesa") throw new Error("Pedido de mesa é recebido na aba Mesas.");
    if (ped.rows[0].recebido_em) throw new Error("Pedido já recebido.");
    if (ped.rows[0].status === "cancelado") throw new Error("Pedido cancelado.");
    // Comanda com caixa vencido (D-09 revista em 2026-12-14): o recebimento entra no
    // caixa antigo, como a mesa. Bloquear aqui travava a loja, porque o fechamento
    // recusa enquanto houver pedido a receber. O acréscimo segue bloqueado.
    const total = Math.round((Number(ped.rows[0].total) || 0) * 100) / 100;
    const aPrazo = pagamentos.some((p) => p.forma === receber.A_PRAZO);
    if (aPrazo ? soma !== total : Math.abs(soma - total) > 0.01) {
      throw new Error("A soma dos pagamentos (R$ " + soma.toFixed(2) + ") difere do total (R$ " + total.toFixed(2) + ").");
    }
    const titulo = await receber.prepararVenda(client, empId, pagamentos, opts.prazo);
    await receber.gravarVenda(client, empId, titulo, {
      origem: "pedido", referencia: ped.rows[0].tipo_entrega + " · Pedido #" + ped.rows[0].numero,
      pedidos: [pedidoId], caixaId: caixa.id,
    });
    for (const p of pagamentos.filter((pag) => pag.forma !== receber.A_PRAZO)) {
      await client.query(
        `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, forma_pagamento, valor, pedido_id, valor_pago, troco,
                                       ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
         VALUES ($1, $2, 'recebimento', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [caixa.id, empId, p.forma, p.valor, pedidoId, p.valorPago, p.troco, ...rastroEquipe.valoresMovimento()]
      );
    }
    // O resumo sai do `pdv.resumoPagamento`, que já era o dono desse formato: aqui
    // vivia a quinta cópia da mesma formatação, escrita à mão.
    const resumo = pdv.resumoPagamento(pagamentos);
    await client.query(
      "UPDATE pedidos SET recebido_em = now(), pagamento = $3, pagamento_resumo = $4, cliente = coalesce($5, cliente) WHERE empresa_id = $1 AND id = $2",
      [empId, pedidoId, pdv.formaUnica(pagamentos), resumo, titulo?.clienteNome || null]
    );
    return { ok: true };
  });
}

// PDV — venda no local: cria o pedido (já recebido) e lança UM movimento de
// recebimento POR FORMA de pagamento, tudo numa transação (a venda nunca fica
// meio-salva). Exige caixa aberto. `venda` já vem RECALCULADA pela rota
// (src/pdv.js): { cliente, itens, total, desconto, pagamentos:[{forma,valor}],
// tipoEntrega, endereco, telefone, taxaEntrega }. A forma e o resumo saem dos
// próprios `pagamentos` aqui dentro, não do chamador. `total` já
// inclui o frete. A baixa de estoque é ATÔMICA, dentro desta transação
// (store.baixarEstoqueTx). Retorna o pedido salvo (p/ impressão).
async function venderLocal(dir, venda) {
  const empId = await empresaId(dir);
  await conferirCaixaParaVender(dir);
  const itens = Array.isArray(venda.itens) ? venda.itens : [];
  if (!itens.length) throw new Error("A venda está vazia.");
  let cliente = (venda.cliente || "").trim() || "Balcão";
  const total = Number(venda.total) || 0;
  const desconto = Number(venda.desconto) || 0;
  const pagamentos = Array.isArray(venda.pagamentos) ? venda.pagamentos : [];
  // Tipo da venda: Balcão (padrão) / Retirada / Entrega. Endereço/telefone/taxa
  // só fazem sentido na Entrega; nos demais ficam vazios/0.
  const tipoEntrega = ["Entrega", "Retirada"].includes(venda.tipoEntrega) ? venda.tipoEntrega : "Balcão";
  const ehEntrega = tipoEntrega === "Entrega";
  const endereco = ehEntrega ? String(venda.endereco || "").slice(0, 300) : "";
  const telefone = tipoEntrega === "Balcão" ? "" : String(venda.telefone || "").slice(0, 30);
  const taxaEntrega = ehEntrega ? (Number(venda.taxaEntrega) || 0) : 0;

  const { novoCardapio, row, pedidoAnterior } = await db.comTransacao(async (client) => {
    // Revalida o caixa DENTRO da transação, travando a linha (FOR UPDATE) — fecha o
    // gap entre o check inicial e o commit: se o caixa foi fechado nesse meio-tempo
    // (corrida com fecharCaixa), a venda inteira é desfeita. Usa o id travado abaixo.
    const caixaId = (await travarCaixaParaVender(client, dir)).id;
    const aPrazo = pagamentos.some((pag) => pag.forma === receber.A_PRAZO);
    if (aPrazo) {
      const anterior = await receber.vendaAnterior(client, empId, venda.prazo?.chave);
      if (anterior) return { pedidoAnterior: anterior };
    }
    const titulo = await receber.prepararVenda(client, empId, pagamentos, venda.prazo);
    if (titulo) cliente = titulo.clienteNome;
    // Baixa de estoque ATÔMICA: trava o tenant (FOR UPDATE), revalida e
    // decrementa. Se faltar estoque (corrida), lança e a venda inteira é desfeita —
    // nada é cobrado. O lock também serializa o MAX(numero)+1 abaixo.
    const { cardapio: novoCardapio, movimentoIds } = await store.baixarEstoqueTx(client, dir, itens);
    const ped = await client.query(
      `INSERT INTO pedidos
         (empresa_id, numero, status, cliente, telefone, chat_id, tipo_entrega, endereco, pagamento, pagamento_resumo, taxa_entrega, itens, total, observacao, desconto, origem, recebido_em,
          desconto_autorizado_por_id, desconto_autorizado_por_nome, criado_por_id, criado_por_nome, custos_venda)
       VALUES
         ($1, (SELECT COALESCE(MAX(numero),0)+1 FROM pedidos WHERE empresa_id = $1), 'novo',
          $2, $3, '', $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, 'pdv', now(), $13, $14, $15, $16,
          fotografar_custos_venda($1, $9::jsonb))
       RETURNING id, numero, criado_em, recebido_em`,
      [empId, cliente, telefone, tipoEntrega, endereco, pdv.formaUnica(pagamentos), pdv.resumoPagamento(pagamentos), taxaEntrega, JSON.stringify(itens), total, (venda.observacao || ""), desconto,
        venda.descontoAutorizadoPor ? venda.descontoAutorizadoPor.id : null, venda.descontoAutorizadoPor ? venda.descontoAutorizadoPor.nome : null,
        ...rastroEquipe.valoresCriadoPor()]
    );
    const row = ped.rows[0];
    await receber.gravarVenda(client, empId, titulo, {
      origem: "pedido", referencia: "PDV · Pedido #" + row.numero, pedidos: [row.id],
      caixaId, chave: venda.prazo?.chave,
    });
    await store.amarrarPedidoTx(client, movimentoIds, row.id, row.numero);
    const cent2 = (n) => (n == null ? null : Math.round((Number(n) || 0) * 100) / 100);
    for (const p of pagamentos.filter((pag) => pag.forma !== receber.A_PRAZO)) {
      await client.query(
        `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, forma_pagamento, valor, pedido_id, valor_pago, troco,
                                       ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
         VALUES ($1, $2, 'recebimento', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [caixaId, empId, (p.forma || "Outros"), Number(p.valor) || 0, row.id, cent2(p.valorPago), cent2(p.troco), ...rastroEquipe.valoresMovimento()]
      );
    }
    return { novoCardapio, row };
  });
  if (pedidoAnterior) return { ...await require("./pedidos").lerPorId(dir, pedidoAnterior), repetido: true };
  store.sincronizarCardapio(dir, novoCardapio); // cache reflete o estoque baixado
  return {
    id: row.id, numero: row.numero, status: "novo",
    cliente, telefone, tipoEntrega, endereco,
    pagamento: pdv.formaUnica(pagamentos), pagamentoResumo: pdv.resumoPagamento(pagamentos), taxaEntrega,
    itens, total, desconto, observacao: venda.observacao || "",
    criadoEm: new Date(row.criado_em).toISOString(),
    recebidoEm: new Date(row.recebido_em).toISOString(),
  };
}

// Estorna um recebimento feito por ENGANO (ex.: forma errada) → o pedido volta a
// "a receber" (segue VÁLIDO, ao contrário do cancelamento). Não apaga o
// recebimento: insere um movimento de 'estorno' por forma (deduz, mesmo valor
// líquido ainda no caixa), mantendo o rastro anti-fraude. Exige caixa aberto e
// que o pedido esteja recebido NESTE caixa.
async function estornarRecebimento(dir, pedidoId, atorId, rastro = null) {
  const empId = await empresaId(dir);
  // Confere cedo para dar erro claro; quem vale é a releitura travada lá dentro.
  if (!(await caixaAberto(dir))) throw new Error("Sem caixa aberto para estornar.");
  return db.comTransacao(async (client) => {
    // Caixa antes do pedido: mesma ordem de travas do receberPedido.
    const caixa = await _travarCaixaAberto(client, empId);
    const ped = await client.query(
      "SELECT numero, recebido_em, status, pagamento, pagamento_resumo FROM pedidos WHERE empresa_id = $1 AND id = $2 FOR UPDATE",
      [empId, pedidoId]
    );
    if (!ped.rows[0]) throw new Error("Pedido não encontrado.");
    if (ped.rows[0].status === "cancelado") throw new Error("Pedido cancelado — o cancelamento já deduziu do caixa.");
    if (!ped.rows[0].recebido_em) throw new Error("Este pedido não está recebido.");
    const titulo = String(ped.rows[0].pagamento_resumo || "").includes(receber.A_PRAZO)
      ? await receber.cancelarPedido(client, empId, pedidoId, { estornar: true, atorId }) : null;
    const numero = ped.rows[0].numero;
    // Líquido por forma NESTE caixa (recebimento − estornos − CANCELAMENTOS já feitos) =
    // o que ainda está no caixa para este pedido. Estorna exatamente esse líquido.
    // Incluir 'cancelamento' impede deduzir DUAS vezes (cancelar E estornar o mesmo pedido).
    const net = await client.query(
      `SELECT forma_pagamento AS forma,
              SUM(CASE WHEN tipo='recebimento' THEN valor ELSE -valor END) AS net
         FROM caixa_movimentos
        WHERE caixa_id = $1 AND pedido_id = $2 AND empresa_id = $3 AND tipo IN ('recebimento','estorno','cancelamento')
        GROUP BY forma_pagamento
        HAVING SUM(CASE WHEN tipo='recebimento' THEN valor ELSE -valor END) > 0`,
      [caixa.id, pedidoId, empId]
    );
    if (!net.rows.length && (!titulo || (titulo.caixaVendaId !== caixa.id && ped.rows[0].pagamento !== receber.A_PRAZO))) {
      throw new Error("O recebimento deste pedido não está no caixa aberto (talvez de um caixa já fechado).");
    }
    await receber.registrarCancelamentoVenda(client, empId, caixa.id, titulo, pedidoId);
    const estornos = [];
    for (const r of net.rows) {
      const valorEstorno = Number(r.net) || 0;
      await client.query(
        `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, forma_pagamento, valor, pedido_id, descricao,
                                       ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
         VALUES ($1, $2, 'estorno', $3, $4, $5, $6, $7, $8, $9, $10)`,
        [caixa.id, empId, r.forma, valorEstorno, pedidoId, "Estorno recebimento #" + numero, ...rastroEquipe.valoresMovimento(rastro)]
      );
      estornos.push({ valor: valorEstorno, forma: r.forma });
    }
    await client.query(
      "UPDATE pedidos SET recebido_em = NULL WHERE empresa_id = $1 AND id = $2",
      [empId, pedidoId]
    );
    return { ok: true };
  });
}

// Cancela um pedido JÁ RECEBIDO mantendo o rastro (anti-fraude): não apaga o
// recebimento; insere um movimento de 'cancelamento' por forma recebida (mesma
// forma/valor) que DEDUZ do caixa, devolve o estoque dos itens e marca o pedido
// como cancelado. Exige caixa aberto e que o recebimento do pedido esteja NESTE
// caixa (não mexe em caixa fechado). Ordem dentro da MESMA transação: dinheiro
// primeiro (caixa_movimentos), depois estoque (devolverEstoqueTx), status por
// último — assim nenhuma falha deixa o pedido cancelado com dinheiro ou estoque
// intocados. `devolver: false` pula a devolução (padrão true, igual pedidos.js).
async function cancelarRecebido(dir, pedidoId, { devolver = true, atorId, rastro = null } = {}) {
  const empId = await empresaId(dir);
  // Confere cedo para dar erro claro; quem vale é a releitura travada lá dentro.
  if (!(await caixaAberto(dir))) throw new Error("Abra o caixa para cancelar um pedido pago.");
  const { cardapioNovo, cancelamentos } = await db.comTransacao(async (client) => {
    // Caixa antes do pedido: mesma ordem de travas do receberPedido.
    const caixa = await _travarCaixaAberto(client, empId);
    const ped = await client.query(
      "SELECT id, numero, itens, status, pagamento, pagamento_resumo FROM pedidos WHERE empresa_id = $1 AND id = $2 FOR UPDATE",
      [empId, pedidoId]
    );
    if (!ped.rows[0]) throw new Error("Pedido não encontrado.");
    if (ped.rows[0].status === "cancelado") throw new Error("Pedido já cancelado.");
    const titulo = String(ped.rows[0].pagamento_resumo || "").includes(receber.A_PRAZO)
      ? await receber.cancelarPedido(client, empId, pedidoId, { atorId }) : null;
    const numero = ped.rows[0].numero;
    // Líquido por forma NESTE caixa (recebimento − estornos − cancelamentos) = o que
    // ainda está no caixa. Deduz exatamente esse líquido (defensivo: se já houvesse um
    // estorno, não deduz de novo o que já saiu). HAVING > 0 → nada a deduzir se já zerou.
    const net = await client.query(
      `SELECT forma_pagamento AS forma,
              SUM(CASE WHEN tipo='recebimento' THEN valor ELSE -valor END) AS net
         FROM caixa_movimentos
        WHERE caixa_id = $1 AND pedido_id = $2 AND empresa_id = $3 AND tipo IN ('recebimento','estorno','cancelamento')
        GROUP BY forma_pagamento
        HAVING SUM(CASE WHEN tipo='recebimento' THEN valor ELSE -valor END) > 0`,
      [caixa.id, pedidoId, empId]
    );
    if (!net.rows.length && (!titulo || (titulo.caixaVendaId !== caixa.id && ped.rows[0].pagamento !== receber.A_PRAZO))) {
      throw new Error("O recebimento deste pedido não está no caixa aberto (talvez de um caixa já fechado). Não é possível cancelar com reflexo no caixa.");
    }
    await receber.registrarCancelamentoVenda(client, empId, caixa.id, titulo, pedidoId);
    const cancelamentos = [];
    for (const r of net.rows) {
      const valorCancelado = Number(r.net != null ? r.net : r.valor) || 0;
      const descricao = "Cancelamento pedido #" + numero;
      const ins = await client.query(
        `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, forma_pagamento, valor, pedido_id, descricao,
                                       ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
         VALUES ($1, $2, 'cancelamento', $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id, caixa_id, tipo, forma_pagamento, valor, pedido_id, descricao, criado_em`,
        [caixa.id, empId, r.forma, valorCancelado, pedidoId, descricao, ...rastroEquipe.valoresMovimento(rastro)]
      );
      const mov = ins.rows[0] || {};
      cancelamentos.push({
        id: mov.id,
        caixaId: mov.caixa_id || caixa.id,
        tipo: mov.tipo || "cancelamento",
        forma: mov.forma_pagamento || r.forma,
        valor: Number(mov.valor != null ? mov.valor : valorCancelado) || 0,
        pedidoId,
        pedidoNumero: numero,
        descricao: mov.descricao || descricao,
        criadoEm: mov.criado_em ? new Date(mov.criado_em).toISOString() : new Date().toISOString(),
      });
    }
    let cardapioNovo = null;
    if (devolver) {
      cardapioNovo = await store.devolverEstoqueTx(client, dir, ped.rows[0].itens || [], {
        pedidoId: ped.rows[0].id, numero: ped.rows[0].numero, obs: "Pedido pago cancelado",
      });
    }
    await client.query(
      "UPDATE pedidos SET status = 'cancelado' WHERE empresa_id = $1 AND id = $2",
      [empId, pedidoId]
    );
    await rastroEquipe.gravarCancelamentoTx(client, empId, [pedidoId], rastro);
    return { cardapioNovo, cancelamentos };
  });
  if (cardapioNovo) store.sincronizarCardapio(dir, cardapioNovo);
  return { ok: true, cancelado: true, cancelamentos };
}

async function registrarMovimento(dir, { tipo, valor, descricao, rastro = null }) {
  const empId = await empresaId(dir);
  if (tipo !== "sangria" && tipo !== "suprimento") throw new Error("Tipo inválido.");
  const v = Number(valor) || 0;
  if (v <= 0) throw new Error("Valor deve ser positivo.");
  if (!(await caixaAberto(dir))) throw new Error("Abra o caixa primeiro.");
  // Transação de propósito: o teto da sangria depende do saldo, e ler o saldo
  // fora de transação deixava duas sangrias simultâneas lerem o mesmo número e
  // passarem as duas, zerando ou negativando a gaveta. Com a trava do caixa
  // antes da leitura, a segunda espera a primeira e enxerga o saldo já reduzido.
  return db.comTransacao(async (client) => {
    const caixa = await _travarCaixaAberto(client, empId);
    // Sangria não pode tirar mais do que o dinheiro em gaveta (senão o esperado em
    // espécie fica negativo — impossível na conferência do fechamento).
    if (tipo === "sangria") {
      const movs = await client.query(
        "SELECT * FROM caixa_movimentos WHERE caixa_id = $1 ORDER BY id ASC",
        [caixa.id]
      );
      const emCaixa = calc.resumoCaixa(caixa, movs.rows).esperadoEspecie;
      if (v > emCaixa + 0.001) {
        throw new Error("Sangria (R$ " + v.toFixed(2) + ") maior que o dinheiro em caixa (R$ " + (Number(emCaixa) || 0).toFixed(2) + ").");
      }
    }
    const r = await client.query(
      `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, valor, descricao, ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [caixa.id, empId, tipo, v, descricao || "", ...rastroEquipe.valoresMovimento(rastro)]
    );
    return r.rows[0];
  });
}

// Troca de operador (2026-12-17): quem chega assume o caixa de outra pessoa
// contando a gaveta. A diferença até ali fica no período de quem saiu (o
// movimento guarda o esperado e o contado) e o caixa passa a ser de quem
// assumiu. A autorização (PIN de quem tem caixa.assumir) é conferida na rota.
async function assumirCaixa(dir, { contado, rastro = null } = {}) {
  const empId = await empresaId(dir);
  const r = rastro || rastroEquipe.rastroAtual();
  if (!r.ator) {
    const e = new Error("Identifique quem está no caixa antes de assumir.");
    e.status = 400;
    throw e;
  }
  const valor = Math.round((Number(contado) || 0) * 100) / 100;
  if (!(valor >= 0) || contado === null || contado === undefined || contado === "") {
    const e = new Error("Informe quanto há em dinheiro na gaveta.");
    e.status = 400;
    throw e;
  }
  return db.comTransacao(async (client) => {
    // Caixa vencido também pode ser assumido: quem chega precisa poder fechá-lo.
    const cx = await _travarCaixaAberto(client, empId, { dinheiro: false });
    if (cx.responsavel_id && cx.responsavel_id === r.ator.id) {
      const e = new Error("O caixa já está com você.");
      e.status = 409;
      throw e;
    }
    const movs = (await client.query(
      "SELECT * FROM caixa_movimentos WHERE caixa_id = $1 ORDER BY id ASC", [cx.id]
    )).rows;
    const esperado = Math.round(calc.resumoCaixa(cx, movs).esperadoEspecie * 100) / 100;
    const de = cx.responsavel_id ? { id: cx.responsavel_id, nome: cx.responsavel_nome || "" } : null;
    const descricao = "Troca de operador: " + (de ? de.nome : "sem responsável") + " para " + r.ator.nome;
    const ins = await client.query(
      `INSERT INTO caixa_movimentos (caixa_id, empresa_id, tipo, forma_pagamento, valor, valor_esperado, descricao,
                                     troca_de_id, troca_de_nome, ator_id, ator_nome, autorizado_por_id, autorizado_por_nome)
       VALUES ($1, $2, 'troca_operador', 'Dinheiro', $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING criado_em`,
      [cx.id, empId, valor, esperado, descricao, de ? de.id : null, de ? de.nome : null, ...rastroEquipe.valoresMovimento(r)]
    );
    await client.query(
      "UPDATE caixas SET responsavel_id = $2, responsavel_nome = $3, responsavel_desde = now() WHERE id = $1",
      [cx.id, r.ator.id, r.ator.nome]
    );
    return {
      ok: true,
      esperado, contado: valor,
      diferenca: Math.round((valor - esperado) * 100) / 100,
      de: de ? de.nome : null,
      para: r.ator.nome,
      autorizadoPor: r.autorizador ? r.autorizador.nome : null,
      quando: new Date(ins.rows[0].criado_em).toISOString(),
    };
  });
}

async function _movimentos(caixaId) {
  const r = await db.query(
    "SELECT * FROM caixa_movimentos WHERE caixa_id = $1 ORDER BY id ASC",
    [caixaId]
  );
  return r.rows;
}

async function resumo(dir) {
  const caixa = await caixaAberto(dir);
  if (!caixa) return { caixa: null };
  const movimentos = await _movimentos(caixa.id);
  // Recebimentos DESTE caixa (com nº/cliente do pedido) — base do estorno.
  // O ato de "receber" acontece no Pedido; aqui o Caixa só mostra o que entrou
  // e permite estornar correções.
  // Extrato do turno: TODOS os movimentos (recebimento/sangria/suprimento) com
  // nº/cliente do pedido (recebimentos) — é o que o dono confere ao olhar o caixa.
  const mov = await db.query(
    `SELECT m.id, m.tipo, m.pedido_id, m.forma_pagamento, m.valor, m.valor_pago, m.troco, m.descricao, m.criado_em,
            m.ator_nome, m.autorizado_por_nome, m.valor_esperado, m.troca_de_nome,
            p.numero, p.cliente, p.origem, p.tipo_entrega, p.recebido_em, p.status
       FROM caixa_movimentos m
       LEFT JOIN pedidos p ON p.id = m.pedido_id
      WHERE m.caixa_id = $1
      ORDER BY m.id DESC`,
    [caixa.id]
  );
  const empId = await empresaId(dir);
  const pedidosAReceber = await _contarAReceber(empId, caixa.aberto_em);
  const pedidosAReceberAntigos = await _resumoAReceberAntigos(empId, caixa.aberto_em);
  const mesasAbertas = await _contarMesasAbertas(empId);
  return {
    caixa: {
      id: caixa.id,
      abertoEm: new Date(caixa.aberto_em).toISOString(),
      vencido: !!caixa.vencido,
      fundoTroco: Number(caixa.fundo_troco) || 0,
      operador: caixa.operador || null,
      obsAbertura: caixa.obs_abertura || null,
      abertoPorNome: caixa.aberto_por_nome || null,
      // Quem está com o caixa agora (null sem a Equipe). A tela compara com a
      // pessoa identificada para decidir entre o caixa e a tela de escolha.
      responsavel: caixa.responsavel_id
        ? { id: caixa.responsavel_id, nome: caixa.responsavel_nome || "",
            desde: caixa.responsavel_desde ? new Date(caixa.responsavel_desde).toISOString() : null }
        : null,
    },
    periodoAtual: calc.periodoAtual(caixa, movimentos),
    trocas: calc.trocasDoCaixa(movimentos),
    pedidosAReceber,
    pedidosAReceberAntigos,
    mesasAbertas,
    resumo: calc.resumoCaixa(caixa, movimentos),
    movimentos: mov.rows.map((r) => ({
      id: r.id,
      tipo: r.tipo, pedidoId: r.pedido_id, numero: r.numero, cliente: r.cliente,
      forma: r.forma_pagamento, valor: Number(r.valor) || 0, descricao: r.descricao || "",
      valorPago: r.valor_pago == null ? null : Number(r.valor_pago),
      troco: r.troco == null ? null : Number(r.troco),
      quando: r.criado_em ? new Date(r.criado_em).toISOString() : null,
      // Quem fez e quem autorizou (P-05). Sem Equipe os dois vêm nulos.
      atorNome: r.ator_nome || null,
      autorizadoPorNome: r.autorizado_por_nome || null,
      valorEsperado: r.valor_esperado == null ? null : Number(r.valor_esperado),
      trocaDeNome: r.troca_de_nome || null,
      // Estornável só recebimento de pedido "a receber" ainda recebido (web/PDV-Entrega/
      // Retirada). Exclui mesa (sem pedido_id → paga na mesa) e balcão (venda paga na
      // hora → correção é cancelar, não estornar).
      estornavel: r.tipo === "recebimento" && r.pedido_id != null && r.recebido_em != null
        && r.status !== "cancelado" // já cancelado → o cancelamento deduziu; não estornar de novo
        && !(r.origem === "pdv" && r.tipo_entrega === "Balcão"),
    })),
  };
}

async function lerMovimentoComprovante(dir, movimentoId) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT m.id, m.caixa_id, m.tipo, m.forma_pagamento, m.valor, m.pedido_id,
            m.descricao, m.criado_em, m.mesa_id,
            c.operador,
            p.numero AS pedido_numero
       FROM caixa_movimentos m
       JOIN caixas c ON c.id = m.caixa_id AND c.empresa_id = m.empresa_id
       LEFT JOIN pedidos p ON p.id = m.pedido_id AND p.empresa_id = m.empresa_id
      WHERE m.empresa_id = $1 AND m.id = $2`,
    [empId, Number(movimentoId) || 0]
  );
  const m = r.rows[0];
  if (!m) return null;
  const base = {
    id: m.id,
    caixaId: m.caixa_id,
    tipo: m.tipo,
    forma: m.forma_pagamento || "",
    valor: Number(m.valor) || 0,
    pedidoId: m.pedido_id,
    pedidoNumero: m.pedido_numero,
    descricao: m.descricao || "",
    criadoEm: m.criado_em ? new Date(m.criado_em).toISOString() : null,
    operador: m.operador || "",
    // `mesa` fica DE FORA de propósito: o comprovante imprime esse campo como
    // "Mesa: X", e o caminho original (enfileirarComprovanteCaixa) nunca o preenche
    // nestes tipos. Mapear `mesa_id` aqui faria a via reimpressa sair diferente da
    // original assim que um cancelamento passasse a carregar mesa, que é exatamente
    // o que esta feature promete não fazer.
  };
  if (m.tipo === "cancelamento" && m.pedido_id != null) {
    const irmaos = await db.query(
      `SELECT id, forma_pagamento, valor, descricao, criado_em
         FROM caixa_movimentos
        WHERE empresa_id = $1 AND caixa_id = $2 AND pedido_id = $3 AND tipo = 'cancelamento'
        ORDER BY id ASC`,
      [empId, m.caixa_id, m.pedido_id]
    );
    if (irmaos.rows.length > 1) {
      const primeiro = irmaos.rows[0] || {};
      base.id = primeiro.id || base.id;
      base.forma = "";
      base.valor = irmaos.rows.reduce((s, row) => s + (Number(row.valor) || 0), 0);
      base.formas = irmaos.rows.map((row) => ({
        forma: row.forma_pagamento || "Outros",
        valor: Number(row.valor) || 0,
      }));
      base.descricao = primeiro.descricao || base.descricao;
      base.criadoEm = primeiro.criado_em ? new Date(primeiro.criado_em).toISOString() : base.criadoEm;
    }
  }
  return base;
}

// Formas eletrônicas do relatório = união das configuradas (menos dinheiro) com as
// que de fato tiveram recebimento — espelha a regra do front (corrige Pix fora da
// config) e mantém a montagem do relatório com dados do servidor.
function _formasEletronicas(pagamentos, recebidoPorForma, contadoPorForma) {
  const formas = (pagamentos || []).filter((f) => !calc.ehDinheiro(f));
  const unir = (obj) => {
    for (const f in (obj || {})) {
      if (!calc.ehDinheiro(f) && !formas.includes(f)) formas.push(f);
    }
  };
  unir(recebidoPorForma);
  unir(contadoPorForma); // formas LANÇADAS na conferência (ex.: "Cartão" do fallback) —
  // sem isto entravam na diferença salva mas sumiam do total impresso do relatório.
  return formas;
}

// contado: { [forma]: valorReais } — o que o operador contou por forma (conferência
// simplificada). Fallback legado: { contagem (cédulas), eletronico [{forma,valor}] }.
// O relatório é montado AQUI (servidor), nunca recebido do cliente — fonte única
// e autoritativa; guardado em detalhe_fechamento.relatorio p/ reimpressão.
// `permitirOutro`: com a Equipe ligada só o responsável fecha; a rota liga esta
// flag depois de conferir caixa.assumir (ou o PIN de quem tem) para fechar o
// caixa de outra pessoa.
async function fecharCaixa(dir, { contado, contagem, eletronico, permitirOutro = false }) {
  const empId = await empresaId(dir);
  const arred = (n) => Math.round((Number(n) || 0) * 100) / 100; // a centavos (mata ruído de float)

  // Tudo numa transação com a linha do caixa travada (FOR UPDATE): fecha a corrida com
  // uma venda de PDV concorrente. Se ela commitar ANTES, entra no snapshot dos movimentos;
  // se DEPOIS, o FOR UPDATE dela vê status='fechado' e desfaz a venda. Leitura + UPDATE atômicos.
  return db.comTransacao(async (client) => {
    const cxRes = await client.query(
      `SELECT * FROM caixas WHERE empresa_id = $1 AND status = 'aberto' ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [empId]
    );
    const caixa = cxRes.rows[0];
    if (!caixa) throw new Error("Não há caixa aberto.");
    if (!permitirOutro) exigirResponsavel(caixa);

    // Regra de negócio: não fecha com consumo ainda em aberto (do turno ou de dias
    // anteriores — um pedido a receber antigo deixa o caixa de hoje pendente).
    const mesasAbertas = await _contarMesasAbertas(empId);
    if (mesasAbertas > 0) {
      throw new Error(`Há ${mesasAbertas} mesa(s) aberta(s). Feche as mesas (na aba Mesas) antes de fechar o caixa.`);
    }
    const aReceber = await _contarAReceberTotal(empId);
    if (aReceber > 0) {
      throw new Error(`Há ${aReceber} pedido(s) com pagamento a receber. Receba todos antes de fechar o caixa.`);
    }

    // Movimentos lidos DENTRO da transação (após o lock) — pega venda concorrente.
    const movimentos = (await client.query(
      "SELECT * FROM caixa_movimentos WHERE caixa_id = $1 ORDER BY id ASC", [caixa.id]
    )).rows;
    const resumo = calc.resumoCaixa(caixa, movimentos);

    // Recalcula no servidor a partir do detalhamento (não confia no total do cliente).
    // Fluxo novo: `contado` traz o valor por forma. Fallback legado: cédulas + lançamentos.
    const temContado = contado && typeof contado === "object" && !Array.isArray(contado);
    let contadoDinheiro = 0;
    const eletronicoPorForma = {};
    let contadoPorForma = {};
    if (temContado) {
      for (const f in contado) {
        const v = Math.max(0, Number(contado[f]) || 0); // nunca aceita valor negativo
        contadoPorForma[f] = v;
        if (calc.ehDinheiro(f)) contadoDinheiro += v;
        else eletronicoPorForma[f] = (eletronicoPorForma[f] || 0) + v;
      }
    } else {
      contadoDinheiro = calc.totalContagem(contagem || {});
      for (const l of (Array.isArray(eletronico) ? eletronico : [])) {
        const f = (l && l.forma) || "Outros";
        eletronicoPorForma[f] = (eletronicoPorForma[f] || 0) + Math.max(0, Number(l && l.valor) || 0);
      }
    }
    for (const f in eletronicoPorForma) eletronicoPorForma[f] = arred(eletronicoPorForma[f]);
    contadoDinheiro = arred(contadoDinheiro);
    const contadoEletronico = arred(Object.values(eletronicoPorForma).reduce((s, v) => s + v, 0));
    const totalCaixa = arred(calc.totalEmCaixa(caixa, resumo));
    // Com troca de operador, `totalCaixa` já parte do contado na última troca:
    // `diferenca` é a do período final. A do dia soma as diferenças das trocas.
    const diferenca = arred((contadoDinheiro + contadoEletronico) - totalCaixa);
    const ajusteTrocas = arred(resumo.ajusteTrocas || 0);
    const diferencaDia = arred(diferenca + ajusteTrocas);
    const trocas = calc.trocasDoCaixa(movimentos);
    const rastroAgora = rastroEquipe.rastroAtual();
    const noLugarDe = rastroAgora.ator && caixa.responsavel_id !== rastroAgora.ator.id
      ? (caixa.responsavel_nome || "Sem responsável") : null;
    const fechadoEm = new Date().toISOString();
    const periodos = calc.periodosCaixa({
      abertoEm: new Date(caixa.aberto_em).toISOString(),
      inicial: caixa.aberto_por_nome || caixa.operador || "",
      trocas: trocas.map((t) => ({ ...t, quando: t.quando ? new Date(t.quando).toISOString() : null })),
      fechadoEm, diferencaFinal: diferenca,
    });

    // Monta o relatório 80mm no servidor, com os dados autoritativos.
    await store.ensure(dir);
    const cfg = store.getConfig(dir) || {};
    // Normaliza as formas configuradas (descarta legado "A Prazo"/"Cartão" genérico) —
    // MESMA regra do GET /api/caixa, p/ o relatório não listar formas fantasma R$ 0,00.
    const pagsCanon = formasPag.normalizarFormasPagamento(cfg.pagamentos);
    const formaDinheiro = pagsCanon.find((f) => calc.ehDinheiro(f)) || "Dinheiro";
    const formasElet = _formasEletronicas(pagsCanon, resumo.recebidoPorForma, eletronicoPorForma);
    // Deduções do turno (rastro no relatório): cancelamento de pedido e estorno de
    // recebimento reduzem o esperado do caixa, então os dois precisam aparecer.
    const cancelamentos = movimentos
      .filter((m) => ["cancelamento", "estorno", "estorno_conta"].includes(m.tipo))
      .map((m) => ({ descricao: m.descricao || (m.tipo === "estorno" ? "Estorno" : "Cancelamento"), forma: m.forma_pagamento || "Outros", valor: Number(m.valor) || 0 }));
    const recebidoPorPessoa = porOperador(movimentos);
    const [, fechadoPorNome] = rastroEquipe.valoresCriadoPor();
    const relatorio = relatorioCaixa.montarRelatorioFechamento({
      restaurante: (cfg.restaurante && cfg.restaurante.nome) || "",
      abertoEm: new Date(caixa.aberto_em).toISOString(),
      fechadoEm,
      operador: caixa.operador || "",
      fechadoPor: fechadoPorNome || "",
      formaDinheiro,
      formas: formasElet,
      recebidoPorForma: resumo.recebidoPorForma || {},
      canceladoPorForma: resumo.canceladoPorForma || {},
      fundoTroco: Number(caixa.fundo_troco) || 0,
      suprimentos: resumo.suprimentos || 0,
      sangrias: resumo.sangrias || 0,
      cancelamentos,
      totalCancelado: resumo.cancelamentos || 0,
      contasRecebidas: (resumo.recebidoContas || 0) - (resumo.estornadoContas || 0),
      vendidoPrazo: (resumo.vendidoPrazo || 0) - (resumo.canceladoPrazo || 0),
      contadoDinheiro,
      eletronicoPorForma,
      porOperador: recebidoPorPessoa,
      trocas, periodos,
    });

    // Fallback legado (sem `contado`): reconstrói o por-forma a partir do total contado.
    if (!temContado) {
      contadoPorForma = { [formaDinheiro]: contadoDinheiro, ...eletronicoPorForma };
    }
    const espPorForma = calc.esperadoPorForma(resumo, [formaDinheiro, ...formasElet]);
    for (const f in espPorForma) espPorForma[f] = arred(espPorForma[f]);
    const detalhe = {
      contadoPorForma,
      esperadoPorForma: espPorForma,
      eletronicoPorForma,
      // `totalEmCaixa` segue o do dia (sem o ajuste das trocas), que é o que o
      // histórico compara com o contado; o do período final vai à parte.
      esperado: { totalEmCaixa: arred(totalCaixa - ajusteTrocas), especie: arred(resumo.esperadoEspecie), eletronico: arred(calc.esperadoEletronico(resumo)),
        ...(trocas.length ? { totalPeriodo: totalCaixa } : {}) },
      contado: { dinheiro: contadoDinheiro, eletronico: contadoEletronico },
      porOperador: recebidoPorPessoa,
      ...(trocas.length ? { trocas, periodos } : {}),
      // Fechou o caixa de outra pessoa: de quem era e quem liberou (rastro).
      ...(noLugarDe ? { fechadoNoLugarDe: noLugarDe, fechamentoAutorizadoPor: (rastroAgora.autorizador || {}).nome || null } : {}),
      relatorio,
    };

    // `AND status='aberto'` + rowCount: em duplo clique / 2 abas, só o 1º fechamento grava.
    const upd = await client.query(
      `UPDATE caixas SET status='fechado', fechado_em=now(),
              contado_dinheiro=$2, contado_eletronico=$3, diferenca=$4, detalhe_fechamento=$5,
              fechado_por_id=$6, fechado_por_nome=$7
         WHERE id=$1 AND status='aberto'`,
      [caixa.id, contadoDinheiro, contadoEletronico, diferencaDia, JSON.stringify(detalhe), ...rastroEquipe.valoresCriadoPor()]
    );
    if (!upd.rowCount) throw new Error("O caixa já foi fechado.");
    return { diferenca, diferencaDia, totalEmCaixa: totalCaixa, contadoDinheiro, contadoEletronico, porOperador: recebidoPorPessoa, trocas, periodos, relatorio };
  });
}

// Recebido por pessoa no turno (D-14, D-17): recebimento de pedido, de mesa e
// de conta, pelo ator gravado em cada movimento. Movimento sem ator (Equipe
// desligada) fica de fora, então sem Equipe a lista sai vazia. Soma em centavos;
// ordem do maior para o menor, e por nome no empate.
// B-01 (decisão do dono, 2026-12-17): cancelamento e estorno descontam de quem
// RECEBEU a venda, casados pelo pedido (ou pela baixa da conta) e pela forma; assim
// a soma das pessoas bate com o total de vendas. Quem cancelou e quem autorizou
// seguem no extrato e na seção de cancelamentos. Dedução sem recebimento
// correspondente neste caixa é ignorada.
const TIPOS_RECEBIDO = new Set(["recebimento", "recebimento_conta"]);
const TIPOS_DEDUCAO = new Set(["cancelamento", "estorno", "estorno_conta"]);
function _chaveVenda(m) {
  const forma = m.forma_pagamento || "";
  if (m.pedido_id != null) return "p:" + m.pedido_id + ":" + forma;
  const baixa = /#(\d+)\s*$/.exec(String(m.descricao || ""));
  if ((m.tipo === "recebimento_conta" || m.tipo === "estorno_conta") && baixa) return "c:" + baixa[1] + ":" + forma;
  return null;
}
function porOperador(movimentos) {
  const mapa = new Map();
  const recebidos = new Map(); // chave da venda → [{ pessoa, centavos ainda no caixa }]
  for (const m of movimentos || []) {
    if (!m) continue;
    const centavos = Math.round((Number(m.valor) || 0) * 100);
    if (TIPOS_RECEBIDO.has(m.tipo)) {
      if (!m.ator_id) continue;
      const atual = mapa.get(m.ator_id) || { id: m.ator_id, nome: m.ator_nome || "", centavos: 0 };
      atual.centavos += centavos;
      mapa.set(m.ator_id, atual);
      const chave = _chaveVenda(m);
      if (chave) {
        if (!recebidos.has(chave)) recebidos.set(chave, []);
        recebidos.get(chave).push({ pessoa: atual, centavos });
      }
    } else if (TIPOS_DEDUCAO.has(m.tipo)) {
      const fila = recebidos.get(_chaveVenda(m)) || [];
      let falta = centavos;
      for (const r of fila) {
        if (falta <= 0) break;
        const tira = Math.min(falta, r.centavos);
        r.centavos -= tira;
        r.pessoa.centavos -= tira;
        falta -= tira;
      }
    }
  }
  return [...mapa.values()]
    .sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((p) => ({ id: p.id, nome: p.nome, total: p.centavos / 100 }));
}

async function listarCaixas(dir) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT id, aberto_em, fechado_em, fundo_troco, contado_dinheiro, contado_eletronico,
            diferenca, operador,
            (detalhe_fechamento->'esperado'->>'totalEmCaixa')::numeric AS total_caixa,
            detalhe_fechamento->>'relatorio' AS relatorio
       FROM caixas WHERE empresa_id = $1 AND status='fechado'
       ORDER BY id DESC LIMIT 3`,
    [empId]
  );
  return r.rows.map((c) => {
    const contadoDinheiro = c.contado_dinheiro == null ? 0 : Number(c.contado_dinheiro);
    const contadoEletronico = c.contado_eletronico == null ? 0 : Number(c.contado_eletronico);
    const contadoTotal = contadoDinheiro + contadoEletronico;
    const diferenca = c.diferenca == null ? null : Number(c.diferenca);
    // Total esperado: do snapshot quando houver; senão deriva (contado − diferença).
    const totalEmCaixa = c.total_caixa != null
      ? Number(c.total_caixa)
      : (diferenca == null ? null : contadoTotal - diferenca);
    return {
      id: c.id,
      abertoEm: new Date(c.aberto_em).toISOString(),
      fechadoEm: c.fechado_em ? new Date(c.fechado_em).toISOString() : null,
      fundoTroco: Number(c.fundo_troco) || 0,
      operador: c.operador || null,
      contadoDinheiro, contadoEletronico, contadoTotal,
      totalEmCaixa,
      diferenca,
      relatorio: c.relatorio || null,
    };
  });
}

async function detalheCaixa(dir, id) {
  const empId = await empresaId(dir);
  const c = await db.query("SELECT * FROM caixas WHERE empresa_id = $1 AND id = $2", [empId, id]);
  if (!c.rows[0]) return null;
  const movimentos = await _movimentos(id);
  const pessoa = (id, nome) => (id ? { id, nome: nome || "" } : null);
  const row = c.rows[0];
  return {
    caixa: { ...row, resumo: calc.resumoCaixa(row, movimentos),
      abertoPor: pessoa(row.aberto_por_id, row.aberto_por_nome), fechadoPor: pessoa(row.fechado_por_id, row.fechado_por_nome) },
    movimentos,
  };
}

function esquecer(slug) { delete idCache[slug]; }

module.exports = {
  caixaAberto, abrirCaixa, assumirCaixa, exigirResponsavel, receberPedido, venderLocal, estornarRecebimento, cancelarRecebido, registrarMovimento,
  resumo, lerMovimentoComprovante, fecharCaixa, listarCaixas, detalheCaixa, esquecer, porOperador,
  // Trava do caixa aberto para quem lança movimento numa transação própria (mesas).
  travarCaixaAberto: _travarCaixaAberto,
  conferirCaixaParaVender, travarCaixaParaVender, resumoAReceberTotal,
};
