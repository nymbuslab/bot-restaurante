const db = require("./db");
const rastroEquipe = require("./equipe-rastro"); // quem fez e quem autorizou (D-17, D-41)
const formas = require("../public/pagamentos");
const pdv = require("./pdv");
const auditoria = require("./auditoria-operacional");

const A_PRAZO = "A Prazo";
const FUSO = "America/Sao_Paulo";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CENTAVOS_MAX = 9_999_999_999;
const dataBrasil = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit" });
const hoje = () => dataBrasil.format(new Date());
const centavos = (valor) => Math.round(Number(valor) * 100);
const soma = (linhas, fn) => linhas.reduce((total, linha) => total + fn(linha), 0);

function erro(mensagem, status = 400) {
  return Object.assign(new Error(mensagem), { status });
}

function uuid(valor, mensagem) {
  if (typeof valor !== "string" || !UUID.test(valor)) throw erro(mensagem);
  return valor.toLowerCase();
}

function inteiro(valor) {
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n <= 0) throw erro("Identificador ou valor inválido.");
  return n;
}

function dinheiro(valor) {
  const n = inteiro(valor);
  if (n > CENTAVOS_MAX) throw erro("O valor ultrapassa o máximo permitido.");
  return n;
}

function texto(valor, mensagem) {
  const saida = typeof valor === "string" ? valor.trim() : "";
  if (!saida || saida.length > 180 || /[\u0000-\u001f]/.test(saida)) throw erro(mensagem);
  return saida;
}

function validarData(valor, minima) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw erro("Informe um vencimento válido.");
  const d = new Date(valor + "T12:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== valor || valor < "1900-01-01" || (minima && valor < minima)) {
    throw erro(minima ? "O vencimento precisa ser hoje ou posterior." : "Informe um vencimento válido.");
  }
  return valor;
}

function vencimento(tipo, valor, dia = hoje()) {
  const data = new Date(validarData(dia) + "T12:00:00Z");
  if (tipo === "dias_apos") {
    data.setUTCDate(data.getUTCDate() + valor);
    return data.toISOString().slice(0, 10);
  }
  const ano = data.getUTCFullYear();
  const mes = data.getUTCMonth();
  const noMes = (m) => new Date(Date.UTC(ano, m, Math.min(valor, new Date(Date.UTC(ano, m + 1, 0)).getUTCDate()), 12));
  const atual = noMes(mes);
  return (atual - data <= 3 * 86_400_000 ? noMes(mes + 1) : atual).toISOString().slice(0, 10);
}

function piloto(slug) {
  const lista = (process.env.CONTAS_RECEBER_TENANTS || "").split(",").map((s) => s.trim());
  return lista.includes("*") || lista.includes(slug);
}

async function podeVender(executor, empresaId, slug) {
  if (!piloto(slug)) return false;
  const { rows: [empresa] } = await executor.query("select plano from empresas where id = $1", [empresaId]);
  return empresa?.plano === "completo";
}

// Projeção do saldo a partir do histórico. As operações serializam pelo cliente.
const CAMPOS = `t.id, t.cliente_id, t.origem, t.referencia, t.pedidos, t.caixa_venda_id, t.criado_em, t.valor_centavos as original,
  t.avulsa_parcela, t.avulsa_total_parcelas,
  coalesce(e.vence, t.vencimento)::text as vencimento,
  t.valor_centavos + coalesce(e.ajustes, 0) as valor,
  coalesce(e.recebido, 0) as recebido,
  coalesce(e.cancelado, false) as cancelado`;
const RAZAO = `from receber_titulos t
  left join lateral (
    select sum(valor_centavos) filter (where tipo = 'ajuste') as ajustes,
           sum(case tipo when 'baixa' then valor_centavos when 'estorno' then -valor_centavos else 0 end) as recebido,
           bool_or(tipo = 'cancelamento') as cancelado,
           (array_agg(vencimento order by id desc) filter (where vencimento is not null))[1] as vence
    from receber_eventos where empresa_id = t.empresa_id and titulo_id = t.id
  ) e on true`;

function mapTitulo(t) {
  const valor = Number(t.valor);
  const recebido = Number(t.recebido);
  return { id: Number(t.id), origem: t.origem, referencia: t.referencia, pedidos: t.pedidos,
    caixaVendaId: t.caixa_venda_id, vencimento: t.vencimento, valor, recebido, original: Number(t.original),
    saldo: t.cancelado ? 0 : valor - recebido, cancelado: t.cancelado,
    parcela: t.avulsa_parcela, totalParcelas: t.avulsa_total_parcelas };
}

