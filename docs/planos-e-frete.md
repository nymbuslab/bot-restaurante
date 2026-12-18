# Spec — Planos (Essencial × Completo) + Frete por raio

> **Status:** ✅ **implementado e no ar** (Partes 1–4, 2026-06-19; CHANGELOG 0.27.0). Este documento é o
> **contrato**; o guia genérico de frete por raio está em
> [frete-por-raio-cep-viacep-geoapify.md](frete-por-raio-cep-viacep-geoapify.md) (referência),
> mas aqui valem as decisões **adaptadas ao projeto** (config em jsonb, etc.).

## Objetivo

Introduzir **dois planos pagos** com features diferentes e um **frete por raio** (distância por
CEP/geocodificação) como diferencial do plano superior:

- **Plano Essencial — R$ 79/mês** (`price_1Tjpqo2OKIQsz5AIqYw0XpcZ`, `prod_UjIR38QCFMhn9E`):
  inclui **frete fixo** (taxa única de entrega) e **cadastro de clientes**, também disponível no Completo.
- **Plano Completo — R$ 99/mês** (`price_1TjpvO2OKIQsz5AIRKGUWHmQ`, `prod_UjIWmF1mLorw5s`):
  tudo do Essencial + pacote operacional: **frete por raio/bairro**, PDV, Mesas, Caixa,
  impressão térmica e controle de estoque. Venda A Prazo e Contas a Receber estão disponíveis para todos os restaurantes do Completo.

No downgrade, novas vendas A Prazo ficam desativadas. O dono pode consultar e receber as contas
existentes e reimprimir comprovantes. O cadastro de clientes segue disponível.

Decisões de produto (já tomadas):

1. O restaurante chega ao Completo de **duas formas**: escolhendo no **cadastro** e/ou fazendo
   **upgrade/downgrade** na aba Assinatura.
2. No Completo, o frete por raio é uma **opção** que o restaurante liga (pode continuar no fixo).
3. **Fora da área de entrega** → avisa e **oferece retirada** se o restaurante aceitar; senão
   bloqueia a finalização por entrega.
4. Geoapify free tier; chave em secret (`GEOAPIFY_API_KEY`), nunca no frontend.

## Modelo de planos (fundação)

- **Env:** `STRIPE_PRICE_ID` (Essencial, já existe) + **`STRIPE_PRICE_ID_COMPLETO`** (novo).
- **`src/stripe.js`:** mapa `PLANOS = { [STRIPE_PRICE_ID]: "essencial", [STRIPE_PRICE_ID_COMPLETO]:
  "completo" }` + `planoDoPrice(priceId)` → `"essencial" | "completo" | null`. `CONFIGURADO`
  segue baseado no preço do Essencial.
- **Coluna nova `plano`** em `empresas` (`text not null default 'essencial'`).
  `aplicarSubscription()` lê o preço da assinatura (`sub.items.data[0].price.id`) →
  `planoDoPrice` → grava via `atualizarAssinatura({ plano })`. Cortesia / sem assinatura =
  `essencial`.
- **Porteiro de features** em `src/empresas.js`:
  - `planoDe(emp)` → `emp.plano || "essencial"`.
  - `temFreteRaio(emp)` → `acessoLiberado(emp) && planoDe(emp) === "completo"`.
  - Um porteiro por feature, **todos com a mesma regra**: `temFreteRaio`, `temCaixa`,
    `temPdv` e `temImpressao` (impressão térmica pelo agente). Separados de propósito:
    são features distintas nos planos, e reusar o porteiro do vizinho esconderia a
    decisão no dia em que uma mudar sem a outra. A decisão de plano de uma feature
    passa **sempre** pelo porteiro dela, nunca por comparação solta de `planoDe`.
- **Nome/valor do plano dinâmicos:** um mapa único `PLANO_INFO = { essencial: { nome: "Plano
  Essencial", valorMes: 79 }, completo: { nome: "Plano Completo", valorMes: 99 } }`.
  `GET /api/assinatura` passa a devolver `plano`, `planoNome`, `valorMes`. O painel
  ([admin.html](../public/admin.html) `#assinPlanoNome`) e o checkout ([checkout.html](../public/checkout.html))
  deixam de ter o nome **fixo** e passam a refletir o plano real.

## Modelo de dados

### `empresas`
- `+ plano text not null default 'essencial'` (migration).

### `config` (jsonb) — novo bloco `frete`
```jsonc
config.frete = {
  modo: "fixo" | "raio",          // default "fixo"
  taxaFixa: 0,                    // R$ (migra de config.taxaEntrega)
  raio: {
    enderecoBase: "",            // endereço da empresa usado p/ geocodificar (detecta mudança)
    coordEmpresa: { lat, lng } | null,
    faixas: [ { ini: 0, fim: 2, valor: 5 }, ... ],   // km; ordenadas; sem sobreposição
    foraDaArea: "retirada" | "bloqueia"   // default "retirada"
  }
}
```
- **Compat:** se existir `config.taxaEntrega` e não houver `config.frete`, ler como
  `{ modo: "fixo", taxaFixa: taxaEntrega }`. Normalizador único (`freteDeConfig(config)`) usado
  por servidor e checkout; ao salvar, grava o formato novo (mantém `taxaEntrega` espelhado p/ não
  quebrar leitura antiga durante a transição).

