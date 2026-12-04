## Módulo 9: mesas-e-comandas

**Arquivos:** `src/mesas.js` (49, puro), `src/mesas-db.js` (681); rotas `/api/mesas/*` em `src/servidor.js:3160-3585` (`detalheMesa`, `taxaServicoPadrao`, `alertaParadaMin`, `bloqueiaMesaSeVencido` em `2997`); comandas abertas `/api/comandas/*` em `2528-2750` (`estadoOperacionalComandas`, `acrescentarItensPedido`); consultas `pedidos.listarComandasAbertas`/`lerComandaAberta` (`src/pedidos.js:162-190`); impressos `Comanda.montarPreConta`/`montarComprovante`/`montarCozinha` (`public/comanda.js`); front aba Mesas / Comandas em `public/app.js` (`~7470-8840`). Migrações `20260628120001_revert_mesas`, `20260628130000_mesas`, `20260701120000_mesas_pessoas`, `20260716130000_rls_hardening_3`. Testes `test/mesas*.test.js`, `test/comanda*.test.js`, `test/comandas-*.test.js`.

**Propósito:** salão presencial (Plano Completo, gate `temPdv`). Duas coisas na mesma aba: **mesas físicas** (sessão aberta, rodadas, taxa de serviço, pagamento parcial e final, transferência) e **comandas abertas do PDV** (pedidos `origem='pdv'`, `tipo_entrega='Comanda'`, a receber).

### 9.1 Máquina de estados da mesa

```
livre --abrir--> ocupada --solicitar-conta--> pediu_conta --fechar-conta--> fechando
  ^                 ^  \______________fechar-conta_____________________________/|
  |                 |                                                           |
  |                 +------------------- reabrir (pediu_conta|fechando) --------+
  +------- pagar (só de pediu_conta|fechando) / cancelar (qualquer) / transferir tudo
```

- 🟢 CHECK no banco: `status ∈ {livre, ocupada, pediu_conta, fechando}`.
- 🟢 Lançar rodada só em `ocupada` (rota e de novo dentro da transação de `lancarItens`, com `FOR UPDATE` na mesa).
- 🟢 `pagar` exige `pediu_conta` ou `fechando`: esses estados bloqueiam lançamento, então nada entra entre a validação do total e a liberação.
- 🟢 Cancelar item é recusado em `fechando` ("Reabra a mesa").

### 9.2 Sessão da mesa (fronteira por `aberta_em`)

🟢 A mesma mesa serve clientes diferentes no dia. `DA_SESSAO` (`src/mesas-db.js:37`) recorta tudo pela abertura atual: `recebido_em IS NULL AND status <> 'cancelado' AND m.aberta_em IS NOT NULL AND p.criado_em >= m.aberta_em`. Vale para listagem, detalhe, consumo, lançamento, fechamento, cancelamento e transferência. Recebimentos da mesa usam `caixa_movimentos.criado_em >= aberta_em`.
🟢 Pedido que sobrou de sessão antiga não some: fica na aba Pedidos como a receber (e por isso barra o fechamento do caixa).
🟢 `transferir` recua o `aberta_em` do destino até o pedido mais antigo movido (só no "mover", não no "juntar"), senão a conta transferida cairia fora do recorte.

### 9.3 Funções

| Função | Regra | Conf. |
|--------|-------|-------|
| `calcularTotalMesa(pedidos, pct)` | soma `total` dos pedidos não cancelados; taxa de serviço `pct` preso em 0..100; total = subtotal + taxa | 🟢 |
| `dividirIgualitario(total, n)` | reparte em centavos; o resto vai para as primeiras pessoas; a soma fecha no total; `porPessoa` sai como faixa `{min, max}` | 🟢 |
| `precoLinha(item)` | (base + opcionais + variações) × qtd | 🟢 |
| `criarEmLote(dir, nomes)` | até 50 nomes, ≤ 20 caracteres, duplicado ignorado (`UNIQUE empresa_id, nome`) | 🟢 |
| `remover` | só mesa `livre` | 🟢 |
| `abrir(dir, id, taxa, pessoas)` | fotografa a taxa vigente (`config.mesas.taxaServico`, padrão **10%**); pessoas 1..99 | 🟢 |
| `lancarItens` | 1 pedido por sessão (open check): acumula itens e total no pedido `novo` da sessão ou cria um (`origem='mesa'`, `tipo_entrega='Balcão'`, cliente `Mesa X`) | 🟢 |
| `receberParcial` | movimentos `recebimento` com `mesa_id` e sem `pedido_id`; não muda o status | 🟢 |
| `finalizarFechamento` | insere pagamentos, grava `pagamento`/`pagamento_resumo` das formas da sessão nos pedidos, marca recebidos **só os da sessão** e não cancelados, libera a mesa | 🟢 |
| `cancelar(dir, id, {devolver})` | recusa se a sessão já tem recebimento; devolve estoque por pedido; pedidos viram cancelados; mesa livre; auditoria `mesa_cancelada` quando havia consumo | 🟢 |
| `cancelarItem` | recalcula o total do pedido pelos itens; recusa se o total da mesa ficaria abaixo do já recebido; pedido sem itens vira cancelado | 🟢 |
| `transferir(origem, destino, pedidoIds)` | destino sem comanda aberta → **move** e renomeia `cliente`; destino com comanda → **junta** itens/total e **apaga** os pedidos de origem; origem sem pedido da sessão vira livre; auditoria `mesa_transferida` | 🟢 |

