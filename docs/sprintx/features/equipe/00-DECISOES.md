---
expx_schema: 1
expx_tool: sprintx
kind: decisoes
trabalho_id: equipe
densidade: completo
modo_construcao: entrevista
atualizado_em: 2026-12-17
decisoes:
  - id: D-00
    decisao: densidade completo, construcao entrevista
    alternativa_descartada: null
    motivo: confirmado pelo usuario sem sugestao previa
    status: fechada
    bloqueante: false
  - id: D-01
    decisao: 5 PINs errados seguidos bloqueiam aquele usuario por 5 minutos; Admin pode desbloquear antes
    alternativa_descartada: 15 minutos (versao removida) ou bloqueio ate o Admin liberar
    motivo: "P-01, escolha do dono: o funcionario volta rapido ao turno"
    status: fechada
    bloqueante: false
  - id: D-02
    decisao: ao ligar a Equipe o dono cria o PIN de Admin e todo aparelho aberto pede identificacao na proxima acao
    alternativa_descartada: pedir identificacao so no proximo login ou recarga
    motivo: "P-02 revista: o dono fechou a brecha de aparelho aberto agindo como dono sem rastro"
    status: fechada
    bloqueante: false
  - id: D-03
    decisao: pessoa identificada guardada em sessao no servidor, teto de 12 horas aplicado no servidor; trocar, desativar ou mudar papel vale na hora em todos os aparelhos
    alternativa_descartada: credencial guardada so no navegador
    motivo: "P-03: permite derrubar uma pessoa antes das 12 horas"
    status: fechada
    bloqueante: false
  - id: D-04
    decisao: agente de impressao continua autenticado so com o e-mail do dono, sem pessoa identificada
    alternativa_descartada: agente tambem identificar pessoa
    motivo: "P-04: o agente so imprime e mudar o app exigiria nova versao publicada"
    status: fechada
    bloqueante: false
  - id: D-05
    decisao: sangria pede autorizacao na hora; suprimento nao; a separacao usa o tipo enviado em POST /api/caixa/movimento
    alternativa_descartada: autorizacao para sangria e suprimento
    motivo: "P-05a: tirar dinheiro e o risco"
    status: fechada
    bloqueante: false
  - id: D-06
    decisao: estornar recebimento do Contas a Receber tambem pede autorizacao na hora
    alternativa_descartada: so a permissao do Financeiro, sem supervisor
    motivo: "P-05b: mesmo risco do estorno no caixa"
    status: fechada
    bloqueante: false
  - id: D-07
    decisao: permissoes padrao dos papeis Admin, Supervisor, Atendente e Garcom conforme a tabela aprovada na P-06, editaveis pelo dono
    alternativa_descartada: outra divisao inicial
    motivo: "P-06 aprovada como ponto de partida"
    status: fechada
    bloqueante: false
  - id: D-08
    decisao: desconto maximo sem autorizacao por papel, Supervisor 20, Atendente 5, Garcom 0 por cento, Admin sem limite; configuravel por papel
    alternativa_descartada: limites mais rigidos ou fixos
    motivo: "P-07: o dono exigiu que seja configuravel"
    status: fechada
    bloqueante: false
  - id: D-09
    decisao: conta vencida no A Prazo e titulo vencido ha mais de 30 dias; o numero de dias e configuravel pelo dono no Contas a Receber
    alternativa_descartada: qualquer titulo vencido, ou 30 dias fixo
    motivo: "P-08 e P-11: folga para atraso pequeno, ajustavel por loja"
    status: fechada
    bloqueante: false
  - id: D-10
    decisao: autoriza na hora quem tem a permissao daquela acao
    alternativa_descartada: so Supervisor e Admin fixos, ou so Admin
    motivo: "P-09: sem permissao extra para configurar"
    status: fechada
    bloqueante: false
  - id: D-11
    decisao: funcionario com historico so pode ser desativado (perde acesso na hora, nome segue nos registros); sem historico pode ser excluido
    alternativa_descartada: excluir e anonimizar os registros
    motivo: "P-10: preserva o rastreio"
    status: fechada
    bloqueante: false
  - id: D-12
    decisao: desligar a Equipe volta ao comportamento atual e guarda usuarios, papeis e historico; religar restaura como estava
    alternativa_descartada: impedir desligar
    motivo: "P-12"
    status: fechada
    bloqueante: false
  - id: D-13
    decisao: pronto e testes de unidade e integracao verdes no banco de teste mais validacao no painel de homologacao; migracao em producao e passo separado apos o merge, com aprovacao do dono
    alternativa_descartada: incluir producao no pronto
    motivo: "P-13; producao e somente leitura por padrao"
    status: fechada
    bloqueante: false
  - id: D-14
    decisao: a acao e o registro de quem fez gravam na mesma transacao (db.comTransacao); se um falhar nenhum vale
    alternativa_descartada: acao segue sem o registro
    motivo: "P-14: nunca fica acao sem dono"
    status: fechada
    bloqueante: false
  - id: D-15
    decisao: trocar usuario mantem a tela e o carrinho; a venda sai no nome de quem esta identificado ao fechar
    alternativa_descartada: limpar o carrinho na troca
    motivo: "P-15"
    status: fechada
    bloqueante: false
  - id: D-16
    decisao: lista suspensa do modal de identificacao mostra todos os ativos; desativados nao aparecem; bloqueado recebe aviso ao tentar
    alternativa_descartada: sem lista, so digitar o nome
    motivo: "P-16: mais rapido no balcao"
    status: fechada
    bloqueante: false
  - id: D-17
    decisao: pedidos e caixa_movimentos ganham ator (id e nome gravado no momento) e autorizador quando houver
    alternativa_descartada: gravar so o id e buscar o nome depois
    motivo: "(HIPOTESE) lacuna L-03; o nome do momento sobrevive a renomeacao e a desativacao (D-11); premissa Rastreio de docs/equipe.md"
    status: fechada
    bloqueante: false
  - id: D-18
    decisao: a sessao da pessoa e independente do JWT do e-mail; o token de acesso do dono segue como esta
    alternativa_descartada: embutir a pessoa no JWT do Supabase
    motivo: "(HIPOTESE) lacuna L-01; D-03 ja aplica o teto de 12 horas no servidor"
    status: fechada
    bloqueante: false
  - id: D-19
    decisao: a rota de PIN usa limitador() com Fly-Client-IP alem do bloqueio por usuario de D-01
    alternativa_descartada: so o bloqueio por usuario
    motivo: "(HIPOTESE) lacuna L-02; regra de rate limit do CLAUDE.md"
    status: fechada
    bloqueante: false
  - id: D-20
    decisao: PIN guardado so como hash bcrypt (bcryptjs ja e dependencia), nunca em log nem em resposta; nova atividade em docs/lgpd/ropa.md para o nome do funcionario
    alternativa_descartada: hash rapido sem custo
    motivo: "(HIPOTESE) lacuna L-07 de docs/stack/LACUNAS.md e premissa LGPD de docs/equipe.md"
    status: fechada
    bloqueante: false
  - id: D-21
    decisao: checagem de conta vencida, limite do A Prazo e limite de desconto acontecem no servidor
    alternativa_descartada: checar so na tela
    motivo: "(HIPOTESE) lacunas L-04 e L-05; o servidor ja recalcula o pedido e nunca confia no cliente"
    status: fechada
    bloqueante: false
  - id: D-22
    decisao: o risco residual dos tres trabalhos do memox entra como risco conhecido da sprint, sem bloquear
    alternativa_descartada: bloquear ate revisar cada um
    motivo: "(HIPOTESE) lacuna L-06; os riscos sao de validacao de UI e integracao, cobertos por D-13"
    status: fechada
    bloqueante: false
  - id: D-23
    decisao: tabelas novas com bloco de hardening (RLS ligado e revoke de anon e authenticated); migracoes aplicadas so no banco de teste via .env.test, nunca db push da raiz
    alternativa_descartada: aplicar direto pelo projeto padrao
    motivo: "(HIPOTESE) convencao do CLAUDE.md e lacuna L-01 de docs/stack/LACUNAS.md"
    status: fechada
    bloqueante: false
  - id: D-24
    decisao: prototipo no Claude Design aprovado antes de qualquer tela - modal de identificacao, papeis e permissoes com desconto, rodape do menu, modal de autorizacao e configuracao dos dias de vencido
    alternativa_descartada: implementar direto com os tokens
    motivo: "(HIPOTESE) portao de design do CLAUDE.md global e premissa de docs/equipe.md"
    status: fechada
    bloqueante: false
  - id: D-25
    decisao: permissoes padrao dos 4 papeis pela tabela reconstruida e aprovada na F3 (ver prosa); substitui a referencia perdida da P-06 em D-07
    alternativa_descartada: o dono reescrever a tabela do zero
    motivo: "F3: a tabela da P-06 nao foi gravada; o dono aprovou a reconstrucao feita das telas e rotas atuais"
    status: fechada
    bloqueante: false
  - id: D-26
    decisao: o modal de autorizacao aparece so quando falta a permissao; quem tem a permissao faz direto e o nome fica gravado
    alternativa_descartada: pedir segunda pessoa sempre, mesmo para quem tem a permissao
    motivo: "F3: escolha do dono; coerente com D-10"
    status: fechada
    bloqueante: false
  - id: D-27
    decisao: o prototipo de D-24 e feito e aprovado depois da F5 e antes da F6; a sprint de telas so comeca com as pranchetas aprovadas em design/canvas/equipe/
    alternativa_descartada: parar o sprintx na F3 para desenhar antes
    motivo: "F3: escolha do dono; evita decisao humana durante a execucao (regra 7)"
    status: fechada
    bloqueante: false
  - id: D-28
    decisao: a pessoa identificada viaja num cookie httpOnly proprio (path /api, SameSite lax), com token opaco de 32 bytes guardado no banco so como SHA-256
    alternativa_descartada: token da pessoa em sessionStorage ou localStorage
    motivo: "(HIPOTESE) D-03 e D-18; sobrevive a recarga sem expor o token ao JS, como o refresh token ja faz em src/servidor.js"
    status: fechada
    bloqueante: false
  - id: D-29
    decisao: catalogo de permissoes com 30 strings (ver prosa); as rotas trocam caixa.movimentar e configuracoes.editar pelas strings novas; financeiro e fornecedores ficam so com o Admin no padrao
    alternativa_descartada: manter as strings por area de hoje
    motivo: "(HIPOTESE) premissa tela + acao de docs/equipe.md e risco de granularidade em base/permissoes-e-rotas.md"
    status: fechada
    bloqueante: false
  - id: D-30
    decisao: dias de conta vencida guardados em config.contasReceber.diasVencida (jsonb da empresa), padrao 30, sem coluna nova
    alternativa_descartada: coluna nova em empresas
    motivo: "(HIPOTESE) D-09; config de loja ja vive no jsonb config"
    status: fechada
    bloqueante: false
  - id: D-31
    decisao: o runner de integracao aceita filtro por nome de arquivo, para cada task rodar so a sua bateria; a bateria inteira roda no fechamento da sprint
    alternativa_descartada: rodar a bateria inteira (cerca de 6 minutos) em toda task
    motivo: "(HIPOTESE) regra 4 do metodo (suite parcial na task) e o tempo registrado no PROGRESSO.md"
    status: fechada
    bloqueante: false
  - id: D-32
    decisao: mapa rota para permissao da tabela da prosa; editar e cancelar titulo usam receber.estornar; 5 rotas de leitura sem porteiro ficam abertas a qualquer pessoa identificada
    alternativa_descartada: permissao propria receber.ajustar
    motivo: "F3 (retorno da F5): escolha do dono"
    status: fechada
    bloqueante: false
  - id: D-33
    decisao: com a Equipe ligada, Sair encerra tambem a sessao da pessoa naquele aparelho
    alternativa_descartada: pessoa continua identificada ate 12 horas
    motivo: "F3 (retorno da F5): escolha do dono"
    status: fechada
    bloqueante: false
  - id: D-34
    decisao: o portao de D-27 e o arquivo design/canvas/equipe/APROVADO.md com data e os nomes das 5 pranchetas aprovadas; sem ele a sprint 05 fica bloqueada
    alternativa_descartada: conferir so se existem arquivos na pasta
    motivo: "(HIPOTESE) achado ALTA da F5; a pasta ja tem o prototipo antigo"
    status: fechada
    bloqueante: false
  - id: D-35
    decisao: ligar a Equipe encerra todas as sessoes de pessoa vigentes da empresa
    alternativa_descartada: manter sessoes de antes de desligar
    motivo: "(HIPOTESE) achado da F5; cumpre D-02 ao religar"
    status: fechada
    bloqueante: false
  - id: D-36
    decisao: limitador de identificar e de autorizar com 15 minutos e 30 tentativas por IP; o apoio de teste cria sessao direto no banco sem passar pela rota
    alternativa_descartada: sem limite definido
    motivo: "(HIPOTESE) D-19 e risco de teto nas baterias; bloqueio por usuario de D-01 continua"
    status: fechada
    bloqueante: false
  - id: D-37
    decisao: recuperar PIN recebe usuarioId e senha do e-mail do dono; o alvo precisa ter papel Admin
    alternativa_descartada: redefinir qualquer Admin sem escolher
    motivo: "(HIPOTESE) achado da F5"
    status: fechada
    bloqueante: false
  - id: D-38
    decisao: resolverPorToken trata coluna equipe_ligada ausente como false; em producao a migracao roda antes do deploy
    alternativa_descartada: depender so da ordem do deploy
    motivo: "(HIPOTESE) regressao da tentativa anterior em base/equipe-anterior-removida.md"
    status: fechada
    bloqueante: false
  - id: D-39
    decisao: schema da migracao conforme a tabela da prosa; colunas novas sempre com add column if not exists e aplicacao com pg_advisory_lock
    alternativa_descartada: schema descrito so em prosa livre
    motivo: "(HIPOTESE) achado ALTA da F5"
    status: fechada
    bloqueante: false
  - id: D-40
    decisao: religar a Equipe com Admin ativo nao cria Admin nem pede nome e PIN; so a primeira ligacao cria o Admin
    alternativa_descartada: criar um Admin novo a cada ligar
    motivo: "(HIPOTESE) achado MEDIA da reauditoria F5; cumpre D-12 (religar restaura)"
    status: fechada
    bloqueante: false
  - id: D-41
    decisao: receber_eventos ganha ator_nome, autorizado_por_id e autorizado_por_nome, no padrao de caixa_movimentos, para estorno, ajuste e cancelamento de titulo
    alternativa_descartada: gravar o autorizador so na auditoria_operacional
    motivo: "(HIPOTESE) achado MEDIA da reauditoria F5; mantem acao e rastro na mesma linha (D-14, D-17)"
    status: fechada
    bloqueante: false
  - id: D-42
    decisao: a semente da homologacao usa a empresa da conta PAINEL_LOJA_EMAIL do .env.test no plano completo, com os 4 papeis e um usuario por papel; os PINs ficam em EQUIPE_PIN_ADMIN, EQUIPE_PIN_SUPERVISOR, EQUIPE_PIN_ATENDENTE e EQUIPE_PIN_GARCOM do .env.test
    alternativa_descartada: PINs fixos no script ou impressos na saida
    motivo: "(HIPOTESE) achado MEDIA da reauditoria F5; segredo so no .env.test, nunca no repositorio"
    status: fechada
    bloqueante: false
  - id: D-43
    decisao: "as 5 pranchetas do APROVADO.md tem os identificadores fixos identificacao, rodape-menu, autorizacao, papeis-permissoes e dias-vencido"
    alternativa_descartada: nomes descritivos livres
    motivo: "(HIPOTESE) achado BAIXA da reauditoria F5; a T-05.00 confere texto literal"
    status: fechada
    bloqueante: false
  - id: D-44
    decisao: com a Equipe ligada, o botao de acao sensivel aparece para quem ve a tela mesmo sem a permissao propria, e o clique sem permissao abre o modal de autorizacao; com a Equipe desligada os botoes seguem como hoje
    alternativa_descartada: esconder o botao de quem nao tem a permissao propria
    motivo: "(HIPOTESE) achado MEDIA da 3a auditoria F5; sem o botao, a autorizacao na hora de D-26 nao tem por onde comecar"
    status: fechada
    bloqueante: false
  - id: D-45
    decisao: nas rotas isentas de identificacao o ator e o dono do e-mail, com ou sem cookie de pessoa; o aceite dos Termos e do dono da conta e nao trava quem estiver identificado
    alternativa_descartada: exigir conta.credenciais da pessoa identificada para aceitar os Termos
    motivo: "(HIPOTESE) achado BAIXA da 3a auditoria F5; evita painel travado com Atendente identificado"
    status: fechada
    bloqueante: false
  - id: D-46
    decisao: a migracao da Equipe so e aplicada nos testes por aplicarMigracaoEquipe, sob pg_advisory_lock, pulando quando o schema ja esta presente; forcar existe so para o teste de idempotencia
    alternativa_descartada: cada arquivo de teste aplicar o DDL por conta propria
    motivo: "(HIPOTESE) achado MEDIA da 3a auditoria F5; o runner usa --test-concurrency=2 e ja registrou timeout 57014 por lock"
    status: fechada
    bloqueante: false
  - id: D-47
    decisao: no fechamento do caixa, o total por pessoa e liquido; cancelamento e estorno descontam de quem recebeu a venda, casados pelo pedido (ou pela baixa da conta) e pela forma
    alternativa_descartada: manter bruto com rotulo novo; descontar de quem cancelou
    motivo: "escolha do dono em 2026-12-17 (B-01): a soma das pessoas bate com o total de vendas e ninguem fica negativo"
    status: fechada
    bloqueante: false
