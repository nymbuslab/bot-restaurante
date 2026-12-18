---
expx_schema: 1
expx_tool: sprintx
kind: tasks
trabalho_id: equipe
sprint_id: sprint-05
atualizado_em: 2026-12-17
tasks:
  - id: T-05.00
    titulo: Semente da homologacao e portao do prototipo
    fase: F-05.1
    status: concluida
    objetivo: "Conferir o APROVADO.md das pranchetas (D-34, D-43) e semear no banco de teste a empresa da conta PAINEL_LOJA_EMAIL no plano completo, com Equipe ligada, os 4 papeis padrao, Dora Admin, Bruno Supervisor, Ana Atendente, Gil Garcom e caixa aberto (D-42)"
    arquivos:
      cria: [scripts/semear-homologacao-equipe.js, test/semear-homologacao-equipe.test.js]
      altera: [.env.test.example]
    teste_integracao: "node scripts/semear-homologacao-equipe.js contra o .env.test deixa a empresa no plano completo com os 4 papeis e os 4 usuarios, e rodar de novo nao duplica papel, pessoa nem caixa"
    teste_funcional: "Com DATABASE_URL igual ao do .env, o script aborta antes de qualquer escrita, e sem design/canvas/equipe/APROVADO.md listando os 5 identificadores de D-43 ele sai com erro"
    criterio_aceite: "O script le EQUIPE_PIN_ADMIN, EQUIPE_PIN_SUPERVISOR, EQUIPE_PIN_ATENDENTE e EQUIPE_PIN_GARCOM do .env.test e sai com erro se faltar um (os valores ja foram gerados no .env.test local em 2026-12-15, D-42), as 4 chaves constam vazias no .env.test.example, imprime so e-mail e slug, nunca senha nem PIN, e recusa o banco de producao"
    depende_de: []
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.01
    titulo: Modal de identificacao
    fase: F-05.1
    status: concluida
    objetivo: "Abrir o modal com o painel desfocado no 428 e reenviar a requisicao original depois de identificar (D-02, D-15, D-16)"
    arquivos:
      cria: [public/equipe-sessao.js, test/equipe-sessao.test.js]
      altera: [public/app.js, public/admin.html, public/style.css]
    teste_integracao: "No painel de homologacao com Equipe ligada, abrir Pedidos sem pessoa mostra o modal e, depois do PIN, a lista carrega sem recarregar a pagina"
    teste_funcional: "filtrarPessoas([{ nome: 'Ana' }, { nome: 'Bruno' }], 'an') devolve so Ana e mensagemIdentificacao({ bloqueado: true }) devolve o aviso de bloqueio"
    criterio_aceite: O carrinho do PDV montado antes do 428 continua igual depois de identificar
    depende_de: [T-05.00]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.02
    titulo: Rodape do menu e abas permitidas
    fase: F-05.1
    status: concluida
    objetivo: "Mostrar nome, papel e Trocar usuario no rodape e esconder as abas sem permissao, com a aba Clientes por clientes.ver ou receber.ver no lugar de podeClientes (D-32)"
    arquivos:
      cria: [test/equipe-menu.test.js]
      altera: [public/app.js, public/admin.html, public/style.css, public/equipe-sessao.js]
    teste_integracao: "No painel de homologacao, Garcom identificado ve so Pedidos, PDV e Mesas no menu e Trocar usuario abre o modal sem sair do e-mail"
    teste_funcional: "abasPermitidas(['pedidos.ver','pdv.operar','mesas.operar']) devolve ['pedidos','pdv','mesas'], e abasPermitidas(['clientes.ver']) e abasPermitidas(['receber.ver']) incluem 'clientes'"
    criterio_aceite: "Com Equipe desligada o rodape mostra so Ajuda e Sair como hoje, e a aba Clientes nao depende mais de configuracoes.editar"
    depende_de: [T-05.01]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.03
    titulo: Modal de autorizacao
    fase: F-05.1
    status: concluida
    objetivo: Abrir o modal no 403 autorizacao_necessaria e reenviar a acao com o PIN de quem autoriza
    arquivos:
      cria: [test/equipe-autorizacao-front.test.js]
      altera: [public/app.js, public/admin.html, public/style.css, public/equipe-sessao.js]
    teste_integracao: "No painel de homologacao, Atendente cancela pedido, o modal pede o PIN do Supervisor e o pedido aparece cancelado com 'autorizado por Bruno'"
    teste_funcional: "corpoComAutorizacao({ motivo: 'x' }, { usuarioId: 'u1', pin: '123456' }) devolve { motivo: 'x', autorizacao: { usuarioId: 'u1', pin: '123456' } }"
    criterio_aceite: "Esc fecha o modal sem enviar e, conferido por teste, o estado do modulo nao guarda o PIN depois do envio"
    depende_de: [T-05.02]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.04
    titulo: Ligar e desligar a Equipe na tela
    fase: F-05.2
    status: concluida
    objetivo: "Ligar a Equipe criando o PIN do Admin primeiro e desligar com confirmacao (D-02, D-12)"
    arquivos:
      cria: []
      altera: [public/equipe.js, public/admin.html, public/style.css, test/equipe.test.js]
    teste_integracao: "No painel de homologacao, ligar com nome e PIN pede identificacao na proxima acao e desligar volta ao painel sem modal"
    teste_funcional: "estadoLigar({ nome: 'Ana', pin: '12345' }) devolve o erro do PIN e com '123456' devolve pronto"
    criterio_aceite: "Depois de desligar e religar, a lista de funcionarios e a mesma"
    depende_de: [T-05.11]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.05
    titulo: Funcionarios ligados ao servidor
    fase: F-05.2
    status: concluida
    objetivo: "Trocar o estado em memoria pelas rotas de usuarios: criar, editar, ativar, desativar, excluir, desbloquear e redefinir PIN"
    arquivos:
      cria: []
      altera: [public/equipe.js, public/admin.html, public/style.css, test/equipe.test.js]
    teste_integracao: "No painel de homologacao, funcionario criado continua na lista depois de recarregar e o desativado some do modal de identificacao"
    teste_funcional: "acaoRemover({ temHistorico: true }) devolve 'desativar' e { temHistorico: false } devolve 'excluir'"
    criterio_aceite: "Nenhum dado da tela vive so na memoria: recarregar mostra o mesmo estado do servidor"
    depende_de: [T-05.04]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.06
    titulo: Papeis e permissoes na tela
    fase: F-05.2
    status: concluida
    objetivo: "Editar as permissoes de cada papel na tabela tela por acao, o desconto maximo e criar papel novo"
    arquivos:
      cria: [public/equipe-papeis.js, test/equipe-papeis-front.test.js]
      altera: [public/admin.html, public/style.css, public/equipe.js]
    teste_integracao: "No painel de homologacao, tirar Caixa ver do Atendente e salvar faz o Atendente identificado deixar de ver a aba Caixa"
    teste_funcional: linhasDaTabela(catalogo) agrupa as 26 permissoes editaveis por tela e nao mostra as 4 exclusivas do Admin
    criterio_aceite: O papel Admin aparece sem caixas editaveis
    depende_de: [T-05.05]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.07
    titulo: Cartao Aparelhos em breve
    fase: F-05.2
    status: concluida
    objetivo: "Deixar o cartao do app do garcom com selo Em breve, sem aparelho de exemplo e com botoes travados"
    arquivos:
      cria: []
      altera: [public/equipe.js, public/admin.html, test/equipe.test.js]
    teste_integracao: "No painel de homologacao, o cartao Aparelhos mostra o selo e os botoes ficam disabled"
    teste_funcional: "novoEstado() devolve aparelhos []"
    criterio_aceite: Nenhum aparelho de exemplo aparece
    depende_de: [T-05.06]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.08
    titulo: Esqueci meu PIN no modal
    fase: F-05.2
    status: concluida
    objetivo: Oferecer no modal de identificacao o link que redefine o PIN do Admin com a senha do e-mail
    arquivos:
      cria: []
      altera: [public/equipe-sessao.js, public/admin.html, public/app.js, test/equipe-sessao.test.js]
    teste_integracao: "No painel de homologacao, a senha certa do dono redefine o PIN do Admin e o novo PIN identifica"
    teste_funcional: "validarRecuperacao({ senha: '', pin: '123456' }) devolve o erro de senha"
    criterio_aceite: Senha errada mostra erro e mantem o PIN antigo
    depende_de: [T-05.07]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.09
    titulo: Dias de conta vencida no Receber
    fase: F-05.2
    status: concluida
    objetivo: "Permitir ao dono configurar quantos dias de atraso tornam a conta vencida, validado no servidor (D-09, D-21, D-30)"
    arquivos:
      cria: [test/contas-vencidas-front.test.js, test/integracao/contas-vencidas-config.test.js]
      altera: [public/contas-receber.js, public/admin.html, src/validacao.js]
    teste_integracao: "PUT /api/config com diasVencida 45 no banco de teste grava 45 e mantem iguais as outras chaves da config, e com 0 devolve 400"
    teste_funcional: "validarConfig com contasReceber.diasVencida 366 devolve erro e com 45 aceita, e valorDiasVencida('45') na tela devolve 45"
    criterio_aceite: O servidor recusa fora de 1 a 365 e nenhuma outra chave da config muda ao salvar
    depende_de: [T-05.08]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.10
    titulo: Rastro visivel nos registros
    fase: F-05.2
    status: concluida
    objetivo: "Mostrar quem fez e quem autorizou no pedido, na comanda e o total por operador no fechamento do caixa"
    arquivos:
      cria: [test/equipe-rastro-front.test.js]
      altera: [public/app.js, public/style.css]
    teste_integracao: "No painel de homologacao, o pedido cancelado mostra 'Cancelado por Ana as 21:14, autorizado por Bruno' e o fechamento mostra o total por operador"
    teste_funcional: "textoRastro({ canceladoPor: 'Ana', em: '2026-12-11T00:14:00Z', autorizadoPor: 'Bruno' }) devolve 'Cancelado por Ana as 21:14, autorizado por Bruno'"
    criterio_aceite: "textoRastro formata a hora no fuso America/Sao_Paulo independente do fuso da maquina, e com Equipe desligada nenhum texto de rastro aparece"
    depende_de: [T-05.09]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-05.11
    titulo: Botoes sensiveis seguem a permissao
    fase: F-05.1
    status: concluida
    objetivo: "Mostrar os botoes das acoes sensiveis a quem tem a permissao ou pode pedir autorizacao, no Receber e na comanda (D-26, D-44)"
    arquivos:
      cria: [test/equipe-botoes-sensiveis.test.js, test/integracao/equipe-comanda-permissoes.test.js]
      altera: [public/contas-receber.js, public/app.js, src/servidor.js]
    teste_integracao: "Com Equipe ligada, GET /api/comandas/:id para Atendente identificado devolve permissoes.cancelar true e, com Equipe desligada, segue atorPode(req, 'pedidos.cancelar') no banco de teste"
    teste_funcional: "botoesReceber({ permissoes: ['receber.ver'], equipeLigada: true }) mostra Estornar, Editar conta e Cancelar conta, e com equipeLigada false sem receber.estornar esconde os tres"
    criterio_aceite: "Nenhum podeClientes sobra em public/contas-receber.js, Editar cliente segue clientes.editar, e no painel de homologacao Bruno Supervisor ve a aba Clientes e o botao Estornar"
    depende_de: [T-05.03]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
