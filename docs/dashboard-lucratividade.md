# Continuidade do dashboard de lucratividade

Registro de 17 de dezembro de 2026. O usuário aprovou o protótipo, o tratamento das vendas antigas, a restrição de acesso aos custos e a primeira etapa de implementação.

## Protótipo disponível

- [Abrir protótipo interativo offline](../design/canvas/dashboard-nymbus/index.html)
- [Dashboard completo em desktop](../design/canvas/dashboard-nymbus/dashboard-1440.png)
- [Dashboard completo no celular](../design/canvas/dashboard-nymbus/dashboard-390.png)
- [Padrão visual da Nymbus](../design/PADRAO-VISUAL.md)

A prancheta simula o plano Completo e usa dados fictícios de uma lanchonete. Mostra vendas, custo dos produtos, lucro bruto estimado e margem. O gráfico principal alterna entre linhas, barras e tabela. Permite escolher séries, comparar períodos e consultar pontos com toque, mouse ou teclado. Os filtros incluem hoje, ontem, 7 dias, 30 dias, mês, 12 meses e datas personalizadas.

Abaixo estão pedidos, ticket médio, cancelamentos, ranking por lucro, margem, vendas ou unidades, rosca para canais e pagamentos, mapa de horários e alertas de pedidos, estoque e contas vencidas. O botão **Cenários** simula custos incompletos, ausência de vendas, carregamento e erro de conexão.

O protótipo foi conferido em 320, 360, 390, 540, 768, 901, 1024, 1280 e 1440 px. Foram verificados o fechamento dos valores simulados, filtros, comparação, interação dos gráficos, ranking, recuperação de erro e funcionamento offline. A prancheta está versionada no commit `4134dc1`.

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
| Custos e lucro | Produtos e variações têm custo atual. A etapa 1 registra o custo vigente por item vendido e prepara a projeção para o cálculo de lucro e margem históricos. A consulta e a interface de lucratividade entram nas etapas seguintes. |

Pontos de partida no código. [Rota do dashboard](../src/servidor.js), [consulta dashboardRaw](../src/pedidos.js), [cálculo do dashboard](../src/dashboard-calc.js) e [tela atual do painel](../public/admin.html).

## Ordem proposta para implementar

