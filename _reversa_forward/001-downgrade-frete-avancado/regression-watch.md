# Regression watch: 001-downgrade-frete-avancado

| ID | Origem (arquivo, seção) | Regra esperada após mudança | Tipo de verificação | Sinal de violação |
|----|--------------------------|-----------------------------|---------------------|-------------------|
| W001 | `_reversa_sdd/domain.md#4.5 Frete` (RN-42) | O frete cobrado é decidido pelo plano na hora da cobrança; sem acesso, vale a taxa fixa | redação | A extração voltar a descrever o gate "ao salvar" ou o cálculo sem conferir o plano |
| W002 | `_reversa_sdd/domain.md#4.5 Frete` (RN-42) | Modo avançado salvo com taxa fixa zero e sem acesso deixa a Entrega indisponível; Retirada segue | presença | Regra ausente, ou pedido de Entrega aceito com taxa zero nesse caso |
| W003 | `_reversa_sdd/frete-e-endereco/requirements.md#Regras de Negócio` | Salvar a configuração não troca o modo de frete por causa do plano | ausência | Reaparecer "o gate é aplicado ao salvar a config" ou troca para fixo no `PUT /api/config` |
| W004 | `_reversa_sdd/assinatura-e-planos/requirements.md#Regras de Negócio` | Rebaixar pelo painel com raio/bairro e taxa fixa zero exige a taxa (409 `precisaTaxaFixa`) | presença | Regra ausente na extração ou rota trocando o plano sem conferir |
| W005 | `_reversa_sdd/domain.md#4.1 Conta, acesso e assinatura` (RN-05) | `temPdv` e `temFreteRaio` continuam a mesma regra (o PDV não passa por `freteEfetivo`) | presença | Os dois porteiros divergirem (ver `test/frete-porteiros.test.js`) |

## Histórico de re-extrações

> Vazio. Preenchido pelo agente reverso quando `/reversa` rodar de novo.

## Arquivadas

> Vazio.

## Observações

- 🟡 A lacuna G-03 (`_reversa_sdd/gaps.md`) foi resolvida por esta feature; a convergência na extração fica com o `/reversa-sync`.
