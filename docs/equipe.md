# Equipe: usuários, papéis e permissões

> Premissas decididas pelo dono em 2026-12-11, por entrevista. O plano do sprintx
> (decisões, 6 sprints com critérios de aceite e auditoria) está em
> `docs/sprintx/features/equipe/` e está em execução: as sprints 01 e 02 foram concluídas em
> 2026-12-16. O domínio existe em `src/equipe.js`, ainda sem rota, e a tela segue só no
> navegador (`public/equipe.js`, pranchetas aprovadas em `design/canvas/equipe/`).

## Problema

Hoje todo mundo entra com o e-mail do dono e trabalha do início ao fim sem rastro de
quem fez o quê. A Equipe acaba com isso: usuários, papéis e permissões, com o nome de
quem fez gravado nas operações.

## O que já existe no código

- Toda rota recebe `req.ator`. Hoje ele é sempre o dono, com `permissoes: ["*"]`
  (`src/servidor.js`, `exigeAuth`).
- O porteiro `exigePermissao("area.acao")` já protege o caixa, as comandas, o
  recebimento e o cancelamento (`pdv.operar`, `caixa.movimentar`, `pedidos.cancelar`,
  `pedidos.editar`). Quando nega, grava `permissao_negada` em `auditoria_operacional`.
- A tabela `auditoria_operacional` e o `src/auditoria-operacional.js` (`registrar`)
  continuam vivos.
- A tela `public/equipe.js` existe só como layout: adicionar, editar, ativar, excluir
  e renomear funcionam na memória, sem salvar.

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

Fechar caixa **não** pede autorização: quem tem a permissão fecha.

**Rastreio**
- Quem fez aparece nos registros: pedido, venda do PDV, comanda e movimento do caixa
  (ex.: "Cancelado por Ana às 21:14", "autorizado por Bruno").
- Caixa por operador: quem abriu, quem fechou, e o fechamento com o total por operador.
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
