---
expx_schema: 1
expx_tool: sprintx
kind: tasks
trabalho_id: equipe
sprint_id: sprint-02
atualizado_em: 2026-12-16
tasks:
  - id: T-02.01
    titulo: Catalogo de permissoes e papeis padrao
    fase: F-02.1
    status: concluida
    objetivo: "Publicar as 30 permissoes, as 4 exclusivas do Admin e o padrao dos 4 papeis da D-25"
    arquivos:
      cria: [public/equipe-permissoes.js, test/equipe-permissoes.test.js]
      altera: []
    teste_integracao: O modulo carregado por require no Node e por vm como no navegador expoe o mesmo catalogo de 30 permissoes
    teste_funcional: "normalizarPermissoes(['caixa.ver','equipe.gerenciar','xpto']) devolve ['caixa.ver']"
    criterio_aceite: "PADRAO dos 4 papeis bate celula a celula com a tabela de D-25, incluindo o desconto maximo de cada um"
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.02
    titulo: PIN de 6 digitos na logica da tela
    fase: F-02.1
    status: concluida
    objetivo: Trocar a regra do PIN de 4 a 6 numeros por exatamente 6
    arquivos:
      cria: []
      altera: [public/equipe.js, test/equipe.test.js]
    teste_integracao: test/equipe.test.js carrega public/equipe.js pelo vm como o admin.html e o formulario recusa PIN de 4 numeros
    teste_funcional: "validarFuncionario({ nome: 'Ana', pin: '12345' }) devolve 'O PIN tem 6 numeros.' e com '123456' devolve null"
    criterio_aceite: Nenhum caso de test/equipe.test.js aceita PIN com tamanho diferente de 6
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.03
    titulo: Regras de autorizacao na hora
    fase: F-02.1
    status: concluida
    objetivo: Decidir quando uma acao pede autorizacao e qual permissao a destrava
    arquivos:
      cria: [src/autorizacao.js, test/autorizacao.test.js]
      altera: []
    teste_integracao: src/autorizacao.js le o catalogo de public/equipe-permissoes.js pelo require e lanca ao receber permissao fora dele
    teste_funcional: "Para ator sem caixa.sangria, precisaAutorizacao('sangria', ator) devolve { precisa: true, permissao: 'caixa.sangria' } e para suprimento devolve { precisa: false, negado: true }"
    criterio_aceite: "Os casos de cancelar, estornar, sangria, desconto acima do limite, A Prazo vencido e acima do limite tem um teste cada e passam"
    depende_de: [T-02.01]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.04
    titulo: Regra do bloqueio de PIN
    fase: F-02.1
    status: concluida
    objetivo: Calcular tentativas e bloqueio de 5 minutos depois de 5 erros seguidos (D-01)
    arquivos:
      cria: [src/equipe-pin.js, test/equipe-pin.test.js, test/integracao/equipe-pin.test.js]
      altera: []
    teste_integracao: Cinco falhas seguidas aplicadas pela funcao a linha real de equipe_usuarios no banco de teste deixam bloqueado_ate entre 299 e 301 segundos a frente de now() do banco
    teste_funcional: "avaliarTentativa({ tentativas: 4, bloqueadoAte: null }, false, agora) devolve { tentativas: 5, bloqueadoAte: agora + 5 min } e um acerto devolve { tentativas: 0, bloqueadoAte: null }"
    criterio_aceite: "Na 5a falha o bloqueio vale 300 segundos; com bloqueio vigente, o acerto devolve bloqueado: true"
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.05
    titulo: Conta vencida no Contas a Receber
    fase: F-02.1
    status: concluida
    objetivo: "Responder se o cliente tem titulo vencido ha mais dias que o configurado (D-09, D-30)"
    arquivos:
      cria: [test/contas-vencidas.test.js, test/integracao/contas-vencidas.test.js]
      altera: [src/contas-receber.js]
    teste_integracao: "No banco de teste, titulo em aberto vencido ha 31 dias da true, ha exatamente 30 dias da false, titulo pago vencido ha 60 dias da false e o mesmo cliente_id consultado pela empresa B da false"
    teste_funcional: "diasContaVencida({}) devolve 30 e diasContaVencida({ contasReceber: { diasVencida: 45 } }) devolve 45"
    criterio_aceite: Os quatro casos de banco e os dois de config passam
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.06
    titulo: Papeis semear e listar
    fase: F-02.2
    status: concluida
    objetivo: Criar os 4 papeis padrao uma vez por empresa e lista-los
    arquivos:
      cria: [src/equipe.js, test/equipe-papeis.test.js, test/integracao/equipe-papeis.test.js]
      altera: []
    teste_integracao: "semearPapeis na empresa A cria 4 papeis e listarPapeis da empresa B devolve []"
    teste_funcional: "Com db trocado no teste, semearPapeis chamado duas vezes manda insert com on conflict do nothing e nao duplica"
    criterio_aceite: A empresa A fica com exatamente 4 papeis depois de duas chamadas
    depende_de: [T-02.01]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.07
    titulo: Papeis criar editar e excluir
    fase: F-02.2
    status: concluida
    objetivo: "Permitir ao Admin criar papel, editar permissoes e desconto e excluir papel sem usuario"
    arquivos:
      cria: [test/integracao/equipe-papeis-editar.test.js]
      altera: [src/equipe.js, test/equipe-papeis.test.js]
    teste_integracao: Editar papel da A com id de papel da B devolve 404 e excluir papel com usuario devolve 409 no banco de teste
    teste_funcional: "editarPapel com permissoes ['caixa.ver','equipe.gerenciar'] grava so ['caixa.ver'] e editar as permissoes do papel Admin devolve 400"
    criterio_aceite: "Os casos 404, 409 e 400 passam e o desconto aceita null ou numero de 0 a 100"
    depende_de: [T-02.06]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.08
    titulo: Usuarios criar e editar com PIN
    fase: F-02.2
    status: concluida
    objetivo: "Gravar usuario com PIN em hash bcrypt, PIN unico entre os ativos da loja e nome unico"
    arquivos:
      cria: [test/equipe-usuarios.test.js, test/integracao/equipe-usuarios.test.js]
      altera: [src/equipe.js]
    teste_integracao: Criar usuario na A com PIN de outro ativo da A devolve 409 e o mesmo PIN na B grava
    teste_funcional: "editarUsuario com pin '' mantem o pin_hash e com '654321' troca o hash"
    criterio_aceite: "Nome repetido sem distinguir maiuscula ('ana' contra 'Ana') devolve 409 e nenhum console.* capturado no teste contem o PIN"
    depende_de: [T-02.07]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.09
    titulo: Usuarios desativar excluir e Admin unico
    fase: F-02.2
    status: concluida
    objetivo: "Excluir so quem nao tem historico, desativar quem tem, e nunca deixar a loja sem Admin ativo (D-11)"
    arquivos:
      cria: [test/integracao/equipe-usuarios-remover.test.js]
      altera: [src/equipe.js, test/equipe-usuarios.test.js]
    teste_integracao: "No banco de teste, excluir usuario com historico devolve 409 em cada uma das cinco origens (pedidos, caixa_movimentos, caixas, auditoria_operacional e receber_eventos, que guarda as baixas do Receber) e desativar grava ativo = false"
    teste_funcional: "Desativar ou trocar de papel o unico Admin ativo devolve 409 com 'A loja precisa de um Admin ativo.'"
    criterio_aceite: Os casos de 409 passam e a exclusao sem historico apaga a linha
    depende_de: [T-02.08]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.10
    titulo: Identificar por PIN com bloqueio
    fase: F-02.2
    status: concluida
    objetivo: "Abrir a sessao da pessoa pelo PIN, com bloqueio e auditoria na mesma transacao (D-01, D-14)"
    arquivos:
      cria: [test/integracao/equipe-identificar.test.js]
      altera: [src/equipe.js, test/equipe-usuarios.test.js]
    teste_integracao: "Cinco PINs errados no banco de teste gravam bloqueado_ate e cinco pin_incorreto mais um pin_bloqueado em auditoria_operacional, e o sexto com PIN certo devolve bloqueado"
    teste_funcional: identificar com PIN certo devolve token de 43 caracteres e a linha de equipe_sessoes guarda so o SHA-256 e expira_em 12 horas depois de criada_em
    criterio_aceite: O token nunca aparece no banco e o detalhe da auditoria nao tem PIN
    depende_de: [T-02.09, T-02.04]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.11
    titulo: Resolver e encerrar a sessao da pessoa
    fase: F-02.2
    status: concluida
    objetivo: "Validar a sessao a cada uso, derrubando na hora quem foi desativado ou trocou de papel (D-03)"
    arquivos:
      cria: [test/integracao/equipe-sessao.test.js]
      altera: [src/equipe.js, test/equipe-usuarios.test.js]
    teste_integracao: "No banco de teste, sessao de usuario desativado depois de criada devolve null e sessao de usuario que trocou de papel devolve as permissoes do papel novo no resolverSessao seguinte"
    teste_funcional: "resolverSessao com expira_em no passado devolve null e com sessao valida devolve { usuario: { id, nome }, papel, permissoes, descontoMaxPct }"
    criterio_aceite: encerrarSessao grava encerrada_em e a sessao deixa de resolver
    depende_de: [T-02.10]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
  - id: T-02.12
    titulo: Ligar desligar e desbloquear
    fase: F-02.2
    status: concluida
    objetivo: "Ligar a Equipe criando o Admin com PIN so na primeira vez, religar sem criar Admin quando ja existe Admin ativo, encerrar sessoes vigentes, desligar guardando tudo e desbloquear usuario (D-02, D-12, D-35, D-40)"
    arquivos:
      cria: [test/integracao/equipe-ligar.test.js]
      altera: [src/equipe.js, test/equipe-usuarios.test.js]
    teste_integracao: "Ligar, desligar e ligar de novo a empresa A no banco de teste mantem os mesmos usuarios e papeis, alterna equipe_ligada e deixa encerrada_em preenchido em toda sessao criada antes de religar"
    teste_funcional: "Ao religar com Admin ativo, ligar sem nome e sem PIN passa e equipe_usuarios continua com um unico Admin, e na primeira vez ligar sem PIN de 6 digitos devolve 400"
    criterio_aceite: "Depois de religar, o Admin criado na primeira vez identifica com o mesmo PIN, e desbloquear zera tentativas_pin e bloqueado_ate"
    depende_de: [T-02.11]
    paralelizavel: false
    concluida_em: 2026-12-16
    suite: parcial
