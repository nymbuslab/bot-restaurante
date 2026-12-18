// ============================================================
// PEDIDOS — tabela única no Postgres (Supabase), isolada por
// empresa_id. itens em jsonb. `numero` é sequencial por empresa.
//
// As funções recebem `dir` (tenantDir) como antes; o basename é o
// slug, resolvido para empresa_id (cacheado). O retorno mantém o
// shape camelCase que o painel e o bot já esperam.
// ============================================================

const path = require("path");
const db = require("./db");
const store = require("./store"); // devolverEstoqueTx/sincronizarCardapio (cancelamento devolve ao estoque)
const rastroEquipe = require("./equipe-rastro"); // quem fez e quem autorizou (D-17)

const slugDe = (dir) => path.basename(dir);
const idCache = {}; // slug -> empresa_id (uuid)

async function empresaId(dir) {
  const slug = slugDe(dir);
  if (idCache[slug]) return idCache[slug];
  const r = await db.query("SELECT id FROM empresas WHERE slug = $1", [slug]);
  if (!r.rows[0]) throw new Error("Tenant não encontrado: " + slug);
  idCache[slug] = r.rows[0].id;
  return idCache[slug];
}

// snake_case (banco) -> camelCase (app). Datas em ISO; numéricos como Number.
function mapRow(r) {
  return {
    id: r.id,
    numero: r.numero,
    status: r.status,
    cliente: r.cliente,
    telefone: r.telefone,
    chatId: r.chat_id,
    tipoEntrega: r.tipo_entrega,
    endereco: r.endereco,
    pagamento: r.pagamento,
    // Como foi pago de fato, com valor por forma. Nulo enquanto o pedido não foi
    // recebido. `pagamento` guarda a FORMA (ver a migração de 2026-08-24).
    pagamentoResumo: r.pagamento_resumo || "",
    taxaEntrega: r.taxa_entrega == null ? 0 : Number(r.taxa_entrega),
    itens: r.itens || [],
    total: r.total == null ? 0 : Number(r.total),
    observacao: r.observacao || "",
    criadoEm: r.criado_em ? new Date(r.criado_em).toISOString() : null,
    avisadoEm: r.avisado_em ? new Date(r.avisado_em).toISOString() : null,
    recebidoEm: r.recebido_em ? new Date(r.recebido_em).toISOString() : null,
    impressoEm: r.impresso_em ? new Date(r.impresso_em).toISOString() : null,
    mesaId: r.mesa_id == null ? null : r.mesa_id,
    origem: r.origem || "web",
    // Cardápio web, dinheiro: valor que o cliente vai entregar. null = não pediu troco.
    trocoPara: r.troco_para == null ? null : Number(r.troco_para),
    // Pessoa da Equipe que lançou (D-14); null no cardápio web e sem Equipe.
    criadoPor: r.criado_por_id ? { id: r.criado_por_id, nome: r.criado_por_nome || "" } : null,
    // Quem cancelou, quem autorizou e quando (D-17); null sem Equipe.
    canceladoPor: r.cancelado_por_id ? { id: r.cancelado_por_id, nome: r.cancelado_por_nome || "" } : null,
    cancelamentoAutorizadoPor: r.cancelamento_autorizado_por_id
      ? { id: r.cancelamento_autorizado_por_id, nome: r.cancelamento_autorizado_por_nome || "" } : null,
    canceladoEm: r.cancelado_em ? new Date(r.cancelado_em).toISOString() : null,
  };
}

// `client` opcional: quando passado, o INSERT roda DENTRO da transação do chamador
// (usado pelo cardápio web p/ casar a gravação do pedido com a baixa atômica de
// estoque). Sem `client`, usa o pool (autocommit).
async function salvarPedido(dir, pedido, client) {
  const empId = await empresaId(dir);
  const exec = client ? (sql, p) => client.query(sql, p) : (sql, p) => db.query(sql, p);
  const r = await exec(
    `INSERT INTO pedidos
       (empresa_id, numero, status, cliente, telefone, chat_id, tipo_entrega, endereco, pagamento, taxa_entrega, itens, total, observacao, mesa_id, desconto, origem, troco_para,
        desconto_autorizado_por_id, desconto_autorizado_por_nome, criado_por_id, criado_por_nome, custos_venda)
     VALUES
       ($1, (SELECT COALESCE(MAX(numero),0)+1 FROM pedidos WHERE empresa_id = $1), 'novo',
        $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19,
        fotografar_custos_venda($1, $9::jsonb))
     RETURNING id, numero, criado_em`,
    [
      empId,
      pedido.cliente || "",
      pedido.telefone || "",
      pedido.chatId || "",
      pedido.tipoEntrega || "",
      pedido.endereco || "",
      pedido.pagamento || "",
      pedido.taxaEntrega || 0,
      JSON.stringify(pedido.itens || []),
      pedido.total || 0,
      pedido.observacao || "",
      pedido.mesaId || null,
      pedido.desconto || 0,
      pedido.origem || "web",
      pedido.trocoPara == null ? null : pedido.trocoPara,
      pedido.descontoAutorizadoPor ? pedido.descontoAutorizadoPor.id : null,
      pedido.descontoAutorizadoPor ? pedido.descontoAutorizadoPor.nome : null,
      ...rastroEquipe.valoresCriadoPor(),
    ]
  );
  const row = r.rows[0];
  return {
    id: row.id,
    numero: row.numero,
    status: "novo",
    criadoEm: new Date(row.criado_em).toISOString(),
    ...pedido,
    itens: pedido.itens || [],
  };
}