### 9.4 Rotas de mesa

| Rota | Permissão | Regra extra |
|------|-----------|-------------|
| `GET /api/mesas`, `GET /api/mesas/:id` | `mesas.operar` | lista com `ultimoPedidoEm` para o alerta "mesa parada" (`config.mesas.alertaParadaMin`, padrão 30, 0 desliga, máx 600) |
| `POST /api/mesas/config` | `mesas.operar` | cria em lote e/ou salva taxa e alerta |
| `POST /api/mesas/:id/abrir`, `/pedido` | `mesas.operar` | **caixa vencido bloqueia** (`bloqueiaMesaSeVencido`, que em erro também bloqueia) |
| `POST /api/mesas/:id/pedido` | `mesas.operar` | `recalcularVenda` + `validarEstoque` + baixa atômica + via da cozinha (`mesa-cozinha`) |
| `solicitar-conta`, `fechar-conta`, `reabrir`, `pessoas` | `mesas.operar` | transições da 9.1 |
| `imprimir-conta` | `mesas.operar` | pré-conta não fiscal (`mesa-conta`) |
| `receber-parcial` | `mesas.operar` + `caixa.movimentar` | forma permitida; soma ≤ falta + 0,01; comprovante parcial |
| `pagar` | `mesas.operar` + `caixa.movimentar` | recebido + agora ≥ total − 0,01; comprovante final com troco somado por forma |
| `cancelar`, `cancelar-item` | `mesas.operar` + `pedidos.cancelar` | |
| `transferir/:destinoId` | `mesas.operar` | |

🟢 Caixa vencido = modo **"só fechar"**: não abre mesa nem lança, mas recebe, fecha e cancela. É o que desfaz o impasse "caixa não fecha com mesa aberta / mesa não abre com caixa vencido".
🟢 Mesa não tem desconto: o `pagar` não afrouxa a validação com `b.desconto`.

### 9.5 Comandas abertas do PDV

- 🟢 Lista **sem filtro de data**, mais antigas primeiro: `origem='pdv' AND tipo_entrega='Comanda' AND recebido_em IS NULL AND status <> 'cancelado'`.
- 🟢 `estadoOperacionalComandas` devolve `caixaAberto` (aberto e não vencido), `caixaVencido` e permissões calculadas para o ator: `ver`/`acrescentar`/`imprimir` = `pdv.operar`, `receber` = `caixa.movimentar`, `cancelar` = `pedidos.cancelar` (dono tem tudo).
- 🟢 `POST /api/comandas/:id/itens` exige caixa aberto e não vencido e só então delega a `acrescentarItensPedido` (a mesma rotina de `POST /api/pedidos/:id/itens`, que não tem esses gates; ver pedidos-e-clientes).
- 🟢 Pré-conta da comanda exige `temImpressao`; sem taxa de serviço.
- 🟢 Recebimento pelo `POST /api/caixa/receber/:id` comum, que recusa Comanda com caixa vencido.

### 9.6 Pontos de atenção

- 🟡 **Pagamento parcial concorrente pode passar do total.** `receber-parcial` calcula "falta" fora de transação e `receberParcial` não trava a mesa; dois pagamentos simultâneos leem a mesma falta e entram os dois. O `pagar` valida na rota e `finalizarFechamento` trava a mesa, mas não revalida a soma.
- 🟡 `receberParcial` e `finalizarFechamento` usam `caixa.caixaAberto` fora da transação (mesma janela do estorno/cancelamento no módulo caixa).
- 🟡 **Juntar contas apaga pedidos** (`DELETE FROM pedidos`). Os movimentos de estoque amarrados aos pedidos apagados perdem o vínculo ou seguem para um id inexistente, conforme a FK (ver estoque-e-insumos).
- 🟡 A auditoria da transferência marca `juntou` só quando o destino estava `ocupada`; destino em `pediu_conta` também junta.
- 🟡 `cancelarItem` recalcula o total pelos itens e ignora o `total` gravado; se algum dia a rodada tiver ajuste fora dos itens, o recálculo diverge.
- 🟡 `qr_code_token` e `salvarQrToken` existem, mas nenhuma rota usa (resto do QR de mesa).
- 🟢 Tabela `mesas`: RLS ligado sem policy e grants revogados (`rls_hardening_3`).

---

