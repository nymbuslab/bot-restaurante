## Módulo 15: lgpd-auditoria-e-email

**Arquivos:** `src/auditoria.js` (34), `src/auditoria-operacional.js` (15), `src/email.js` (114, Resend), jobs de retenção em `index.js` (`29-143`), `pedidos.anonimizarAntigos`, `clientes.removerInativos`/`exportar`; rotas de conta `/api/conta*` em `src/servidor.js:1834-1935`, aceite no `POST /api/cadastro` (`343-360`); páginas `public/termos.html`, `privacidade.html` (+ `termos.js`, `privacidade.js`, `legal-embed.js`). Doc viva: `docs/lgpd/` (`lgpd-e-conta.md`, `ropa.md`, `subprocessadores.md`, `resposta-incidentes.md`).

**Propósito:** direitos do titular (exportar e excluir), retenção automática, trilhas de auditoria e e-mail transacional.

### 15.1 Direitos do titular

| Ação | Rota | Regra |
|------|------|-------|
| Ver conta | `GET /api/conta` | `conta.credenciais` |
| Trocar senha / e-mail | `PATCH /api/conta/senha`, `/email` | `contaLimiter` + senha atual; derruba as outras sessões; e-mail de aviso de segurança |
| **Exportar** | `GET /api/conta/exportar` | JSON com empresa, assinatura, `config`, `cardapio`, **todos** os pedidos e clientes; grava `dados_exportados` na auditoria |
| **Excluir** | `DELETE /api/conta` `{senhaAtual, confirmacao: "EXCLUIR"}` | `conta.excluir` + `contaLimiter`; cancela a assinatura no Stripe **antes** (falha aborta com 502); desconecta o bot; `empresas.excluir` (linha + cascades + Auth + imagens); grava `conta_excluida`; e-mail de conta excluída; derruba o cookie |

🟢 Aceite dos Termos e da Privacidade é obrigatório no cadastro (`aceite === true`); gravado em `empresas.termos_aceitos_em`/`termos_versao` (módulo autenticacao-e-empresas).

### 15.2 Retenção automática (`index.js`, boot escalonado + a cada 24 h)

| Dado | Prazo | Ação |
|------|-------|------|
| Sessões de conversa do WhatsApp (`wa_auth` `session:*`) | 90 dias inativas | apaga |
| Pedidos | 12 meses | **anonimiza** dados pessoais (mantém número, itens, total, datas) |
| Clientes | 12 meses inativos | apaga |
| `auditoria` | 24 meses | apaga |
| `impressao_fila` (impressos) | 7 dias | apaga |
| `incidentes` | 90 dias | apaga |
| `estoque_movimentos` | 12 meses | apaga |
| Sessões de conversa em memória | expiradas | varredura a cada 10 min |

🟢 Todos os jobs engolem o erro e logam (nunca derrubam o processo).

### 15.3 Trilhas

| Trilha | Escopo | Conteúdo |
|--------|--------|----------|
| `auditoria` (`src/auditoria.js`) | global, `slug` em **texto sem FK** (sobrevive à exclusão) | eventos `conta_criada`, `conta_excluida`, `dados_exportados`, `mesa_cancelada`, `mesa_transferida` (e outros pontos que chamam `registrar`); `detalhe` jsonb **sem PII**; best-effort, nunca lança |
| `auditoria_operacional` (`src/auditoria-operacional.js`) | por `empresa_id` (obrigatório) | ator (`tipo`, `id`), evento e detalhe filtrado por **lista branca** de chaves (`funcionarioId`, `dispositivoId`, `perfil`, `ativo`, `permissao`, `rota`, `metodo`, `tentativas`; strings ≤ 180); usado por equipe/permissões e financeiro |

### 15.4 E-mail transacional (`src/email.js`)

- 🟢 Resend por `fetch` (`RESEND_API_KEY`, `EMAIL_FROM` com fallback `Nymbus Pedidos <nao-responda@nymbuslab.com.br>`). Sem chave: **no-op** com aviso no boot.
- 🟢 Modelos: boas-vindas, redefinição de senha, assinatura confirmada, aviso de segurança (troca de credencial), cancelamento, conta excluída. Layout HTML único com `esc()` em todo dado interpolado.
- 🟢 Chamadas sempre com `.catch` (e-mail nunca quebra o fluxo).

### 15.5 Pontos de atenção

- 🟡 **Exportação incompleta.** Não leva caixa (`caixas`, `caixa_movimentos`), mesas, estoque, fornecedores, financeiro, equipe nem as trilhas por empresa. Para o titular (o restaurante), "meus dados" hoje é só cadastro, cardápio, pedidos e clientes.
- 🟡 Exportação lê **todos** os pedidos de uma vez (`lerTodos` sem período) e devolve num JSON só; cresce sem limite com a idade da conta.
- 🟡 **Retenção do estoque diverge da decisão de produto.** O código apaga `estoque_movimentos` com 12 meses (`MESES_RETENCAO_ESTOQUE`). As invariantes de Compras/Estoque de 2026-09-14 fixam cinco anos, e o dono confirmou em 2026-11-29 que isso **vale também para o histórico de estoque**. O código precisa passar para 60 meses (ver correções pendentes).
- 🟡 **Assuntos de e-mail fora da voz da marca:** "Bem-vindo ao Nymbus Pedidos 🎉" (emoji) e os demais com " — Nymbus Pedidos" (travessão como conector), o que a skill `copy-nymbus` proíbe.
- 🟡 `auditoria` não registra ações do super-admin (ver módulo 14).
- 🟢 Logs e trilhas sem PII por construção (lista branca na operacional, convenção documentada na global).

---

