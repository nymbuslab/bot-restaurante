# Auditoria e rastreio de "quem fez"

## Contrato de entrada

- `auditoriaOperacional.registrar(executor, { empresaId, ator, evento, detalhe })` (`src/auditoria-operacional.js`). Exige `empresaId` (lança sem ele). Recebe um executor (`db` ou `client` de transação), então pode gravar dentro da transação da operação.
- `detalhe` passa por uma whitelist de chaves: `funcionarioId, dispositivoId, perfil, ativo, permissao, rota, metodo, tentativas, pedidoId, forma, quantidadeTitulos`; só string, número ou booleano; string cortada em 180 caracteres (`src/auditoria-operacional.js`, `CAMPOS` e `detalheSeguro`).
- A trilha LGPD é outro módulo: `src/auditoria.js` grava `(evento, slug, detalhe)` na tabela `auditoria`, best-effort, sem lançar.

## Contrato de saída

- Tabela `auditoria_operacional`: `id`, `empresa_id` (FK com cascade), `ator_tipo` com CHECK em `('dono', 'funcionario', 'sistema')`, `ator_id text`, `evento` (1 a 80 caracteres), `detalhe jsonb` objeto, `criado_em` (`supabase/migrations/20260915100000_auditoria_operacional.sql:3-11`). Índices por empresa, evento e ator (`:12-14`). RLS ligada e `revoke` de anon/authenticated (`:15-17`).
- Comentário da tabela: retenção mínima de cinco anos; sem PIN, token ou dado pessoal no detalhe (`:18`).

### Onde o "quem fez" já existe hoje

| Registro | Campo | Fonte |
|---|---|---|
| Caixa (abertura) | `caixas.operador text`, texto livre digitado na abertura | `supabase/migrations/20260620130000_caixa_abertura.sql:4`; `src/caixa.js:149-158`; `src/servidor.js:3213` |
| Movimento do caixa | não tem coluna de ator; o comprovante usa `mov.operador` ou o `operador` do caixa | `supabase/migrations/20260620120000_caixa.sql` (`caixa_movimentos`); `src/servidor.js:3255` |
| Cancelamento recebido | `atorId: req.ator.id` passado a `caixa.cancelarRecebido` | `src/servidor.js:2910` |
| Contas a Receber | `ator_id uuid` | `supabase/migrations/20261205160000_contas_receber.sql:51` |
| Financeiro | `ator_tipo` (mesmo CHECK) e `ator_id text` | `supabase/migrations/20260916120000_financeiro.sql:55-56` |
| Fornecedores e financeiro | eventos `fornecedor_criado` e `financeiro_conta_criada` com `ator: req.ator` | `src/servidor.js:2545`, `:2672` |
| Pedidos | NÃO DOCUMENTADO: nenhuma coluna de ator ou de "cancelado por" encontrada nas migrations (grep `cancelado_por`, `criado_por`) | `supabase/migrations/` |
| Caixa (fechamento) | não há `fechado_por`; o fechamento grava `operador` vindo do caixa | `src/caixa.js:690`, `:737` |

## Limites e cotas

- Retenção da `auditoria` (LGPD): 24 meses por padrão (`src/auditoria.js`, `limparAntigos(meses = 24)`).
- Retenção da `auditoria_operacional`: piso de cinco anos (comentário da tabela, migração `20260915100000`, linha 18).

## Erros conhecidos e tratamento

- `registrar` da auditoria operacional **lança** (não é best-effort). Quem chama decide: nas rotas de fornecedor e financeiro ele é chamado com `.catch(() => {})` (`src/servidor.js:2545`, `:2672`); na negação de permissão, com `try/catch` e `console.error` (`src/servidor.js:279-280`).

## Riscos para a nossa implementação

- Mostrar "Cancelado por Ana às 21:14" em pedido, venda do PDV e comanda exige gravar o ator nesses registros, que hoje não têm a coluna.
- "Caixa por operador" e "total por operador no fechamento" (`docs/equipe.md`) exigem ator em cada `caixa_movimentos`, que hoje não tem.
- `caixas.operador` é texto livre; com a Equipe ligada, passaria a vir da pessoa identificada. Com a Equipe desligada, precisa continuar funcionando como hoje.
- Registrar "quem pediu e quem autorizou" cabe no `detalhe` só se as chaves novas entrarem na whitelist `CAMPOS`.
- `ator_id` é `text` em `auditoria_operacional` e financeiro, e `uuid` em Contas a Receber: o id do funcionário precisa caber nos dois.

## Fonte

`src/auditoria-operacional.js`; `src/auditoria.js:1-35`; `supabase/migrations/20260915100000_auditoria_operacional.sql:1-18`; `supabase/migrations/20260620120000_caixa.sql`; `supabase/migrations/20260620130000_caixa_abertura.sql:1-4`; `supabase/migrations/20261205160000_contas_receber.sql:51`; `supabase/migrations/20260916120000_financeiro.sql:55-56`; `src/caixa.js:149-158, 515, 690, 737`; `src/servidor.js:2545, 2672, 2910, 3213, 3255`, acessados em 2026-12-11.
