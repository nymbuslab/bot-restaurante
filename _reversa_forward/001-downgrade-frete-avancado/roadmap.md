# Roadmap: Rebaixar para o Essencial desliga o frete por raio e por bairro

> Identificador: `001-downgrade-frete-avancado`
> Data: `2026-12-01`
> Requirements: `_reversa_forward/001-downgrade-frete-avancado/requirements.md`
> Confidência: 🟢 CONFIRMADO, 🟡 INFERIDO, 🔴 LACUNA

## 1. Resumo da abordagem

Uma função pura nova em `src/frete.js`, `freteEfetivo(config, temAcessoAvancado)`, passa a ser a fonte única do frete que vale numa cobrança. Ela parte do `freteDeConfig` que já existe e, quando o restaurante não tem acesso ao frete avançado, devolve o modo `fixo` com a taxa fixa. Se o modo salvo for raio ou bairro e a taxa fixa for zero, devolve a Entrega como indisponível. Os três pontos do cardápio web que hoje chamam `freteDeConfig` direto passam a chamar `freteEfetivo` com o porteiro `empresas.temFreteRaio(emp)`: a vitrine pública, o frete do checkout e a gravação do pedido web. O PDV não muda: ele já exige o Plano Completo (`exigePdv`, mesmo porteiro do frete avançado), então um restaurante rebaixado nem abre o PDV. A configuração salva nunca é reescrita: o `PUT /api/config` e o salvar do painel deixam de trocar o modo para fixo. A troca para o Essencial pelo painel passa a pedir a taxa fixa quando ela falta, com a regra conferida no servidor. As telas novas (faixa na aba Entrega, passo da taxa no rebaixamento e Entrega indisponível no cardápio web) passam por protótipo antes do código.

## 2. Princípios aplicados

`.reversa/principles.md` não existe neste projeto. Valem as regras do `CLAUDE.md` do projeto:

| Princípio | Como a feature se relaciona | Status |
|-----------|------------------------------|--------|
| Servidor é a fonte de verdade do preço (ADR-006) | O modo efetivo é decidido no servidor a cada cobrança; o navegador só exibe | respeita |
| Porteiro único por recurso (ADR-007, RN-05) | Reusa `empresas.temFreteRaio`, sem regra nova de plano | respeita |
| Protótipo antes de UI (CLAUDE.md) | Etapa própria de protótipo em `design/canvas/` antes de qualquer tela | respeita |
| Valores monetários via `dinheiro.js` (CLAUDE.md) | O campo de taxa fixa no rebaixamento usa `Dinheiro.mascarar/valor` | respeita |
| Voz da marca `copy-nymbus`, sem travessão | Textos da faixa, do aviso e das recusas passam pela skill | respeita |

## 3. Decisões técnicas

