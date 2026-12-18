---
expx_schema: 1
expx_tool: sprintx
kind: tasks
trabalho_id: equipe
sprint_id: sprint-03
atualizado_em: 2026-12-17
tasks:
  - id: T-03.01
    titulo: Empresa expoe se a Equipe esta ligada
    fase: F-03.1
    status: concluida
    objetivo: "Fazer resolverPorToken devolver equipeLigada, tratando a coluna ausente como false (D-38)"
    arquivos:
      cria: [test/empresas-equipe-ligada.test.js, test/integracao/empresas-equipe-ligada.test.js]
      altera: [src/empresas.js]
    teste_integracao: resolverPorToken de empresa com equipe_ligada true no banco de teste devolve equipeLigada true e de outra empresa sem o valor devolve false
    teste_funcional: "Com db trocado no teste, o erro 42703 de coluna inexistente na primeira consulta leva a uma segunda consulta sem a coluna e devolve a empresa com equipeLigada false"
    criterio_aceite: Os dois testes passam e o login do dono funciona com a coluna ausente
    depende_de: []
    paralelizavel: true
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.02
    titulo: exigeAuth le a pessoa identificada
    fase: F-03.1
    status: concluida
    objetivo: "Montar req.ator da pessoa pelo cookie da Equipe e pedir identificacao quando falta (D-02, D-04, D-28)"
    arquivos:
      cria: [test/integracao/equipe-identidade.test.js]
      altera: [src/servidor.js]
    teste_integracao: "Com Equipe ligada, GET /api/pedidos sem o cookie devolve 428 codigo identificacao_necessaria, com cookie valido devolve 200 e GET /api/agente/pendentes sem cookie devolve 200"
    teste_funcional: "Com Equipe desligada, GET /api/pedidos sem cookie devolve 200 e req.ator segue tipo dono"
    criterio_aceite: "Sem cookie, as isentas (/api/equipe/pessoas, /api/equipe/identificar, /api/equipe/estado, /api/equipe/recuperar-pin, /api/agente/*, /api/conta/termos) nunca devolvem 428, cada uma com um caso, valendo 404 para a rota que so nasce nas tasks seguintes; termos pendentes devolve o 428 de termos antes do de identificacao; nas isentas o ator e o dono do e-mail mesmo com cookie de pessoa, e com cookie de Atendente POST /api/conta/termos aceita sem 403 (D-45); cookie expirado devolve 428"
    depende_de: [T-03.01]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.03
    titulo: exigePermissao segue o papel
    fase: F-03.1
    status: concluida
    objetivo: "Dar passe livre ao papel Admin, reservar as 4 exclusivas ao Admin e negar o resto conforme as permissoes"
    arquivos:
      cria: [test/integracao/equipe-porteiro.test.js]
      altera: [src/servidor.js]
    teste_integracao: Garcom identificado recebe 403 em GET /api/caixa com permissao_negada gravada e um Admin que nao e o dono passa em PUT /api/cardapio
    teste_funcional: Supervisor identificado recebe 403 numa rota com equipe.gerenciar mesmo com todas as permissoes editaveis
    criterio_aceite: atorPode e exigePermissao dao a mesma resposta para os 4 papeis padrao
    depende_de: [T-03.02]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.04
    titulo: Rotas usam o catalogo novo
    fase: F-03.1
    status: concluida
    objetivo: Aplicar o mapa rota para permissao de D-32 nas rotas e nas checagens do front
    arquivos:
      cria: [test/permissoes-rotas.test.js]
      altera: [src/servidor.js, public/app.js, public/contas-receber.js]
    teste_integracao: "Atendente identificado recebe 200 em GET /api/caixa, 403 em POST /api/caixa/estornar e 403 em PATCH /api/receber/titulos/:id, e Garcom identificado recebe 403 em PATCH /api/pedidos/:id/pagamento no banco de teste"
    teste_funcional: "Para cada linha da tabela de D-32, a rota lida como texto em src/servidor.js tem exatamente as permissoes da tabela, e toda string usada existe no catalogo"
    criterio_aceite: "Nenhuma rota, atorPode ou painelPode usa caixa.movimentar em src/servidor.js, public/app.js e public/contas-receber.js, e as baterias de caixa, pdv, mesas, comandas e contas-receber seguem com 0 failed"
    depende_de: [T-03.03]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.05
    titulo: Rotas de identificar e trocar usuario
    fase: F-03.2
    status: concluida
    objetivo: "Expor a lista do modal, a identificacao por PIN com limitador e a troca de usuario (D-16, D-19, D-28, D-36)"
    arquivos:
      cria: [test/integracao/equipe-rotas-identificar.test.js]
      altera: [src/servidor.js]
    teste_integracao: "POST /api/equipe/identificar com PIN certo grava cookie httpOnly, Path=/api, SameSite=Lax com valor de 43 caracteres e POST /api/equipe/trocar encerra a sessao no banco"
    teste_funcional: "GET /api/equipe/pessoas devolve so os ativos com { id, nome, bloqueado } e sem pin_hash"
    criterio_aceite: "trocar mantem o JWT do e-mail valido e o limitador de identificar e limitador(15, 30)"
    depende_de: [T-03.04]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.06
    titulo: Rotas de usuarios
    fase: F-03.2
    status: concluida
    objetivo: "Expor listar, criar, editar, ativar, desativar, excluir, desbloquear e redefinir PIN com equipe.gerenciar"
    arquivos:
      cria: [test/integracao/equipe-rotas-usuarios.test.js]
      altera: [src/servidor.js]
    teste_integracao: "Admin cria e desativa usuario por HTTP no banco de teste, o desativado recebe 428 na requisicao seguinte e GET /api/equipe/usuarios lista ativos e inativos com { id, nome, papelId, ativo, bloqueado, temHistorico }"
    teste_funcional: POST /api/equipe/usuarios com PIN de 5 digitos devolve 400 e a resposta de sucesso nao tem pin nem pin_hash
    criterio_aceite: Atendente recebe 403 em todas as rotas de usuarios
    depende_de: [T-03.11]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.07
    titulo: Rotas de papeis
    fase: F-03.2
    status: concluida
    objetivo: "Expor listar, criar, editar e excluir papel com equipe.gerenciar"
    arquivos:
      cria: [test/integracao/equipe-rotas-papeis.test.js]
      altera: [src/servidor.js]
    teste_integracao: Admin tira caixa.ver do papel Atendente por HTTP e o Atendente ja identificado recebe 403 em GET /api/caixa na requisicao seguinte
    teste_funcional: "PUT /api/equipe/papeis/:id com desconto 120 devolve 400"
    criterio_aceite: A mudanca de permissao vale sem nova identificacao
    depende_de: [T-03.06]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.08
    titulo: Rotas de estado ligar e desligar
    fase: F-03.2
    status: concluida
    objetivo: "Expor o estado da Equipe e da pessoa, ligar com o PIN do Admin e desligar"
    arquivos:
      cria: [test/integracao/equipe-rotas-ligar.test.js]
      altera: [src/servidor.js]
    teste_integracao: "POST /api/equipe/ligar com { nome, pin } pelo dono liga e a proxima requisicao sem cookie devolve 428; POST /api/equipe/desligar volta ao comportamento de hoje"
    teste_funcional: "GET /api/equipe/estado devolve { ligada, eu: { nome, papel, permissoes, descontoMaxPct } } e com Equipe desligada eu e null"
    criterio_aceite: "Depois de religar, o cookie de antes recebe 428 (D-35), religar com Admin ativo aceita corpo vazio sem criar outro Admin (D-40), e ligar numa empresa do plano Essencial tambem funciona"
    depende_de: [T-03.07]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.09
    titulo: Esqueci meu PIN
    fase: F-03.2
    status: concluida
    objetivo: "Redefinir o PIN de um Admin escolhido por usuarioId, conferindo a senha do e-mail do dono, com limitador (D-37)"
    arquivos:
      cria: [test/integracao/equipe-rotas-recuperar.test.js]
      altera: [src/servidor.js]
    teste_integracao: "POST /api/equipe/recuperar-pin com { usuarioId, senha, novoPin } e a senha certa do dono redefine o PIN do Admin no banco de teste e o novo PIN identifica"
    teste_funcional: "Com a senha errada devolve 401 e com usuarioId de um Atendente devolve 400, e nos dois casos o PIN antigo continua valendo"
    criterio_aceite: A rota usa limitador() e grava pin_redefinido em auditoria_operacional
    depende_de: [T-03.08]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.10
    titulo: Vazamento entre empresas na Equipe
    fase: F-03.2
    status: concluida
    objetivo: "Provar que sessao, usuarios e papeis de uma empresa nao valem nem aparecem em outra"
    arquivos:
      cria: [test/integracao/equipe-isolamento.test.js]
      altera: []
    teste_integracao: Cookie de sessao da empresa A enviado com o JWT da empresa B devolve 428 e o Admin da A recebe 404 ao editar usuario ou papel da B
    teste_funcional: GET /api/equipe/pessoas da A nao lista nenhum nome da B
    criterio_aceite: "Os casos de ler, editar e apagar dado da outra empresa falham com 404 ou 428, e removido de proposito o filtro de empresa_id em resolverSessao, o caso do cookie cruzado falha"
    depende_de: [T-03.08]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
  - id: T-03.11
    titulo: Sair encerra a pessoa
    fase: F-03.2
    status: concluida
    objetivo: "Fazer POST /api/logout encerrar tambem a sessao da pessoa e expirar o cookie da Equipe (D-33)"
    arquivos:
      cria: [test/integracao/equipe-logout.test.js]
      altera: [src/servidor.js]
    teste_integracao: POST /api/logout com o cookie da Equipe grava encerrada_em na sessao da pessoa no banco de teste
    teste_funcional: "POST /api/logout devolve Set-Cookie que expira o cookie da Equipe, e sem esse cookie o logout segue como hoje"
    criterio_aceite: "Depois do logout, o mesmo cookie recebe 428 em GET /api/pedidos"
    depende_de: [T-03.05]
    paralelizavel: false
    concluida_em: 2026-12-17
    suite: parcial
