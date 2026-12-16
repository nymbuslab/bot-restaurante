# Padrão das telas públicas da Nymbus Pedidos

Em 15/12/2026, a página inicial (Fly v188) e o login (v189) passaram a compartilhar identidade, fonte e cores. Use estas telas como referência ao desenhar as próximas páginas da Nymbus. Cadastro e checkout ainda têm os estilos anteriores. O painel mantém a densidade de operação e o cardápio em `/c/:slug` mantém a identidade do estabelecimento.

## Referências aprovadas

| Tela | Protótipo | Desktop | Celular | Implementação em `public/` |
| --- | --- | --- | --- | --- |
| Página inicial | [V2](../../design/canvas/inicio-nymbus-v2/index.html) | [1440 px](../../design/canvas/inicio-nymbus-v2/desktop.png) | [390 px](../../design/canvas/inicio-nymbus-v2/celular.png) | `index.html`, `landing.css`, `landing.js`, `footer.js` |
| Login | [Hambúrguer](../../design/canvas/login-nymbus/index.html) | [1440 px](../../design/canvas/login-nymbus/implementado-1440.png) | [390 px](../../design/canvas/login-nymbus/implementado-390.png) | `login.html`, `login.css`, `login.js` |

A primeira versão em `design/canvas/inicio-nymbus/` é histórica. Use a V2 para conferir a composição e o código publicado para conferir comportamento e condições comerciais. Os protótipos simulam ações e devem ser usados com dados fictícios.

## Identidade e composição

- Carregue [site-base.css](../../public/site-base.css) antes do CSS específico da tela. Ele reúne a fonte local e o subconjunto dos [tokens da plataforma](design-system.md) usado no site. Ao mudar um token compartilhado, confira a correspondência com `public/style.css` e revise as duas páginas. Não copie o CSS do painel para a página pública.
- Fundo `--bg-primary` (#0F1117), superfícies `--bg-surface` (#1A1D27), texto `--text-primary` (#F0F2FA). Use roxo `--accent` (#6344BC) com branco nas ações principais, `--accent-fg` (#A589EA) em texto destacado e ciano `--secondary` (#73D2E6) em detalhes. Cores sólidas, sem gradientes ou brilho de fundo.
- Use Plus Jakarta Sans local, pesos 400 a 800. Marca com garfo e faca, ícones SVG e botão principal de 52 px com raio de 10 px no formulário. Preserve o foco visível, rótulos persistentes e contraste de pelo menos 4,5:1 em texto normal.
- Priorize lanchonetes nas fotos principais. O hambúrguer e a comanda do Duplo da casa ligam as duas páginas. Use fotos de outros segmentos na demonstração. A comida traz cor à cena. O disco roxo, os traços em ciano e o sublinhado acompanham a fotografia sem cobrir preço, texto ou controles.
- Reutilize [os arquivos locais e as licenças](../../public/assets/inicio/). A comanda e a notificação são ilustrativas. Mantenha os valores coerentes com os itens. Animações curtas de entrada e de resposta a ações devem respeitar `prefers-reduced-motion`. O conteúdo deve permanecer legível sem animação.

## O que mostrar na página inicial

Abra com **Casa cheia. Pedidos em dia.** Mostre mesas, balcão, cardápio digital e caixa para bares, restaurantes e lanchonetes. O cliente pode abrir o cardápio pelo link ou QR Code. O WhatsApp oferece outra entrada, com envio do link e confirmação do pedido. Evite prometer acompanhamento de preparo ou entrega pelo sistema.

O visitante pode trocar o segmento, montar um pedido fictício e explorar exemplos de operação. Nenhuma simulação grava vendas, movimenta estoque ou aciona uma impressora. Explique a ausência de comissão no simulador e nas dúvidas. Compare a comissão estimada com a mensalidade do Completo e mostre também quando o plano custar mais.

Consulte nomes e valores em [planos.js](../../public/planos.js) e confira os [recursos de cada plano](../planos-e-frete.md). Criar a conta e ativar o teste são etapas distintas. **A ativação exige cartão. Os 7 dias de teste são gratuitos. A cobrança começa no 8º dia se não houver cancelamento.** Informe o cartão junto à chamada principal e detalhe a cobrança nos planos e nas dúvidas. Veja o [fluxo de assinatura](../assinatura-stripe.md).

## Login e adaptação ao celular

No desktop, deixe a cena de marca à esquerda e o formulário à direita. Até 860 px, retire a cena e priorize a entrada. Até 540 px, apresente o formulário diretamente no fundo e sublinhe a palavra “painel”. Na página inicial, até 780 px, empilhe a demonstração abaixo do texto.

Preserve “Voltar ao site”, “Criar conta”, exibição da senha, “Manter conectado” e “Esqueci minha senha”. Clique e Enter devem fazer um único envio. Mostre o erro junto ao campo, mantenha o foco acessível e reabilite o formulário após uma falha. A recuperação deve dar resposta genérica sobre a existência da conta. Os controles de simulação do protótipo ficam fora do produto.

## Revisão antes de publicar

1. Confira a arte com a prancheta aprovada. Teste a página inicial e o login juntos se alterar a base. Verifique 320, 390 e 1440 px, teclado, movimento reduzido e ausência de rolagem horizontal.
2. Teste navegação, links legais, preços, adicional por unidade, frete único e comparação de comissão. Confira a volta do login à página inicial.
3. Em ambiente de teste, confira sessão expirada, cadastro pendente, reaceite, acesso ao painel, falha de rede, limite de tentativas e recuperação. Use uma caixa de teste autorizada para verificar a entrega do e-mail.
4. Rode `npm run check` e `npm run test:ci`. Os testes focados ficam em `test/landing.test.js` e `test/login-tela.test.js`. Registre o que foi simulado e o que foi conferido no navegador.