---

# Decisões — equipe

> Uma linha por decisão tomada no planejamento (F2 e, excepcionalmente, F3). Formato fixo. Não apague decisões: uma decisão revertida ganha nova linha que cita a anterior.

## Densidade e forma de construção

**Densidade:** completo
**Forma de construção:** entrevista

Não veio de BRIEFING do prodx. O dono escolheu as duas opções direto, sem sugestão anterior.

As premissas de [docs/equipe.md](../../../equipe.md) continuam valendo. As decisões abaixo fecham os pontos que ele deixava abertos. D-17 a D-24 têm o marcador (HIPOTESE): são decisões técnicas que fecham lacunas da F1, e o dono não respondeu a elas uma a uma.

## Decisões

```
D-00 | densidade completo, construcao entrevista | null | confirmado pelo usuario sem sugestao previa
D-01 | 5 PINs errados bloqueiam por 5 min; Admin desbloqueia antes | 15 min ou ate Admin liberar | P-01
D-02 | ao ligar, PIN do Admin primeiro; aparelhos abertos pedem identificacao na proxima acao | so no proximo login | P-02 revista, brecha fechada
D-03 | sessao da pessoa no servidor, teto de 12h no servidor, revogacao imediata | credencial so no navegador | P-03
D-04 | agente de impressao segue so com e-mail do dono | agente identificar pessoa | P-04
D-05 | sangria pede autorizacao, suprimento nao (pelo tipo do movimento) | os dois pedem | P-05a
D-06 | estorno de recebimento do Contas a Receber pede autorizacao | so permissao | P-05b
D-07 | permissoes padrao dos 4 papeis pela tabela da P-06, editaveis | outra divisao | P-06
D-08 | desconto max: Super 20%, Atend 5%, Garcom 0%, Admin livre; configuravel por papel | limites rigidos/fixos | P-07
D-09 | vencida = titulo vencido ha mais de 30 dias, dias configuraveis | qualquer vencido; fixo | P-08 e P-11
D-10 | autoriza quem tem a permissao da acao | Super/Admin fixos; so Admin | P-09
D-11 | com historico so desativa; sem historico exclui | excluir e anonimizar | P-10
D-12 | desligar volta ao atual e guarda tudo; religar restaura | impedir desligar | P-12
D-13 | pronto = testes verdes no banco de teste + homologacao; producao e passo separado | incluir producao | P-13
D-14 | acao e registro de quem fez na mesma transacao | acao sem registro | P-14
D-15 | trocar usuario mantem tela e carrinho; venda no nome de quem fecha | limpar carrinho | P-15
D-16 | lista do modal com todos os ativos; bloqueado avisa | so digitar | P-16
D-17 | ator (id + nome do momento) e autorizador em pedidos e caixa_movimentos | so id | (HIPOTESE) L-03
D-18 | sessao da pessoa independente do JWT do e-mail | pessoa no JWT | (HIPOTESE) L-01
D-19 | rota de PIN com limitador() por Fly-Client-IP + bloqueio por usuario | so bloqueio por usuario | (HIPOTESE) L-02
D-20 | PIN so com hash bcrypt, nunca em log/resposta; atividade nova no ropa.md | hash rapido | (HIPOTESE) L-07 e LGPD
D-21 | vencida, limite A Prazo e limite de desconto checados no servidor | checar so na tela | (HIPOTESE) L-04 e L-05
D-22 | risco residual do memox vira risco conhecido da sprint | bloquear | (HIPOTESE) L-06
D-23 | hardening RLS + revoke nas tabelas novas; migracao so no banco de teste | db push da raiz | (HIPOTESE) convencao do projeto
D-24 | prototipo no Claude Design antes de qualquer tela | implementar direto | (HIPOTESE) portao de design
D-25 | permissoes padrao pela tabela reconstruida na F3 (abaixo) | dono reescrever do zero | F3, tabela da P-06 nao foi gravada
D-26 | autorizacao so quando falta a permissao | segunda pessoa sempre | F3, escolha do dono
D-27 | prototipo aprovado entre a F5 e a F6; telas so com pranchetas aprovadas | parar na F3 para desenhar | F3, escolha do dono
D-28 | pessoa em cookie httpOnly, token opaco so com SHA-256 no banco | token em storage do navegador | (HIPOTESE) D-03 e D-18
D-29 | catalogo de 30 permissoes (abaixo); rotas trocam as strings por area | manter strings por area | (HIPOTESE) premissa tela + acao
D-30 | dias de vencida em config.contasReceber.diasVencida, padrao 30 | coluna nova | (HIPOTESE) D-09
D-31 | runner de integracao com filtro por arquivo | bateria inteira por task | (HIPOTESE) regra 4 do metodo
D-32 | mapa rota para permissao (abaixo); titulo editar/cancelar em receber.estornar | receber.ajustar | F3 retorno, escolha do dono
D-33 | Sair encerra a pessoa tambem | pessoa segue ate 12h | F3 retorno, escolha do dono
D-34 | portao do prototipo = design/canvas/equipe/APROVADO.md | conferir pasta | (HIPOTESE) F5
D-35 | ligar encerra sessoes vigentes | manter | (HIPOTESE) F5, D-02
D-36 | limitador 15 min / 30 por IP; apoio cria sessao direto | sem limite | (HIPOTESE) D-19
D-37 | recuperar PIN com usuarioId de um Admin | qualquer Admin | (HIPOTESE) F5
D-38 | coluna equipe_ligada ausente = false; migrar antes do deploy | so ordem do deploy | (HIPOTESE) regressao anterior
D-39 | schema da tabela abaixo, add column if not exists, advisory lock | prosa livre | (HIPOTESE) F5
D-40 | religar com Admin ativo nao cria Admin nem pede PIN | criar Admin a cada ligar | (HIPOTESE) reauditoria F5, D-12
D-41 | receber_eventos com ator_nome e autorizado_por_id/nome | so auditoria_operacional | (HIPOTESE) reauditoria F5, D-14
D-42 | semente na conta PAINEL_LOJA_EMAIL, plano completo, 4 papeis; PINs em EQUIPE_PIN_* do .env.test | PIN no script | (HIPOTESE) reauditoria F5
D-43 | pranchetas: identificacao, rodape-menu, autorizacao, papeis-permissoes, dias-vencido | nomes livres | (HIPOTESE) reauditoria F5
D-44 | Equipe ligada: botao sensivel visivel a quem ve a tela; sem permissao abre a autorizacao | esconder botao | (HIPOTESE) 3a auditoria F5, D-26
D-45 | rotas isentas usam o dono como ator; Termos nao travam pessoa identificada | exigir conta.credenciais da pessoa | (HIPOTESE) 3a auditoria F5
D-46 | migracao nos testes so por aplicarMigracaoEquipe com advisory lock | DDL por arquivo | (HIPOTESE) 3a auditoria F5
D-47 | total por pessoa liquido, cancelamento desconta de quem recebeu | bruto com rotulo novo; descontar de quem cancelou | dono em 2026-12-17 (B-01)
```