async function cliente(executor, empresaId, clienteId, trava = false) {
  const id = uuid(clienteId, "Selecione um cliente cadastrado.");
  const { rows: [c] } = await executor.query(
    "select id, nome, telefone, permite_prazo, limite_credito, ao_estourar, vencimento_tipo, vencimento_valor" +
    " from clientes where empresa_id = $1 and id = $2" + (trava ? " for update" : ""), [empresaId, id],
  );
  if (!c) throw erro("Cliente não encontrado.", 404);
  return c;
}

async function titulos(executor, empresaId, clienteId) {
  const { rows } = await executor.query(
    `select ${CAMPOS} ${RAZAO} where t.empresa_id = $1 and t.cliente_id = $2
     order by coalesce(e.vence, t.vencimento), t.id`, [empresaId, clienteId],
  );
  return rows.map(mapTitulo);
}

async function credito(executor, empresaId, id, trava = false) {
  const c = await cliente(executor, empresaId, id, trava);
  const { rows: [row] } = await executor.query(
    `select coalesce(sum(t.valor_centavos + coalesce(e.ajustes,0) - coalesce(e.recebido,0)),0) as saldo
     ${RAZAO} where t.empresa_id=$1 and t.cliente_id=$2 and not coalesce(e.cancelado,false)`, [empresaId, c.id],
  );
  const limite = centavos(c.limite_credito);
  const saldo = Number(row.saldo);
  return { id: c.id, nome: c.nome, permite: c.permite_prazo, limite, saldo,
    disponivel: limite ? Math.max(0, limite - saldo) : null, excesso: c.ao_estourar,
    vencimento: vencimento(c.vencimento_tipo, c.vencimento_valor) };
}

// ator_nome e autorizado_por_* são o rastro da Equipe (D-41); sem ela ficam null.
async function evento(executor, empresaId, tituloId, tipo, { valor = 0, baixaId = null, data = null, motivo = null, atorId = null,
  atorNome = null, autorizadoPorId = null, autorizadoPorNome = null } = {}) {
  await executor.query(
    `insert into receber_eventos (empresa_id,titulo_id,tipo,valor_centavos,baixa_id,vencimento,motivo,ator_id,ator_nome,autorizado_por_id,autorizado_por_nome)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [empresaId, tituloId, tipo, valor, baixaId, data, motivo, atorId, atorNome, autorizadoPorId, autorizadoPorNome],
  );
}

// Campos de evento a partir do rastro da Equipe: a pessoa identificada vira o
// ator; sem ela, fica o atorId de antes (o dono).
function eventoDoRastro(atorId, rastro) {
  if (!rastro || !rastro.ator) return { atorId };
  const z = rastro.autorizador || {};
  return { atorId: rastro.ator.id, atorNome: rastro.ator.nome, autorizadoPorId: z.id || null, autorizadoPorNome: z.nome || null };
}

async function criarTitulo(executor, empresaId, { clienteId, origem, referencia, pedidos = [], caixaId = null, chave = null, valor, data, parcela }) {
  const { rows: [titulo] } = await executor.query(
    `insert into receber_titulos (empresa_id,cliente_id,origem,referencia,pedidos,caixa_venda_id,chave_venda,valor_centavos,vencimento,
      avulsa_grupo,avulsa_parcela,avulsa_total_parcelas)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
    [empresaId, clienteId, origem, referencia, pedidos, caixaId, chave, valor, data,
      parcela?.grupo, parcela?.numero, parcela?.total],
  );
  return Number(titulo.id);
}

async function prepararVenda(executor, empresaId, pagamentos, dados) {
  const partes = pagamentos.filter((p) => p.forma === A_PRAZO);
  if (!partes.length) return null;
  if (!dados || !await podeVender(executor, empresaId, dados.slug)) throw erro("Venda A Prazo indisponível.", 403);
  const valor = dinheiro(soma(partes, (p) => dinheiro(centavos(p.valor))));
  const c = await credito(executor, empresaId, dados.clienteId, true);
  if (!c.permite) throw erro("O cadastro deste cliente não permite venda A Prazo.");
  const excedeu = c.limite > 0 && c.saldo + valor > c.limite;
  if (excedeu && c.excesso === "bloquear") throw erro("O valor A Prazo supera o crédito disponível.", 409);
  if (excedeu && (!dados.atorId || dados.confirmouLimite !== true)) throw erro("Confirme a venda acima do limite de crédito.", 409);
  return { clienteId: c.id, clienteNome: c.nome, valor, excedeu, atorId: dados.atorId, liberacao: dados.liberacao || null,
    data: validarData(dados.vencimento || c.vencimento, hoje()) };
}