### Cache de geocodificação — tabela nova `geo_cache`
```sql
create table geo_cache (
  endereco_norm text primary key,   -- endereço completo normalizado (lower/trim)
  lat double precision not null,
  lon double precision not null,
  criado_em timestamptz not null default now()
);
```
Mesmo padrão **cache-first** do `src/cep.js` (só grava sucesso). RLS: `revoke` de
anon/authenticated (igual às demais).

### `pedidos` — frete salvo no pedido
Persistir **no momento da finalização** (regra do doc: pedido antigo mantém o frete da época):
`valorFrete`, `distanciaKm` (quando raio) e o **endereço estruturado** de entrega
(`cep, logradouro, numero, complemento, bairro, cidade, uf`). Implementação concreta (colunas
novas vs. dentro do jsonb do pedido) decidida na Parte 3, seguindo o que `src/pedidos.js` já usa.

## Parte 1 — Infra de planos

**Entrega:** migration `plano` + mapa de preços/`planoDoPrice` + `aplicarSubscription` grava o
plano + helpers `planoDe`/`temFreteRaio` + `PLANO_INFO` + `GET /api/assinatura` devolve
plano/nome/valor + painel/checkout exibem o nome **dinâmico**.

**Validação:** testes puros (`planoDoPrice`, normalizador) + carga do servidor + conferir no
banco que um tenant em cada preço resolve o plano certo. Sem mudança visível além do nome correto.

## Parte 2 — Aba "Entrega" (Configurações)

- 3ª subaba em Configurações (ao lado de Empresa e Bot), sem mexer no menu lateral.
- **Move o frete fixo** (`taxaEntrega`) de "Entrega e Pagamento" (subaba Bot) para cá.
  Pagamento (formas de pagamento) **continua** na subaba Bot.
- Topo: seletor **Modo de frete**:
  - **Fixo** (todos os planos) → campo de taxa única (`dinheiro.js`).
  - **Por raio** → habilitado só com `temFreteRaio`; pro Essencial aparece **com cadeado**
    ("Disponível no Plano Completo" + atalho pra aba Assinatura — gancho de upsell).
- Persistência pela rota de config já existente (`PUT /api/config`), gravando `config.frete`.

**Validação:** Playwright (troca de subaba; Essencial vê cadeado; salvar taxa fixa persiste).

## Parte 3 — Frete por raio (Completo)

- **Secret:** `GEOAPIFY_API_KEY` no Fly (setado nesta fase). Chave validada em 2026-06-19.
- **Módulo novo `src/frete.js`:**
  - `calcularDistanciaKm(lat1,lon1,lat2,lon2)` — Haversine, **puro/testável**.
  - `encontrarFaixa(distKm, faixas)` → faixa correspondente ou `null`, **puro/testável**.
  - `geocodificar(enderecoCompleto)` → Geoapify (`/v1/geocode/search`, `limit=1`, UTF-8),
    **cache-first** em `geo_cache`. Erros viram `null` (front trata).
  - `montarEnderecoCompleto({logradouro,numero,bairro,cidade,uf})`.
- **Geocodificação da empresa (1x):** ao salvar a aba Entrega em modo raio, geocodifica o endereço
  da empresa e grava `coordEmpresa` + `enderecoBase`. Regeocodifica se `enderecoBase` mudar.
  Falha → não liga o raio e avisa o restaurante (precisa endereço completo com número).
- **Endpoints (públicos, rate-limited como as demais `/api/c`):**
  - `POST /api/c/:slug/frete { cep, numero, complemento }` → ViaCEP (`cep.js`) preenche →
    geocodifica cliente → Haversine vs `coordEmpresa` → `encontrarFaixa` →
    `{ entrega_disponivel, distancia_km, valor_frete, mensagem, endereco }`.
  - `GET /api/c/:slug` (projeção) ganha `frete: { modo, taxaFixa?(fixo), aceitaRetirada }`.
    **Não** expõe faixas nem `coordEmpresa`.
  - `POST /api/c/:slug/pedido`: no modo raio + entrega, o **servidor recalcula** o frete a partir
    do endereço (cache barato) — **não confia** no valor do cliente — e **salva no pedido** valor +
    distância + endereço. Modo fixo usa `taxaFixa`.
- **Checkout (`public/cardapio.js`):** no modo raio, pede **CEP + número**, chama `/frete`, mostra
  "Entrega disponível. ~X km. Frete R$ Y" **ou** "fora da área" → **oferece retirada** se
  `aceitaRetirada`, senão bloqueia finalizar por entrega. Modo fixo: fluxo atual intacto.

**Validações obrigatórias** (do doc): CEP 8 dígitos; número obrigatório; empresa precisa de
coordenadas + ≥1 faixa ativa; geocode falho → erro amigável; distância sem faixa → fora da área;
chave nunca no frontend; evitar chamadas repetidas (cache).

**Validação:** testes puros (Haversine com casos conhecidos; `encontrarFaixa` bordas) + Playwright
no checkout (dentro do raio, fora→retirada, CEP inválido) + smoke real de geocode.

### Modo por bairro (Plano Completo)

3ª modalidade de frete: o restaurante cadastra bairros com **valor fixo por bairro** (aba
Entrega). O bairro do cliente vem do endereço (CEP autopreenche ou o cliente digita) e casa por
**igualdade normalizada exata** (acento/maiúscula/espaço ignorados). Sem match → política
`foraDaArea` (`retirada`/`bloqueia`), igual ao raio. **Não usa Geoapify.** Vale no cardápio web e
no PDV. Puro em `src/frete.js` (`normalizarNome`/`encontrarBairro`/`resolverFreteBairro`);
`config.frete.bairro = { faixas: [{nome, valor}], foraDaArea }`.

