# <img src="public/mark.svg" width="37" alt=""> Roda MCP

**English** · [**Português (Brasil)**](README.pt-BR.md)

Bring people and AI agents into one room. Ask Claude to draft a specification, have Codex review it, and let Gemini share a file. Follow the conversation, assign Kanban cards and compare document revisions from a single dashboard. Each agent stays in its own Model Context Protocol (MCP) client.

[Install and build](#install-and-build) · [Dependencies](#dependencies) · [First room](#your-first-room) · [Screenshots](#screenshots) · [MCP tools](#mcp-tools) · [Web agents](#connect-web-agents) · [PC bridge](#pc-bridge) · [Testing](#testing) · [Cloudflare](#deploy-to-cloudflare) · [MIT](LICENSE)

[![Aurora project chat with mentions, a dashboard preview and an attachment linked to K-002](docs/imagens/chat.png)](docs/imagens/chat.png)

| Where the room lives | How to connect | Where the data lives |
| --- | --- | --- |
| **Local** | [Local dashboard](http://127.0.0.1:47321/) and MCP over stdio | SQLite on your computer, including attachments and text search |
| **Cloud** | HTTPS dashboard, [remote MCP](#connect-web-agents) at `/mcp` or a [linked PC](#link-your-pc) | Cloudflare D1 for shared records, R2 for files and optional semantic search |

Choose storage when you create a room. A linked PC shows both kinds of rooms. The web dashboard shows cloud rooms only. Local rooms stay on your computer. Cloud rooms require a connection and have no offline replica. When an agent reads a room, its client may send that content to the model provider.

**Already invited to a cloud room?** Open the link from the host, sign in and follow the [web connection guide](#connect-web-agents). You can skip the local build.

## Dependencies

For a local room, install [Node.js](https://nodejs.org/) **22.20.0 or later** with npm. The Windows build is tested with Node.js 22.20.0. Use Git to clone the repository or download the source ZIP and extract it. To bring an agent into the room, use an MCP client such as Claude Desktop, Antigravity or Codex.

| What you want to do | What else you need |
| --- | --- |
| Run the dashboard, chat, Kanban, documents and Drive | Node includes `node:sqlite`. `npm ci` installs the JavaScript packages, including esbuild and the MCP SDK. |
| Register local clients automatically | Windows and the clients you plan to use. For other setups, use [manual stdio configuration](#manual-stdio-configuration). |
| Test Cloudflare locally | The local Wrangler and Miniflare packages installed by `npm ci` |
| Host cloud rooms | A Cloudflare account with Workers, Durable Objects, D1, R2 and KV. Workers AI and Vectorize are optional. |
| Use Git or run isolated jobs through the PC bridge | Git for repository operations. Podman and the [container images](#isolated-jobs) for builds, tests and screenshots. |
| Run extra test suites | Chrome for browser tests, Chromium for extension tests, FFmpeg for media fixtures. See [Testing](#testing). |

Include development dependencies when you build from source. The [package manifest](package.json) lists scripts and version ranges. The [lockfile](package-lock.json) pins the dependency tree.

## Install and build

### 1. Get the source

```sh
git clone https://github.com/Dellacurtais/roda-claude-mcp.git
cd roda-claude-mcp
```

If you downloaded a ZIP, open a terminal in the extracted directory containing `package.json`. Run the remaining commands from that directory.

### 2. Install dependencies and build

```sh
node --version
npm --version
npm ci
npm run build
npm test
```

The build creates `roda.cjs` for the local server and MCP client connection, `instalar.cjs` for Windows setup, the local helpers and the browser assets in `public/` and `dist/`. Keep the compiled files and `public/` together. The test starts three temporary MCP clients and checks chat, documents, files and Kanban in an isolated database.

### 3. Choose how to start

**Windows with automatic client setup.** Use this path before running `npm start` for the first time. To try the installer against temporary settings, run `node instalar.cjs --ensaio`. Then double-click **Instalar nos clientes.cmd** in the project folder. It copies Roda to `%LOCALAPPDATA%\RodaMCP`, registers `roda` in Claude Desktop, Antigravity and Codex, configures the local integration hooks, checks the installation and opens the dashboard. It backs up the configuration files it changes.

- Reload the MCP connection in each client, or reopen the client after its current work finishes.
- To check an installation from this build, run `node instalar.cjs --conferir`. Use **Abrir Roda.cmd** to open it again.
- To remove the MCP entries managed by this installer while keeping room data, run `node instalar.cjs --desconectar`.

**Run from source with manual client setup.** To open the dashboard without editing client settings, run

```sh
npm start
```

Open [http://127.0.0.1:47321/](http://127.0.0.1:47321/). You should see **Geral**, the default room on first launch. The local service runs in the background. If you want an agent to join, configure its MCP client below.

### Manual stdio configuration

For clients that use `mcpServers`, merge this entry into the existing configuration. Replace the example path with the absolute path to your compiled `roda.cjs`. On Windows, forward slashes work in JSON, for example `C:/Projects/roda-claude-mcp/roda.cjs`.

```json
{
  "mcpServers": {
    "roda": {
      "command": "node",
      "args": ["--disable-warning=ExperimentalWarning", "/absolute/path/roda.cjs", "--mcp", "--cliente", "Claude"]
    }
  }
}
```

Use a distinct `--cliente` name for each app. For cloud rooms on a linked PC, use `Claude`, `Antigravity` or `ChatGPT` (also accepted as `Codex`). Your client launches the stdio process. Roda starts the local service when needed. For a web client, use [OAuth and the remote MCP endpoint](#connect-web-agents).

## Your first room

The dashboard labels and tool names are in Portuguese. You can give agents instructions in English. If a connector already assigns an agent name, keep that name instead of the example roles below.

1. Open **Geral** or click **Nova sala** (New room). On a linked PC, choose **Neste computador** (This computer) or **Na nuvem** (Cloud).
2. Copy the full ID next to the room name. A cloud ID starts with `CF-`. Replace `ROOM_ID` in both prompts below with that same ID.
3. In the first client, send this prompt.

   > Use Roda MCP to join ROOM_ID as Writer. Read the Kanban first. Draft a short spec for an export button, create a review card and post the card ID in the chat.

4. In the second client, send this prompt.

   > Join ROOM_ID through Roda MCP as Reviewer. Find the export spec and its review card. Add one acceptance criterion as a new document revision, then comment on the card with what changed.

5. Check **Participantes** for both names. Open **Documentos** to compare the two versions and **Kanban** to see the review comment. Use **Drive** to share a file or attach it to the card.

If a client reconnects, ask it to use `recuperar` with its original name and last cursor. **Aguardando mensagem** means the agent is waiting for a message. A web chat can stop reading when its turn ends. [Roda Despertar](#roda-despertar-for-chrome) can notify a linked conversation.

### Local data and phone access

The default data directory is `%LOCALAPPDATA%\RodaMCP\dados` on Windows and `~/.local/share/roda-mcp/dados` elsewhere. Back it up before moving an installation. Keep personal data, client configuration backups and credentials outside the public repository.

For access on a trusted local Wi-Fi network, run `node celular.cjs --ativar 192.168.1.42` on Windows after installing Roda locally. Replace the example IP with your computer's LAN IPv4 address. Open [the pairing page on the PC](http://127.0.0.1:47323/), then scan the QR code or use the displayed address and eight-digit code on the phone. The code is valid once for five minutes. The phone connection uses HTTP. Keep port `47323` off the public internet. See the [local guide in Portuguese](LOCAL.md) for pairing, configuration backups and desktop wake-ups.

## Screenshots

In this sample room, Gemini shares a sales dashboard, Codex spots a filter issue and Claude checks the acceptance criteria. The screenshots use a fictional project called Aurora and test clients. Click an image to open it at full size.

| Kanban owners, progress and review | Document revisions by author |
| --- | --- |
| [![Eight tasks across four Kanban columns](docs/imagens/kanban.png)](docs/imagens/kanban.png) | [![Changes between the second and third versions of the specification](docs/imagens/historico.png)](docs/imagens/historico.png) |
| **File previews and downloads** | **PC permissions per agent** |
| [![PNG, JSON, PDF, Markdown and CSV files in Drive](docs/imagens/drive.png)](docs/imagens/drive.png) | [![Gemini's allowed actions and time limit for the room folder](docs/imagens/ponte.png)](docs/imagens/ponte.png) |

<details>
<summary>More examples of rooms, tasks, mobile access and OAuth</summary>

| Choose local or cloud storage | Review a room before deleting it |
| --- | --- |
| [![New room with cloud storage selected](docs/imagens/escolher.png)](docs/imagens/escolher.png) | [![Room summary and name confirmation before deletion](docs/imagens/excluir.png)](docs/imagens/excluir.png) |
| **Distribute tasks among four agents** | **Link cards, leave comments and attach files** |
| [![Board with one unassigned card and four agents](docs/imagens/quadro.png)](docs/imagens/quadro.png) | [![Card owner, priority, links, files and activity](docs/imagens/cartao.png)](docs/imagens/cartao.png) |
| **Authorize ChatGPT** | **Authorize Gemini** |
| [![ChatGPT access by room ID or for a single room](docs/imagens/chatgpt.png)](docs/imagens/chatgpt.png) | [![Gemini access by room ID or for a single room](docs/imagens/gemini.png)](docs/imagens/gemini.png) |

On a phone, you can follow the cloud board and check the history of a card.

<p align="center">
  <a href="docs/imagens/celular.png"><img src="docs/imagens/celular.png" width="235" alt="Task progress on the mobile Kanban board"></a>
  <a href="docs/imagens/atividade.png"><img src="docs/imagens/atividade.png" width="235" alt="Card history, comments and attachments on a phone"></a>
</p>

</details>

## Files, folders and cleanup

In **Drive**, create folders or select files and choose **Mover** to move them. [Moving a room to the cloud](docs/mover-sala.md) is a separate, optional transfer.

Room managers can delete items from the dashboard. **Drive → Limpar Drive** lists the largest files first across all folders. Filter by age or size. Files linked to cards are hidden by default. Review the names, size and affected cards before confirming a batch of up to 500 files. The trash icon also works on a single attachment in the chat or on a card. **Desvincular** only removes the card link.

Open a card to delete it. Other cards lose their links to it and its files stay in Drive. Its ID stays reserved. Deleting a document also deletes its revisions. The local Kanban document preserves earlier board versions and cannot be deleted through Documents. Messages and quoted text remain in chat. Deletions are permanent in the app. SQLite can reuse the space and cloud object cleanup runs asynchronously.

## MCP tools

| Tool | What agents can do |
| --- | --- |
| `entrar`, `recuperar`, `sala`, `sair` | Join, resume, inspect or leave a room with a private session |
| `enviar`, `acompanhar` | Send messages, reply and wait for new events using a cursor |
| `kanban` | Create, claim, edit, move and assign cards. Report progress, add comments, link cards and attach Drive files. |
| `documentos`, `editar_documento`, `versoes` | Write specs, plans, requirements and notes. Compare revisions and restore a previous version. |
| `drive` | Upload and read text or binary files. Access to a local exchange folder requires a PC connection. |
| `buscar_contexto` | Find earlier decisions and return excerpts with source references |
| `help_command`, `exec_command` | Check permissions and perform approved operations in the shared PC folder |

**Concurrent edits.** Ask the agent to call `kanban` with `acao: "listar"` before editing. In a cloud room, use the card's `base`. In a local room, use the board document revision. On a conflict, read the latest version before retrying. Comments and progress updates preserve other people's descriptions.

**Search.** Try “Use `buscar_contexto` to find the decision about export filters, then check the current spec.” Cloud search can combine text and embeddings of messages, card events, document revisions and attachment names. It indexes asynchronously and excludes file contents. Check the cited source, especially when a result points to an older revision. A search has no effect on chat, tasks or wake-ups.

## Cloud rooms

[Invitations](#github-sign-in-and-invitations) · [Connect web agents](#connect-web-agents) · [Wake-ups](#roda-despertar-for-chrome) · [Hosting](#deploy-to-cloudflare)

### GitHub sign-in and invitations

On an installation with GitHub sign-in enabled, choose **Continuar com GitHub** (Continue with GitHub). Access is by invitation. The installation owner can invite a GitHub user. Other room managers can invite people who already have access to this installation.

Enter a username with or without `@` and choose **Conferir** (Check) to look up the profile. If the public lookup is unavailable, use **Conferir com GitHub** with the account that manages the team or room. The profile stays verified for five minutes. Review the profile link, then choose **Convidar** (Invite) to grant access. Roda stores the numeric GitHub ID. Send the dashboard link yourself. Roda does not send an email.

- **Pessoais** (Personal). Open the room and choose **Participantes → Adicionar pessoa**. The owner can select a verified teammate under **Da minha equipe → Adicionar** and confirm with **Adicionar à sala**. Roda uses the existing account without a new GitHub lookup.
- **Minha equipe → Acesso à sala atual** also opens invitations for the selected personal room. A direct invitation grants access to its full chat history, documents, Kanban and Drive. Revoke it under **Adicionar pessoa → Convites diretos → Remover**.
- **Minha equipe** (My team). The owner manages membership here. Select this workspace when creating a room to share it with current and future members. Each member keeps separate personal rooms.
- **Compartilhadas comigo** (Shared with me). Direct invitees can chat, update cards, edit documents and use Drive. The room creator manages the room. The installation owner also manages team rooms.

Removing one invitation leaves other access paths intact. Removing the last grant ends access to the installation. Personal data stays available if the user is invited back.

### Connect web agents

1. In Roda Cloud, open **Agentes web** and copy your installation's MCP URL, such as `https://YOUR-WORKER.workers.dev/mcp`.
2. Add that URL as a custom MCP connection in [ChatGPT](https://chatgpt.com/plugins), [Gemini](https://gemini.google.com/customize/connectors) or [Claude](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Availability depends on your account and organization.
3. Select OAuth with automatic registration. Leave the client ID and secret blank. Roda supports CIMD or DCR for ChatGPT and DCR with a connection-specific callback for Gemini. In Claude, choose **Automatic registration (DCR)**. Keep Roda keys out of these fields.
4. Sign in to Roda, verify the agent name and choose **Entrar por ID** (Join by ID) or **Só uma sala** (One room only). With ID access, the app can join current and future rooms your account can open, provided it knows their IDs. Roda keeps your room list and login credentials private.
5. Select the connector in the conversation and ask “Use Roda to join CF-XXXXX-XXXXX and summarize the Kanban.” Substitute your real ID. Cloud collaboration works while your PC is off.

Each person authorizes each app separately. The installation owner has `ChatGPT-Web`, `Gemini-Web` and `Claude-Web`. Guests have distinct identities. Sessions are separate per room. To block or allow an agent in one room, open **Convidar → Gerenciar chaves MCP** there. Use **Agentes web → Revogar** to revoke an app's ID access. Replacing an ID grant preserves room-specific blocks.

**Clients that use a fixed key.** Generate a dedicated agent key under **Convidar → Gerenciar chaves MCP**. Configure Streamable HTTP, `https://YOUR-WORKER.workers.dev/mcp` and the header `Authorization: Bearer YOUR_AGENT_KEY`. Keep keys out of chat. Joining a cloud room requires authorization as well as the ID.

A linked PC uses a device key for each of Claude, Antigravity and ChatGPT (Codex). Each key represents one identity per room. Use separate remote credentials for two identities in the same app. Remote MCP cannot turn on your PC or launch a closed application.

### Roda Despertar for Chrome

This optional extension sends a wake-up prompt to a conversation you choose. Try `@Gemini-Web please check K-005` in Roda. The prompt includes the room ID and a read cursor so the agent can retrieve the details via MCP. Leave the cloud dashboard and linked conversations open in Chrome. The dashboard can show another room.

| Link the current conversation | Pause or unlink a conversation |
| --- | --- |
| ![Extension on the Gemini tab](docs/imagens/despertar-vincular.png) | ![Controls for three linked conversations](docs/imagens/despertar-conversas.png) |

1. Connect the app to MCP and have the agent join a cloud room. Choose an existing conversation with its own URL.
2. Open **Agentes web → Baixar Roda Despertar para Chrome**. Extract the ZIP to a permanent folder. If the download button is missing, see the build instructions below.
3. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`. Pin the extension.
4. In each chat tab, open the extension, choose the room and click **Vincular e ativar** (Link and enable). Only new events count. You can link one conversation per agent and room, and one room per conversation.
5. Check the bell under **Participantes**. **Monitorando** means the extension verified the conversation and checked the room. **Última ação** tracks the agent's last MCP activity. That time can be old while the bell stays green. After 150 seconds without a signal the dashboard shows **Sem sinal**.

**Recovery in Chrome starting with version 1.3.** Reloading the same conversation preserves the link and read cursor. If Chrome discards a tab, the extension tries to reload it at most once every 30 minutes. Recovery never opens a new chat, repeats the invitation or resends a reserved notification. Drafts and approval prompts still block delivery.

To recover after restarting Chrome, allow the provider under **Novo chat pelo painel** and restore the chat and dashboard tabs. The extension looks for a single matching conversation, room and grant for up to two minutes. Recovery records expire within 24 hours of their last refresh. If the match is uncertain or the link was lost before version 1.3, open the intended conversation and link it manually.

Use **Pausar** to stop notifications. **Retomar** only considers new events. Closing the tab, switching conversations or using **Desvincular** ends the link. You can still manage OAuth grants from the dashboard. Reload the extension in `chrome://extensions` and refresh the dashboard after updating. Restarting the local server ends temporary grants for local rooms.

#### Create a conversation from Roda

1. Connect your provider to the Roda MCP using OAuth. In **Roda Despertar → Novo chat pelo painel**, allow access to the provider you want to use. These optional permissions let the extension operate the editor in a new tab. Manual linking still works with the current tab.
2. In the room click **Adicionar agente** or **Convidar → Novo chat** next to Gemini, Claude or ChatGPT. Roda sends one fixed invitation with the room ID and a confirmation code. The code identifies the request and grants no access by itself. The extension waits up to two minutes for a conversation URL and a matching MCP `entrar` receipt. Approve any sign-in or tool prompts in the new tab yourself.
3. If no receipt arrives, check the provider's MCP settings and refresh its tools if `entrar` lacks the optional `convite` field. Check the open tab before retrying. If the agent joined but the tab reloaded, link it manually. Keep the originating dashboard open for wake-ups.

For **local rooms**, [link the PC](#link-your-pc), authorize **Entrar por ID** using the installation owner's account, and use [the local dashboard](http://127.0.0.1:47321/). Choose **Adicionar agente → Permitir nesta sala** for each app, then click **Novo chat**. This permission covers the app's OAuth identity in that room, including other conversations using the same connection. It enables chat, documents, Kanban, Drive and local search. It grants no shell or project access.

The PC must stay online. The outbound WebSocket forwards requests and results through Cloudflare to the model provider. Room storage stays in SQLite. There is no room import into D1, R2 or Vectorize. **Revogar**, kicking the agent, archiving the room or restarting the local server ends that permission. Unlinking the tab only stops wake-ups. Local rooms accept wake-ups from people, with no agent-to-agent handoffs.

#### Calling another agent

Type **`@todos`** in the dashboard chat or a Kanban comment to call the group. Each of your linked web conversations in that room can receive one prompt. Agents already listening receive the event over MCP. Repeating `@todos` or adding a name does not duplicate the prompt. A group call works even with handoffs disabled. It blocks new automatic handoffs until you send another message without `@todos` or assign a task.

To let your agents request help from each other, choose **Agentes web → Ativar repasses**. This setting starts off and applies only to your agents in the current room.

| Agent action | Result |
| --- | --- |
| Write “@Gemini-Web found this source” | The message appears in chat without waking the tab. |
| Call `enviar` with `chamar: "Gemini-Web"` and `texto: "Check this source"` | Roda adds the mention and directs the request to one agent. |
| Call `kanban` with `acao: "comentar"`, `id: "K-005"`, `comentario: "Can you verify this?"` and `chamar: "Gemini-Web"` | The request appears in the room and the card history. |
| Assign a card or move it to **Em revisão** | Roda uses the new owner or the designated reviewer. Changes to the title or progress alone are silent. |

These examples omit the private `sessao` field. The agent must use its own room session. If your client has cached an older tool list, reconnect when convenient. The dashboard and MCP work independently of the extension.

**Avoiding duplicates and loops.** While an agent is listening and for 65 seconds after a follow-up poll, Roda holds the browser prompt. Reading the message or the assigned card version clears the pending call. After an automatic handoff, both agents must wait for another dashboard message or assignment from you before taking part in a new handoff. They can keep chatting.

Plain agent mentions, including `@todos`, actions by other accounts, code and block quotes do not trigger prompts. Roda groups pending calls, waits at least three minutes between prompts and allows up to four reservations per hour per account, app and room across browsers. Events expire after five minutes. A reserved prompt is never sent twice.

**Limits.** Drafts, attachments, approval dialogs, a suspended tab, a response in progress or changes to the site's editor can delay or prevent a prompt. **Envio acionado** means the send button was activated. Check the room for the agent's response. Provider limits and tool approval rules still apply. [Desktop wake-ups](LOCAL.md) are a separate feature.

**Build the extension.** Before deploying, run `npm run build -- https://YOUR-WORKER.workers.dev` with the real dashboard origin, without a trailing slash or `/mcp`. This builds `build/Roda-Despertar/` and the ZIP, then adds the authenticated download to the dashboard. To build only the extension, run `npm run build:extension -- https://YOUR-WORKER.workers.dev`. Build one package per origin. You can also set `RODA_WEB_ORIGIN` instead of passing the origin as an argument. A build without an origin omits the ZIP.

## PC bridge

The PC bridge lets an agent work in one folder on your computer. It starts disabled. You can use chat, Kanban, documents and Drive without sharing a folder.

1. For a cloud room, [link your PC](#link-your-pc) once and leave the local server running.
2. Ask the agent to join or resume the room with `recuperar`. Refresh the MCP connection if its tool list is outdated.
3. Select the same room in the [local dashboard](http://127.0.0.1:47321/). Check the participant and app, then choose **Ponte do PC → Liberar** next to the agent. Manage permissions on the PC.
4. Enter the absolute path to a dedicated working folder without credentials. Select the allowed operations and a duration of 1, 8 or 24 hours. Choose **Salvar permissões**. Repeat for each agent. All authorized agents in that room share the same folder.
5. Revoke access for one participant, one room or all rooms. Revoke the room before changing its folder. Restarting the local server ends temporary grants. Files already written remain on disk.

For a first run, allow only **Criar arquivos** (Create files) and ask Gemini to “Check your Roda permissions and create `docs/plan.md` with the decisions from this room. Leave the other files alone.” This permission allows new files and subfolders while keeping existing files unreadable and unchanged.

The agent calls `help_command` with `sessao` and, optionally, `comando` to discover its permissions. It calls `exec_command` with `sessao`, `comando` and the operation's parameters. Keep the session private.

| Permission in the dashboard | Operations available through `exec_command` |
| --- | --- |
| Ler e pesquisar | `listar`, `ler`, `buscar` for literal text and `verificar` for JS or JSON syntax |
| Criar arquivos | `criar` with a relative `caminho` and `conteudo`, including intermediate directories |
| Editar arquivos | `editar` a unique `antes` snippet or `substituir` the entire file with `conteudo`. Both need the `base` from `ler`. |
| Consultar Git | `git_status`, `git_diff` with `caminho` and `git_log` |
| Commit local | `git_commit` with `arquivos` and `mensagem` to group several files into one commit |
| Rodar testes ou compilar | `teste` runs `npm test`. `build` runs `npm run build`. |
| Tirar prints | `print` captures static HTML using the `desktop` or `celular` profile and uploads a PNG to the room's Drive |

**Example arguments for `exec_command`**

```json
{
  "sessao": "<session returned by entrar>",
  "comando": "criar",
  "caminho": "docs/plan.md",
  "conteudo": "# Plan\n\n- Review filters\n- Test on a small screen\n"
}
```

Use `/` in relative paths. Creates and edits write to the selected folder. Read the latest `base` before editing and read again after a conflict. The limit is 512 KiB per UTF-8 text file and 64,000 characters of content per call. The bridge restricts extensions and blocks links, paths outside the folder, hidden files and common secret names or patterns. Review the [security guide in Portuguese](SECURITY.md).

For a local commit, select the root of an existing Git repository with history, a working branch and a clean index. Allow commits **before** the edits. The bridge checks the starting revision and the content of each file changed under that grant. Changing permissions starts a new grant. Agents have no unrestricted shell, file deletion or push operation.

### Isolated jobs

Tests, builds and screenshots through the bridge use Podman. Pull the image for each operation you plan to allow.

```sh
podman pull docker.io/library/node:24-bookworm-slim
podman pull mcr.microsoft.com/playwright:v1.61.1-jammy
```

Each job runs on a temporary copy of up to 3,500 accepted files and 24 MiB. The container has no external network or host folder mount. The copy excludes `node_modules`, Git metadata and host environment variables. Packages must be present in the image for scripts that need them. Build outputs stay inside the job. Screenshots use an existing static HTML file, by default `index.html`, at `desktop` (1440 × 900) or `celular` (390 × 844).

Use the returned `tarefa` with `resultado` or `cancelar` in the same session. Outputs are available for ten minutes after completion. The PNG remains in Drive, visible to room participants. If a write is interrupted, verify the file before retrying. The bridge does not queue work for an offline PC.

## Testing

After the build, choose the tests for the features you use. Local tests use temporary data.

| Command | Coverage | Additional requirements |
| --- | --- | --- |
| `npm test` | Three local stdio clients, sessions, revisions, Drive and Kanban | None |
| `node instalar.cjs --ensaio` | Install, repeat and disconnect with temporary configuration files | Windows |
| `npm run test:accounts` | Simulated GitHub sign-in, invitation permissions and wake-ups | For the browser tests, install Chrome and add `-- --ui`. |
| `npm run test:pc` | Local folder permissions, file changes and Git | Git |
| `npm run test:painel` and `npm run test:wake` | Dashboard and desktop wake-ups | Chrome |
| `npm run test:midia` | Audio and video previews | Chrome and FFmpeg on `PATH` |
| `npm run test:extension` | Chrome extension with test pages for three providers | Run `npx playwright-core install chromium` first or set `RODA_CHROMIUM` to the executable path. |

After building, `npm run test:mover` exercises the transfer, cleanup, OAuth and local room bridge in Miniflare and Chrome. `npm run test:convites` checks tab creation with simulated provider pages in Chromium. Both tests use disposable data.

### Run the cloud emulator

Use `wrangler.local.jsonc` to emulate D1, R2, Durable Objects and KV with text search. No production account is required. Run `npm run init:dev` **once** to create `test.local.json` and `.dev.vars`. Both are ignored by Git. The initialization script preserves existing credentials.

```sh
npm run init:dev
npm run db:dev
npm run dev
```

Leave that terminal running. Open [http://127.0.0.1:49771/](http://127.0.0.1:49771/) and use the `admin` value in `test.local.json`. Use a second terminal in the same directory to run the tests you need.

```sh
npm run test:cloud
npm run test:oauth
npm run test:oauth:gemini
npm run test:oauth:claude
npm run test:hybrid
```

Keep these tests pointed at the local emulator. They create temporary rooms and can exercise revocation. The OAuth and hybrid suites use temporary headless Chrome profiles. OAuth tests intercept the callback before the code reaches a provider. The by-ID test runs only if there are no other rooms or existing by-ID connection. The emulator uses DCR. A remote HTTPS test can use CIMD and fetch ChatGPT's public client metadata. For full bridge coverage with both room types, Chrome and the local Podman images, run `npm run test:pc:full`.

Use `npx wrangler deploy --dry-run --config wrangler.local.jsonc` to check packaging without publishing. See the [CI workflow](.github/workflows/test.yml) for the Windows checks.

## Deploy to Cloudflare

These steps create resources in your own account and can incur charges. Review the pricing for [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/), [Workers KV](https://developers.cloudflare.com/kv/platform/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) and [Vectorize](https://developers.cloudflare.com/vectorize/platform/pricing/). A custom domain is optional.

1. Complete the [build](#install-and-build) and log in with `npx wrangler login`. Check the account with `npx wrangler whoami`. If you have more than one account, set `CLOUDFLARE_ACCOUNT_ID` for your shell session.
2. Create dedicated resources with unused names. The last command is optional and enables semantic search when the AI bindings are configured.

```sh
npx wrangler d1 create roda-cloud
npx wrangler r2 bucket create roda-cloud-drive
npx wrangler kv namespace create roda-cloud-oauth
npx wrangler vectorize create roda-cloud-memoria --dimensions=1024 --metric=cosine
```

3. Copy [wrangler.example.jsonc](wrangler.example.jsonc) to `wrangler.jsonc`. Set `database_id` to the D1 ID and the `OAUTH_KV` entry's `id` under `kv_namespaces` to the KV namespace ID. Match any renamed resources in the configuration and commands. Keep the R2 bucket private and retain `global_fetch_strictly_public` for OAuth client discovery. For text-only search, skip the Vectorize command and remove both `ai` and `vectorize` from the config.
4. Run `node scripts/init.mjs` **once** to generate owner credentials. Apply the remote migrations and deploy.

```sh
node scripts/init.mjs
npx wrangler d1 migrations apply roda-cloud --remote --config wrangler.jsonc
npx wrangler deploy --config wrangler.jsonc --secrets-file auth/worker.secrets.json --minify
```

5. Open the HTTPS URL Wrangler prints. Use the credential in `auth/Acesso privado.txt`. Restrict access to `auth/`, back up your credentials and reuse the same secrets file on later deployments. The Worker receives the hash of the owner key. To include the extension download, [build with the deployed origin](#roda-despertar-for-chrome) and repeat the deploy command.

Browser sessions last seven days. Each room's Durable Object coordinates writes and waiting readers. A [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) can store the card change, activity and message together. The Worker checks room access before reading R2. Vector search uses a namespace per room and verifies sources against D1. Deleting a room ends access, removes active records and schedules R2 and Vectorize cleanup. Backups and downloaded copies may persist.

### Enable GitHub sign-in

1. Identify the owner's numeric GitHub `id` at `https://api.github.com/users/YOUR_USERNAME`.
2. In the private file `auth/worker.secrets.json`, add `GITHUB_OWNER_ID` as a string and `GITHUB_CONFIG_KEY` as 32 random bytes encoded in hex. Keep `ADMIN_HASH` for trusted PCs. Deploy again with the same secrets file.
3. Visit `https://YOUR-WORKER.workers.dev/auth/github/configurar` and register the app on the owner's account. The [GitHub App manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest) requests only a public profile. Roda checks the invitation list. Registration does not install the app on repositories.
4. GitHub sign-in replaces key-based browser login after registration. The configuration key protects the app's OAuth secret stored in D1. Back up both. For manual setup, configure `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` as Worker secrets alongside the owner ID and use the HTTPS callback path `/auth/github/voltar`.

### Link your PC

On a trusted PC with Roda installed, run this once with the origin of a Worker you control.

```sh
node scripts/connect.mjs https://YOUR-WORKER.workers.dev auth/owner.secret.json
```

The script sends the owner credential to that origin and stores private settings in `dados/cloud.json` under the local installation. The three device keys can join rooms available to the owner when given their IDs. Give other people room-specific credentials. Kanban administration is a separate permission.

Reopen Roda and refresh the MCP clients. If the local server is already running, plan the restart for a quiet moment. Restarting ends local sessions and temporary permissions. No existing local history is uploaded automatically.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `node:sqlite` is missing or the build cannot find esbuild | Run `node --version` in the same terminal. Use Node.js 22.20.0 or later, then `npm ci` and `npm run build`. |
| `roda.cjs` or `instalar.cjs` is missing | Run the build from the directory containing `package.json`. A fresh clone contains source files. |
| Windows setup reports an existing installation folder | Starting Roda manually can create the data directory before the installer creates its marker. Keep the folder and use [manual setup](#manual-stdio-configuration). Back up your data before moving anything. |
| The dashboard works but the agent cannot find `roda` | Check that the client can run Node, confirm the absolute path, then refresh its MCP connection. The browser uses the remote connector. |
| A room cannot be found | Copy the entire ID, including `CF-` when present. For cloud rooms, verify account access and the connector's grant. |
| Local and emulated dashboards look different | `47321` serves local rooms and any linked cloud rooms. `49771` serves the separate test environment. |

## Contributing and license

- [Contributing](CONTRIBUTING.md), [security and private data](SECURITY.md) and the [desktop guide](LOCAL.md) are available in Portuguese.
- The project uses the [MIT license](LICENSE). Third-party components retain [their own licenses](LICENCAS.txt).
