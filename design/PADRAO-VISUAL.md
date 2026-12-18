# Padrão visual da Nymbus Pedidos

Decisão de 15/12/2026, complementada em 18/12/2026. A [página inicial V2](canvas/inicio-nymbus-v2/index.html) e o [login com hambúrguer](canvas/login-nymbus/index.html) definem a identidade visual para **toda interface nova e toda repaginação**. O [dashboard aprovado](canvas/dashboard-nymbus/index.html), publicado na v196, é também a referência de como adaptar essa identidade às telas de gestão. Vale para qualquer pessoa, agente ou ferramenta, inclusive em uma alteração de seção, modal, tabela, formulário ou botão.

As telas existentes serão revistas por partes. A aprovação da direção visual vale para o projeto inteiro. A aprovação para implementar vale para a prancheta e os estados apresentados naquela etapa. A próxima tela será escolhida pelo dono do produto.

## Antes de desenhar

1. Abra as referências abaixo. Compare a hierarquia, os espaços e o peso das ações no desktop e no celular. A V1 da página inicial e os estudos antigos são históricos.
2. Leia o [contexto da tela](UI.md), a documentação do módulo e os estilos em uso. Verifique no produto quais dados, permissões, planos, atalhos e ações existem. Identifique o caminho que a pessoa mais usa e o que não pode perder.
3. Registre a tarefa principal em uma frase e os critérios de aceite. Exemplo para o balcão: o operador localiza um lanche, altera a quantidade, confere o total e recebe sem perder o carrinho.

| Referência | Desktop | Celular | O que observar |
| --- | --- | --- | --- |
| Página inicial V2 | [Ver composição](canvas/inicio-nymbus-v2/desktop.png) | [Ver empilhamento](canvas/inicio-nymbus-v2/celular.png) | Benefício concreto, produto em uso, uma ação principal e uma demonstração que responde ao toque. |
| Login | [Ver composição](canvas/login-nymbus/implementado-1440.png) | [Ver formulário](canvas/login-nymbus/implementado-390.png) | A cena de marca dá lugar ao formulário quando o espaço diminui. Rótulos e recuperação continuam acessíveis. |
| Dashboard de lucratividade | [Ver painel implementado](canvas/dashboard-nymbus/implementado-1440.png) | [Ver painel empilhado](canvas/dashboard-nymbus/implementado-390.png) | Hierarquia de números, filtros próximos aos resultados, comparação, gráficos, tabelas e alertas. Preserve o menu do painel, os controles reais e a leitura em [320 px](canvas/dashboard-nymbus/implementado-320.png). |

## O que identifica a Nymbus