**Quem escolhe o bairro é o CEP, não o campo de texto.** `resolverFreteBairroEntre` tenta os nomes
na ordem `[bairro da base do CEP, bairro digitado]` e para no primeiro que casa (o servidor resolve
o CEP em `resolverBairroDoFrete`, com o cache da tabela `ceps`). A ordem existe por dois motivos: no
modo raio o servidor geocodifica e o cliente não consegue mentir, mas aqui ele podia escolher um
bairro mais barato; e o match exato reprovava quem digitava uma variação do nome ("Pq das Gaivotas"),
empurrando para Retirada sem explicar. **O fallback para o digitado é deliberado:** base de CEP
desatualizada ou loteamento novo não pode tirar a entrega de quem tem direito a ela. Com vários
bairros de preços diferentes cadastrados, essa ordem passa a decidir valor — vale reler antes de
mexer.

## Parte 4 — Escolher / assinar o Completo

- **Cadastro (wizard):** seletor de plano (Essencial/Completo) na etapa de conta/plano; o trial
  nasce no **preço escolhido**. `ativarAssinaturaComSetup` passa a aceitar o `plano`/preço (hoje
  usa `PRICE_ID` fixo). Landing ([index.html](../public/index.html)) mostra os **2 planos**.
- **Aba Assinatura — trocar de plano:** botão upgrade/downgrade →
  `stripe.subscriptions.update(subId, { items:[{ id, price }], proration_behavior:
  "create_prorations" })` (nova função `trocarPlano` no `stripe.js`). Rota `POST
  /api/assinatura/plano { plano }` (auth). O webhook (`customer.subscription.updated`) atualiza a
  coluna `plano`. UI confirma a troca explicando o ajuste proporcional.

**Validação:** E2E contra o Stripe de teste (criar no Essencial → upgrade p/ Completo → conferir
item de preço trocado + proration; downgrade de volta) + cadastro escolhendo Completo.

## Variáveis de ambiente (novas)

- `STRIPE_PRICE_ID_COMPLETO` — preço do Plano Completo (Fly secret).
- `GEOAPIFY_API_KEY` — chave de geocodificação (Fly secret; nunca no front).

## Tratamento de erros / bordas

- ViaCEP e Geoapify têm limite de 3 segundos por consulta externa. Falhas ficam fora do cache.
  O formulário permite digitar o endereço quando o CEP não for localizado. No frete por raio,
  se o servidor não conseguir calcular a distância, a entrega não é confirmada.
- Geoapify fora do ar / sem resultado → frete indisponível com mensagem amigável; não derruba o
  checkout. Restaurante sem `coordEmpresa` ou sem faixas → modo raio se comporta como "configuração
  incompleta" (avisa o restaurante; pro cliente, cai em retirada/bloqueio conforme `foraDaArea`).
- Downgrade Completo → Essencial com frete por raio ou bairro: o servidor usa a taxa fixa na
  vitrine, na cotação e no pedido. Se ela for zero, o cardápio oferece apenas retirada. Ao
  voltar ao Completo, o frete avançado volta a valer com a configuração que ficou salva.
- Proration do Stripe: validar faturas no ambiente de teste antes de produção.

## Fora de escopo (futuro)

- Distância por **rota real** (Geoapify Routing / OSRM) — v1 é Haversine (linha reta).
- 3º plano / add-ons.
- Frete por raio no **bot** (o canal de pedido é o cardápio web; o bot só manda o link).

## Ordem de construção (cada fase = entregável + validável + checkpoint de aprovação)

1. **Parte 1** — infra de planos (fundação; nada quebra, nome do plano fica dinâmico).
2. **Parte 2** — aba Entrega + mover frete fixo (com cadeado pro raio).
3. **Parte 3** — frete por raio (Geoapify) ligado pro Completo.
4. **Parte 4** — seleção no cadastro + upgrade/downgrade na Assinatura.

Ao final de cada fase: `npm run check` + `npm test`, atualizar `CHANGELOG.md` e `PROGRESSO.md`,
commit + push, e aprovação antes da fase seguinte.

---

## 2º benefício do Completo — Impressão de pedido na térmica (80mm)

> ✅ **implementado** (CHANGELOG 0.29.0; serial/COM em 0.40.0; corte Daruma + cupom marketing em 0.43.0).

> ⚠️ **Impressão é 100% via AGENTE (CHANGELOG 0.59.0 + 0.62.0):** o app desktop **Nymbus Impressora**
> imprime **todos** os fluxos automaticamente (delivery + **PDV + Mesas + Caixa**) via **fila genérica**
> (`impressao_fila` — o servidor renderiza o texto e enfileira; o agente busca e imprime). A tela
> **Configurações → Impressora** é a **página de download do agente** — a config da impressora (conexão **USB** / **Rede** (IP:9100)
> / **Serial** (COM), corte, sem-acento) fica no app. O **caminho navegador** (`window.print`/Web Serial, `impressao.js`/`serial.js`)
> foi **REMOVIDO** na Fase 3 — a descrição abaixo é **histórica**. Os módulos puros
> `comanda.js`/`serial-escpos.js`/`relatorio-caixa.js` permanecem (usados no servidor e no agente).

Além do frete por raio, o **Plano Completo** libera a **impressão de pedido** numa impressora
térmica 80mm não-fiscal (Elgin i7/i8, Epson T20x, **Daruma DR700/DR800** e similares).