---

# Tasks — Sprint 05

> Um bloco por task, com todos os campos do contrato. Na execução (F6), a linha `status` é atualizada em cada transição; ao concluir, acrescente data e resultado da suíte.

---

```yaml
id: T-05.00
titulo: Semente da homologacao e portao do prototipo
objetivo: "Conferir o APROVADO.md das pranchetas (D-34, D-43) e semear no banco de teste a empresa da conta PAINEL_LOJA_EMAIL no plano completo, com Equipe ligada, os 4 papeis padrao, Dora Admin, Bruno Supervisor, Ana Atendente, Gil Garcom e caixa aberto (D-42)"
arquivos:
  cria: [scripts/semear-homologacao-equipe.js, test/semear-homologacao-equipe.test.js]
  altera: [.env.test.example]
teste_integracao: "node scripts/semear-homologacao-equipe.js contra o .env.test deixa a empresa no plano completo com os 4 papeis e os 4 usuarios, e rodar de novo nao duplica papel, pessoa nem caixa"
teste_funcional: "Com DATABASE_URL igual ao do .env, o script aborta antes de qualquer escrita, e sem design/canvas/equipe/APROVADO.md listando os 5 identificadores de D-43 ele sai com erro"
criterio_aceite: "O script le EQUIPE_PIN_ADMIN, EQUIPE_PIN_SUPERVISOR, EQUIPE_PIN_ATENDENTE e EQUIPE_PIN_GARCOM do .env.test e sai com erro se faltar um (os valores ja foram gerados no .env.test local em 2026-12-15, D-42), as 4 chaves constam vazias no .env.test.example, imprime so e-mail e slug, nunca senha nem PIN, e recusa o banco de producao"
depende_de: []
paralelizavel: false
status: concluida # 2026-12-17 · suite: semear-homologacao-equipe 7 + painel-dev passed, 0 failed + semente 2x no banco de teste: 4 papeis, 4 pessoas, 1 caixa · real: 0,8 h
```