---

# Tasks — Sprint 03

> Um bloco por task, com todos os campos do contrato. Na execução (F6), a linha `status` é atualizada em cada transição; ao concluir, acrescente data e resultado da suíte.

---

```yaml
id: T-03.01
titulo: Empresa expoe se a Equipe esta ligada
objetivo: "Fazer resolverPorToken devolver equipeLigada, tratando a coluna ausente como false (D-38)"
arquivos:
  cria: [test/empresas-equipe-ligada.test.js, test/integracao/empresas-equipe-ligada.test.js]
  altera: [src/empresas.js]
teste_integracao: resolverPorToken de empresa com equipe_ligada true no banco de teste devolve equipeLigada true e de outra empresa sem o valor devolve false
teste_funcional: "Com db trocado no teste, o erro 42703 de coluna inexistente na primeira consulta leva a uma segunda consulta sem a coluna e devolve a empresa com equipeLigada false"
criterio_aceite: Os dois testes passam e o login do dono funciona com a coluna ausente
depende_de: []
paralelizavel: true
status: concluida # 2026-12-17 · suite: empresas-equipe-ligada 3 passed + integracao empresas-equipe-ligada 1 passed, 0 failed · real: 0,3 h
```

---

```yaml
id: T-03.02
titulo: exigeAuth le a pessoa identificada
objetivo: "Montar req.ator da pessoa pelo cookie da Equipe e pedir identificacao quando falta (D-02, D-04, D-28)"
arquivos:
  cria: [test/integracao/equipe-identidade.test.js]
  altera: [src/servidor.js]
teste_integracao: "Com Equipe ligada, GET /api/pedidos sem o cookie devolve 428 codigo identificacao_necessaria, com cookie valido devolve 200 e GET /api/agente/pendentes sem cookie devolve 200"
teste_funcional: "Com Equipe desligada, GET /api/pedidos sem cookie devolve 200 e req.ator segue tipo dono"
criterio_aceite: "Sem cookie, as isentas (/api/equipe/pessoas, /api/equipe/identificar, /api/equipe/estado, /api/equipe/recuperar-pin, /api/agente/*, /api/conta/termos) nunca devolvem 428, cada uma com um caso, valendo 404 para a rota que so nasce nas tasks seguintes; termos pendentes devolve o 428 de termos antes do de identificacao; nas isentas o ator e o dono do e-mail mesmo com cookie de pessoa, e com cookie de Atendente POST /api/conta/termos aceita sem 403 (D-45); cookie expirado devolve 428"
depende_de: [T-03.01]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-identidade 6 passed + npm test 934 passed, 0 failed · real: 0,6 h
```

