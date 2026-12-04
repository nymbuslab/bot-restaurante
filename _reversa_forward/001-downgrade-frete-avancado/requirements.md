# Requirements: Rebaixar para o Essencial desliga o frete por raio e por bairro

> Identificador: `001-downgrade-frete-avancado`
> Data: `2026-12-01`
> Pasta da extração reversa: `_reversa_sdd/`
> Confidência: 🟢 CONFIRMADO, 🟡 INFERIDO, 🔴 LACUNA / DÚVIDA
> Origem: correção pendente nº 4 e lacuna G-03 da extração

## 1. Resumo executivo

O frete por raio de distância e por bairro é recurso do Plano Completo, mas o sistema só confere o plano quando o dono salva a configuração de entrega. Um restaurante que passa do Completo para o Essencial continua cobrando por raio ou bairro no cardápio web e no PDV até salvar a configuração de novo. A feature faz o plano valer em toda cobrança de frete, para o restaurante no Essencial cobrar só a taxa fixa, e avisa o dono do que mudou, sem que ele perca a configuração que montou.

## 2. Contexto a partir do legado

| Fonte | Trecho relevante | Confidência |
|-------|------------------|-------------|
| `_reversa_sdd/domain.md#4.5 Frete` (RN-42) | Essencial só tem taxa fixa; raio e bairro exigem Plano Completo ao salvar a configuração; o cálculo não reconfere o plano | 🟢 |
| `_reversa_sdd/domain.md#4.1 Conta, acesso e assinatura` (RN-05) | Todo recurso do Completo exige acesso liberado e plano `completo`, com porteiro separado por recurso | 🟢 |
| `_reversa_sdd/domain.md#4.1 Conta, acesso e assinatura` (RN-07) | Troca de plano tem efeito imediato | 🟢 |
| `_reversa_sdd/domain.md#4.5 Frete` (RN-45) | O frete é recalculado no servidor na hora de gravar o pedido, inclusive no PDV | 🟢 |
| `_reversa_sdd/frete-e-endereco/requirements.md#Regras de Negócio` | "Essencial: só fixo; o gate é aplicado ao salvar a config"; "Downgrade não desliga raio/bairro já gravados" | 🟢 / 🟡 |
| `_reversa_sdd/frete-e-endereco/tasks.md#T-08` | Conferir o plano na hora de calcular, ou rebaixar o modo na troca de plano; decisão em aberto | 🟡 |
| `_reversa_sdd/gaps.md#G-03` | Ao salvar, o modo cai para fixo em silêncio; até salvar, segue cobrando por raio/bairro; falta decidir abordagem e aviso ao dono | 🟡 |
| `_reversa_sdd/assinatura-e-planos/design.md#Troca de plano` | O plano muda por três caminhos: troca pelo painel, troca pelo super-admin e evento do provedor de pagamento | 🟢 |
| `_reversa_sdd/adrs/007-dois-planos-com-porteiros-por-recurso.md` | Decisão de ter dois planos com um porteiro por recurso | 🟢 |

Pontos do sistema onde o frete é decidido hoje (conferidos no código em 2026-12-01): a vitrine pública do cardápio web (que diz ao cliente qual modo de frete vale), o cálculo do frete no checkout do cardápio web, a gravação do pedido do cardápio web e o cálculo do frete no PDV (usado na tela e na gravação da venda). 🟢

## 3. Personas e cenários de uso

| Persona | Objetivo | Cenário-chave |
|---------|----------|---------------|
| Dono do restaurante no Essencial, vindo do Completo | Saber quanto o cliente paga de entrega depois de trocar de plano | Rebaixou o plano para economizar e precisa que a entrega continue funcionando com a taxa fixa, sem perder as faixas que montou |
| Cliente final no cardápio web | Fazer um pedido com entrega e ver a taxa certa | Abre o cardápio de um restaurante que acabou de ir para o Essencial e vê a taxa fixa, não a do raio |
| Operador do PDV | Lançar uma venda de Entrega | Lança a entrega e o sistema cobra a taxa fixa, igual ao cardápio web |
| Dono que volta ao Completo | Retomar o frete por raio ou bairro | Sobe o plano de novo e o frete por raio ou bairro volta a valer com as faixas que já estavam salvas |

## 4. Regras de negócio novas ou alteradas

1. **RN-F01:** O modo de frete que vale numa cobrança é decidido pelo plano do restaurante no momento da cobrança, não pelo plano do momento em que a configuração foi salva. Restaurante sem acesso ao frete avançado cobra como taxa fixa, mesmo que a configuração salva diga raio ou bairro. 🟢 (decisão do dono, 2026-12-01)
   - Origem no legado: `_reversa_sdd/domain.md#4.5 Frete` (RN-42)
   - Tipo: alterada