---

```yaml
id: T-05.01
titulo: Modal de identificacao
objetivo: "Abrir o modal com o painel desfocado no 428 e reenviar a requisicao original depois de identificar (D-02, D-15, D-16)"
arquivos:
  cria: [public/equipe-sessao.js, test/equipe-sessao.test.js]
  altera: [public/app.js, public/admin.html, public/style.css]
teste_integracao: "No painel de homologacao com Equipe ligada, abrir Pedidos sem pessoa mostra o modal e, depois do PIN, a lista carrega sem recarregar a pagina"
teste_funcional: "filtrarPessoas([{ nome: 'Ana' }, { nome: 'Bruno' }], 'an') devolve so Ana e mensagemIdentificacao({ bloqueado: true }) devolve o aviso de bloqueio"
criterio_aceite: O carrinho do PDV montado antes do 428 continua igual depois de identificar
depende_de: [T-05.00]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-sessao 9 passed, 0 failed + homologacao 3002: modal no 428, filtro, PIN errado conta 1 tentativa, carrinho do PDV preservado sem recarregar · real: 1,5 h
```

---

```yaml
id: T-05.02
titulo: Rodape do menu e abas permitidas
objetivo: "Mostrar nome, papel e Trocar usuario no rodape e esconder as abas sem permissao, com a aba Clientes por clientes.ver ou receber.ver no lugar de podeClientes (D-32)"
arquivos:
  cria: [test/equipe-menu.test.js]
  altera: [public/app.js, public/admin.html, public/style.css, public/equipe-sessao.js]
teste_integracao: "No painel de homologacao, Garcom identificado ve so Pedidos, PDV e Mesas no menu e Trocar usuario abre o modal sem sair do e-mail"
teste_funcional: "abasPermitidas(['pedidos.ver','pdv.operar','mesas.operar']) devolve ['pedidos','pdv','mesas'], e abasPermitidas(['clientes.ver']) e abasPermitidas(['receber.ver']) incluem 'clientes'"
criterio_aceite: "Com Equipe desligada o rodape mostra so Ajuda e Sair como hoje, e a aba Clientes nao depende mais de configuracoes.editar"
depende_de: [T-05.01]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-menu 7 + permissoes-rotas 5 passed, 0 failed + homologacao: Gil ve Pedidos, PDV e Mesas; Trocar usuario sem sair do e-mail · real: 1 h
```

