---
expx_schema: 1
expx_tool: sprintx
kind: decisoes
trabalho_id: equipe
densidade: completo
modo_construcao: entrevista
atualizado_em: 2026-12-11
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
```

## Pendências

Nenhuma pendência.
