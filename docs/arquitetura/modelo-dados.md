# Modelo de dados e máquina de estados

## Modelo de dados

**Categoria** (no `cardapio.categorias` jsonb): `{ id, nome, itens[], ativo }`. `ativo:false`
esconde a categoria (e seus itens) do cardápio web e do PDV **sem excluir** (filtro em
`projetarCardapio`/`recalcularItens` e `pdvCategorias`); `ativo` ausente = ativa. Gerida na tela
**Cadastros → Produtos → Categorias** (criar/renomear/ativar-desativar; excluir só sem itens).

**Item do cardápio** (dentro do `cardapio` jsonb da `empresas`):
```jsonc
{ "id": 10, "nome": "Marmitex P", "preco": 18.0, "desc": "...",
  "disponivel": true,
  // grupos = VÍNCULO com a biblioteca (as opções moram em cardapio.grupos).
  // É a ÚNICA fonte de opção do item; a regra aqui sobrescreve a padrão do grupo.
  "grupos": [{ "id": "g_ab12", "obrigatorio": true, "min": 1, "max": 1 }],
  // variacoes = opções com PREÇO e ESTOQUE próprios (ex.: sabores de refrigerante)
  "variacoes": [
    { "id": "v_ab12", "nome": "Coca-Cola", "preco": 6.0, "estoque": 12, "estoqueMinimo": 2 }
  ] }
```
**Item sem vínculo não tem opção nenhuma.** Os campos do formato antigo (`composicao` estruturada e
`opcionais` em texto) ainda podem estar no jsonb de produtos nunca reeditados, mas **ninguém mais os
lê**: nem a projeção pública, nem o recálculo do pedido, nem o PDV, nem o modal do cardápio web.
**Salvar o cardápio apaga os dois campos** (`PUT /api/cardapio`), então o resto some conforme o dono
usa o sistema. A regra vale em toda a stack para o dono não vender o que acha que apagou.

### Biblioteca de complementos (`cardapio.grupos` + `item.grupos`)

Formato **atual**: as opções são cadastradas **uma vez por empresa** e reaproveitadas em vários
produtos. A biblioteca mora em `cardapio.grupos`; o produto guarda só o **vínculo**.

```jsonc
// cardapio.grupos — biblioteca do tenant
[{ "id": "grp_m1a2", "nome": "Guarnição",
   "padrao": { "obrigatorio": true, "min": 2, "max": 2 },
   "opcoes": [ { "id": "op_a1", "nome": "Arroz", "preco": 0 },
               { "id": "op_b2", "nome": "Bacon", "preco": 3.5 } ] }]

// item.grupos — vínculo do produto (regra opcional, sobrescreve o padrão do grupo)
[{ "id": "grp_m1a2", "obrigatorio": true, "min": 1, "max": 1 }]
```

- **`tipo` separa duas coisas diferentes**, e é ele (não o preço da opção) que decide a regra:
  - **`composicao`** — o que vai DENTRO do prato. O cliente **escolhe** entre as opções (rádio se
    `max === 1`, caixa de seleção nos demais). **Sem preço** (normalizar zera) e **sem quantidade**;
    `min`/`max` contam **escolhas**. Sai no pedido em `composicao`.
  - **`complemento`** — o extra que ele **acrescenta**. Tem preço e **quantidade livre** (stepper);
    `max` conta **unidades** (0 = sem limite) e `obrigatorio`/`min` não se aplicam. Sai em `opcionais`
    com `qtd`. É como o formato antigo sempre funcionou; o tipo devolve isso ao modelo novo.
  - Grupo sem `tipo` (dado antigo) é inferido pelo preço, na leitura e na avaliação, então opção paga
    nunca cai na composição e sai de graça.
  - A escolha do cliente aceita `opcoes: ["op_a1"]` (composição) ou `opcoes: [{ id, qtd }]` (complemento).
- **As opções moram no grupo; a regra efetiva mora no vínculo.** Sem regra no vínculo vale o
  `padrao` do grupo. É isso que deixa Marmitex P/M/G usarem a mesma lista escolhendo 1, 2 e 3.
- **`id` de grupo e de opção é estável**: renomear não gera id novo. É a âncora da futura ficha
  técnica de Insumos, e por isso o painel preserva ids ao salvar (só opção nova ganha um).
- **Regra de leitura: só a biblioteca vale.** Item sem vínculo resolvido **não tem opção nenhuma**,
  nem na projeção pública nem no recálculo (web e PDV). Os campos antigos `composicao`/`opcionais`
  continuam gravados em itens não editados, mas **ninguém os lê**. Havia um fallback para eles, e ele
  foi removido: apagar um grupo da biblioteca fazia o produto voltar a mostrar a opção antiga, então
  o dono achava que tinha apagado e o cliente seguia comprando. Salvar o produto no painel descarta
  os campos antigos.
- **A saída do pedido não mudou.** Opção com preço 0 vira `composicao: [{ grupo, itens:[nome] }]`;
  opção com preço vira `opcionais: [{ nome, preco, qtd }]`. Comanda, `itens_venda`, relatórios e
  pedidos antigos não sabem que a biblioteca existe.
