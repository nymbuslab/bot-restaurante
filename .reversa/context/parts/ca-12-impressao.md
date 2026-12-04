## Módulo 12: impressao

**Arquivos:** servidor `src/impressao-fila.js` (105), `pedidos.pendentes`/`marcarImpresso` (`src/pedidos.js:212-245`), rotas `/api/agente/*` e `/downloads/nymbus-impressora.exe` (`src/servidor.js:432-540`), gate `exigeImpressao` (`2970`); impressos puros dual-mode `public/comanda.js` (294: `montarCozinha`, `montarCupom`, `montarComanda`, `montarPreConta`, `montarComprovante`), `public/relatorio-caixa.js`, `public/comprovante-caixa.js`, `public/serial-escpos.js` (39, `montarEscPos`); app desktop Electron `agente-impressora/` (`main/main.js`, `auth.js`, `api.js`, `poller.js`, `print-job.js`, `transporte.js`, `impressora/{rede,serial,usb}`, `config.js`, `ipc.js`, `renderer/`). Migrações `20260626120000_pedido_impresso`, `20260629120000_impressao_fila`, `20260705130000_impressao_claim`, hardening em `20260716120000_rls_hardening_2`. Skill de release: `publicar-agente-impressora`.

**Propósito:** impressão térmica 80 mm automática (Plano Completo) por um agente instalado no Windows do restaurante. O caminho pelo navegador (`window.print`/Web Serial) foi removido na Fase 3.

### 12.1 Dois canais

| Canal | Origem | Quem monta o texto | Tabela |
|-------|--------|--------------------|--------|
| **Delivery** | pedido `origem='web'` do cardápio público | o **agente**, com `Comanda.montarComanda` e a config do tenant (`GET /api/config`, `GET /api/cardapio/link`, recarregadas a cada 5 min) | `pedidos.impresso_em` |
| **Fila genérica** | PDV, mesas, caixa, comanda, reimpressão | o **servidor**, que grava o texto pronto das vias | `impressao_fila` |

Tipos enfileirados vistos no código: `pdv`, `mesa-cozinha`, `mesa-conta`, `mesa-comprovante`, `mesa-comprovante-parcial`, `comanda-pre-conta`, `caixa`, `caixa-comprovante`, `reimpressao`.

### 12.2 Claim e idempotência

- 🟢 **Claim atômico** nos dois canais: `UPDATE … SET reservado_em = now(), reservado_por = <agente> WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED LIMIT 50)`. Dois agentes do mesmo restaurante reservam linhas disjuntas.
- 🟢 A reserva vence em **30 s**: se o agente cair, outro pega. O mesmo agente pode refazer suas próprias reservas.
- 🟢 `AGENTE_ID` é um UUID por sessão do app (novo a cada reinício).
- 🟢 `marcarImpresso` só grava se ainda estava nulo (idempotente).
- 🟢 No agente, um conjunto local guarda o que já saiu no papel e falhou só na confirmação: no ciclo seguinte ele confirma **sem reimprimir**.
- 🟢 Ciclo a cada **3 s**; falha de rede faz backoff exponencial `5 s × 2^(n−1)` até 60 s. `401` com sessão já limpa manda o app de volta ao login.
- 🟢 Delivery pendente = `impresso_em IS NULL AND status <> 'cancelado' AND origem = 'web'`, em ordem de número.

### 12.3 Agente desktop

- 🟢 Login próprio `POST /api/agente/login` (rate limit de login) devolve `refresh` **no corpo** (o app guarda no cofre do sistema); `POST /api/agente/refresh` renova.
- 🟢 Conexão com a impressora: **Rede** (`IP[:porta]`, padrão 9100), **Serial** (COM + baud) ou **USB** (fila do Windows). Config local: conexão, alvo, corte (`parcial` padrão), sem acento, vias do delivery (cozinha/cupom) e cópias (só no delivery).
- 🟢 Todas as vias de um trabalho vão numa **única conexão** (concatenadas em ESC/POS, cada via com init e corte), para a serial não dar "porta ocupada".
- 🟢 Distribuição: `/downloads/nymbus-impressora.exe` faz **proxy** do `.exe` da última release do GitHub (repo `nymbuslab/bot-restaurante`), com cache de 10 min do lookup; `GET /api/agente/versao-publicada` devolve a versão para o painel avisar de agente desatualizado.

### 12.4 Gates

| Rota | Gate |
|------|------|
| `GET /api/agente/pendentes`, `GET /api/agente/fila` | `exigeAuth` + `exigeImpressao` (Plano Completo e acesso liberado) |
| `POST /api/agente/pedidos/:numero/impresso`, `POST /api/agente/fila/:id/impresso` | `exigeAuth` + `pedidos.ver`, **sem** gate de plano de propósito (escrituração idempotente; barrar faria um tenant rebaixado repetir o mesmo trabalho sem fim) |
| `POST /api/pedidos/:id/reimprimir` (via `cozinha` \| `cupom` \| `ambas`) | `exigeImpressao` |
| `POST /api/caixa/movimento/:id/reimprimir` | `temCaixa` + `exigeImpressao` + janela anti-repetição |

### 12.5 Higiene

- 🟢 `impressao_fila.limparAntigos(7)` apaga trabalhos **já impressos** há mais de 7 dias (job em `index.js`). Pendentes nunca são apagados.
- 🟢 `contarPendentesGlobal()` alimenta o diagnóstico do super-admin (fila cheia = agente parado).

### 12.6 Pontos de atenção

- 🟡 **Fila sem janela de tempo.** Pedidos web que nunca foram impressos ficam pendentes para sempre. Um restaurante que passa meses sem agente (ou no Essencial) e depois liga o agente recebe o histórico inteiro, 50 por ciclo. O mesmo vale para trabalhos da fila genérica acumulados com o agente desligado.
- 🟡 **Reserva de 30 s fixa.** Impressora lenta ou trabalho grande que passe disso pode ser reservado por um segundo agente e sair duas vezes.
- 🟡 A rota de confirmação não confere quem reservou: qualquer sessão autenticada do tenant marca qualquer trabalho como impresso.
- 🟢 `impressao_fila` com RLS ligado sem policy e grants revogados (o texto das vias carrega nome e endereço do cliente).

---

