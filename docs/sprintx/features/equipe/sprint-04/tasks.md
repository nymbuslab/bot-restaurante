---
expx_schema: 1
expx_tool: sprintx
kind: tasks
trabalho_id: equipe
sprint_id: sprint-04
atualizado_em: 2026-12-17
tasks:
  - id: T-04.01
    titulo: Validar quem autoriza
    fase: F-04.1
    status: concluida
    objetivo: "Conferir o PIN e a permissao de quem autoriza, contando tentativas como no identificar"
    arquivos:
      cria: [test/integracao/equipe-autorizar.test.js]
      altera: [src/equipe.js, src/auditoria-operacional.js]
    teste_integracao: "autorizar com usuario e PIN de um Supervisor no banco de teste devolve { id, nome } para caixa.sangria e erra a tentativa contando no bloqueio"
    teste_funcional: "autorizar com PIN certo de quem nao tem a permissao devolve 403 'Essa pessoa nao pode autorizar.'"
    criterio_aceite: "autorizadoPorId, itemIndice, clienteId e usuarioAlvoId entram na whitelist CAMPOS e o detalhe nao tem PIN"
    depende_de: []
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.02
    titulo: Porteiro com autorizacao na rota
    fase: F-04.1
    status: concluida
    objetivo: "Criar exigePermissaoOuAutorizacao, que aceita a permissao propria ou o campo autorizacao: { usuarioId, pin } do corpo JSON"
    arquivos:
      cria: [test/integracao/equipe-porteiro-autorizacao.test.js]
      altera: [src/servidor.js]
    teste_integracao: "Atendente em POST /api/pedidos/:id/cancelar sem autorizacao recebe 403 { codigo: 'autorizacao_necessaria', permissao: 'pedidos.cancelar' } e com o PIN do Supervisor no corpo passa"
    teste_funcional: Com Equipe desligada a rota passa sem autorizacao como hoje
    criterio_aceite: "req.autorizador fica { id, nome } so quando a autorizacao foi usada, e a 31a tentativa de autorizar do mesmo Fly-Client-IP em 15 minutos devolve 429 pelo limitador(15, 30) (D-36)"
    depende_de: [T-04.01]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.03
    titulo: Cancelar pedido e item com rastro
    fase: F-04.2
    status: concluida
    objetivo: "Gravar quem cancelou e quem autorizou em pedidos e mesas, na mesma transacao"
    arquivos:
      cria: [test/integracao/equipe-cancelar.test.js]
      altera: [src/servidor.js, src/pedidos.js, src/mesas-db.js, src/caixa.js]
    teste_integracao: Cancelamento de pedido por Atendente autorizado por Supervisor grava cancelado_por_nome Ana e cancelamento_autorizado_por_nome Bruno no banco de teste
    teste_funcional: "Se a gravacao do rastro falha, forcada no teste, o pedido continua sem cancelar"
    criterio_aceite: "Cancelar pedido, item de pedido, mesa e item de mesa tem um caso cada passando"
    depende_de: [T-04.02]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.04
    titulo: Estornos do caixa e do Receber
    fase: F-04.2
    status: concluida
    objetivo: Pedir autorizacao no estorno do caixa e no estorno de baixa do Contas a Receber (D-06)
    arquivos:
      cria: [test/integracao/equipe-estornos.test.js]
      altera: [src/servidor.js, src/caixa.js, src/contas-receber.js]
    teste_integracao: Estorno no caixa por quem nao tem caixa.estornar sem autorizacao devolve 403 e com autorizacao grava o movimento com ator e autorizador
    teste_funcional: "Estorno de baixa do Receber por Atendente sem autorizacao devolve 403 autorizacao_necessaria, com autorizacao do Supervisor passa, e por quem tem receber.estornar passa direto"
    criterio_aceite: "Os dois estornos gravam o autorizador na mesma transacao do movimento, e o estorno da baixa grava ator_nome, autorizado_por_id e autorizado_por_nome no evento estorno de receber_eventos (D-41)"
    depende_de: [T-04.03]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.05
    titulo: Sangria com autorizacao e ator nos movimentos
    fase: F-04.2
    status: concluida
    objetivo: "Pedir autorizacao so na sangria e gravar o ator em todo movimento do caixa (D-05, D-17)"
    arquivos:
      cria: [test/integracao/equipe-sangria.test.js]
      altera: [src/servidor.js, src/caixa.js]
    teste_integracao: Sangria de quem nao tem caixa.sangria sem autorizacao devolve 403 e com autorizacao grava caixa_movimentos com ator_nome e autorizado_por_nome
    teste_funcional: Suprimento de quem nao tem caixa.sangria devolve 403 sem oferecer autorizacao e suprimento de quem tem grava o ator
    criterio_aceite: Todo movimento criado com Equipe ligada tem ator_id preenchido
    depende_de: [T-04.12]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.06
    titulo: Desconto acima do limite do papel
    fase: F-04.2
    status: concluida
    objetivo: "Recusar no servidor desconto acima do percentual do papel sem autorizacao de quem cobre o valor (D-08, D-21)"
    arquivos:
      cria: [test/integracao/equipe-desconto.test.js]
      altera: [src/servidor.js, src/pdv.js]
    teste_integracao: Venda no PDV por Atendente com 8 por cento de desconto sem autorizacao devolve 403 e autorizada por Supervisor grava o pedido com autorizador
    teste_funcional: "Desconto em valor convertido para percentual do subtotal: R$ 6,00 em R$ 100,00 e 6 por cento e passa para quem tem limite 20"
    criterio_aceite: "Supervisor com 20 por cento autoriza ate 20 e recebe 403 'Essa pessoa nao pode autorizar.' acima disso"
    depende_de: [T-04.05]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.07
    titulo: A Prazo vencido e acima do limite
    fase: F-04.2
    status: concluida
    objetivo: "Trocar o atalho de ser dono pela permissao receber.liberar_credito ou autorizacao, e bloquear conta vencida (D-09, D-21)"
    arquivos:
      cria: [test/integracao/equipe-a-prazo.test.js]
      altera: [src/servidor.js, src/contas-receber.js]
    teste_integracao: Venda A Prazo de cliente com titulo vencido ha 31 dias por Atendente devolve 403 autorizacao_necessaria e autorizada pelo Supervisor grava o titulo
    teste_funcional: "Com Equipe desligada, o dono confirma acima do limite como hoje e a conta vencida nao bloqueia"
    criterio_aceite: "Venda acima do limite por Atendente autorizada pelo Supervisor grava o titulo e credito_liberado na auditoria, e cliente com ao_estourar bloquear continua devolvendo 409 mesmo com autorizacao"
    depende_de: [T-04.06]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.08
    titulo: Quem fez em pedido venda e comanda
    fase: F-04.3
    status: concluida
    objetivo: "Gravar criado_por em pedido do PDV, comanda e mesa e devolver nos detalhes"
    arquivos:
      cria: [test/integracao/equipe-criado-por.test.js]
      altera: [src/servidor.js, src/pedidos.js, src/mesas-db.js]
    teste_integracao: "Venda no PDV por Ana com Equipe ligada grava criado_por_nome Ana e GET /api/pedidos/:id devolve criadoPor"
    teste_funcional: Pedido do cardapio web segue com criado_por null
    criterio_aceite: "Os campos novos aparecem em GET /api/pedidos/:id e no detalhe da comanda"
    depende_de: [T-04.07]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.09
    titulo: Caixa aberto e fechado por quem
    fase: F-04.3
    status: concluida
    objetivo: "Gravar quem abriu e quem fechou o caixa, usando o nome da pessoa como operador com Equipe ligada"
    arquivos:
      cria: [test/integracao/equipe-caixa-operador.test.js]
      altera: [src/servidor.js, src/caixa.js]
    teste_integracao: "Abrir o caixa por Ana e fechar por Bruno no banco de teste grava aberto_por_nome Ana, operador Ana e fechado_por_nome Bruno"
    teste_funcional: Com Equipe desligada o operador continua sendo o texto digitado na abertura
    criterio_aceite: "GET /api/caixa/:id devolve abertoPor e fechadoPor"
    depende_de: [T-04.08]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.10
    titulo: Total por operador no fechamento
    fase: F-04.3
    status: concluida
    objetivo: Somar recebimentos e movimentos por operador no fechamento e no relatorio impresso
    arquivos:
      cria: [test/caixa-por-operador.test.js, test/integracao/equipe-fechamento-operador.test.js]
      altera: [src/caixa.js, public/relatorio-caixa.js]
    teste_integracao: "Fechamento com recebimentos de Ana R$ 50,00 e Bruno R$ 30,00 no banco de teste devolve porOperador com os dois totais"
    teste_funcional: "relatorio-caixa.js com porOperador [{ nome: 'Ana', total: 50 }] imprime a linha 'Ana 50,00'"
    criterio_aceite: "Com Equipe desligada porOperador e [] e o relatorio nao imprime a secao"
    depende_de: [T-04.09]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.11
    titulo: Equipe desligada igual a hoje
    fase: F-04.3
    status: concluida
    objetivo: "Provar que, com a Equipe desligada, cancelar, estornar, sangria, desconto e A Prazo funcionam sem modal nem 428"
    arquivos:
      cria: [test/integracao/equipe-desligada.test.js]
      altera: []
    teste_integracao: "Com Equipe desligada, o dono cancela, estorna, faz sangria, da 50 por cento de desconto e vende A Prazo acima do limite no banco de teste sem 403 nem 428"
    teste_funcional: As colunas de ator dos registros criados com Equipe desligada ficam null
    criterio_aceite: "Os cinco casos passam sem nenhum cookie da Equipe e, forcando de proposito equipeLigada true no teste, o caso de cancelar falha com 428"
    depende_de: [T-04.10]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-04.12
    titulo: Editar e cancelar titulo com autorizacao
    fase: F-04.2
    status: concluida
    objetivo: "Pedir autorizacao em editar e cancelar titulo do Contas a Receber e gravar quem autorizou no evento (D-32, D-41)"
    arquivos:
      cria: [test/integracao/equipe-titulos-autorizacao.test.js]
      altera: [src/servidor.js, src/contas-receber.js]
    teste_integracao: "PATCH /api/receber/titulos/:id por Atendente com a autorizacao do Supervisor grava o evento ajuste com autorizado_por_nome Bruno no banco de teste"
    teste_funcional: "POST /api/receber/titulos/:id/cancelar por Atendente sem autorizacao devolve 403 autorizacao_necessaria e por quem tem receber.estornar passa direto"
    criterio_aceite: "As duas rotas usam exigePermissaoOuAutorizacao com receber.estornar e, com Equipe desligada, seguem passando como hoje"
    depende_de: [T-04.04]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