- **O cliente envia ids**, não nomes: `grupos: [{ grupo: "grp_m1a2", opcoes: ["op_a1"] }]` no pedido
  do cardápio web, na venda do PDV e no lançamento para mesa. O servidor recalcula por eles.
- Helpers puros em `public/grupos.js`: `normalizarBiblioteca`, `resolverGrupos` (expande o vínculo
  aplicando a regra efetiva), `avaliarEscolhas` (valida e devolve `composicao`/`opcionais`/`addUnit`)
  e `converterCardapio` (usado pela migração).
- **Conversão:** `npm run converter-complementos` simula e `-- --aplicar` grava. Monta a biblioteca a
  partir de `composicao`/`opcionais` de cada item, deduplicando grupos iguais e marcando o `tipo` pela
  origem. Tenant que já tem biblioteca é pulado (idempotente). O script não apaga os campos antigos,
  mas **isso não é mais um plano B**: como nada os lê, desfazer a conversão exigiria reescrever código.
  Aplicada em produção em 2026-08-10 (2 tenants, 7 grupos, 4 produtos).
- Telas: **Cadastros → Produtos → Complementos** (biblioteca) e a aba **Complementos** do editor do
  produto (vínculos, ordem e regra por produto).

`variacoes` (opcional) é um **array** `[{ id, nome, preco, estoque?, estoqueMinimo? }]` — opções com
**preço e estoque próprios** (ex.: "Refrigerantes 350ml" com vários sabores). O cliente escolhe
**várias com quantidade** (somam no preço; o card mostra **"a partir de R$ X"** = menor preço entre as
disponíveis); item com variações pode ter **preço base 0** e exige **≥1 escolha**. Cada variação **dá
baixa no próprio estoque** (chave `item.id::variacao.id`), atômica via `store.baixarEstoqueTx` (o
`FOR UPDATE` no tenant já cobre, pois moram no mesmo jsonb). Helpers puros em `public/variacoes.js`
(`normalizarVariacoes`/`precoAPartir`/`avaliarVariacoes`/`todasEsgotadas`) + baixa por opção em
`public/estoque.js`; o **servidor valida/recalcula** (cardápio web + PDV). A projeção pública expõe
`{ id, nome, preco, esgotado }` + `precoAPartir` (**não vaza a contagem**). Sem migração (mesmo jsonb).
`estoque` vazio = ilimitado; `0` = esgotado; variação é sempre "un" (não suporta kg).

**Tabela `pedidos`** (Postgres/Supabase, uma só, isolada por `empresa_id`):

```text
id (bigint), empresa_id (uuid→empresas), numero (sequencial por empresa; índice
único parcial `pedidos_empresa_numero_unico` em (empresa_id, numero) — rede de
segurança contra duplicata sob corrida, além do lock FOR UPDATE em runtime),
status, cliente, telefone, chat_id, tipo_entrega, endereco,
pagamento (a FORMA: Dinheiro/PIX/Cartão de Crédito/Cartão de Débito. Vazio quando a
  venda foi dividida entre formas — escolher uma seria inventar informação num
  registro financeiro. Linhas antigas podem trazer grafia fora do vocabulário atual),
pagamento_resumo (text; como foi pago DE FATO, com valor por forma:
  "PIX R$ 20,00 · Dinheiro R$ 5,00". NULL enquanto o pedido não foi recebido.
  Escrito por receberPedido, venderLocal e fecharMesa, sempre via
  `pdv.resumoPagamento`. É o que o cupom e o card do pedido mostram; a forma pura
  é o que o painel usa para pré-selecionar o recebimento. Até 2026-08-24 as duas
  informações dividiam a coluna `pagamento`, e o `indexOf` que pré-seleciona a
  forma nunca casava com um resumo, caindo calado na primeira forma da lista),
taxa_entrega, itens (jsonb), total, observacao, criado_em (timestamptz),
avisado_em, recebido_em (timestamptz; null = a receber — usado pelo Caixa),
desconto (numeric; abatido na venda — usado pelo PDV; web fica 0),
impresso_em (timestamptz; null = ainda não impresso pelo agente de impressão desktop),
reservado_em / reservado_por (timestamptz / text; CLAIM do agente — o poll reserva os
  pendentes atomicamente [FOR UPDATE SKIP LOCKED] por id de sessão do agente; reserva
  expira em 30s. Evita 2 agentes do mesmo tenant imprimirem a mesma comanda. Mesma dupla
  de colunas em `impressao_fila`),
troco_para (numeric; só no cardápio web e só em dinheiro: quanto o cliente vai
  entregar em mãos. NULL = não pediu troco. Guarda o que ele dá, não o que volta —
  o troco a devolver é `troco_para - total`, calculado na hora de mostrar, para não
  congelar uma conta que o pedido ainda pode mudar por cancelamento de item),
origem (text 'web' | 'pdv' | 'mesa'; de onde o pedido entrou — escopa o alerta de
  "novo pedido" e a impressão do agente ao 'web', e dá o "Canal" na lista de Pedidos)
```
`tipo_entrega` = `Entrega` | `Retirada` | `Balcão` | **`Comanda`**. Novos pedidos de
**Retirada** entram pelo cardápio web. No **PDV** (`origem='pdv'`), **Balcão** nasce com
`recebido_em` (paga na hora, cai no caixa), e **Entrega/Comanda** nascem
**a receber** (`recebido_em` nulo — recebimento feito depois em Pedidos). **Comanda** é o pedido "em
aberto": o PDV abre sem cobrança nem cupom (D-14), e itens são acrescentados depois por
`acrescentarItens` (`src/pedidos.js`, rota `POST /api/pedidos/:id/itens` — via de cozinha só da
rodada nova), fechando pelo "Receber pagamento" já existente. No PDV o `total`
é o líquido (subtotal − `desconto`).
Colunas em snake_case no banco; `pedidos.js` mapeia para camelCase (`tipoEntrega`,
`criadoEm`, etc.) que o painel/bot esperam. `avisado_em` = timestamp do aviso
"pedido pronto" (null se não avisado). `observacao` = observação do **pedido** (informada
no checkout do cardápio web; é PII e é limpa na retenção).

