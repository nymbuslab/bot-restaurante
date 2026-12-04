# Data delta: 001-downgrade-frete-avancado

> Data: 2026-12-01
> Base: `_reversa_sdd/data-dictionary.md` (tabela `empresas`, coluna `config` jsonb) e `_reversa_sdd/frete-e-endereco/design.md`

## Resumo

Nenhuma tabela, coluna, índice ou migração. A feature muda **quem escreve** e **como se lê** partes do jsonb `empresas.config` que já existem.

## Campos afetados (jsonb `empresas.config`)

| Caminho | Hoje | Depois | Confidência |
|---------|------|--------|-------------|
| `frete.modo` | Reescrito para `fixo` ao salvar a config sem acesso ao frete avançado, no navegador (`public/app.js`, `modoPermitido`) e no servidor (`PUT /api/config`) | Guarda o que o dono escolheu; só muda quando ele marca outro modo | 🟢 |
| `frete.raio`, `frete.bairro` | Preservados, mas inúteis depois do rebaixamento, porque o modo virava `fixo` no próximo salvar | Preservados e voltam a valer quando o plano volta ao Completo | 🟢 |
| `frete.raio.coordEmpresa`, `frete.raio.enderecoBase` | Geocodificados ao salvar com modo raio | Geocodificados só com acesso ao frete avançado; sem acesso, ficam como estavam | 🟢 |
| `atendimento.taxaEntrega` (taxa fixa) | Escrita pela tela de configuração | Também escrita por `POST /api/assinatura/plano` quando o dono preenche a taxa no rebaixamento | 🟢 |
| `frete.taxaFixa` | Lido por `freteDeConfig` com prioridade sobre `atendimento.taxaEntrega`, mas o painel não grava este campo | Sem mudança | 🟢 |

## Leitura nova (sem persistência)

`freteEfetivo(config, temAcessoAvancado)` deriva, a cada cobrança, sem gravar nada:

| Situação | Modo efetivo | Entrega |
|----------|--------------|---------|
| Com acesso | o salvo | como hoje |
| Sem acesso, modo salvo `fixo` | `fixo` | disponível com a taxa fixa, inclusive zero |
| Sem acesso, modo salvo `raio` ou `bairro`, taxa fixa > 0 | `fixo` | disponível com a taxa fixa |
| Sem acesso, modo salvo `raio` ou `bairro`, taxa fixa = 0 | `fixo` | indisponível (motivo `sem_taxa`) |

## Dados existentes em produção

Restaurantes já rebaixados antes do deploy podem estar em qualquer linha da tabela acima. Antes do deploy, contar (só leitura) os tenants no Essencial com `config->'frete'->>'modo'` em (`raio`, `bairro`) e separar os de taxa fixa zero, que passam a ter a Entrega indisponível. Expor só o slug e os totais.

## Migração

n/a.