---

# Tasks — Sprint 04

> Um bloco por task, com todos os campos do contrato. Na execução (F6), a linha `status` é atualizada em cada transição; ao concluir, acrescente data e resultado da suíte.

---

```yaml
id: T-04.01
titulo: Validar quem autoriza
objetivo: "Conferir o PIN e a permissao de quem autoriza, contando tentativas como no identificar"
arquivos:
  cria: [test/integracao/equipe-autorizar.test.js]
  altera: [src/equipe.js, src/auditoria-operacional.js]
teste_integracao: "autorizar com usuario e PIN de um Supervisor no banco de teste devolve { id, nome } para caixa.sangria e erra a tentativa contando no bloqueio"
teste_funcional: "autorizar com PIN certo de quem nao tem a permissao devolve 403 'Essa pessoa nao pode autorizar.'"
criterio_aceite: "autorizadoPorId, itemIndice, clienteId e usuarioAlvoId entram na whitelist CAMPOS e o detalhe nao tem PIN"
depende_de: []
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-autorizar 3 + identificar 8 passed + unit 23 passed, 0 failed · real: 0,6 h
```

---

```yaml
id: T-04.02
titulo: Porteiro com autorizacao na rota
objetivo: "Criar exigePermissaoOuAutorizacao, que aceita a permissao propria ou o campo autorizacao: { usuarioId, pin } do corpo JSON"
arquivos:
  cria: [test/integracao/equipe-porteiro-autorizacao.test.js]
  altera: [src/servidor.js]
teste_integracao: "Atendente em POST /api/pedidos/:id/cancelar sem autorizacao recebe 403 { codigo: 'autorizacao_necessaria', permissao: 'pedidos.cancelar' } e com o PIN do Supervisor no corpo passa"
teste_funcional: Com Equipe desligada a rota passa sem autorizacao como hoje
criterio_aceite: "req.autorizador fica { id, nome } so quando a autorizacao foi usada, e a 31a tentativa de autorizar do mesmo Fly-Client-IP em 15 minutos devolve 429 pelo limitador(15, 30) (D-36)"
depende_de: [T-04.01]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-porteiro-autorizacao 3 passed + npm test 939 passed, 0 failed · real: 0,8 h
```