**Tabela `itens_venda`** (projeção RELACIONAL dos itens vendidos — Fase 1 da normalização):

```text
id (bigint), empresa_id (uuid→empresas), pedido_id (bigint→pedidos ON DELETE CASCADE),
numero (nº do pedido, conveniência), origem, item_id (referência SOLTA ao cardápio, SEM FK),
descricao (nome COMO VENDIDO — snapshot), unidade ('un'|'kg'), qtd (numeric, decimal p/ kg),
preco_unit (base), adicionais (opcionais+variações por unidade), subtotal ((preco_unit+adicionais)×qtd),
opcionais/variacoes/composicao (jsonb — extras de display), observacao, criado_em (= do pedido),
custo_unitario (numeric, anulável), custo_total (numeric, anulável)
```

Cada item vendido em **colunas** (indexável/agregável: `GROUP BY descricao`, etc.) para
**relatório/BI**, sem desaninhar o `pedidos.itens` jsonb. **Não é fonte da verdade nem dual-write:**
é uma **projeção** de `pedidos.itens` mantida por **trigger** `trg_sync_itens_venda`
(`AFTER INSERT OR UPDATE OF itens ON pedidos` → função `sync_itens_venda()` apaga+reinsere as linhas
do pedido). Cobre todos os caminhos (PDV/web/mesa/cancelamento de item) sem tocar no código do app;
o jsonb segue como snapshot operacional (impressão/recálculo). `descricao`/`preco_unit` são snapshot;
`item_id` não tem FK (o cardápio é jsonb em `empresas.cardapio`, editável/arquivável). Migração
`20260704120000_itens_venda.sql` (tabela + função + trigger + backfill). Reporte de vendas líquidas
filtra cancelados por join em `pedidos.status`.

A migração `20261218130000_dashboard_custos_venda.sql`, aplicada em produção em 18/12/2026, acrescenta a fotografia privada `pedidos.custos_venda`, um array JSONB de custos unitários alinhado aos itens. O servidor chama `fotografar_custos_venda` na inserção do pedido, calculando os custos no catálogo do próprio estabelecimento. Mantém o alinhamento ao incluir ou cancelar itens e ao juntar contas de mesas. A projeção relacional copia o custo unitário e calcula o total por quantidade. Custos desconhecidos e registros antigos permanecem nulos. As tabelas têm acesso direto negado a `anon` e `authenticated`. Consulte [dashboard de lucratividade](../dashboard-lucratividade.md).

**Tabela `empresas`** (Postgres/Supabase):

```text
id (uuid), user_id (uuid→auth.users), slug, nome, email, ativo, plano,
config (jsonb), cardapio (jsonb), criado_em (timestamptz),
termos_aceitos_em (timestamptz), termos_versao (text)
```
A **senha não fica aqui** — vive no Supabase Auth (`auth.users`, bcrypt). `config` e
`cardapio` são os antigos `config.json`/`cardapio.json`. Colunas de billing
(`assinatura_status`, `trial_ate`, `proxima_cobranca`, `stripe_customer_id`,
`stripe_subscription_id`) — ver [assinatura-stripe.md](../assinatura-stripe.md). **`plano`**
(`essencial|completo`, default essencial) é o plano comercial — gating de features por plano
(ver [planos-e-frete.md](../planos-e-frete.md)). **`termos_aceitos_em`/`termos_versao`** registram o
aceite de Termos/Privacidade no cadastro (prova de consentimento — ver [lgpd/](../lgpd/README.md)).

**Tabela `stripe_eventos_processados`**: `evento_id` (text, chave primária) e
`processado_em` (timestamptz). O webhook grava o evento na mesma transação da
reconciliação. A tabela tem RLS ativa e os papéis `anon` e `authenticated` ficam sem acesso.