| ID | Decisão | Justificativa | Alternativas descartadas | Confidência |
|----|---------|----------------|--------------------------|-------------|
| D-01 | Criar `freteEfetivo(config, temAcessoAvancado)` pura em `src/frete.js`, sobre `freteDeConfig` | Um lugar só decide o modo; testável sem banco; os quatro pontos não divergem | Conferir o plano em cada rota (quatro cópias); reescrever a config na troca de plano (requirements, sessão de 2026-12-01) | 🟢 |
| D-02 | O acesso vem de `empresas.temFreteRaio(emp)` em quem chama | Porteiro existente; a função pura não fala com o banco | Passar `emp` para dentro de `src/frete.js` (acopla módulo puro ao cadastro) | 🟢 |
| D-03 | "Taxa sem valor" = `freteDeConfig(config).taxaFixa <= 0` com modo salvo raio ou bairro | O painel grava a taxa em `atendimento.taxaEntrega` e campo vazio vira 0; não há como distinguir vazio de zero (Lacuna técnica do requirements) | Campo novo "taxa preenchida" (exige migração de dado jsonb e mudança no salvar, sem ganho para o dono) | 🟢 |
| D-04 | Entrega indisponível sai como sinal explícito: `entregaIndisponivel: true` na vitrine e motivo `sem_taxa` nas respostas de frete | O cardápio web hoje só conhece "fora da área"; reusar esse caminho mostraria mensagem errada ao cliente | Simular "fora da área" com faixa vazia (mensagem enganosa) | 🟢 |
| D-05 | `PUT /api/config` deixa de trocar o modo para fixo; sem acesso, só pula a geocodificação do raio | RN-F03: o modo escolhido fica guardado; sem acesso, geocodificar gastaria chamada externa à toa | Manter a troca silenciosa (contraria RN-F03) | 🟢 |
| D-06 | O salvar do painel (`public/app.js`, `modoPermitido`) deixa de forçar fixo; o modo salvo é preservado. O rádio "fixo" continua escolhível de propósito | Mesmo motivo de D-05, do lado da tela | Só corrigir o servidor (a tela continuaria trocando o modo antes de enviar) | 🟢 |
| D-07 | `POST /api/assinatura/plano` aceita `taxaFixa` opcional; no rebaixamento com modo avançado e taxa zero sem `taxaFixa`, responde 409 `{ precisaTaxaFixa: true }`; com `taxaFixa > 0`, grava em `atendimento.taxaEntrega` antes de trocar o plano | RN-F06 conferida no servidor, não só no modal; um request direto não escapa | Só pedir no modal (navegador decide); pedir taxa depois da troca (janela com entrega indisponível) | 🟡 |
| D-08 | Troca de plano pelo super-admin e pelo provedor de pagamento não muda; cai na rede de segurança de RN-F05 | Decisão do dono: nos caminhos sem o dono na tela, entrega indisponível até preencher | Bloquear a troca no super-admin (impede ação administrativa legítima) | 🟢 |
| D-09 | A faixa da aba Entrega é calculada no navegador com `planoAtual` e a config já carregada | Os dois dados já estão na tela; nenhuma rota nova | Rota nova de "estado do frete" (redundante) | 🟢 |
| D-10 | O PDV fica fora do escopo de código | `temPdv` e `temFreteRaio` são a mesma regra (acesso liberado e plano `completo`); sem acesso ao frete avançado, o PDV já responde 403 antes de calcular frete. RF-04 é atendido por construção, e um teste trava essa equivalência | Passar o PDV por `freteEfetivo` mesmo assim (código sem caminho que o exercite) | 🟢 |

## 4. Premissas

| Premissa | Origem (`requirements.md` seção) | Risco se errada |
|----------|----------------------------------|-----------------|
| Gravar a taxa fixa e trocar o plano em sequência (D-07) não precisa ser atômico: se a troca no provedor falhar, a taxa fixa preenchida fica gravada | 5. RF-09 | Baixo: a taxa fixa só vale no modo fixo ou no rebaixamento; não muda a cobrança de quem continua no Completo |

## 5. Delta arquitetural

| Componente | Arquivo de origem no legado | Tipo de mudança | Resumo |
|------------|------------------------------|-----------------|--------|
| Frete (cálculo puro) | `_reversa_sdd/frete-e-endereco/design.md`, `src/frete.js` | componente-novo | `freteEfetivo` sobre `freteDeConfig` |
| Vitrine pública do cardápio web | `_reversa_sdd/cardapio-web-publico/`, `src/servidor.js` (`GET /api/c/:slug`) | contrato-alterado | projeção de frete passa pelo modo efetivo; campo novo `entregaIndisponivel` |
| Frete do checkout | `src/servidor.js` (`POST /api/c/:slug/frete`) | regra-alterada | usa o modo efetivo; motivo `sem_taxa` |
| Pedido do cardápio web | `src/servidor.js` (`POST /api/c/:slug/pedido`) | regra-alterada | usa o modo efetivo; recusa Entrega indisponível |
| Salvar configuração | `src/servidor.js` (`PUT /api/config`), `public/app.js` (salvar config) | regra-alterada | para de trocar o modo para fixo |
| Troca de plano pelo painel | `_reversa_sdd/assinatura-e-planos/design.md`, `src/servidor.js` (`POST /api/assinatura/plano`), `public/app.js` (`trocarPlanoAcao`) | contrato-alterado | `taxaFixa` opcional e 409 `precisaTaxaFixa` |
| Tela de Entrega do painel | `public/app.js` (`renderEntregaModo`), `public/admin.html` | componente-novo | faixa "frete avançado pausado" |
| Página do cardápio web | `public/cardapio.js` | regra-alterada | Entrega indisponível com Retirada disponível |

