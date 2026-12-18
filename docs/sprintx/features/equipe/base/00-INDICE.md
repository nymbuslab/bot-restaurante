---
expx_schema: 1
expx_tool: sprintx
kind: base_indice
trabalho_id: equipe
atualizado_em: 2026-12-11
areas:
  - arquivo: autenticacao-e-ator.md
    titulo: Autenticacao do restaurante e req.ator
    lacunas: 2
  - arquivo: permissoes-e-rotas.md
    titulo: Permissoes exigePermissao e mapa de rotas
    lacunas: 0
  - arquivo: auditoria-e-rastreio.md
    titulo: Auditoria e rastreio de quem fez
    lacunas: 1
  - arquivo: acoes-sensiveis.md
    titulo: Acoes que pedem autorizacao na hora
    lacunas: 2
  - arquivo: equipe-anterior-removida.md
    titulo: Gestao de equipe removida em 2026-11-20
    lacunas: 0
  - arquivo: tela-equipe-e-menu.md
    titulo: Tela Equipe atual e menu lateral
    lacunas: 0
  - arquivo: testes-banco-e-convencoes.md
    titulo: Testes banco e convencoes
    lacunas: 0
  - arquivo: historico-trabalhos-anteriores.md
    titulo: Historico de trabalhos anteriores via memox
    lacunas: 1
---

# Índice da base — equipe

Modo: **INTERNO** (a feature é do próprio sistema). Ponto de partida: [docs/equipe.md](../../../../equipe.md), premissas decididas com o dono em 2026-12-11.

| Arquivo | Área | Resumo |
|---|---|---|
| `autenticacao-e-ator.md` | Autenticação e `req.ator` | Login pelo e-mail do dono, JWT validado localmente, `req.ator` sempre dono; token do front só em memória |
| `permissoes-e-rotas.md` | Permissões | `exigePermissao` por área, 19 strings em uso, 7 rotas sem permissão, front já preparado para "não dono" |
| `auditoria-e-rastreio.md` | Auditoria | `auditoria_operacional` com whitelist de detalhe; onde o "quem fez" já existe e onde falta |
| `acoes-sensiveis.md` | Autorização na hora | As seis ações da premissa mapeadas a rotas; limite A Prazo já só para dono; vencida e % de desconto não existem |
| `equipe-anterior-removida.md` | Histórico | Schema, PIN com bcrypt, bloqueio de 15 min e catálogo de permissões da versão removida |
| `tela-equipe-e-menu.md` | Front | `public/equipe.js` só na memória, PIN de 4 a 6, rodapé do menu com Ajuda e Sair |
| `testes-banco-e-convencoes.md` | Testes e convenções | Suítes, harness de integração, hardening de tabela, `comTransacao`, lacunas L-01 e L-07 |
| `historico-trabalhos-anteriores.md` | memox | Trabalhos anteriores que tocaram permissões e servidor, com risco residual |