---

# Tasks — Sprint 02

> Um bloco por task, com todos os campos do contrato. Na execução (F6), a linha `status` é atualizada em cada transição; ao concluir, acrescente data e resultado da suíte.

---

```yaml
id: T-02.01
titulo: Catalogo de permissoes e papeis padrao
objetivo: "Publicar as 30 permissoes, as 4 exclusivas do Admin e o padrao dos 4 papeis da D-25"
arquivos:
  cria: [public/equipe-permissoes.js, test/equipe-permissoes.test.js]
  altera: []
teste_integracao: O modulo carregado por require no Node e por vm como no navegador expoe o mesmo catalogo de 30 permissoes
teste_funcional: "normalizarPermissoes(['caixa.ver','equipe.gerenciar','xpto']) devolve ['caixa.ver']"
criterio_aceite: "PADRAO dos 4 papeis bate celula a celula com a tabela de D-25, incluindo o desconto maximo de cada um"
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: equipe-permissoes 6 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-02.02
titulo: PIN de 6 digitos na logica da tela
objetivo: Trocar a regra do PIN de 4 a 6 numeros por exatamente 6
arquivos:
  cria: []
  altera: [public/equipe.js, test/equipe.test.js]
teste_integracao: test/equipe.test.js carrega public/equipe.js pelo vm como o admin.html e o formulario recusa PIN de 4 numeros
teste_funcional: "validarFuncionario({ nome: 'Ana', pin: '12345' }) devolve 'O PIN tem 6 numeros.' e com '123456' devolve null"
criterio_aceite: Nenhum caso de test/equipe.test.js aceita PIN com tamanho diferente de 6
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: equipe 11 passed, 0 failed · real: 0,3 h
```