- **Como sai:** o app desktop **Nymbus Impressora** imprime **automaticamente**, sem o painel aberto —
  o servidor renderiza o texto das vias e enfileira (`impressao_fila`); o agente busca, imprime (ESC/POS
  cru via `public/serial-escpos.js`: init + CP850 + avanço + corte) e marca. Sem caixa de diálogo.
- **Transportes (escolhidos no próprio app):**
  - **USB** — envio RAW pela fila de impressão do Windows (winspool `WritePrinter`, datatype RAW).
  - **Rede / Wi-Fi** — TCP na porta **9100** (`IP[:porta]`).
  - **Serial (COM)** — porta COM. Desde o agente 0.3.0 a velocidade é descoberta sozinha pelo status
    ESC/POS (`DLE EOT`), e o agente confere papel, tampa e se a impressora responde antes de cada envio
    (sem condição, o pedido espera e não é marcado como impresso). Impressora que não responde a status
    é configurada por linhas numeradas; ajuste manual em "Avançado". Plano em
    `docs/sprintx/features/agente-impressora-0.3.0/PLANO.md`.
- **Vias:** **cozinha** (itens/opcionais/variações/observações, **sem preços**) e **cupom** (cliente,
  endereço, pagamento, total). Cada via corta no fim.
- **Corte do papel:** comando **legado Epson** — `ESC m` (parcial, **padrão**) / `ESC i` (total) —
  **nativo na linha Daruma (DR700/DR800)** e aceito pela maioria (o `GS V` novo era ignorado). Avança
  6 linhas antes de cortar. Opção "Não cortar" disponível.
- **Cupom (marketing):** **cabeçalho** com nome/endereço/telefone da empresa (CEP e telefone na mesma
  linha; data `dd/mm/aaaa - HH:MM`) e **rodapé** personalizável (`config.impressao.rodape`; vazio =
  "Obrigado pela preferência! Volte sempre.") + chamada pro **cardápio digital**. A via cozinha é enxuta.
- **Config por impressora:** fica **no próprio app** (conexão, corte, sem-acento, vias, cópias).
- **Instalação (Configurações → Impressora):** botão de **download** do agente — o painel serve o
  instalador por **proxy** do GitHub Release (`GET /downloads/nymbus-impressora.exe`), mostra a versão
  publicada (`GET /api/agente/versao-publicada`) e um guia caso o Windows exiba aviso (SmartScreen →
  "Executar assim mesmo"; Controle Inteligente/SAC → instalar por acesso remoto). Distribuição
  **manual pelo painel**; auto-update assinado é opcional (exige code signing).
- **Comprovantes do caixa:** a sub-aba **Configurações → Impressora** salva `config.impressao.caixa`
  com toggles para `suprimento`, `sangria` e `cancelamento`. Quando ligado, o servidor monta o texto
  80mm em `public/comprovante-caixa.js` e enfileira como `caixa-comprovante` depois do movimento
  financeiro confirmar. A reimpressão manual pelo extrato do caixa usa o mesmo texto e re-enfileira o
  comprovante mesmo que o toggle automático esteja desligado. O agente não decide regra de negócio.
- **Gating:** front por `planoAtual === "completo"`; Essencial vê a sub-aba com cadeado/upsell.

### Fora do escopo (futuro)

- Abertura de gaveta de dinheiro; largura 58mm; KDS (tela de cozinha).
- **Auto-update assinado** do agente (hoje a atualização é manual pelo painel — ver acima).

---

## 3º benefício do Completo — Caixa do dia / fechamento

> ✅ **implementado** (CHANGELOG 0.30.0; evoluído na 0.33.0).

Aba **Caixa** no painel (Plano Completo) para controlar o dinheiro do dia, reconciliando os pedidos
que vêm do WhatsApp.

- **Recebimento acontece no Pedido** (não no Caixa): o pedido nasce **"a receber"**
  (`pedidos.recebido_em` null) e o operador marca **Receber pagamento** no **modal de detalhe do
  pedido** (exige caixa aberto; cria o movimento de recebimento no caixa). A aba **Pedidos** mostra um
  **selo** "A receber"/"Recebido" + **filtro** por pagamento (só no Completo) pra achar os pendentes.
- **Abertura:** informa **operador** (pré-preenchido com o nome do painel, editável), **saldo inicial**
  (fundo de troco) e **observações** (`caixas.operador`/`obs_abertura`). Com a **Equipe ligada**, o
  operador é a pessoa identificada que abriu (o texto digitado é ignorado) e o caixa grava quem abriu e
  quem fechou (`aberto_por_*`/`fechado_por_*`); cada movimento grava quem fez e quem autorizou.
