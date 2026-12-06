---
trabalho_id: clientes-contas-receber
titulo: Cadastro de clientes + Contas a Receber + forma A Prazo (fiado)
tipo_trabalho: feature
status: em_andamento
criado_em: 2026-11-27
aprovado_em: 2026-11-27
aprovado_por: dono (Pabllo Martins)
---

# Clientes, Contas a Receber e A Prazo

> Para a implementação homologada e a situação do piloto, consulte [Contas a Receber e A Prazo](RECEBER.md).

Plano aprovado pelo dono em 2026-11-27, com todas as recomendações abaixo aceitas.
Entrega por etapas: **a primeira é só o Cadastro de Clientes** (etapas 0 e 1). As
demais ficam para depois, uma de cada vez.

## Histórico que motivou o desenho

O fiado já existiu (julho/2026: cadastro PF/PJ, A Prazo no PDV/Mesa, Contas a Receber,
Convênios) e foi **removido em 2026-07-13** por decisão do dono, para amadurecer a ideia
(migração `20260713120000_drop_fiado.sql`). A auditoria da época (commit `6a50da4`,
arquivo `docs/superpowers/plans/2026-07-13-fiado-auditoria-e-correcoes.md`, hoje só no
histórico do git) concluiu que o núcleo estava certo, mas o dinheiro descasava em
**cancelamento e estorno**:

- cancelar pedido a prazo não devolvia a dívida (sobra no caixa);
- baixa parcial e recebimento de venda do PDV não podiam ser desfeitos;
- venda sem vencimento nunca vencia; "bloquear por limite" com limite 0 não bloqueava.

Causa de fundo: a dívida morava **dentro do pedido** (`pedidos.a_prazo`,
`valor_recebido`), e toda rota que mexia em pedido precisava lembrar do fiado.

## Decisão de arquitetura

**O pedido fica quitado; a dívida vira título separado.**

- A venda A Prazo fecha o pedido como pago, forma "A Prazo". Para pedidos, mesas,
  impressão e fechamento de caixa é uma venda normal.
- Nasce um **título a receber** (cliente, valor, vencimento) num **razão imutável**:
  recebimento é lançamento, desfazer é lançamento de estorno, nunca UPDATE/DELETE de
  valor. Mesmo padrão de `financeiro_movimentos` (D-17).
- Cancelar pedido A Prazo **sem recebimento** cancela o título junto; **com
  recebimento**, bloqueia até desfazer o recebimento.
- Pagamento dividido sai de graça: R$ 30 PIX + R$ 70 A Prazo = título de R$ 70.
- Contas a Receber é módulo próprio, fora do programa Estoque e Custos (D-27 o exclui).

## Decisões do dono (2026-11-27)

1. **Plano:** cadastro de Clientes nos dois planos; A Prazo e Contas a Receber só no Completo.
2. **Vencimento:** regra simples por cliente, "todo dia X do mês" ou "X dias após a
   compra"; data aparece na venda e pode ser editada. Venda sem vencimento não existe.
3. **Limite:** o cadastro escolhe **avisar** (operador confirma) ou **bloquear**. Limite 0
   = sem limite, escrito na tela. Flag **"Permitir A Prazo"** por cliente.
4. **Conta avulsa:** só débito nesta fase (ex.: saldo do caderno antigo). Erro se corrige
   por estorno.
5. **Faturamento:** venda A Prazo conta como venda no dia; o recebimento entra no caixa
   como "Recebimento de conta", separado das vendas.
6. **Escopo:** etapas 0 a 3 e 5 primeiro; etapa 4 (Receber de pedidos e Mesa) depois.
7. **Extras** (saldo no cupom, lembrete pelo WhatsApp): fase futura.

## Protótipo aprovado (etapa 0, 2026-11-27)

Pranchetas em `design/canvas/clientes/` (Claude Design: lista desktop, novo cliente PF,
editar PJ com erro, estados, celular lista e cadastro). Decisões tomadas na aprovação:

- **Seção Venda A Prazo:** campos gravados no banco já na etapa 1, seção **escondida** na
  tela até a etapa 3 ir ao ar.