**Tabela `auditoria`** (trilha LGPD Art. 37): `id (bigserial), evento (text), slug (text),
detalhe (jsonb), criado_em (timestamptz)`. Registra eventos sensíveis (`conta_criada`,
`dados_exportados`, `conta_excluida`); o `slug` é **texto sem FK** → o registro **sobrevive à
exclusão** da conta. Sem PII no `detalhe`. Escrita best-effort em `src/auditoria.js`.

**Gestão de equipe (removida em 2026-11-20):** o produto teve uma feature de
funcionários com usuário/senha e permissões por cargo, e um acesso rápido do
dono pelo mesmo mecanismo; nenhum tenant real chegou a usar (tabelas vazias em
produção). Removida por decisão do dono antes de qualquer rollout comercial —
ver `PROGRESSO.md`. As tabelas `equipe_perfis`, `equipe_perfil_permissoes`,
`equipe_funcionarios`, `equipe_funcionario_permissoes`, `equipe_sessoes` e as
colunas de flag/acesso rápido em `empresas` saem via
`20261120110000_remover_equipe.sql`.

**Equipe (2026-12, `20261211120000_equipe.sql`):** desenho novo, em que o e-mail do dono abre
a loja e o PIN identifica a pessoa. Tabelas `equipe_papeis` (nome, `permissoes`, desconto
máximo), `equipe_usuarios` (nome, papel, `pin_hash` bcrypt, tentativas e bloqueio) e
`equipe_sessoes` (`token_hash`, expira em 12 horas), todas com `on delete cascade` a partir de
`empresas` e RLS deny-all. `empresas.equipe_ligada` liga a feature. Rastro gravado na mesma
transação da ação (`src/equipe-rastro.js`): `pedidos.criado_por_*`, `cancelado_por_*`,
`cancelamento_autorizado_por_*`, `cancelado_em` e `desconto_autorizado_por_*`;
`caixa_movimentos.ator_*` e `autorizado_por_*`; `caixas.aberto_por_*` e `fechado_por_*`;
`caixas.responsavel_*` (quem está com o caixa agora) e o movimento `troca_operador` em
`caixa_movimentos` (`valor` = contado, `valor_esperado`, `troca_de_*`), regras em
[planos-e-frete.md](../planos-e-frete.md) (caixa com responsável);
`receber_eventos.ator_nome` e `autorizado_por_*`. Cada par guarda o id e o nome copiado, para o
histórico sobreviver à exclusão da pessoa. Regras em [docs/equipe.md](../equipe.md).

**Auditoria operacional:** `auditoria_operacional`, criada por
`20260915100000_auditoria_operacional.sql`, guarda tenant, tipo/ID do ator,
evento, detalhe operacional filtrado e timestamp UTC. ID bigint com paginação
por cursor; índices por tenant/ID, evento e ator; RLS deny-all. Usada hoje pelos
eventos de fornecedor e financeiro (`src/auditoria-operacional.js`, função
`registrar`). Separada da auditoria LGPD de 24 meses; retenção mínima de cinco
anos enquanto a empresa existir, sem expurgo automático ainda.

**Frete (em `config.frete` jsonb):** `modo` (`fixo|raio`), `taxaFixa` (R$), e — no modo raio —
`raio: { coordEmpresa{lat,lon}, enderecoBase, faixas:[{ini,fim,valor}], foraDaArea }`. Compat: se
só houver `config.atendimento.taxaEntrega`, vale como frete fixo (normalizado por `frete.freteDeConfig`).

**Tabela `geo_cache`** (cache de geocodificação Geoapify): `endereco_norm` (PK), `lat`, `lon`,
`criado_em` — cache-first, igual à `ceps` (ViaCEP). Evita rechamar a Geoapify pro mesmo endereço.

**Linha do carrinho / pedido**:
```js
{ id, nome, preco, qtd, opcionais: [{nome, preco, qtd}],
  composicao: [{ grupo, itens:[nome] }], variacoes: [{id, nome, preco, qtd}], observacao }
```
Preço da linha = `(preco + Σ(opcional.preco × qtd) + Σ(variacao.preco × qtd)) * qtd`. O opcional e a
variação têm quantidade (ex.: 2 ovos / 2 Cocas) — escolhidas no cardápio web/PDV. **A composição não
entra no preço** (é grátis):
`composicao` guarda apenas as escolhas do cliente por grupo (`{ grupo, itens:[nome] }`), validadas
no servidor por `public/grupos.js` (`avaliarEscolhas`). A comanda da cozinha lista essas escolhas
agrupadas por grupo.

## Controle de estoque — saldo no jsonb, trilha em tabela (Plano Completo)

> Este bloco descreve o modelo **em produção hoje**. Compras, fornecedor, custo médio e ficha
> técnica operacional ainda não fazem parte do schema. A evolução foi separada em
> [`estoque-e-custos/`](../estoque-e-custos/README.md) e só seguirá para arquitetura depois da
> estabilização P0/P1.