---

```yaml
id: T-05.03
titulo: Modal de autorizacao
objetivo: Abrir o modal no 403 autorizacao_necessaria e reenviar a acao com o PIN de quem autoriza
arquivos:
  cria: [test/equipe-autorizacao-front.test.js]
  altera: [public/app.js, public/admin.html, public/style.css, public/equipe-sessao.js]
teste_integracao: "No painel de homologacao, Atendente cancela pedido, o modal pede o PIN do Supervisor e o pedido aparece cancelado com 'autorizado por Bruno'"
teste_funcional: "corpoComAutorizacao({ motivo: 'x' }, { usuarioId: 'u1', pin: '123456' }) devolve { motivo: 'x', autorizacao: { usuarioId: 'u1', pin: '123456' } }"
criterio_aceite: "Esc fecha o modal sem enviar e, conferido por teste, o estado do modulo nao guarda o PIN depois do envio"
depende_de: [T-05.02]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-autorizacao-front 7 passed, 0 failed + homologacao: Ana cancela comanda, PIN do Bruno, Esc nao envia · real: 1,2 h
```

---

```yaml
id: T-05.04
titulo: Ligar e desligar a Equipe na tela
objetivo: "Ligar a Equipe criando o PIN do Admin primeiro e desligar com confirmacao (D-02, D-12)"
arquivos:
  cria: []
  altera: [public/equipe.js, public/admin.html, public/style.css, test/equipe.test.js]
teste_integracao: "No painel de homologacao, ligar com nome e PIN pede identificacao na proxima acao e desligar volta ao painel sem modal"
teste_funcional: "estadoLigar({ nome: 'Ana', pin: '12345' }) devolve o erro do PIN e com '123456' devolve pronto"
criterio_aceite: "Depois de desligar e religar, a lista de funcionarios e a mesma"
depende_de: [T-05.11]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade equipe.test 14/0; navegador 3002 headed: desligar volta sem modal, religar sem pedir nome e PIN mantém 4 pessoas e pede identificação · real: 1,1
```