2. **RN-F02:** A mesma regra vale nos quatro pontos onde o frete é decidido (vitrine do cardápio web, cálculo no checkout, gravação do pedido web e PDV), para o cliente e o operador verem e pagarem a mesma taxa. 🟢
   - Origem no legado: `_reversa_sdd/domain.md#4.5 Frete` (RN-45)
   - Tipo: alterada
3. **RN-F03:** Rebaixar o plano não apaga a configuração de raio ou bairro do restaurante. Ao voltar para o Completo, o frete avançado volta a valer com as faixas salvas, sem o dono refazer nada. Isso vale também ao salvar a configuração no Essencial: o modo escolhido fica guardado, sem a troca silenciosa para fixo que acontece hoje. 🟢 (decisão do dono, 2026-12-01)
   - Origem no legado: `_reversa_sdd/gaps.md#G-03`
   - Tipo: nova (e remove a troca silenciosa ao salvar, descrita em G-03)
4. **RN-F04:** "Acesso ao frete avançado" segue o porteiro já existente do recurso: acesso liberado e plano `completo`. 🟢
   - Origem no legado: `_reversa_sdd/domain.md#4.1 Conta, acesso e assinatura` (RN-05)
   - Tipo: nova (aplicação da regra existente a um ponto novo)
5. **RN-F05:** Restaurante sem acesso ao frete avançado, com modo salvo em raio ou bairro e taxa fixa sem valor, não entrega de graça: a Entrega fica indisponível no cardápio web e no PDV até o dono preencher a taxa fixa. Retirada e Balcão continuam funcionando. Quem escolheu taxa fixa zero de propósito no modo fixo continua com entrega grátis. 🟢 (decisão do dono, 2026-12-01)
   - Origem no legado: `_reversa_sdd/frete-e-endereco/requirements.md#Regras de Negócio` (`taxaFixa` cai no legado `atendimento.taxaEntrega`)
   - Tipo: nova
6. **RN-F06:** Ao trocar para o Essencial pelo painel, o dono que usa raio ou bairro é avisado de que o frete avançado deixa de valer e de qual taxa passa a ser cobrada; se a taxa fixa estiver sem valor, ele a preenche ali mesmo antes de confirmar a troca. 🟢 (decisão do dono, 2026-12-01)
   - Origem no legado: `_reversa_sdd/assinatura-e-planos/design.md#Troca de plano`
   - Tipo: nova

## 5. Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de aceite | Confidência |
|----|-----------|------------|--------------------|-------------|
| RF-01 | Restaurante sem acesso ao frete avançado e com configuração salva em raio ou bairro cobra a taxa fixa no checkout do cardápio web | Must | Pedido web de Entrega desse restaurante grava `taxa_entrega` igual à taxa fixa configurada | 🟢 |
| RF-02 | A vitrine pública do cardápio web desse restaurante informa o modo fixo e a taxa fixa ao cliente | Must | A resposta pública do cardápio traz modo `fixo` e o valor da taxa fixa, não modo `raio` ou `bairro` | 🟢 |
| RF-03 | O cálculo do frete no checkout do cardápio web devolve a taxa fixa, sem consultar distância nem bairro | Must | Consulta de frete com qualquer endereço devolve a taxa fixa e entrega disponível | 🟢 |
| RF-04 | O PDV desse restaurante cobra a taxa fixa na venda de Entrega, na tela e na gravação | Must | Atendido por construção (descoberto no `/reversa-plan`, D-10): o PDV exige o Plano Completo com o mesmo porteiro do frete avançado, então um restaurante rebaixado não acessa o PDV. Um teste trava a equivalência | 🟢 |
| RF-05 | A configuração de raio ou bairro salva continua intacta depois do rebaixamento e ao salvar a configuração no Essencial | Must | Depois de o restaurante voltar ao Completo, a cobrança usa de novo as faixas salvas antes, sem nova edição; salvar no Essencial com raio ou bairro grava o modo escolhido, não fixo | 🟢 |
| RF-06 | Restaurante com acesso ao frete avançado não tem mudança nenhuma de comportamento | Must | Pedido web e venda do PDV em raio ou bairro continuam cobrando pelas faixas, com os mesmos casos de fora da área | 🟢 |
| RF-07 | O dono fica sabendo que o frete avançado está pausado | Should | Na tela de configuração de Entrega, uma faixa fixa aparece enquanto o modo salvo for raio ou bairro e o plano não der acesso: diz a taxa fixa que está valendo, que a configuração está guardada e volta no Completo, e leva à tela de planos | 🟢 |
| RF-08 | Rebaixado com modo salvo em raio ou bairro e taxa fixa sem valor não oferece Entrega (RN-F05) | Must | Cardápio web e PDV recusam Entrega com mensagem clara e aceitam Retirada/Balcão; a faixa do RF-07 fica em destaque pedindo a taxa fixa | 🟢 |
| RF-09 | A troca para o Essencial pelo painel avisa o efeito no frete e pede a taxa fixa quando ela está sem valor (RN-F06) | Should | Na confirmação da troca, o dono com raio ou bairro vê o aviso; sem taxa fixa, não confirma a troca sem preenchê-la | 🟢 |

