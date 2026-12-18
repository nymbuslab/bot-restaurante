# Pranchetas da Equipe aprovadas

**Aprovado pelo dono em:** 2026-12-16

**Artefato de origem:** Claude Design `b4a57f73-2e75-400b-bec5-8e07a24bd19c`, versão `1797393183-5137`.
**Cópia no repositório:** [aprovado-2026-12-16/](aprovado-2026-12-16/)

## Pranchetas aprovadas (identificadores fixos de D-43)

| Identificador | Tela | Desktop | Celular |
|---|---|---|---|
| `identificacao` | Modal de identificação (nome e PIN) | `identificacao.dc.html` | `identificacao-celular.dc.html` |
| `rodape-menu` | Rodapé do menu com Trocar usuário | `rodape-menu.dc.html` | `rodape-menu-celular.dc.html` |
| `autorizacao` | Modal de autorização do supervisor | `autorizacao.dc.html` | `autorizacao-celular.dc.html` |
| `papeis-permissoes` | Papéis e permissões, com desconto | `papeis-permissoes.dc.html` | `papeis-permissoes-celular.dc.html` |
| `dias-vencido` | Dias de conta vencida | `dias-vencido.dc.html` | `dias-vencido-celular.dc.html` |

Também fazem parte da cópia a visão geral `Main.dc.html`, o componente `Menu.dc.html` e o `canvas.json`.

## Escolhas aprovadas junto com as pranchetas

1. No celular, um selo com o nome da pessoa identificada aparece no topo da tela.
2. A regra dos dias de vencimento fica num botão da própria tela Contas a Receber.
3. "Esqueci meu PIN": só o Admin recupera o próprio PIN pela senha da conta. Os outros pedem um PIN novo ao Admin.

As pranchetas antigas que ficam na raiz de `design/canvas/equipe/` (`Main.dc.html`, `Modais.dc.html` e outras) não contam como aprovação.