// Impede um período customizado (desde/até) absurdamente largo de trazer o
// histórico inteiro numa resposta só. Só entra em ação quando os DOIS limites
// são informados — um lado sozinho não define um "intervalo" a restringir.
function intervaloDentroDoLimite(desde, ate, diasMax = 366) {
  if (!desde || !ate) return true;
  const dias = (new Date(`${ate}T00:00:00Z`) - new Date(`${desde}T00:00:00Z`)) / 86400000;
  return dias <= diasMax;
}

// `filtro` (opcional) recorta por janela de data NO BANCO (fuso America/Sao_Paulo),
// evitando trazer o histórico inteiro ao cliente. Sem filtro = tudo (usado pela
// exportação LGPD). `periodo`: 'hoje' | '7dias'; ou `desde`/`ate` ('YYYY-MM-DD').
async function lerTodos(dir, filtro) {
  const empId = await empresaId(dir);
  const TZ = "'America/Sao_Paulo'";
  const cond = ["empresa_id = $1"];
  const params = [empId];
  filtro = filtro || {};
  if (filtro.periodo === "hoje") {
    cond.push(`criado_em >= ((now() AT TIME ZONE ${TZ})::date)::timestamp AT TIME ZONE ${TZ}`);
  } else if (filtro.periodo === "7dias") {
    cond.push(`criado_em >= (((now() AT TIME ZONE ${TZ})::date - 6))::timestamp AT TIME ZONE ${TZ}`);
  } else {
    if (filtro.desde) { params.push(filtro.desde); cond.push(`criado_em >= ($${params.length}::date)::timestamp AT TIME ZONE ${TZ}`); }
    if (filtro.ate)   { params.push(filtro.ate);   cond.push(`criado_em < ($${params.length}::date + 1)::timestamp AT TIME ZONE ${TZ}`); }
  }
  const r = await db.query(`SELECT * FROM pedidos WHERE ${cond.join(" AND ")} ORDER BY id ASC`, params);
  return r.rows.map(mapRow);
}

// Pedido mais recente do CARDÁPIO WEB (nº, cliente, itens e total) — p/ o polling de
// notificação do painel detectar pedido novo e montar o modal. Só `origem = 'web'`:
// vendas de PDV (Balcão/Entrega/Retirada) e Mesa NÃO disparam o alerta (são iniciadas
// pelo operador, não precisam avisar). Retorna null se não há pedido web.
async function ultimo(dir, full) {
  const empId = await empresaId(dir);
  // O poll de 6s só precisa do `numero` — sem `full`, NÃO puxa o jsonb `itens` (que
  // trafegava/serializava a cada poll à toa). O detalhe (cliente/itens/total, p/ o modal
  // de pedido novo) é buscado sob demanda só quando um pedido novo é detectado.
  const cols = full ? "numero, cliente, itens, total" : "numero";
  const r = await db.query(
    `SELECT ${cols} FROM pedidos WHERE empresa_id = $1 AND origem = 'web' ORDER BY id DESC LIMIT 1`,
    [empId]
  );
  const row = r.rows[0];
  if (!row) return null;
  if (!full) return { numero: row.numero };
  return {
    numero: row.numero,
    cliente: row.cliente,
    itens: row.itens || [],
    total: row.total == null ? 0 : Number(row.total),
  };
}

async function lerPorId(dir, id) {
  const empId = await empresaId(dir);
  const r = await db.query("SELECT * FROM pedidos WHERE empresa_id = $1 AND id = $2", [empId, id]);
  return r.rows[0] ? mapRow(r.rows[0]) : null;
}