## 6. Requisitos Não Funcionais

| Tipo | Requisito | Evidência ou justificativa | Confidência |
|------|-----------|----------------------------|-------------|
| Segurança | A decisão do modo de frete acontece no servidor, a cada cobrança; o navegador não escolhe o modo | `_reversa_sdd/adrs/006-servidor-e-a-fonte-de-verdade-do-preco.md` | 🟢 |
| Consistência | Uma fonte única decide o modo efetivo; os quatro pontos não repetem a conferência cada um do seu jeito | Regra de porteiro único por recurso (RN-05) e histórico de divergência entre rotas | 🟢 |
| Desempenho | A conferência do plano não acrescenta consulta externa ao checkout; no modo efetivo fixo, nenhuma consulta de CEP nem de geocodificação é feita | Os provedores externos de CEP e mapa não têm limite de tempo definido (`_reversa_sdd/gaps.md#G-06`) | 🟡 |
| Reversibilidade | Nenhum dado de configuração é apagado ou reescrito por causa da troca de plano | RN-F03 | 🟢 |
| Observabilidade | A troca efetiva de modo fica visível ao dono (RF-07); não é preciso registro novo em log | Sem evidência de necessidade de log | 🟡 |

## 7. Critérios de Aceitação

```gherkin
Cenário: Restaurante rebaixado cobra a taxa fixa no cardápio web
  Dado um restaurante no Plano Essencial com acesso liberado
  E a configuração de frete salva no modo raio, com taxa fixa de R$ 7,00
  Quando um cliente faz um pedido de Entrega pelo cardápio web
  Então o pedido é gravado com taxa de entrega de R$ 7,00
  E nenhuma distância é calculada

Cenário: A vitrine mostra o modo fixo ao cliente
  Dado o mesmo restaurante rebaixado
  Quando o cliente abre o cardápio web
  Então o cardápio informa frete fixo de R$ 7,00

Cenário: O PDV não calcula frete avançado sem o Completo
  Dado o mesmo restaurante rebaixado
  Quando o operador tenta usar o PDV
  Então o PDV responde que é recurso do Plano Completo, antes de qualquer cálculo de frete

Cenário: Endereço que estaria fora da área no raio é aceito com a taxa fixa
  Dado o restaurante rebaixado com configuração de raio cujas faixas vão até 5 km
  Quando um cliente a 12 km faz um pedido de Entrega
  Então o pedido é aceito com a taxa fixa

Cenário: Voltar ao Completo restaura o frete avançado
  Dado o restaurante rebaixado com configuração de bairro salva
  Quando o plano volta para Completo
  E um cliente faz um pedido de Entrega para um bairro cadastrado
  Então a taxa cobrada é a do bairro, sem o dono editar a configuração

Cenário: Restaurante no Completo não muda nada
  Dado um restaurante no Plano Completo com frete por raio
  Quando um cliente a 3 km faz um pedido de Entrega
  Então a taxa cobrada é a da faixa de 3 km

Cenário: Restaurante no Completo continua recusando fora da área
  Dado um restaurante no Plano Completo com frete por raio até 5 km e política "bloqueia"
  Quando um cliente a 12 km tenta fazer um pedido de Entrega
  Então o pedido é recusado por estar fora da área de entrega

Cenário: O dono vê que o frete avançado está pausado
  Dado o restaurante rebaixado com configuração de raio salva
  Quando o dono abre a configuração de entrega no painel
  Então vê uma faixa dizendo que no Plano Essencial vale a taxa fixa de R$ 7,00
  E que o frete por raio está guardado e volta ao assinar o Completo
  E um botão que leva à tela de planos

Cenário: Salvar a configuração no Essencial não troca o modo em silêncio
  Dado o restaurante rebaixado com configuração de bairro salva
  Quando o dono altera o endereço do restaurante e salva as configurações
  Então o modo de frete salvo continua bairro
  E a cobrança continua sendo pela taxa fixa enquanto o plano for Essencial

Cenário: Rebaixar pelo painel pede a taxa fixa que falta
  Dado um restaurante no Plano Completo com frete por raio e taxa fixa sem valor
  Quando o dono escolhe trocar para o Plano Essencial na tela de Assinatura
  Então a confirmação avisa que o frete por raio deixa de valer
  E pede a taxa fixa antes de permitir confirmar a troca

Cenário: Rebaixado sem taxa fixa preenchida
  Dado um restaurante rebaixado com configuração de raio e taxa fixa nunca preenchida
  Quando um cliente tenta fazer um pedido de Entrega pelo cardápio web
  Então a Entrega aparece indisponível e o pedido de Entrega é recusado
  E o pedido de Retirada é aceito
  E no PDV a venda de Entrega também é recusada, com a mesma mensagem

Cenário: Taxa fixa zero escolhida no modo fixo continua grátis
  Dado um restaurante no Plano Essencial com modo de frete fixo e taxa fixa de R$ 0,00
  Quando um cliente faz um pedido de Entrega
  Então o pedido é aceito com taxa de entrega zero
```

