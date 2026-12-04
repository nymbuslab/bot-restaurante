## Módulo 11: fornecedores-e-financeiro

**Arquivos:** `src/catalogo-alvos-db.js` (124), `src/fornecedores-db.js` (259), `src/financeiro-db.js` (313); `src/auditoria-operacional.js` (15); rotas `/api/fornecedores*` e `/api/catalogo/identificadores` em `src/servidor.js:2236-2360`, `/api/financeiro/*` em `2362-2465`. Migrações `20260916100000_catalogo_alvos`, `20260916110000_fornecedores`, `20260916120000_financeiro`. Planejamento vivo em `docs/estoque-e-custos/`. Testes `test/financeiro-calculos.test.js` e baterias de integração.

**Propósito:** fundação do ERP (Sprints 01 a 04 do programa de estoque e custos): registro-ponte relacional do catálogo, cadastro de fornecedores com identificadores e vínculos, e financeiro com razão imutável. **Em produção, sem tela** (só API); Compras, custo médio e contas a pagar completas são sprints futuras.

### 11.1 Registro-ponte do catálogo (`catalogo_alvos`)

- 🟢 Um **alvo** por coisa que pode ter código, fornecedor ou saldo: produto sem variações vira alvo `produto`; produto com variações vira um alvo `variacao` por opção (o pai não vira alvo).
- 🟢 `sincronizarTx` roda **dentro** da transação de `store.setCardapio` e é **só aditiva**: cria o que falta e nunca apaga (produto removido do jsonb mantém o alvo). Usa um `INSERT … ON CONFLICT DO NOTHING` por alvo, com o índice parcial certo por tipo.
- 🟢 `buscarId(dir, {tipo, produtoId, variacaoId})` resolve o alvo; ausente → `ALVO_NAO_ENCONTRADO` (404).

### 11.2 Fornecedores (`src/fornecedores-db.js`)

| Função | Regra | Conf. |
|--------|-------|-------|
| `criar(dir, dados)` | só `nome` obrigatório (rascunho para criação inline numa compra futura); documento vira só dígitos e `tipo_documento` = `cnpj` se > 11 dígitos, senão `cpf` | 🟢 |
| `atualizar` | merge campo a campo (campo ausente mantém o atual) | 🟢 |
| `arquivar(dir, id, bool)` | soft delete; documento duplicado só é proibido entre ativos | 🟢 |
| `vincularAlvo` | upsert `(empresa, fornecedor, alvo)` com `codigo_fornecedor` | 🟢 |
| `desvincularAlvo`, `sugestoesParaAlvo` | sugestão = fornecedores não arquivados já vinculados ao alvo | 🟢 |
| `definirIdentificadores` | código interno e GTIN por alvo, únicos por empresa | 🟢 |

🟢 Erros de negócio chegam com `.codigo` e a rota mapeia o status: 404 (não encontrado), 409 (duplicado), 400 (nome), 500 genérico sem detalhe.
🟢 **Isolamento por constraint**: todas as FKs entre tabelas do tenant são compostas `(empresa_id, id)`; cruzar fornecedor ou alvo de outra empresa é rejeitado pelo banco.

### 11.3 Financeiro (`src/financeiro-db.js`)

- 🟢 **Separado do caixa do PDV** (D-16): outra tabela, outro dinheiro.
- 🟢 Contas: tipo `geral` \| `banco` \| `caixinha` \| `fornecedor`; arquivada não aceita movimento.
- 🟢 **Saldo na coluna** `contas_financeiras.saldo`, atualizado na mesma transação de cada movimento (nunca `SUM` na leitura). `registrarMovimentoTx` trava a conta `FOR UPDATE`.
- 🟢 **Razão imutável** (D-17): valor e saldo do movimento nunca são editados; correção é linha nova.
- 🟢 Conta nasce com saldo 0 e o saldo inicial entra como movimento `implantacao` na mesma transação (evita saldo dobrado).
- 🟢 **Transferência**: débito na origem + crédito no destino na mesma transação; contas travadas em **ordem crescente de id** (sem deadlock A→B × B→A); par ligado por `vinculo_id` = id do débito (self-link).
- 🟢 **Estorno**: linha nova de sinal oposto com `estorno_de`; estorno de estorno recusado; segundo estorno recusado (`ESTORNO_DUPLICADO`, 409).
- 🟢 **Conciliação manual** (D-18): só metadado (`conciliado`, `conciliado_em`, `conciliado_por_*`), nunca valor.
- 🟢 Ator gravado em cada movimento (`ator_tipo` `dono`/`funcionario`/`sistema`, `ator_id`). Criação de conta, transferência e estorno vão para `auditoria_operacional`.

### 11.4 Rotas

| Rota | Permissão |
|------|-----------|
| `GET/POST /api/fornecedores`, `GET/PUT /api/fornecedores/:id`, `POST …/arquivar`, `POST/DELETE …/vincular`, `GET /api/fornecedores/sugestoes` | `fornecedores.gerenciar` |
| `GET/PUT /api/catalogo/identificadores` | `fornecedores.gerenciar` |
| `GET /api/financeiro/contas`, `GET …/:id`, `GET …/:id/movimentos` | `financeiro.ver` |
| `POST /api/financeiro/contas`, `POST …/:id/arquivar`, `POST …/:id/movimentos`, `POST /api/financeiro/transferencias`, `POST /api/financeiro/movimentos/:id/estornar`, `POST …/conciliar` | `financeiro.gerenciar` |

Todas com gate `exigePdv` (Plano Completo).

### 11.5 Pontos de atenção

- 🟡 **Estorno duplicado concorrente.** `estornar` confere "já estornado" fora da transação e não há índice único em `estorno_de`; dois pedidos simultâneos geram dois estornos do mesmo movimento.
- 🟡 **Tipo do movimento avulso vem do cliente.** `POST /api/financeiro/contas/:id/movimentos` aceita qualquer tipo da lista, inclusive `estorno`, `implantacao` e `transferencia_*`. Dá para gravar "estorno" sem `estorno_de` ou meia transferência sem par, o que quebra a leitura do razão.
- 🟡 `sincronizarTx` faz um INSERT por alvo a cada salvamento do cardápio, dentro da transação travada da empresa; cresce com o tamanho do catálogo.
- 🟡 Alvo de produto apagado nunca some (aditivo por decisão), então `catalogo_alvos` acumula alvos órfãos.
- 🟢 Sem tela: toda a área só existe pela API e pelos testes de integração.
- 🟢 Tabelas com RLS ligado sem policy e grants revogados (padrão do projeto).

---