async function gravarVenda(executor, empresaId, preparada, origem) {
  if (!preparada) return;
  const id = await criarTitulo(executor, empresaId, { ...origem, ...preparada });
  await registrarVendaPrazo(executor, empresaId, origem.caixaId, preparada.valor, origem.referencia);
  if (preparada.excedeu) await evento(executor, empresaId, id, "limite_confirmado", { atorId: preparada.atorId });
  await auditarCreditoLiberado(executor, empresaId, preparada);
}

// Crédito liberado pela Equipe (D-09): conta vencida ou limite estourado com a
// pessoa identificada. Na mesma transação do título; sem pessoa, nada a gravar.
async function auditarCreditoLiberado(executor, empresaId, preparada) {
  const lib = preparada && preparada.liberacao;
  if (!lib || !(preparada.excedeu || lib.vencida)) return;
  const { ator } = rastroEquipe.rastroAtual();
  if (!ator) return;
  await auditoria.registrar(executor, {
    empresaId, ator: { tipo: "funcionario", id: ator.id }, evento: "credito_liberado",
    detalhe: { clienteId: preparada.clienteId, autorizadoPorId: lib.autorizadoPor ? lib.autorizadoPor.id : undefined },
  });
}

async function registrarVendaPrazo(executor, empresaId, caixaId, valor, referencia, pedidoId = null) {
  await executor.query(
    "insert into caixa_movimentos (empresa_id,caixa_id,tipo,forma_pagamento,valor,descricao,pedido_id,ator_id,ator_nome,autorizado_por_id,autorizado_por_nome)" +
    " values ($1,$2,'venda_prazo',$3,$4,$5,$6,$7,$8,$9,$10)",
    [empresaId, caixaId, A_PRAZO, valor / 100, referencia, pedidoId, ...rastroEquipe.valoresMovimento()],
  );
}

async function vendaAnterior(executor, empresaId, chave) {
  const { rows: [row] } = await executor.query(
    "select pedidos[1] as pedido_id from receber_titulos where empresa_id=$1 and chave_venda=$2 and origem='pedido'",
    [empresaId, uuid(chave, "Reabra a tela de pagamento e tente de novo.")],
  );
  return row?.pedido_id;
}

async function cancelarPedido(executor, empresaId, pedidoId, { estornar, atorId } = {}) {
  const { rows: vinculos } = await executor.query(
    `select t.cliente_id,t.id from receber_titulos t where t.empresa_id=$1 and t.pedidos @> array[$2::bigint]
     and not exists (select 1 from receber_eventos e
       where e.empresa_id=t.empresa_id and e.titulo_id=t.id and e.tipo='cancelamento') order by t.id`,
    [empresaId, pedidoId],
  );
  if (!vinculos.length) return null;
  await cliente(executor, empresaId, vinculos[0].cliente_id, true);
  const { rows } = await executor.query(
    `select ${CAMPOS} ${RAZAO} where t.empresa_id=$1 and t.id=any($2::bigint[]) order by t.id`,
    [empresaId, vinculos.map((v) => v.id)],
  );
  const titulos = rows.map(mapTitulo).filter((t) => !t.cancelado);
  if (!titulos.length) return null;
  if (titulos.some((t) => t.origem === "mesa")) throw erro("A conta a prazo abrange o fechamento da mesa. Ajuste a conta pelo extrato do cliente.", 409);
  if (titulos.some((t) => t.recebido)) throw erro("Estorne o recebimento em Contas a Receber antes de " + (estornar ? "estornar" : "cancelar") + " a venda.", 409);
  for (const titulo of titulos) await evento(executor, empresaId, titulo.id, "cancelamento", { atorId });
  return { ...titulos[0], original: soma(titulos, (t) => t.original) };
}

async function registrarCancelamentoVenda(executor, empresaId, caixaId, titulo, pedidoId) {
  if (!titulo) return;
  await executor.query(
    "insert into caixa_movimentos (empresa_id,caixa_id,tipo,forma_pagamento,valor,pedido_id,descricao,ator_id,ator_nome,autorizado_por_id,autorizado_por_nome)" +
    " values ($1,$2,'cancelamento_prazo',$3,$4,$5,$6,$7,$8,$9,$10)",
    [empresaId, caixaId, A_PRAZO, titulo.original / 100, pedidoId, titulo.referencia, ...rastroEquipe.valoresMovimento()],
  );
}

