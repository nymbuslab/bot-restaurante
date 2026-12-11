# Histórico de trabalhos anteriores (memox)

Consulta ao índice do memox (`.expx/memoria/indice.json` do checkout principal) por `equipe`, `exigePermissao`, `auditoria_operacional` e `servidor.js`. A proveniência é de cada trabalho; a fonte é o artefato dele.

## Contrato de entrada

| trabalho_id | O que registrou | Risco residual registrado |
|---|---|---|
| `comandas-abertas-mesas` | Comandas abertas do PDV em Mesas, com gates por permissão (`pdv.operar`, `caixa.movimentar`, `pedidos.cancelar`) e caixa fechado ou vencido | "Três tasks de API ficaram bloqueadas sem a suíte de integração executada, e a interface não foi validada em navegador real desktop e mobile" |
| `pdv-balcao-em-aberto` | 10 tasks (1 de capacidade de teste, 3 de backend, 3 de UI, 3 de fechamento) | NÃO DOCUMENTADO no índice |
| `paginacao-pedidos` | 3 tasks em duas sprints | NÃO DOCUMENTADO no índice |
| `extrato-geral-estoque` | Extrato geral de estoque em Relatórios | Índice validado até 5.000 linhas sintéticas, não no volume real |
| `reimpressao-comprovante-caixa` | NÃO DOCUMENTADO no índice | NÃO DOCUMENTADO |

## Contrato de saída

- O que importa para a Equipe: as comandas abertas já usam `operacao.permissoes` vindas do servidor para decidir botões (ver `permissoes-e-rotas.md`), e esse trabalho deixou risco residual de rota sem integração rodada.

## Limites e cotas

NÃO DOCUMENTADO.

## Erros conhecidos e tratamento

NÃO DOCUMENTADO.

## Riscos para a nossa implementação

- Rotas de comandas com porteiro de permissão podem não ter teste de integração do caso negado. A Equipe é o primeiro uso real do caminho "não dono", então esse caminho nunca rodou com um ator de verdade.

## Fonte

`docs/sprintx/features/comandas-abertas-mesas/` (FECHAMENTO e ORQUESTRADOR), `docs/sprintx/features/pdv-balcao-em-aberto/`, `docs/sprintx/features/paginacao-pedidos/`, `docs/sprintx/features/extrato-geral-estoque/`, `docs/sprintx/features/reimpressao-comprovante-caixa/`, via índice do memox, acessado em 2026-12-11.
