# Actions: Rebaixar para o Essencial desliga o frete por raio e por bairro

> Identificador: `001-downgrade-frete-avancado`
> Data: `2026-12-01`
> Roadmap: `_reversa_forward/001-downgrade-frete-avancado/roadmap.md`

## Resumo

| Métrica | Valor |
|---------|-------|
| Total de ações | 26 |
| Paralelizáveis (`[//]`) | 9 |
| Maior cadeia de dependência | 10 (T007 → T012 → T013 → T014 → T015 → T016 → T017 → T021 → T023 → T026) |

## Fase 1, Preparação

| ID | Descrição | Dependências | Paralelismo | Arquivo alvo | Confidência | Status |
|----|-----------|--------------|-------------|--------------|-------------|--------|
| T001 | Consulta só de leitura em produção: quantos tenants no Essencial têm `config.frete.modo` em raio ou bairro e, desses, quantos têm taxa fixa efetiva zero. Registrar só slug e totais | - | `[//]` | `_reversa_forward/001-downgrade-frete-avancado/afetados-producao.md` | 🟢 | `[X]` |
| T002 | Protótipo da faixa "frete avançado pausado" na aba Entrega (estado normal e estado em destaque quando a taxa fixa é zero), semeado com os tokens reais de `public/style.css` | - | `[//]` | `design/canvas/frete-avancado-pausado/` (Claude Design) | 🟢 | `[X]` |
| T003 | Protótipo da confirmação de troca para o Essencial com o aviso de frete e o campo de taxa fixa (estados: sem campo, com campo, erro de valor) | - | `[//]` | `design/canvas/frete-avancado-pausado/` (Claude Design) | 🟢 | `[X]` |
| T004 | Protótipo do cardápio web com Entrega indisponível e Retirada disponível, em celular e desktop | - | `[//]` | `design/canvas/frete-avancado-pausado/` (Claude Design) | 🟢 | `[X]` |
| T005 | Textos das telas e das recusas (faixa, aviso de rebaixamento, 409 do plano, `mensagem` do frete `sem_taxa`, recusa do pedido) pela skill `copy-nymbus`, sem travessão | T002, T003, T004 | - | `_reversa_forward/001-downgrade-frete-avancado/textos.md` | 🟢 | `[X]` |
| T006 | Portão: registrar a aprovação do dono para os três protótipos e os textos. Nenhuma ação de tela (T018, T020, T021) começa sem esta | T005 | - | `_reversa_forward/001-downgrade-frete-avancado/textos.md` | 🟢 | `[X]` |

## Fase 2, Testes

| ID | Descrição | Dependências | Paralelismo | Arquivo alvo | Confidência | Status |
|----|-----------|--------------|-------------|--------------|-------------|--------|
| T007 | Testes unitários de `freteEfetivo`: com acesso devolve o salvo; sem acesso com fixo devolve fixo (inclusive taxa zero); sem acesso com raio/bairro e taxa > 0 devolve fixo; sem acesso com raio/bairro e taxa zero devolve `entregaIndisponivel` com motivo `sem_taxa`; nunca altera o objeto de entrada | - | `[//]` | `test/frete.test.js` | 🟢 | `[X]` |
| T008 | Teste unitário que trava a equivalência entre `empresas.temPdv` e `empresas.temFreteRaio` (roadmap D-10), com mensagem apontando este roadmap | - | `[//]` | `test/frete-porteiros.test.js` | 🟢 | `[X]` |
| T009 | Teste de integração: tenant Essencial com config raio e taxa fixa R$ 7,00; vitrine pública mostra modo fixo, frete do checkout devolve 7,00 sem geocodificar, pedido de Entrega a qualquer distância grava 7,00 | - | `[//]` | `test/integracao/frete-plano.test.js` | 🟢 | `[X]` |
| T010 | Teste de integração na mesma bateria: taxa fixa zero com config bairro deixa a vitrine com `entregaIndisponivel`, o frete com `sem_taxa`, o pedido de Entrega com 409 e o de Retirada com 200; tenant Completo com raio segue cobrando pela faixa e recusando fora da área | T009 | - | `test/integracao/frete-plano.test.js` | 🟢 | `[X]` |
| T011 | Teste de integração na mesma bateria: `PUT /api/config` no Essencial com modo raio grava raio (não fixo) e não geocodifica; ao subir o tenant para Completo, o frete volta a ser pela faixa sem nova edição | T010 | - | `test/integracao/frete-plano.test.js` | 🟢 | `[X]` |

## Fase 3, Núcleo

