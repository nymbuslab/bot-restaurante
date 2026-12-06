# Concluído — 4º trimestre (out a dez) de 2026

> Arquivo histórico do [PROGRESSO.md](../../PROGRESSO.md). Não editar o texto dos itens.
> Itens anteriores ao padrão por frente (05/12/2026) não têm a etiqueta `[Frente]`.

- [x] **Incidente: plataforma fora do ar por host morto no Fly** — queda total reportada pelo
  cliente; diagnóstico isolou a causa no host físico do Fly (não app/código/Supabase, que
  respondiam normalmente até o edge). A máquina ficava `started` mas inacessível (💀), e até
  os comandos de controle (`stop`/`restart`) retornavam 408. Resolvido com
  `flyctl machine destroy --force` + `flyctl deploy`; confirmado HTTP 200 no fim. Causa e
  comandos de correção documentados em `docs/gotchas.md` e `DEPLOY.md`. — 2026-10-16