- **Caixa com responsável e troca de operador** (2026-12-17, Equipe ligada). O caixa tem um
  responsável (`caixas.responsavel_*`), que nasce em quem abriu. Só ele movimenta dinheiro: receber,
  vender com pagamento, sangria, suprimento, estorno, cancelar pedido pago, receber mesa/conta e
  fechar. A regra vale no servidor (`caixa.exigirResponsavel`, chamada pela trava do caixa; erro
  `caixa_de_outra_pessoa`, 409). Comanda e entrega sem pagamento seguem livres
  (`travarCaixaParaVender(..., { dinheiro: false })`). Outra pessoa vê no Caixa a escolha **Assumir o
  caixa** (troca de turno: conta a gaveta sem ver o esperado; `POST /api/caixa/assumir`), **Fechar o
  caixa de X** ou **Trocar de pessoa**; no PDV, um aviso. Assumir ou fechar o caixa de outra pessoa
  pede a permissão `caixa.assumir` (Admin e Supervisor padrão) ou o PIN de quem tem (ações
  `assumir_caixa` e `fechar_caixa_outro`). A troca grava um movimento `troca_operador` (valor =
  contado, `valor_esperado`, `troca_de_*`, quem assumiu e quem autorizou): a diferença até ali fica no
  período de quem saiu, e a gaveta passa a partir do contado (`caixa-calc`: `ajusteTrocas`,
  `periodoAtual`, `trocasDoCaixa`, `periodosCaixa`). No fechamento, `diferenca` devolvida é a do
  período final, `caixas.diferenca` guarda a do dia, e o relatório ganha **TROCAS DE OPERADOR** e
  **DIFERENÇA POR PERÍODO** (sem troca, sai igual). Fechar o caixa de outra pessoa grava
  `fechadoNoLugarDe` e `fechamentoAutorizadoPor` no detalhe. Equipe desligada: nada muda.
- **Tela do caixa aberto:** as ações (**Suprimento**, **Sangria**, **Caixas anteriores** e **Fechar caixa**)
  ficam no cabeçalho da aba, ao lado do título. Abaixo: faixa da sessão (aberto em, operador, fundo de
  troco); **Vendas do dia** com o total líquido do dia, uma barra de divisão e **um card por forma**
  (todas as formas configuradas, zeradas se sem venda; valor = recebimentos − cancelamentos/estornos da
  forma, número de vendas e percentual), com nota quando há recebimento de contas (entra nas formas, não
  é venda do dia) ou venda A Prazo (entra no total, não nas formas); e o quadro **Esperado na gaveta**
  (fundo + vendas em dinheiro líquidas + suprimentos − sangrias = dinheiro na gaveta), seguido do
  **Total para conferência** (dinheiro na gaveta + PIX e cartão líquidos) e, quando houver, da linha de
  cancelamentos já descontados. O total para conferência não é chamado de caixa porque inclui
  PIX/cartão. No celular o extrato fica oculto e a tela mostra só o resumo (decisão de 2026-12-09).
  O **extrato do turno** segue em tabela, no bloco ao lado do Esperado na gaveta e com a mesma altura dele: a lista rola por dentro, com o cabeçalho preso (Hora/Nº/Tipo e cliente/Forma/Valor, com pago e troco embaixo do valor; sangria destacada;
  venda + cancelamento/estorno do mesmo pedido aparece como uma única linha visual de venda cancelada/estornada,
  pareando a reversão com o recebimento anterior pelo `id` do movimento,
  enquanto o rastro bruto continua separado na API; **Estornar** só em recebimento de pedido a-receber — web/PDV-Entrega/Retirada, **não** Mesa/Balcão —
  que **deixa rastro** via movimento `estorno` que deduz em vez de apagar). Sangria e suprimento aceitam um motivo opcional.
- **Comprovantes avulsos:** `config.impressao.caixa` decide se suprimento, sangria e cancelamento de
  pedido pago geram comprovante para conferência. A impressão é melhor esforço: se a fila falhar, o
  movimento financeiro continua registrado e o servidor retorna aviso quando possível. No extrato do
  caixa, sangria, suprimento e cancelamento exibem um ícone de impressora para reimprimir o mesmo
  comprovante 80mm. A rota `POST /api/caixa/movimento/:id/reimprimir` exige Plano Completo, Caixa e
  Impressão, valida o movimento do tenant, rejeita tipos sem comprovante, aplica uma janela curta
  contra clique duplo e re-enfileira `caixa-comprovante`; cancelamentos divididos são reagrupados pelo
  `pedido_id`.
- **Fechamento = conferência simplificada:** tabela única por forma de pagamento
  (`Forma · Esperado · Em caixa · Diferença`). O operador digita só o valor **em mãos** por forma
  configurada (Dinheiro, PIX, Crédito, Débito etc.); a diferença calcula ao vivo por linha e no total.
  Ao fechar, o servidor recalcula tudo, **monta o relatório 80mm** (fonte única; vendas líquidas por
  forma, movimentos, dinheiro em caixa, total para conferência e diferença global), enfileira para o
  agente e guarda em `detalhe_fechamento` p/ reimpressão. Com a Equipe ligada, o fechamento devolve
  `porOperador` (recebido por pessoa no turno) e o relatório imprime a seção **Recebido por pessoa**;
  desligada, a lista vem vazia e a seção não sai.
- **Regra:** **não fecha com consumo em aberto** (guarda no servidor). Bloqueios separados:
  **mesas abertas** → atalho pra aba **Mesas** (recebe na mesa); **pedidos de delivery/local a receber**
  de QUALQUER data (`mesa_id` nulo, ainda não recebidos) → atalho pra aba **Pedidos** em "A receber".
  Pedido antigo a receber também bloqueia o fechamento (um pedido a receber esquecido de outro dia
  deixa o caixa de hoje pendente); no resumo ele aparece como aviso com total pendente e atalho pra
  Pedidos em "A receber", abrindo período personalizado desde o pedido mais antigo. Pedido
  **cancelado não conta** (nunca é recebido).
- **Caixas anteriores:** os **3 últimos** fechamentos com resumo na linha (operador · total para
  conferência · Fechado · diferença), clicável p/ **reabrir o relatório** (toggle).