## Tabela de permissões padrão (D-25) e catálogo (D-29)

Aprovada pelo dono na F3, em 2026-12-11. Substitui a tabela da P-06, que não foi gravada. O asterisco marca ação sensível: quem não tem a permissão pode pedir autorização na hora (D-26).

| Tela e ação | Permissão | Admin | Supervisor | Atendente | Garçom |
|---|---|---|---|---|---|
| Dashboard ver | `dashboard.ver` | x | x | | |
| Pedidos ver | `pedidos.ver` | x | x | x | x |
| Pedidos editar | `pedidos.editar` | x | x | x | |
| Pedidos cancelar * | `pedidos.cancelar` | x | x | | |
| PDV vender e comandas | `pdv.operar` | x | x | x | x |
| Mesas operar | `mesas.operar` | x | x | x | x |
| Caixa ver | `caixa.ver` | x | x | x | |
| Caixa receber | `caixa.receber` | x | x | x | |
| Caixa abrir | `caixa.abrir` | x | x | x | |
| Caixa fechar | `caixa.fechar` | x | x | x | |
| Caixa sangria e suprimento * (só a sangria pede autorização, D-05) | `caixa.sangria` | x | x | | |
| Caixa estornar * | `caixa.estornar` | x | x | | |
| Cardápio, categorias e complementos | `cardapio.editar` | x | x | | |
| Estoque ver | `estoque.ver` | x | x | x | |
| Estoque movimentar | `estoque.movimentar` | x | x | | |
| Clientes ver | `clientes.ver` | x | x | x | |
| Clientes editar | `clientes.editar` | x | x | x | |
| Receber ver | `receber.ver` | x | x | x | |
| Receber receber | `receber.receber` | x | x | x | |
| Receber estornar * | `receber.estornar` | x | x | | |
| A Prazo acima do limite ou com conta vencida * | `receber.liberar_credito` | x | x | | |
| Relatórios ver | `relatorios.ver` | x | x | | |
| Configurações | `configuracoes.editar` | x | | | |
| Financeiro ver | `financeiro.ver` | x | | | |
| Financeiro gerenciar | `financeiro.gerenciar` | x | | | |
| Fornecedores | `fornecedores.gerenciar` | x | | | |
| Desconto máximo sem autorização (D-08) | coluna do papel | livre | 20% | 5% | 0% |

