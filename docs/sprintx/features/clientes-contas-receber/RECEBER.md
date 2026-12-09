# Contas a Receber e A Prazo

Protótipo e implementação aprovados pelo dono. O [protótipo navegável](../../../../design/canvas/contas-a-receber/main.html) usa dados fictícios e reinicia quando a página é recarregada. O [plano de novembro](PLANO.md) registra as decisões anteriores e o histórico da primeira entrega. A [liberação em produção](../../../../DEPLOY.md#liberar-contas-a-receber) tem configuração própria.

## O que existe

- O cadastro guarda autorização de venda a prazo, limite, ação ao exceder e vencimento por dia fixo ou dias após a compra. A seção aparece quando novas vendas A Prazo estão liberadas. O menu Contas a Receber fica disponível para restaurantes liberados e para quem já tem histórico.
- O convênio coletivo antigo foi removido junto com o primeiro fiado. O cadastro atual prepara condições individuais por cliente. Vários clientes podem usar o mesmo dia de vencimento, cada um com seu saldo.
- PDV, Caixa → Receber e Mesa têm caminhos de pagamento distintos. A regra A Prazo deve ser compartilhada entre eles. Comanda e pedidos de Entrega ou Retirada passam pelo fluxo de recebimento existente, conforme a origem do pedido.

## Pesquisa de mercado

- **Hango Food:** autoriza o fiado por cliente, verifica limite, combina fiado com Pix, dinheiro ou cartão e registra o recebimento com caixa aberto. Usa a forma nas vendas internas e nos pedidos já enviados ao painel. [Manual de fiado no PDV](https://hangofood.com.br/ajuda/configuracoes/fiado)
- **WhatsMenu:** oferece dia fixo mensal, limite por cliente e filtros de atraso e quitação. No fechamento, mostra o limite após a venda. [Manual do PDV, seção Fiado](https://docs.whatsmenu.com.br/)
- **Omie:** permite selecionar vários títulos para receber em lote e receber um valor menor dentro de uma conta específica. O registro guarda o valor e a conta em que a entrada ocorreu. [Baixas de Contas a Receber](https://ajuda.omie.com.br/pt-BR/articles/1432284-registrando-a-baixa-das-contas-a-receber)
- **Bling:** identifica o recebimento no extrato de caixa e bancos, e mantém um fluxo próprio de estorno. [Origem de contas no Caixa](https://ajuda.bling.com.br/hc/pt-br/articles/4414499573527-Origem-de-contas-no-Caixas-e-Bancos), [estorno de recebimento](https://ajuda.bling.com.br/hc/pt-br/articles/360037584694-Como-estornar-um-recebimento)

## Regras representadas no protótipo

| Área | Regra proposta |
|---|---|
| Cadastro | Permitir A Prazo começa desligado. O dono habilita por cliente, com limite em reais e opção de avisar ou bloquear o excesso. R$ 0,00 significa sem limite, conforme o plano aprovado. A confirmação acima do limite exige a permissão definida para a operação e fica na auditoria. Desativar A Prazo preserva os débitos existentes. |
| Vencimento | Data registrada em cada conta. Dias após a compra conta dias corridos. No dia fixo, se a data já passou ou faltam até três dias, vai para o mês seguinte. Para dia 29, 30 ou 31 em mês mais curto, usa o último dia. O corte de três dias é uma proposta para aprovação. Emissão e edição exibem a data antes da confirmação. |
| Canais de venda | PDV/Balcão, Comanda, fechamento de Mesa, Entrega e Retirada recebidas pelo painel. A escolha A Prazo exige cliente cadastrado e habilitado, com crédito validado no servidor. A exposição no cardápio público e no autoatendimento do WhatsApp fica fora desta entrega. |
| Venda dividida | R$ 100,00 com R$ 30,00 no Pix e R$ 70,00 A Prazo fecha a venda de R$ 100,00. O caixa recebe R$ 30,00 e o cliente fica com um título de R$ 70,00 ligado à venda. A parte A Prazo aparece em relatório informativo, fora da conferência do dinheiro. No fluxo da Mesa, parciais pagos antes do fechamento reduzem o restante que poderá virar título. |
| Lista | Financeiro → Contas a Receber mostra totais em aberto, vencidos, vencendo hoje e a vencer. Busca por cliente ou telefone com extrato por cliente. A ficha do cadastro abre o mesmo extrato. As contas carregam origem, vencimento, valor, recebido e saldo. Vencida é uma conta aberta com data anterior ao dia local do restaurante. |
| Baixa | Receber uma conta, quitar as selecionadas ou quitar todo o saldo do cliente. Na primeira versão, a baixa de várias contas quita integralmente o conjunto mostrado. A parcial escolhe uma única conta e deixa seu restante em aberto. Recebimento acima do saldo é recusado. Se houver troco em espécie na implementação, apenas o valor líquido entra como baixa. |
| Caixa | Baixa exige caixa aberto e registra entrada identificada como recebimento de conta, com meio realmente recebido e referência. O título e a entrada são gravados na mesma transação. O estoque e o faturamento da venda já foram apurados no fechamento original. |
| Ajuste | Usuário autorizado pode mudar vencimento e valor de conta em aberto, com motivo obrigatório. O valor ajustado deve ser positivo e pelo menos igual ao que já foi recebido. O ajuste é lançado no histórico com antes, depois, autor e data. A venda, os registros fiscais e os recebimentos anteriores são preservados. |
| Cancelamento e estorno | Cancelar a venda cancela junto o título sem recebimento. Com recebimento ativo, exige estorno prévio. Estorno restaura o saldo e registra movimento inverso no caixa conforme política existente. Repetir a mesma operação não gera segunda baixa nem segundo estorno. Conta avulsa gera débito auditável sem movimentar venda, estoque ou caixa. |
| Comprovante | Exibir após a baixa e permitir reimpressão no histórico, com mesmo identificador, cliente, forma, data, contas e valores. Usar a fila e o agente térmico de 80 mm do sistema. Se falhar a impressão, o recebimento continua registrado e a opção Reimprimir fica disponível. O documento é um comprovante não fiscal de pagamento. |
| Plano e permissões | Preservar a decisão de oferecer o cadastro nos dois planos e novas vendas A Prazo no Completo. Para aprovação, permitir que o dono consulte, baixe, estorne e reimprima débitos antigos mesmo após um downgrade. Ajuste de crédito, ajuste de conta e estorno exigem autorização administrativa. |

## Ordem de entrega

1. **Validar o protótipo com o dono.** Percorrer a ficha, os pontos de venda, a lista, o extrato, a baixa e o comprovante. Confirmar o corte do vencimento e a regra após downgrade.
2. **Construir o razão e as regras.** Modelar títulos, lançamentos, vínculos, auditoria e isolamento por empresa. Implementar cálculo de saldo em centavos, vencimento, crédito, cancelamento, idempotência e locks. Trabalhar no banco descartável.
3. **Vender e receber ponta a ponta no PDV.** Ligar a seção da ficha, o fechamento misto, a lista e as baixas. Entregar comprovante, reimpressão, ajuste e estorno no mesmo percurso antes de qualquer liberação a clientes.
4. **Ligar os demais caminhos de venda.** Reutilizar a operação transacional em Mesa, Comanda, Entrega e Retirada. Validar fechamento de mesa com recebimentos parciais anteriores e cancelamento de cada origem.
5. **Homologar e liberar.** Em cada etapa, rodar testes funcionais e exercício de usabilidade em desktop, tablet e celular. Homologar impressão, permissões, retomada após erro e suíte de regressão. Publicar a migração compatível e liberar a primeira operação no Sabor D’Casa só após aprovação e confirmação do ambiente. A desativação precisa preservar consulta e baixa de títulos já emitidos.

## Critérios de aceite por etapa

- **Crédito.** Dado limite de R$ 200,00 e saldo de R$ 150,00, uma venda a prazo de R$ 50,00 passa. Acima disso, bloqueia ou pede confirmação auditada conforme o cadastro. Duas vendas concorrentes não ultrapassam um limite configurado como bloqueio. Cliente não habilitado é recusado também pela API.
- **Data e consulta.** Dado um conjunto de contas de ontem, hoje e amanhã, cada conta aparece na situação correspondente e o total em aberto bate com a soma dos saldos. Validar dia 31, ano bissexto, corte de três dias, busca vazia, filtro sem resultado e paginação.
- **Vendas.** Em cada origem, conferir o vínculo da venda, o título da parte a prazo e a entrada da parte paga. Repetir o envio e provar que nenhum lançamento duplica. Se a transação falhar, venda, estoque, caixa e título não ficam gravados pela metade.
- **Baixa e caixa.** Dadas três contas abertas, escolher duas e confirmar que apenas elas quitam. Em outra conta com saldo de R$ 90,00, baixar R$ 40,00, conferir saldo de R$ 50,00 e entrada de R$ 40,00. Quitar todo o saldo exige revisão do lote. Validar valor zero, maior que o saldo, caixa fechado e dois operadores agindo na mesma conta.
- **Ajuste e comprovante.** Ao mudar o vencimento ou corrigir o valor, o extrato guarda antes e depois. Valor menor que o já recebido é recusado. Reimprimir e simular falha do agente preservam o mesmo comprovante e o mesmo saldo, sem nova entrada de caixa.
- **Estorno e cancelamento.** Depois de receber, estornar restaura o saldo e gera uma única contrapartida. Cancelar uma venda com baixa ativa pede estorno prévio. Cancelar sem baixa cancela título e venda juntos.
- **Isolamento e usabilidade.** Operador sem papel autorizado não altera limite, ajuste ou estorno. A empresa B não consulta, edita, baixa ou imprime contas da empresa A. Em desktop, tablet e celular, percorrer venda, baixa e comprovante, incluindo carregamento, erro com dados preservados e sucesso.

## Conferência do protótipo

Em 05/12/2026, o Chromium percorreu o protótipo em 360, 768 e 1440 px. Foram conferidos filtros, venda dividida, cadastro, baixa parcial, seleção em lote, ajuste e a reimpressão com o número original. Em 390 px foram conferidos os estados de carregamento e erro, caixa fechado, quitação integral, estorno e conta avulsa de R$ 1.284.937,52. A impressão foi simulada e os fluxos foram testados com dados em memória.

## Antes da liberação

- A migração aditiva precede a publicação. A Política de Privacidade atualizada acompanha a versão. A ativação por restaurante vem depois da publicação. [Procedimento de liberação](../../../../DEPLOY.md#liberar-contas-a-receber).
- Para conferir o módulo no painel de desenvolvimento, aplique a migração ao Supabase descartável e use `npm run dev`. O comando habilita A Prazo apenas no ambiente descartável que ele valida antes de iniciar.
- O cancelamento individual de pedido ligado a uma conta de mesa consolidada é bloqueado. Corrija a conta pelo extrato, com o ajuste ou o estorno aplicável.
- O teste de impressão cobre a montagem e a fila do agente. A conferência em papel acompanha a primeira baixa real.

## Homologação da implementação

- Passaram 770 testes no workspace, 768 na cópia isolada baseada em origin/main e 147 testes de integração. Os quatro testes focados foram repetidos após os ajustes finais.
- No painel real com dados descartáveis, o Chromium concluiu a venda a prazo no PDV, abriu o extrato em 390, 768 e 1440 px e registrou uma baixa parcial com comprovante e fila de impressão em 390 px.
- As três tabelas estão com RLS habilitada e sem acesso direto para os papéis públicos. A integração confirmou isolamento entre empresas na venda, no ajuste e no comprovante, além de recebimento de saldo existente após downgrade.
- O plano inicial previa uma liberação apenas no Sabor D’Casa. Em 05/12/2026, o dono decidiu liberar para todo o Plano Completo. A migração foi aplicada no Supabase e a v167 ficou saudável no Fly.io. O acesso foi confirmado no servidor para o Sabor D’Casa e outro restaurante do mesmo plano.

## Comunicação nos planos

A página inicial, o checkout e a aba Assinatura mostram o cadastro de clientes nos dois planos e a
disponibilidade de Venda A Prazo e Contas a Receber no Completo. Na troca para o Essencial,
o painel e o super-admin explicam que o histórico, as baixas e a reimpressão continuam disponíveis.
No Chromium, a página inicial, o checkout e os dois modais foram conferidos em 390 e 1440 px.
A troca foi simulada nas duas direções, incluindo o preenchimento da taxa fixa no downgrade.

## Conta avulsa com parcelas

O lançamento abre um formulário mais largo. A busca mostra uma lista por nome, CPF,
CNPJ ou telefone. Após escolher o cliente, o painel exibe nome, documento e telefone.
A busca detalhada exige a permissão de lançar conta avulsa e restringe os dados à
empresa da sessão.

No lançamento único, informe valor, vencimento e referência. No parcelado, informe
o total, a quantidade e o primeiro vencimento. O painel sugere vencimentos mensais
e põe a diferença de centavos na última parcela. É possível editar os valores e as
datas, com validação da soma antes de confirmar. Cada parcela tem saldo e baixa
próprios. O caixa só recebe o valor na baixa.

O servidor grava o grupo inteiro em uma transação. Reenviar a mesma chave com os
mesmos dados devolve os títulos originais. Aplicar a migração
`20261205193000_receber_avulsas_parceladas.sql` antes de publicar esta revisão.

## Busca e layout na venda A Prazo

PDV, Pedidos e fechamento de Mesas compartilham uma busca por nome, CPF, CNPJ ou
telefone. A pesquisa mostra somente clientes habilitados do restaurante e retorna
apenas os quatro últimos dígitos do documento ao operador. Após selecionar, o
cliente divide a linha com o vencimento quando o modal tem espaço, com o crédito
logo abaixo. O seletor da conta avulsa reutiliza a busca em lista.

## Alterar pagamento de um pedido

Em Pedidos, o bloco Pagamento abre a edição no mesmo modal. Um pedido em aberto
pode trocar de forma ou ficar A Prazo com vínculo pendente. O título entra no
extrato somente ao confirmar o cliente habilitado e o vencimento.

Na conta avulsa, o número do pedido é opcional. Ao vincular, o total vem do pedido
e pode ser dividido em parcelas com vencimentos individuais. A operação registra
o vínculo, muda o pedido para A Prazo e cria os títulos na mesma transação. Para
confirmar o vínculo, o caixa precisa estar aberto. O lançamento é informativo,
e o caixa recebe o dinheiro na baixa.

Pedidos cancelados, já recebidos ou oriundos de mesa têm bloqueio na edição.
Pedidos recebidos exigem estorno explícito no Caixa. A conta da mesa é tratada
no próprio fechamento. Quando um pedido vinculado é cancelado ou estornado,
todos os títulos do grupo são revertidos juntos. Uma parcela com baixa ativa
exige estorno dessa baixa no extrato antes da reversão do pedido.

## Recebimento em lote

O modal mostra a quantidade de contas e o saldo total. A opção **Ver contas
selecionadas** abre a lista de títulos e vencimentos. O rodapé mantém a
confirmação acessível enquanto a lista rola. Cada conta em aberto no extrato
tem uma área de toque de 44 × 44 px para seleção individual.

## Extrato em abas e venda de origem

Pedido de clientes em 09/12/2026. [Protótipo aprovado](../../../../design/canvas/contas-a-receber/extrato-abas/).

- **Aba Contas.** O filtro por situação abre em Em aberto, ou em Todas quando o cliente não deve nada, e mostra a quantidade de contas em cada opção. A conta cancelada traz o motivo e a data na própria linha. A venda acima do limite traz a confirmação.
- **Aba Histórico.** Reúne recebimentos (com Reimprimir e Estornar), estornos com motivo e ajustes, do mais recente para o mais antigo. Um ajuste só de data aparece como "Sem mudança de valor".
- **Venda de origem.** "Pedido #N" na conta abre o modal do pedido só para consulta (`abrirModalPedido(p, { consulta: true })`), sem acrescentar, cancelar, receber ou trocar o pagamento. A leitura usa `GET /api/pedidos/:id`, presa à empresa da sessão e à permissão `pedidos.ver`. O extrato devolve `vendas` (id e número) em cada conta.
- **Conta avulsa.** Ao escolher o cliente, o vencimento vem da regra do cadastro, pelo mesmo cálculo da venda A Prazo. No parcelado, essa data é o primeiro vencimento.
