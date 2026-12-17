---
expx_schema: 1
expx_tool: sprintx
kind: relatorio_testes
trabalho_id: equipe
atualizado_em: 2026-12-17
---

# Relatório de testes — Equipe

Feature: Equipe (usuários, papéis, permissões, PIN, autorização na hora e rastro de quem fez).
Branch `feature/equipe`, homologação local na porta 3002 contra o banco descartável do
`.env.test`. Data: 2026-12-17.

## 1. Testes automáticos

| Bateria | Comando | Resultado |
|---|---|---|
| Sintaxe | `npm run check` | 303 arquivos sem erro (301 no percurso) |
| Unitária (como no CI) | `npm run test:ci` | 1021/1021 depois das correções de P-03 a P-08 (1006/1006 no percurso) |
| Integração (banco real de teste) | `npm run test:integracao` | 310/310 depois das correções, já com P-01 e P-02 (305/305 no percurso) |

Destaques que verificam o resultado real, não só o status HTTP:

- isolamento entre empresas nas rotas `/api/equipe/*` (`test/integracao/equipe-isolamento.test.js`);
- PIN, senha e token fora do log em identificar, cancelar com autorização e recuperar PIN
  (`test/integracao/equipe-log-sem-segredo.test.js`), com a mutação que loga o corpo da
  requisição reprovando os dois testes;
- cancelamento gravando `cancelado_por_*`, `cancelamento_autorizado_por_*` e `cancelado_em` na
  mesma transação (`test/integracao/equipe-cancelar.test.js`);
- total por pessoa no fechamento (`test/integracao/equipe-fechamento-operador.test.js`);
- Equipe desligada mantendo o painel como antes (`test/integracao/equipe-desligada.test.js`).

## 2. Percurso de tarefa (navegador visível)

Persona: dono de restaurante que liga a Equipe pela primeira vez, cadastra uma atendente e
confere o caixa no fim do turno. Prints em
[design/canvas/equipe/implementado/percurso/](../../../../design/canvas/equipe/implementado/percurso/).

| # | Passo | Resultado | Print |
|---|---|---|---|
| 1 | Entrar com o e-mail da loja e se identificar como Dora (Admin) | ok | — |
| 2 | Desligar a Equipe (confirmação explica que nada se perde) | ok, tela "Equipe desligada" | 01 |
| 3 | Ligar a Equipe | ok, pede identificação na hora | 02 |
| 4 | Adicionar "Carla" como Atendente, com PIN | ok, entra na lista com ação Excluir | 03, 04 |
| 5 | Trocar usuário e entrar como Carla, digitando parte do nome | ok, rodapé mostra Carla · Atendente e o menu encolhe | 05 |
| 6 | Carla vende uma Coca no PDV (PIX) | ok, pedido mostra "Lançado por Carla" | — |
| 7 | Carla cancela o pedido | pede autorização; Bruno (Supervisor) digita o PIN; toasts "Autorizado por Bruno" e "Pedido #39 cancelado" | 06, 07 |
| 8 | Abrir o pedido cancelado | "Cancelado por Carla às 04:19, autorizado por Bruno" | 08 |
| 9 | Carla vende outra Coca em dinheiro | ok | — |
| 10 | Trocar para Bruno e fechar o caixa | ok, relatório com RECEBIDO POR PESSOA | 08b, 09 |
| 11 | No celular (390 px), Bruno abre o caixa de novo | ok, "Operador: Bruno" | 10, 11 |
| 12 | No celular, abrir o pedido cancelado | rastro em duas linhas, legível | 12 |
| 13 | No celular, menu com o rodapé da pessoa | ok | 13 |
| 14 | No celular, Dora desativa Carla (agora com histórico) | ok, Carla vira Inativa com ação Ativar | 14 |

Sem rolagem lateral em 1440 nem em 390 depois da correção do achado P-02.

## 3. Heurísticas de Nielsen

| Heurística | Avaliação |
|---|---|
| 1. Visibilidade do estado | Rodapé do menu mostra quem está usando; selos Ativa/Inativa/Bloqueada; toasts de autorização e cancelamento. Cada movimento do caixa diz quem fez e quem autorizou (P-05, corrigido). |
| 2. Correspondência com o mundo real | Termos do restaurante: PIN, papel, Supervisor, "Quem autoriza". O modal de autorização diz o pedido: "Cancelar pedido #41" (P-08, corrigido). |
| 3. Controle e liberdade | Trocar usuário sempre à mão; Voltar e Esc no modal de autorização; desligar a Equipe não apaga nada e diz isso. |
| 4. Consistência | Modais de confirmação, máscaras de PIN e botões seguem o padrão do painel. O fechamento mostra quem abriu e quem fecha (P-07, corrigido). |
| 5. Prevenção de erros | Único Admin ativo sem ação de remover; pessoa com histórico só é desativada; papel com alteração não salva pede confirmação. |
| 6. Reconhecer em vez de lembrar | Lista de nomes no modal de identificação, com busca pelo início do nome. |
| 7. Flexibilidade | PIN completo envia sozinho; setas nas abas de Pessoas e Papéis. |
| 8. Estética minimalista | Telas seguem as pranchetas aprovadas; o cartão de aparelhos fica discreto com o selo Em breve. |
| 9. Recuperação de erros | PIN errado diz quantas tentativas restam; bloqueio explica o que fazer; "Esqueci meu PIN" pela senha da loja. |
| 10. Ajuda | Textos curtos de apoio no modal ("Fica gravado quem pediu e quem autorizou"). Sem ajuda própria da Equipe na central de Ajuda. |

