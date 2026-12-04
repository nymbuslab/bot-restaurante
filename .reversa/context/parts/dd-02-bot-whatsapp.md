## Módulo bot-whatsapp

### Tabela `wa_auth` (credenciais Baileys)

| Coluna | Tipo | Regra | Conf. |
|--------|------|-------|-------|
| `slug` | text | tenant; PK composta com `chave` | 🟢 |
| `chave` | text | `creds` ou `<tipo>:<id>` (ex.: `session:...`, `pre-key:...`, `app-state-sync-key:...`) | 🟢 |
| `valor` | jsonb | serializado com `BufferJSON.replacer` | 🟢 |
| `atualizado_em` | timestamptz | `now()` em todo upsert; base da higiene de 90 dias | 🟢 |

### Estado do socket (memória, `multi-bot.js`)

| Campo | Tipo | Significado |
|-------|------|-------------|
| `sock` | WASocket \| null | socket atual |
| `conectando` | boolean | trava de reentrância antes do socket existir |
| `status` | `desligado` \| `iniciando` \| `aguardando_qr` \| `conectado` | |
| `qrDataUrl` | string \| null | PNG data URL 320px |
| `numero` | string \| null | número conectado (de `sock.user.id`) |
| `prontoEm` | epoch ms \| null | quando abriu |
| `fechandoManual` | boolean | encerramento pedido pelo dono |
| `tentativas` | number | reconexões, teto 5 |
| `reconexaoTimer` | Timeout \| null | |

### Sessão de conversa (memória, `sessoes.js`)

| Campo | Tipo | Padrão |
|-------|------|--------|
| `estado` | `INICIO` \| `MENU` \| `ATENDENTE` | `INICIO` |
| `saudou` | boolean | `false` |
| `atualizadoEm` | epoch ms | expira após 30 min |
| `chatId` | string | JID do canal (pode ser `@lid`) |
| `telefone` | string | dígitos do `senderPn` |

Chave: `${slug}:${jid}` (bot real) ou `sim:${slug}` (simulador).

---

