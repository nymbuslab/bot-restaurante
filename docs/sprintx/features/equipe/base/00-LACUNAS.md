# Lacunas da base — equipe

Uma linha por item procurado e não encontrado, com onde se procurou.

| # | Área (arquivo) | Lacuna | Onde procurei |
|---|---|---|---|
| L-01 | `autenticacao-e-ator.md` | Duração exata do access token do Supabase (o código só diz "~1h" em comentário) | `public/app.js:6`, `src/servidor.js:586`, `supabase/config.toml` não lido, `.env.example` |
| L-02 | `autenticacao-e-ator.md` | Valores de janela e máximo de `loginLimiter` e `refreshLimiter` não foram lidos nesta ingestão | `src/servidor.js:124-131` (só a chave do limitador) |
| L-03 | `auditoria-e-rastreio.md` | Nenhuma coluna de ator ou de "cancelado por" em `pedidos`, e nenhuma em `caixa_movimentos` | grep `cancelado_por`, `criado_por`, `ator_id`, `operador` em `supabase/migrations/` |
| L-04 | `acoes-sensiveis.md` | A venda A Prazo não checa título vencido do cliente; não existe a regra "conta vencida" na venda | `src/contas-receber.js:149-160` (`prepararVenda`), `:412-431` |
| L-05 | `acoes-sensiveis.md` | Não existe limite de desconto (nem por loja nem por papel); o único teto é o subtotal | `src/pdv.js:84-90`, `src/servidor.js:3430` |
| L-06 | `historico-trabalhos-anteriores.md` | Risco residual ausente no índice do memox para `pdv-balcao-em-aberto`, `paginacao-pedidos` e `reimpressao-comprovante-caixa` | `.expx/memoria/indice.json` |

Sem `BRIEFING.md` do prodx para esta feature: densidade e forma de construção ficam `NÃO SUGERIDO` e a F2 pergunta do zero (não é lacuna, é ausência de sugestão).