// Comandas avulsas abertas pelo PDV. A consulta e dedicada para nao herdar a
// janela de data da tela Pedidos: uma comanda esquecida precisa continuar
// visivel depois da virada do dia. `pedidos` segue como fonte unica.
async function listarComandasAbertas(dir) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT * FROM pedidos
      WHERE empresa_id = $1
        AND origem = 'pdv'
        AND tipo_entrega = 'Comanda'
        AND recebido_em IS NULL
        AND status <> 'cancelado'
      ORDER BY criado_em ASC, id ASC`,
    [empId]
  );
  return r.rows.map(mapRow);
}

async function lerComandaAberta(dir, id) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `SELECT * FROM pedidos
      WHERE empresa_id = $1 AND id = $2
        AND origem = 'pdv'
        AND tipo_entrega = 'Comanda'
        AND recebido_em IS NULL
        AND status <> 'cancelado'`,
    [empId, id]
  );
  return r.rows[0] ? mapRow(r.rows[0]) : null;
}

async function avisarPedido(dir, id) {
  const empId = await empresaId(dir);
  const r = await db.query(
    "UPDATE pedidos SET avisado_em = now() WHERE empresa_id = $1 AND id = $2 RETURNING avisado_em",
    [empId, id]
  );
  return r.rows[0] ? new Date(r.rows[0].avisado_em).toISOString() : null;
}

// Pedidos do CARDÁPIO WEB ainda não impressos pelo agente desktop: `origem = 'web'`
// (PDV e Mesa têm o próprio caminho de impressão via fila genérica — não entram aqui,
// senão imprimiriam em duplicidade) E não impressos (impresso_em nulo) E não
// cancelados. Ordena por numero (imprime na ordem que caíram).
//
// NÃO filtra por `recebido_em`: `origem = 'web'` já exclui o PDV sozinho, então
// aquela condição era redundante e derrubava um caso real — com o agente
// desligado os pedidos se acumulam, e se o dono recebesse o pagamento de algum
// antes de religar, a comanda daquele sumia da fila e nunca saía.
//
// Cancelado fica de fora: imprimir mandaria a cozinha preparar comida de um
// pedido que não existe mais.
async function pendentes(dir, agenteId) {
  const empId = await empresaId(dir);
  const ag = String(agenteId || "").slice(0, 64) || "sem-id";
  // Claim ATÔMICO: reserva (reservado_em/por) os pendentes livres, cuja reserva expirou
  // (outro agente caiu) OU já são deste agente (retry). FOR UPDATE SKIP LOCKED faz 2
  // agentes reservarem linhas DISJUNTAS → cada trabalho sai em UMA impressora só.
  const r = await db.query(
    `UPDATE pedidos SET reservado_em = now(), reservado_por = $2
      WHERE id IN (
        SELECT id FROM pedidos
         WHERE empresa_id = $1 AND impresso_em IS NULL AND status <> 'cancelado' AND origem = 'web'
           AND (reservado_em IS NULL OR reservado_em < now() - interval '30 seconds' OR reservado_por = $2)
         ORDER BY numero ASC
         LIMIT 50
         FOR UPDATE SKIP LOCKED
      )
      RETURNING *`,
    [empId, ag]
  );
  return r.rows.map(mapRow);
}

// Marca o pedido como impresso (idempotente): só atualiza se ainda estava nulo.
// Retorna true se marcou agora, false se já estava impresso/não existe.
async function marcarImpresso(dir, numero) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `UPDATE pedidos SET impresso_em = now()
      WHERE empresa_id = $1 AND numero = $2 AND impresso_em IS NULL
      RETURNING numero`,
    [empId, parseInt(numero, 10) || 0]
  );
  return r.rowCount > 0;
}

// Conta pedidos do tenant criados a partir de `inicioISO` (UTC).
async function contarNoMes(dir, inicioISO) {
  const empId = await empresaId(dir);
  const r = await db.query(
    "SELECT COUNT(*)::int AS n FROM pedidos WHERE empresa_id = $1 AND criado_em >= $2",
    [empId, inicioISO]
  );
  return r.rows[0].n;
}

// Retenção (LGPD): anonimiza pedidos mais antigos que `meses`, apagando só os
// dados pessoais (nome, telefone, endereço, chat_id E a `observacao` de cada
// item — texto livre do cliente que pode conter PII) e preservando número,
// itens, total e datas (valor estatístico/financeiro para o lojista). Roda
// GLOBAL (todos os tenants) como job de manutenção. Idempotente: a cláusula
// WHERE ignora linhas já anonimizadas, então rodar de novo retorna 0.
async function anonimizarAntigos(meses = 12) {
  const r = await db.query(
    `UPDATE pedidos
        SET cliente = 'anonimizado', telefone = '', endereco = '', chat_id = '', observacao = '',
            itens = CASE
              WHEN jsonb_typeof(itens) = 'array' THEN COALESCE((
                SELECT jsonb_agg(
                  CASE WHEN COALESCE(elem->>'observacao','') <> ''
                       THEN jsonb_set(elem, '{observacao}', '""'::jsonb)
                       ELSE elem END
                )
                FROM jsonb_array_elements(itens) AS elem
              ), itens)
              ELSE itens
            END
      WHERE criado_em < now() - make_interval(months => $1)
        AND (cliente IS DISTINCT FROM 'anonimizado'
             OR COALESCE(telefone,'') <> ''
             OR COALESCE(endereco,'') <> ''
             OR COALESCE(chat_id,'')  <> ''
             OR COALESCE(observacao,'') <> ''
             OR (jsonb_typeof(itens) = 'array' AND EXISTS (
                   SELECT 1 FROM jsonb_array_elements(itens) AS e
                   WHERE COALESCE(e->>'observacao','') <> '')))`,
    [meses]
  );
  return r.rowCount;
}

// Cancela um pedido inteiro (não recebido). Devolve o estoque dos itens ANTES
// de marcar status='cancelado', na MESMA transação: nunca pode existir pedido
// cancelado com o estoque ainda baixado. `devolver: false` pula a devolução
// (ex.: quando quem chama já devolveu por outro caminho) mas cancela do mesmo jeito.
async function cancelarPedido(dir, pedidoId, { devolver = true, rastro = null } = {}) {
  const empId = await empresaId(dir);
  const cardapioNovo = await db.comTransacao(async (client) => {
    const r = await client.query(
      `SELECT id, numero, itens FROM pedidos
        WHERE empresa_id = $1 AND id = $2 AND recebido_em IS NULL AND status <> 'cancelado' FOR UPDATE`,
      [empId, pedidoId]
    );
    if (!r.rows[0]) throw new Error("Pedido não encontrado, já recebido ou já cancelado.");
    let novo = null;
    if (devolver) {
      novo = await store.devolverEstoqueTx(client, dir, r.rows[0].itens || [], {
        pedidoId: r.rows[0].id, numero: r.rows[0].numero, obs: "Pedido cancelado",
      });
    }
    await client.query("UPDATE pedidos SET status = 'cancelado' WHERE id = $1", [pedidoId]);
    await rastroEquipe.gravarCancelamentoTx(client, empId, [pedidoId], rastro);
    return novo;
  });
  // Cache só depois do COMMIT: nunca reflete uma devolução desfeita.
  if (cardapioNovo) store.sincronizarCardapio(dir, cardapioNovo);
}

// Remove um item de um pedido (não recebido), recalcula total e devolve ao
// estoque SÓ o item removido — mesma transação, antes de regravar o pedido.
// Se ficar sem itens, cancela o pedido inteiro.
async function cancelarItemPedido(dir, pedidoId, itemIdx, { devolver = true, rastro = null } = {}) {
  const empId = await empresaId(dir);
  const cardapioNovo = await db.comTransacao(async (client) => {
    const r = await client.query(
      `SELECT id, numero, itens, taxa_entrega, desconto FROM pedidos
        WHERE empresa_id = $1 AND id = $2 AND recebido_em IS NULL AND status <> 'cancelado' FOR UPDATE`,
      [empId, pedidoId]
    );
    if (!r.rows[0]) throw new Error("Pedido não encontrado, já recebido ou cancelado.");
    const itens = Array.isArray(r.rows[0].itens) ? [...r.rows[0].itens] : [];
    if (itemIdx < 0 || itemIdx >= itens.length) throw new Error("Item não encontrado.");
    const [itemRemovido] = itens.splice(itemIdx, 1);
    let novo = null;
    if (devolver) {
      novo = await store.devolverEstoqueTx(client, dir, [itemRemovido], {
        pedidoId: r.rows[0].id, numero: r.rows[0].numero, obs: "Item cancelado",
      });
    }
    if (!itens.length) {
      await client.query(
        "UPDATE pedidos SET itens='[]'::jsonb, total=0, status='cancelado', custos_venda='[]'::jsonb WHERE id=$1",
        [pedidoId]
      );
      await rastroEquipe.gravarCancelamentoTx(client, empId, [pedidoId], rastro);
    } else {
      // Recalcula o total a partir dos itens restantes, mantendo a taxa de entrega
      // (frete não pertence a nenhum item) e ABATENDO o desconto do pedido (PDV) —
      // sem isto o total ignorava o desconto e o cliente era cobrado a mais.
      const taxa = r.rows[0].taxa_entrega == null ? 0 : Number(r.rows[0].taxa_entrega);
      const desconto = r.rows[0].desconto == null ? 0 : Number(r.rows[0].desconto);
      const novoTotal = Math.round(Math.max(0, itens.reduce((s, i) => {
        const extras = (i.opcionais || []).reduce((x, o) => x + (o.preco || 0) * (o.qtd || 1), 0)
          + (i.variacoes || []).reduce((x, v) => x + (v.preco || 0) * (v.qtd || 1), 0);
        return s + ((i.preco || 0) + extras) * (i.qtd || 1);
      }, 0) + taxa - desconto) * 100) / 100;
      await client.query(
        "UPDATE pedidos SET itens=$1::jsonb, total=$2, custos_venda=custos_venda_alinhados(itens, custos_venda) - $4::int WHERE id=$3",
        [JSON.stringify(itens), novoTotal, pedidoId, itemIdx]
      );
    }
    await rastroEquipe.auditarItemCanceladoTx(client, empId, pedidoId, itemIdx, rastro);
    return novo;
  });
  if (cardapioNovo) store.sincronizarCardapio(dir, cardapioNovo);
}

// Antes (SQLite) liberava o handle do arquivo antes de apagar a pasta.
// No Postgres não há handle local — no-op mantido por compatibilidade.
function fecharConexao(_dir) {}

// Limpa o empresa_id cacheado de um slug (ex.: ao excluir).
function esquecer(slug) {
  delete idCache[slug];
}

// Quantos pedidos da empresa contêm o item (por id). Via `itens_venda` (projeção
// indexada por empresa_id/item_id) em vez de `itens @> jsonb` sem índice GIN (seq scan).
async function contarVendasDoItem(dir, itemId) {
  const empId = await empresaId(dir);
  const idNum = parseInt(itemId, 10);
  if (!Number.isFinite(idNum)) return 0; // id não-numérico não existe em itens_venda (bigint)
  const r = await db.query(
    "SELECT count(DISTINCT pedido_id)::int AS n FROM itens_venda WHERE empresa_id = $1 AND item_id = $2",
    [empId, idNum]
  );
  return r.rows[0] ? r.rows[0].n : 0;
}

// Acrescenta itens a um pedido ainda editável (não recebido, não cancelado) —
// padrão open check para Comanda avulsa. Faz UPDATE incremental na MESMA linha
// (append em `itens`, soma em `total`), exatamente como mesasDb.lancarItens faz
// para rodadas de mesa. `client` opcional: quando passado, roda DENTRO da
// transação do chamador; sem ele, abre transação própria. Devolve o pedido
// atualizado (id, numero, itens, total).
async function acrescentarItens(dir, pedidoId, { itens = [], subtotal = 0 } = {}, client) {
  const empId = await empresaId(dir);
  const acrescentar = async (handle) => {
    const r = await handle.query(
      `SELECT id, numero, itens, total FROM pedidos
        WHERE empresa_id = $1 AND id = $2 AND recebido_em IS NULL AND status <> 'cancelado' FOR UPDATE`,
      [empId, pedidoId]
    );
    if (!r.rows[0]) throw new Error("Pedido não encontrado, já recebido ou cancelado.");
    const itensAntigos = Array.isArray(r.rows[0].itens) ? [...r.rows[0].itens] : [];
    const todosItens = [...itensAntigos, ...(itens || [])];
    const novoTotal = Math.round((Number(r.rows[0].total) + Number(subtotal || 0)) * 100) / 100;
    await handle.query("UPDATE pedidos SET itens = $1::jsonb, total = $2, custos_venda = custos_venda_alinhados(itens, custos_venda) || fotografar_custos_venda(empresa_id, $4::jsonb) WHERE id = $3", [
      JSON.stringify(todosItens), novoTotal, pedidoId, JSON.stringify(itens || []),
    ]);
    return {
      id: r.rows[0].id,
      numero: r.rows[0].numero,
      itens: todosItens,
      total: novoTotal,
    };
  };
  // Com `client`, roda na transação de quem chamou; sem ele, abre a própria.
  return client ? acrescentar(client) : db.comTransacao(acrescentar);
}

// ---- Dashboard: agregados calculados no BANCO (não traz o histórico ao cliente) ----
// Tudo no fuso America/Sao_Paulo (agrupa por dia/mês local do dono). Faturamento =
// venda de PRODUTOS = `total - taxa_entrega` (o frete não é receita), excluindo
// cancelados. Top itens vêm de `itens_venda` (JOIN em pedidos p/ excluir cancelado).
// Devolve dados CRUS; o formato final (labels, categorias, %) é montado em
// `src/dashboard-calc.js` (puro/testado). Uma passada no banco em vez do histórico.
const TZ_BR = "America/Sao_Paulo";
const INICIO_MES_BR = "date_trunc('month',(now() AT TIME ZONE $2)) AT TIME ZONE $2";

async function dashboardRaw(dir) {
  const empId = await empresaId(dir);
  const P = [empId, TZ_BR];

  const [hojeR, diarioR, mensalR, mesR, canaisR, pagR, itensR] = await Promise.all([
    // Hoje no fuso BR (âncora determinística das janelas).
    db.query("SELECT to_char((now() AT TIME ZONE $1)::date,'YYYY-MM-DD') AS hoje", [TZ_BR]),
    // Série diária dos últimos 30 dias (inclui hoje) — faturamento e nº de vendas por dia BR.
    db.query(
      `SELECT to_char((criado_em AT TIME ZONE $2)::date,'YYYY-MM-DD') AS dia,
              COALESCE(SUM(total - COALESCE(taxa_entrega,0)),0)::float8 AS valor,
              COUNT(*)::int AS qtd
         FROM pedidos
        WHERE empresa_id = $1 AND status <> 'cancelado'
          AND criado_em >= (((now() AT TIME ZONE $2)::date - 29)::timestamp) AT TIME ZONE $2
        GROUP BY dia`, P),
    // Série mensal dos últimos 12 meses (inclui o mês atual).
    db.query(
      `SELECT to_char(date_trunc('month', criado_em AT TIME ZONE $2),'YYYY-MM') AS mes,
              COALESCE(SUM(total - COALESCE(taxa_entrega,0)),0)::float8 AS valor
         FROM pedidos
        WHERE empresa_id = $1 AND status <> 'cancelado'
          AND criado_em >= (date_trunc('month',(now() AT TIME ZONE $2)) - interval '11 months') AT TIME ZONE $2
        GROUP BY mes`, P),
    // Agregados do MÊS atual: faturamento, nº de vendas, cancelados, total.
    db.query(
      `SELECT COALESCE(SUM((total - COALESCE(taxa_entrega,0))) FILTER (WHERE status <> 'cancelado'),0)::float8 AS fat,
              (COUNT(*) FILTER (WHERE status <> 'cancelado'))::int AS ativos,
              (COUNT(*) FILTER (WHERE status = 'cancelado'))::int AS cancel,
              COUNT(*)::int AS total
         FROM pedidos
        WHERE empresa_id = $1 AND criado_em >= ${INICIO_MES_BR}`, P),
    // Faturamento por CANAL no mês (mesma regra do canalPedido do front).
    db.query(
      `SELECT CASE WHEN origem='mesa' THEN 'Mesa'
                   WHEN origem='pdv'  THEN 'Balcão'
                   WHEN origem='web'  THEN 'WhatsApp'
                   WHEN mesa_id IS NOT NULL THEN 'Mesa'
                   WHEN tipo_entrega='Balcão' THEN 'Balcão'
                   ELSE 'WhatsApp' END AS canal,
              COALESCE(SUM(total - COALESCE(taxa_entrega,0)),0)::float8 AS valor
         FROM pedidos
        WHERE empresa_id = $1 AND status <> 'cancelado' AND criado_em >= ${INICIO_MES_BR}
        GROUP BY canal`, P),
    // Formas de pagamento do mês (contagem de recebimentos por forma).
    // Sai de `caixa_movimentos.forma_pagamento`, que é a forma NORMALIZADA (a
    // mesma que a tela do caixa usa). Antes agrupava por `trim(pedidos.pagamento)`,
    // mas aquela coluna guarda o resumo COM o valor ("PIX R$ 10,00 · Dinheiro
    // R$ 13,50"): cada venda virava um grupo de um e a "forma mais usada" exibia
    // a string de um pedido só, com percentual perto de zero.
    //
    // Split conta duas vezes de propósito: pagar metade em PIX e metade em
    // dinheiro é usar as duas formas. `pedido_id` é nulo no fechamento de mesa,
    // por isso LEFT JOIN — sem ele a receita de mesa sumia do indicador.
    db.query(
      `SELECT m.forma_pagamento AS forma, COUNT(*)::int AS qtd
         FROM caixa_movimentos m
         LEFT JOIN pedidos p ON p.id = m.pedido_id
        WHERE m.empresa_id = $1 AND m.tipo = 'recebimento'
          AND m.forma_pagamento IS NOT NULL AND trim(m.forma_pagamento) <> ''
          AND (p.id IS NULL OR p.status <> 'cancelado')
          AND m.criado_em >= ${INICIO_MES_BR}
        GROUP BY m.forma_pagamento`, P),
    // Itens vendidos no mês (para Top 10 e ranking de grupos), excluindo cancelados.
    db.query(
      `SELECT iv.item_id, iv.descricao,
              COALESCE(SUM(iv.qtd),0)::float8 AS qtd,
              COALESCE(SUM(iv.subtotal),0)::float8 AS valor
         FROM itens_venda iv
         JOIN pedidos p ON p.id = iv.pedido_id
        WHERE iv.empresa_id = $1 AND p.status <> 'cancelado'
          AND iv.criado_em >= ${INICIO_MES_BR}
        GROUP BY iv.item_id, iv.descricao`, P),
  ]);

  return {
    hojeBR:     hojeR.rows[0].hoje,
    diario:     diarioR.rows,   // [{ dia:'YYYY-MM-DD', valor, qtd }]
    mensal:     mensalR.rows,   // [{ mes:'YYYY-MM', valor }]
    mes:        mesR.rows[0],   // { fat, ativos, cancel, total }
    canais:     canaisR.rows,   // [{ canal, valor }]
    pagamentos: pagR.rows,      // [{ forma, qtd }]
    itens:      itensR.rows,    // [{ item_id, descricao, qtd, valor }]
  };
}

// Agregados privados de lucratividade. O intervalo é [inicio, fim), em instantes
// absolutos. A API definirá as janelas no fuso do negócio e as permissões.
// Rateia o valor de produtos efetivamente cobrado (total menos frete), já líquido
// dos descontos. A diferença de arredondamentos acumulados preserva cada centavo.
const DASHBOARD_RATEIO = `periodo AS (
       SELECT id, empresa_id, status,
              criado_em AT TIME ZONE 'America/Sao_Paulo' AS data_local,
              round((total - COALESCE(taxa_entrega, 0)) * 100) AS receita,
              CASE WHEN origem='mesa' THEN 'Mesas'
                   WHEN origem='pdv' THEN 'Balcão'
                   WHEN origem='web' THEN 'WhatsApp / digital'
                   WHEN mesa_id IS NOT NULL THEN 'Mesas'
                   WHEN tipo_entrega='Balcão' THEN 'Balcão'
                   ELSE 'WhatsApp / digital' END AS canal
         FROM pedidos, limites
        WHERE empresa_id = $1 AND criado_em >= limites.inicio AND criado_em < limites.fim
     ), vendas AS (
       SELECT *, CASE $5::text
         WHEN 'hora' THEN date_trunc('day', data_local) + floor(extract(hour FROM data_local) / 2) * interval '2 hours'
         WHEN 'mes' THEN date_trunc('month', data_local)
         ELSE date_trunc('day', data_local) END AS faixa
         FROM periodo WHERE status <> 'cancelado'
     ), linhas AS (
       SELECT v.id AS pedido_id, iv.id AS linha_id, v.receita, v.faixa, v.data_local,
              iv.item_id, iv.descricao, iv.qtd,
              GREATEST(COALESCE(round(iv.subtotal * 100), 0), 0) AS bruto,
              CASE WHEN $4::boolean THEN iv.custo_total END AS custo_total
         FROM vendas v
         LEFT JOIN itens_venda iv ON iv.pedido_id = v.id AND iv.empresa_id = v.empresa_id
     ), acumuladas AS (
       SELECT *, SUM(bruto) OVER (PARTITION BY pedido_id) AS bruto_pedido,
              SUM(bruto) OVER (PARTITION BY pedido_id ORDER BY linha_id) AS bruto_acumulado
         FROM linhas
     ), rateadas AS (
       SELECT custo_total, linha_id, faixa, data_local, item_id, descricao, qtd,
              CASE WHEN bruto_pedido > 0 THEN
                round(receita * bruto_acumulado / bruto_pedido)
                - round(receita * (bruto_acumulado - bruto) / bruto_pedido)
              ELSE 0 END AS receita_liquida
         FROM acumuladas
     )`;

const DASHBOARD_AGREGADOS = `COALESCE(SUM(receita_liquida) FILTER (WHERE custo_total IS NOT NULL), 0) AS receita_conhecida_centavos,
            COALESCE(SUM(round(custo_total * 100)), 0) AS custo_conhecido_centavos,
            COUNT(*) FILTER (WHERE custo_total IS NOT NULL) AS itens_com_custo,
            COUNT(*) FILTER (WHERE custo_total IS NULL AND linha_id IS NOT NULL) AS itens_sem_custo,
            COUNT(*) FILTER (WHERE linha_id IS NULL) AS pedidos_sem_itens`;

async function dashboardLucratividadeRaw(dir, inicio, fim) {
  const de = new Date(inicio);
  const ate = new Date(fim);
  if (inicio == null || fim == null || !Number.isFinite(de.getTime()) || !Number.isFinite(ate.getTime()) || de >= ate) {
    throw new Error("Intervalo de lucratividade inválido.");
  }
  const empId = await empresaId(dir);
  const r = await db.query(
    `WITH limites AS (SELECT $2::timestamptz AS inicio, $3::timestamptz AS fim), ${DASHBOARD_RATEIO}
     SELECT (SELECT COALESCE(SUM(receita), 0) FROM vendas) AS receita_centavos,
            ${DASHBOARD_AGREGADOS}
       FROM rateadas`,
    [empId, de.toISOString(), ate.toISOString(), true, "dia"]
  );
  return r.rows[0];
}

// Uma consulta agregada por período. Os itens privados são anulados já na consulta
// quando o ator não tem a permissão; o formatador também omite os campos da resposta.
async function dashboardPeriodoRaw(dir, janela, { comCusto, comPagamentos, ordenar }) {
  const empId = await empresaId(dir);
  const r = await db.query(
    `WITH limites AS (
       SELECT $2::timestamp AT TIME ZONE 'America/Sao_Paulo' AS inicio,
              $3::timestamp AT TIME ZONE 'America/Sao_Paulo' AS fim
     ), ${DASHBOARD_RATEIO},
     totais AS (
       SELECT (SELECT COALESCE(SUM(receita), 0) FROM vendas) AS receita_centavos,
              (SELECT COUNT(*) FROM vendas) AS pedidos,
              (SELECT COUNT(*) FROM periodo WHERE status='cancelado') AS cancelados,
              ${DASHBOARD_AGREGADOS} FROM rateadas
     ), series AS (
       SELECT to_char(v.faixa, 'YYYY-MM-DD"T"HH24:MI:SS') AS faixa, v.receita_centavos,
              r.receita_conhecida_centavos, r.custo_conhecido_centavos, r.itens_com_custo,
              r.itens_sem_custo, r.pedidos_sem_itens
         FROM (SELECT faixa, SUM(receita) AS receita_centavos FROM vendas GROUP BY faixa) v
         JOIN (SELECT faixa, ${DASHBOARD_AGREGADOS} FROM rateadas GROUP BY faixa) r USING (faixa)
     ), produtos AS (
       SELECT item_id::text AS item_id, (array_agg(descricao ORDER BY data_local DESC, linha_id DESC))[1] AS descricao,
              SUM(qtd) AS unidades, SUM(receita_liquida) AS receita_centavos,
              ${DASHBOARD_AGREGADOS}
         FROM rateadas WHERE linha_id IS NOT NULL GROUP BY item_id, CASE WHEN item_id IS NULL THEN descricao END
     ), ranking AS (
       SELECT *, CASE $6::text
         WHEN 'unidades' THEN unidades
         WHEN 'lucro' THEN CASE WHEN itens_sem_custo=0 THEN receita_centavos-custo_conhecido_centavos END
         WHEN 'margem' THEN CASE WHEN itens_sem_custo=0 AND receita_centavos>0 THEN (receita_centavos-custo_conhecido_centavos)/receita_centavos END
         ELSE receita_centavos END AS ordem FROM produtos
       ORDER BY ordem DESC NULLS LAST, descricao, item_id
       LIMIT 10
     ), canais AS (
       SELECT canal AS nome, SUM(receita) AS centavos FROM vendas GROUP BY canal
     ), horarios AS (
       SELECT extract(isodow FROM data_local)::int AS dia,
              (floor(extract(hour FROM data_local)/2)*2)::int AS hora,
              COUNT(*) AS pedidos FROM vendas GROUP BY 1,2
     ), pagamentos AS (
       SELECT trim(m.forma_pagamento) AS nome,
              COALESCE(SUM(round(m.valor*100)) FILTER (WHERE m.tipo IN ('recebimento','recebimento_conta')),0) AS recebidos,
              COALESCE(SUM(round(m.valor*100)) FILTER (WHERE m.tipo IN ('estorno','cancelamento','estorno_conta')),0) AS deducoes
         FROM caixas c JOIN caixa_movimentos m ON m.caixa_id=c.id AND m.empresa_id=c.empresa_id, limites
        WHERE $7::boolean AND c.empresa_id=$1 AND m.criado_em>=limites.inicio AND m.criado_em<limites.fim
          AND m.tipo IN ('recebimento','recebimento_conta','estorno','cancelamento','estorno_conta')
          AND NULLIF(trim(m.forma_pagamento),'') IS NOT NULL
        GROUP BY trim(m.forma_pagamento)
     )
     SELECT (SELECT row_to_json(t) FROM totais t) AS totais,
            COALESCE((SELECT json_agg(s ORDER BY faixa) FROM series s),'[]') AS serie,
            COALESCE((SELECT json_agg(p ORDER BY ordem DESC NULLS LAST, descricao, item_id) FROM ranking p),'[]') AS produtos,
            COALESCE((SELECT json_agg(c ORDER BY centavos DESC, nome) FROM canais c),'[]') AS canais,
            COALESCE((SELECT json_agg(h) FROM horarios h),'[]') AS horarios,
            COALESCE((SELECT json_agg(p ORDER BY recebidos DESC, nome) FROM pagamentos p),'[]') AS pagamentos`,
    [empId, janela.inicioLocal, janela.fimLocal, comCusto, janela.granularidade, ordenar, comPagamentos]
  );
  return r.rows[0];
}

module.exports = { mapRow, salvarPedido, lerTodos, intervaloDentroDoLimite, ultimo, lerPorId, listarComandasAbertas, lerComandaAberta, avisarPedido, pendentes, marcarImpresso, contarNoMes, anonimizarAntigos, fecharConexao, esquecer, contarVendasDoItem, cancelarPedido, cancelarItemPedido, acrescentarItens, dashboardRaw, dashboardLucratividadeRaw, dashboardPeriodoRaw };