| ID | Descrição | Dependências | Paralelismo | Arquivo alvo | Confidência | Status |
|----|-----------|--------------|-------------|--------------|-------------|--------|
| T012 | Implementar `freteEfetivo(config, temAcessoAvancado)` pura sobre `freteDeConfig` e exportar | T007 | - | `src/frete.js` | 🟢 | `[X]` |
| T013 | `GET /api/c/:slug`: projeção de frete via `freteEfetivo(config, empresas.temFreteRaio(emp))`, com `entregaIndisponivel: true` quando for o caso; `taxaEntrega` legado igual à taxa efetiva | T012, T009 | - | `src/servidor.js` | 🟢 | `[X]` |
| T014 | `POST /api/c/:slug/frete`: usar o modo efetivo; no fixo, responder a taxa sem CEP nem geocodificação; indisponível responde `entrega_disponivel: false, motivo: "sem_taxa"` com o texto de T005 (provisório até T006) | T013 | - | `src/servidor.js` | 🟢 | `[X]` |
| T015 | `POST /api/c/:slug/pedido`: usar o modo efetivo; Entrega indisponível responde 409 sem gravar; Retirada segue igual | T014 | - | `src/servidor.js` | 🟢 | `[X]` |
| T016 | `PUT /api/config`: remover a troca para fixo; sem `temFreteRaio`, preservar o modo e pular a geocodificação do raio | T015, T011 | - | `src/servidor.js` | 🟢 | `[X]` |
| T017 | `POST /api/assinatura/plano`: aceitar `taxaFixa` opcional; no rebaixamento com modo salvo raio/bairro e taxa zero, 409 `{ precisaTaxaFixa: true, modo }` sem `taxaFixa` válido; com ele, gravar `atendimento.taxaEntrega` e seguir. Teste junto, condicionado ao ambiente de pagamento de teste, como `test/integracao/stripe.test.js` | T016 | - | `src/servidor.js` | 🟡 | `[X]` |

## Fase 4, Integração

| ID | Descrição | Dependências | Paralelismo | Arquivo alvo | Confidência | Status |
|----|-----------|--------------|-------------|--------------|-------------|--------|
| T018 | Cardápio web: com `entregaIndisponivel`, Entrega desabilitada com o texto de T005 e Retirada selecionada; tratar `motivo: "sem_taxa"` do frete e o 409 do pedido sem falar em "fora da área" | T014, T015, T006 | - | `public/cardapio.js` | 🟢 | `[X]` |
| T019 | Salvar config no painel: remover o `modoPermitido` que força fixo; o modo marcado (inclusive o salvo raio/bairro) é enviado como está | T016 | - | `public/app.js` | 🟢 | `[X]` |
| T020 | Faixa "frete avançado pausado" na aba Entrega, conforme o protótipo de T002: calculada com `planoAtual` e a config carregada, estado em destaque com taxa zero, botão para os planos | T006, T019 | - | `public/app.js`, `public/admin.html`, `public/style.css` | 🟢 | `[X]` |
| T021 | `trocarPlanoAcao`: no rebaixamento com raio/bairro, aviso conforme T003; com taxa zero, campo de taxa fixa (`Dinheiro.mascarar/valor`) no modal, envio de `taxaFixa` e tratamento do 409 `precisaTaxaFixa` | T017, T006, T020 | - | `public/app.js`, `public/style.css` | 🟡 | `[X]` |

## Fase 5, Polimento

| ID | Descrição | Dependências | Paralelismo | Arquivo alvo | Confidência | Status |
|----|-----------|--------------|-------------|--------------|-------------|--------|
| T022 | Atualizar a regra de frete por plano: cobrança decidida pelo plano na hora, configuração guardada, Entrega indisponível com taxa zero, PDV fora por construção | T016 | `[//]` | `docs/planos-e-frete.md` | 🟢 | `[X]` |
| T023 | Conferência visual em desktop e celular das três telas (skill `playwright-cli`): aba Entrega, confirmação de rebaixamento, cardápio web com Entrega indisponível | T018, T020, T021 | - | `_reversa_forward/001-downgrade-frete-avancado/validacao-visual.md` | 🟢 | `[X]` |
| T024 | Marcar G-03 e a correção nº 4 como resolvidas na lista de correções | T017 | `[//]` | `.reversa/context/correcoes-pendentes.md` | 🟢 | `[X]` |
| T025 | Registro no PROGRESSO (Em Andamento ao começar; Concluído com o relatório de testes ao fim) e entrada no CHANGELOG | T023 | - | `PROGRESSO.md` | 🟢 | `[X]` |
| T026 | Suítes completas verdes: `npm test`, `npm run test:ci`, `npm run test:integracao`, `npm run check`, com os testes novos vistos falhando antes do núcleo | T023 | - | `test/` | 🟢 | `[X]` |

## Notas de execução

- T002 a T004: o protótipo vive no canvas do Claude Design https://claude.ai/artifact/PqPwShJMarH5LGaMU97owa (7 pranchetas), com cópia versionada em `design/canvas/frete-avancado-pausado/`. Uma primeira versão em HTML avulso foi descartada: o Claude Design estava disponível e é a ferramenta padrão.
- T001 toca produção só para leitura (regra global "produção é somente leitura"). Expor apenas slug e totais.
- T017 fica 🟡: a rota exige o provedor de pagamento configurado antes de qualquer regra (`503` sem ele), então o teste automático só roda no ambiente de teste do provedor. A regra pode ser coberta também por teste unitário de uma função pura de decisão, se o `/reversa-coding` extrair uma.
- T021 fica 🟡 porque herda a confidência de T017.

## Histórico de alterações

| Data | Alteração | Autor |
|------|-----------|-------|
| 2026-12-01 | Versão inicial gerada por `/reversa-to-do` | reversa |
| 2026-12-02 | Todas as 26 ações executadas por `/reversa-coding` | reversa |