## 8. Prioridade MoSCoW

| Item | MoSCoW | Justificativa |
|------|--------|---------------|
| RF-01 a RF-04 | Must | Sem eles o restaurante segue usando recurso pago sem pagar, que é o defeito |
| RF-05 | Must | Rebaixar não pode destruir o trabalho do dono; voltar ao Completo é caminho comum |
| RF-06 | Must | Não pode haver regressão para quem está no Completo |
| RF-08 | Must | Taxa fixa sem valor transformaria o rebaixamento em entrega grátis sem ninguém decidir isso |
| RF-09 | Should | Resolve a taxa fixa no caminho mais comum de rebaixamento, antes de o problema chegar ao cliente |
| RF-07 | Should | Sem aviso o dono só descobre pela taxa cobrada; importante, mas não bloqueia a correção da cobrança |
| RNF de consistência | Must | Os quatro pontos divergindo recriariam o defeito em outra forma |
| RNF de desempenho | Should | Evita consulta externa inútil quando o modo efetivo é fixo |

## 9. Esclarecimentos

### Sessão 2026-12-01

- **Q:** Abordagem (G-03): conferir o plano a cada cobrança e manter a configuração salva, ou reescrever a configuração para fixo na troca de plano?
  **R:** Conferir o plano a cada cobrança e manter a configuração salva intacta. Cobre os três caminhos de troca de plano (painel, super-admin e evento do provedor de pagamento) sem tocar em nenhum, e voltar ao Completo restaura tudo. Salvar a configuração no Essencial também deixa de trocar o modo para fixo em silêncio. Integrado em RN-F01, RN-F03 e RF-05.
- **Q:** Aviso ao dono: onde e como?
  **R:** Em dois pontos. Uma faixa fixa na tela de configuração de Entrega enquanto o modo salvo for raio ou bairro sem acesso (taxa que vale, configuração guardada, botão para os planos). E um aviso na confirmação da troca para o Essencial pelo painel. Integrado em RF-07, RN-F06 e RF-09.
- **Q:** Taxa fixa sem valor ao rebaixar: entrega grátis, recusa de entrega ou outro?
  **R:** Não entregar de graça por acidente. No rebaixamento pelo painel, pedir a taxa fixa antes de confirmar. Nos outros caminhos (super-admin, provedor de pagamento), a Entrega fica indisponível no cardápio web e no PDV até o dono preencher; Retirada e Balcão seguem funcionando. Taxa zero escolhida de propósito no modo fixo continua grátis. Alternativa considerada e descartada: cobrar a menor taxa das faixas salvas (cobraria um valor que o dono não escolheu). Integrado em RN-F05, RF-08 e RF-09.

## 10. Lacunas

- Nenhuma lacuna de negócio aberta.
- 🟡 Ponto técnico para o `/reversa-plan`: conferir se a configuração atual distingue "taxa fixa nunca preenchida" de "taxa fixa preenchida com zero" (a taxa fixa cai no legado `atendimento.taxaEntrega`). Se não distinguir, a regra RN-F05 vale para "modo salvo raio ou bairro e taxa fixa zero".

## 11. Histórico de alterações

| Data | Alteração | Autor |
|------|-----------|-------|
| 2026-12-01 | Versão inicial gerada por `/reversa-requirements` | reversa |
| 2026-12-01 | Sessão de esclarecimentos: 3 dúvidas resolvidas (abordagem, aviso ao dono, taxa fixa sem valor) | reversa |
| 2026-12-01 | RF-04 anotado como atendido por construção (o PDV já exige o Completo); os cenários de PDV valem só como trava de regressão | reversa |
