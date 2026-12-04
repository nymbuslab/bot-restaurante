# Legacy impact: 001-downgrade-frete-avancado

> Data: 2026-12-02
> Âncora: legado (`_reversa_sdd/architecture.md` + `domain.md`)
> Política de edição no momento da execução: `allowLegacyEdits: true`, `allowedPaths` vazio (projeto inteiro liberado)

## Arquivos afetados

| Arquivo afetado | Componente | Tipo | Severidade | Justificativa |
|-----------------|------------|------|------------|---------------|
| `src/frete.js` | Frete (cálculo puro) | componente-novo | MEDIUM | `freteEfetivo` e `taxaNoRebaixamento`, funções puras novas sobre `freteDeConfig` |
| `src/servidor.js` (`GET /api/c/:slug`) | Cardápio web público | delta-de-contrato-externo | MEDIUM | Projeção de frete pelo modo efetivo; campo aditivo `entregaIndisponivel` |
| `src/servidor.js` (`POST /api/c/:slug/frete`) | Cardápio web público | regra-alterada | MEDIUM | Raio/bairro pausado responde a taxa fixa ou `motivo: "sem_taxa"` |
| `src/servidor.js` (`POST /api/c/:slug/pedido`) | Cardápio web público | regra-alterada | HIGH | Cobra pelo modo efetivo; Entrega indisponível vira 409 sem gravar |
| `src/servidor.js` (`PUT /api/config`) | Configuração do tenant | regra-alterada | MEDIUM | Deixa de trocar o modo para fixo sem acesso; só pula a geocodificação |
| `src/servidor.js` (`POST /api/assinatura/plano`) | Assinatura e planos | delta-de-contrato-externo | HIGH | `taxaFixa` opcional; 409 `precisaTaxaFixa` no rebaixamento com taxa zero; grava a taxa antes de trocar |
| `public/cardapio.js` | Página do cardápio web | regra-alterada | LOW | Entrega desligada com nota quando `entregaIndisponivel`; trata `sem_taxa` |
| `public/app.js` | Painel (aba Entrega, Assinatura) | regra-alterada | MEDIUM | Salvar sem troca silenciosa; faixa "frete pausado"; aviso e campo de taxa no modal de rebaixamento |
| `public/admin.html`, `public/style.css` | Painel | componente-novo | LOW | Marcação e estilo da faixa e do bloco de frete no modal |
| `docs/planos-e-frete.md` | Documentação | regra-alterada | LOW | Downgrade descrito como implementado |

## Diff conceitual por componente

**Frete.** Antes, o modo salvo era o modo cobrado. Agora há uma camada entre os dois: `freteEfetivo` decide pelo plano da hora. Sem acesso ao frete avançado, raio e bairro viram taxa fixa; com a taxa zerada, a Entrega fica indisponível. A configuração salva nunca é reescrita por causa do plano.

**Cardápio web público.** Os três pontos que decidem frete passam pela mesma função, então cliente e cobrança veem a mesma coisa. Um campo novo e opcional (`entregaIndisponivel`) avisa a página; o servidor recusa a Entrega mesmo que a página antiga ignore o campo.

**Configuração.** O gate de plano saiu do salvar: ele não protege mais nada, porque a cobrança já confere o plano, e apagava a escolha do dono.

**Assinatura e planos.** A troca para o Essencial pelo painel ganhou uma pré-condição, conferida no servidor antes do provedor de pagamento. Os outros dois caminhos de troca (super-admin e evento do provedor) não mudaram e caem na regra da Entrega indisponível.

**PDV.** Sem mudança, por construção: `temPdv` e `temFreteRaio` são a mesma regra.

## Preservadas

- RN-43 (raio: Haversine, primeira faixa), RN-44 (bairro: igualdade sem acento, base do CEP primeiro), RN-45 (frete recalculado no servidor), RN-46 (PDV só zera o frete), RN-05 (porteiro por recurso), RN-07 (troca de plano imediata), RN-08 (preço desconhecido não rebaixa).

## Modificadas

- **RN-42** (`_reversa_sdd/domain.md#4.5 Frete`): era "Essencial só tem taxa fixa; raio e bairro exigem Completo **ao salvar**; o cálculo não reconfere o plano". Passa a ser "o plano é conferido **a cada cobrança**; a configuração salva é preservada e volta a valer no Completo; modo avançado salvo com taxa fixa zero deixa a Entrega indisponível".
- **Regra de `frete-e-endereco`** "Essencial: só fixo; o gate é aplicado ao salvar a config" (`_reversa_sdd/frete-e-endereco/requirements.md#Regras de Negócio`): o gate sai do salvar e vai para a cobrança.
- **Regra nova em `assinatura-e-planos`:** rebaixar pelo painel com raio/bairro e taxa fixa zero exige informar a taxa.
