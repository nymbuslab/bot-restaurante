// ============================================================
// EQUIPE — catálogo de permissões e papéis padrão (D-25, D-29).
//
// Fonte única das 32 permissões: o servidor faz require e o navegador carrega
// por <script> (window.EquipePermissoes). Qualquer permissão nova entra aqui.
//
// 28 permissões editáveis por papel, mais 4 exclusivas do Admin que ficam fora
// da edição de papéis. Admin tem tudo; o desconto nulo quer dizer livre (D-08).
// ============================================================
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.EquipePermissoes = api;
})(this, function () {
  // Ordem da tabela da D-25, que a tela de papéis segue.
  const ROTULOS_EDITAVEIS = [
    ["dashboard.ver", "Dashboard: ver"],
    ["dashboard.lucratividade", "Dashboard: ver custos e lucro"],
    ["pedidos.ver", "Pedidos: ver"],
    ["pedidos.editar", "Pedidos: editar"],
    ["pedidos.cancelar", "Pedidos: cancelar"],
    ["pdv.operar", "PDV: vender e comandas"],
    ["mesas.operar", "Mesas: operar"],
    ["caixa.ver", "Caixa: ver"],
    ["caixa.receber", "Caixa: receber"],
    ["caixa.abrir", "Caixa: abrir"],
    ["caixa.fechar", "Caixa: fechar"],
    ["caixa.sangria", "Caixa: sangria e suprimento"],
    ["caixa.estornar", "Caixa: estornar"],
    ["caixa.assumir", "Caixa: assumir ou fechar o de outra pessoa"],
    ["cardapio.editar", "Cardápio, categorias e complementos"],
    ["estoque.ver", "Estoque: ver"],
    ["estoque.movimentar", "Estoque: movimentar"],
    ["clientes.ver", "Clientes: ver"],
    ["clientes.editar", "Clientes: editar"],
    ["receber.ver", "Contas a Receber: ver"],
    ["receber.receber", "Contas a Receber: receber"],
    ["receber.estornar", "Contas a Receber: estornar"],
    ["receber.liberar_credito", "A Prazo acima do limite ou com conta vencida"],
    ["relatorios.ver", "Relatórios: ver"],
    ["configuracoes.editar", "Configurações"],
    ["financeiro.ver", "Financeiro: ver"],
    ["financeiro.gerenciar", "Financeiro: gerenciar"],
    ["fornecedores.gerenciar", "Fornecedores"],
  ];

  const ROTULOS_EXCLUSIVAS = [
    ["equipe.gerenciar", "Equipe: gerenciar"],
    ["assinatura.gerenciar", "Assinatura"],
    ["conta.credenciais", "Conta: e-mail e senha"],
    ["conta.excluir", "Conta: excluir"],
  ];

  const EDITAVEIS = ROTULOS_EDITAVEIS.map((l) => l[0]);
  const EXCLUSIVAS_ADMIN = ROTULOS_EXCLUSIVAS.map((l) => l[0]);
  const CATALOGO = EDITAVEIS.concat(EXCLUSIVAS_ADMIN);
  const ROTULOS = {};
  ROTULOS_EDITAVEIS.concat(ROTULOS_EXCLUSIVAS).forEach((l) => { ROTULOS[l[0]] = l[1]; });

  function so(lista) {
    return EDITAVEIS.filter((p) => lista.indexOf(p) >= 0);
  }

  // Papéis que nascem em toda empresa ao ligar a Equipe (D-25, D-08).
  const PADRAO = {
    Admin: { admin: true, desconto: null, permissoes: EDITAVEIS.slice() },
    Supervisor: {
      admin: false,
      desconto: 20,
      permissoes: so([
        "dashboard.ver", "pedidos.ver", "pedidos.editar", "pedidos.cancelar", "pdv.operar", "mesas.operar",
        "caixa.ver", "caixa.receber", "caixa.abrir", "caixa.fechar", "caixa.sangria", "caixa.estornar",
        "caixa.assumir", "cardapio.editar", "estoque.ver", "estoque.movimentar", "clientes.ver", "clientes.editar",
        "receber.ver", "receber.receber", "receber.estornar", "receber.liberar_credito", "relatorios.ver",
      ]),
    },
    Atendente: {
      admin: false,
      desconto: 5,
      permissoes: so([
        "pedidos.ver", "pedidos.editar", "pdv.operar", "mesas.operar", "caixa.ver", "caixa.receber",
        "caixa.abrir", "caixa.fechar", "estoque.ver", "clientes.ver", "clientes.editar",
        "receber.ver", "receber.receber",
      ]),
    },
    "Garçom": { admin: false, desconto: 0, permissoes: so(["pedidos.ver", "pdv.operar", "mesas.operar"]) },
  };

  function ehPermissao(p) {
    return typeof p === "string" && CATALOGO.indexOf(p) >= 0;
  }

  // Fica só com as editáveis, na ordem do catálogo e sem repetir. As exclusivas
  // do Admin e qualquer string desconhecida caem fora.
  function normalizarPermissoes(lista) {
    if (!Array.isArray(lista)) return [];
    const limpas = lista.filter((p) => typeof p === "string").map((p) => p.trim());
    return so(limpas);
  }

  return {
    CATALOGO: CATALOGO,
    EDITAVEIS: EDITAVEIS,
    EXCLUSIVAS_ADMIN: EXCLUSIVAS_ADMIN,
    ROTULOS: ROTULOS,
    PADRAO: PADRAO,
    ehPermissao: ehPermissao,
    normalizarPermissoes: normalizarPermissoes,
  };
});