---

```yaml
id: T-05.05
titulo: Funcionarios ligados ao servidor
objetivo: "Trocar o estado em memoria pelas rotas de usuarios: criar, editar, ativar, desativar, excluir, desbloquear e redefinir PIN"
arquivos:
  cria: []
  altera: [public/equipe.js, public/admin.html, public/style.css, test/equipe.test.js]
teste_integracao: "No painel de homologacao, funcionario criado continua na lista depois de recarregar e o desativado some do modal de identificacao"
teste_funcional: "acaoRemover({ temHistorico: true }) devolve 'desativar' e { temHistorico: false } devolve 'excluir'"
criterio_aceite: "Nenhum dado da tela vive so na memoria: recarregar mostra o mesmo estado do servidor"
depende_de: [T-05.04]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade 14/0; navegador 3002: pessoa criada continua após recarregar, desativada some do modal de identificação, reativar e excluir pelo servidor; único Admin ativo sem botão de remover · real: 1,4
```

---

```yaml
id: T-05.06
titulo: Papeis e permissoes na tela
objetivo: "Editar as permissoes de cada papel na tabela tela por acao, o desconto maximo e criar papel novo"
arquivos:
  cria: [public/equipe-papeis.js, test/equipe-papeis-front.test.js]
  altera: [public/admin.html, public/style.css, public/equipe.js]
teste_integracao: "No painel de homologacao, tirar Caixa ver do Atendente e salvar faz o Atendente identificado deixar de ver a aba Caixa"
teste_funcional: linhasDaTabela(catalogo) agrupa as 26 permissoes editaveis por tela e nao mostra as 4 exclusivas do Admin
criterio_aceite: O papel Admin aparece sem caixas editaveis
depende_de: [T-05.05]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade equipe-papeis-front 8/0; navegador 3002: tirar Caixa ver do Atendente e salvar tirou a aba Caixa de Ana identificada (restaurado depois); Admin sem caixas; papel novo, nome repetido, desconto 150 recusado, trocar de papel com alteração pede confirmação; 1440 e 390 · real: 1,6
```

---

```yaml
id: T-05.07
titulo: Cartao Aparelhos em breve
objetivo: "Deixar o cartao do app do garcom com selo Em breve, sem aparelho de exemplo e com botoes travados"
arquivos:
  cria: []
  altera: [public/equipe.js, public/admin.html, test/equipe.test.js]
teste_integracao: "No painel de homologacao, o cartao Aparelhos mostra o selo e os botoes ficam disabled"
teste_funcional: "novoEstado() devolve aparelhos []"
criterio_aceite: Nenhum aparelho de exemplo aparece
depende_de: [T-05.06]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade equipe.test 15/0; navegador 3002: selo Em breve visível, Conectar aparelho disabled, nenhum aparelho de exemplo · real: 0,4
```

---

```yaml
id: T-05.08
titulo: Esqueci meu PIN no modal
objetivo: Oferecer no modal de identificacao o link que redefine o PIN do Admin com a senha do e-mail
arquivos:
  cria: []
  altera: [public/equipe-sessao.js, public/admin.html, public/app.js, test/equipe-sessao.test.js]
teste_integracao: "No painel de homologacao, a senha certa do dono redefine o PIN do Admin e o novo PIN identifica"
teste_funcional: "validarRecuperacao({ senha: '', pin: '123456' }) devolve o erro de senha"
criterio_aceite: Senha errada mostra erro e mantem o PIN antigo
depende_de: [T-05.07]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade equipe-sessao 12/0; navegador 3002: senha errada mostra erro, limpa os campos, manda 1 pedido só e mantém o PIN antigo; senha certa salva o PIN novo e ele identifica; PIN da semente restaurado. Fora dos arquivos declarados: src/servidor.js (401 com codigo senha_incorreta, para o painel não renovar a sessão nem repetir a senha). Esc agora fecha a lista de nomes · real: 1,3
```

---