- **Vencimento "todo dia X":** compra feita perto do vencimento passa para o mês seguinte
  (evita vencer em poucos dias, bug do fiado antigo). O corte em dias é definido na etapa 2.
- **E-mail:** campo opcional, mantido.
- **Selo "Veio do WhatsApp":** marca o cliente que entrou sozinho (bot ou cardápio web) e
  ainda não foi completado no painel.
- **Filtros no celular:** mesmo padrão das sub-abas de Configurações (`.cfg-subnav`):
  quebram linha, sem barra de rolagem horizontal.

## Etapas

| # | Etapa | Entrega | Validação |
|---|---|---|---|
| 0 | Protótipo (Claude Design) | Clientes (lista + cadastro); depois A Prazo no PDV, Contas a Receber, extrato | Aprovação do dono antes de código de tela |
| 1 | Cadastro de clientes | Cadastros → Clientes: PF/PJ, CPF/CNPJ validado, telefone, endereço por CEP, limite, regra de vencimento, Permitir A Prazo. Mesma tabela `clientes` que o bot alimenta | Unitários de validação + integração com vazamento entre empresas |
| 2 | Motor do razão | Títulos + lançamentos; cálculo puro (vencimento, saldo, limite, distribuição do mais vencido ao mais novo) | Unitários no centavo |
| 3 | A Prazo no PDV | Forma A Prazo com cliente, saldo/limite e divisão; caixa mostra "Vendido a prazo" informativo, fora da conferência | Integração: venda, caixa, cancelamento |
| 4 | A Prazo no Receber e na Mesa | Comanda/Entrega/Retirada recebidas A Prazo; Mesa fecha A Prazo | Integração |
| 5 | Contas a Receber | Cards, lista por cliente, extrato, receber integral/parcial, desfazer, conta avulsa, extrato 80mm | Integração + percurso desktop/celular |
| 6 | Fechamento | LGPD com dados novos, PRD/PRODUCT sem o "fora de escopo", relatório de testes | Suíte + `seguranca-saas` |

## Critérios de aceite

1. Limite R$ 200, saldo R$ 150, venda de R$ 80 A Prazo: bloqueia ou avisa conforme o cadastro; nada gravado ao bloquear.
2. "Permitir A Prazo" desligado: cliente fora do seletor; servidor recusa mesmo por requisição direta.
3. R$ 100 = R$ 30 PIX + R$ 70 A Prazo: caixa recebe e espera R$ 30; título de R$ 70.
4. Pagamento de R$ 50 sobre R$ 120 em 3 títulos abate do mais vencido primeiro e entra no caixa na forma escolhida.
5. Desfazer esse recebimento: dívida volta a R$ 120, saída no caixa, extrato mostra os dois lançamentos.
6. Pedido A Prazo com recebimento não cancela (mensagem explica); sem recebimento, cancela pedido e título juntos.
7. Caixa fecha normalmente com títulos em aberto.
8. Conta avulsa de R$ 40 entra no saldo e no extrato, sem estoque e sem caixa.
9. Cliente com saldo aberto não pode ser excluído; a limpeza de 12 meses (`clientes.removerInativos`) não apaga cliente com título, aberto ou quitado.
10. Empresa A não lê, recebe nem cancela título da B (teste de integração).
11. Parcial maior que a dívida é recusado com mensagem clara.

### Critérios da etapa 1 (Cadastro de clientes)

- Criar PF com nome e telefone; PJ com razão social e CNPJ. CPF/CNPJ com dígito verificador inválido é recusado (front e servidor).
- Telefone e documento únicos por empresa (quando preenchidos); duplicado responde mensagem clara, não erro 500.
- Cliente que já veio do bot/checkout aparece na lista e pode ser completado, sem duplicar.
- Busca por nome, apelido, telefone ou documento.
- Excluir pede confirmação; LGPD exporta os campos novos.
- Empresa A não lista, edita nem exclui cliente da B.
- Estados de tela: carregando, vazio, erro, lista; desktop e celular.
