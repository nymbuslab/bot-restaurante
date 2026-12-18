# Equipe: usuários, papéis e permissões

> Premissas decididas pelo dono em 2026-12-11, por entrevista. O plano do sprintx
> (decisões, 6 sprints com critérios de aceite e auditoria) está em
> `docs/sprintx/features/equipe/` foi executado na branch `feature/equipe`, com as seis sprints concluídas.
> Equipe publicada na v192 em 17/12/2026, após a migração `20261211120000_equipe.sql` em produção.
> Caixa com responsável e troca de operador entrou na v193. A homologação autenticada com a conta de
> teste e a operação da cliente seguem registradas em `PROGRESSO.md`. Pranchetas aprovadas e prints
> do implementado em `design/canvas/equipe/`.

## Problema

Hoje todo mundo entra com o e-mail do dono e trabalha do início ao fim sem rastro de
quem fez o quê. A Equipe acaba com isso: usuários, papéis e permissões, com o nome de
quem fez gravado nas operações.

## O que já existe no código

- Toda rota recebe `req.ator` (`src/servidor.js`, `exigeAuth`). Com a Equipe desligada, ou
  nas rotas isentas, é o dono, com `permissoes: ["*"]`. Com a Equipe ligada, é a pessoa
  identificada pelo cookie `equipe`; sem ela, a rota devolve 428 `identificacao_necessaria`.
- O porteiro `exigePermissao("area.acao")` protege as rotas pelo catálogo de
  `public/equipe-permissoes.js` (`caixa.ver`, `caixa.receber`, `caixa.sangria`,
  `caixa.estornar`, `pedidos.cancelar` e as demais). Quando nega, grava `permissao_negada`
  em `auditoria_operacional`. Nas ações sensíveis, `exigePermissaoOuAutorizacao` aceita o
  PIN de quem pode no corpo (`autorizacao: { usuarioId, pin }`).
- Quem fez e quem autorizou ficam gravados na mesma transação da ação: movimentos do caixa,
  pedido (criado, cancelado, desconto autorizado), caixa (aberto e fechado por) e eventos do
  Contas a Receber (`src/equipe-rastro.js`).
- A tabela `auditoria_operacional` e o `src/auditoria-operacional.js` (`registrar`)
  continuam vivos.
- Dados no banco (migração `20261211120000_equipe.sql`): `equipe_papeis`, `equipe_usuarios`
  (PIN só em hash bcrypt, tentativas e bloqueio de 5 minutos) e `equipe_sessoes` (token só em
  hash, 12 horas). A chave `empresas.equipe_ligada` liga e desliga.
- Rotas: `GET /api/equipe/estado`, `POST /api/equipe/ligar` e `POST /api/equipe/desligar`;
  `GET /api/equipe/pessoas` (lista do modal), `POST /api/equipe/identificar`,
  `POST /api/equipe/trocar` e `POST /api/equipe/recuperar-pin` (pede a senha do e-mail da loja);
  pessoas em `/api/equipe/usuarios` (criar, editar, PIN, ativar, desativar, desbloquear, excluir)
  e papéis em `/api/equipe/papeis` (listar, criar, editar, excluir). As rotas de pessoas e papéis
  são só do Admin.
- Tela: aba Equipe com Pessoas e Papéis (`public/equipe.js`, `public/equipe-papeis.js`), modal de
  identificação, "Esqueci meu PIN" e rodapé do menu (`public/equipe-sessao.js`), modal de
  autorização. O cartão de aparelhos do garçom fica com o selo Em breve.
