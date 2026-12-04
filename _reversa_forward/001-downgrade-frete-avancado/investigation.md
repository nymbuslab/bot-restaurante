# Investigation: 001-downgrade-frete-avancado

> Data: 2026-12-01

## O que foi lido no código (2026-12-01)

- `src/frete.js` `freteDeConfig`: o modo desconhecido vira `fixo`; a taxa fixa vem de `frete.taxaFixa` e, sem ele, de `atendimento.taxaEntrega`, sempre como número (vazio vira 0).
- Pontos que chamam `freteDeConfig`: `GET /api/c/:slug` (projeção pública), `POST /api/c/:slug/frete`, `POST /api/c/:slug/pedido` e `calcularFretePdv` (usado por `/api/pdv/frete` e `/api/pdv/vender`). As três rotas públicas já carregam `emp` e conferem `acessoLiberado`.
- `empresas.temFreteRaio(emp)` = `acessoLiberado(emp) && planoDe(emp) === "completo"`. `temPdv` é a mesma expressão, por isso o PDV fica fora do escopo (roadmap D-10).
- A troca silenciosa para fixo existe em dois lugares: `public/app.js` (salvar config, `modoPermitido`) e `PUT /api/config`.
- O plano muda por três caminhos: `POST /api/assinatura/plano` (painel, via provedor), `PATCH /api/admin/tenants/:slug/plano` (super-admin) e `aplicarSubscription` no tratamento de eventos do provedor (`src/stripe.js`).
- O painel guarda a taxa fixa em `atendimento.taxaEntrega` via `Dinheiro.valor`; não há como saber se o dono deixou vazio ou digitou zero.
- `public/cardapio.js` só conhece modo `raio`/`bairro` com resposta de frete e o caso "fora da área". Não há estado de Entrega desligada.
- A aba Entrega já mostra cadeado e upsell nos modos avançados para quem não é Completo (`renderEntregaModo`), mas, com modo salvo raio, o rádio raio vem marcado e o painel mostra o upsell no lugar das faixas, sem dizer o que está sendo cobrado.

## Alternativas avaliadas

| Alternativa | Por que não |
|-------------|-------------|
| Reescrever `frete.modo` para fixo em cada troca de plano | Três caminhos de troca para cobrir (um deles é evento externo); apaga a escolha do dono; voltar ao Completo exige reconfigurar. Descartada pelo dono em 2026-12-01 |
| Cobrar a menor faixa salva quando a taxa fixa é zero | Cobra um valor que o dono não escolheu para o modo fixo. Descartada pelo dono em 2026-12-01 |
| Campo novo para "taxa preenchida" | Exige mudar o salvar e tratar dado antigo, para resolver um caso que a regra "taxa zero com modo avançado salvo" já cobre |
| Passar o PDV por `freteEfetivo` | Código sem caminho real: o PDV já responde 403 sem o Completo |

## Padrões do projeto reaproveitados

- Porteiro por recurso (`empresas.temFreteRaio`), ADR-007.
- Servidor como fonte do preço, ADR-006.
- Testes de integração em `test/integracao/` com tenant por plano (`tenant.criarEmpresa(..., { plano })`).
- Modal do painel (`confirmar`) em vez de `window.confirm`, e `Dinheiro` para o campo de valor.