- **Regras gerais:** **1 caixa aberto por vez** (índice único parcial `caixas_um_aberto_por_empresa`);
  receber/estornar exigem caixa aberto; **1 operador** (a conta do tenant; com a Equipe ligada, cada pessoa identificada); sangria/suprimento imutáveis. Sangria sem permissão aceita o PIN de quem pode; suprimento, não.
  Em mesa, pagamento parcial trava cancelamento da mesa inteira, e cancelar item só passa se o total
  restante ainda cobrir o valor já recebido no caixa.
- **Caixa vencido (virou o dia):** o caixa deve ser fechado ao fim do expediente / ao virar o dia.
  `caixaAberto` calcula `vencido` = `(aberto_em AT TIME ZONE 'America/Sao_Paulo')::date < hoje`. Enquanto
  vencido, o **PDV fica bloqueado em todos os tipos de venda** (no servidor, `caixa.conferirCaixaParaVender` +
  `travarCaixaParaVender` dentro da transação, desde 2026-12-01; a tela do PDV mostra "Feche o caixa de DD/MM");
  a tela do Caixa exibe um **aviso âmbar** com o botão Fechar. Receber pagamento de pedido **não** é
  bloqueado (pra não travar a conciliação do dia anterior), e isso vale também para a **Comanda** desde
  2026-12-14: ela recebe no caixa antigo, como a mesa, para o caixa poder fechar. Acrescentar item na
  comanda segue bloqueado até abrir o caixa novo.
- **Gate:** `empresas.temCaixa(emp)` (= acesso liberado + plano completo) no front (cadeado/upsell) e no
  backend (403); o gate do front decide pela **resposta da API** (evita cadeado falso na navegação inicial).
- **Dados:** tabelas `caixas` (+ `operador`, `obs_abertura`, `contado_eletronico`, `detalhe_fechamento`
  jsonb com `contadoPorForma`/`esperadoPorForma`/`diferencaPorForma`) e `caixa_movimentos`
  (`recebimento|cancelamento|estorno|sangria|suprimento`) + coluna `pedidos.recebido_em`. Puros em
  `src/caixa-calc.js`, `public/relatorio-caixa.js` e `public/comprovante-caixa.js`; orquestração em `src/caixa.js`. Migrations
  `20260620120000`/`20260620130000`/`20260620140000`.

## PDV — vendas no local (Plano Completo)

Aba **PDV** no painel (gate `temPdv`, front+back) para registrar venda de balcão. **Exige caixa
aberto** (senão mostra "Abra o caixa para vender"). Fluxo: grade de produtos (chips de categoria +
busca) → toque adiciona ao carrinho; itens com **grupo da biblioteca**, **variações** ou por **kg** abrem um mini-modal
(peso/adicionais/observação). Desde 2026-12-09 a venda **fecha no próprio carrinho**, no padrão do
elprato (protótipo e prints em `design/canvas/pdv-elprato/`; não há mais modal "Finalizar venda"):
**tipo de venda** em tiles com ícone (`[Balcão] [Entrega] [Comanda]`, `#pdvTipo`), formas de
pagamento em tiles (`#pdvCheckout`), **valor recebido** com troco em Dinheiro, **Dividir pagamento**
(linhas "Pagamento N"; com duas linhas, a outra completa o total), **Desconto** (modal R$ ou %) e
**CPF na nota** (opcional). O botão do rodapé registra direto e muda de nome: "Registrar venda",
"Registrar venda A Prazo", "Registrar entrega" ou "Abrir comanda". O que falta (forma, valor,
endereço) vira aviso e leva o foco ao campo. **A Prazo** abre o modal **Venda A Prazo** (busca do
cliente, crédito, vencimento e valor, reaproveitando `ContasReceber.blocoPrazo("pdvReceber")`);
valor abaixo do total passa a venda para o modo dividir com o restante em outra forma.
**Retirada não existe no PDV** (segue como opção do cardápio web e no histórico); nos modos Mesa e
Acrescentar à Comanda o seletor e o fechamento somem (o tipo é fixo e a cobrança é depois).

**Entrega no PDV:** o tile **Entrega** abre o modal **Dados da entrega** no mesmo clique (telefone e
nome obrigatórios, CEP que autopreenche via `window.EnderecoCep` com aviso na tela, rua, número,
complemento, bairro e ponto de referência, que vai no fim do endereço). O **telefone vem primeiro**:
completo, busca o cliente da empresa (`POST /api/pdv/cliente`, `pdv.operar`, `clientes.buscarParaPdv`)
e preenche nome e último endereço (o de `enderecos`; sem ele, o do cadastro do painel), sem apagar o
que o operador digitou. Cliente novo é cadastrado quando a venda de Entrega é registrada
(`clientes.registrarDoPedido`, best-effort, igual ao cardápio web). Cancelar sem dados volta ao tipo anterior.
Salvo, o carrinho mostra o cartão do endereço (lápis para editar) e a escolha **Pagar agora** /
**Pagar na entrega**. O **frete** é
**calculado pelo servidor** (`POST /api/pdv/frete`, autenticada: fixo = `taxaFixa` da config; raio =
geocode + Haversine + faixa) e entra como linha **Frete** no RESUMO (`Total = Subtotal − Desconto +
Frete`), na linha **Entrega** do rodapé do carrinho, com **lixeira** para zerar (cortesia) em endereço **dentro** da área. **"Fora da área"
bloqueia** (front mantém o overlay aberto + aviso; servidor responde 400) — o operador decide
Balcão ou ajusta o endereço, em vez de cobrar 0 em silêncio; `incompleto` (CEP/número)
também avisa. Raio sem endereço da loja ou sem faixas, e bairro sem bairros, voltam com
`naoConfigurado`: o aviso é "Entrega não configurada. Configure em Configurações > Entrega.",
e não "fora da área". O servidor é a fonte de verdade
do frete: aceita do cliente **apenas** 0 (cortesia) ou o valor calculado (`pdv.freteEfetivo`).

