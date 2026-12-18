---
doc: progresso
titulo: Progresso do Projeto
proposito: Onde o trabalho parou e onde continuar (etapas operacionais).
secoes: ["🔄 Em Andamento", "📋 Próximos Passos", "📌 Decisões registradas", "✅ Concluído"]
manutencao: Skills iniciar-sessao / salvar-contexto / concluir-tarefa. Arquitetura fica no CLAUDE.md.
atualizado: 2026-12-18
relacionados: [CLAUDE.md, ROADMAP.md, CHANGELOG.md, docs/progresso/]
---

# Progresso do Projeto

> Detalhes de arquitetura e stack ficam em `CLAUDE.md`. Aqui entram apenas etapas: fazendo, próximos passos e concluído.
> Formato: Próximos Passos agrupados por frente, com subtarefas; Concluído só com os últimos 30 dias, cada linha com `[Frente]`. Regra completa na seção 6 do `references/docs-vivos.md` das skills do ciclo.
> Continuidade em 18/12/2026: as entregas recentes estão na branch `feature/equipe` ([PR #34](https://github.com/nymbuslab/bot-restaurante/pull/34), ainda aberto para `main`). O dashboard está publicado na v196. Para retomar o redesign em outra sessão ou conta, abra [o padrão visual](design/PADRAO-VISUAL.md) e as três referências aprovadas antes de escolher a próxima tela.

## 🔄 Em Andamento

- [ ] [Equipe] Publicada na v192 em 2026-12-17. Em 2026-12-17 entrou o caixa com responsável e troca de operador (ver Concluído). Próximo: conferir em produção na `sabor-d-casa` com a cliente e integrar o PR #34 na `main`.


## 📋 Próximos Passos

| Frente                      | Abertas | Maior prioridade | Bloqueio                                        |
|-----------------------------|---------|------------------|-------------------------------------------------|
| PDV                         | 2       | P2               | conferência em produção com a conta de teste     |
| Estoque e custos            | 4       | P1               | conferência autenticada em produção             |
| Clientes e Contas a Receber | 4       | P1               | conferência autenticada em produção             |
| Equipe                      | 3       | P1               | conferência em produção e merge do PR #34 |
| Identidade visual           | 2       | P1               | conferência autenticada do dashboard; ambiente de teste integrado com Stripe |
| Método Expx                 | 3       | P2               | decisões do dono                                |
| Usabilidade                 | 2       | P2               | falta conferência autenticada em produção       |
| WhatsApp                    | 1       | P2               | conferência pela tela do Monitoramento          |
| Agente de impressão         | 4       | P2               | falta impressora de rede para testar            |
| Segurança e conta           | 3       | P2               | validar os autenticadores do super-admin        |
| Documentação                | 1       | P2               | decisão do dono                                 |

### Identidade visual

- [ ] **(P1) Dashboard de lucratividade** → [docs/dashboard-lucratividade.md](docs/dashboard-lucratividade.md)
  - [x] Etapa 1: registrar o custo por item na venda, validado no ambiente descartável.
  - [x] Etapa 2: calcular lucro, margem, cobertura e receita líquida por item, validado no ambiente descartável.
  - [x] Etapa 3: integrar os cálculos à API com filtros, comparação e permissões, validado no ambiente descartável.
  - [x] Etapa 4: painel aprovado implementado e validado localmente.
  - [x] Preparar ativação por empresa e contingência compatível, rodar suíte integral e publicar migração e servidor em piloto na v194.
  - [x] Incluir `sabor-d-casa` na liberação (v195, mesma imagem) após o dono informar que via o painel anterior.
  - [x] Liberar o novo dashboard para todos os restaurantes na v196, por solicitação do dono.
  - [ ] Homologar os indicadores e fluxos de venda com uma sessão autenticada da conta de teste, em desktop e celular. Parado: acesso autenticado à conta de teste. [Evidências](docs/dashboard-lucratividade.md#publicação-piloto-em-18122026).
- [ ] **(P1) Conferir a integração do onboarding com Stripe em ambiente de teste**
  - [ ] Validar cadastro descartável, confirmação de cartão com autenticação, recusa e acesso ao painel com o servidor de teste.
  - Depende de: ambiente isolado com Stripe em modo de teste. As conferências da v190 simularam as APIs no navegador.

### PDV
> Contexto: [docs/planos-e-frete.md](docs/planos-e-frete.md) (seção PDV) · fechamento no carrinho no padrão elprato desde 2026-12-09, prints em [design/canvas/pdv-elprato/](design/canvas/pdv-elprato/).

- [ ] **(P2) Conferir em produção a hotfix do caixa vencido (v185)**
  - [ ] Com a conta de teste: comanda aberta com caixa de outro dia recebe e o caixa fecha; "Ver pedido a receber" abre desde a abertura do caixa; telefone do PDV mascarado em Pedidos; "Vendas do dia" contando o A Prazo.
  - Cenário montado em 2026-12-15: caixa aberto às 00:24 de 15/12 (fundo R$ 0,00) com a **Comanda #39** ("Comanda Teste v186", 1 Coca, R$ 3,00) aberta. A partir de 16/12 o caixa fica vencido: receber a #39, fechar o caixa e conferir "Ver pedido a receber". Não cancelar a #39 antes disso.
  - Por quê: na produção só foi conferido que o `/health` responde e que o `app.js` servido tem as correções. O fluxo foi visto rodando na homologação.
- [ ] **(P2) Conferir o aviso de entrega não configurada**
  - [ ] Ver na tela o aviso "Entrega não configurada" numa loja sem bairros ou sem faixas (a nymbus-teste tem o bairro Parque das Gaivotas; não vale apagar para testar).
  - [ ] (P3) Teste automático do aviso de entrega não configurada. Parado: `calcularFretePdv` não é exportado; pede um teste de integração com a loja sem bairros.
  - [ ] (P3) Ver o "Sem limite" do bloco A Prazo na produção. Parado: precisa de cliente com A Prazo ligado e sem limite.
  - [ ] (P3) Data/hora antiga sai cortada na lista de Pedidos ("13/12/2026, …"): a coluna tem 112 px e o texto pede cerca de 140 px. "Ontem, 22:10" cabe. Visto em 1100, 1280 e 1440 px.

### WhatsApp

- [ ] **(P2) Conferir o incidente da queda pela tela de Monitoramento do super-admin**
  - [ ] Abrir o Monitoramento no painel master e ver o incidente `whatsapp_desconectado` do nymbus-teste (401 de 06/12, 21:11 UTC), com a contagem de ocorrências.
  - Parado: no teste real o incidente foi conferido direto no banco, não pela tela.

### Estoque e custos
> Contexto: [docs/estoque-e-custos/](docs/estoque-e-custos/README.md) · Split de Produtos: **1/4 Categorias**, **2/4 Complementos** e **3/4 Controle de estoque** estão entregues. A etapa 4/4 segue aberta.

- [ ] **(P1) Conferir em produção a entrada com custo e a página do produto (publicada na v177)**
  - [x] Aplicar a migração `20261209120000_estoque_movimentos_custo` (só colunas novas e anuláveis) e fazer o deploy do código, anotando o digest atual para rollback.
  - [ ] Conferir no painel de produção, com a conta de teste, a página do produto, uma entrada com preço, a aba Entradas e custo e o editor com Custo e Margem nas variações.
  - Parado: falta abrir o painel de produção com a conta de teste. Migração e deploy feitos em 2026-12-09 (v177).
- [ ] **(P2) Acertar o histórico de migrações do banco descartável**
  - O `supabase db push` no projeto de teste recusa: seis migrações (`20260916110000` a `20261205193000`) foram aplicadas à mão e não constam no registro. A de 2026-12-09 também entrou à mão (SQL idempotente), assim como a `20261120110000_remover_equipe.sql` em 2026-12-16.
  - [ ] Registrar essas versões com `supabase migration repair --status applied` no projeto de teste, para o próximo `db push` voltar a funcionar.
- [ ] **(P1) Sprint 05: Compras e confirmação atômica** → `docs/estoque-e-custos/sprint-05/`
  - Rascunho, rateio, parcelas e confirmação que atualiza estoque, custo e financeiro num único commit.
  - Depende de: Sprint 04 (concluída em 2026-09-16).
- [ ] **(P2) Split de Produtos 4/4: Compras, Insumos e ficha técnica** → `docs/estoque-e-custos/` (não os planos antigos de Insumos)
  - [ ] Sprints 05 a 08: Compras, estoque/custos e financeiro completo.
  - [ ] Insumos e ficha técnica, em entrega própria.
  - [ ] **Estoque por opção de complemento**: o "Bacon" que acaba e some da opção no cardápio. Ficou explicitamente fora da 3/4 e depende do **`id` estável de opção** que a 2/4 criou. Entra junto com Insumos.
  - Estado: fundações inertes das fases 0/1/2 preservadas (módulo/tabela de insumos, IDs das escolhas e itens recalculados); nada baixa ingrediente ainda. Arquitetura SprintX e protótipo de Compras/Financeiro aprovados; Sprints 01/02/03/04 homologadas (registro-ponte, fornecedores e financeiro-base já em produção, sem UI). P0-B resolvido em 2026-09-16, não bloqueia mais produção.

### Clientes e Contas a Receber
> Contexto: [Contas a Receber e A Prazo](docs/sprintx/features/clientes-contas-receber/RECEBER.md). Disponível em produção no Plano Completo.

- [ ] **(P1) Conferir em produção o extrato em abas, o Ver venda e o vencimento da conta avulsa (publicados na v177)**
  - [x] Deploy do commit `89ebd50` no Fly (só código, sem migração), anotando o digest atual para rollback.
  - [ ] Conferir no painel de produção, com a conta de teste, as abas, o filtro, o modal da venda e o vencimento sugerido.
  - Parado: falta abrir o painel de produção com a conta de teste. O deploy saiu junto com o estoque na v177.

- [ ] **(P2) Conferir a revisão de Contas a Receber no painel de produção**
  - Validar com uma sessão autenticada do Plano Completo o extrato, o recebimento em lote, a conta avulsa e o bloco A Prazo no PDV, em Pedidos e em Mesas.
  - Conferir Alterar pagamento em Pedidos, o vínculo posterior do cliente e a busca pelo número do pedido na conta avulsa.
  - [ ] Conta de mesa com vários pedidos mostra um link para cada pedido no extrato. Não foi vista rodando: a base descartável não tinha conta de mesa.
  - Parado: falta a conferência autenticada em produção. Os fluxos já foram homologados em ambiente descartável.

- [ ] **(P2) Conferir a primeira operação real de Contas a Receber**
  - Conferir venda a prazo, baixa, extrato do caixa e impressão em papel durante o uso normal no Sabor D’Casa.
  - Parado: aguarda a primeira operação legítima. A homologação descartável já cobriu a baixa e a fila do agente.

- [ ] **(P2) Mostrar o vencimento anterior no ajuste do Histórico ("de 15/12 para 20/01")**
  - Parado: o evento de ajuste guarda só a data nova. Precisa de decisão do dono sobre gravar a anterior.

### Equipe
> Contexto: [docs/equipe.md](docs/equipe.md) · [design/UI.md](design/UI.md) (tela 14) · plano e fechamento em [docs/sprintx/features/equipe/](docs/sprintx/features/equipe/FECHAMENTO.md) · [relatório de testes](docs/sprintx/features/equipe/RELATORIO-TESTES.md). Publicada na v192 em 2026-12-17 (PR #34 aberto para a `main`).

- [ ] **(P1) Conferir a Equipe em produção e integrar na `main`**
  - [ ] Ligar a Equipe na loja de teste (`nymbus-teste`) e conferir identificar, trocar de pessoa, autorização por PIN e fechamento do caixa por pessoa, em 1440 e 390 px. As 3 empresas seguem com a Equipe desligada.
  - [ ] Integrar o [PR #34](https://github.com/nymbuslab/bot-restaurante/pull/34) na `main` (traz também o código das v190/v191, que não estava nela).
- [ ] **(P2) Caixa com responsável: conferir com a cliente**
  - [ ] Na `sabor-d-casa`, conferir a passagem de turno real (Lorena para Nilza) e o relatório com as trocas. Papel criado ou renomeado pelo dono não recebe `caixa.assumir` sozinho: marcar em Equipe > Papéis se for o caso.
- [ ] **(P3) Ajustes pequenos**
  - [ ] Receber: total de "Vencidas" com o rótulo da prancheta; coluna "Último acesso" em Pessoas; papel na lista de identificação.

### Usabilidade

- [ ] **(P2) Nome do restaurante cortado no topo do painel no celular**
  - [ ] Conferir com nome longo em 390 px e decidir entre quebrar a linha ou reticências com o nome inteiro acessível. Com as pílulas de status e do WhatsApp no topo, sobra pouco espaço para o "Olá, <nome>".
- [ ] **(P2) Conferir a revisão de usabilidade em produção**
  - [ ] Conferir o menu nos planos Essencial e Completo e o cadastro de clientes com sessão autenticada.
  - [ ] Conferir a finalização no celular e medir o tempo até o feedback visível e a conclusão da busca, do frete e do envio.
  - Parado: publicada na v171 (2026-12-06); falta conferir com sessão autenticada e no celular. Os percursos foram validados localmente com APIs simuladas.

### Agente de impressão
> Contexto: [docs/planos-e-frete.md](docs/planos-e-frete.md) · versão atual 0.3.0, fluxo USB validado em restaurante real.

- [ ] **(P2) Impressora de Rede (TCP 9100)**
  - [ ] Conferir papel e tampa também na Rede: a 0.3.0 confere o status só na Serial (decisão do dono em 2026-12-03). Na rede, o pedido sem papel ainda é marcado como impresso. Impressoras de rede respondem o mesmo `DLE EOT` pelo socket; falta implementar em `agente-impressora/main/impressora/rede.js`.
  - [ ] Imprimir numa térmica real por Rede (TCP 9100).
  - Parado: não há impressora de rede para testar.
- [ ] **(P2) Sessão preservada ao atualizar uma instalação existente**
  - [ ] Atualizar um agente já instalado e verificar que a sessão continua.
- [ ] **(P2) Content-Security-Policy na tela do app** (`agente-impressora/renderer/index.html`)
  - O Electron avisa em modo dev que a tela não tem CSP. Não é defeito novo (já existia na 0.2.x) e o app só carrega arquivos locais, mas uma meta CSP restrita (`default-src 'self'`) fecha a porta para qualquer conteúdo injetado.
  - [ ] Conferir se os ícones inline e o `style` dos avisos continuam funcionando.
- [ ] **(P2, opcional) Auto-update assinado**
  - A **distribuição já está resolvida**: o exe mora no **GitHub Releases** (repo público `nymbuslab/bot-restaurante`) e o painel serve por **proxy** (`GET /downloads/nymbus-impressora.exe` busca o asset `.exe` da última release e faz **stream**; o usuário nunca vê o GitHub). O botão em Configurações → Impressora mostra a versão publicada (`GET /api/agente/versao-publicada`). Atualização hoje é **manual pelo painel** (baixar + instalar).
  - [ ] **Code signing** (certificado pago; remove o aviso "editor desconhecido" do Windows).
  - [ ] Fiar `electron-updater` (provider github) com `verifyUpdateCodeSignature`.
  - Parado: só vale se quiser update **silencioso**. Sem assinatura, o manual pelo painel é o caminho mais seguro.

### Segurança e conta
> Contexto: [DEPLOY.md](DEPLOY.md#ativar-mfa-do-super-admin-e-reaceite-dos-termos).

- [ ] **(P2) Ativar MFA obrigatório do super-admin**
  - [ ] Cadastrar e validar os autenticadores da conta master.
  - [ ] Ativar a obrigatoriedade e conferir o login conforme o [DEPLOY.md](DEPLOY.md#ativar-mfa-do-super-admin-e-reaceite-dos-termos).
  - Parado: a conta master ainda precisa de autenticadores validados.
- [ ] **(P2) Validar o login com conta de teste após a v189**
  - [ ] Conferir entrada e sessão com conta de homologação e testar a entrega do link de recuperação em caixa de teste autorizada.
  - Parado: o painel local desativa e-mails. As respostas foram simuladas e nenhuma conta real foi usada.
- [ ] **(P2) Trocar as chaves dos dois projetos Supabase descartáveis**
  - As imagens do Fly até a v183 guardam o `.env.test` e o `.env.restore` (banco, service role e anon dos projetos de teste e de ensaio de restauração). A produção não está nesses arquivos.
  - [ ] Gerar chaves novas nos dois projetos e atualizar os arquivos locais.
  - Parado: decisão do dono. Risco baixo: só quem acessa a conta do Fly vê as imagens.

### Documentação

- [ ] **(P2) Decidir onde moram os docs vivos de feature que estão em `docs/sprintx/`**
  - O `RECEBER.md` (Contas a Receber) e o `ORQUESTRADOR.md` (comandas abertas) ficam em `docs/sprintx/`, que as regras do ciclo tratam como pasta histórica. Mesmo assim, o `CLAUDE.md` aponta para eles como referência e as entregas seguem atualizando os dois. A varredura de fechamento pode pular esses arquivos.
  - [ ] Escolher: mover os dois para `docs/` (ex.: `docs/contas-receber.md`) e corrigir os links, ou registrar em 📌 Decisões que são exceção viva dentro da pasta histórica.
  - Parado: decisão do dono. Levantado na revisão de contexto de 2026-12-09.

### Método Expx
> Contexto: [docs/stack/CONVENCOES.md](docs/stack/CONVENCOES.md), [docs/stack/LACUNAS.md](docs/stack/LACUNAS.md) e [docs/design-system/DESIGN-SYSTEM.md](docs/design-system/DESIGN-SYSTEM.md), gerados no onboarding de 2026-12-11.

- [ ] **(P2) Fechar as duas lacunas ALTAS do stackx**
  - [ ] L-01: comando seguro de aplicar migração. Hoje só o README cita `npx supabase db push`, que a partir da raiz aplica no projeto do `.env` (produção).
  - [ ] L-07: log sem redaction. Decidir entre manter a disciplina documentada no §6 do CONVENCOES ou adotar logger com máscara. Pesa na Equipe, que lida com PIN.
  - Parado: decisão do dono.
- [ ] **(P2) Decidir as quatro regras do designx que o painel não segue**
  - [ ] Gaveta lateral para mesa, comanda e complementos (regra B2 pede modal).
  - [ ] Abas segmentadas em Configurações, Receber e editor (regra B3 pede rail).
  - [ ] "Carregar mais" com 30 + 20 fixos em Pedidos (regra B1 pede adaptativa).
  - [ ] Confirmação destrutiva sem o nome do item (regra B5).
  - Parado: decisão do dono. Sem ela, o auditor do designx reprova telas que seguem o padrão atual do projeto. Detalhe na seção "Divergências" do DESIGN-SYSTEM.md.
- [ ] **(P2) Atualizar o perfil de legado e os artefatos antigos do sprintx**
  - [ ] `docs/legado/PERFIL.md` é de 2026-09-05 e está atrasado (versões, 162 rotas, transações à mão já migradas, script `migrar-convenios` removido). O legadox não está instalado; atualizar à mão ou reinstalar.
  - [ ] 8 arquivos antigos (`00-DECISOES.md` e `ORQUESTRADOR.md` de features passadas em `docs/sprintx/` e `docs/estoque-e-custos/`) ficaram fora do índice do memox por não terem o frontmatter `expx-schema v1`. Só vale se o histórico deles fizer falta nas consultas.

## 📌 Decisões registradas

> O que está aqui já foi avaliado e **decidido que não vira tarefa**. Fica registrado para
> não ser levantado de novo como se fosse problema a cada revisão do projeto.

### Estados conhecidos

- **Tenant sem linha em `wa_auth` não é queda quando ele não usa o bot** — há restaurante que opera só pelo PDV, sem aparelho dedicado ao WhatsApp (confirmado pelo dono em 31/08/2026). Nesse caso a tabela vazia não é regressão de deploy e não precisa de investigação: se um dia quiser usar, é conectar pela aba Conexão e ler o QR. Para tenant que usa o bot, sessão ausente é queda e aparece no aviso de WhatsApp desconectado; religar é com o dono do restaurante, pela aba Conexão.
- **Texto que o cliente digita não vira tarefa** — nome de grupo, de produto, de categoria e descrição são conteúdo do restaurante, não do sistema. Ex.: os grupos cadastrados como "Guarnicao" e "Proteina", sem acento. O Title Case do projeto arruma maiúscula e conectivo de propósito, e **não** mexe em acentuação, porque corrigir a escrita de quem digitou seria adivinhar. Levantado e descartado pelo dono em 31/08/2026.
- **Os 3 gaps de "Caixa do dia" (conferência cega, justificativa obrigatória na diferença, limite de gaveta) seguem como ideia futura sem compromisso** — ficam no `ROADMAP.md`, seção "P3 — Ideias futuras". O rótulo "P0" que confundia a leitura (sugeria prioridade real) foi retirado em 2026-11-22; não virou tarefa.
- **Item fora do cardápio segue respondendo 409, não 400** — a rota `POST /api/c/:slug/pedido` trata o que `recalcularItens` lança (item inexistente, opcional inválido, variação inválida) como um único conflito de disponibilidade. Dá para argumentar que item inexistente é corpo malformado (400), mas o dono decidiu manter o comportamento atual: zero risco de quebrar quem já integrou com o cardápio web. O teste de integração continua travando o 409 nos três casos, de propósito. Decidido em 02/09/2026.

- **No celular, a aba Caixa não mostra o extrato de movimentos** — decisão do dono no protótipo, em 09/12/2026: o celular mostra o resumo (sessão, vendas por forma, esperado na gaveta e total para conferência). Consequência aceita: reimprimir comprovante do caixa fica só no desktop.
- **Comanda com caixa de outro dia recebe no caixa antigo, como a mesa** — revisão da D-09 das comandas abertas, decidida pelo dono em 14/12/2026. Só o acréscimo de produtos espera o caixa novo. A alternativa descartada foi deixar o caixa fechar com a comanda passando para o dia seguinte, porque mexeria na trava do fechamento que corrigiu o incidente de 12/09 (OC-2026-0001).
- **A senha da conta de teste `nymbus-teste` não será trocada** — ela ficou escrita no chat da sessão de 14/12/2026, e o dono decidiu manter assim (risco aceito, conta só de teste). Decidido em 14/12/2026.

### Revisões de tela encerradas

- **Tela de Mesas — melhorias concluídas** (revisão tela a tela vs. Saipos/Goomer/Consumer/Colibri/Linx): split + reforço do cancelar, transferir/juntar, resumo de ocupação, alerta de mesa parada e nº de pessoas — todos em ✅ Concluído.
- **Tela de PDV — evolução futura (opcional).** A revisão da aba **PDV** está concluída (P0+P1 — ver ✅). **Descartados** pelo dono nesta rodada (ficam de fora por ora): **valores rápidos de dinheiro** no pagamento, **favoritos/mais vendidos** na grade, **leitor de código de barras** na busca.
- **Tela de Pedidos — evolução futura (opcional).** A revisão tela a tela da aba **Pedidos** está concluída (P0+P1+P2 — ver ✅). Fronteira mantida: **ciclo do pedido (KDS) é de sistema externo** — não virar KDS.

### Riscos aceitos (standing)

- **(risco aceito — standing) GitHub cache:** o histórico local já foi purgado (`git filter-repo` + force-push, item A3 do CHANGELOG — removeu PII de teste + a senha morta `admin123`). Sobra só o cache interno do GitHub: SHAs antigas podem persistir por um tempo *se alguém souber o hash exato* (não indexadas, somem no GC). **Risco baixo**, não bloqueia. Purga imediata só via ticket ao Support — reabrir só se houver exigência (cliente/jurídico).
- **(git — won't-fix, aceito) Commit `33387ef` com mensagem genérica** — "Implement feature X to enhance user experience and optimize performance" (só adicionou `assets/Screenshot_4.png`). Já pushado na `main`; corrigir exigiria reescrever histórico remoto (force-push destrutivo) — desproporcional para um commit inócuo. Fica só como registro histórico.

## ✅ Concluído

> Itens com mais de 30 dias: [docs/progresso/](docs/progresso/) (um arquivo por trimestre).

- [x] [Equipe] **Caixa com responsável e troca de operador**: origem na `sabor-d-casa`, Nilza entrou e pegou o caixa aberto da Lorena. Agora só o responsável mexe no dinheiro; outra pessoa assume contando a gaveta (com `caixa.assumir` ou o PIN de Supervisor/Admin) ou fecha. A diferença de cada troca fica no período de quem saiu e aparece no extrato e no relatório (TROCAS DE OPERADOR, DIFERENÇA POR PERÍODO). Migração `20261218120000_caixa_responsavel.sql`. Testes: 8 puros (`test/caixa-troca-operador.test.js`, cenário 50 + 105 = 155, contado 150, falta 5, depois 52 = 202) e 5 de integração (`test/integracao/caixa-responsavel.test.js`), que falham com a regra desligada. Percurso em 1440 e 390 na homologação, prints em `design/canvas/caixa-troca-operador/implementado/`. A liberação por PIN usa o modal padrão de autorização, num segundo passo depois da contagem, e não dentro do modal da contagem como na prancheta. — 2026-12-17
- [x] [Equipe] **Removida toda a feature Gestão de equipe (funcionários, cargos, permissões,
  Atividades) e o acesso rápido do dono por usuário + senha** — decisão do dono antes de
  qualquer liberação comercial; nenhum tenant real chegou a usar (tabelas vazias em
  produção, confirmado por consulta read-only antes da remoção). Removido: rotas
  `/api/equipe*` e o ramo de sessão de equipe em `exigeAuth` (`src/servidor.js`),
  `src/equipe-db.js` e `src/permissoes.js` (apagados), aba Equipe/Atividades e modal
  "Trocar operador" (`public/admin.html`/`style.css`/`app.js`/`equipe.js`, apagado), campos
  de acesso rápido no cadastro (`cadastro.html`/`.js`), todos os testes exclusivos de
  equipe/permissões, `docs/equipe.md`, os protótipos `design/canvas/equipe-*.dc.html`, e as
  menções nos docs vivos (`CLAUDE.md`, `modelo-dados.md`, `arquitetura.md`,
  `design-system.md`, `testar-bot.md`, `lgpd/ropa.md`, `lgpd/subprocessadores.md`,
  `design/UI.md`, `README.md`, `DEPLOY.md`, `PRD.md`, `ROADMAP.md`) e no `CHANGELOG.md`.
  `auditoria_operacional` e `src/auditoria-operacional.js` foram **preservados** (função
  `registrar`, usada por fornecedores/financeiro; a função `listar`, exclusiva da aba
  Atividades, foi removida). Migration `20261120110000_remover_equipe.sql` apaga as 6
  tabelas `equipe_*` e as colunas de flag/acesso rápido em `empresas`; commit mesclado com
  20 commits que avançaram na `main` nesse meio-tempo (feature de comandas abertas +
  correções de segurança na Equipe), merge resolvido mantendo a remoção. `npm run check`,
  `npm run test:ci` (788 testes) e `npm run test:integracao` (113 testes) passam. Push e
  deploy feitos (`de5b688`). — 2026-11-20

- [x] [Equipe] **Migration `20261120110000_remover_equipe.sql` aplicada em produção** —
  `npx supabase db push --remote --yes` (projeto `nymbus-pedidos`); confirmado por
  consulta direta que as 6 tabelas `equipe_*` e as colunas de flag/acesso rápido em
  `empresas` não existem mais, e que `auditoria_operacional` ficou intacta (vazia,
  esperado). Precisou corrigir `supabase/config.toml` primeiro: `[inbucket]` virou
  `[local_smtp]` na CLI 3.2.0, sem isso nenhum comando do CLI carregava a config.
  — 2026-11-21

- [x] [Infra e deploy] **Decidido: `min_machines_running` fica em 1 no Fly** — o dono optou por manter o
  custo atual em vez de dobrar para 2 máquinas. Aceita o risco já registrado (ficar fora do
  ar por completo se o host físico cair, como em 2026-10-16), sem mudança em `fly.toml`.
  — 2026-11-21

- [x] [Backup] **Alertar quando o backup diário falhar** — `.github/workflows/backup.yml` ganhou o
  mesmo padrão de `test.yml`: `permissions.issues: write`, abre (ou comenta numa já aberta)
  uma issue com o rótulo `backup-vermelho` quando o job falha, e fecha sozinha quando o
  backup volta a passar. Commit incluiu também o `--retry` no `curl` do download da chave
  do pg_dump (pendente no working tree desde 15/11, por instabilidade pontual da origem).
  — 2026-11-21

- [x] [Mesas e Comandas] **Validado visualmente: "Comandas abertas" em Mesas e o retorno do PDV** — seção de
  comandas abertas na aba Mesas, banner/drawer do PDV e o retorno ao card criado depois de
  acrescentar item; a correção do code review (D-09, caixa vencido bloqueando recebimento)
  já tinha passado pela suíte e agora foi confirmada rodando de verdade, pelo dono. —
  2026-11-21

- [x] [Design] **Decidido: gap de tipografia do `DESIGN.md` resolvido com `ignore-value`, não `ignore-rule`** —
  a regra do detector é `design-system-font-size`: compara `font-size` literal contra os 6 papéis do
  frontmatter do Stitch (schema fixo, não comporta a escala numérica inteira), enquanto a escala real
  do projeto tem 14 valores fechados (`docs/arquitetura/design-system.md`). Em vez de desligar a regra inteira
  (perderia a rede de segurança contra um valor de verdade fora da escala), adicionados 8
  `ignore-value design-system-font-size <N>px` (12/13/15/18/24/32/40/56px) no `.impeccable/config.json`
  compartilhado, citando `DESIGN.md` linha 190 como evidência. Zera os ~240 falsos positivos sem abrir
  mão da detecção de valor realmente fora do token. — 2026-11-21

- [x] [Design] **Achados residuais da auditoria de design: 2 de 3 resolvidos, auditoria estendida** —
  `nested-cards` em `admin.html` era falso positivo (`.card` envolvendo `<table>` comum, sem borda/
  sombra/raio próprios — não é caixa dentro de caixa visual): `ignore-value nested-cards "*" --file
  public/admin.html` no `.impeccable/config.json`. `defer` adicionado nos 15 `<script src>` de
  `admin.html` — seguro porque já estavam no fim do `<body>`, sem script inline depois lendo os
  globais na hora; `defer` preserva a ordem e só ganha (download em paralelo), mas a renderização em
  navegador real segue não validada neste ambiente. Auditoria estendida a `cardapio.html` (0 achados,
  limpo) e `cadastro.html` (3 achados reais, corrigidos abaixo). — 2026-11-21

- [x] [Design] **3 achados reais da auditoria de `cadastro.html` corrigidos (via skill Impeccable)** —
  contraste baixo: `.auth-copy` (© Nymbus Lab no rodapé do passo 1) usava `--text-disabled` sobre
  `--bg-surface` (2,1:1); trocado por `--text-secondary`, o token certo pra texto funcional de menor
  ênfase. Padding apertado: `.doc-modal-body` (corpo do modal de Termos/Privacidade) não tinha padding
  nenhum; adicionado 16px, o iframe do documento encolhe dentro do espaço sem perder a função. Heading
  pulando nível: `<h3 id="docModalTitulo">` virou `<h2>` (único uso desse id/seletor no projeto,
  conferido por grep) — o título do modal é o nível mais alto dentro do próprio diálogo, não
  subseção da etapa do wizard. De bônus, achado o mesmo falso positivo `nested-cards` do item acima
  (tabela dentro de `.auth-card`/`.wiz-tabela-wrap`, mesma causa: a regra casa qualquer classe que
  contenha a substring "card", não o componente Card de verdade) — mesmo tipo de `ignore-value`
  aplicado, escopado a `public/cadastro.html`. Confirmado no detector: os 3 somem, nada novo aparece;
  sobram só os 3 ruídos de CSS compartilhado (painel master, simulador/landing) que não são deste
  arquivo. `npm run check` passa. **Validado visualmente com Playwright** (servidor local, desktop
  1280px e mobile 390px): rodapé "© 2026 Nymbus Lab" legível, modal de Termos com respiro e título
  nítido, sem quebra de layout em nenhum dos dois tamanhos. — 2026-11-21

- [x] [Design] **Validadas visualmente com Playwright as correções de contraste do `admin.html` (commit
  `a72cb33`)** — logado num tenant real (`nymbuslab@gmail.com`, conta de uso interno) via servidor
  local. Hover das abas de Configurações com texto legível e preenchimento visível (nada mais
  "quase invisível"); botão "Excluir conta" com borda e texto vermelhos nítidos no hover; layout
  responsivo em desktop (1280px) e mobile (390px, sidebar vira bottom-nav) sem quebra; zero erro de
  console. Corrige a nota anterior que atribuía a limitação à ferramenta errada: só a extensão
  Chrome-in-Claude não alcança `localhost` neste ambiente — o Playwright MCP acessa normalmente.
  — 2026-11-21

- [x] [Mesas e Comandas] **Identificação da Comanda agora aparece na via de cozinha** — `montarCozinha`
  (`public/comanda.js`) ganhou `if (pedido.cliente) linhas.push("Cliente: " + pedido.cliente)`,
  logo após "Pedido #.../data-hora", mesma posição que o cupom já usa. Vale pra qualquer pedido com
  `cliente` preenchido (comanda do PDV, entrega, retirada), não só Comanda — decisão revertida da de
  12/09 ("por enquanto" fora de escopo). 2 testes novos em `test/comanda.test.js` (aparece quando tem
  cliente, some quando não tem). `npm test` 790/790, `npm run check` ok. — 2026-11-21

- [x] [Relatórios Telegram] **Remove toda a feature de Relatórios via Telegram** — mesmo tratamento dado à Equipe:
  conferido em produção (só leitura) antes de mexer — **nenhum restaurante real usava**, só o
  tenant `nymbus-teste`. Removidos `src/telegram.js`, as 4 rotas do admin-master em `src/servidor.js`,
  o job de polling do `getUpdates` em `index.js`, os disparos fire-and-forget (fechamento/
  cancelamento/estorno) e o helper de gate em `src/caixa.js`/`src/empresas.js`, a aba "Relatórios
  Telegram" do modal Gerenciar (`public/app-admin.js` + CSS `am-tg-*`/`am-t-aba*`/`am-t-painel`, que
  ficaram órfãos com só 1 aba restante — modal virou direto, sem abas), os 2 protótipos
  `design/canvas/*telegram*.dc.html` e os 7 arquivos de teste dedicados. `ROADMAP.md` e `PROGRESSO.md`
  perderam as entradas em aberto (a entrega e o P3 de relatórios financeiros, que dependia do canal).
  `CHANGELOG.md` **não mexeu** nas entradas antigas de entrega (histórico de versão real, `[1.2.6]`),
  só ganhou uma nova de remoção (`[1.2.16]`). Comentários residuais em `src/caixa-calc.js` e
  `public/relatorio-caixa.js` que citavam Telegram como motivo de funções compartilhadas (`estadoCaixa`,
  `contagemPorForma`) foram reescritos — essas funções continuam em uso pelo cupom 80mm e pela tela de
  caixa, não eram exclusivas do Telegram. `npm test` 686/686 (104 testes a menos, dos arquivos
  removidos), `npm run check` ok (179 arquivos), `npm run test:integracao` rodado por mexer em
  cancelamento/estorno/fechamento de caixa. **Atualizado também** (confirmado pelo dono):
  `docs/estoque-e-custos/00-DECISOES.md` (D-14 passou a "alertas só no painel", D-29 perdeu a
  justificativa que citava Telegram) e `sprint-07/tasks.md` (T-07.02 não cria mais outbox Telegram,
  só a central de alertas no painel) — decisões formais preservadas, só a parte que dependia da
  feature removida foi ajustada. **Achado à parte, fora de escopo aqui:** D-03 a D-13 do mesmo
  `00-DECISOES.md` descrevem a Gestão de equipe/PIN, já removida em 2026-11-20 — mesmo tipo de
  staleness, não mexido por não ter sido pedido. — 2026-11-21

- [x] [Caixa e Financeiro] **Correção nº 5: estorno e cancelamento de pedido pago travam o caixa** — `estornarRecebimento`
  e `cancelarRecebido` (`src/caixa.js`) liam o caixa antes da transação; um fechamento simultâneo
  podia jogar o movimento num turno já conferido e impresso. Agora as duas releem o caixa com
  `_travarCaixaAberto` (FOR UPDATE) no início da transação, **antes** da trava do pedido (mesma ordem
  do `receberPedido`, sem risco de deadlock), e usam esse caixa até o fim. Caixa fechado no meio
  desfaz tudo, com a mensagem "O caixa foi fechado...". A conferência rápida de antes ficou para o
  erro de sempre. Respostas da API iguais; estorno/cancelamento em caixa vencido segue permitido (fora
  do escopo). 4 testes novos em `test/caixa-trava.test.js`, vistos falhando antes. `npm test` e
  `test:ci` 724/724, `npm run check` ok, `npm run test:integracao` 119/119 contra banco real.
  — 2026-11-29

- [x] [Mesas e Comandas] **Correção nº 8: pagamento parcial de mesa não passa mais do total** — dois aparelhos cobrando
  o valor inteiro ao mesmo tempo passavam os dois (provado contra banco real com o código antigo: conta
  de R$ 30, R$ 60 no caixa). Agora `mesasDb.receberParcial` refaz o "quanto falta" dentro de
  `db.comTransacao`, travando caixa → mesa (mesa livre é recusada) e recusando com a mesma mensagem de
  antes ("Valor acima do que falta"). A conta saiu da rota `/api/mesas/:id/receber-parcial` (resposta
  igual: 400 pelo catch). `finalizarFechamento` também passou a travar o caixa dentro da transação,
  antes da mesa (mesmo defeito da nº 5). Apoio: `pedidosDaMesa`/`recebidoDaMesa` aceitam `client`
  opcional; `caixa.js` exporta `travarCaixaAberto`. Testes: 5 unitários novos em
  `test/mesas-db.test.js` (vistos falhando antes) e 1 de concorrência em `test/integracao/mesas.test.js`;
  o dublê de um teste antigo de `finalizarFechamento` ganhou a resposta do caixa travado, sem mudar a
  asserção. `npm test`/`test:ci` 729/729, `npm run check` ok, `test:integracao` 120/120. — 2026-11-30

- [x] [PDV] **Correção nº 6: PDV confere o caixa em todos os tipos de venda** — Entrega, Retirada e Comanda
  gravavam o pedido sem olhar o caixa (a tela bloqueava, uma requisição direta não). Agora a regra
  "caixa aberto e do dia" tem um dono só em `src/caixa.js`: `conferirCaixaParaVender` (erro claro, fora
  da transação) e `travarCaixaParaVender` (FOR UPDATE dentro da transação, serializa com o
  `fecharCaixa`). O `venderLocal` (Balcão) passou a usar as duas no lugar da cópia; a única diferença é a
  mensagem de caixa fechado no meio da venda, que agora termina em "antes de continuar". A rota do PDV
  chama as duas para os outros tipos, via opção nova `antes` do `lancamento.gravarComBaixa` (roda antes
  da baixa: ordem caixa → estoque → pedido). Esses tipos seguem sem movimento no caixa. Testes: 7
  unitários (`test/lancamento.test.js`, `test/caixa-trava.test.js`) e 4 de integração
  (`test/integracao/pdv.test.js`: sem caixa nos 3 tipos e caixa vencido), todos vistos falhando com o
  código antigo. `npm test`/`test:ci` 736/736, `npm run check` ok, `test:integracao` 124/124.
  O `CLAUDE.md` listava a Retirada como tipo do PDV; corrigido (ela saiu da tela no commit `0ea57e5`).
  — 2026-12-01

- [x] [Documentação] **Docs: arquitetura e gotchas alinhados ao código** — `docs/arquitetura/arquitetura.md` ganhou
  `src/lancamento.js`, `src/porteiro-plano.js` e o `db.comTransacao` (vindos da refatoração da branch
  `refactor/helper-transacao`), e a retenção do `estoque-db.js` passou a 60 meses (sobra da nº 13).
  `docs/gotchas.md` deixou de recomendar 2+ máquinas no Fly: produção roda uma só e o processo guarda
  estado em memória (correção nº 15, parte de doc). — 2026-12-01

- [x] [Documentação] **Docs: varredura do que ficou para trás nas correções** — `CLAUDE.md` ganhou a convenção de
  transação (`db.comTransacao`, ordem de travas caixa → mesa/estoque → pedido), tirou a Retirada dos
  tipos do PDV e caiu de 229 para 202 linhas (texto completo do Reversa movido para `docs/reversa.md`).
  `modelo-dados.md` e o doc de schema do extrato de estoque passaram a 60 meses. A lista de correções
  do Reversa teve o cabeçalho e as linhas de código atualizados. O checkpoint de 2026-11-29 saiu de Em
  Andamento e o que ainda valia virou item em Próximos Passos (link do Supabase, rotas de estoque,
  merge da branch, transações antigas, decisões herdadas). — 2026-12-01

- [x] [Infra e deploy] **Link do Supabase CLI de volta para produção** — o dono religou o CLI em 2026-12-01 (estava no
  projeto de teste desde 2026-11-29). Conferido por `npx supabase migration list --remote`: alvo
  `nymbus-pedidos`, marcado como production. Todas as migrações versionadas já estão aplicadas; a única
  pendente é a `20261128120000_clientes_cadastro_painel.sql`, que **não** foi enviada de propósito:
  pertence à entrega 1 de Clientes e precisa subir junto com o código (correção nº 1). — 2026-12-01

- [x] [Banco e transações] **Transações abertas à mão migradas para `db.comTransacao`** — as 14 que sobravam: `mesas-db.js`
  (`finalizarFechamento`, `cancelar`, `transferir`, `cancelarItem`), `pedidos.js` (`cancelarPedido`,
  `cancelarItemPedido`, `acrescentarItens`, que segue aceitando a transação de quem chama),
  `store.setCardapio`, `financeiro-db.js` (`criarConta`, `registrarMovimento`, `transferir`) e as rotas
  `/api/estoque/movimentos`, `/minimo` e `/controle`. Nenhuma regra mudou; o cache do cardápio continua
  sendo atualizado só depois do COMMIT. **Efeito novo:** as três rotas de estoque deixaram de ficar
  sem resposta quando o banco não entrega conexão (a transação agora fica dentro do `try`), o que fecha
  o achado da refatoração de 2026-11-29. Guarda nova `test/transacao-unica.test.js` (BEGIN ou
  `pool.connect()` fora do `src/db.js` reprova; rotas de estoque com a transação dentro do `try`),
  vista falhando antes. Nenhum teste antigo precisou mudar. `npm test`/`test:ci` 741/741,
  `npm run check` ok, `test:integracao` 124/124. — 2026-12-01

- [x] [Agente de impressão] **Agente de impressão 0.2.8: Electron 31 → 45 e electron-builder 24 → 26** — o Dependabot
  contava 63 alertas (29 altos) no `agente-impressora/package-lock.json`, um por aviso; o `npm audit`
  mostrava os mesmos como 10 pacotes. O Electron vai dentro do `.exe` que roda no restaurante, apesar
  de estar em `devDependencies`. Subiram electron 45.6.0 e electron-builder 26.18.1, e o `package.json`
  ganhou `overrides` para `tar` ^8.1.0 e `minimatch@>=9` ^11.0.8 (o electron-builder 26 ainda pede as
  versões vulneráveis; a chave com faixa não toca o `minimatch` 3 do `glob@7`). `npm audit` zerado e
  Dependabot com 0 abertos. Commits `e8ed454` e `5fc9c87` direto na `main`, a pedido do dono. Testes
  do agente 18/18, serial nativa carregando no Electron 45 (binário N-API), app empacotado abrindo, e o
  build do electron-builder 26 rodou sem o erro de `winCodeSign` que exigia administrador. **Validado
  em hardware real:** Daruma DR700 pela COM6 imprimiu depois de acertar o Baud para 115200 (a causa da
  falha inicial era o Baud, não a atualização). Release **v0.2.8** publicada como latest. A Central de
  Ajuda (`public/admin.html`) ganhou a orientação do Baud da Daruma. A skill de publicação explica o
  `npx --no install-electron`, já que o Electron 45 não baixa o binário no `npm install`. Desdobramentos
  em Próximos Passos: agente 0.3.0 (descoberta da velocidade e status antes de imprimir) e a conferência
  da Rede 9100 e do login após atualizar. — 2026-12-03

- [x] [Agente de impressão] **Agente de impressão 0.3.0: impressora serial que se configura sozinha e status antes de imprimir** —
  nasceu da Daruma DR700 de um cliente que não imprimia pelo 0.2.8 (impressora em 115200, agente em 9600, e
  o teste dizia "enviado"). Plano, critérios e decisões em `docs/sprintx/features/agente-impressora-0.3.0/PLANO.md`;
  protótipo aprovado em `design/canvas/agente-impressora-0.3.0/`. O agente descobre a velocidade da porta pelo
  status ESC/POS (`DLE EOT`, aceita só duas respostas iguais seguidas), confere papel, tampa e se a impressora
  responde antes de cada envio e, sem condição, segura o pedido (não imprime, não marca, motivo na faixa, log uma
  vez só) até ela voltar. Quem atualiza do 0.2.x com a serial errada é corrigido sozinho, uma vez. Impressora que
  não responde a status é configurada por 5 linhas numeradas ("qual saiu legível?"). Tela nova: lista de portas
  automática, "Saiu certinho no papel?" depois do teste, velocidade em "Avançado", faixa com o estado da
  impressora. USB com saída UTF-8 (fim do "Exce??o") e erro 1801 traduzido. De quebra, o Salvar da tela deixou
  de apagar e-mail/nome/slug da config. Central de Ajuda e `docs/planos-e-frete.md` atualizados. Release
  **v0.3.0**. — 2026-12-03

  ### Relatório de testes: Agente 0.3.0 (2026-12-03)
  **Funcionalidade:** 43 testes novos no agente (status 11, serial 15, poller e impressora 12, pausa 1, config 2,
  transporte 2), suíte do agente 61/61. Prova de falha feita em cinco pontos (aceitar lixo, aceitar uma resposta
  só, enviar sem papel, não pausar o ciclo, pausa sem esperar o ciclo em curso): todos fizeram teste falhar.
  **Critérios de aceite:** 15/15 com cobertura. 1, 2, 3, 6, 8 a 12 e 15 por teste automático; 4, 5, 7 e 14 pela
  bancada de tela; 13 (rede inalterada) por teste. Em hardware: o dono rodou o roteiro na DR700 real (busca,
  teste, tampa aberta, impressora desligada, sem papel, porta ocupada) e respondeu "deu certo", sem detalhar passo
  a passo nem quantos caracteres estranhos a busca solta.
  **Usabilidade (A+B):** tela fotografada numa bancada Electron com ponte simulada, 11 estados, 765 px e 480 px.
  Problemas: crítico 0, alto 0, médio 2, baixo 1, todos corrigidos antes de entregar.
  - [médio] botão "Procurar de novo" repetido na caixa de erro e na fileira → corrigido (só na fileira).
  - [médio] caixa verde "Impressora encontrada" ao lado da faixa vermelha "sem papel" → corrigido (verde só logo
    depois da busca; na abertura a caixa é neutra).
  - [baixo] nota da busca como caixa dentro de caixa → corrigido (texto simples).
  **Não testado:** impressão por Rede 9100 e USB com impressora real; login preservado ao atualizar do 0.2.8
  (o dono não relatou problema).
  **Teste com usuários (C):** não se aplica nesta feature.

- [x] [Estoque e custos] **Correção nº 13: histórico de estoque guardado por 5 anos** — `MESES_RETENCAO_ESTOQUE` em
  `index.js` passou de 12 para 60 meses, e o padrão de `estoque-db.limparAntigos()` também (uma chamada
  sem argumento não volta a usar 12). Segue a decisão do dono de 2026-11-29: a regra de cinco anos das
  invariantes de Compras/Estoque vale para `estoque_movimentos`. Nenhum movimento tinha sido apagado,
  porque a tabela nasceu em 13/08/2026. ROPA (`docs/lgpd/ropa.md`) e `docs/planos-e-frete.md`
  atualizados, item 13 marcado em `.reversa/context/correcoes-pendentes.md`. O comentário da migração
  `20260813120000` (diz 12 meses) ficou como está de propósito: migração aplicada é histórico. Testes
  novos em `test/estoque-db.test.js` (padrão 60 no `DELETE` e a constante no `index.js`), vistos
  falhando com 12 antes da correção. `npm test` e `test:ci` 720/720, `npm run check` ok. Vale em
  produção desde a release v160 (04/12/2026), sem pressa: o primeiro corte com 12 meses seria em ago/2027.
  — 2026-11-29

- [x] [Segurança e conta] **Dependências vulneráveis do servidor corrigidas (alerta do Dependabot)** — `npm audit` na raiz
  tinha 11 pacotes (1 crítico: `proxy-addr`, falsificação de IP com `trust proxy`; altos de DoS em
  `body-parser`, `compression`, `multer`, `ws`, `sharp`, e vazamento de credencial em redirect no
  `follow-redirects`). `npm audit fix` sem `--force`: só o lockfile mudou, todas as versões dentro da
  mesma maior (express 4.22.3, multer 2.5.0, proxy-addr 2.0.8, sharp 0.35.6...). Raiz com **0
  vulnerabilidades**. Conferido: as 8 variantes Linux do `sharp` seguem no lockfile (Docker do Fly);
  smoke do `sharp` (gera e lê webp) e do upload com a config do servidor (10 KB passa, 3 MB recusado);
  `npm test`/`test:ci` 741/741, `npm run check` ok, `test:integracao` 124/124. No agente de impressão,
  `npm audit fix` sem `--force` tirou 7 dos 17 alertas (só ferramenta de build: cross-spawn, js-yaml,
  xmldom, brace-expansion, glob/minimatch; `serialport` intocado); testes do agente 18/18 e build do
  instalador gerado numa pasta temporária. Nenhuma versão nova do agente publicada. Os 10 restantes
  viraram item P1. As correções do servidor entraram em produção na release v160 (2026-12-04). — 2026-12-01

- [x] [Banco e transações] **Merge do PR #19 (`refactor/helper-transacao` → `main`)** — commit de merge `4337d06`, em
  2026-12-01, com os testes do GitHub e o GitGuardian verdes e sem conflito. Leva para a `main` a
  refatoração das transações (`db.comTransacao`, `lancamento.js`, `porteiro-plano.js`), as correções
  nº 13, 5, 8 e 6, a resposta das rotas de estoque, as dependências corrigidas e os ajustes de docs.
  O portão da mergex (E2) barrou a entrega por falta de registro (sem `tasks.md` nem raio da legadox),
  não por teste; o PR foi aberto e mergeado à mão, a pedido do dono. Publicado na release v160
  (2026-12-04). — 2026-12-01

- [x] [Clientes e Contas a Receber] **Clientes + Contas a Receber + A Prazo (fiado), entrega 1: Cadastro de Clientes** — tela Cadastros → Clientes entregue no painel (PF/PJ, CPF/CNPJ validado, telefone, endereço por CEP, limite/regra de vencimento e campos de “Venda A Prazo” gravados com a seção oculta na UI até a etapa 3), usando a tabela `clientes` compartilhada com bot/checkout. Correções aplicadas: CRUD e checagem de duplicidade passaram a tratar `clientes.id` como UUID (sem `Number(id)`/`::bigint`), e o login passou a exibir a mensagem real do servidor em limite de tentativas (429) em vez de “E-mail ou senha incorretos.” — 2026-12-04 (`npm run -s check` OK; `node --test test/clientes.test.js test/validacao.test.js` 20 pass; `npm test` 745 pass; validação no Sabor D’Casa registrada no fim desta seção)

- [x] [Clientes e Contas a Receber] **Clientes e Produtos sem quebra de layout no celular e no tablet + revisão de acessibilidade do cadastro de clientes** — **Clientes:** lápis de editar visível, filtros sem empurrar a página, lista vira linhas empilhadas quando a tabela fica estreita (container query), modal largo em 2 colunas sem buracos, X discreto, editar abre o cliente certo (ID UUID no front). **Produtos:** a tabela de Itens vira cartões pela largura da própria tabela (em 768px com o menu lateral a coluna Produto zerava e a lixeira saía da tela); abas do editor de item, topo e busca de Itens e filtros de Complementos sem empurrar a página em 320px. **Acessibilidade (Web Interface Guidelines):** CEP do cadastro passa pelo `EnderecoCep`/`/api/cep` (a busca direta no ViaCEP era bloqueada pela CSP e falhava sempre), foco no primeiro campo com erro, aviso antes de descartar o que foi digitado, foco devolvido ao fechar, `aria-invalid`/`aria-describedby`/`aria-live`, `aria-pressed` nos filtros, foco visível nos chips de tipo e `autocomplete="off"`. **Incidente:** a validação automática criou por engano 14 categorias "Nova categoria" vazias no tenant de teste (o servidor local aponta para produção); removidas na mesma sessão pela tela de Categorias e conferidas após recarregar. — 2026-12-04 (`npm run check` OK; `npm run test:ci` 745 pass; Playwright em 320/375/414/768/1024/1280/1440: nenhuma tela de Clientes/Produtos rola na horizontal; salvar/editar/excluir com UUID ficaram fora da rodada local de Playwright)

- [x] [Clientes e Contas a Receber] **Cadastro de clientes validado no Sabor D’Casa** — o dono confirmou a validação no tenant `sabor-d-casa`. A rodada anterior de Playwright cobriu login, lista, modal, CEP, validação de campos e aviso de descarte em sete larguras de 320 a 1440 px. A cobertura dos demais cenários segue em Próximos Passos. — 2026-12-04

- [x] [PDV] **PDV Balcão recusa pagamento em cortesia e Financeiro grava um só estorno por movimento** — correção nº 7 e parte de estorno da nº 9. A venda de R$ 0 com pagamento foi recusada sem gravar pedido, recebimento ou baixa. A cortesia sem pagamento gravou o pedido e baixou o estoque. Dois estornos simultâneos de R$ 20 retornaram 201 e 409, com um estorno no extrato e saldo final de R$ 100. Pedido de estorno por outro restaurante retornou 404. Validação local: `npm run check` (188 arquivos), `npm run test:ci` (745/745), `npm run test:integracao` (125/125, banco descartável). Correções disponíveis na release v161 desde 04/12/2026. — 2026-12-04

- [x] [Pedidos] **Pedidos e Relatórios cabem em telas estreitas** — Pedidos mostra os cartões existentes até 730 px de área útil. Os filtros de Relatórios quebram em mais de uma linha. Chromium com marcação local e dados fictícios em 320, 390, 640, 768, 1024 e 1440 px. Checagem de sintaxe e 745 testes passaram. Disponível na release v161 desde 04/12/2026. — 2026-12-04

- [x] [Agente de impressão] **Instalador Windows do agente 0.3.0 validado por USB em restaurante real** — instalação e funcionamento confirmados pelo dono. A impressão por Rede segue em Próximos Passos. — 2026-12-04

- [x] [Clientes e Contas a Receber] **Homologação do cadastro de clientes concluída em ambiente descartável** — aplicada a migração existente `20261128120000_clientes_cadastro_painel.sql` apenas no banco de testes. Pela API, criação retornou UUID, edição manteve o ID e persistiu após reiniciar o Express, exclusão removeu o cadastro e telefone ou documento duplicados retornaram 409. Sem sessão, a lista retornou 401. A segunda empresa não viu o cadastro na lista e recebeu 404 ao tentar consultar, editar ou excluir. No Chromium (1440 e 390 px), confirmados cadastro, mensagem de telefone duplicado no campo, edição após carregar os dados, persistência ao recarregar e exclusão com confirmação. Empresas fictícias removidas ao final. Checagem de sintaxe e 745 testes passaram. — 2026-12-04

- [x] [Clientes e Contas a Receber] **Modal de clientes protege a edição durante o carregamento** — exibe o estado de carregamento e só libera o formulário quando o cadastro chega. Se a consulta falhar, orienta a fechar e tentar de novo. Resposta de um modal anterior não sobrescreve os dados de outro cliente. Validado no Chromium em 1440 e 390 px com consulta atrasada, fechamento e reabertura, falha de rede e novo cadastro. Checagem de sintaxe e 745 testes passaram. Disponível na release v161 desde 04/12/2026. — 2026-12-04

- [x] [Caixa e Financeiro] **Caixa e Configurações conferidos em tablet com dados fictícios** — Chromium com toque emulado em 768 × 1024 px e menu lateral de 200 px. Um deslize moveu o extrato 230 px e expôs toda a ação Estornar. O primeiro toque após deslizar não acionou o botão na emulação. O segundo abriu a confirmação, dispensada sem estornar. Nas oito subabas de Configurações, incluindo horários e frete por bairro preenchidos, nenhum controle medido ficou fora da janela. A página manteve 768 px em ambas as áreas. Teste local com banco descartável. — 2026-12-04

- [x] [Mesas e Comandas] **Fechamento final da mesa exige saldo exato** — o servidor recalcula o saldo dentro da transação com caixa e mesa travados, recusa diferença de um centavo e usa os valores conferidos no comprovante. Integração no banco descartável confirmou recusa em PIX e cartão sem novo movimento, R$ 30 líquidos com R$ 40 entregues e R$ 10 de troco, fechamento sem cobrança extra após quitação parcial e apenas um recebimento quando parcial e fechamento concorrem. Checagem de sintaxe, 745 testes da suíte e 12 testes de integração de Mesas passaram. Disponível na release v161 desde 04/12/2026. — 2026-12-04

- [x] [Mesas e Comandas] **Painel fecha mesa já quitada por parciais** — o modal mostra saldo zero e permite fechar sem informar outra forma de pagamento. No Chromium (1440 e 390 px), duas mesas pagas com dois parciais de R$ 5 ficaram livres sem novo movimento no caixa. Com saldo de R$ 10, o formulário continuou visível e a confirmação bloqueada até informar pagamento. Checagem de sintaxe e 745 testes passaram. Disponível na release v161 desde 04/12/2026. — 2026-12-04

- [x] [PDV] **API do PDV recusa venda de Retirada** — `POST /api/pdv/vender` retorna 400 mesmo com caixa aberto, sem gravar pedido, baixar estoque ou movimentar o caixa. Balcão, Entrega e Comanda passaram pela integração, assim como Retirada pelo cardápio web. Checagem de sintaxe, 745 testes da suíte e 71 testes de integração selecionados passaram no ambiente descartável. Disponível na release v161 desde 04/12/2026. — 2026-12-04

- [x] [Mesas e Comandas] **Investigação da rolagem horizontal em Mesas encerrada sem reprodução** — o relato anterior registrou largura de 952 px em uma janela de 768 px. No painel autenticado, com empresa fictícia no banco descartável, o Chromium manteve a largura do documento igual à da janela e scrollX em zero a cada quadro registrado em 768 e 390 px, inclusive ao redimensionar. Testados quatro ciclos com mesa ocupada, ida e volta do PDV por Lançar, fechamento por botão e Esc, clique fora no tablet, troca para Clientes e abertura de mesa livre. A causa do relato anterior não foi confirmada. Nenhuma mudança no painel foi necessária para os cenários testados. Checagem de sintaxe e 745 testes passaram. — 2026-12-04

- [x] [Infra e deploy] **Painel de homologação separado da produção** — `npm run dev` escuta apenas em 127.0.0.1:3001 com o Supabase do `.env.test`. Exige a marca de teste, valida banco e Auth contra o projeto de produção e inicia em diretório sem fallback de configuração. Stripe, envio de e-mail, jobs e conexão com o WhatsApp ficam desativados. O teste em Chromium criou uma categoria fictícia, conferiu seu ID no banco descartável após recarregar e removeu a categoria pelo painel. Checagem de sintaxe, 749 testes da suíte e três testes do auxiliar de integração passaram. — 2026-12-04

- [x] [Infra e deploy] **Correções do PR #19 publicadas no Fly.io** — merge `4337d06` na `main` em 2026-12-01 e release `v160` concluída em 2026-12-04 às 00h57 (Brasília). As duas máquinas usavam a mesma imagem, sete arquivos da imagem conferida correspondiam à `main` e `/health` respondeu HTTP 200. A venda no PDV foi conferida depois, na release v161 (ver ✅ de 05/12/2026). — 2026-12-04

- [x] [Infra e deploy] **Correções de 04/12 publicadas e venda conferida no PDV** — a release `v161` subiu no Fly.io em 04/12/2026 às 23h34 (Brasília), com as duas máquinas na mesma imagem e `/health` respondendo 200. A imagem contém as correções de caixa, mesas, PDV, financeiro e clientes. O dono confirmou que o Sabor D'Casa vendeu normalmente, sem problema, depois dos ajustes. — 2026-12-05

- [x] [Caixa e Financeiro] **Movimento avulso do Financeiro só aceita lançamento manual (nº 9)** — `POST /api/financeiro/contas/:id/movimentos` passou a recusar com 400 os tipos internos `estorno`, `implantacao` e `transferencia_*`; só `pagamento` entra pela rota, pela lista `TIPOS_LANCAMENTO_MANUAL`. Transferência e estorno continuam pelos fluxos do sistema, que não passam pela rota. Integração no banco descartável confirmou 400 sem gravar movimento nem mexer no saldo, `pagamento` em 201 e as suítes de transferência/estorno verdes. Checagem de sintaxe (191 arquivos), 749 testes da suíte e 126 testes de integração passaram. — 2026-12-05

- [x] [Infra e deploy] **Deploy do Fly.io confere a frota antes e depois de publicar** — `npm run deploy:fly` exige uma máquina ativa em `gru`, aplica `--ha=false` e confere o `/health`. A opção `--check` rejeitou a frota atual de duas máquinas sem publicar. O `fly.toml` foi validado. — 2026-12-05

- [x] [Backup] **Código de backup e restauração do Auth preparado para ensaio** — exportação de contas e identidades no mesmo snapshot do dump, com pacote criptografado e sem sessões. A integração recuperou uma conta fictícia com o mesmo UUID e a senha original, preservou o vínculo e confirmou isolamento. Validação de sintaxe e 751 testes da suíte passaram. O ensaio do pacote completo e a ativação no agendamento estão em Próximos Passos. — 2026-12-05

- [x] [Infra e deploy] **Produção do Fly.io reduzida para uma máquina em gru** — após autorização, a frota caiu de duas máquinas para uma por `flyctl scale count`. O check da frota passou, o health check do Fly permaneceu saudável e `/health`, login e cardápio público responderam 200. A operação não publicou outra imagem. Os logs recentes não permitiram confirmar a conexão ativa do WhatsApp. — 2026-12-05

- [x] [Backup] **Backup diário inclui as contas do Supabase Auth (nº 10)** — o [ensaio](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518176278) restaurou três contas fictícias com os UUIDs, identidades e senhas originais em dois Supabase locais no GitHub Actions. Confirmados ausência de sessões antigas, isolamento entre restaurantes e os bytes do objeto do Storage. O [primeiro backup de produção com Auth](https://github.com/nymbuslab/bot-restaurante/actions/runs/47518431861) foi criptografado e enviado ao Cloudflare R2. A produção foi usada apenas como origem da cópia. — 2026-12-05

- [x] [Reversa] **Registros da extração do Reversa atualizados** — G-07 encerrado com base na migração versionada e na homologação do cadastro de clientes. Mantido o versionamento atual do Reversa, com `docs/arquitetura/` como documentação viva. — 2026-12-05

- [x] [Reversa] **Correções do Reversa G-01 a G-06 implementadas e homologadas** — downgrade do frete validado na vitrine, cotação e finalização, inclusive taxa fixa de R$ 7, Entrega recusada com taxa zero e retorno do frete avançado. ViaCEP e Geoapify limitados a 3 s por consulta. Configurações permitem ocultar telefone e endereço da API pública. A recusa do WhatsApp gera aviso no painel e incidente agrupado por restaurante. Super-admin ganhou TOTP e trilha de alterações; reaceite dos Termos registra versão e data uma única vez. — 2026-12-05

  **Relatório de testes.** Passaram 767 testes da suíte e 143 de integração. O Playwright conferiu em 1440 e 390 px o checkout com taxa fixa ou Entrega pausada, as preferências de contato, o aviso do WhatsApp, o desafio de MFA e o reaceite. A integração no Supabase descartável usou TOTP real de uma conta fictícia e conferiu o bloqueio de sessão com apenas senha, auditoria, isolamento, persistência e repetição do aceite. A recusa do WhatsApp foi simulada. A publicação está registrada abaixo.

- [x] [Infra e deploy] **Correções G-01 a G-06 publicadas no Fly.io** — versão 1.2.23 na release v164, em 05/12/2026 às 12h09 (Brasília). Uma máquina em gru, health check aprovado, domínio e login respondendo 200. As preferências de contato e o checkout foram conferidos em 1440 e 390 px, com respostas fictícias nas APIs do navegador. O código de frete da imagem publicada passou por cenários sintéticos de taxa fixa, Entrega pausada e retorno ao Completo. A consulta de produção encontrou zero restaurantes ativos no Essencial. [CI da publicação](https://github.com/nymbuslab/bot-restaurante/actions/runs/47534072645) verde com 765 testes e 142 de integração. A v162 falhou ao iniciar por CRLF no script de entrada do contêiner. A v163 restaurou a imagem da v161 e a v164 saiu após a correção e a checagem do script no build. Nesta release, os dois controles obrigatórios ainda estavam desligados. — 2026-12-05

- [x] [Documentação] **PROGRESSO.md reorganizado no padrão por frente** — Próximos Passos agrupados em quatro frentes (Estoque e custos, Clientes e Contas a Receber, Agente de impressão, Segurança e conta), com tabela-resumo e tarefas quebradas em subtarefas e linhas `Parado:`/`Depende de:`. Estados conhecidos, revisões de tela encerradas e riscos aceitos foram para 📌 Decisões registradas. O Concluído ficou só com os itens de 05/11 em diante, com a etiqueta da frente, e os 338 anteriores foram para `docs/progresso/concluido-2026-T2.md`, `-T3.md` e `-T4.md`, em ordem cronológica. Nada foi apagado: conferido linha a linha que todo o texto do Concluído antigo está num dos arquivos novos. O mesmo padrão virou regra global (Claude Code, Codex e OpenCode) e foi para as skills do ciclo (`nymbuslab/ciclo`, PR #2). — 2026-12-05

- [x] [Reversa] **Termos de Uso de 05/12 publicados com reaceite ativo**. Release v165 no Fly.io, em uma máquina com health check aprovado. A versão foi conferida na página pública, no cadastro e no servidor. O aviso mantém o portal Stripe disponível para o titular cancelar a renovação sem aceitar. O teste em 390 e 1440 px cobriu abertura dos Termos, portal, falha do portal e aceite explícito. O banco descartável confirmou versão e data, isolamento do portal pela sessão e bloqueio de cadastro desatualizado. A configuração do Stripe de produção permite cancelamento ao fim do período. [CI com 765 testes e 142 de integração](https://github.com/nymbuslab/bot-restaurante/actions/runs/47536026165). — 2026-12-05

- [x] [Clientes e Contas a Receber] **Contas a Receber e A Prazo implementados e homologados em ambiente descartável**. O cadastro libera crédito por cliente. Balcão, Mesa, Comanda, Entrega e Retirada lançam o título vinculado sem movimentar a parte a prazo no caixa. A lista mostra vencimentos e o extrato permite ajuste, baixa parcial ou em lote, estorno e reimpressão. Passaram 770 testes no workspace, 768 na cópia isolada baseada em origin/main, 147 de integração e quatro retestes focados. O Chromium conferiu o painel em 390, 768 e 1440 px, com o design system e revisão Impeccable. Conferidos RLS, acesso entre empresas, caixa e fila de impressão. A impressão em papel fica para o piloto. [Plano e relatório](docs/sprintx/features/clientes-contas-receber/RECEBER.md). — 2026-12-05

- [x] [Clientes e Contas a Receber] **Páginas e confirmações de plano atualizadas**. Página inicial, checkout, Assinatura, ajuda e avisos do painel explicam cadastro de clientes, A Prazo e liberação por restaurante. Os modais do dono e do super-admin informam os efeitos do downgrade sobre cobranças existentes e novas vendas; a confirmação do dono mantém a taxa fixa de frete quando aplicável. Conferido no Chromium em 390 e 1440 px, com troca de plano simulada. Mudanças reunidas no pacote da liberação piloto. — 2026-12-05

- [x] [Documentação] **Contexto da liberação revisado**. README e DEPLOY descrevem a publicação em uma máquina. Roadmap, modelo de dados e documentação LGPD registram Contas a Receber homologado, a retenção de clientes com histórico e o piloto pendente. Changelog registra o reaceite publicado em produção. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Contas a Receber e A Prazo liberados em produção para todo o Plano Completo**. Migração registrada com RLS e acesso direto bloqueado. Release v167 no Fly.io, com verificação de saúde em uma máquina. O servidor confirmou acesso para Sabor D’Casa e outro restaurante Completo. A página inicial, o checkout, o texto dos modais e a Política de Privacidade foram publicados. Passaram a verificação de sintaxe e 770 testes. A página inicial, o checkout simulado e a Política de Privacidade foram conferidos em 390 e 1440 px. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Conta avulsa com busca em lista e parcelamento homologada**. Conferidos o formulário autenticado em 360, 768 e 1440 px, a busca por nome, CPF e telefone no painel, a seleção por teclado e a divisão de R$ 100,00 em três parcelas. No ambiente descartável, a perda simulada de resposta preservou o formulário e o reenvio manteve o mesmo grupo. A integração confirmou isolamento entre empresas, compatibilidade com conta única, baixa individual, caixa e reversão de todas as parcelas quando a gravação falha. Sintaxe, 770 testes unitários e 150 de integração aprovados. [Regra e migração](docs/sprintx/features/clientes-contas-receber/RECEBER.md#conta-avulsa-com-parcelas). — 2026-12-05

- [x] [Clientes e Contas a Receber] **Bloco A Prazo compacto no PDV, em Pedidos e em Mesas**. Chrome em janela visível no painel descartável. Capturas do layout anterior em 1440 px e validação do novo layout em 360, 768 e 1440 px. Conferidos a busca na lista por nome e CPF formatado, seleção por teclado, filtro de clientes habilitados, vencimento, crédito, rodapé e ausência de rolagem horizontal. As três confirmações geraram títulos de R$ 3,00 no extrato. Os documentos são exibidos pelo final de quatro dígitos na venda. Sintaxe, 770 testes unitários e oito de integração de Contas a Receber aprovados. [Padrão do painel](design/UI.md#venda-a-prazo-no-pagamento). — 2026-12-05

- [x] [Clientes e Contas a Receber] **Troca de pagamento e vínculo de pedido homologados**. A edição no detalhe de Pedidos permite mudar Dinheiro para A Prazo e vincular o cliente na hora ou depois. O formulário avulso aceita o número de um pedido em aberto e usa o total para lançamento único ou parcelado. Pedidos pagos exigem estorno explícito. Chrome em janela visível conferiu o painel autenticado em 360, 768 e 1440 px, inclusive a confirmação no rodapé e R$ 52,00 em duas parcelas. Os testes de integração verificaram isolamento, reenvio sem duplicidade, estorno, cancelamento do grupo e ausência de nova entrada no caixa. Sintaxe, 770 testes unitários e 10 de integração de Contas a Receber aprovados. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Fluxo completo revisado visualmente e testado**. No Chrome com janela visível e banco descartável, foram conferidos filtros e totais de vencimentos, extrato, lançamento avulso em parcelas, caixa fechado, baixa parcial, baixa em lote, quitação, ajuste, cancelamento, estorno e reimpressão do mesmo comprovante. O teste conferiu os saldos, os movimentos no caixa e os dois envios à fila. A revisão em 360, 390, 768 e 1440 px corrigiu o nome longo no cabeçalho, o empilhamento das ações onde há espaço e o enquadramento da prévia. Sintaxe, 770 testes unitários e 10 de integração do módulo passaram. A conferência em papel segue na primeira baixa real. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Quebras da auditoria Impeccable corrigidas em homologação**. O nome longo quebra linha na lista e no extrato, o recebimento em lote resume quantidade e saldo com detalhes expansíveis, a seleção individual tem alvo de 44 × 44 px e o rótulo em Pedidos mede 5,27:1 de contraste. Chrome conferiu a lista em 320, 360, 768 e 1440 px e, em 320 px, o lote de 60 contas, o toque, o teclado, a baixa parcial de R$ 10,00 e a quitação de R$ 1.490,00 com comprovantes. Sintaxe, 770 testes unitários e 10 de integração do módulo aprovados. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Contas a Receber integrado à main**. O histórico da implementação, as migrações e as correções homologadas de layout entraram na branch principal. A publicação da revisão da conta avulsa continua em Próximos Passos. — 2026-12-05

- [x] [Clientes e Contas a Receber] **Revisão da conta avulsa publicada na v169 do Fly.io**. A revisão inclui parcelamento, o bloco A Prazo compacto, alteração de pagamento em Pedidos, vínculo posterior do cliente, busca pelo número do pedido e ajustes no extrato e no recebimento em lote. A migração já constava em produção. Confirmados RLS, bloqueio de acesso direto à tabela, uma máquina ativa em São Paulo, health check e painel HTTP 200. Sintaxe e 770 testes passaram. — 2026-12-05

- [x] [Usabilidade] **Menu operacional, cadastro de clientes e finalização de pedidos revisados localmente**. O menu oculta atalhos indisponíveis. Nome e telefone ficam juntos, os dados opcionais ficam recolhidos e o rótulo de venda a prazo tem 44 px de altura. A finalização indica o progresso e preserva os dados ao voltar ao carrinho. Sintaxe e 770 testes passaram. No navegador, foram conferidos cadastro e edição, entrega e retirada, falha e nova tentativa de envio. Com 650 ms de atraso simulado, o primeiro feedback do frete apareceu em 11–12 ms, o do envio em 15–19 ms e a busca local atualizou em 7–8 ms. [Prancheta aprovada](design/canvas/usabilidade/main.html). — 2026-12-05

- [x] [Segurança e conta] **Servidor endurecido antes do lançamento**. O cabeçalho técnico foi removido, mudanças na API vindas de outra origem passaram a ser recusadas (com exceção do webhook do Stripe), respostas 404 deixaram de expor detalhe interno e o cookie de sessão passou a exigir HTTPS em produção. `npm run check` e 770 testes passaram. Publicado no Fly.io na v171. — 2026-12-06

- [x] [WhatsApp] **Aviso de WhatsApp desconectado implementado**. O 401 com sessão pareada apaga a credencial morta e grava `sessao_encerrada`. As quedas 401, 403, 440, 500/411 e a reconexão esgotada registram incidente, guardam o "desconectado desde" (colunas `whatsapp_*` de `empresas`) e mandam um e-mail por queda ao dono com acesso liberado. O boot respeita o bot pausado. No painel, o indicador fica no topo e a aba Conexão ganhou os estados de sessão encerrada e de queda; no celular, o Sair do topo saiu (fica na gaveta do Menu). Pareado é `creds.me.id`, porque no fluxo por QR o `creds.registered` do Baileys 6.7 fica false. Testes: 30 casos unitários novos (handler com socket falso, aviso, estado e indicador), cada grupo quebrado de propósito antes; `test:ci` 804/804, integração 161/161 com 8 casos novos no banco descartável, `npm run check` ok. Relatório de usabilidade: heurísticas de Nielsen e percurso de tarefa em desktop e celular sem problema crítico; um problema médio anterior (barra Salvar cobrindo o botão no celular) e um baixo (o toast manda abrir a aba Conexão mesmo com ela já aberta). [Protótipo e prints](design/canvas/whatsapp-status/). — 2026-12-06
- [x] [WhatsApp] **Aviso de WhatsApp desconectado publicado em produção (v175)**. PR #24 mergeado com rebase na main (`3a62f7f`); a integração do Supabase aplicou a migração `20261206180000_whatsapp_estado` (registro conferido, 5 colunas e 2 CHECKs; `empresas` tinha 3 linhas). Antes: backup diário de 06/12 ok e digest da v174 anotado para rollback. Deploy por digest (`sha256:a948bb1f…`), uma máquina em gru, `/health` 200, boot sem erro novo. malvadega: o 401 apagou as 510 chaves da sessão morta, gravou `sessao_encerrada`, um incidente e o e-mail (trava `whatsapp_aviso_em` gravada, sem erro do Resend); após reiniciar a máquina, nenhuma tentativa de restaurar e nada repetido. sabor-d-casa e nymbus-teste aparecem como nunca configurados. Painel de produção com a conta de teste, sem alterar dados: topo "Conectar WhatsApp" e aba Conexão neutra em desktop e celular ([prints](design/canvas/whatsapp-status/producao/)). — 2026-12-06
- [x] [Segurança e conta] **Chaves do Supabase rotacionadas e as legadas revogadas**. O Fly e o GitHub Actions passaram a usar as chaves novas (publishable e secret). O .env local que aponta para produção também foi atualizado. As chaves JWT legadas (anon e service_role) estão desativadas e recebem 401 no banco, no Auth e no Storage. O segredo HS256 antigo, sem uso havia seis meses, foi revogado sem derrubar nenhuma sessão. Depois disso: health 200 e backup manual do Actions com sucesso. — 2026-12-06
- [x] [Segurança e conta] **Secret JWT_SECRET removido do Fly**. Nenhum arquivo do repositório lia esse secret. A remoção gerou a v174, com health 200 e boot sem erro novo. O WhatsApp ficou como antes: só o malvadega restaura, com o 401 já conhecido. O login com a conta de teste entrou no painel de produção. Dashboard e Pedidos carregaram com 25 chamadas à API, todas 200, e a saída da conta funcionou. — 2026-12-06
- [x] [WhatsApp] **Queda e reconexão reais do WhatsApp validadas em produção com o número de teste**. Na conta nymbus-teste: conexão às 21:04 UTC com topo verde e aba Conectado. A remoção do aparelho pelo celular às 21:11 deu 401; a sessão foi apagada só desse slug, o estado `sessao_encerrada` foi gravado, o incidente `whatsapp_desconectado` foi aberto, o e-mail chegou ao dono (confirmado por ele) e o painel ficou vermelho com Gerar novo QR. A reconexão funcionou com um QR só e zerou o estado. Os outros restaurantes não foram tocados (impressão digital do estado igual antes e depois). Na limpeza a conta ficou pausada e sem sessão. Nenhum bug. Desktop e celular das etapas conectado, queda e reconexão em [prints](design/canvas/whatsapp-status/producao/), com o telefone mascarado. — 2026-12-06
- [x] [Usabilidade] **Barra "Descartar / Salvar alterações" das Configurações só aparece com alteração de verdade**. Antes ela ficava sempre visível, inclusive na sub-aba Conexão (que não tem o que salvar) e sem edição nenhuma; no celular ainda grudava atrás da navegação inferior fixa, escondendo os botões. Agora nasce escondida, aparece quando o formulário difere do que foi carregado ou salvo (desfazer a mão some com ela), nunca aparece na Conexão e, no celular, gruda acima da navegação. Os formulários da conta (e-mail, senha, exclusão) não contam. Após salvar, o botão voltava como "Salvar configurações"; agora volta "Salvar alterações". Validado no painel local: editar, desfazer, descartar e salvar em Empresa, Bot, Pagamentos e Entrega, com recarga confirmando o salvo. Teste novo `test/barra-salvar-config.test.js` (quebrado de propósito antes). [Prints antes e depois](design/canvas/barra-salvar-contraste/). — 2026-12-06
- [x] [Usabilidade] **Contraste das pílulas de alerta acima de 4,5:1**. O texto `--error` (#EF4444) sobre `--error-subtle` media 3,96:1 sobre o card (4,51:1 no fundo da página, 3,59:1 em fundo elevado). Passou a usar o token existente `--error-fg` (#F87171): 5,39:1 no card, 6,13:1 no fundo, 4,88:1 no elevado. Corrigidos todos os usos da dupla: pílula Fechado (topo e Configurações), `.assin-badge.alerta`, `.fatura-status.alerta`, chip de estoque zerado, tendência em queda, status suspenso e ícone de alerta do super-admin, badges do Monitoramento e os hovers de remover; no cardápio web, a pílula Fechado e o aviso de loja fechada (token `--error-fg` criado em `cardapio.css`). O projeto tem um tema só (escuro). — 2026-12-06
- [x] [Usabilidade] **Barra Salvar e contraste das pílulas publicados em produção (v176)**. PR #28 mergeado com rebase na main (`8a3c16a`), sem migração. Digest da v175 anotado para rollback (`sha256:a948bb1f…e62a7`). Deploy por digest (`sha256:34dcbd3f…e938`), uma máquina em gru, `/health` 200, boot sem erro novo. Painel de produção com a conta de teste, sem salvar nada: as 8 sub-abas das Configurações sem edição mantêm a barra escondida, uma edição faz a barra aparecer (no celular acima da navegação), Descartar some com ela, e a pílula Fechado sai em #F87171 ([prints](design/canvas/barra-salvar-contraste/producao/)). — 2026-12-06
- [x] [Clientes e Contas a Receber] **Ajustes pedidos por clientes no Contas a Receber**. A conta avulsa sugere o vencimento pela regra do cadastro (no parcelado, o primeiro vencimento). "Pedido #N" na conta abre a venda num modal só para consulta, pela nova `GET /api/pedidos/:id` (presa à empresa e a `pedidos.ver`). O extrato do cliente ganhou as abas Contas (filtro Em aberto/Quitadas/Canceladas/Todas, com motivo da cancelada) e Histórico (recebimentos, estornos com motivo, ajustes). Correções: alinhamento das linhas, telefone formatado, ajuste só de data como "Sem mudança de valor" e botão de opção da conta avulsa no tema escuro. Protótipo aprovado no Claude Design ([pranchetas](design/canvas/contas-a-receber/extrato-abas/)). Commit `89ebd50` na main. — 2026-12-09 (`npm run check` OK; `npm run test:ci` 810 pass; `npm run test:integracao` 161 pass; navegador visível em 1440 e 390 px; deploy pendente)
- [x] [Estoque e custos] **Entrada com preço, custo médio e página do produto (homologado, sem deploy)**. A gaveta do Controle de estoque virou página própria: saldo, custo médio, valor em estoque, mínimo, abas Movimentos (filtro por tipo) e Entradas e custo, e lançamentos num modal único com conferência antes e depois. A entrada pede quantidade, unidades (ou kg) na embalagem e preço da embalagem; o custo vira média ponderada com estoque positivo, o da entrada com estoque zerado, e não muda sem preço (D-P1-01). O custo mora no `precoCusto` do item ou da variação (6 casas), as colunas de custo entraram em `estoque_movimentos` (migração `20261209120000`) e as variações ganharam Custo e Margem no editor. Salvar o produto sem mexer no custo não desfaz o custo da entrada (`_custoEditado`). O cardápio público não expõe custo. Testes: 22 unitários novos (os de média e preservação quebrados de propósito antes), 14 de integração no banco descartável; `npm run check` OK, `test:ci` 832/832, `test:integracao` 175/175. Navegador visível em 1440, 390 e 320 px: entrada (17 un a R$ 3,17 + 12 por R$ 39,90 = R$ 3,23), perda com motivo, contagem, "Começar a controlar" com mínimo, produto por kg (R$ 66,00), editor mudando só o preço com custo de 6 casas preservado no banco. Relatório de usabilidade: heurísticas de Nielsen e percurso de tarefa sem problema crítico ou alto; corrigidos na hora o rótulo do custo calculado, uma margem herdada na conferência, a célula vazia nos cartões do celular, o contorno de foco do título ao clicar, o cabeçalho das variações e a frase dos 30 dias. Baixo, aceito: no editor, o cabeçalho de colunas some no celular (as linhas já quebram). [Protótipo e prints](design/canvas/estoque-entrada-custo/). — 2026-12-09
- [x] [Estoque e custos] **Entrada com custo, página do produto e ajustes do Contas a Receber publicados em produção (v177)**. Commit `3c11703` na main (push com os 832 testes do hook). Migração `20261209120000` aplicada com `supabase db push --remote` depois de um dry-run que listava só ela; as cinco colunas novas conferidas em produção, anuláveis, e os 866 movimentos existentes intactos. Digest da v176 anotado para rollback (`sha256:34dcbd3f…e938`). Imagem gerada de cópia limpa do commit, sem `.env`, e publicada por digest (`sha256:2e86b492…97f4`). Uma máquina em gru, health check passando 4 s após o boot, `/health` e login 200, `estoque.js` novo servido. A mesma release leva o `89ebd50` (extrato em abas do Contas a Receber). Conferência autenticada no painel de produção fica aberta nas duas frentes. — 2026-12-09
- [x] [Usabilidade] **Aba Caixa com nova estrutura (homologado, sem deploy)**. Título com ícone e as ações na mesma linha (Fechar caixa em destaque); faixa da sessão (aberto em, operador, fundo de troco); "Vendas do dia" com total, barra de divisão e um card por forma (valor líquido, número de vendas e percentual); extrato e "Esperado na gaveta" com o total para conferência, os dois com a mesma altura e a lista do extrato rolando por dentro, com o cabeçalho da tabela preso (ajuste pedido pelo dono após o protótipo). No celular as ações ficam em duas por linha e o extrato fica oculto. Recebimento de contas e A Prazo aparecem como nota sob os cards. Cálculos inalterados. Os 4 testes da tela passaram a renderizar o HTML com o caso Débito R$ 110,00 − R$ 12,00, cada um quebrado de propósito antes. `npm run check` OK, `test:ci` 832/832. Navegador visível em 1440 e 390 px na homologação: suprimento R$ 50,00 e sangria R$ 20,00 deram R$ 30,00 na gaveta; histórico abre; modal de fechamento abre e fecha com Esc. [Protótipo e prints](design/canvas/caixa/). — 2026-12-09
- [x] [Usabilidade] **Nova aba Caixa publicada em produção e conferida pelo dono**. Push dos commits `489c0e5` e `3c6d74c` na main (pre-push com 832 testes). O deploy foi feito pelo dono, que conferiu a tela do caixa no painel de produção sem problemas. — 2026-12-09
- [x] [Usabilidade] **Fechamento do caixa trava com pedido antigo a receber**. O botão Fechar fica desabilitado e o aviso manda receber o pedido na aba Pedidos (o servidor já recusava desde 12/09, e a tela dizia que podia fechar). O erro do servidor no fechamento passou a aparecer como erro, não como sucesso. Teste novo `test/caixa-fechamento-front.test.js`, quebrado de propósito antes. — 2026-12-09
- [x] [PDV] **Item com escolha obrigatória pendente responde no botão**. O botão do modal do item diz "Escolha os obrigatórios" e leva ao primeiro grupo que falta, como no elprato. Teste novo `test/pdv-item-obrigatorio.test.js`, quebrado de propósito antes. — 2026-12-09
- [x] [PDV] **Fechamento da venda no carrinho, no padrão elprato**. Tipo de venda em tiles, pagamento em tiles, valor recebido com troco, dividir pagamento, desconto e CPF no próprio carrinho, sem o modal "Finalizar venda". Entrega abre "Dados da entrega" num clique e escolhe "Pagar agora" (entra no caixa, `pagarAgora: true`) ou "Pagar na entrega" (a receber, com forma prevista e troco, `pdv.pagamentoPrevisto`). A Prazo abre o modal "Venda A Prazo". No celular o carrinho passou a cobrir a barra inferior, que escondia o botão de registrar. Testes: 21 unitários novos (fechamento quebrado de propósito antes) e 3 de integração da Entrega; `npm run check` OK, `test:ci` 851/851, `test:integracao` 178/178. Navegador visível em 1440 e 390 px com caixa, frete e cliente A Prazo simulados. Usabilidade: corrigidos na hora o botão escondido no celular (alto), os tiles estourando a largura (médio) e o nome da forma cortado (baixo). [Protótipo e prints](design/canvas/pdv-elprato/). — 2026-12-09
- [x] [PDV] **Item do carrinho em uma linha, como no protótipo**. O nome, os complementos e a observação ficam à esquerda, com "unitário · total" embaixo. Na mesma linha, à direita, ficam −, a quantidade, + e a lixeira, sem quebrar para baixo. No celular os botões ficam maiores, com 40 px. Os botões agora dizem o nome do item para leitor de tela ("Aumentar Coca"). `npm run check` OK e `test:ci` 851/851. Conferido no navegador em 1440 e 390 px: o + soma 1, o − para em 1 e o nome comprido quebra sem empurrar os botões. — 2026-12-10
- [x] [Equipe] **Tela Equipe no padrão elprato, só layout**. Item "Equipe" no menu abaixo de Clientes, com topo com ícone como a aba Caixa e dois cartões: Funcionários (estado vazio e formulário Nome e PIN com Adicionar) e Aparelhos do app do garçom (Conectar aparelho e estado vazio). Os botões ainda não fazem nada, como o dono pediu. Protótipo aprovado no Claude Design com lista preenchida, estado vazio, modal de QR e celular ([pranchetas e prints](design/canvas/equipe/)). `npm run check` OK e `test:ci` 851/851. Conferido no navegador visível em 1440 e 390 px na homologação, sem rolagem lateral. — 2026-12-10 (só layout, sem teste de funcionalidade porque não há lógica)
- [x] [Equipe] **Comportamentos da tela Equipe iguais ao elprato, só na tela (sem salvar)**. Chave Ativo/Inativo, "Editar funcionário" (PIN vazio mantém o atual), Excluir e Desconectar com confirmação, "Renomear aparelho", validação do formulário (nome, PIN de 4 a 6 números, nome repetido) com PIN só numérico e olho, e Conectar aparelho com código e contagem de 10:00. A lista vive na memória (`public/equipe.js`) e some ao recarregar. Mapeado no elprato com as gravações bloqueadas no navegador (dados do dono conferidos intactos). Protótipo aprovado no Claude Design. Testes: `test/equipe.test.js` com 10 casos (filtro do PIN e chave quebrados de propósito antes); `npm run check` OK, `test:ci` 861/861. Percurso completo no navegador visível em 1440 e 390 px; corrigido na hora o olho do PIN esticado no celular. [Prints](design/canvas/equipe/implementado/). — 2026-12-10
- [x] [Equipe] **Modelo da Equipe decidido com o dono, por entrevista**. Login pelo e-mail do dono e modal com nome e PIN de 6 dígitos (painel desfocado até identificar), dono como Admin, papéis prontos e editáveis com permissão por tela e ação, autorização do supervisor por PIN em seis ações sensíveis, nome de quem fez nos registros e caixa por operador, Equipe opcional nos dois planos. Premissas em [docs/equipe.md](docs/equipe.md). Nenhum código alterado. — 2026-12-11
- [x] [Método Expx] **Expx reinstalado no projeto e onboarding feito**. `npx expxdev init` (plugin 0.9.0 travado em `.expx/expx-lock.json`, pacote em `.expx/marketplace`, hooks em `.claude/hooks/`). stackx gerou `docs/stack/CONVENCOES.md` e `LACUNAS.md` (12 lacunas, 2 ALTAS; 6 decisões do dono: erro com `.status`, módulo sem sufixo `-db`, dinheiro em `numeric` reais, título de teste `função: frase`, dado literal, apoio em `test/integracao/ajuda/`). designx gerou `docs/design-system/DESIGN-SYSTEM.md` (tom denso-operacional, 14 categorias de drift, 6 pares sem contraste AA). memox indexou 11 trabalhos (índice fora do git). O `python3` da máquina passou a apontar para o Python instalado, para os hooks do memox funcionarem. — 2026-12-11
- [x] [PDV] **Entrega do PDV busca o cliente pelo telefone e cadastra o novo, publicada na v184**. No modal Dados da entrega o Telefone vem primeiro. Com o telefone completo, a busca (`POST /api/pdv/cliente`, permissão `pdv.operar`, presa à empresa da sessão) traz o nome e o último endereço. Cliente novo fica cadastrado ao registrar a venda de Entrega (`registrarDoPedido`, best-effort, como no cardápio web). A busca de CEP passa a mostrar o aviso na tela (buscando, preenchido, não encontrado). Testes: 2 unitários (`fichaPdv`) e 4 de integração, entre eles o de isolamento entre empresas; o de cadastro foi quebrado de propósito antes. `npm run check` OK, `test:ci` 853/853 na base publicada e 863/863 na `feature/equipe`, `test:integracao` 182/182. Navegador visível em 1440 e 390 px: cliente cadastrado, cliente novo, venda registrada, recadastro reconhecido e CEP inexistente. Deploy pela branch `hotfix/pdv-cliente-telefone` (`5f845e9`), feita a partir da `origin/main` para a tela Equipe não ir junto. A v184 levou também o `b15dd27` (item do carrinho em uma linha), que ainda não tinha ido ao ar. Uma máquina em gru, `/health` OK. — 2026-12-11
- [x] [Segurança e conta] **Arquivos `.env.*` fora da imagem de produção**. O Dockerfile copia a pasta inteira e o `.dockerignore` só barrava o `.env`, então `.env.test` e `.env.restore` (chaves de dois projetos Supabase descartáveis) entravam na imagem. Linha `.env.*` no `.dockerignore` (`46eb82f`), valendo desde a v184; produção não lê nenhum deles. — 2026-12-11
- [x] [PDV] **Hotfix da entrega por telefone integrada na `main` do GitHub**. PR #31 (`hotfix/pdv-cliente-telefone`, commits `5f845e9` e `46eb82f`) integrado por merge commit (`fff343a`), com os testes do GitHub e o GitGuardian verdes. A `origin/main` agora tem o mesmo código da v184: um deploy feito a partir dela mantém a busca por telefone e deixa os `.env.*` fora da imagem. Sem deploy, porque a produção já rodava esse código. — 2026-12-14
- [x] [PDV] **PDV novo conferido em produção (v184) com a conta de teste**. Balcão com troco (R$ 10,00 por R$ 3,00, troco R$ 7,00); Entrega "Pagar agora" no PIX entrou no caixa com a taxa do bairro (R$ 12,00); Entrega "Pagar na entrega" ficou a receber com Dinheiro e "Troco para R$ 50,00 · levar R$ 35,00"; Comanda abriu e voltou para Mesas com o card; A Prazo lançou o título com vencimento no próximo dia 10 e ficou fora das formas no caixa (gaveta R$ 53,00 e conferência R$ 68,00 bateram). A busca por telefone trouxe o nome do cliente cadastrado, cadastrou o cliente novo com endereço, e o CEP mostrou os três avisos (não encontrado, preenchido, fora da área). Linha do item do carrinho com −, + e lixeira na mesma linha no desktop e no celular. Para liberar o PDV foi preciso cancelar a comanda de teste #37 e fechar o caixa de 09/12, que ficaram assim; os dados da conferência (5 pedidos, cliente novo, título, movimentos e estoque) foram apagados depois, conferidos contra uma foto do banco tirada antes. Achados viraram itens na frente PDV, o maior deles a comanda que trava o caixa vencido. [Prints](design/canvas/pdv-elprato/producao/). — 2026-12-14
- [x] [PDV] **Caixa de outro dia com comanda aberta não trava mais a loja, publicado na v185**. A comanda recebe no caixa antigo, como a mesa, e o caixa então fecha; adicionar produtos segue bloqueado até abrir o caixa novo (D-09 revista, ver 📌). No mesmo PR #32 (`cb4fb8b`, merge `7c1e709`): "Ver pedido a receber" do fechamento abre Pedidos desde a abertura do caixa, e não em Hoje; o telefone gravado pelo PDV (sem 55) sai mascarado em Pedidos; "Vendas do dia" conta a venda A Prazo, cujo valor já entrava no total. Um teste para cada correção, visto falhando antes; `npm run check` OK, `test:ci` 860/860, `test:integracao` 183/183 com o caso do incidente de ponta a ponta (recebe no caixa vencido, o dinheiro entra nele e o caixa fecha). Navegador visível na homologação, 1440 e 390 px: comanda recebida no caixa de 13/12, Pedidos aberto desde 13/12, `(11) 98888-7777` e "2 vendas · R$ 6,00". Regra atualizada em `docs/planos-e-frete.md` e `design/UI.md`. Deploy pela cópia isolada da `origin/main`; uma máquina em gru, `/health` 200, `app.js` servido com as correções. Conferência do fluxo em produção ficou em Próximos Passos. — 2026-12-14
- [x] [PDV] **Testes de integração da Entrega provados contra a regra quebrada**. Com a condição `pagaAgora` invertida em `src/servidor.js`, `test/integracao/pdv.test.js` reprovou os 3 casos novos (recebido ficou falso, venda sem pagamento passou com 200, forma prevista sumiu) e mais 1 em cascata; com a regra de volta, 20/20. Rodado pelo opencode contra o `.env.test`; a alteração foi revertida, e o `git diff` de `src/servidor.js` foi conferido depois. — 2026-12-14
- [x] [PDV] **Comanda com selo próprio na lista de Pedidos** (`ddf9719`). `tipoPedido` e `canalPedido` em `public/app.js` reconhecem `tipoEntrega` "Comanda", em vez de cair em "Balcão · Local". Navegador visível na homologação, 1440 e 390 px: Comanda #35 com os selos Comanda, #32 e #33 seguem "Balcão · Local". Sem deploy. — 2026-12-14
- [x] [PDV] **Aviso de entrega não configurada** (`3015375`). `calcularFretePdv` devolve `naoConfigurado` para frete por raio sem endereço da loja ou sem faixas e para frete por bairro sem bairros; `/api/pdv/frete` repassa, e o modal da entrega e `/api/pdv/vender` dizem "Entrega não configurada. Configure em Configurações > Entrega." no lugar de "fora da área". Conferido por HTTP no servidor novo: bairro cadastrado cobra R$ 12,00, bairro desconhecido segue "fora da área" com `naoConfigurado: false`. O caso sem configuração não foi visto na tela (a loja de teste tem um bairro) e não ganhou teste automático, porque `calcularFretePdv` não é exportado. Sem deploy. — 2026-12-14
- [x] [Clientes e Contas a Receber] **Bloco A Prazo com Limite, Em aberto e Disponível** (`48a856e`). Três cartões no lugar da linha "Crédito disponível", como na prancheta `design/canvas/pdv-elprato/Main.dc.html`, com os tokens de `public/style.css`; Disponível em verde, vermelho acima do limite, "Sem limite" quando o cliente não tem limite. A primeira versão, feita pelo opencode, salvou o `contas-receber.js` com acentos em dupla codificação e BOM ("NÃ£o", "Â·"), o que também quebrava a comparação da mensagem de limite na conta avulsa; o arquivo voltou do git e a mudança foi refeita. `npm run check` OK, `test:ci` 870/870. Navegador visível na homologação pelo modal Receber pagamento de Pedidos (mesmo bloco do PDV, que estava travado pelo caixa vencido): R$ 500,00 / R$ 3,00 / R$ 497,00, cabe em 390 px, acentos certos em Contas a Receber e no extrato. A validação achou o Disponível verde acima do limite; a especificidade do CSS foi corrigida depois, sem nova passada na tela. Sem deploy. — 2026-12-14
- [x] [PDV] **Selo da Comanda, aviso de entrega e bloco A Prazo publicados na v186**. Branch `hotfix/pdv-selo-aprazo` feita a partir da `origin/main` com os três commits (`d5c43d6`, `08b30bc`, `2de969b`), PR #33 aberto para a `main`. Na cópia isolada: `npm run check` OK, `test:ci` 860/860. Imagem `hotfix-pdv-selo-aprazo-2de969b` publicada por digest; uma máquina em gru, `/health` 200, e `app.js`, `contas-receber.js` e `style.css` servidos com as correções. Navegador visível em produção com a conta de teste: comandas #30, #31, #33 e #37 com os selos Comanda, #35 e #36 seguem "Balcão · Local". A conferência do A Prazo no PDV ficou em Próximos Passos. [Prints](design/canvas/pdv-elprato/producao/) com prefixo `2026-12-15-` (o da lista de Pedidos no desktop ficou fora do repositório por mostrar nome e telefone de um pedido real). — 2026-12-15
- [x] [PDV] **Endereço pela busca por telefone conferido em produção**. Entrega #38 para o telefone fictício (11) 90000-0186, bairro Parque das Gaivotas, R$ 15,00 no PIX; na segunda Entrega do mesmo telefone, nome, rua, número e bairro vieram preenchidos sozinhos (essa não foi registrada). O cliente "Teste Conferencia v186" ficou cadastrado. A #38 foi cancelada pelo painel, e o caixa registrou o cancelamento; o modal de cancelamento não tem campo de motivo. Ficam na conta de teste: a #38 cancelada, o cliente de teste, a Comanda #39 e o caixa aberto, os dois últimos para a conferência da hotfix do caixa vencido. — 2026-12-15
- [x] [PDV] **Bloco A Prazo conferido no PDV de produção (v186)**. O cliente de teste "Teste Conferencia v186" ganhou A Prazo com limite de R$ 50,00 em modo avisar só para a conferência. Com 1 Coca: Limite R$ 50,00, Em aberto R$ 0,00 e Disponível R$ 50,00 em verde (`rgb(34, 197, 94)`), sem a linha antiga. Com 17 Cocas (R$ 51,00): Disponível em vermelho (`rgb(248, 113, 113)`), "O valor A Prazo supera o crédito disponível." e a caixa "Confirmo a venda acima do limite". Cabe em 390 px. Nada foi finalizado, e o cliente voltou ao estado anterior (A Prazo desligado, limite 0,00). O "Sem limite" não foi visto em produção. Prints `2026-12-15-aprazo-v186-*` em [design/canvas/pdv-elprato/producao/](design/canvas/pdv-elprato/producao/). — 2026-12-15
- [x] [PDV] **Coluna Tipo da lista de Pedidos sem selo cortado**. Em `public/style.css` a coluna passou de 98 px para 126 px, a mesma largura do Canal; o espaço sai da coluna Cliente, que é a flexível. Navegador visível na homologação em 1440, 1280 e 1100 px: "Comanda", "Retirada" e "Local" inteiros, Nº e Total sem corte; em 1280 px a coluna Cliente fica com 189 px e nomes longos seguem com reticências, como antes. Entrega não foi vista (sem pedido no período). Publicado na v187 (`261bbe2`, no PR #33): uma máquina em gru, `/health` 200 e `style.css` servido com a coluna nova; não foi vista na tela da produção, porque a lista da nymbus-teste mostra dado pessoal de um pedido real. — 2026-12-15
- [x] [PDV] **PR #33 integrado na `main`**. Merge commit `3295bd4`, com os testes do GitHub e o GitGuardian verdes; a `origin/main` tem o mesmo código da v187 que está no ar, então um deploy a partir dela mantém as correções. `main` local avançada para o mesmo commit e a `origin/main` juntada na `feature/equipe` (`9a783ad`, sem mudança de conteúdo); `test:ci` 870/870. — 2026-12-15
- [x] [Site] [Página inicial V2](design/canvas/inicio-nymbus-v2/index.html) publicada no Fly v188. Commit ce61bae, isolado como 48e01aa sobre 3295bd4 na branch local feat/inicio-nymbus. Cardápio, mesas, balcão, condição do cartão e preços do checkout. Testes locais 873/873 e base publicada 863/863. Domínio conferido em 390 e 1440 px com seis fotos, fonte, simulação, login, cadastro e saúde HTTP 200. — 2026-12-15
- [x] [Site] [Login](design/canvas/login-nymbus/implementado-1440.png) publicado no Fly v189. Commit d4e407d, isolado como ef64281 sobre a v188 na branch local feat/login-nymbus. Estilos compartilhados, erros por campo e prevenção de envio duplicado. Suíte local 876/876, base publicada 866/866. Sessão, cadastro, master, limites e recuperação simulados. Domínio validado em 390 e 1440 px, foto e fonte carregadas, navegação de ida e volta, senha visível e saúde HTTP 200. — 2026-12-15
- [x] [Site] [Padrão da página inicial e do login](docs/arquitetura/site-e-login.md) documentado com telas de referência, regras de marca, condições do teste, comportamento no celular e validação. — 2026-12-15
- [x] [Identidade visual] **Padrão geral de interface** registrado no [guia visual](design/PADRAO-VISUAL.md) e nos pontos de entrada dos agentes. Página inicial V2 e login são referências de toda tela nova e de cada revisão aprovada por etapa. — 2026-12-15
- [x] [Identidade visual] [Protótipo do onboarding](design/canvas/onboarding-nymbus/Onboarding-Nymbus.html) aprovado com fotos de serviço à mesa, salão e cozinha. [Galeria de 15 telas e estados](design/canvas/onboarding-nymbus/galeria.html) conferida em 1440 e 390 px. Cadastro, retomada, aceite, plano, recusa e nova tentativa com cartão e ativação simulados localmente. — 2026-12-16
- [x] [Identidade visual] [Onboarding do estabelecimento](docs/arquitetura/site-e-login.md) publicado no Fly v190, commit 4faeea8 em feat/onboarding-nymbus. Sintaxe de 228 arquivos, CI 866/866 e [percurso local](scripts/test-onboarding.js) em 320, 360, 390, 540, 768, 901, 1024, 1280 e 1440 px. Conferidos erros por campo, aceite, retomada, CEP, horários, entrega de R$ 7,50, PIX, planos, cartão recusado, nova tentativa, ativação e acesso pendente. Domínio público em 390 e 1440 px com APIs e Stripe simulados. Saúde HTTP 200. — 2026-12-16
- [x] [Identidade visual] [Termos, Privacidade e redefinição de senha](docs/arquitetura/site-e-login.md) publicados no Fly v191, commit 044d6e0 em feat/documentos-acesso. Conteúdo jurídico preservado, índice com 14 e 11 seções, leitura e troca de documento no cadastro. Sintaxe de 230 arquivos, CI 866/866, 15 testes focados em limites e revogação. [Percurso](scripts/test-documentos-acesso.js) e onboarding em nove larguras de 320 a 1440 px. Domínio conferido em 390 e 1440 px com APIs simuladas, inclusive link inválido, falha de rede, reenvio, limite de tentativas e sucesso com retorno ao login. Saúde e páginas HTTP 200. Sem troca de senha real. — 2026-12-16
- [x] [Equipe] **Pranchetas aprovadas e sprint 01 do sprintx concluída**: base de testes da Equipe (filtro `npm run test:integracao -- <termo>`, migração `20261211120000_equipe.sql` aplicada só no banco de teste, cookie no apoio HTTP e apoio da Equipe). `test:ci` 885/885, `test:integracao` 191/191. — 2026-12-16
- [x] [Equipe] **Sprint 02 do sprintx concluída: domínio da Equipe, ainda sem rota**. Catálogo de 30 permissões, autorização na hora, bloqueio do PIN, conta vencida no Contas a Receber, papéis, pessoas, identificar, sessão de 12 h, ligar/desligar e desbloquear, cada teste provado por mutação. `check` OK, `test:ci` 931/931, `test:integracao` 229/229. — 2026-12-16 (build OK, UI não validada)
- [x] [Equipe] **Sprint 03 do sprintx concluída: rotas da Equipe no servidor**. Identificação por cookie com 428 quando falta a pessoa, rotas `/api/equipe/*` (pessoas, identificar, trocar, usuários, papéis, ligar/desligar, recuperar PIN), logout que encerra a pessoa, mapa de permissões nas rotas e isolamento entre empresas provado por mutação. `check` OK, `test:ci` 939/939, `test:integracao` 264/264. — 2026-12-17 (build OK, UI não validada)
- [x] [Equipe] **Sprint 04 do sprintx concluída: autorização por PIN e rastro de quem fez**: cancelar, estornar, sangria, desconto acima do limite do papel e A Prazo vencido ou acima do limite pedem o PIN de quem pode; ator e autorizador em todo movimento de caixa, quem criou o pedido, caixa aberto e fechado por quem e recebido por pessoa no fechamento. `check` OK, `test:ci` 943/943, `test:integracao` 301/301. — 2026-12-17
- [x] [Equipe] **Sprint 05 do sprintx concluída: telas da Equipe ligadas ao servidor**. Modal de identificação com "Esqueci meu PIN", rodapé do menu com Trocar usuário, modal de autorização, ligar e desligar, Pessoas e Papéis e permissões, cartão Aparelhos em breve, dias de conta vencida no Receber e rastro visível no pedido e na comanda. `check` OK, `test:ci` 1002/1002, `test:integracao` 304/304; navegador visível em 1440 e 390 px. [Prints](design/canvas/equipe/implementado/). — 2026-12-17
- [x] [Equipe] **Sprint 06 do sprintx concluída: fechamento da Equipe**. PIN e token fora do log provados por teste, atividade 12 no [ROPA](docs/lgpd/ropa.md), documentação viva atualizada e percurso completo (ligar, criar Carla, identificar, cancelar com autorização do Supervisor, fechar o caixa com total por pessoa) em 1440 e 390 px. Corrigidos no percurso o modal de identificação que reabria por resposta atrasada (alta, com teste) e a rolagem lateral com o modal aberto. `check` OK, `test:ci` 1006/1006, `test:integracao` 305/305. [Relatório](docs/sprintx/features/equipe/RELATORIO-TESTES.md) · [prints do percurso](design/canvas/equipe/implementado/percurso/). — 2026-12-17
- [x] [Equipe] **Correções do percurso P-03 a P-08**. Total por pessoa no fechamento líquido, com o cancelamento descontado de quem recebeu (decisão do dono, D-47, fecha o B-01). "Quem autoriza" lista só quem pode liberar a ação. Cada movimento do caixa diz quem fez e quem autorizou. A abertura do caixa vem com a pessoa identificada. O fechamento diz quem abriu e quem fecha. O modal de autorização mostra o número do pedido. `check` OK, `test:ci` 1021/1021, `test:integracao` 310/310; conferido no navegador visível em 1440 e 390 px ([relatório](docs/sprintx/features/equipe/RELATORIO-TESTES.md), prints `correcao-*`). — 2026-12-17
- [x] [Equipe] **Equipe publicada em produção (v192)**. Commits `45b8b99` (código e testes), `6da404a` (documentação) e `b71d8d9` (prints) na `feature/equipe`, push com o pre-push verde e CI do GitHub verde; [PR #34](https://github.com/nymbuslab/bot-restaurante/pull/34) aberto para a `main`. Antes: backup diário de 17/12 ok, branch conferida como superconjunto das v190 e v191, imagem da v191 anotada para rollback (`deployment-01M9ZT811TG18J7SX4MPTFMP9G`). Migração `20261211120000_equipe.sql` aplicada pelo `supabase db push --remote` após dry-run (só ela pendente): 3 tabelas com RLS e zero grants para anon/authenticated, colunas de rastro nas 5 tabelas, `equipe_ligada` falso nas 3 empresas. Deploy por `npm run deploy:fly` a partir de cópia limpa do `b71d8d9` (imagem `sha256:df7ac777…968b`): uma máquina em gru, `/health` 200, boot sem erro, cardápio público das 3 lojas 200, `equipe-sessao.js` servido e `/api/equipe/pessoas` sem login 401. Rollback de código: `fly deploy --image` da v191; o schema novo é compatível com ela. — 2026-12-17
- [x] [Identidade visual] **Dashboard de lucratividade, etapa 1: custo histórico por item registrado e preservado em pedidos, PDV e mesas.** Migração aplicada no ambiente descartável; check OK (306 arquivos), test:ci 1030/1030, integração de regressão 60/60 e testes focados da versão final 3/3; isolamento e restrição de acesso validados. [Relato](docs/dashboard-lucratividade.md). — 2026-12-17
- [x] [Identidade visual] **Dashboard de lucratividade, etapa 2: cálculo de custo, lucro bruto, margem, cobertura e rateio de descontos validado.** Check OK (307 arquivos), test:ci 1035/1035, integração 6/6 e prova de falha em quatro testes. [Relato](docs/dashboard-lucratividade.md). — 2026-12-17
- [x] [Identidade visual] **Dashboard de lucratividade, etapa 3: API de indicadores por período e permissão específica de lucratividade.** Check OK (308 arquivos), test:ci 1040/1040, integração 17/17; tabela de papéis conferida em 1440 e 390 px. [Relato](docs/dashboard-lucratividade.md). — 2026-12-18
- [x] [Identidade visual] **Dashboard de lucratividade, etapa 4: painel aprovado integrado à API e validado localmente.** Check OK (310 arquivos), test:ci 1045/1045, integração focada 10/10; usabilidade A+B em 1440, 390 e 320 px, filtros, comparação, gráficos, ranking, alertas, teclado, vazio, erro, custo incompleto e acesso restrito conferidos. Truncamento do nome no cabeçalho móvel permanece na frente Usabilidade. [Relatório e capturas](docs/dashboard-lucratividade.md#etapa-4-painel-integrado). — 2026-12-18
- [x] [Identidade visual] **Dashboard de lucratividade publicado em piloto (v194).** Commit `115fabf`, push e CI verde; integração completa 326/326. Migração aplicada após backup e dry-run, sem backfill; RLS, grants e colunas conferidos. Fly uma máquina em gru, health e cardápios 200, API sem autenticação 401. Liberação inicial `nymbus-teste`, contingência pelo controle de ativação. [Evidências](docs/dashboard-lucratividade.md#publicação-piloto-em-18122026). — 2026-12-18
- [x] [Identidade visual] **Dashboard de lucratividade liberado também para `sabor-d-casa` (v195).** A configuração ampliou o piloto após o dono informar que via o painel anterior. Mesma imagem da v194, uma máquina em gru, health e cardápios 200, sem erro crítico novo. A conferência autenticada permanece pendente. — 2026-12-18
- [x] [Identidade visual] **Dashboard de lucratividade publicado para todos os restaurantes (v196).** Liberação geral confirmada diretamente no servidor, por solicitação do dono. Mesma imagem avaliada na v194, uma máquina em gru, health, cardápios e assets 200, indicadores sem login 401, nenhum erro crítico no boot recente. Homologação autenticada permanece como próxima tarefa. — 2026-12-18