1. **Definir o registro de custo por item vendido.** Partir das decisões de estoque D-P1-10 e D-P1-13. Avaliar custo unitário e total no momento da venda, indicador de custo completo e origem do custo. Conferir PDV, mesas, WhatsApp, cardápio digital, variações, complementos, quantidades, descontos, devoluções e cancelamentos. [Decisões de estoque e custos](estoque-e-custos/02-DECISOES-PENDENTES.md#d-p1-10--modo-exclusivo-de-controle-e-fotografia-da-ficha)
2. **Calcular custo, lucro e margem.** Usar o custo gravado para novas vendas. Definir o tratamento das vendas antigas com o usuário. Se houver estimativa com custo atual, identificá-la na interface. Custo ausente é desconhecido. Exibir a cobertura em percentual das vendas e o valor sem custo, com proposta de atalho para os produtos pendentes. Lucro bruto é vendas de produtos menos seus custos. Margem bruta é lucro bruto dividido pelas vendas. Lucro líquido depende de despesas, impostos e demais gastos.
3. **Ampliar a API.** Agregar os períodos em consultas limitadas por estabelecimento. Definir denominadores, período anterior, fuso, tratamento de dias sem vendas e granularidade por hora, dia ou mês. Validar a diferença entre recebimentos e vendas e reaproveitar as definições existentes.
4. **Implementar o painel aprovado.** Substituir os dados fictícios por respostas da API e reaproveitar os componentes do painel. Validar gráficos, rankings, alertas, navegação e estados vazios em desktop e celular. O menu no protótipo contextualiza a tela. A revisão global da navegação é uma decisão separada.
5. **Conferir permissões e cálculos antes de publicar.** Coordenar com a frente Equipe. A proposta é restringir custo, lucro e margem ao proprietário e aos papéis autorizados no servidor. Validar plano, papel e isolamento entre estabelecimentos. Cobrir custo ausente, mudança de custo com histórico preservado, cancelamento, devolução, desconto, venda com variação e pagamento dividido. Rodar testes focados, suíte do projeto e conferência em desktop e celular.

## Etapa 1: registro histórico do custo

A migração `20261218130000_dashboard_custos_venda.sql` permite guardar uma fotografia em `pedidos.custos_venda`, alinhada à posição de cada item. A nova versão do servidor calcula a fotografia na inserção do pedido e o trigger copia o custo unitário e o total para `itens_venda`. A inclusão, remoção e fusão de comandas mantêm o custo da linha original. Nas vendas anteriores à ativação, o custo permanece desconhecido. A fotografia é privada e não aparece na resposta de pedidos.

- Custo ausente ou inválido deixa a linha incompleta. Variações somam os custos das opções pelas quantidades escolhidas e o custo cadastrado da base quando houver. Adicionais ainda não possuem cadastro próprio de custo, portanto sua seleção torna o custo da linha incompleto. A composição de um prato continua coberta pelo custo cadastrado do produto.
- Desconto e frete não alteram o custo dos produtos. A próxima etapa calcula a receita líquida e o lucro, exclui cancelamentos e rateia descontos conforme D-P1-13. Pagamento dividido também não altera o custo.
- A migração foi aplicada no banco descartável de teste. A versão anterior do servidor pode continuar inserindo pedidos sem fotografia até a atualização. Depois da ativação, alterações de itens precisam escrever a fotografia alinhada. Planejar a atualização e eventual rollback do servidor considerando esse contrato.

Validação em 17/12/2026: `npm run check` (306 arquivos), `npm run test:ci` (1.030 testes) e a bateria de integração de regressão (60 testes) passaram. Após o ajuste de ativação pelo servidor, os três testes focados de integração passaram na versão final. Conferidos o custo histórico, quantidade e variações, custo ausente, vendas antigas, frete e desconto, PDV recebido, inclusão e cancelamento de itens, fusão de mesas e isolamento. O teste local com fotografia desativada falhou conforme esperado e a alteração foi desfeita. RLS ativo em `pedidos` e `itens_venda`, sem acesso direto aos custos ou à função de fotografia pelos papéis públicos. A migração permanece no ambiente descartável.

## Etapa 2: cálculo de lucratividade

Etapa 2: cálculo privado de lucratividade. `pedidos.dashboardLucratividadeRaw` agrega os pedidos do estabelecimento num intervalo de instantes com início inclusivo e fim exclusivo. `dashboardCalc.montarLucratividade` transforma os agregados em indicadores. A API atual continua com o formato existente até a etapa 3, quando serão implementados os filtros e as permissões.

### Contrato do cálculo

- A receita líquida de produtos é o total do pedido menos a taxa de entrega, com os descontos já aplicados. Pedidos cancelados ficam fora. Recebimentos, pagamentos divididos e taxas de pagamento não alteram esses valores.
- O rateio usa o subtotal de cada item como peso e diferenças de arredondamentos acumulados em centavos. Isso garante que a soma das receitas rateadas feche exatamente com a receita do pedido. Quando a projeção tem subtotal total zero, a receita positiva que não pode ser rateada fica sem custo conhecido.
- Custo dos produtos vem de `itens_venda.custo_total`. Vendas com custo desconhecido têm valor nulo. A cobertura é a receita líquida das linhas com custo conhecido dividida pela receita líquida total, em percentual.
- O custo completo, lucro bruto e margem bruta do período só são informados quando todas as linhas têm custo conhecido e toda a receita pode ser conciliada. Nos demais casos, custo, lucro e margem da parcela conhecida são retornados separadamente. Uma linha gratuita sem custo pode deixar o resultado incompleto mesmo com cobertura de 100% da receita.
- Cortesia de produto com custo conhecido mantém o custo e gera prejuízo bruto. Com receita zero, a margem e a cobertura são indefinidas (`null`). Período sem vendas tem custo e lucro iguais a zero.

O proprietário e os papéis expressamente autorizados podem consultar os indicadores na API descrita na etapa 3.

Validação da etapa 2 em 17/12/2026: `npm run check` (307 arquivos), `npm run test:ci` (1.035 testes) e `npm run test:integracao -- dashboard-lucratividade dashboard-custos-venda` (6 testes) passaram. O teste de rateio reconciliou R$ 29,99 de receita líquida com R$ 20,00 de receita com custo e R$ 9,99 sem custo, cobertura de 66,69% e lucro bruto conhecido de R$ 12,50. A inversão intencional do cálculo de lucro em cópia temporária reprovou quatro testes, e o código correto permaneceu intacto. Também foram conferidos períodos vazios, cortesia, desconto, frete, cancelamento, venda anterior à janela, limite exclusivo e isolamento entre estabelecimentos.

## Etapa 3: API de indicadores

`GET /api/dashboard/indicadores` requer `dashboard.ver`. A rota anterior `GET /api/dashboard` mantém seu contrato. A consulta agrega no banco os pedidos do estabelecimento da sessão, sem carregar o histórico inteiro no navegador.

| Parâmetro | Valores |
| --- | --- |
| `periodo` | `hoje`, `ontem`, `7dias`, `30dias` (padrão), `mes`, `12meses`, `personalizado` |
| `desde`, `ate` | Datas `YYYY-MM-DD` inclusivas no período `personalizado`. Até 366 dias e sem datas futuras. |
| `ordenar` | `vendas`, `unidades`, `lucro`, `margem`. Lucro e margem exigem `dashboard.lucratividade`. Padrão: lucro para quem tem a permissão, vendas para os demais. |

A resposta contém `periodo`, `ordenar`, `podeVerLucratividade`, `atual`, `anterior` e `alertas`. Cada período contém `desde`, `ate`, `parcial`, `granularidade` e:

- `indicadores`: vendas líquidas de produtos, pedidos não cancelados, cancelamentos, ticket médio e taxa de cancelamento. Campos monetários em reais, percentuais de 0 a 100 quando aplicáveis.
- `serie`: faixas de duas horas em um dia (`hora`), por dia até 61 dias (`dia`) e por mês acima disso (`mes`). Cada ponto contém a chave local `faixa`, vendas e, quando permitido, lucratividade. Intervalos sem vendas são preenchidos com zero.
- `produtos`: até 10 produtos na ordem solicitada, com `itemId`, `descricao`, `unidades`, `vendas` e `imagem` (foto atual do catálogo ou `null`). Agrupa o mesmo ID mesmo quando o produto foi renomeado e usa o nome da venda mais recente. Quando há permissão, inclui `lucratividade` (contrato da etapa 2) em indicadores, produtos e série. Sem ela, a propriedade inteira é omitida e ordenar por lucro/margem é recusado.
- `canais`: nome, valor e percentual das vendas líquidas. Balcão, Mesas e WhatsApp / digital seguem a origem registrada; não há identificação confiável para separar WhatsApp do cardápio digital.
- `pagamentos`: nome, recebido, deduções, líquido e percentual dos recebimentos brutos. Inclui split e recebimentos de contas, deduz estornos e cancelamentos. Os recebimentos podem ocorrer em período diferente da venda. A rosca usa o recebido bruto como denominador e o detalhe informa as deduções e o líquido. Campo `null` quando o plano ou `caixa.ver` não permite a consulta.
- `horarios`: matriz de 7 dias (segunda a domingo) por 12 faixas de duas horas (0h a 22h), com quantidade de pedidos não cancelados.

O servidor usa o fuso `America/Sao_Paulo`. Os períodos comuns comparam a mesma quantidade de dias imediatamente anteriores. Os últimos 12 meses usam as mesmas datas do ano anterior, ajustando anos bissextos. Se o intervalo termina hoje, a consulta atual e a anterior se encerram na mesma hora local do respectivo último dia, com `parcial: true`. As duas séries têm chaves de data próprias.

`alertas` reflete a situação atual, independentemente do filtro: `pedidosAReceber` usa a mesma regra do caixa (pedidos sem recebimento, sem mesa e sem cancelamento), `pedidosAReceberDesde` informa o instante do pedido mais antigo a receber para abrir o filtro correto, `estoqueBaixo` conta saldos baixos ou esgotados e `contasVencidas` conta títulos em aberto vencidos. O rótulo da prancheta "aguardam confirmação" virou "Pedidos a receber", pois o produto não registra confirmação. Os alertas respeitam o plano e as permissões dos módulos; valores indisponíveis são `null`. Contas a Receber com histórico continuam consultáveis após downgrade.

### Permissão e validação

`dashboard.lucratividade` é editável pelo Admin na tabela de papéis. O catálogo padrão a concede apenas ao Admin, e o dono da loja com Equipe desligada continua com acesso total. Os demais papéis ganham acesso somente por autorização explícita. O servidor consulta as permissões atuais e nunca retorna indicadores privados a quem apenas possui `dashboard.ver`. A rota usa limitação por IP e empresa e respostas privadas sem cache.

Validação em 17/12/2026: `npm run check` (308 arquivos), `npm run test:ci` (1.040 testes) e integração focada com dashboard e porteiros da Equipe (17/17) passaram. Validado o comparativo, a reconciliação dos totais, os rankings após renomear produtos, o mapa de horários, os recebimentos divididos e estornos, os alertas, o plano, isolamento, filtros inválidos e a concessão/revogação na sessão existente. Retirar a guarda de lucratividade em cópia descartável fez o teste de privacidade falhar, conforme esperado. A tabela de papéis foi conferida com respostas simuladas em [desktop](../design/canvas/dashboard-nymbus/permissao-1440.png) e [celular](../design/canvas/dashboard-nymbus/permissao-390.png), e a autorização real foi testada via API no banco descartável.

## Etapa 4: painel integrado

`public/admin.html`, `public/dashboard.js` e `public/dashboard.css` compõem o painel aprovado e reaproveitam a sessão, o menu e os tokens do painel. Os indicadores, filtros, comparação, gráfico em linhas/barras/tabela, ranking de produtos, canais/recebimentos, horários e alertas são alimentados pela API. A opção de comparar controla as séries do gráfico, os indicadores continuam mostrando a variação. As respostas concorrentes ficam protegidas por uma geração de requisição, para que a resposta atrasada não sobrescreva a seleção atual. A troca de pessoa limpa os dados da tela. O ranking utiliza a foto real do catálogo, com ícone quando ausente. Os detalhes dos produtos se expandem no celular. O mapa de horários cobre as 24 horas e permite rolagem horizontal dentro do painel no celular. O aplicativo mantém a navegação existente.

### Relatório de testes em 18/12/2026

- Funcionalidade: 5 testes unitários de interface adicionados; consulta de API, filtro personalizado, custo nulo, variação e escala do gráfico. A alteração proposital que convertia custo desconhecido em zero reprovou o teste correspondente em cópia temporária. A suíte correta passou com 1.045 testes. `npm run check`: 310 arquivos. Integração de dashboard e custos: 10/10 no Supabase descartável.
- Usabilidade A+B: realizado no painel real, com login e PIN de empresa descartável, em 1440, 390 e 320 px. Percurso principal: abrir dashboard, escolher período, comparar, alternar gráfico e tabela, consultar pontos com teclado (setas e Esc), alternar séries, ordenar produtos, abrir detalhes no celular, alternar canais/recebimentos, consultar horários até 22h e abrir alertas de pedidos, estoque e contas vencidas. O período inválido mostra erro junto ao formulário. O estado vazio sugere outro intervalo. Sob conexão simulada com atraso e resposta 503, a tela mostra carregamento, preserva a última escolha e permite tentar novamente. Supervisor sem permissão de lucratividade vê apenas vendas e não pode ordenar por lucro ou margem.
- Ajustes encontrados e corrigidos: cabeçalho de produtos herdava caixa alta/contraste menor da tabela global; a animação genérica podia atrasar o aparecimento do conteúdo; os filtros no celular não preenchiam a largura disponível. Intensidade do mapa de horários limitada para contraste mínimo do texto de 4,5:1. Testes de rolagem em 320/390 px passaram, inclusive a tabela de valores. Não há problema crítico ou alto pendente observado nos fluxos. O truncamento do nome do restaurante no cabeçalho móvel já está registrado na frente Usabilidade do `PROGRESSO.md`.
- Capturas com dados sintéticos gravados no ambiente descartável: [1440 px](../design/canvas/dashboard-nymbus/implementado-1440.png), [390 px](../design/canvas/dashboard-nymbus/implementado-390.png), [320 px](../design/canvas/dashboard-nymbus/implementado-320.png), [custo incompleto](../design/canvas/dashboard-nymbus/implementado-custo-incompleto.png) e [sem acesso à lucratividade](../design/canvas/dashboard-nymbus/implementado-sem-permissao.png). A empresa temporária criada para o teste visual foi removida.

## Plano de publicação

Etapas 1 a 4 concluídas localmente. Commit e deploy autorizados em 18/12/2026. Seguir [DEPLOY.md](../DEPLOY.md) e o [checklist de rollout e rollback de estoque e custos](estoque-e-custos/03-CHECKLIST-ROLLOUT-E-ROLLBACK.md).

1. Preparar uma versão isolada dos arquivos do dashboard sobre a versão de produção confirmada, preservando as mudanças de Equipe e Caixa. Excluir arquivos locais alheios à feature, incluindo `pdv.yaml`. Conferir o commit de origem e a situação do PR #34. Rodar `npm run check`, `npm run test:ci` e a suíte integral de integração no banco descartável. Commit e push dependem de autorização.
2. Ativação gradual implementada por `DASHBOARD_LUCRATIVIDADE_TENANTS`: vazio retorna o painel anterior, lista de slugs libera os indicadores e `*` libera todas as empresas. O gate usa o slug autenticado no servidor; mantém o registro de custos e as permissões. A mesma imagem permite contingência com a configuração vazia, preservando todos os caminhos de escrita. O painel de homologação local libera a feature. O navegador conferiu o painel anterior, a troca de estado e a limpeza dos dados com respostas sintéticas em 1440 e 390 px; a autorização por empresa é coberta no teste de integração.
3. Conferir saúde da produção, vendas, caixa, filas de impressão e bot; identificar a versão e imagem ativa no Fly e registrar a imagem de contingência testada. Confirmar backup recente e restauração ensaiada, retenção, RPO/RTO aceitos e janela de publicação. Conferir por dry-run que apenas `20261218130000_dashboard_custos_venda.sql` está pendente. Qualquer divergência interrompe a publicação para revisão.
4. Aplicar a migration aditiva antes de publicar o servidor. Conferir seu registro, colunas, função de fotografia de custos, constraint, trigger, RLS e ausência de grants diretos de `anon`/`authenticated`. Confirmar que a versão anterior continua saudável com o schema novo. As vendas antigas permanecem com custo desconhecido; não haverá backfill.
5. Publicar a imagem identificada da versão aprovada pelo procedimento manual do Fly, inicialmente com o painel novo restrito à empresa de teste. Conferir uma máquina ativa em `gru`, `/health` 200, ausência de erros novos no boot e rotas autenticadas. Validar primeiro com a conta de teste em produção, usando apenas operações de teste autorizadas: pedido com custo conhecido e desconto, quantidade/cancelamento, venda com custo desconhecido, recebimento dividido, filtros e comparação, acesso Admin e Supervisor sem lucratividade, isolamento entre empresas, desktop e celular. Conferir vendas/caixa/PDV/mesas e a impressão sem interferir na operação de clientes reais.
6. Observar erros, latência, locks e totais. Liberar para as demais empresas por lotes somente após os resultados esperados e registrar versão, horário, validações e marco no CHANGELOG. Qualquer 5xx novo, divergência financeira, acesso indevido ou operação degradada interrompe a ampliação.

### Recuperação

Antes de gravar novos custos, a versão anterior pode voltar com a migration aditiva aplicada. Depois que um pedido recebe `custos_venda`, uma edição pela versão antiga pode falhar na constraint de alinhamento ou alterar itens sem preservar seus custos. Por isso, após o início da fotografia, desativar o painel novo pelo gate e, se necessário, publicar a versão de contingência testada que preserva as escritas de custo. Não remover colunas nem apagar fotografias; corrigir o schema para frente se necessário. Restaurar backup só em incidente de perda/corrupção, com impacto e autorização específicos.

## Publicação piloto em 18/12/2026

- Commit de implementação `115fabf` na `feature/equipe`, push concluído com pre-push verde; CI do GitHub `50275229970` concluído com sucesso. Check de 310 arquivos, 1.045 testes unitários e 326 testes de integração contra o banco descartável (suite completa, 71 arquivos).
- Backup diário de 17/12 confirmado (workflow `50069153069`, 13:55 UTC). RPO/RTO e restauração de referência estão nas [decisões de estoque e custos](estoque-e-custos/02-DECISOES-PENDENTES.md#recuperação). A versão anterior era v193, imagem `deployment-01MA3CSVR4QY01N77QWCJC4ZN9`, saudável antes e após a migration.
- Dry-run retornou apenas `20261218130000_dashboard_custos_venda.sql`; migration aplicada e registrada. Conferidas as três colunas, constraint de alinhamento, RLS de `pedidos` e `itens_venda` e ausência de acesso direto `SELECT` para anon/authenticated. Execução de `fotografar_custos_venda` negada aos dois papéis. Havia zero fotografias após a aplicação e antes da publicação, conforme esperado para o histórico sem backfill.
- Imagem construída a partir do commit isolado, digest `sha256:96cb11dda1d9af50d434ce55bdad91fefc36b4ef2af6b5487af0095e7f33ceaf`. Release v194 concluída às 10:37 UTC; uma máquina em `gru`, health 200, cardápios públicos das três lojas e novos arquivos 200, indicadores sem autenticação 401. Nenhum erro crítico novo nas linhas recentes de boot. Configuração inicial libera `nymbus-teste`, e demais empresas continuam com o painel anterior. Após a primeira venda fotografada, manter a v194 e desativar somente a interface pelo controle de ativação em caso de problema visual, ou corrigir o código mantendo as escritas de custo.
- Release v195 concluída às 10:59 UTC, com a mesma imagem e liberação ampliada para `sabor-d-casa` e `nymbus-teste` após o dono informar que ainda via o painel anterior em `sabor-d-casa`. Uma máquina em `gru`, health 200, três cardápios e `dashboard.js` 200, sem erro crítico novo no boot. `malvadega` continua com o painel anterior durante a liberação gradual.
- Release v196 concluída às 11:01 UTC, com a mesma imagem e liberação geral expressamente solicitada pelo dono. `DASHBOARD_LUCRATIVIDADE_TENANTS=*` confirmado na máquina ativa; health, três cardápios e assets 200, indicadores sem login 401 e nenhum erro crítico nas linhas recentes do boot. A configuração libera o painel a todas as empresas, respeitando as permissões de acesso existentes.

## Ponto de retomada

Publicação geral concluída na v196. Falta conferir os cenários financeiros e a tela autenticada em desktop/celular com a conta de teste. O navegador foi aberto no login; a sessão ainda não estava autenticada durante a conferência pública. Nenhuma operação de venda real foi criada para esses testes de produção.

Quando a implementação avançar, revisar `PROGRESSO.md`, `ROADMAP.md`, os documentos de estoque e custos, o modelo de dados, o guia visual e a documentação de equipe conforme o escopo efetivo.