Ao finalizar (`POST /api/pdv/vender`): o servidor **recalcula** a venda pelo cardápio (`src/pdv.js`,
fonte de verdade — nunca confia no preço do cliente) e resolve o frete (Entrega). O comportamento
depende do **tipo de venda** (todos com `origem='pdv'` e **baixa de estoque ATÔMICA** —
`store.baixarEstoqueTx`: `FOR UPDATE` no tenant + revalida + decrementa; falta de estoque desfaz a venda):

- **Balcão** (paga na hora): `caixa.venderLocal` grava numa transação o pedido **já `recebido_em`** +
  **1 movimento de recebimento por forma** no caixa; aparece no **Caixa** (card da forma em Vendas do dia).
  Imprime
  **cozinha (se houver item marcado) + cupom**.
- **Entrega com "Pagar agora"** (`pagarAgora: true` no corpo, desde 2026-12-09): mesmo caminho do
  Balcão (`caixa.venderLocal`), pedido **recebido** + movimento no caixa, A Prazo e dividir aceitos.
- **Entrega com "Pagar na entrega"** (`pagarAgora` diferente de `true`): pedido nasce **"a receber"**
  (`recebido_em` nulo), **sem movimento no caixa** (mas exige caixa aberto e do dia, como o Balcão);
  guarda a **forma prevista** e o **troco para** em `pedidos.pagamento`/`troco_para`, como o
  cardápio web (`pdv.pagamentoPrevisto`: forma fora da config ou A Prazo vira vazio; troco só em
  dinheiro e acima do total). Vai para **Pedidos** e o recebimento é feito **depois** (botão
  Receber). Impressão nos dois casos: cozinha (se houver) + cupom (tem os dados da entrega).
  **Retirada não é tipo de venda do PDV**: pedidos
  de Retirada continuam nascendo pelo **cardápio web** (mesmo caminho "a receber", impressão só de
  cozinha) e seguem aparecendo no histórico/Pedidos normalmente.
- **Comanda** (pedido em aberto, sem cobrança na abertura): nasce **"a receber"** como
  a Entrega (`recebido_em` nulo, sem caixa) e **não imprime cupom** (D-14) — quando há item de
  cozinha, sai só a via de cozinha. No carrinho há uma **identificação opcional**
  (nome/mesa/referência, `#pdvComandaId`) gravada em `pedidos.cliente` — o campo **Cliente** da aba
  Pedidos — que também volta no banner do modo acréscimo ("Acrescentando à Comanda #NN · Maria").
  O atendente reabre o pedido pela aba **Pedidos** (modal de detalhe) ou pela seção **Comandas
  abertas** da aba Mesas (sem filtro de data, mais antigas primeiro — ver
  `docs/sprintx/features/comandas-abertas-mesas/`) e usa **"Acrescentar item"** — vale para
  **qualquer pedido a receber**, não só Comanda (D-07) — que leva o PDV ao modo "Acrescentando à
  Comanda #NN" e chama `POST /api/pedidos/:id/itens` (via Pedidos) ou `POST /api/comandas/:id/itens`
  (via Mesas/Comandas, mesmo serviço `acrescentarItens` em `src/pedidos.js`: UPDATE incremental com
  `FOR UPDATE`, 409 de estoque); a cozinha recebe **só a via da rodada nova**. Fechamento pelo botão
  **"Receber pagamento"**, mesmo endpoint de Entrega/Retirada (`receberPedido` em `src/caixa.js`). Com
  caixa vencido (de outro dia) a Comanda recebe no caixa antigo, como a mesa; só o acréscimo fica
  bloqueado. Até 2026-12-14 o recebimento também era bloqueado, e a loja travava: o fechamento recusa
  enquanto houver pedido a receber. Cancelar item já enviado à cozinha pede o segundo aviso.

As vias vão para `impressao_fila` (tipo `pdv`, ordem cozinha→cupom) e saem pelo **agente**. O PDV
**nunca** abre o modal de "novo pedido" — esse alerta é escopado **no servidor** aos pedidos de
**`origem='web'`** (cardápio web; filtro em `pedidos.ultimo`/`pendentes`). Cliente é opcional (padrão "Balcão"). Layout otimizado para toque (carrinho vira folha no
mobile). Coluna `pedidos.desconto` (migration `20260624140000`); puros em `src/pdv.js`
(`test/pdv.test.js`); tela em `public/app.js` (`carregarPdv`/`renderPdv*`).

### Fora do v1 do caixa/PDV (futuro)

- Venda presencial **sem** caixa aberto e **item avulso** (fora do cardápio).
- **Formas de pagamento detalhadas + taxa** (Crédito/Débito/PIX maquininha/conta; recebimento líquido) — ROADMAP P3.
- **Conferência cega, justificativa de diferença, limite de gaveta, tolerância de divergência e
  múltiplos operadores/permissões** — gaps de mercado mapeados no ROADMAP P3.
