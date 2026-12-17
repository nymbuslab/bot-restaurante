# ROPA — Registro de Operações de Tratamento (LGPD Art. 37)

**Última revisão:** 2026-12-17

> Documento interno que mapeia **o que o sistema faz com dados pessoais**. Serve para
> prestar contas à ANPD ou aos titulares. **Manter atualizado** sempre que mudar a coleta,
> a finalidade, a retenção ou os parceiros — a skill `concluir-tarefa` revisa este arquivo
> ao fechar tarefas que tocam dados pessoais. Lista de parceiros em
> [subprocessadores.md](subprocessadores.md).

## Papéis

- **Controlador:** cada **restaurante** é controlador dos dados dos seus clientes finais.
- **Operadora:** a **Nymbus Lab** opera a plataforma em nome dos restaurantes; e é
  **controladora** dos dados de cadastro dos próprios donos (conta/assinatura).

## Atividades de tratamento

| # | Atividade | Dados pessoais | Titulares | Finalidade | Base legal | Retenção | Onde (código) |
|---|---|---|---|---|---|---|---|
| 1 | Cadastro e gestão de conta | e-mail, nome, senha (hash) | Dono do restaurante | Criar/gerir a conta e o acesso | Execução de contrato (Art. 7, V) | Enquanto a conta existir; apagada na exclusão | `src/empresas.js`, Supabase Auth |
| 2 | Assinatura / pagamento | e-mail, nome, `customer_id` (cartão tokenizado no Stripe) | Dono do restaurante | Cobrança da assinatura | Execução de contrato / obrigação legal | Enquanto a assinatura existir; registros fiscais conforme lei | `src/stripe.js` |
| 3 | Pedidos pelo cardápio web | nome, telefone, endereço de entrega, `chat_id`, observação | Cliente final | Preparar e entregar o pedido | Execução de contrato (Art. 7, V) | **Anonimizado após 12 meses** | `src/pedidos.js` |
| 4 | Cadastro de clientes e endereços | nome, telefone, `chat_id`, endereços reaproveitáveis; no cadastro manual do painel também tipo (PF/PJ), CPF/CNPJ, RG/IE, e-mail, observações e limite de crédito | Cliente final | Reconhecer o cliente e agilizar novos pedidos | Legítimo interesse (Art. 7, IX) | Cadastro automático sem edição no painel é excluído após 12 meses sem atualização. A regra de Contas a Receber preserva cadastros vinculados a um título | `src/clientes.js` |
| 5 | Atendimento via WhatsApp | telefone, conteúdo das mensagens | Cliente final | Canal de atendimento/pedido | Execução de contrato / legítimo interesse | Sessão removida após 90 dias de inatividade | `src/multi-bot.js`, `src/wa-auth.js` (Meta) |
| 6 | Frete por raio | endereço / CEP | Cliente final | Calcular a taxa de entrega | Execução de contrato | Resultado em cache técnico não-pessoal (`geo_cache`/`ceps`) | `src/frete.js`, `src/cep.js` (Geoapify, ViaCEP) |
| 7 | E-mails transacionais | e-mail, nome | Dono do restaurante | Boas-vindas, recuperação de senha, avisos de assinatura | Execução de contrato | Pelo tempo do envio (no provedor) | `src/email.js` (Resend) |
| 8 | Recuperação de senha | e-mail, token (hash) | Dono do restaurante | Redefinir o acesso com segurança | Execução de contrato / legítimo interesse | Token expira em 1 hora | `password_resets` |
| 9 | Trilha de auditoria | evento, slug, data/hora (sem PII no detalhe) | — (metadado) | Prestação de contas (Art. 37) | Obrigação legal / legítimo interesse | A definir (sugerido: 24 meses) | `src/auditoria.js` |
| 10 | Auditoria operacional (fornecedor/financeiro) | ID do ator, tipo, evento, horário e IDs operacionais; sem senha/token no detalhe | Dono do restaurante | Rastrear alterações operacionais, prestação de contas | Legítimo interesse do controlador (Art. 7, IX) | Retido por no mínimo cinco anos (piso, não teto); sem expurgo automático por idade; apagado apenas na exclusão da empresa (cascata) | `src/auditoria-operacional.js`, `auditoria_operacional` |
| 11 | Contas a Receber | ID e nome do cliente, vínculo com a venda, valor, vencimento, forma recebida, histórico de ajustes e ID do operador | Cliente final e operador | Controlar cobranças e registrar a quitação | Execução de contrato e obrigações de conservação aplicáveis ao restaurante | O histórico segue a conta da empresa. A limpeza automática de clientes inativos preserva cadastros vinculados a títulos. | `src/contas-receber.js`, `receber_titulos`, `receber_baixas` e `receber_eventos` |
| 12 | Equipe (funcionários com PIN) | nome do funcionário, papel, PIN em hash bcrypt, sessão por aparelho (token em hash) e o nome gravado em quem fez e quem autorizou cada operação | Funcionário do restaurante | Identificar quem opera o painel e registrar quem fez cada venda, cancelamento e recebimento | Legítimo interesse do controlador (Art. 7, IX) | Ver [Equipe](#equipe-atividade-12) | `src/equipe.js`, `equipe_usuarios`, `equipe_sessoes`, `equipe_papeis` |
| — | Imagens do cardápio | fotos de **produtos** (não pessoais) | — | Exibir o cardápio | — | Enquanto a conta existir | Supabase Storage |
| — | Trilha de estoque | produto, quantidade, saldo e o **número do pedido** que originou a baixa (sem nome, telefone ou endereço) | — | Explicar toda mudança de saldo do estoque | — | **Apagada após 60 meses (5 anos)** | `src/estoque-db.js` (`estoque_movimentos`) |

### Equipe (atividade 12)

Ligada pelo dono em Equipe (D-20). O PIN nunca é guardado em texto, nem escrito em log ou resposta.

- **Dados:** nome do funcionário e PIN em hash bcrypt (`equipe_usuarios`); sessão por aparelho com o token só em hash (`equipe_sessoes`); o nome de quem fez e de quem autorizou, copiado nas colunas de rastro de `pedidos`, `caixa_movimentos`, `caixas` e `receber_eventos`.
- **Finalidade:** saber quem está usando o painel, liberar só o que o papel permite e registrar quem fez cada venda, cancelamento, recebimento e autorização.
- **Base legal:** legítimo interesse do restaurante (Art. 7, IX), para segurança das operações e prestação de contas do caixa.
- **Retenção:** a sessão expira em 12 horas, e a linha fica até a exclusão da empresa. Quem tem histórico é desativado, não apagado; quem não tem pode ser excluído. Tudo é apagado em cascata na exclusão da empresa. A anonimização de pedidos após 12 meses limpa só os dados do cliente: o nome do funcionário no rastro continua.
- **Local:** Supabase, Postgres na região EUA (`us-east-1`), como em [subprocessadores.md](subprocessadores.md). Tabelas criadas na migração `20261211120000_equipe.sql`.

## Direitos dos titulares (como são atendidos)

- **Dono:** autoatendimento no painel — exportar dados (`GET /api/conta/exportar`) e excluir a
  conta (`DELETE /api/conta`). Ver [lgpd-e-conta.md](lgpd-e-conta.md).
- **Cliente final:** exerce os direitos **junto ao restaurante** (controlador); o aviso no
  checkout e o rodapé do cardápio orientam isso. A retenção automática (12 meses) também limita o acúmulo.
- **Canal/Encarregado (DPO):** `atendimento@nymbuslab.com.br` — resposta em até **15 dias**.

## Segurança (resumo)

Senhas com hash (Supabase Auth), JWT assinado, isolamento por tenant + RLS deny-all, HTTPS,
rate limiting, segredos em variáveis de ambiente, sem PII em logs. Detalhe técnico no relatório
do `lgpd-checker` e em [../auditoria-seguranca.md](../auditoria-seguranca.md).

## Identificadores (privacy by design)

- **`slug`** (identificador do restaurante) é **público por design** (vai na URL do cardápio
  `/c/:slug`); não é dado pessoal de consumidor.
- **`pedidos.numero`** é **sequencial por restaurante**, para servir de referência legível
  ("pedido #123"). **Não há risco de enumeração:** a única rota pública de pedido é a de
  **criação** (`POST /api/c/:slug/pedido`); toda leitura de pedido exige login (`exigeAuth`) e é
  isolada por `empresa_id`. A confirmação ao cliente vai pelo WhatsApp (vínculo por token), não por
  URL numerada. **Decisão (2026-06-24): mantido como está** — número sequencial é adequado e não
  expõe dados de terceiros.