```yaml
id: T-05.09
titulo: Dias de conta vencida no Receber
objetivo: "Permitir ao dono configurar quantos dias de atraso tornam a conta vencida, validado no servidor (D-09, D-21, D-30)"
arquivos:
  cria: [test/contas-vencidas-front.test.js, test/integracao/contas-vencidas-config.test.js]
  altera: [public/contas-receber.js, public/admin.html, src/validacao.js]
teste_integracao: "PUT /api/config com diasVencida 45 no banco de teste grava 45 e mantem iguais as outras chaves da config, e com 0 devolve 400"
teste_funcional: "validarConfig com contasReceber.diasVencida 366 devolve erro e com 45 aceita, e valorDiasVencida('45') na tela devolve 45"
criterio_aceite: O servidor recusa fora de 1 a 365 e nenhuma outra chave da config muda ao salvar
depende_de: [T-05.08]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade contas-vencidas-front 3/0; integração contas-vencidas-config 1/0 (45 grava e o resto da config fica igual; 0 dá 400 sem gravar); navegador 3002: 400 recusado na tela, 45 salvo e mantido após recarregar, Esc fecha, 1440 e 390; regra voltou a 30. Pendente: o total Vencidas do Receber conta todo atraso, não a regra de N dias (rótulo da prancheta não aplicado) · real: 1,2
```

---

```yaml
id: T-05.10
titulo: Rastro visivel nos registros
objetivo: "Mostrar quem fez e quem autorizou no pedido, na comanda e o total por operador no fechamento do caixa"
arquivos:
  cria: [test/equipe-rastro-front.test.js]
  altera: [public/app.js, public/style.css]
teste_integracao: "No painel de homologacao, o pedido cancelado mostra 'Cancelado por Ana as 21:14, autorizado por Bruno' e o fechamento mostra o total por operador"
teste_funcional: "textoRastro({ canceladoPor: 'Ana', em: '2026-12-11T00:14:00Z', autorizadoPor: 'Bruno' }) devolve 'Cancelado por Ana as 21:14, autorizado por Bruno'"
criterio_aceite: "textoRastro formata a hora no fuso America/Sao_Paulo independente do fuso da maquina, e com Equipe desligada nenhum texto de rastro aparece"
depende_de: [T-05.09]
paralelizavel: false
status: concluida # 2026-12-17 · suite: unidade equipe-rastro-front 7/0; integração equipe-cancelar 6/0 e equipe-schema 4/0 (cancelado_em gravado e no GET /api/pedidos); navegador 3002: pedido cancelado mostra 'Cancelado por Ana às 03:20, autorizado por Bruno' (06:20 UTC), recebido mostra 'Lançado por Ana', fechamento mostra RECEBIDO POR PESSOA Ana R$ 3,00. Fora dos arquivos declarados: migração da Equipe (coluna cancelado_em, a migração ainda não está em produção), src/equipe-rastro.js, src/pedidos.js (mapRow exporta e mapeia), public/equipe-sessao.js (textoRastro e rastroDoPedido), test/integracao/ajuda/migracao-equipe.js, test/integracao/equipe-schema.test.js e equipe-cancelar.test.js. Texto usa 'às' com acento · real: 1,6
```

---

```yaml
id: T-05.11
titulo: Botoes sensiveis seguem a permissao
objetivo: "Mostrar os botoes das acoes sensiveis a quem tem a permissao ou pode pedir autorizacao, no Receber e na comanda (D-26, D-44)"
arquivos:
  cria: [test/equipe-botoes-sensiveis.test.js, test/integracao/equipe-comanda-permissoes.test.js]
  altera: [public/contas-receber.js, public/app.js, src/servidor.js]
teste_integracao: "Com Equipe ligada, GET /api/comandas/:id para Atendente identificado devolve permissoes.cancelar true e, com Equipe desligada, segue atorPode(req, 'pedidos.cancelar') no banco de teste"
teste_funcional: "botoesReceber({ permissoes: ['receber.ver'], equipeLigada: true }) mostra Estornar, Editar conta e Cancelar conta, e com equipeLigada false sem receber.estornar esconde os tres"
criterio_aceite: "Nenhum podeClientes sobra em public/contas-receber.js, Editar cliente segue clientes.editar, e no painel de homologacao Bruno Supervisor ve a aba Clientes e o botao Estornar"
depende_de: [T-05.03]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-botoes-sensiveis 4 + integracao equipe-comanda-permissoes 2 passed, 0 failed (mutacao: 1 failed como esperado) · real: 0,6 h
```