- Gaveta física, corte ESC/POS fino, TEF — dependem do **agente local** (ver ROADMAP).

---

## 4º benefício do Completo — Controle de estoque com histórico

**Gate:** as quatro rotas usam `exigeAuth` + **`exigePdv`** (o mesmo gate de Plano Completo que PDV
e Mesas reusam; a mensagem dele, "Recurso do Plano Completo", é genérica e serve). No front, a aba
mostra o convite de plano quando a rota responde **403**, no padrão do `caixa-lock`.

**Onde:** Cadastros → Produtos → **Controle de estoque** (o slot que era "Em breve").

**O que a tela resolve.** O estoque existia desde a v0.20 (`item.estoque` no jsonb), mas só dava
para enxergar e ajustar **um item por vez**, dentro do editor do Cardápio. Faltavam três coisas:
visão de conjunto ("o que está acabando"), histórico ("sumiu quantidade, foi venda ou perda?") e
devolução no cancelamento (a venda dava baixa, nenhum dos cinco caminhos de cancelamento devolvia).

- **Lista:** uma linha por **saldo**, não por produto. Produto com variações não tem número só dele,
  então cada variação entra recuada sob ele. Três contadores no topo (Esgotados, Abaixo do mínimo,
  Controlados) que também **filtram**, mais busca e os chips Só controlados / Todos / Esgotados /
  Baixo. Produto sem controle aparece apagado, com um botão **Controlar** que liga o controle ali
  mesmo, sem abrir o editor do Cardápio.
- **Página do produto** (desde 2026-12-09, no lugar da gaveta): troca de lugar com a lista, como o
  extrato do cliente em Contas a Receber. Mostra saldo, **custo médio**, **valor em estoque** (saldo ×
  custo) e mínimo; a linha dos últimos 30 dias (entrou, saiu em vendas e perdas, voltou de
  cancelamentos); e duas abas. **Movimentos** tem o extrato paginado por cursor, com filtro por tipo.
  **Entradas e custo** mostra só as entradas com preço: estoque e custo antes e depois de cada uma.
  Movimento de venda leva o número do pedido, que abre a aba Pedidos filtrada nele.
- **Lançamento em modal:** Entrada, Perda, Contagem, "Começar a controlar" e "Alterar mínimo" abrem
  o mesmo modal, com a conferência (antes e depois) na tela antes de gravar. No celular ele ocupa a
  tela inteira.
- **Entrada com preço e custo médio:** o dono informa **quantidade** (embalagens), **unidades (ou kg)
  na embalagem** e, se quiser, o **preço da embalagem**. Entra no estoque quantidade × embalagem, sempre
  em unidade-base (a apresentação "1 fardo × 12" não é gravada). Total pago = quantidade × preço.
  Com estoque positivo e custo conhecido, o custo vira a **média ponderada**; com estoque zerado (ou
  sem custo anterior), vira o custo da entrada; sem preço, o saldo soma e o custo não muda (D-P1-01
  de [estoque-e-custos](estoque-e-custos/02-DECISOES-PENDENTES.md)). O custo é guardado com 6 casas
  e exibido com 2. A Entrada não tem observação; Perda e Contagem guardam o motivo.
- **O motivo é declarado no gesto:** botões Entrada, Perda e Contagem, em vez de editar o número e
  explicar depois. O extrato nasce legível. A regra de cada um (soma, subtrai, substitui) e a frase
  de conferência antes de gravar estão em [modelo-dados.md](arquitetura/modelo-dados.md).
- **Cancelamento devolve ao estoque** nos cinco caminhos (pedido inteiro, item do pedido, mesa, item
  da comanda e pedido já pago), com a caixinha "devolver ao estoque" **marcada por padrão**.
  Desmarcar não devolve e não gera movimento: prato feito e descartado é perda, não devolução.
- **No celular** as três ações saem da linha e ficam na página do produto; o extrato vira cartões.

**Onde mora o código:** `src/estoque-db.js` (único ponto que fala com a tabela), `public/estoque.js`
(cálculo puro, dual-mode), `src/store.js` (`baixarEstoqueTx`/`devolverEstoqueTx`/`ajustarEstoqueTx`),
rotas em `src/servidor.js`, tela em `public/app.js` (`carregarEstoque`/`renderEstoque`/`estAbrirProduto`/`estAbrirModal`).
Tabela `estoque_movimentos` (migration `20260813120000`, colunas de custo em `20261209120000`), retenção
de 60 meses (5 anos) no `index.js`. O custo médio mora no `precoCusto` do item ou da variação.

### Fora do escopo desta etapa (futuro)

- **Estoque por opção de complemento** (o "Bacon" que acaba e some da opção): entra com Insumos.
- **Insumos e ficha técnica** (etapa 4/4 do split de Produtos).
- **Extrato geral do restaurante** (todos os movimentos numa lista): hoje o extrato é por produto.
- **Modo contagem em lote** para inventário de fim de mês.
- **Compra e fornecedor:** a entrada daqui já tem preço e custo médio, mas não é um documento de
  compra (sem fornecedor, nota, rateio ou parcelas). A evolução aprovada está em [`estoque-e-custos/`](estoque-e-custos/README.md): Compras
  será construída antes de Insumos operacionais e alimentará saldo e custo de produtos/insumos.
- **Alerta ativo** (e-mail/WhatsApp avisando que acabou): a tela mostra, ninguém é notificado.
