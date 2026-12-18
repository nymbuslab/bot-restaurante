# Interface da Nymbus Pedidos

Leia [CLAUDE.md](CLAUDE.md) e [PROGRESSO.md](PROGRESSO.md) para recuperar o contexto técnico e a tarefa atual. Confira a branch de trabalho antes de continuar. A documentação publicada na `feature/equipe` em 18/12/2026 ainda estava no PR #34 para a `main` nessa data.

Para qualquer tela ou componente novo ou redesenhado, leia primeiro o [padrão visual do projeto](design/PADRAO-VISUAL.md) e abra as referências da página inicial V2, do login e do dashboard aprovado. A regra vale para todo o produto, inclusive painel, PDV, modais e formulários. Trabalhe uma tela por vez. Apresente o protótipo em desktop e celular e aguarde aprovação explícita antes de implementar. Respeite as exceções e a validação do guia.

Antes de alterações de código, apresente o plano e os critérios de aceite em linguagem simples e aguarde aprovação. Para validar telas com dados, use `npm run dev` com o Supabase descartável. Rode os testes aplicáveis, registre evidências no `PROGRESSO.md` e peça autorização antes de commit ou publicação em produção.

# Dashboard de lucratividade

Consulte [docs/dashboard-lucratividade.md](docs/dashboard-lucratividade.md) antes de alterar custos históricos ou os indicadores. O custo da venda fica privado, fotografado em `pedidos.custos_venda` e projetado em `itens_venda`. Custos antigos ou incompletos permanecem desconhecidos.

# Reversa

> Framework de Engenharia Reversa instalado neste projeto.

## Como usar

Use o fluxo adequado no chat:

- `reversa` — descobrir e documentar um sistema existente
- `reversa-new` — criar PRD e specs para um projeto novo
- `reversa-forward` — implementar ou evoluir código a partir das specs
- `reversa-migrate` — planejar a migração de um sistema legado
- `reversa-docs` — gerar o mini-site visual da documentação
- `impeccable` — design de front-end: criticar, auditar e polir interfaces (Impeccable, Apache 2.0)
- `reversa-agents-help` — consultar o catálogo completo de agentes

## Comportamento ao ativar

Quando o usuário digitar `reversa` sozinho em uma mensagem:

1. Ative o skill `reversa` disponível em `.agents/skills/reversa/SKILL.md`
2. Leia o SKILL.md na íntegra e siga exatamente as instruções do Reversa

## Regra não-negociável

Por padrão, nunca apague, modifique ou sobrescreva arquivos pré-existentes do projeto legado:
o Reversa escreve apenas em `.reversa/`, `_reversa_sdd/`, `_reversa_docs/`, `_reversa_forward/`, `_reversa_bugs/` e `_reversa_refactor/`.
A única exceção é a política configurável abaixo, controlada exclusivamente pelo usuário.

Antes de criar, modificar ou apagar qualquer arquivo fora das pastas próprias do Reversa, leia `.reversa/reversa-config.json` e obedeça ao resultado:

- Arquivo ausente, JSON inválido ou campo com tipo errado: trate como `allowLegacyEdits: false` (falha segura, nenhuma escrita fora das pastas do Reversa).
- `allowLegacyEdits: false`: recuse a escrita, informando o caminho recusado, o estado atual da config e o que o usuário deve editar para liberar.
- `allowLegacyEdits: true` com `allowedPaths` não vazio: escreva apenas em caminhos que casem com algum glob da lista (globs relativos à raiz do projeto, com `/`, suportando `*` e `**`).
- `allowLegacyEdits: true` com `allowedPaths` vazio ou ausente: projeto liberado; avise uma vez por sessão que a liberação é irrestrita.

Nunca crie nem edite `.reversa/reversa-config.json` por iniciativa própria: pedido na conversa não é liberação implícita, alterações nesse arquivo são ato exclusivo do usuário.
