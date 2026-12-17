# Padrão das telas públicas da Nymbus Pedidos

Estas telas são as referências do [padrão visual de todo o produto](../../design/PADRAO-VISUAL.md). O guia geral explica como adaptar a identidade ao painel e organizar a aprovação por tela. Aqui ficam os detalhes da implementação pública.

Em 15/12/2026, a página inicial (Fly v188) e o login (v189) passaram a compartilhar identidade, fonte e cores. Use estas telas como referência ao desenhar as próximas páginas da Nymbus. Cadastro e checkout seguem a mesma identidade, com cenas de restaurante próprias. O painel mantém a densidade de operação e o cardápio em `/c/:slug` mantém a identidade do estabelecimento.

## Referências aprovadas

| Tela | Protótipo | Desktop | Celular | Implementação em `public/` |
| --- | --- | --- | --- | --- |
| Página inicial | [V2](../../design/canvas/inicio-nymbus-v2/index.html) | [1440 px](../../design/canvas/inicio-nymbus-v2/desktop.png) | [390 px](../../design/canvas/inicio-nymbus-v2/celular.png) | `index.html`, `landing.css`, `landing.js`, `footer.js` |
| Login | [Hambúrguer](../../design/canvas/login-nymbus/index.html) | [1440 px](../../design/canvas/login-nymbus/implementado-1440.png) | [390 px](../../design/canvas/login-nymbus/implementado-390.png) | `login.html`, `login.css`, `login.js` |
| Cadastro | [Fluxo aprovado](../../design/canvas/onboarding-nymbus/Onboarding-Nymbus.html) | [1440 px](../../design/canvas/onboarding-nymbus/validacao-1440-1.png) | [390 px](../../design/canvas/onboarding-nymbus/validacao-390-1.png) | `cadastro.html`, `cadastro.js`, `onboarding.css` |
| Plano e cartão | [Galeria](../../design/canvas/onboarding-nymbus/galeria.html) | [1440 px](../../design/canvas/onboarding-nymbus/validacao-1440-5.png) | [390 px](../../design/canvas/onboarding-nymbus/validacao-390-5.png) | `checkout.html`, `checkout.js`, `onboarding.css` |
| Termos e Privacidade | [Documentos](../../design/canvas/documentos-acesso/index.html) | [Termos](../../design/canvas/documentos-acesso/implementado-termos-1440.png) | [Privacidade](../../design/canvas/documentos-acesso/implementado-privacidade-390.png) | `termos.html`, `privacidade.html`, `documentos.css`, `documentos.js` |
| Redefinição de senha | [Senha](../../design/canvas/documentos-acesso/index.html#senha) | [1440 px](../../design/canvas/documentos-acesso/implementado-senha-1440.png) | [390 px](../../design/canvas/documentos-acesso/implementado-senha-390.png) | `redefinir-senha.html`, `redefinir-senha.js`, `documentos.css` |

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

## Cadastro e ativação

Reutilize a base do login e os controles de formulário. A foto circular de serviço à mesa, salão ou cozinha vem de `assets/onboarding/restaurante.webp`. Até 900 px, o formulário tem prioridade e os planos aparecem acima do cartão. Abaixo de 541 px, o formulário fica diretamente no fundo.

O login retoma a etapa salva. O cadastro pede o aceite dos documentos e salva dados, horários e entrega antes de abrir o checkout. Em caso de erro ao salvar, a etapa continua aberta. Mantenha os preços em `planos.js`, o cartão no Stripe e o plano selecionado fixo durante a confirmação. Só apresente o primeiro acesso depois da resposta de sucesso do servidor. O painel conserva os controles de assinatura e novo aceite.

Para repetir o percurso, rode `node scripts/test-onboarding.js` com Playwright disponível no Node e Chrome instalado. A opção `--capturas` atualiza as referências de desktop e celular. A sessão, o endereço, os dados do restaurante e o pagamento são simulados localmente. As capturas de checkout mostram um campo fictício no lugar do componente hospedado pela Stripe.

## Documentos e redefinição de senha

Os títulos numerados do texto jurídico alimentam o índice. Em telas de até 900 px, o índice vira um botão que acompanha a leitura. Dentro do cadastro, `?embed=1` mantém só o texto e o próprio diálogo oferece as ações. Preserve o carregamento de dados institucionais via `footer.js` e o vínculo entre o aceite e a versão vigente.

O pedido de link continua no login. A redefinição usa o link recebido por e-mail, com foto própria de lanche e formulário em destaque no celular. Teste o link ausente ou expirado, as senhas divergentes, o limite de tentativas, a falha de conexão e o retorno ao login após a confirmação do servidor.

Rode `node scripts/test-documentos-acesso.js` com Playwright disponível no Node e Chrome instalado. Use `--capturas` para atualizar as referências ou `--publicado` para conferir os arquivos do domínio. Ambos simulam as APIs e dispensam contas reais.

## Revisão antes de publicar

1. Confira a arte com a prancheta aprovada. Teste a página inicial e o login juntos se alterar a base. Verifique 320, 390 e 1440 px, teclado, movimento reduzido e ausência de rolagem horizontal.
2. Teste navegação, links legais, preços, adicional por unidade, frete único e comparação de comissão. Confira a volta do login à página inicial.
3. Em ambiente de teste, confira sessão expirada, cadastro pendente, reaceite, acesso ao painel, falha de rede, limite de tentativas e recuperação. Use uma caixa de teste autorizada para verificar a entrega do e-mail.
4. Rode `npm run check` e `npm run test:ci`. Os testes focados ficam em `test/landing.test.js` e `test/login-tela.test.js`. Registre o que foi simulado e o que foi conferido no navegador.