## 6. Delta no modelo de dados

- Resumo das mudanças: nenhuma tabela, coluna ou migração. Muda só a regra de leitura do jsonb `empresas.config.frete` (deixa de ser reescrito ao salvar no Essencial) e a escrita da taxa fixa no rebaixamento pelo painel.
- Detalhe completo em: `_reversa_forward/001-downgrade-frete-avancado/data-delta.md`

## 7. Delta de contratos externos

| Contrato | Tipo | Arquivo de detalhe |
|----------|------|--------------------|
| Cardápio web público (vitrine, frete, pedido) | HTTP | `_reversa_forward/001-downgrade-frete-avancado/interfaces/cardapio-web-frete.md` |
| Troca de plano pelo painel | HTTP | `_reversa_forward/001-downgrade-frete-avancado/interfaces/assinatura-plano.md` |

## 8. Plano de migração

1. n/a para banco: sem migração.
2. Restaurantes que hoje estão no Essencial com modo salvo raio ou bairro (rebaixados antes desta entrega) passam a cobrar a taxa fixa no próximo deploy; os que tiverem taxa zero ficam com a Entrega indisponível. Antes do deploy, rodar uma consulta só de leitura em produção contando esses casos, para o dono avisar os afetados.
3. Ordem de entrega: protótipo aprovado, depois servidor (cobrança correta já protege o caixa), depois telas.

## 9. Riscos e mitigações

| Risco | Impacto | Probabilidade | Mitigação |
|-------|---------|---------------|-----------|
| Restaurante já rebaixado com taxa zero perde Entrega no deploy | alto | baixo | Consulta de leitura antes do deploy (passo 2 do plano de migração) e aviso aos afetados |
| Um dos três pontos esquecido continua cobrando raio | alto | baixo | Teste de integração por ponto (vitrine, frete, pedido web) com tenant Essencial e config raio |
| Alguém separar `temPdv` de `temFreteRaio` no futuro e o PDV passar a calcular frete avançado sem acesso | médio | baixo | Teste unitário que trava a equivalência dos dois porteiros, apontando este roadmap |
| Página antiga do cardápio aberta no celular do cliente não conhece `entregaIndisponivel` | médio | médio | O servidor recusa o pedido de Entrega de qualquer forma (409 com mensagem); a página nova mostra antes |
| Regressão para quem está no Completo | alto | baixo | Testes atuais de frete por raio e bairro seguem verdes; cenário Gherkin "Completo não muda nada" vira teste |
| Mensagens novas fora da voz da marca | baixo | médio | Textos passam pela skill `copy-nymbus` na etapa de protótipo |

## 10. Critério de pronto

- [ ] Protótipo das telas aprovado pelo dono e salvo em `design/canvas/`
- [ ] Todas as ações do `actions.md` marcadas `[X]`
- [ ] `npm test`, `npm run test:ci` e `npm run test:integracao` verdes, com testes novos vistos falhando antes
- [ ] Telas conferidas em desktop e celular (skill `playwright-cli`)
- [ ] Consulta de leitura de afetados em produção feita antes do deploy
- [ ] `cross-check.md` (se executado) sem CRITICAL nem HIGH
- [ ] `regression-watch.md` gerado
- [ ] Re-extração reversa executada e sem regressão vermelha (recomendado, não obrigatório)

## 11. Histórico de alterações

| Data | Alteração | Autor |
|------|-----------|-------|
| 2026-12-01 | Versão inicial gerada por `/reversa-plan` | reversa |