---

```yaml
id: T-04.03
titulo: Cancelar pedido e item com rastro
objetivo: "Gravar quem cancelou e quem autorizou em pedidos e mesas, na mesma transacao"
arquivos:
  cria: [test/integracao/equipe-cancelar.test.js]
  altera: [src/servidor.js, src/pedidos.js, src/mesas-db.js, src/caixa.js]
teste_integracao: Cancelamento de pedido por Atendente autorizado por Supervisor grava cancelado_por_nome Ana e cancelamento_autorizado_por_nome Bruno no banco de teste
teste_funcional: "Se a gravacao do rastro falha, forcada no teste, o pedido continua sem cancelar"
criterio_aceite: "Cancelar pedido, item de pedido, mesa e item de mesa tem um caso cada passando"
depende_de: [T-04.02]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-cancelar 6 + porteiro-aut/mesas/pedidos-comanda/caixa 53 passed + npm test 939, 0 failed · real: 1,2 h
```

---

```yaml
id: T-04.04
titulo: Estornos do caixa e do Receber
objetivo: Pedir autorizacao no estorno do caixa e no estorno de baixa do Contas a Receber (D-06)
arquivos:
  cria: [test/integracao/equipe-estornos.test.js]
  altera: [src/servidor.js, src/caixa.js, src/contas-receber.js]
teste_integracao: Estorno no caixa por quem nao tem caixa.estornar sem autorizacao devolve 403 e com autorizacao grava o movimento com ator e autorizador
teste_funcional: "Estorno de baixa do Receber por Atendente sem autorizacao devolve 403 autorizacao_necessaria, com autorizacao do Supervisor passa, e por quem tem receber.estornar passa direto"
criterio_aceite: "Os dois estornos gravam o autorizador na mesma transacao do movimento, e o estorno da baixa grava ator_nome, autorizado_por_id e autorizado_por_nome no evento estorno de receber_eventos (D-41)"
depende_de: [T-04.03]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-estornos 2 + contas-receber/caixa/contas-vencidas 34 passed + permissoes-rotas 5, 0 failed · real: 0,9 h
```