**O saldo não mudou de lugar.** Continua em `empresas.cardapio` (jsonb): `item.estoque` /
`item.estoqueMinimo`, e o mesmo par dentro de cada `item.variacoes[]`. Campo ausente, `null` ou
`""` = **ilimitado** (produto sem controle). Cardápio web, PDV, Mesas e a baixa atômica seguem
lendo de onde sempre leram.

A tabela **`estoque_movimentos`** é **trilha, não fonte de verdade**: registra toda mudança de
saldo, sempre na **mesma transação** que muda o saldo e pela mesma função, então nunca diverge do
número. Reconstruir saldo somando o histórico trocaria o caminho crítico de venda (hoje atômico e
testado) por soma de linhas; não compensa.

```sql
estoque_movimentos (
  id, empresa_id, item_id text, variacao_id text,   -- referência SOLTA ao jsonb, sem FK
  tipo text,            -- venda | devolucao | entrada | perda | contagem | ajuste
  quantidade numeric,   -- ASSINADA: +20 entrada, -3 perda, ±N contagem
  saldo_depois numeric, -- saldo após aplicar o movimento
  descricao text,       -- nome do produto COMO ESTAVA (snapshot: renomear/excluir não apaga o rastro)
  unidade text, pedido_id bigint, numero integer, obs text, criado_em timestamptz,
  -- custo da entrada avulsa (migration 20261209120000), NULL nos outros tipos e na entrada sem preço:
  embalagem_unidades numeric(14,3), -- unidades (ou kg) por embalagem informadas
  total_pago numeric(12,2),         -- embalagens × preço da embalagem
  custo_unitario numeric(14,6),     -- total pago ÷ unidades que entraram
  custo_anterior numeric(14,6),     -- custo médio antes (NULL se não havia)
  custo_depois numeric(14,6) )      -- custo médio depois; espelha o precoCusto gravado na mesma transação
```

**Custo médio (`precoCusto`).** Mora no jsonb, no item ou em cada variação, com 6 casas (como o
saldo, o custo atual não é a soma da trilha). A entrada com preço recalcula dentro do
`ajustarEstoqueTx`, sob o mesmo `FOR UPDATE`, por `Estoque.calcularEntrada`: média ponderada com
saldo positivo e custo conhecido; custo da entrada com saldo ≤ 0 ou sem custo anterior; sem preço,
nada muda (D-P1-01/D-P1-02). O editor do produto também edita o custo, e o salvamento segue a mesma
régua da intenção que o saldo: só vale o custo do payload no item marcado com `_custoEditado`
(`Estoque.custoMudou`, que compara em centavos); o resto recebe o custo do banco
(`preservarSaldos`). A projeção pública (`cardapio-web.js`) nunca copia `precoCusto`.

### Os seis tipos, e quem gera cada um

| Tipo | Nasce de | Efeito no saldo |
| --- | --- | --- |
| `venda` | baixa da venda (cardápio web, PDV, balcão, mesa), carimbada com o pedido | subtrai |
| `devolucao` | cancelamento com a caixinha "devolver ao estoque" marcada | soma |
| `entrada` | tela de estoque, botão Entrada (embalagens × unidades por embalagem, preço opcional) | **SOMA** ao que existe; com preço, recalcula o custo médio |
| `perda` | tela de estoque, botão Perda | **SUBTRAI** do que existe (trava em zero) |
| `contagem` | tela de estoque, botão Contagem | **SUBSTITUI** o saldo pelo contado; a `quantidade` gravada é a diferença (`contado − saldo`) |
| `ajuste` | editar o estoque no editor do produto (`PUT /api/cardapio` roda `diffEstoque`) | o que o dono digitou lá |

> **A distinção entrada × contagem é a dúvida clássica do dono** e está na interface: Entrada pede
> *"quantidade que chegou"* e soma; Contagem pede *"quantidade que você contou"* e troca o saldo.
> Os três lançamentos mostram o resultado **antes** de gravar ("Você tem 4. Vai ficar com 14.").
> Contagem igual ao saldo **não gera movimento** (delta zero), mas **liga o controle** se ele
> estava desligado. Perda maior que o saldo trava em zero e registra o que foi **de fato aplicado**.

### Identidade de reconciliação

```text
saldo_atual = saldo_no_início + entradas + devoluções - vendas - perdas ± contagens ± ajustes
```

Vale linha a linha, porque cada movimento carrega o `saldo_depois` do momento em que foi aplicado.
É o que faz a conta fechar na vertical no extrato da página do produto.

### Por que a venda não é derivada de `itens_venda`

`itens_venda` já é a projeção relacional dos itens vendidos, mantida por trigger, e o primeiro
desenho lia as vendas de lá. **A devolução derrubou isso:** ao cancelar **um item** do pedido, o
`itens` muda, o trigger reprojeta e a linha **desaparece** de `itens_venda`. Se a venda sumisse de
uma fonte e a devolução existisse na outra, o mesmo estoque seria contado duas vezes.

Não é escrita dupla do mesmo fato: `itens_venda` conta **faturamento** (inclui item sem controle de
estoque) e `estoque_movimentos` conta **prateleira**.

