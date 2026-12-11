# Tentativa anterior: a Gestão de equipe removida em 2026-11-20

Contexto histórico. Nada disto está no código atual, mas foi construído, testado e removido; serve de referência e de alerta.

## Contrato de entrada

- Migração `supabase/migrations/20260915090000_equipe_permissoes.sql` criou: `empresas.equipe_habilitada` e outros gates (linhas 9-14); `equipe_perfis` com código fixo em CHECK (`administrador, gerente, caixa, atendimento, cozinha, estoque_compras`, linhas 16-29); `equipe_perfil_permissoes` (31-42); `equipe_funcionarios` com `pin_hash`, `tentativas_pin` 0 a 5, `bloqueado_ate`, `inatividade_minutos` em (5, 15, 30, 60) (44-60); `equipe_funcionario_permissoes` (ajuste por pessoa, 62-73); `equipe_dispositivos` com `chave_hash` (75-86); `equipe_sessoes` com `token_hash` (88-106).
- `src/equipe-db.js` (464 linhas no commit anterior a `b355afd`): PIN com `bcryptjs`, 10 rodadas (`RODADAS_PIN = 10`); token de sessão opaco `crypto.randomBytes(32)` em base64url, guardado só como SHA-256 (`hashToken`); PIN de **4** dígitos (`/^\d{4}$/`); PIN único por loja conferido com `bcrypt.compare` contra todos os ativos.
- `iniciarSessao(slug, { funcionarioId, pin, dispositivoToken })`: exigia dispositivo autorizado; a cada erro somava tentativa; na 5ª, `bloqueado_ate = now() + interval '15 minutes'`; gravava `pin_incorreto`/`pin_bloqueado`/`sessao_iniciada` em `auditoria_operacional`. Abria `pool.connect()` + `begin` à mão.
- `src/permissoes.js` (removido): perfis e listas padrão por perfil; `EXCLUSIVAS_DONO = assinatura.gerenciar, conta.excluir, conta.credenciais, dispositivos.autorizar`; o perfil `administrador` incluía `equipe.gerenciar`, `atividades.ver`, `clientes.ver`, `custos.ver`, `compras.criar`, `compras.confirmar` além das permissões que existem hoje.

## Contrato de saída

- Sessão do funcionário: `{ id, token, criadaEm, funcionario: { id, nome, perfil, permissoes } }`.
- Remoção: `supabase/migrations/20261120110000_remover_equipe.sql` apagou as seis tabelas `equipe_*` e as colunas de gate e de "acesso rápido do dono" (`usuario`, `senha_hash`, `tentativas_senha`, `bloqueado_ate`) de `empresas`. Manteve `auditoria_operacional`, usada por fornecedor e financeiro (linhas 10-11 do arquivo).
- Commit da remoção: `b355afd` (2026-11-20), 51 arquivos, 2939 linhas apagadas, incluindo `public/equipe.js`, `src/equipe-db.js`, 8 arquivos de teste (unitários e de integração) e 3 roteiros visuais.

## Limites e cotas

- Bloqueio: 5 erros → 15 minutos (`src/equipe-db.js` removido, `iniciarSessao`).
- Inatividade por funcionário: 5, 15, 30 ou 60 minutos (CHECK da migração, linha 55).

## Erros conhecidos e tratamento

- Códigos usados: `PIN_INVALIDO`, `PIN_EM_USO`, `PIN_INCORRETO`, `PIN_BLOQUEADO`, `FUNCIONARIO_INVALIDO`, `DISPOSITIVO_NAO_AUTORIZADO`, `INATIVIDADE_INVALIDA`.
- Regressão registrada na época: o login do dono quebrava no schema sem `equipe_habilitada`; corrigida com teste (`docs/progresso/concluido-2026-T3.md:322-330`).

## Riscos para a nossa implementação

- O ponto que travou e motivou a remoção foi o login principal, que precisa continuar sendo o e-mail do dono (`docs/equipe.md`, "Tentativa anterior"). O desenho novo muda isso (e-mail abre a loja, PIN identifica a pessoa) e dispensa "dispositivo autorizado".
- Premissas novas divergem das antigas: PIN de 6 dígitos (era 4), sem bloqueio por inatividade (era 5 a 60 min), teto de 12 horas, papéis editáveis e criáveis (antes eram códigos fixos em CHECK).
- O código removido abria transação à mão; a convenção atual exige `db.comTransacao` e o teste `test/transacao-unica` reprova `BEGIN` fora de `src/db.js` (`CLAUDE.md`, Convenções). Não dá para reaproveitar o código antigo como está.
- O nome das tabelas antigas (`equipe_*`) foi apagado em produção; reaproveitar os mesmos nomes é possível, mas o histórico de migrações terá criação, remoção e recriação.

## Fonte

`supabase/migrations/20260915090000_equipe_permissoes.sql`; `supabase/migrations/20261120110000_remover_equipe.sql`; `git show b355afd^:src/equipe-db.js`; `git show b355afd^:src/permissoes.js`; `git show --stat b355afd`; `docs/progresso/concluido-2026-T3.md:318-345`; `docs/equipe.md`, acessados em 2026-12-11.