- O nome de quem fez aparece no modal do pedido e na comanda ("Cancelado por Ana às 21:14,
  autorizado por Bruno") e o fechamento do caixa traz o total por operador.
- LGPD: atividade 12 do `docs/lgpd/ropa.md`. PIN e token nunca vão para o log
  (`test/equipe-log-sem-segredo.test.js`).

## Tentativa anterior

A Gestão de equipe completa (funcionários, cargos, PIN, dispositivos, Atividades) foi
construída em setembro e **removida em 2026-11-20** por decisão do dono, antes de
qualquer cliente usar (`supabase/migrations/20261120110000_remover_equipe.sql`;
histórico em `docs/progresso/concluido-2026-T3.md` e no Concluído do `PROGRESSO.md`).
O ponto que travou foi o login principal, que precisa continuar sendo o e-mail do dono.
O desenho abaixo resolve isso: o e-mail abre a loja, e o PIN identifica a pessoa.

## Premissas decididas

**Entrada**
- O login continua com o e-mail do dono. Logo depois abre um modal no centro, com o
  resto do painel desfocado e bloqueado, até a pessoa se identificar.
- No modal: nome (digitado ou escolhido numa lista suspensa no mesmo campo) e PIN.
- O dono também é usuário: papel **Admin**, com PIN próprio. Tudo fica rastreado,
  inclusive o que ele faz.
- A pessoa continua identificada naquele aparelho, mesmo recarregando a página, até
  usar **Trocar usuário** ou passar **12 horas**. Sem bloqueio por inatividade.
- Nome, papel e o botão Trocar ficam no **rodapé do menu lateral**.

**PIN**
- **6 dígitos**, único por pessoa na loja.
- Depois de 5 erros seguidos, aquele usuário fica bloqueado por um tempo; o Admin
  pode desbloquear antes.
- O Admin redefine o PIN de qualquer um. Se o único Admin esquecer o dele, recupera
  pelo link "Esqueci meu PIN", que pede a senha do e-mail do dono.

**Papéis e permissões**
- Já vêm Admin, Supervisor, Atendente e Garçom, com permissões padrão. O dono edita
  as permissões de cada papel e cria papéis novos.
- Detalhe por **tela + ação**: cada tela tem "ver" e, dentro dela, as ações críticas
  separadas (ex.: Caixa: ver, receber, abrir/fechar, sangria/suprimento, estornar).
- O menu lateral mostra só o que a pessoa pode acessar. O servidor recusa o resto.
- Dashboard de lucratividade: `dashboard.ver` permite consultar os indicadores de vendas. `dashboard.lucratividade` permite ver custo, lucro e margem e ordenar produtos por esses indicadores. A permissão é concedida ao Admin e pode ser dada explicitamente a outros papéis, sem alterar os padrões de Supervisor, Atendente ou Garçom. [Contrato da API](dashboard-lucratividade.md).
- **Equipe, Assinatura e Conta** são exclusivas do Admin e não aparecem como
  permissão editável. A loja nunca fica sem um Admin ativo.

**Autorização na hora** (o supervisor digita o PIN dele na tela de quem está usando;
fica gravado quem pediu e quem autorizou):
- cancelar pedido ou item;
- estornar no caixa;
- desconto acima do limite do papel (cada papel tem um % máximo);
- sangria;
- vender A Prazo para cliente com conta vencida;
- vender A Prazo para cliente acima do limite.

Com a Equipe ligada, quem tem permissão de fechar e é responsável pelo caixa fecha diretamente. Fechar o caixa de outra pessoa exige `caixa.assumir` ou autorização por PIN de quem tem essa permissão.

**Rastreio**
- Quem fez aparece nos registros: pedido, venda do PDV, comanda e movimento do caixa
  (ex.: "Cancelado por Ana às 21:14", "autorizado por Bruno").
- Caixa por operador: quem abriu, quem fechou, e o fechamento com o total por operador.
- Caixa com responsável (2026-12-17, depois do teste da cliente): só quem está com o caixa
  movimenta dinheiro. Fechar o navegador e entrar com outra pessoa não dá o caixa a ela: ela
  assume (troca de turno, contando a gaveta) com `caixa.assumir` ou o PIN de quem tem, ou fecha.
  O Admin também segue a regra, sem precisar de outro PIN. Regras em
  [planos-e-frete.md](planos-e-frete.md) (caixa do dia).
- Sem tela de Atividades por enquanto; os eventos continuam gravados.

**Liberação**
- **Opcional**: o dono liga a Equipe. Enquanto não ligar, tudo funciona como hoje.
- Disponível nos **dois planos** (Essencial e Completo).
- O cartão "Aparelhos do app do garçom" continua na tela com o selo **Em breve**, sem o
  aparelho de exemplo e com os botões travados. O app do garçom vem depois que o
  login no painel estiver pronto.

## Pontos para o planejamento resolver

> Resolvidos na descoberta de 2026-12-11. As respostas estão em
> [sprintx/features/equipe/00-DECISOES.md](sprintx/features/equipe/00-DECISOES.md)
> (D-01 bloqueio de 5 min, D-02 virada, D-03 sessão no servidor, D-07 papéis, D-20 LGPD,
> D-24 protótipo).

- Duração do bloqueio depois de 5 PINs errados.
- Permissões padrão de cada papel (a tabela tela × ação).
- Onde o "aparelho" guarda a pessoa identificada (sessão do servidor ou token local) e
  como o teto de 12 horas é aplicado no servidor.
- O que acontece com o dono que já usa o sistema no momento em que liga a Equipe.
- LGPD: nome do funcionário é dado pessoal (`docs/lgpd/ropa.md`); PIN guardado só com
  hash e nunca no log (lacuna L-07 em `docs/stack/LACUNAS.md`).
- Protótipo no Claude Design antes de qualquer tela: modal de identificação, papéis e
  permissões, rodapé do menu e modal de autorização.