Exclusivas do Admin, fora da edição de papéis: `equipe.gerenciar`, `assinatura.gerenciar`, `conta.credenciais`, `conta.excluir`. São 26 permissões editáveis mais estas 4, num total de 30.

## Mapa rota para permissão (D-32)

| Rotas | Permissão |
|---|---|
| `GET /api/receber`, `/api/receber/status`, `/api/receber/clientes*`, `GET /api/receber/baixas/:id`, `GET /api/receber/avulsas/clientes`, `GET /api/receber/avulsas/pedido/:numero` | `receber.ver` |
| `POST /api/receber/baixas`, `POST /api/receber/baixas/:id/imprimir`, `POST /api/receber/avulsas`, `POST /api/receber/avulsas/pedidos/:id` | `receber.receber` |
| `POST /api/receber/baixas/:id/estornar`, `PATCH /api/receber/titulos/:id`, `POST /api/receber/titulos/:id/cancelar` | `receber.estornar` (sensível) |
| `POST /api/mesas/:id/pagar`, `POST /api/mesas/:id/receber-parcial` | `mesas.operar` + `caixa.receber` |
| `PATCH /api/pedidos/:id/pagamento` | `pedidos.editar` + `caixa.receber` |
| `atorPode(req, ...)` de receber nas permissões da comanda (`src/servidor.js`) | `caixa.receber` |
| `painelPode(...)` de vincular pagamento no front (`public/app.js`, `public/contas-receber.js`) | `pedidos.editar` + `caixa.receber` |
| `podeClientes()` no front (`public/app.js`, `public/contas-receber.js`), hoje preso a `configuracoes.editar` | aba Clientes: `clientes.ver` ou `receber.ver`; Editar cliente: `clientes.editar`; Estornar, Editar conta e Cancelar conta: `receber.estornar` ou pedido de autorização (D-44) |
| `permissoes.cancelar` da comanda (`src/servidor.js`) | `pedidos.cancelar`, ou `pdv.operar` com a Equipe ligada (D-44) |
| `GET /api/caixa`, `POST /api/caixa/movimento/:id/reimprimir` | `caixa.ver` |
| `POST /api/caixa/receber/:pedidoId` | `caixa.receber` |
| `POST /api/caixa/movimento` | `caixa.sangria` (sangria com autorização, D-05) |
| `POST /api/caixa/estornar/:pedidoId` | `caixa.estornar` (sensível) |
| `GET /api/caixa/historico`, `GET /api/caixa/:id` | `relatorios.ver` |
| `GET /api/dashboard` | `dashboard.ver` |
| `GET /api/clientes`, `GET /api/clientes/:id` | `clientes.ver` |
| `POST`, `PUT`, `DELETE /api/clientes*` | `clientes.editar` |
| `PUT /api/config`, `/api/bot/conectar`, `/api/bot/desconectar`, `/api/bot/resetar`, `/api/simulador/*` | `configuracoes.editar` |
| `GET /api/status`, `GET /api/config`, `GET /api/cardapio`, `GET /api/cardapio/link`, `GET /api/cardapio/item/:id/vendas` | qualquer pessoa identificada |
| `/api/agente/*` | só o e-mail do dono, sem pessoa (D-04) |
| Demais rotas | mantêm a string atual, que já existe no catálogo; nenhuma rota nem checagem continua com `caixa.movimentar` |