---

```yaml
id: T-03.03
titulo: exigePermissao segue o papel
objetivo: "Dar passe livre ao papel Admin, reservar as 4 exclusivas ao Admin e negar o resto conforme as permissoes"
arquivos:
  cria: [test/integracao/equipe-porteiro.test.js]
  altera: [src/servidor.js]
teste_integracao: Garcom identificado recebe 403 em GET /api/caixa com permissao_negada gravada e um Admin que nao e o dono passa em PUT /api/cardapio
teste_funcional: Supervisor identificado recebe 403 numa rota com equipe.gerenciar mesmo com todas as permissoes editaveis
criterio_aceite: atorPode e exigePermissao dao a mesma resposta para os 4 papeis padrao
depende_de: [T-03.02]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-porteiro 4 passed + npm test 934 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-03.04
titulo: Rotas usam o catalogo novo
objetivo: Aplicar o mapa rota para permissao de D-32 nas rotas e nas checagens do front
arquivos:
  cria: [test/permissoes-rotas.test.js]
  altera: [src/servidor.js, public/app.js, public/contas-receber.js]
teste_integracao: "Atendente identificado recebe 200 em GET /api/caixa, 403 em POST /api/caixa/estornar e 403 em PATCH /api/receber/titulos/:id, e Garcom identificado recebe 403 em PATCH /api/pedidos/:id/pagamento no banco de teste"
teste_funcional: "Para cada linha da tabela de D-32, a rota lida como texto em src/servidor.js tem exatamente as permissoes da tabela, e toda string usada existe no catalogo"
criterio_aceite: "Nenhuma rota, atorPode ou painelPode usa caixa.movimentar em src/servidor.js, public/app.js e public/contas-receber.js, e as baterias de caixa, pdv, mesas, comandas e contas-receber seguem com 0 failed"
depende_de: [T-03.03]
paralelizavel: false
status: concluida # 2026-12-17 · suite: permissoes-rotas 5 passed + npm test 939 passed + integracao rotas-permissao/caixa/pdv/mesas/comandas/contas-receber 88 passed, 0 failed · real: 0,8 h
```