async function pedidoParaPrazo(executor, empresaId, { id, numero }, travar = false) {
  const coluna = id === undefined ? "numero" : "id";
  const { rows: [p] } = await executor.query(
    `select id,numero,cliente,origem,tipo_entrega,recebido_em,status,pagamento,total
       from pedidos where empresa_id=$1 and ${coluna}=$2` + (travar ? " for update" : ""),
    [empresaId, inteiro(id ?? numero)],
  );
  if (!p) throw erro("Pedido não encontrado.", 404);
  return { ...p, id: Number(p.id), numero: Number(p.numero), valor: centavos(p.total) };
}

function validarPedidoEditavel(p) {
  if (p.origem === "mesa") throw erro("Altere o pagamento no fechamento da mesa.", 409);
  if (p.status === "cancelado") throw erro("Pedido cancelado.", 409);
  if (p.recebido_em) throw erro("Este pedido já foi recebido. Estorne o recebimento no Caixa antes de alterar o pagamento.", 409);
}

async function alterarPagamento(empresaId, id, forma, ator) {
  return db.comTransacao(async (tx) => {
    const p = await pedidoParaPrazo(tx, empresaId, { id }, true);
    validarPedidoEditavel(p);
    await tx.query("update pedidos set pagamento=$3,pagamento_resumo=null,troco_para=null where empresa_id=$1 and id=$2",
      [empresaId, p.id, forma]);
    if (p.pagamento !== forma) await auditoria.registrar(tx, { empresaId, ator, evento: "pedido_pagamento_alterado",
      detalhe: { pedidoId: p.id, forma } });
    return { ok: true };
  });
}

async function avulsa(empresaId, dados, vinculo = null) {
  const total = dinheiro(dados.valor);
  const chave = uuid(dados.chave, "Reabra o formulário e tente de novo.");
  const parcelado = dados.parcelas !== undefined;
  if (parcelado && (!Array.isArray(dados.parcelas) || dados.parcelas.length < 2 || dados.parcelas.length > 120)) {
    throw erro("Informe de 2 a 120 parcelas.");
  }
  const parcelas = parcelado
    ? dados.parcelas.map((parcela) => ({ valor: dinheiro(parcela?.valor), data: validarData(parcela?.vencimento) }))
    : [{ valor: total, data: validarData(dados.vencimento) }];
  if (soma(parcelas, (parcela) => parcela.valor) !== total) throw erro("A soma das parcelas deve ser igual ao valor total.");
  const resposta = (ids) => parcelado ? { id: ids[0], ids } : { id: ids[0] };
  return db.comTransacao(async (tx) => {
    // A chave pertence à empresa. Serializa também reenvios que indiquem outro cliente.
    await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [empresaId + "/avulsa/" + chave]);
    const clienteId = uuid(dados.clienteId, "Selecione um cliente cadastrado.");
    const pedido = vinculo ? await pedidoParaPrazo(tx, empresaId, { id: vinculo.pedidoId }) : null;
    const referencia = texto(dados.referencia || (pedido && "Pedido #" + pedido.numero), "Informe uma referência de até 180 caracteres.");
    const { rows: existentes } = await tx.query(
      `select id,cliente_id,origem,referencia,valor_centavos,vencimento::text,avulsa_parcela,pedidos
       from receber_titulos where empresa_id=$1 and (chave_venda=$2 or avulsa_grupo=$2)
       order by avulsa_parcela nulls first`, [empresaId, chave],
    );
    if (existentes.length) {
      const igual = existentes.length === parcelas.length && existentes.every((linha, indice) =>
        linha.origem === "avulsa" && linha.cliente_id === clienteId && linha.referencia === referencia &&
        (pedido ? linha.pedidos.length === 1 && Number(linha.pedidos[0]) === pedido.id : linha.pedidos.length === 0) &&
        Number(linha.valor_centavos) === parcelas[indice].valor && linha.vencimento === parcelas[indice].data);
      if (!igual) throw erro("Este lançamento já foi registrado com outros dados. Confira o extrato.", 409);
      return resposta(existentes.map((linha) => Number(linha.id)));
    }
    let caixa;
    let creditoPedido;
    if (pedido) {
      validarPedidoEditavel(pedido);
      caixa = await vinculo.travarCaixa(tx, empresaId);
      const atual = await pedidoParaPrazo(tx, empresaId, { id: pedido.id }, true);
      validarPedidoEditavel(atual);
      if (atual.tipo_entrega === "Comanda" && caixa.vencido) throw erro("Feche o caixa do dia anterior para receber esta comanda.", 409);
      if (atual.valor !== total) throw erro("O total do pedido mudou. Confira o valor antes de lançar.", 409);
      for (const parcela of parcelas) validarData(parcela.data, hoje());
      creditoPedido = await prepararVenda(tx, empresaId, [{ forma: A_PRAZO, valor: total / 100 }], {
        clienteId, vencimento: parcelas[0].data, slug: vinculo.slug,
        confirmouLimite: vinculo.confirmouLimite === true, liberacao: vinculo.liberacao || null, atorId: vinculo.ator?.id,
      });
    } else {
      await cliente(tx, empresaId, clienteId, true);
    }
    const ids = [];
    for (const [indice, linha] of parcelas.entries()) {
      ids.push(await criarTitulo(tx, empresaId, {
        ...linha, clienteId, origem: "avulsa", referencia, chave: indice === 0 ? chave : null,
        pedidos: pedido ? [pedido.id] : [], caixaId: caixa?.id,
        parcela: parcelado ? { grupo: chave, numero: indice + 1, total: parcelas.length } : null,
      }));
    }
    if (pedido) {
      const resumo = pdv.resumoPagamento([{ forma: A_PRAZO, valor: total / 100 }]);
      await tx.query(`update pedidos set recebido_em=now(),pagamento=$3,pagamento_resumo=$4,cliente=$5,troco_para=null
        where empresa_id=$1 and id=$2`, [empresaId, pedido.id, A_PRAZO, resumo, creditoPedido.clienteNome]);
      await registrarVendaPrazo(tx, empresaId, caixa.id, total, referencia, pedido.id);
      if (creditoPedido.excedeu) await evento(tx, empresaId, ids[0], "limite_confirmado", { atorId: creditoPedido.atorId });
      await auditarCreditoLiberado(tx, empresaId, creditoPedido);
      await auditoria.registrar(tx, { empresaId, ator: vinculo.ator, evento: "pedido_vinculado_a_prazo",
        detalhe: { pedidoId: pedido.id, quantidadeTitulos: ids.length } });
    }
    return resposta(ids);
  });
}

