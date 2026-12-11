# Permissões: `exigePermissao` e o mapa de rotas

## Contrato de entrada

- `exigePermissao(permissao)` é um middleware que roda depois de `exigeAuth` (`src/servidor.js:273-285`).
- Dono passa direto: `if (req.ator && req.ator.tipo === "dono") return next()` (`src/servidor.js:275`). Os demais são checados contra `req.ator.permissoes` com `includes` exato (`src/servidor.js:276-277`). Não existe curinga (`"*"`) para quem não é dono.

## Contrato de saída

- Negado: 403 `{ erro: "Você não tem permissão para esta ação." }` e evento `permissao_negada` em `auditoria_operacional`, com `{ permissao, rota, metodo }` (`src/servidor.js:277-282`).

### Strings de permissão em uso (contagem de `exigePermissao("...")` em `src/servidor.js`, por grep em 2026-12-11)

| Permissão | Usos | Exemplos de rota |
|---|---|---|
| `assinatura.gerenciar` | 11 | `/api/assinatura*`, `/api/plataforma` |
| `caixa.abrir` | 1 | `POST /api/caixa/abrir` (`:3211`) |
| `caixa.fechar` | 1 | `POST /api/caixa/fechar` (`:3339`) |
| `caixa.movimentar` | 18 | `GET /api/caixa`, receber, estornar (`:3236`), movimento (sangria/suprimento, `:3297`), `/api/receber*`, mesas pagar/receber-parcial |
| `cardapio.editar` | 2 | `PUT /api/cardapio`, `POST /api/imagem` |
| `configuracoes.editar` | 18 | config, bot conectar/desconectar, **clientes** (CRUD), contas avulsas, estorno de baixa (`:3185`), simulador |
| `conta.credenciais` | 6 | `/api/conta*` |
| `conta.excluir` | 1 | `DELETE /api/conta` |
| `estoque.ver` / `estoque.movimentar` | 3 / 3 | `/api/estoque*` |
| `financeiro.ver` / `financeiro.gerenciar` | 3 / 6 | `/api/financeiro*` |
| `fornecedores.gerenciar` | 10 | `/api/fornecedores*`, `/api/catalogo/identificadores` |
| `mesas.operar` | 16 | `/api/mesas*` |
| `pdv.operar` | 6 | `/api/pdv/vender` (`:3430`), `/api/pdv/frete`, `/api/comandas*` |
| `pedidos.cancelar` | 4 | `/api/pedidos/:id/cancelar` (`:2898`), `cancelar-item`, mesas cancelar e cancelar-item |
| `pedidos.editar` | 5 | `/api/pedidos/:id/itens`, `/pagamento`, `/api/pedido/avisar` |
| `pedidos.ver` | 6 | `/api/pedidos*`, reimprimir, `/api/agente/*/impresso` |
| `relatorios.ver` | 3 | `/api/dashboard`, `/api/caixa/historico`, `/api/caixa/:id` |

### Rotas autenticadas sem `exigePermissao` (só `exigeAuth`)

`GET /api/status` (`:1853`), `GET /api/config` (`:1886`), `GET /api/cardapio` (`:2221`), `GET /api/cardapio/link` (`:2298`), `GET /api/cardapio/item/:id/vendas` (`:2310`), `GET /api/agente/pendentes` (`:495`), `GET /api/agente/fila` (`:515`).

### No front

- `painelAtor` é fixo como dono (`public/app.js:43`). Funções `podeClientes()` (`public/app.js:8424-8427`), `pode()` dentro de `inicial()` (`public/app.js:8430-8431`) e um verificador genérico (`public/app.js:8516-8517`) já tratam o caso não dono com `painelAtor.permissoes.includes(...)`.
- `inicial()` já esconde e evita a aba ativa quando `!dono` (`public/app.js:8444-8446`), restaurando a última aba só se o botão não estiver `hidden` (`public/app.js:8441-8442`).
- O menu lateral do painel fica em `public/admin.html:15-141`, com botões `data-aba` (abas: dashboard, pedidos, pdv, mesas, caixa, cardapio, categorias, complementos, estoque, clientes, receber, relatorios, config, equipe, assinatura, simulador).
- O drawer de comandas já recebe `operacao.permissoes.cancelar` do servidor (`public/app.js:8680-8686`).

## Limites e cotas

NÃO DOCUMENTADO (não há limite de quantidade de permissões nem de papéis no código atual).

## Erros conhecidos e tratamento

- Falha ao gravar a auditoria de negação é engolida com `console.error` e a resposta 403 sai mesmo assim (`src/servidor.js:280`).

## Riscos para a nossa implementação

- A granularidade atual é por **área**, não por **tela + ação** como pede `docs/equipe.md`. Exemplos de mistura: clientes usa `configuracoes.editar`; o estorno no caixa (`/api/caixa/estornar`) e a sangria (`/api/caixa/movimento`) usam o mesmo `caixa.movimentar` de receber; ver a aba Caixa (`GET /api/caixa`) também exige `caixa.movimentar`. Separar ações exige trocar strings de permissão em rotas existentes.
- `/api/caixa/movimento` cobre sangria **e** suprimento pelo mesmo corpo `tipo` (`src/servidor.js:3300`); autorização só para sangria precisa olhar o corpo, não a rota.
- As 7 rotas sem `exigePermissao` ficam abertas a qualquer pessoa identificada.
- `exigePermissao` só reconhece `tipo === "dono"`; um Admin que não é dono precisa de lista completa de permissões, ou o atalho precisa mudar.
- Contagens e linhas acima vêm de grep por linha única: rotas declaradas em várias linhas podem não aparecer na tabela das "sem permissão".

## Fonte

`src/servidor.js:273-285` e grep `exigePermissao("` / `^app\.(get|post|put|patch|delete)\("/api` em `src/servidor.js`; `public/app.js:8420-8450, 8510-8520, 8680-8690`; `public/admin.html:15-141`, acessados em 2026-12-11.