---

```yaml
id: T-03.05
titulo: Rotas de identificar e trocar usuario
objetivo: "Expor a lista do modal, a identificacao por PIN com limitador e a troca de usuario (D-16, D-19, D-28, D-36)"
arquivos:
  cria: [test/integracao/equipe-rotas-identificar.test.js]
  altera: [src/servidor.js]
teste_integracao: "POST /api/equipe/identificar com PIN certo grava cookie httpOnly, Path=/api, SameSite=Lax com valor de 43 caracteres e POST /api/equipe/trocar encerra a sessao no banco"
teste_funcional: "GET /api/equipe/pessoas devolve so os ativos com { id, nome, bloqueado } e sem pin_hash"
criterio_aceite: "trocar mantem o JWT do e-mail valido e o limitador de identificar e limitador(15, 30)"
depende_de: [T-03.04]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-rotas-identificar 5 + equipe-identidade 6 passed + npm test 939 passed, 0 failed · real: 0,6 h
```

---

```yaml
id: T-03.06
titulo: Rotas de usuarios
objetivo: "Expor listar, criar, editar, ativar, desativar, excluir, desbloquear e redefinir PIN com equipe.gerenciar"
arquivos:
  cria: [test/integracao/equipe-rotas-usuarios.test.js]
  altera: [src/servidor.js]
teste_integracao: "Admin cria e desativa usuario por HTTP no banco de teste, o desativado recebe 428 na requisicao seguinte e GET /api/equipe/usuarios lista ativos e inativos com { id, nome, papelId, ativo, bloqueado, temHistorico }"
teste_funcional: POST /api/equipe/usuarios com PIN de 5 digitos devolve 400 e a resposta de sucesso nao tem pin nem pin_hash
criterio_aceite: Atendente recebe 403 em todas as rotas de usuarios
depende_de: [T-03.11]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-rotas-usuarios 4 passed, 0 failed · real: 0,7 h
```

---