---

```yaml
id: T-02.03
titulo: Regras de autorizacao na hora
objetivo: Decidir quando uma acao pede autorizacao e qual permissao a destrava
arquivos:
  cria: [src/autorizacao.js, test/autorizacao.test.js]
  altera: []
teste_integracao: src/autorizacao.js le o catalogo de public/equipe-permissoes.js pelo require e lanca ao receber permissao fora dele
teste_funcional: "Para ator sem caixa.sangria, precisaAutorizacao('sangria', ator) devolve { precisa: true, permissao: 'caixa.sangria' } e para suprimento devolve { precisa: false, negado: true }"
criterio_aceite: "Os casos de cancelar, estornar, sangria, desconto acima do limite, A Prazo vencido e acima do limite tem um teste cada e passam"
depende_de: [T-02.01]
paralelizavel: false
status: concluida # 2026-12-16 · suite: autorizacao 10 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-02.04
titulo: Regra do bloqueio de PIN
objetivo: Calcular tentativas e bloqueio de 5 minutos depois de 5 erros seguidos (D-01)
arquivos:
  cria: [src/equipe-pin.js, test/equipe-pin.test.js, test/integracao/equipe-pin.test.js]
  altera: []
teste_integracao: Cinco falhas seguidas aplicadas pela funcao a linha real de equipe_usuarios no banco de teste deixam bloqueado_ate entre 299 e 301 segundos a frente de now() do banco
teste_funcional: "avaliarTentativa({ tentativas: 4, bloqueadoAte: null }, false, agora) devolve { tentativas: 5, bloqueadoAte: agora + 5 min } e um acerto devolve { tentativas: 0, bloqueadoAte: null }"
criterio_aceite: "Na 5a falha o bloqueio vale 300 segundos; com bloqueio vigente, o acerto devolve bloqueado: true"
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: equipe-pin 5 passed + integracao equipe-pin 3 passed, 0 failed · real: 0,5 h
```