---

```yaml
id: T-04.05
titulo: Sangria com autorizacao e ator nos movimentos
objetivo: "Pedir autorizacao so na sangria e gravar o ator em todo movimento do caixa (D-05, D-17)"
arquivos:
  cria: [test/integracao/equipe-sangria.test.js]
  altera: [src/servidor.js, src/caixa.js]
teste_integracao: Sangria de quem nao tem caixa.sangria sem autorizacao devolve 403 e com autorizacao grava caixa_movimentos com ator_nome e autorizado_por_nome
teste_funcional: Suprimento de quem nao tem caixa.sangria devolve 403 sem oferecer autorizacao e suprimento de quem tem grava o ator
criterio_aceite: Todo movimento criado com Equipe ligada tem ator_id preenchido
depende_de: [T-04.12]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-sangria 3 + caixa/mesas/pdv/contas-receber/equipe-/comandas 168 + npm test 939 + permissoes-rotas 5 · real: 1.5 h
```

---

```yaml
id: T-04.06
titulo: Desconto acima do limite do papel
objetivo: "Recusar no servidor desconto acima do percentual do papel sem autorizacao de quem cobre o valor (D-08, D-21)"
arquivos:
  cria: [test/integracao/equipe-desconto.test.js]
  altera: [src/servidor.js, src/pdv.js]
teste_integracao: Venda no PDV por Atendente com 8 por cento de desconto sem autorizacao devolve 403 e autorizada por Supervisor grava o pedido com autorizador
teste_funcional: "Desconto em valor convertido para percentual do subtotal: R$ 6,00 em R$ 100,00 e 6 por cento e passa para quem tem limite 20"
criterio_aceite: "Supervisor com 20 por cento autoriza ate 20 e recebe 403 'Essa pessoa nao pode autorizar.' acima disso"
depende_de: [T-04.05]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-desconto 4 + pdv/caixa/comandas/equipe-porteiro 63 + npm test 939 · real: 1 h
```

---

```yaml
id: T-04.07
titulo: A Prazo vencido e acima do limite
objetivo: "Trocar o atalho de ser dono pela permissao receber.liberar_credito ou autorizacao, e bloquear conta vencida (D-09, D-21)"
arquivos:
  cria: [test/integracao/equipe-a-prazo.test.js]
  altera: [src/servidor.js, src/contas-receber.js]
teste_integracao: Venda A Prazo de cliente com titulo vencido ha 31 dias por Atendente devolve 403 autorizacao_necessaria e autorizada pelo Supervisor grava o titulo
teste_funcional: "Com Equipe desligada, o dono confirma acima do limite como hoje e a conta vencida nao bloqueia"
criterio_aceite: "Venda acima do limite por Atendente autorizada pelo Supervisor grava o titulo e credito_liberado na auditoria, e cliente com ao_estourar bloquear continua devolvendo 409 mesmo com autorizacao"
depende_de: [T-04.06]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-a-prazo 4 + contas/pdv/caixa/mesas/pedidos/equipe- 96 + npm test 939 · real: 1.5 h
```

---