```yaml
id: T-03.07
titulo: Rotas de papeis
objetivo: "Expor listar, criar, editar e excluir papel com equipe.gerenciar"
arquivos:
  cria: [test/integracao/equipe-rotas-papeis.test.js]
  altera: [src/servidor.js]
teste_integracao: Admin tira caixa.ver do papel Atendente por HTTP e o Atendente ja identificado recebe 403 em GET /api/caixa na requisicao seguinte
teste_funcional: "PUT /api/equipe/papeis/:id com desconto 120 devolve 400"
criterio_aceite: A mudanca de permissao vale sem nova identificacao
depende_de: [T-03.06]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-rotas-papeis 3 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-03.08
titulo: Rotas de estado ligar e desligar
objetivo: "Expor o estado da Equipe e da pessoa, ligar com o PIN do Admin e desligar"
arquivos:
  cria: [test/integracao/equipe-rotas-ligar.test.js]
  altera: [src/servidor.js]
teste_integracao: "POST /api/equipe/ligar com { nome, pin } pelo dono liga e a proxima requisicao sem cookie devolve 428; POST /api/equipe/desligar volta ao comportamento de hoje"
teste_funcional: "GET /api/equipe/estado devolve { ligada, eu: { nome, papel, permissoes, descontoMaxPct } } e com Equipe desligada eu e null"
criterio_aceite: "Depois de religar, o cookie de antes recebe 428 (D-35), religar com Admin ativo aceita corpo vazio sem criar outro Admin (D-40), e ligar numa empresa do plano Essencial tambem funciona"
depende_de: [T-03.07]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-rotas-ligar 3 passed, 0 failed · real: 0,4 h
```

---

```yaml
id: T-03.09
titulo: Esqueci meu PIN
objetivo: "Redefinir o PIN de um Admin escolhido por usuarioId, conferindo a senha do e-mail do dono, com limitador (D-37)"
arquivos:
  cria: [test/integracao/equipe-rotas-recuperar.test.js]
  altera: [src/servidor.js]
teste_integracao: "POST /api/equipe/recuperar-pin com { usuarioId, senha, novoPin } e a senha certa do dono redefine o PIN do Admin no banco de teste e o novo PIN identifica"
teste_funcional: "Com a senha errada devolve 401 e com usuarioId de um Atendente devolve 400, e nos dois casos o PIN antigo continua valendo"
criterio_aceite: A rota usa limitador() e grava pin_redefinido em auditoria_operacional
depende_de: [T-03.08]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-rotas-recuperar 3 passed, 0 failed · real: 0,5 h
```

---

```yaml
id: T-03.10
titulo: Vazamento entre empresas na Equipe
objetivo: "Provar que sessao, usuarios e papeis de uma empresa nao valem nem aparecem em outra"
arquivos:
  cria: [test/integracao/equipe-isolamento.test.js]
  altera: []
teste_integracao: Cookie de sessao da empresa A enviado com o JWT da empresa B devolve 428 e o Admin da A recebe 404 ao editar usuario ou papel da B
teste_funcional: GET /api/equipe/pessoas da A nao lista nenhum nome da B
criterio_aceite: "Os casos de ler, editar e apagar dado da outra empresa falham com 404 ou 428, e removido de proposito o filtro de empresa_id em resolverSessao, o caso do cookie cruzado falha"
depende_de: [T-03.08]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-isolamento 3 passed, 0 failed (mutacao: 1 failed como esperado) · real: 0,5 h
```

---

```yaml
id: T-03.11
titulo: Sair encerra a pessoa
objetivo: "Fazer POST /api/logout encerrar tambem a sessao da pessoa e expirar o cookie da Equipe (D-33)"
arquivos:
  cria: [test/integracao/equipe-logout.test.js]
  altera: [src/servidor.js]
teste_integracao: POST /api/logout com o cookie da Equipe grava encerrada_em na sessao da pessoa no banco de teste
teste_funcional: "POST /api/logout devolve Set-Cookie que expira o cookie da Equipe, e sem esse cookie o logout segue como hoje"
criterio_aceite: "Depois do logout, o mesmo cookie recebe 428 em GET /api/pedidos"
depende_de: [T-03.05]
paralelizavel: false
status: concluida # 2026-12-17 · suite: integracao equipe-logout 2 passed + npm test 939 passed, 0 failed · real: 0,3 h
```