---

```yaml
id: T-02.05
titulo: Conta vencida no Contas a Receber
objetivo: "Responder se o cliente tem titulo vencido ha mais dias que o configurado (D-09, D-30)"
arquivos:
  cria: [test/contas-vencidas.test.js, test/integracao/contas-vencidas.test.js]
  altera: [src/contas-receber.js]
teste_integracao: "No banco de teste, titulo em aberto vencido ha 31 dias da true, ha exatamente 30 dias da false, titulo pago vencido ha 60 dias da false e o mesmo cliente_id consultado pela empresa B da false"
teste_funcional: "diasContaVencida({}) devolve 30 e diasContaVencida({ contasReceber: { diasVencida: 45 } }) devolve 45"
criterio_aceite: Os quatro casos de banco e os dois de config passam
depende_de: []
paralelizavel: true
status: concluida # 2026-12-16 · suite: contas-vencidas 2 passed + integracao contas-vencidas 5 passed, 0 failed · real: 0,6 h
```

---

```yaml
id: T-02.06
titulo: Papeis semear e listar
objetivo: Criar os 4 papeis padrao uma vez por empresa e lista-los
arquivos:
  cria: [src/equipe.js, test/equipe-papeis.test.js, test/integracao/equipe-papeis.test.js]
  altera: []
teste_integracao: "semearPapeis na empresa A cria 4 papeis e listarPapeis da empresa B devolve []"
teste_funcional: "Com db trocado no teste, semearPapeis chamado duas vezes manda insert com on conflict do nothing e nao duplica"
criterio_aceite: A empresa A fica com exatamente 4 papeis depois de duas chamadas
depende_de: [T-02.01]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-papeis 4 passed + integracao equipe-papeis 2 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-02.07
titulo: Papeis criar editar e excluir
objetivo: "Permitir ao Admin criar papel, editar permissoes e desconto e excluir papel sem usuario"
arquivos:
  cria: [test/integracao/equipe-papeis-editar.test.js]
  altera: [src/equipe.js, test/equipe-papeis.test.js]
teste_integracao: Editar papel da A com id de papel da B devolve 404 e excluir papel com usuario devolve 409 no banco de teste
teste_funcional: "editarPapel com permissoes ['caixa.ver','equipe.gerenciar'] grava so ['caixa.ver'] e editar as permissoes do papel Admin devolve 400"
criterio_aceite: "Os casos 404, 409 e 400 passam e o desconto aceita null ou numero de 0 a 100"
depende_de: [T-02.06]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-papeis 9 passed + integracao equipe-papeis* 6 passed, 0 failed · real: 0,6 h
```

---

```yaml
id: T-02.08
titulo: Usuarios criar e editar com PIN
objetivo: "Gravar usuario com PIN em hash bcrypt, PIN unico entre os ativos da loja e nome unico"
arquivos:
  cria: [test/equipe-usuarios.test.js, test/integracao/equipe-usuarios.test.js]
  altera: [src/equipe.js]
teste_integracao: Criar usuario na A com PIN de outro ativo da A devolve 409 e o mesmo PIN na B grava
teste_funcional: "editarUsuario com pin '' mantem o pin_hash e com '654321' troca o hash"
criterio_aceite: "Nome repetido sem distinguir maiuscula ('ana' contra 'Ana') devolve 409 e nenhum console.* capturado no teste contem o PIN"
depende_de: [T-02.07]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-usuarios 3 passed + integracao equipe-usuarios 4 passed, 0 failed · real: 0,7 h
```