async function ajustar(empresaId, id, dados, atorId, rastro = null) {
  return db.comTransacao(async (tx) => {
    const { rows: [tem] } = await tx.query("select cliente_id from receber_titulos where empresa_id=$1 and id=$2", [empresaId, inteiro(id)]);
    if (!tem) throw erro("Conta não encontrada.", 404);
    await cliente(tx, empresaId, tem.cliente_id, true);
    const { rows: [row] } = await tx.query(`select ${CAMPOS} ${RAZAO} where t.empresa_id=$1 and t.id=$2`, [empresaId, id]);
    const t = mapTitulo(row);
    if (!t.saldo) throw erro("A conta não está em aberto.", 409);
    const valor = dinheiro(dados.valor);
    const data = validarData(dados.vencimento);
    const motivo = texto(dados.motivo, "Informe o motivo do ajuste.");
    if (valor < t.recebido) throw erro("O valor não pode ficar abaixo do total já recebido.", 409);
    if (valor !== t.valor || data !== t.vencimento) {
      await evento(tx, empresaId, t.id, "ajuste", { valor: valor - t.valor, data, motivo, ...eventoDoRastro(atorId, rastro) });
    }
  });
}

async function cancelarAvulsa(empresaId, id, dados, atorId, rastro = null) {
  const motivo = texto(dados.motivo, "Informe o motivo do cancelamento.");
  return db.comTransacao(async (tx) => {
    const { rows: [tem] } = await tx.query("select cliente_id from receber_titulos where empresa_id=$1 and id=$2 and origem='avulsa' and cardinality(pedidos)=0", [empresaId, inteiro(id)]);
    if (!tem) throw erro("Conta avulsa não encontrada.", 404);
    await cliente(tx, empresaId, tem.cliente_id, true);
    const { rows: [row] } = await tx.query(`select ${CAMPOS} ${RAZAO} where t.empresa_id=$1 and t.id=$2`, [empresaId, id]);
    const t = mapTitulo(row);
    if (t.recebido) throw erro("Estorne o recebimento antes de cancelar a conta.", 409);
    if (!t.cancelado) await evento(tx, empresaId, t.id, "cancelamento", { motivo, ...eventoDoRastro(atorId, rastro) });
  });
}