### Regras que valem em toda a stack

- Produto **sem controle não gera movimento nenhum**: venda, devolução e cancelamento passam por
  ele sem registrar, porque nada mudou de saldo.
- **Devolução só alcança produto controlado agora.** Item vendido quando era ilimitado e controlado
  depois não ganha estoque de volta, senão a devolução inventaria quantidade.
- **Quilo com três casas** (`Math.round(n * 1000) / 1000`), igual à baixa da venda.
- **Concorrência:** tudo passa pela mesma trava de linha (`SELECT ... FOR UPDATE` na `empresas`)
  que já serializa as vendas; o movimento entra na mesma transação.
- **Retenção de 60 meses (5 anos)**, faxina diária no `index.js` (era 12 até 2026-11-29). Seguro porque o saldo não é a soma das
  linhas: apagar histórico velho não altera número nenhum.
- **Essencial também gera movimento** pelo editor do produto, mesmo sem ver a tela. Ao subir de
  plano, o histórico já está lá.

## Estado do WhatsApp por empresa (`empresas.whatsapp_*`)

Migração `20261206180000_whatsapp_estado.sql`. O ao vivo (socket, QR) segue em memória no
`multi-bot`; estas colunas guardam o que precisa sobreviver ao restart. Acesso só por
`src/wa-estado.js` (cache em memória, processo único).

| Coluna | Significado |
|---|---|
| `whatsapp_status` | `conectado` | `desconectado` (queda) | `pausado` (o dono clicou Desconectar) | null |
| `whatsapp_motivo` | `sessao_encerrada` (401) | `conexao_substituida` (440) | `sessao_invalida` (500/411) | `reconexao_esgotada` | `whatsapp_recusado` (403) |
| `whatsapp_desconectado_em` | início da queda atual; uma queda já aberta não reinicia a data |
| `whatsapp_conectado_em` | última conexão; null = nunca conectou (o painel mostra o convite neutro "Conectar WhatsApp") |
| `whatsapp_aviso_em` | trava do e-mail: um por queda; zerada ao reconectar ou pausar |

`GET /api/status` devolve `{ status, qr, numero, motivo, desconectadoEm, configurado }`: `motivo`
vem do banco quando o socket está desligado (`pausado` também chega como motivo). Quem consome:
o indicador do header e a aba Conexão (`public/app.js`). Protótipo: `design/canvas/whatsapp-status/`.

## Bot (fluxo.js) — enxuto, baseado em link

O pedido **não é mais montado no chat** — vai para o cardápio web. Estados: **MENU** e **ATENDENTE**.

- Loja **aberta**: qualquer mensagem recebe boas-vindas + o **link limpo** `PUBLIC_URL/c/:slug`.
  A confirmação automática usa o telefone informado no checkout; links antigos com `?p=` ainda são
  aceitos e podem usar o `chatId` legado.
- **ATENDENTE**: digitar "atendente"/"humano" silencia o bot (humano conduz); "menu" reativa.
- Loja **fechada**: responde a mensagem de "fechado" com o horário; não envia o link.
- Chave de sessão: `{slug}:{chatId}` — isola clientes entre tenants.
- Todas as funções de `fluxo.js` recebem `tenantDir` como parâmetro explícito.

## Cardápio web (canal de pedido)

- `GET /api/c/:slug` (público, rate-limited): **projeção whitelist** do cardápio (só itens
  disponíveis e campos públicos) + restaurante/aberto/pagamentos/taxa. Nunca o jsonb cru.
  O objeto `restaurante` traz `nome/telefone/endereco/horario` + **`logo`/`capa`** (identidade
  visual — URLs de imagens no Storage, definidas no painel em Configurações → Empresa); o header
  do cardápio mostra a **capa full-width** no topo + **logo circular** centralizada (fallback:
  gradiente da marca + inicial quando faltam).
- `POST /api/c/:slug/pedido` (público): valida, **recalcula** itens/total a partir do cardápio
  (fonte de verdade — ignora preço/nome do cliente; opcional desconhecido é descartado; item
  indisponível rejeita), salva via `salvarPedido` e dispara a confirmação pelo bot usando o telefone
  do checkout. Se o pedido veio de um link legado com token válido, o backend ainda pode confirmar
  pelo `chatId`. Helpers puros em `src/cardapio-web.js` (`projetarCardapio`, `recalcularItens`,
  `assinarToken`/`verificarToken` para compatibilidade).
- Página vanilla `public/cardapio.{html,js,css}` (CSP-safe, reusa `dinheiro.js`/`endereco-cep.js`).

## Mesas — a fronteira de sessão (`aberta_em`)

Uma mesa é reusada por clientes diferentes o dia inteiro, e **`mesas.aberta_em` é o que
separa uma sessão da seguinte**. Abrir grava `now()`; fechar ou cancelar zera. Mesa livre
tem `aberta_em` nulo.