---

```yaml
id: T-02.09
titulo: Usuarios desativar excluir e Admin unico
objetivo: "Excluir so quem nao tem historico, desativar quem tem, e nunca deixar a loja sem Admin ativo (D-11)"
arquivos:
  cria: [test/integracao/equipe-usuarios-remover.test.js]
  altera: [src/equipe.js, test/equipe-usuarios.test.js]
teste_integracao: "No banco de teste, excluir usuario com historico devolve 409 em cada uma das cinco origens (pedidos, caixa_movimentos, caixas, auditoria_operacional e receber_eventos, que guarda as baixas do Receber) e desativar grava ativo = false"
teste_funcional: "Desativar ou trocar de papel o unico Admin ativo devolve 409 com 'A loja precisa de um Admin ativo.'"
criterio_aceite: Os casos de 409 passam e a exclusao sem historico apaga a linha
depende_de: [T-02.08]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-usuarios 5 passed + integracao equipe-usuarios* 13 passed, 0 failed · real: 0,8 h
```

---

```yaml
id: T-02.10
titulo: Identificar por PIN com bloqueio
objetivo: "Abrir a sessao da pessoa pelo PIN, com bloqueio e auditoria na mesma transacao (D-01, D-14)"
arquivos:
  cria: [test/integracao/equipe-identificar.test.js]
  altera: [src/equipe.js, test/equipe-usuarios.test.js]
teste_integracao: "Cinco PINs errados no banco de teste gravam bloqueado_ate e cinco pin_incorreto mais um pin_bloqueado em auditoria_operacional, e o sexto com PIN certo devolve bloqueado"
teste_funcional: identificar com PIN certo devolve token de 43 caracteres e a linha de equipe_sessoes guarda so o SHA-256 e expira_em 12 horas depois de criada_em
criterio_aceite: O token nunca aparece no banco e o detalhe da auditoria nao tem PIN
depende_de: [T-02.09, T-02.04]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-usuarios 8 passed + integracao equipe-identificar 3 passed, 0 failed · real: 0,7 h
```

---

```yaml
id: T-02.11
titulo: Resolver e encerrar a sessao da pessoa
objetivo: "Validar a sessao a cada uso, derrubando na hora quem foi desativado ou trocou de papel (D-03)"
arquivos:
  cria: [test/integracao/equipe-sessao.test.js]
  altera: [src/equipe.js, test/equipe-usuarios.test.js]
teste_integracao: "No banco de teste, sessao de usuario desativado depois de criada devolve null e sessao de usuario que trocou de papel devolve as permissoes do papel novo no resolverSessao seguinte"
teste_funcional: "resolverSessao com expira_em no passado devolve null e com sessao valida devolve { usuario: { id, nome }, papel, permissoes, descontoMaxPct }"
criterio_aceite: encerrarSessao grava encerrada_em e a sessao deixa de resolver
depende_de: [T-02.10]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-usuarios 12 passed + integracao equipe-sessao 4 passed, 0 failed · real: 0,5 h
```

---

```yaml
id: T-02.12
titulo: Ligar desligar e desbloquear
objetivo: "Ligar a Equipe criando o Admin com PIN so na primeira vez, religar sem criar Admin quando ja existe Admin ativo, encerrar sessoes vigentes, desligar guardando tudo e desbloquear usuario (D-02, D-12, D-35, D-40)"
arquivos:
  cria: [test/integracao/equipe-ligar.test.js]
  altera: [src/equipe.js, test/equipe-usuarios.test.js]
teste_integracao: "Ligar, desligar e ligar de novo a empresa A no banco de teste mantem os mesmos usuarios e papeis, alterna equipe_ligada e deixa encerrada_em preenchido em toda sessao criada antes de religar"
teste_funcional: "Ao religar com Admin ativo, ligar sem nome e sem PIN passa e equipe_usuarios continua com um unico Admin, e na primeira vez ligar sem PIN de 6 digitos devolve 400"
criterio_aceite: "Depois de religar, o Admin criado na primeira vez identifica com o mesmo PIN, e desbloquear zera tentativas_pin e bloqueado_ate"
depende_de: [T-02.11]
paralelizavel: false
status: concluida # 2026-12-16 · suite: equipe-usuarios 13 passed + integracao equipe-ligar 4 passed, 0 failed · real: 0,6 h
```
