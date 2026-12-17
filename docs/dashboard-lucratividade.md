# Continuidade do dashboard de lucratividade

Registro de 16 de dezembro de 2026. O usuário aprovou a criação do protótipo com lucratividade como destaque. A revisão visual e a autorização para implementar no produto ainda estão pendentes.

## Protótipo disponível

- [Abrir protótipo interativo offline](../design/canvas/dashboard-nymbus/index.html)
- [Dashboard completo em desktop](../design/canvas/dashboard-nymbus/dashboard-1440.png)
- [Dashboard completo no celular](../design/canvas/dashboard-nymbus/dashboard-390.png)
- [Padrão visual da Nymbus](../design/PADRAO-VISUAL.md)

A prancheta simula o plano Completo e usa dados fictícios de uma lanchonete. Mostra vendas, custo dos produtos, lucro bruto estimado e margem. O gráfico principal alterna entre linhas, barras e tabela. Permite escolher séries, comparar períodos e consultar pontos com toque, mouse ou teclado. Os filtros incluem hoje, ontem, 7 dias, 30 dias, mês, 12 meses e datas personalizadas.

Abaixo estão pedidos, ticket médio, cancelamentos, ranking por lucro, margem, vendas ou unidades, rosca para canais e pagamentos, mapa de horários e alertas de pedidos, estoque e contas vencidas. O botão **Cenários** simula custos incompletos, ausência de vendas, carregamento e erro de conexão.

O protótipo foi conferido em 320, 360, 390, 540, 768, 901, 1024, 1280 e 1440 px. Foram verificados o fechamento dos valores simulados, filtros, comparação, interação dos gráficos, ranking, recuperação de erro e funcionamento offline. A pasta está no workspace local e ainda não foi commitada.

## Dados atuais e trabalho necessário

| Informação | Situação no código |
| --- | --- |
| Vendas e evolução | O dashboard já agrega hoje, ontem, últimos 7 dias e mês, com séries de 30 dias e 12 meses. As vendas excluem frete e pedidos cancelados e seguem o fuso usado pelo negócio. |
| Pedidos, ticket médio e cancelamentos | A consulta tem contagens de pedidos. O dashboard já calcula ticket e taxa de cancelamento do mês. É preciso expor e recalcular os indicadores para cada intervalo escolhido. |
| Produtos e categorias | Há quantidade e subtotal por item em `itens_venda`. O dashboard já mostra ranking de produtos por faturamento e de categorias por quantidade. Faltam a alternância e os filtros. |
| Canais | A consulta já agrega valor e a API entrega participação percentual. A classificação atual inclui pedidos de origem `web` em WhatsApp. Confirmar se existe identificação confiável antes de separar cardápio digital. |
| Pagamentos | A consulta usa recebimentos do caixa e hoje retorna a forma mais usada por frequência. A rosca por valor exige somar recebimentos por forma e tratar pagamentos divididos, baixas e estornos. Vendas e recebimentos podem ter totais diferentes no mesmo período. |
| Horários e comparativos | Datas de pedidos permitem montar o mapa por dia da semana e hora. Filtros personalizados, séries por intervalo e comparação precisam de agregações na API e regras para períodos incompletos. |
| Alertas | Integrar os módulos de pedidos, estoque e Contas a Receber. Confirmar quais status operacionais contam como pedido pendente e quais alertas aparecem por plano e permissão. |
| Custos e lucro | Produtos e variações têm custo atual. Entradas com preço atualizam o custo médio e há histórico das movimentações. A projeção dos itens vendidos ainda precisa guardar o custo vigente da venda para calcular lucro e margem históricos. |

Pontos de partida no código. [Rota do dashboard](../src/servidor.js), [consulta dashboardRaw](../src/pedidos.js), [cálculo do dashboard](../src/dashboard-calc.js) e [tela atual do painel](../public/admin.html).

## Ordem proposta para implementar

1. **Definir o registro de custo por item vendido.** Partir das decisões de estoque D-P1-10 e D-P1-13. Avaliar custo unitário e total no momento da venda, indicador de custo completo e origem do custo. Conferir PDV, mesas, WhatsApp, cardápio digital, variações, complementos, quantidades, descontos, devoluções e cancelamentos. [Decisões de estoque e custos](estoque-e-custos/02-DECISOES-PENDENTES.md#d-p1-10--modo-exclusivo-de-controle-e-fotografia-da-ficha)
2. **Calcular custo, lucro e margem.** Usar o custo gravado para novas vendas. Definir o tratamento das vendas antigas com o usuário. Se houver estimativa com custo atual, identificá-la na interface. Custo ausente é desconhecido. Exibir a cobertura em percentual das vendas e o valor sem custo, com proposta de atalho para os produtos pendentes. Lucro bruto é vendas de produtos menos seus custos. Margem bruta é lucro bruto dividido pelas vendas. Lucro líquido depende de despesas, impostos e demais gastos.
3. **Ampliar a API.** Agregar os períodos em consultas limitadas por estabelecimento. Definir denominadores, período anterior, fuso, tratamento de dias sem vendas e granularidade por hora, dia ou mês. Validar a diferença entre recebimentos e vendas e reaproveitar as definições existentes.
4. **Implementar o painel aprovado.** Substituir os dados fictícios por respostas da API e reaproveitar os componentes do painel. Validar gráficos, rankings, alertas, navegação e estados vazios em desktop e celular. O menu no protótipo contextualiza a tela. A revisão global da navegação é uma decisão separada.
5. **Conferir permissões e cálculos antes de publicar.** Coordenar com a frente Equipe. A proposta é restringir custo, lucro e margem ao proprietário e aos papéis autorizados no servidor. Validar plano, papel e isolamento entre estabelecimentos. Cobrir custo ausente, mudança de custo com histórico preservado, cancelamento, devolução, desconto, venda com variação e pagamento dividido. Rodar testes focados, suíte do projeto e conferência em desktop e celular.

## Ponto de retomada

Revisar a prancheta com o usuário e apresentar o plano da primeira etapa, com regra para vendas antigas e critérios de aceite. Confirmar o estado da branch `feature/equipe` antes de editar. Ela contém trabalho paralelo em andamento. Os nomes dos campos propostos e a matriz de permissões ainda são propostas.

Quando a implementação avançar, revisar `PROGRESSO.md`, `ROADMAP.md`, os documentos de estoque e custos, o modelo de dados, o guia visual e a documentação de equipe conforme o escopo efetivo.