- **Cor.** Fundo escuro `--bg-primary` (#0F1117), superfície `--bg-surface` (#1A1D27) e texto `--text-primary` (#F0F2FA). Ação principal em roxo sólido `--accent` (#6344BC) com texto branco. Para texto roxo sobre fundo escuro use `--accent-fg` (#A589EA). Ciano `--secondary` (#73D2E6) em detalhes. Reserve cores semânticas para os estados correspondentes. Evite gradientes, brilho difuso e efeitos de vidro.
- **Tipografia.** Plus Jakarta Sans. Nos títulos públicos, o peso 800 e o sublinhado desenhado destacam poucas palavras. No painel, preserve a escala de leitura e os algarismos tabulares para comparar valores. Use a fonte monoespaçada da comanda onde a leitura térmica exige alinhamento.
- **Composição.** Um título que orienta, uma ação principal por contexto e uma ordem clara de leitura. Separe grupos com espaço, alinhamento e divisores. Use uma superfície elevada quando ela explica o agrupamento. Evite grades de cartões iguais, cartões aninhados e etiquetas que repetem o título.
- **Marca e imagem.** Garfo e faca com o nome Nymbus Pedidos. Fotografia de comida com prioridade para lanchonetes em cenas de marca. Disco roxo, traços em ciano e comanda são recursos opcionais de composição. Nas telas de trabalho, o espaço pertence aos dados e controles. Use ícones SVG da biblioteca do projeto, com rótulo acessível e sem emoji.
- **Texto.** Português do Brasil, curto e específico. Prefira “Abrir mesa”, “Receber R$ 42,90” e “Salvar alterações” quando descrevem a ação real. Evite slogans em formulários, números inventados, promessas sem suporte, travessão como conector e mensagens de erro sem saída.
- **Movimento.** Na apresentação, uma entrada breve pode conectar foto e pedido. Na operação, anime apenas a resposta à ação, como confirmar um item adicionado. Não atrase o próximo toque nem desloque controles. Respeite `prefers-reduced-motion` e mantenha o conteúdo legível sem animação.

## Como adaptar a cada contexto

| Contexto | Prioridade de desenho | Evitar |
| --- | --- | --- |
| Site e acesso | Mostrar o benefício ou levar ao formulário. Na primeira dobra, deixar evidente o próximo passo. | Repetir a mesma promessa em vários selos. |
| Cadastro, recuperação e checkout | Rótulos visíveis, etapa atual, valores e condições antes da confirmação. Manter os dados se houver erro. | Ocultar exigência de cartão ou colocar ilustração à frente do formulário no celular. |
| Pedidos, balcão, mesas e caixa | Busca, itens, valores e ação frequente ao alcance. Preservar foco, atalhos, carrinho e contexto de mesa. | Foto decorativa no espaço do total, ações concorrentes ou animação que bloqueia a venda. |
| Gestão, relatórios, estoque e administração | Títulos precisos, filtros próximos dos resultados, números alinhados e ações destrutivas distintas. | Indicadores vazios, gráficos sem pergunta concreta ou ações importantes só no hover. |
| Cardápio do estabelecimento | Manter marca, catálogo e fotos do restaurante. Priorizar escolha, adicionais, sacola e total. | Substituir a identidade do restaurante pela Nymbus ou exibir produtos fictícios. |
| Impressão e utilitários | Na interface, seguir a hierarquia e o vocabulário do produto. No papel, preservar largura, contraste e legibilidade da impressora. | Aplicar fundos escuros ou efeitos de tela ao cupom térmico. |

Consulte [DESIGN.md](../DESIGN.md) e os [tokens e componentes](../docs/arquitetura/design-system.md). Use os valores reais de cor, tamanho, raio, espaçamento e controle do contexto. O painel usa [style.css](../public/style.css), o site e o login usam [site-base.css](../public/site-base.css) e o cardápio usa [cardapio.css](../public/cardapio.css). Reaproveite o que já existe. Não importe os estilos inteiros da página inicial no painel. Em caso de conflito visual com uma referência antiga, siga este guia e a decisão mais recente aprovada para a tela. Preserve as regras de negócio, segurança e acessibilidade.

## Ciclo por tela

1. **Delimitar.** Mostrar o que será revisado, por quê, o fluxo atual e como conferir o resultado. Preservar o que já funciona. Separar pedidos de mudança funcional da revisão visual.
2. **Prototipar.** Usar Claude Design quando disponível. Como alternativa, criar HTML estático navegável em `design/canvas/<tela>/` com os tokens reais. Usar exemplos fictícios coerentes, sem credenciais, gravações ou cobranças. Mostrar desktop e celular e incluir os estados aplicáveis de carregamento, vazio, conteúdo, erro e sucesso.
3. **Aguardar aprovação explícita.** Apresentar a prancheta e deixar o usuário experimentar. Ajustar o desenho até a aprovação. Só então alterar a interface do produto. Correções operacionais ou visuais pontuais, ajustes triviais de texto ou cor e mudanças estruturais sem decisão visual seguem as exceções do projeto.
4. **Implementar em uma etapa pequena.** Seguir a composição aprovada com os componentes do produto. Preservar permissões, dados, cálculos e comportamento. Remover controles de simulação. Se surgir uma decisão visual relevante fora do aprovado, mostrar o ajuste antes de implementá-lo.
5. **Conferir e registrar.** Testar o percurso real, comparar capturas com a prancheta e registrar resultado, ressalvas e próxima etapa no [PROGRESSO.md](../PROGRESSO.md). Atualizar [UI.md](UI.md) e o guia do módulo conforme o que foi entregue. Registrar no [CHANGELOG.md](../CHANGELOG.md) as mudanças observáveis. A aprovação de uma tela não autoriza publicar ou alterar a próxima.

## Critérios de aceite

- [ ] No primeiro olhar, a pessoa identifica em que tela está, o que precisa conferir e como prosseguir.
- [ ] O fluxo principal funciona com teclado e toque. Há foco visível, ordem de tabulação lógica, fechamento por Esc quando aplicável e retorno ao ponto de origem.
- [ ] Texto normal tem contraste mínimo de 4,5:1. Estados não dependem só da cor. Há rótulos, mensagens úteis e saída para falhas.
- [ ] Testar conteúdo curto e longo, listas vazias e cheias, conexão lenta, falha e repetição rápida da ação sem duplicar operações.
- [ ] Conferir desktop e celular. Usar 1440, 390 e 320 px como referências e incluir as larguras críticas do módulo. Nenhum controle essencial fica cortado ou escondido pelo teclado.
- [ ] Rodar os testes do módulo e a suíte do projeto. Registrar o que foi simulado e o que foi testado com integração. Não usar dados de clientes em pranchetas ou capturas.

## Para ferramentas sem leitura automática das regras

Use esta instrução de início de tarefa:

> Leia `AGENTS.md`, `CLAUDE.md`, `PROGRESSO.md` e `design/PADRAO-VISUAL.md`. Confira a branch atual e abra as referências da página inicial V2, do login e do dashboard implementado. Consulte a documentação e os estilos reais do módulo. Trabalhe uma tela por vez. Apresente o plano, mostre o protótipo em desktop e celular e aguarde minha aprovação explícita antes de implementar. Valide a interface com o painel descartável, registre as evidências e aguarde autorização para publicar.