## 4. Problemas encontrados

| Id | Problema | Gravidade | Situação |
|---|---|---|---|
| P-01 | Depois de se identificar, o modal reabria sozinho: uma consulta automática que saiu antes da identificação voltava com 428 e abria o modal de novo | Alta | **Corrigido.** `comIdentificacao` só repete a requisição quando alguém se identificou depois do envio. Teste novo em `test/equipe-sessao.test.js` falhou antes e passa; 4 trocas seguidas no navegador sem reabrir |
| P-02 | Rolagem lateral na página com o modal de identificação aberto (o desfoque fazia a gaveta de Mesas contar na largura) | Baixa | **Corrigido** com `body.eq-identificando { overflow: hidden; }` |
| P-03 | "RECEBIDO POR PESSOA" soma o bruto: Carla aparece com R$ 6,00 quando o total de vendas é R$ 3,00 por causa de um cancelamento | Média | **Corrigido** (D-47, B-01): cancelamento e estorno descontam de quem recebeu a venda |
| P-04 | "Quem autoriza" lista também quem não tem a permissão (Ana e Gil) | Média | **Corrigido:** `GET /api/equipe/pessoas?acao=` filtra pela mesma régua do autorizar; lista vazia explica que é preciso ajustar os papéis |
| P-05 | Lista de movimentos do caixa não mostra quem fez cada um (o dado já está gravado) | Média | **Corrigido:** "por Ana" em cada linha; a venda cancelada mostra quem cancelou e quem autorizou |
| P-06 | Campo Operador da abertura de caixa vem com o nome da loja com a Equipe ligada | Baixa | **Corrigido:** vem com a pessoa identificada; sem Equipe, o nome da loja como antes |
| P-07 | Chip do modal de fechamento mostra quem abriu (Dora) quando outra pessoa fecha | Baixa | **Corrigido** no modal e no relatório impresso: "Aberto por Bruno, fechado por Dora" |
| P-08 | Modal de autorização diz "Ação: Cancelar" sem o número do pedido | Baixa | **Corrigido:** o 403 traz o alvo e o modal diz "Cancelar pedido #41" (também item e estorno) |

Fora da Equipe, anotados: Esc não fecha o modal de detalhe do pedido; `/api/assinatura/cartoes`
responde 503 na homologação por falta do Stripe local.

Nenhum problema crítico ou alto aberto.

## 5. Correções de P-03 a P-08 (2026-12-17)

Pedidas pelo dono depois do percurso. Cada uma ganhou teste antes da correção, que falhou e
depois passou.

| Id | Testes |
|---|---|
| P-03 | `test/caixa-por-operador.test.js` (3 novos: cancelamento, estorno de conta, dedução sem venda no caixa) e integração "Ana vende duas, Bruno cancela uma" |
| P-04 | `test/equipe-autorizadores.test.js` (4 novos), `urlAutorizadores` em `test/equipe-autorizacao-front.test.js` e integração da lista filtrada (com 400 para ação desconhecida) |
| P-05 | `textoMovimento` e a linha condensada em `test/equipe-rastro-front.test.js`; integração do extrato com `atorNome` e `autorizadoPorNome` |
| P-06 | `operadorPadraoCaixa` em `test/equipe-rastro-front.test.js` |
| P-07 | `textoOperadores` e o relatório em `test/caixa-por-operador.test.js`; a regra igual no app.js; integração "Aberto por Bruno, fechado por Dora" |
| P-08 | `textoAcao` com alvo em `test/equipe-autorizacao-front.test.js`; integração do 403 com o número do pedido |

Conferido no navegador visível (prints `correcao-01` a `correcao-06` na mesma pasta do percurso):

- Ana (Atendente) cancela o pedido #41: o modal diz "Cancelar pedido #41" e oferece só Bruno e
  Dora; Bruno autoriza.
- Caixa em 1440: a venda cancelada mostra "por Ana" e "Cancelado: R$ 3,00 por Ana, autorizado
  por Bruno".
- Dora fecha o caixa aberto pelo Bruno: o modal e o relatório dizem "Aberto por Bruno, fechado
  por Dora"; RECEBIDO POR PESSOA Ana R$ 3,00, igual ao total de vendas.
- Em 390: a abertura do caixa vem com "Dora" no Operador; o modal de autorização mostra
  "Cancelar pedido #45" sem rolagem lateral.
- A lista de movimentos do caixa continua escondida no celular, como já era antes
  (`.cx-painel-mov { display: none; }` no CSS existente); o "por Fulano" foi conferido só em 1440.
- Durante a conferência, a primeira versão do P-07 não aparecia no modal porque o painel não
  carrega `relatorio-caixa.js`; a regra foi copiada para o app.js, com teste que compara as duas.