**A regra:** pedido só pertence à mesa se `recebido_em IS NULL`, `status <> 'cancelado'`,
`aberta_em IS NOT NULL` e `criado_em >= aberta_em`. Vive numa constante única
(`DA_SESSAO`, em `src/mesas-db.js`) usada na leitura da conta, na busca do pedido a
reusar, no alerta de mesa parada, nos recálculos de `total_consumido` e nas escritas de
fechar e cancelar.

**Por que existe.** Metade dessa conta já cortava por `aberta_em` (o dinheiro recebido, em
`recebidoDaMesa`) e a outra metade não. Com critérios divergentes, um pedido que ficasse
sem receber numa sessão antiga — fechamento interrompido, falha no meio da transação —
seguia grudado na mesa para sempre: aparecia na conta do próximo cliente, entrava no total
consumido e, pior, o `lancarItens` **acumulava a rodada nova dentro dele**, herdando número
e valor. O pedido do cliente novo nascia com o consumo de outra pessoa.

**Pedido órfão não some do sistema:** ele deixa de pertencer à mesa e continua na aba
Pedidos como "a receber", que é onde o dono recebe ou cancela.

**A exceção é a transferência.** Mover a comanda para outra mesa leva pedidos com
`criado_em` antigo. Por isso `transferir` **recua o `aberta_em` do destino** até o pedido
mais antigo movido — sem isso a conta inteira cairia fora da janela e sumiria. O recuo vale
mesmo com o destino já ocupado (mesa aberta há pouco que ainda não pediu nada não é
"livre"), e acontece só no MOVE: no MERGE os pedidos movidos são apagados e os itens entram
na comanda do destino, que já nasceu dentro da sessão dele.

No fechamento final, o caixa e a mesa são travados antes de recalcular o saldo da sessão.
A soma líquida dos pagamentos deve ser igual ao saldo em centavos. Em dinheiro, o valor
entregue e o troco ficam separados do valor registrado no caixa.

**Corridas.** `lancarItens` trava a mesa (`FOR UPDATE`) e reconfere o status dentro da
transação: entre a checagem da rota e o INSERT cabe um `finalizarFechamento` inteiro, e a
rodada nasceria presa a uma mesa já livre — invisível no painel, fora de qualquer conta e
nunca recebida.

## PDV — vendas no local (Plano Completo)

- `POST /api/pdv/vender` (`exigeAuth` + `exigePdv`): registra uma **venda de balcão**. Fluxo
  atômico — **recalcula** a venda pelo cardápio (`src/pdv.js`: `recalcularVenda` com kg+opcionais),
  aplica desconto (`aplicarDesconto`), valida o split (`validarPagamentos`) e chama
  `caixa.venderLocal` (transação: **baixa de estoque ATÔMICA** `store.baixarEstoqueTx` — trava o
  tenant com `FOR UPDATE`, revalida e decrementa; falta de estoque desfaz a venda — + insere `pedidos`
  já `recebido_em` + **1 `caixa_movimentos` por forma** de pagamento, tudo num só commit). Exige
  **caixa aberto e não vencido** (senão erro). Cortesia com total zero aceita lista de pagamentos
  vazia e registra o pedido sem recebimento no caixa. Devolve o pedido para impressão.
- Helpers PUROS em `src/pdv.js` (testados em `test/pdv.test.js`); tela em `public/app.js`
  (`carregarPdv`/`renderPdv*`), aba **PDV** no painel. Gate `temPdv` (front + back).

## Caixa do dia (Plano Completo)

**Tabela `caixas`** (isolada por `empresa_id`):

```text
id (bigint), empresa_id (uuid→empresas), aberto_em, fechado_em,
fundo_troco (numeric), operador (text), obs_abertura (text),
status ('aberto'|'fechado'), contado_dinheiro, contado_eletronico,
diferenca (GLOBAL: contado total − total em caixa),
detalhe_fechamento (jsonb: contadoPorForma, esperadoPorForma,
  diferencaPorForma e o texto do relatório 80mm), observacao
```

Índice único parcial `caixas_um_aberto_por_empresa` (empresa_id WHERE status='aberto') →
**no máximo 1 caixa aberto por empresa**.

**Tabela `caixa_movimentos`**:

```text
id, caixa_id (→caixas), empresa_id, tipo ('recebimento'|'cancelamento'|'estorno'|'sangria'|'suprimento'),
forma_pagamento (recebimento/cancelamento/estorno; null em sangria/suprimento),
valor (numeric; valor do movimento em reais; recebimento soma, cancelamento/estorno/sangria deduzem conforme o tipo),
pedido_id (→pedidos, null), mesa_id (→mesas, null), descricao (motivo de sangria/suprimento),
valor_pago (numeric, null; quanto o cliente ENTREGOU), troco (numeric, null; troco devolvido),
criado_em
```

