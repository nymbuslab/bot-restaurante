---
expx_schema: 1
expx_tool: sprintx
kind: estimativa_historico
trabalho_id: null
atualizado_em: 2026-12-17
unidade: h
entradas:
  - trabalho_id: extrato-geral-estoque
    task_id: T-01.01
    tipo_task: ui
    area: admin.html — nav e portão de design
    sinais: [descoberta_durante_execucao]
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-02.01
    tipo_task: persistencia
    area: src/estoque-db.js — consulta geral
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.0
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-02.02
    tipo_task: api
    area: src/servidor.js — rota GET /api/estoque/geral
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.75
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-03.01
    tipo_task: ui
    area: public/admin.html — nav e seção Relatórios
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-03.02
    tipo_task: dominio
    area: public/extrato-estoque.js — query string
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-03.03
    tipo_task: ui
    area: public/app.js — carregamento e render do extrato geral
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.75
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: extrato-geral-estoque
    task_id: T-03.04
    tipo_task: ui
    area: public/app.js — chips de filtro
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: estoque-e-custos
    task_id: T-04.01
    tipo_task: persistencia
    area: src/catalogo-alvos-db.js — registro-ponte do catálogo + store.setCardapio
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: estoque-e-custos
    task_id: T-04.02
    tipo_task: api
    area: src/fornecedores-db.js + rotas /api/fornecedores* e /api/catalogo/identificadores*
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 2.5
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: estoque-e-custos
    task_id: T-04.03
    tipo_task: persistencia
    area: src/financeiro-db.js — contas financeiras e razão imutável
    sinais: [descoberta_durante_execucao]
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 2.0
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: estoque-e-custos
    task_id: T-04.04
    tipo_task: api
    area: src/financeiro-db.js + rotas /api/financeiro/* — transferência, estorno, conciliação
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 2.5
    desvio: null
    registrado_em: 2026-09-16
  - trabalho_id: comandas-abertas-mesas
    task_id: T-01.01
    tipo_task: teste
    area: test/fixtures/comandas.js — fixture de comanda aberta e estados operacionais
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-11-12
  - trabalho_id: comandas-abertas-mesas
    task_id: T-03.01
    tipo_task: ui
    area: public/admin.html + public/app.js — seção Comandas abertas e contador
    sinais: [descoberta_durante_execucao]
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-11-12
  - trabalho_id: comandas-abertas-mesas
    task_id: T-03.02
    tipo_task: ui
    area: public/app.js + public/style.css — drawer da comanda e ações
    sinais: [descoberta_durante_execucao]
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 2.0
    desvio: null
    registrado_em: 2026-11-12
  - trabalho_id: comandas-abertas-mesas
    task_id: T-03.03
    tipo_task: ui
    area: public/app.js — PDV abre a comanda criada sem repetir o POST
    sinais: [descoberta_durante_execucao]
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-11-12
calibracao:
  - tipo_task: ui
    entradas: 7
    desvio_medio: null
    fator_ativo: false
  - tipo_task: persistencia
    entradas: 3
    desvio_medio: null
    fator_ativo: false
  - tipo_task: api
    entradas: 3
    desvio_medio: null
    fator_ativo: false
  - tipo_task: dominio
    entradas: 1
    desvio_medio: null
    fator_ativo: false
  - tipo_task: teste
    entradas: 1
    desvio_medio: null
    fator_ativo: false
  - trabalho_id: equipe
    task_id: T-01.01
    tipo_task: teste
    area: Filtro por arquivo no runner de integracao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-01.02
    tipo_task: persistencia
    area: Migracao idempotente da Equipe
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.0
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-01.03
    tipo_task: teste
    area: Cookie no apoio HTTP da integracao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-01.04
    tipo_task: teste
    area: Apoio de teste com equipe pronta
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.01
    tipo_task: ui
    area: Catalogo de permissoes e papeis padrao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.02
    tipo_task: ui
    area: PIN de 6 digitos na logica da tela
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.03
    tipo_task: dominio
    area: Regras de autorizacao na hora
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.04
    tipo_task: dominio
    area: Regra do bloqueio de PIN
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.05
    tipo_task: dominio
    area: Conta vencida no Contas a Receber
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.06
    tipo_task: dominio
    area: Papeis semear e listar
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.07
    tipo_task: dominio
    area: Papeis criar editar e excluir
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.08
    tipo_task: dominio
    area: Usuarios criar e editar com PIN
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.7
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.09
    tipo_task: dominio
    area: Usuarios desativar excluir e Admin unico
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.8
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.10
    tipo_task: dominio
    area: Identificar por PIN com bloqueio
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.7
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.11
    tipo_task: dominio
    area: Resolver e encerrar a sessao da pessoa
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-02.12
    tipo_task: dominio
    area: Ligar desligar e desbloquear
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.01
    tipo_task: dominio
    area: Empresa expoe se a Equipe esta ligada
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.02
    tipo_task: api
    area: exigeAuth le a pessoa identificada
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.03
    tipo_task: api
    area: exigePermissao segue o papel
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.04
    tipo_task: api
    area: Rotas usam o catalogo novo
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.8
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.05
    tipo_task: api
    area: Rotas de identificar e trocar usuario
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.06
    tipo_task: api
    area: Rotas de usuarios
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.7
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.07
    tipo_task: api
    area: Rotas de papeis
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.08
    tipo_task: api
    area: Rotas de estado ligar e desligar
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.09
    tipo_task: api
    area: Esqueci meu PIN
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.10
    tipo_task: teste
    area: Vazamento entre empresas na Equipe
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-03.11
    tipo_task: api
    area: Sair encerra a pessoa
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.01
    tipo_task: dominio
    area: Validar quem autoriza
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.02
    tipo_task: api
    area: Porteiro com autorizacao na rota
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.8
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.03
    tipo_task: api
    area: Cancelar pedido e item com rastro
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.2
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.04
    tipo_task: api
    area: Estornos do caixa e do Receber
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.9
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.05
    tipo_task: api
    area: Sangria com autorizacao e ator nos movimentos
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.06
    tipo_task: api
    area: Desconto acima do limite do papel
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.0
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.07
    tipo_task: api
    area: A Prazo vencido e acima do limite
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.08
    tipo_task: api
    area: Quem fez em pedido venda e comanda
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.09
    tipo_task: api
    area: Caixa aberto e fechado por quem
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.10
    tipo_task: dominio
    area: Total por operador no fechamento
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.0
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.11
    tipo_task: teste
    area: Equipe desligada igual a hoje
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-04.12
    tipo_task: api
    area: Editar e cancelar titulo com autorizacao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.00
    tipo_task: teste
    area: Semente da homologacao e portao do prototipo
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.8
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.01
    tipo_task: ui
    area: Modal de identificacao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.5
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.02
    tipo_task: ui
    area: Rodape do menu e abas permitidas
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.0
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.03
    tipo_task: ui
    area: Modal de autorizacao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.2
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.04
    tipo_task: ui
    area: Ligar e desligar a Equipe na tela
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.1
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.05
    tipo_task: ui
    area: Funcionarios ligados ao servidor
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.06
    tipo_task: ui
    area: Papeis e permissoes na tela
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.07
    tipo_task: ui
    area: Cartao Aparelhos em breve
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.08
    tipo_task: ui
    area: Esqueci meu PIN no modal
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.09
    tipo_task: dominio
    area: Dias de conta vencida no Receber
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.2
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.10
    tipo_task: ui
    area: Rastro visivel nos registros
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-05.11
    tipo_task: api
    area: Botoes sensiveis seguem a permissao
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-06.01
    tipo_task: teste
    area: PIN e token fora do log
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.6
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-06.02
    tipo_task: documentacao
    area: LGPD da Equipe
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.3
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-06.03
    tipo_task: documentacao
    area: Documentacao viva da Equipe
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 0.4
    desvio: null
    registrado_em: 2026-12-17
  - trabalho_id: equipe
    task_id: T-06.04
    tipo_task: documentacao
    area: Validacao no painel e relatorio de testes
    sinais: []
    estimado_min: null
    estimado_max: null
    estimado_media: null
    real: 1.2
    desvio: null
    registrado_em: 2026-12-17
---

> Este arquivo é do PROJETO, não de um trabalho: acumula entradas de todos os trabalhos.
> Apendado, nunca sobrescrito.

# Histórico de esforço — calibração das estimativas

Uma linha por task concluída, com o esforço real medido. É a única base de calibração real do
projeto: sem ele, toda estimativa fica com confiança no máximo MÉDIA.

Unidade: hora de trabalho focado. O real é o esforço efetivamente gasto na task — escrever os
dois testes, implementar, rodar a suíte e verificar o critério de aceite. Não inclui reunião,
revisão, deploy nem ida e volta com o cliente.

## Entradas

| Trabalho | Task | Tipo | Área | Sinais | Estimado (min–max) | Média est. | Real | Desvio |
|---|---|---|---|---|---|---|---|---|
| extrato-geral-estoque | T-01.01 | ui | admin.html — nav e portão de design | descoberta_durante_execucao | — | — | 0,5 h | — |
| extrato-geral-estoque | T-02.01 | persistencia | src/estoque-db.js — consulta geral | — | — | — | 1,0 h | — |
| extrato-geral-estoque | T-02.02 | api | src/servidor.js — rota GET /api/estoque/geral | — | — | — | 0,75 h | — |
| extrato-geral-estoque | T-03.01 | ui | public/admin.html — nav e seção Relatórios | — | — | — | 0,4 h | — |
| extrato-geral-estoque | T-03.02 | dominio | public/extrato-estoque.js — query string | — | — | — | 0,4 h | — |
| extrato-geral-estoque | T-03.03 | ui | public/app.js — carregamento e render | — | — | — | 0,75 h | — |
| extrato-geral-estoque | T-03.04 | ui | public/app.js — chips de filtro | — | — | — | 0,6 h | — |
| estoque-e-custos | T-04.01 | persistencia | src/catalogo-alvos-db.js — registro-ponte do catálogo | — | — | — | 1,5 h | — |
| estoque-e-custos | T-04.02 | api | src/fornecedores-db.js + rotas /api/fornecedores* | — | — | — | 2,5 h | — |
| estoque-e-custos | T-04.03 | persistencia | src/financeiro-db.js — contas e razão | descoberta_durante_execucao | — | — | 2,0 h | — |
| estoque-e-custos | T-04.04 | api | src/financeiro-db.js + rotas /api/financeiro/* | — | — | — | 2,5 h | — |
| comandas-abertas-mesas | T-01.01 | teste | test/fixtures/comandas.js — fixture de comanda aberta e estados | — | — | — | 0,4 h | — |
| comandas-abertas-mesas | T-03.01 | ui | public/admin.html + public/app.js — seção Comandas abertas e contador | descoberta_durante_execucao | — | — | 1,5 h | — |
| comandas-abertas-mesas | T-03.02 | ui | public/app.js + public/style.css — drawer da comanda e ações | descoberta_durante_execucao | — | — | 2,0 h | — |
| comandas-abertas-mesas | T-03.03 | ui | public/app.js — PDV abre a comanda criada sem repetir o POST | descoberta_durante_execucao | — | — | 1,5 h | — |

Trabalho `extrato-geral-estoque` rodou sem a F3.5 (sem `00-ESTIMATIVA.md`); `estoque-e-custos`
também não tem `00-ESTIMATIVA.md` na Sprint 04, e `comandas-abertas-mesas` não gerou
`00-ESTIMATIVA.md` em nenhuma das três sprints. `estimado_min`, `estimado_max`, `estimado_media`
e `desvio` ficam `null` nas 16 entradas acima. O real ainda alimenta a comparabilidade por tipo e
área nas estimativas futuras.

As tasks T-02.01, T-02.02 e T-02.03 de `comandas-abertas-mesas` estão `bloqueada` e por isso não
entram: task bloqueada não tem real completo para registrar.

## Calibração por tipo de task

| Tipo de task | Entradas | Desvio médio | Fator ativo? |
|---|---|---|---|
| api | 22 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |
| ui | 18 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |
| dominio | 15 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |
| teste | 8 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |
| persistencia | 4 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |
| documentacao | 3 | — (sem estimativa para comparar) | não — nenhuma feature registrada tem `00-ESTIMATIVA.md`, desvio não calculável |

**Regra do fator.** O desvio de um tipo só vira fator de correção nas estimativas seguintes a
partir de **3 entradas encerradas** daquele tipo — abaixo disso é ruído. Quando aplicado, o
fator é **sempre declarado na saída da estimativa**, nunca embutido em silêncio.

## Como se calcula o desvio

```
desvio_task = real / media_task_estimada          # media_task = (o + 4m + p) / 6
desvio_medio_do_tipo = media dos desvio_task daquele tipo
```

## Como esta tabela é alimentada

Ao concluir cada task na F6, o esforço real daquela task é anotado. Ao fim do trabalho, a F6
acrescenta as entradas aqui e recalcula a tabela de calibração por tipo.