async function movimento(executor, empresaId, caixaId, tipo, forma, valor, baixaId, rastro = null) {
  await executor.query(
    `insert into caixa_movimentos (empresa_id,caixa_id,tipo,forma_pagamento,valor,descricao,ator_id,ator_nome,autorizado_por_id,autorizado_por_nome)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [empresaId, caixaId, tipo, forma, valor / 100, (tipo === "estorno_conta" ? "Estorno de conta #" : "Recebimento de conta #") + baixaId,
      ...rastroEquipe.valoresMovimento(rastro)],
  );
}

async function baixar(empresaId, dados, travarCaixa, atorId) {
  const chave = uuid(dados.chave, "Reabra o recebimento e tente de novo.");
  const { clienteId, forma } = dados;
  if (!formas.FORMAS_PAGAMENTO.includes(forma)) throw erro("Escolha uma forma de pagamento válida.");
  return db.comTransacao(async (tx) => {
    const encontrarBaixa = async () => (await tx.query(
      "select id, cliente_id from receber_baixas where empresa_id=$1 and chave=$2", [empresaId, chave],
    )).rows[0];
    let repetida = await encontrarBaixa();
    if (!repetida) {
      const caixa = await travarCaixa(tx, empresaId);
      const c = await cliente(tx, empresaId, clienteId, true);
      repetida = await encontrarBaixa();
      if (!repetida) {
        const abertas = (await titulos(tx, empresaId, c.id)).filter((t) => t.saldo > 0);
        const ids = Array.isArray(dados.titulos) ? [...new Set(dados.titulos.map(inteiro))] : [];
        const escolhidas = dados.todas === true ? abertas : abertas.filter((t) => ids.includes(t.id));
        const total = soma(escolhidas, (t) => t.saldo);
        const valor = dinheiro(dados.valor);
        if (!escolhidas.length || (dados.todas !== true && escolhidas.length !== ids.length) ||
            Number(dados.saldoEsperado) !== total || valor > total || ((escolhidas.length > 1 || dados.todas === true) && valor !== total)) {
          throw erro("O saldo mudou ou o valor é inválido. Confira as contas e tente novamente.", 409);
        }
        const { rows: [baixa] } = await tx.query(
          "insert into receber_baixas (empresa_id,cliente_id,caixa_id,chave,forma,valor_centavos,cliente_nome,saldo_apos_centavos)" +
          " values ($1,$2,$3,$4,$5,$6,$7,$8) returning id",
          [empresaId, c.id, caixa.id, chave, forma, valor, c.nome, soma(abertas, (t) => t.saldo) - valor],
        );
        for (const t of escolhidas) {
          await evento(tx, empresaId, t.id, "baixa", { valor: escolhidas.length === 1 ? valor : t.saldo, baixaId: baixa.id, atorId });
        }
        await movimento(tx, empresaId, caixa.id, "recebimento_conta", forma, valor, baixa.id);
        return { id: Number(baixa.id), repetida: false };
      }
    }
    if (repetida.cliente_id !== uuid(clienteId, "Selecione o cliente.")) throw erro("A referência já foi usada.", 409);
    return { id: Number(repetida.id), repetida: true };
  });
}

async function estornar(empresaId, id, motivo, travarCaixa, atorId, rastro = null) {
  id = inteiro(id);
  motivo = texto(motivo, "Informe o motivo do estorno.");
  return db.comTransacao(async (tx) => {
    const caixa = await travarCaixa(tx, empresaId);
    const { rows: [b] } = await tx.query("select * from receber_baixas where empresa_id=$1 and id=$2", [empresaId, id]);
    if (!b) throw erro("Recebimento não encontrado.", 404);
    await cliente(tx, empresaId, b.cliente_id, true);
    const { rows } = await tx.query(
      "select titulo_id,tipo,valor_centavos from receber_eventos where empresa_id=$1 and baixa_id=$2 order by id", [empresaId, id],
    );
    if (rows.some((e) => e.tipo === "estorno")) return;
    for (const e of rows) {
      await evento(tx, empresaId, e.titulo_id, "estorno", { valor: Number(e.valor_centavos), baixaId: id, motivo, ...eventoDoRastro(atorId, rastro) });
    }
    await movimento(tx, empresaId, caixa.id, "estorno_conta", b.forma, Number(b.valor_centavos), id, rastro);
  });
}

async function listar(empresaId, { busca = "", situacao = "aberto", pagina = 1 } = {}) {
  const conta = `select ${CAMPOS} ${RAZAO} where t.empresa_id=$1`;
  const hojeSql = "(now() at time zone 'America/Sao_Paulo')::date";
  const situacoes = {
    vencido: `saldo>0 and vencimento::date<${hojeSql}`,
    hoje: `saldo>0 and vencimento::date=${hojeSql}`,
    futuro: `saldo>0 and vencimento::date>${hojeSql}`,
    quitado: "saldo=0", todos: "true", aberto: "saldo>0",
  };
  const filtro = Object.hasOwn(situacoes, situacao) ? situacoes[situacao] : situacoes.aberto;
  const offset = Math.max(0, Math.min(100000, (Number.parseInt(pagina, 10) || 1) - 1)) * 25;
  const { rows: [r] } = await db.query(
    `with contas as (select *, valor-recebido as saldo from (${conta}) t where not cancelado),
      filtradas as (
        select c.id, c.nome, c.telefone, count(*) as quantidade, sum(saldo) as aberto,
          coalesce(sum(saldo) filter (where vencimento::date<${hojeSql}),0) as vencido,
          min(vencimento) filter (where saldo>0) as vencimento
        from contas t join clientes c on c.id=t.cliente_id and c.empresa_id=$1
        where (${filtro}) and (strpos(lower(c.nome),lower($2))>0 or strpos(c.telefone,$2)>0)
        group by c.id,c.nome,c.telefone
      )
      select (select row_to_json(s) from (
        select coalesce(sum(saldo),0) as aberto,
          coalesce(sum(saldo) filter (where vencimento::date<${hojeSql}),0) as vencido,
          coalesce(sum(saldo) filter (where vencimento::date=${hojeSql}),0) as hoje,
          coalesce(sum(saldo) filter (where vencimento::date>${hojeSql}),0) as futuro from contas
      ) s) as resumo,
      (select count(*) from filtradas) as total,
      coalesce((select json_agg(f) from (select * from filtradas order by vencido desc,vencimento,nome,id limit 25 offset $3) f),'[]') as clientes`,
    [empresaId, String(busca || "").trim().slice(0, 100), offset],
  );
  return { ...r, data: hoje() };
}

async function contarVencidas(empresaId) {
  const { rows: [r] } = await db.query(
    `select count(*)::int as quantidade from (select ${CAMPOS} ${RAZAO} where t.empresa_id=$1) contas
      where not cancelado and valor>recebido and vencimento::date<(now() at time zone 'America/Sao_Paulo')::date`,
    [empresaId],
  );
  return r.quantidade;
}

const CAMPOS_BUSCA = "select id,nome,tipo,documento,telefone,vencimento_tipo,vencimento_valor from clientes where empresa_id=$1";

async function pesquisarClientes(empresaId, busca, apenasHabilitados) {
  const termo = String(busca || "").trim().slice(0, 100);
  const digitos = /\p{L}/u.test(termo) ? "" : termo.replace(/\D/g, "");
  const nome = termo.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const { rows } = await db.query(CAMPOS_BUSCA +
    " and (not $4 or permite_prazo) and ($2='' or strpos(translate(lower(nome),'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'),$2)>0" +
    " or ($3<>'' and (strpos(documento,$3)>0 or strpos(telefone,$3)>0)))" +
    " order by lower(nome),id limit 20", [empresaId, nome, digitos, apenasHabilitados]);
  return rows;
}

async function buscarClientes(empresaId, busca, apenasHabilitados = false) {
  const rows = await pesquisarClientes(empresaId, busca, apenasHabilitados);
  return rows.map(({ id, nome, telefone, documento }) => ({
    id, nome, telefone, documentoFinal: documento ? documento.slice(-4) : "",
  }));
}

// A conta avulsa sugere o vencimento pela regra do cadastro, a mesma da venda A Prazo.
function comVencimento({ vencimento_tipo, vencimento_valor, ...c }) {
  return { ...c, vencimento: vencimento(vencimento_tipo, vencimento_valor) };
}

async function clientesAvulsa(empresaId, busca, id) {
  if (!id) return String(busca || "").trim() ? (await pesquisarClientes(empresaId, busca, false)).map(comVencimento) : [];
  const { rows: [c] } = await db.query(CAMPOS_BUSCA + " and id=$2", [empresaId, uuid(id, "Cliente inválido.")]);
  if (!c) throw erro("Cliente não encontrado.", 404);
  return comVencimento(c);
}

const ESTORNADO = "exists (select 1 from receber_eventos e where e.empresa_id=b.empresa_id and e.baixa_id=b.id and e.tipo='estorno')";

async function extrato(empresaId, clienteId) {
  const c = await cliente(db, empresaId, clienteId);
  const [contas, baixas, eventos] = await Promise.all([
    titulos(db, empresaId, c.id),
    db.query(`select b.id,b.forma,b.criado_em,b.valor_centavos as valor,${ESTORNADO} as estornado,
      (select array_agg(distinct e.titulo_id) from receber_eventos e
        where e.empresa_id=b.empresa_id and e.baixa_id=b.id and e.tipo='baixa') as titulos
      from receber_baixas b where b.empresa_id=$1 and b.cliente_id=$2 order by b.id desc`, [empresaId, c.id]),
    db.query(`select e.titulo_id,e.tipo,e.valor_centavos,e.baixa_id,e.vencimento::text,e.motivo,e.criado_em
      from receber_eventos e join receber_titulos t on t.empresa_id=e.empresa_id and t.id=e.titulo_id
      where e.empresa_id=$1 and t.cliente_id=$2 and e.tipo in ('ajuste','cancelamento','limite_confirmado','estorno')
      order by e.id desc`, [empresaId, c.id]),
  ]);
  // Número de cada venda ligada, para o extrato abrir o pedido. `pedidos` fica como está.
  const ids = [...new Set(contas.flatMap((t) => t.pedidos || []))];
  const numeros = new Map();
  if (ids.length) {
    const { rows } = await db.query("select id,numero from pedidos where empresa_id=$1 and id=any($2::bigint[])", [empresaId, ids]);
    for (const r of rows) numeros.set(String(r.id), Number(r.numero));
  }
  for (const t of contas) {
    t.vendas = (t.pedidos || []).filter((id) => numeros.has(String(id))).map((id) => ({ id: Number(id), numero: numeros.get(String(id)) }));
  }
  return { cliente: { id: c.id, nome: c.nome, telefone: c.telefone }, contas, baixas: baixas.rows, eventos: eventos.rows, data: hoje() };
}

async function comprovante(empresaId, id) {
  const { rows: [r] } = await db.query(
    `select b.id,coalesce(b.cliente_nome,c.nome) as cliente,b.forma,b.criado_em,b.valor_centavos as valor,
      b.saldo_apos_centavos as saldo,${ESTORNADO} as estornado,
      (select json_agg(json_build_object('id',t.id,'referencia',t.referencia,'valor',e.valor_centavos) order by t.id)
       from receber_eventos e join receber_titulos t on t.empresa_id=e.empresa_id and t.id=e.titulo_id
       where e.empresa_id=b.empresa_id and e.baixa_id=b.id and e.tipo='baixa') as contas
     from receber_baixas b join clientes c on c.empresa_id=b.empresa_id and c.id=b.cliente_id
     where b.empresa_id=$1 and b.id=$2`, [empresaId, inteiro(id)],
  );
  if (!r) throw erro("Comprovante não encontrado.", 404);
  return r;
}

// Conta vencida no A Prazo (D-09, D-30): título em aberto vencido há MAIS dias
// que o configurado pela loja em config.contasReceber.diasVencida (padrão 30).
const DIAS_VENCIDA_PADRAO = 30;

function diasContaVencida(config) {
  const bruto = config?.contasReceber?.diasVencida;
  const n = typeof bruto === "string" && bruto.trim() !== "" ? Number(bruto) : bruto;
  return Number.isSafeInteger(n) && n >= 0 ? n : DIAS_VENCIDA_PADRAO;
}

// Saldo pela mesma razão do extrato: pago, estornado e cancelado entram certos.
async function temContaVencida(empresaId, clienteId, dias, executor = db) {
  const { rows: [r] } = await executor.query(
    `select exists (
       select 1 from (select ${CAMPOS} ${RAZAO} where t.empresa_id=$1 and t.cliente_id=$2) x
        where not cancelado and valor - recebido > 0
          and vencimento::date < (now() at time zone 'America/Sao_Paulo')::date - $3::int
     ) as vencida`,
    [empresaId, uuid(clienteId, "Cliente inválido."), Number(dias)],
  );
  return r.vencida === true;
}

async function temHistorico(empresaId) {
  const { rows } = await db.query("select 1 from receber_titulos where empresa_id=$1 limit 1", [empresaId]);
  return rows.length > 0;
}

async function exportar(empresaId) {
  const [contas, baixas, eventos] = await Promise.all([
    db.query("select * from receber_titulos where empresa_id=$1 order by id", [empresaId]),
    db.query("select * from receber_baixas where empresa_id=$1 order by id", [empresaId]),
    db.query("select * from receber_eventos where empresa_id=$1 order by id", [empresaId]),
  ]);
  return { contas: contas.rows, baixas: baixas.rows, eventos: eventos.rows };
}

module.exports = {
  A_PRAZO, erro, hoje, vencimento, piloto, podeVender, credito, prepararVenda, gravarVenda, vendaAnterior,
  cancelarPedido, registrarCancelamentoVenda, avulsa, pedidoParaPrazo, alterarPagamento, ajustar, cancelarAvulsa, baixar, estornar, listar, buscarClientes, clientesAvulsa, extrato,
  comprovante, temHistorico, exportar, diasContaVencida, temContaVencida, contarVencidas,
};