## Schema da migração `20261211120000_equipe.sql` (D-39)

| Tabela | Colunas e regras |
|---|---|
| `equipe_papeis` (nova) | `id uuid pk default gen_random_uuid()`, `empresa_id` FK `empresas` com cascade, `nome text` de 1 a 40, `admin boolean not null default false`, `permissoes text[] not null default '{}'`, `desconto_max_pct numeric(5,2)` nulo (livre) ou de 0 a 100, `criado_em timestamptz default now()`, unique (`empresa_id`, `lower(nome)`) |
| `equipe_usuarios` (nova) | `id uuid pk`, `empresa_id` FK cascade, `papel_id` FK `equipe_papeis` restrict, `nome text` de 1 a 40, `pin_hash text not null`, `ativo boolean not null default true`, `tentativas_pin smallint not null default 0` de 0 a 5, `bloqueado_ate timestamptz`, `criado_em`, `atualizado_em`, unique (`empresa_id`, `lower(nome)`) |
| `equipe_sessoes` (nova) | `id uuid pk`, `empresa_id` FK cascade, `usuario_id` FK `equipe_usuarios` cascade, `token_hash text not null unique`, `criada_em`, `expira_em timestamptz not null`, `encerrada_em timestamptz` |
| `empresas` | `equipe_ligada boolean not null default false` |
| `pedidos` | `criado_por_id uuid`, `criado_por_nome text`, `cancelado_por_id uuid`, `cancelado_por_nome text`, `cancelamento_autorizado_por_id uuid`, `cancelamento_autorizado_por_nome text`, `desconto_autorizado_por_id uuid`, `desconto_autorizado_por_nome text` |
| `caixa_movimentos` | `ator_id uuid`, `ator_nome text`, `autorizado_por_id uuid`, `autorizado_por_nome text` |
| `caixas` | `aberto_por_id uuid`, `aberto_por_nome text`, `fechado_por_id uuid`, `fechado_por_nome text` |
| `receber_eventos` (D-41) | `ator_nome text`, `autorizado_por_id uuid`, `autorizado_por_nome text` (o `ator_id` já existe) |

As três tabelas novas levam o bloco de hardening: `enable row level security` e `revoke all ... from anon, authenticated`. Colunas de ator não têm FK, para o nome sobreviver à exclusão (D-17, D-11). Cancelar item, liberar crédito e desbloquear vão para `auditoria_operacional`, com as chaves novas na whitelist `CAMPOS` (`autorizadoPorId`, `itemIndice`, `clienteId`, `usuarioAlvoId`).

## Pendências

Nenhuma pendência.