- **`valor_pago`/`troco`** (rastreio a partir da Fase 2; anuláveis — `null` em movimentos
  antigos e nos que não são recebimento). Invariante garantida por **CHECK** no banco:
  `caixa_mov_pago_coerente` = `valor_pago IS NULL OR valor_pago = valor + COALESCE(troco,0)` e
  `caixa_mov_troco_nonneg` = `troco IS NULL OR troco >= 0`. Rede de segurança: o banco **rejeita**
  gravar um entregue incoerente com o que entrou (a origem do bug do troco na Mesa). A regra que
  monta `valor`/`valor_pago`/`troco` por forma é única no front (`montarPagamentosRegistrados`,
  usada por PDV/Receber-Pedidos/Mesa) — só o dinheiro gera troco; pagamento parcial não gera.

- **Recebimento por pedido:** marcar *Receber* cria um movimento `recebimento` (com `pedido_id`) e
  seta `pedidos.recebido_em = now()`; **estornar** insere um movimento `estorno` (que deduz, deixando
  rastro) e zera `recebido_em` — restrito a recebimentos de pedidos que nasceram a receber pelo
  cardápio web ou pelo PDV, incluindo retiradas antigas do PDV,
  **não** em Mesa/Balcão. Pedido "a receber" = `recebido_em IS NULL`.
- **Comprovantes avulsos:** `config.impressao.caixa` guarda os toggles `suprimento`, `sangria` e
  `cancelamento`. Quando ligados, o servidor enfileira um `caixa-comprovante` em `impressao_fila`
  depois do movimento confirmar. O texto sai de `public/comprovante-caixa.js`; nao ha coluna nova.
  A reimpressão manual pelo extrato relê `caixa_movimentos` por `id`, reagrupa cancelamentos
  divididos pelo `pedido_id` e usa o índice parcial `caixa_movimentos_pedido_id_idx`.
- **Recebimento por mesa:** entra no caixa com `mesa_id` e pode deixar `pedido_id = null`; isso entra
  normalmente no fechamento, mas não reconcilia por número de pedido sem olhar a mesa/comanda. Para
  não criar sobra no caixa, mesa com pagamento registrado não pode ser cancelada inteira, e cancelar
  item é recusado quando o total restante ficaria menor que o valor já recebido na sessão.
- **Fechamento (conferência):** o operador informa o valor **em mãos por forma de pagamento**
  (Dinheiro, PIX, Crédito, Débito etc.). O servidor calcula o esperado líquido por forma, a diferença
  por forma e a diferença global. O **dinheiro esperado na gaveta** é `fundo + suprimentos +
  recebimentos em dinheiro − cancelamentos/estornos em dinheiro − sangrias`; os eletrônicos esperados
  são os recebimentos líquidos por forma. O **total para conferência** soma dinheiro físico +
  eletrônico líquido (`fundo + suprimentos + vendas líquidas − sangrias`). O **relatório 80mm é montado
  no servidor** (`public/relatorio-caixa.js`) e guardado em `detalhe_fechamento.relatorio` p/
  reimpressão, com linhas separadas de **Dinheiro em Caixa** e **Total Conferência**. O backend ainda
  aceita o payload legado `{ contagem, eletronico }` para front em cache. **Não
  fecha** com consumo em aberto: **mesas abertas** (bloqueio à parte, atalho pra Mesas) ou **pedidos
  de delivery/local a receber de qualquer data** (`mesa_id` nulo; o gate usa `_contarAReceberTotal`,
  sem recorte por turno). Pedido **cancelado não conta** (exclui `status='cancelado'`). Pedido a
  receber anterior ao turno também bloqueia o fechamento e aparece no resumo como aviso com
  quantidade, total e atalho pra Pedidos em "A receber" com período personalizado desde o pedido mais
  antigo.
- Cálculos puros em `src/caixa-calc.js`, `public/relatorio-caixa.js` e `public/comprovante-caixa.js`; orquestração em `src/caixa.js`.
  Migrations `20260620120000_caixa.sql`, `20260620130000` (operador/obs_abertura),
  `20260620140000` (contado_eletronico/detalhe_fechamento). RLS no padrão (revoke anon/authenticated).

## Contas a Receber (Plano Completo)

- `receber_titulos` guarda valor, vencimento, cliente e origem do débito. O título pode
  estar ligado a uma venda ou a uma sessão de mesa, ou ser lançado manualmente.
- Um lançamento avulso parcelado grava um título por parcela. `avulsa_grupo`,
  `avulsa_parcela` e `avulsa_total_parcelas` identificam o grupo no extrato. A chave
  de reenvio é registrada no primeiro título e a numeração é única por empresa e grupo.
  Contas avulsas antigas mantêm os metadados de parcelamento vazios.
- `receber_baixas` guarda os recebimentos, com forma de pagamento e vínculo com o caixa
  do turno. `receber_eventos` registra lançamentos, baixas, ajustes, estornos
  e cancelamentos.
- O módulo calcula valores em centavos e trava os registros na transação. A parcela
  A Prazo gera um título. A entrada no caixa ocorre na baixa.
- As tabelas têm RLS e bloqueiam acesso direto de `anon` e `authenticated`. O servidor
  valida o restaurante da sessão e a liberação por `CONTAS_RECEBER_TENANTS` para novas vendas.
  [Regras e homologação](../sprintx/features/clientes-contas-receber/RECEBER.md).
