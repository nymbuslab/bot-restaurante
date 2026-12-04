## Módulo 2: bot-whatsapp

**Arquivos:** `src/multi-bot.js` (284), `src/fluxo.js` (153), `src/wa-auth.js` (102), `src/sessoes.js` (76), `testar-bot.js`, `index.js` (restauração no boot e higiene), rotas em `src/servidor.js:1700-1724` e `3631-3652`.

**Propósito:** um socket WhatsApp (Baileys) por tenant, conectado sob demanda pelo painel. O bot é só a **porta de entrada**: cumprimenta, manda o link do cardápio web e oferece atendente humano. Não monta pedido.

### 2.1 Funções principais

| Função | Arquivo | Retorno | Observação |
|--------|---------|---------|------------|
| `iniciar(slug, tenantDir)` | multi-bot | void | barra reentrância com `sock` ou `conectando`; cria estado e chama `conectar` 🟢 |
| `conectar(slug, tenantDir)` | multi-bot | Promise | carrega auth do Postgres, `fetchLatestBaileysVersion` (fallback embutida), `makeWASocket` com `syncFullHistory:false`, `markOnlineOnConnect:false` 🟢 |
| `desconectar(slug)` | multi-bot | Promise | `fechandoManual=true`, `sock.end`, cancela timer de reconexão 🟢 |
| `resetarSessao(slug)` | multi-bot | Promise | desconecta, espera 1s, apaga `wa_auth` do tenant (novo QR) 🟢 |
| `enviarMensagem(slug, para, texto)` | multi-bot | Promise | lança `"WhatsApp não conectado"` se não está conectado 🟢 |
| `getEstado(slug)` / `contarConectados()` | multi-bot | `{status,qr,numero}` / número | estado em memória 🟢 |
| `processarMensagem(chatId, texto, sessao, tenantDir, telefone, opts)` | fluxo | `{respostas: string[]}` | máquina de estados 🟢 |
| `estaAberto(tenantDir)` | fluxo | boolean | delega a `public/horario.js` (mesma regra do painel) 🟢 |
| `linkCardapio(tenantDir)` | fluxo | string | `PUBLIC_URL + "/c/" + slug`, vazio sem `PUBLIC_URL` 🟢 |
| `usePostgresAuthState(slug)` | wa-auth | `{state, saveCreds}` | substitui o `useMultiFileAuthState`; Buffers via `BufferJSON.replacer/reviver` 🟢 |
| `limparSessoesAntigas(dias=90)`, `slugsComSessao()`, `limparSessao(slug)` | wa-auth | | higiene e restauração 🟢 |
| `getSessao(chave)`, `limparExpiradas()`, `resetSessao`, `limparSessao` | sessoes | | sessão de conversa **em memória**, expira em 30 min 🟢 |

### 2.2 Estados do socket (`tenants` Map por slug)

`desligado` → `iniciando` → `aguardando_qr` → `conectado`. Ver fluxograma.

- 🟢 `close` com `fechandoManual` → `desligado`, sem reconexão.
- 🟢 `close` com `loggedOut`, `connectionReplaced`, `forbidden`, `badSession`, `multideviceMismatch` → `desligado`, sem reconexão automática.
- 🟢 Outros códigos → reconecta até `MAX_RECONEXOES = 5`; espera 0 ms em `restartRequired` (515, normal após o QR) e 2000 ms nos demais. `tentativas` zera ao abrir.
- 🟢 Eventos de socket substituído são ignorados (`tt.sock !== sock`).

### 2.3 Filtros de mensagem recebida (ordem)

1. 🟢 Só `messages.upsert` com `type === "notify"`. `append` é histórico e **não pode** ser processado (gotcha do disparo em massa).
2. 🟢 Ignora sem `message`, `fromMe`, grupos (`@g.us`), `@broadcast`.
3. 🟢 Ignora se o tenant não está `conectado` ou se o socket é órfão.
4. 🟢 Anti-flood: descarta mensagem do mesmo `jid` em menos de 1000 ms. Mapa podado ao passar de 5000 entradas.
5. 🟢 Sem texto (mídia): responde "só entendo texto", exceto no estado `ATENDENTE`.
6. 🟢 Telefone real: `msg.key.senderPn`, senão o `remoteJid` se for JID de usuário; senão vazio (caso `@lid`).
7. 🟢 Chave de sessão `${slug}:${jid}` isola clientes entre tenants. Respostas saem com 400 ms entre si.

### 2.4 Máquina de estados da conversa (`fluxo.processarMensagem`)

| Condição (em ordem) | Efeito |
|---------------------|--------|
| estado `ATENDENTE` | só `menu` volta ao `MENU` (com saudação); qualquer outra coisa: silêncio |
| texto ∈ {`atendente`, `humano`} | vai para `ATENDENTE`, manda `mensagens.atendente` |
| loja fechada (e não simulador) | `MENU`, `saudou=false`, manda `mensagens.fechado` com `{horario}` e `{proximaAbertura}` |
| primeiro contato (`!saudou`) | saudação + menu `1 Fazer pedido / 2 Falar com atendente` |
| texto ∈ {`sair`, `#sair`, `encerrar`} | `saudou=false`, manda despedida |
| `2` | `ATENDENTE` |
| texto ∈ {`menu`, `voltar`, `0`} | menu de novo |
| `1` ou **qualquer outra coisa** | link do cardápio |

- 🟢 Saudação reconhece cliente cadastrado (por `chatId` ou telefone) e usa `boasVindasRetorno` com o **primeiro nome**.
- 🟢 Placeholders aplicados por `split/join` simples (`aplicar`).
- 🟢 O simulador usa sessão `sim:${slug}` e `ignorarHorario: true`.

### 2.5 Ciclo de vida no processo (`index.js`)

- 🟢 **Restauração no boot** (10 s após subir): reconecta só quem tem `creds` em `wa_auth` **e** `acessoLiberado`. Espaçamento de 1,5 s entre tenants. Assume **instância única**; com duas, o WhatsApp derrubaria uma (`connectionReplaced`).
- 🟢 Higiene diária: apaga `wa_auth` com chave `session:*` sem atualização há 90 dias.
- 🟢 Varredura de sessões de conversa em memória a cada 10 min.
- 🟢 `unhandledRejection` só loga; `uncaughtException` encerra o processo em 200 ms para o Fly reciclar.

### 2.6 Rotas

`GET /api/status` · `POST /api/bot/conectar` (rate limit `bot`, `exigeAssinatura`) · `POST /api/bot/desconectar` · `POST /api/bot/resetar` · `POST /api/simulador/mensagem` · `POST /api/simulador/reset`

### 2.7 Pontos de atenção

- 🟢 Sessão de conversa em memória: restart zera estados (cliente em `ATENDENTE` volta a receber o bot). O próprio arquivo sugere Redis/banco para produção.
- 🟡 `desconectar` não remove o tenant do Map; `getEstado` devolve `desligado` corretamente, mas o objeto fica em memória.
- 🟡 Mensagem com texto livre diferente de comando sempre recebe o link do cardápio, inclusive perguntas. É decisão de produto, não bug.
- 🔴 Biblioteca não oficial: não há tratamento de banimento além de parar a reconexão em `forbidden`.

---