```yaml
id: T-04.08
titulo: Quem fez em pedido venda e comanda
objetivo: "Gravar criado_por em pedido do PDV, comanda e mesa e devolver nos detalhes"
arquivos:
  cria: [test/integracao/equipe-criado-por.test.js]
  altera: [src/servidor.js, src/pedidos.js, src/mesas-db.js]
teste_integracao: "Venda no PDV por Ana com Equipe ligada grava criado_por_nome Ana e GET /api/pedidos/:id devolve criadoPor"
teste_funcional: Pedido do cardapio web segue com criado_por null
criterio_aceite: "Os campos novos aparecem em GET /api/pedidos/:id e no detalhe da comanda"
depende_de: [T-04.07]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-criado-por 3 + subconjunto combinado 186/187 (equipe-schema falhou so em paralelo, passa isolado) + npm test 943 · real: 0.5 h
```

---

```yaml
id: T-04.09
titulo: Caixa aberto e fechado por quem
objetivo: "Gravar quem abriu e quem fechou o caixa, usando o nome da pessoa como operador com Equipe ligada"
arquivos:
  cria: [test/integracao/equipe-caixa-operador.test.js]
  altera: [src/servidor.js, src/caixa.js]
teste_integracao: "Abrir o caixa por Ana e fechar por Bruno no banco de teste grava aberto_por_nome Ana, operador Ana e fechado_por_nome Bruno"
teste_funcional: Com Equipe desligada o operador continua sendo o texto digitado na abertura
criterio_aceite: "GET /api/caixa/:id devolve abertoPor e fechadoPor"
depende_de: [T-04.08]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-caixa-operador 2 + subconjunto combinado + npm test 943 · real: 0.5 h
```

---

```yaml
id: T-04.10
titulo: Total por operador no fechamento
objetivo: Somar recebimentos e movimentos por operador no fechamento e no relatorio impresso
arquivos:
  cria: [test/caixa-por-operador.test.js, test/integracao/equipe-fechamento-operador.test.js]
  altera: [src/caixa.js, public/relatorio-caixa.js]
teste_integracao: "Fechamento com recebimentos de Ana R$ 50,00 e Bruno R$ 30,00 no banco de teste devolve porOperador com os dois totais"
teste_funcional: "relatorio-caixa.js com porOperador [{ nome: 'Ana', total: 50 }] imprime a linha 'Ana 50,00'"
criterio_aceite: "Com Equipe desligada porOperador e [] e o relatorio nao imprime a secao"
depende_de: [T-04.09]
paralelizavel: false
status: concluida # 2026-12-17 · suite: caixa-por-operador 4 + relatorio-caixa + equipe-fechamento-operador 2 + npm test 943 · real: 1 h
```

---

```yaml
id: T-04.11
titulo: Equipe desligada igual a hoje
objetivo: "Provar que, com a Equipe desligada, cancelar, estornar, sangria, desconto e A Prazo funcionam sem modal nem 428"
arquivos:
  cria: [test/integracao/equipe-desligada.test.js]
  altera: []
teste_integracao: "Com Equipe desligada, o dono cancela, estorna, faz sangria, da 50 por cento de desconto e vende A Prazo acima do limite no banco de teste sem 403 nem 428"
teste_funcional: As colunas de ator dos registros criados com Equipe desligada ficam null
criterio_aceite: "Os cinco casos passam sem nenhum cookie da Equipe e, forcando de proposito equipeLigada true no teste, o caso de cancelar falha com 428"
depende_de: [T-04.10]
paralelizavel: false
status: concluida # 2026-12-17 · suite: equipe-desligada 2 · real: 0.5 h
```

---

```yaml
id: T-04.12
titulo: Editar e cancelar titulo com autorizacao
objetivo: "Pedir autorizacao em editar e cancelar titulo do Contas a Receber e gravar quem autorizou no evento (D-32, D-41)"
arquivos:
  cria: [test/integracao/equipe-titulos-autorizacao.test.js]
  altera: [src/servidor.js, src/contas-receber.js]
teste_integracao: "PATCH /api/receber/titulos/:id por Atendente com a autorizacao do Supervisor grava o evento ajuste com autorizado_por_nome Bruno no banco de teste"
teste_funcional: "POST /api/receber/titulos/:id/cancelar por Atendente sem autorizacao devolve 403 autorizacao_necessaria e por quem tem receber.estornar passa direto"
criterio_aceite: "As duas rotas usam exigePermissaoOuAutorizacao com receber.estornar e, com Equipe desligada, seguem passando como hoje"
depende_de: [T-04.04]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-titulos-autorizacao 3 + contas-receber 10 passed + permissoes-rotas 5, 0 failed · real: 0,4 h
```
