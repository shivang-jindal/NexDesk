# NexDesk

A local-first personal workspace. Projects, tasks, notes, calendar, focus,
sustainability tracking, backups, a developer vault and a plugin system, with
**Rhode**, an AI assistant that can talk to cloud providers, to models running
on your own machine, or to nothing at all.

NexDesk runs as a small Node.js server and serves its interface to your
browser. Everything it stores lives in one SQLite file on your disk, and it
needs no cloud service to work.

## Contents

- [What it does](#what-it-does)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Local AI](#local-ai)
- [Configuration](#configuration)
- [Running with Docker](#running-with-docker)
- [Operator notes](#operator-notes)
- [Data and backups](#data-and-backups)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Writing a plugin](#writing-a-plugin)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [License](#license)

## What it does

**Workspace**
- **Projects and tasks** - a Kanban board with priorities, due dates, tags and
  project grouping.
- **Notes** - tagging, project linking, full-text and semantic search.
- **Calendar** - month view, upcoming events, all-day events, colour coding.
- **Search** - one search across notes, tasks and projects.
- **Sustainability** - carbon and energy logging with 30/90-day trends and an
  inline SVG chart.
- **Focus mode** - Pomodoro sessions with pause/resume/skip, per-phase
  countdowns, ambient noise, streaks and 7-day analytics.
- **Dashboards and command palette** - custom dashboards, saved palette
  commands, macros and chains.

**Intelligence**
- **Rhode** - a chat assistant with persistent sessions and tool calling
  (create tasks, search notes, manage projects, log sustainability, reach the
  vault).
- **Agents** - reusable agent definitions with goals, runs, steps and memory.
- **Workflows** - a node-based engine with real executors for triggers, AI
  actions, logic, data and output. Workflows are edited through a form, not a
  visual node graph.
- **Natural-language query** - ask a question, get generated SQL, saved queries
  and history.
- **Local LLM control** - provider management plus a view of the local model
  server.
- **Marketplace** - install, configure, enable and uninstall plugins from local
  packages.

**Security and data**
- **Accounts** - register and sign in; sessions are issued by the server.
- **Developer vault** - secrets encrypted with AES-256-GCM under a master
  password, unlocked per session, with a literal search across names, types,
  tags and metadata.
- **Backups** - real SQLite snapshots plus JSON and Markdown exports, with
  download, delete, restore, retention pruning and a schedule.
- **Data portability** - full JSON export/import, an AES-256-GCM encrypted
  export, and a guarded workspace reset.

## Requirements

- **Node.js 22.5 or newer.** It uses the built-in `node:sqlite`, so there is no
  native module and no compiler to install.
- A modern browser for the interface.
- Optional: [Ollama](https://ollama.ai) or [LM Studio](https://lmstudio.ai) for
  local models, and the embedding model for semantic search.

## Quick start

```bash
npm install
npm start
```

Open <http://localhost:3456>. The first screen is sign-in; create an account to
begin. The workspace is single-user by design - the account exists to keep the
API from being anonymous, not to separate tenants.

For development with automatic restarts:

```bash
npm run dev
```

To enable semantic search, download the local embedding model once:

```bash
node scripts/download-model.mjs
```

Without it, keyword search still works and the AI features that need
embeddings say so.

## Local AI

1. Install and start Ollama or LM Studio.
2. Pull a model, for example `ollama pull llama3.2:3b`.
3. Open **Settings → AI Providers → Add Provider** and enter:
   - Type: `ollama` or `lmstudio`
   - Base URL: `http://localhost:11434` (Ollama) or `http://localhost:1234` (LM Studio)
   - Model: `llama3.2:3b`, or `auto` for LM Studio
4. Test the connection and set the provider as default.

Cloud providers (OpenAI, Anthropic) and custom OpenAI-compatible endpoints are
added the same way, with an API key.

## Configuration

Settings are stored in the database and edited under **Settings** in the
application: user name, theme, auto-save, notifications, AI providers, plugins,
backup schedule and retention.

Environment variables (all optional):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3456` | HTTP port |
| `NEXDESK_DB_PATH` | `data/nexdesk.db` | SQLite database file |
| `NEXDESK_BACKUP_DIR` | `data/backups` | Where backup files are written |
| `NEXDESK_PLUGINS_DIR` | `plugins/` | Plugin directory |

The interface is English only; there is no language setting.

## Running with Docker

A multi-stage `Dockerfile`, a `docker-compose.yml` (NexDesk plus Ollama) and an
optional `nginx.conf` with TLS are included.

```bash
docker compose up -d --build
```

Then open <http://localhost:3456>. The container exposes port 3456 and stores
state in named volumes:

- `nexdesk-data` - SQLite database and backups (`/app/data`)
- `nexdesk-plugins` - plugins (`/app/plugins`)
- `nexdesk-models` - embedding model files (`/app/models`)
- `ollama-data` - models pulled by Ollama

The image runs as a non-root user and has a health check against
`/api/health`.

For TLS, uncomment the `nginx` service in `docker-compose.yml`, put
`cert.pem`/`key.pem` in `./certs/`, and use `nginx.conf`. It terminates TLS,
rate-limits `/api/` and `/ws`, and proxies the local model server.

## Operator notes

NexDesk is designed for **one trusted user on one machine**. Read this before
putting it on a network:

- **The HTTP API is not a security boundary on its own.** Most endpoints accept
  requests without a session (`optionalAuth`); the interface hides views from
  signed-out users, but the server does not enforce that on every route. Do not
  expose port 3456 to the internet or an untrusted network. Keep it on
  localhost, a private network, or behind the provided nginx TLS proxy with
  your own access controls.
- **API provider keys are stored in SQLite**, not in an OS keychain. Protect
  the data directory with filesystem permissions and, ideally, full-disk
  encryption.
- **Vault secrets** are encrypted with AES-256-GCM under a key derived from
  your master password. The master password itself is held in memory for the
  session and sent in the `X-Master-Password` header over the connection - use
  TLS if the connection is not loopback.
- **No TLS in the application.** Terminate it in nginx or another proxy.
- Back up `data/` before upgrades, and keep the database and backup directory
  out of version control (they already are).

## Data and backups

Everything lives under `data/` by default:

- `data/nexdesk.db` - the SQLite database (WAL mode).
- `data/backups/` - backup files created from the Backups view.

Backups can be created on demand as a SQLite snapshot, JSON or Markdown, and
restored with a merge or replace mode. A schedule and retention policy are
configurable in the same view. Settings → Data Management additionally offers a
whole-workspace JSON export, an encrypted export, import, and a guarded reset
that requires typing `DELETE`.

To move an installation, copy the database (or restore a backup) and the
`plugins/` directory.

## Testing

```bash
npm test
```

The suite runs on the Node.js built-in test runner: 120 tests across 18 suites.
Each test process gets its own database in the OS temp directory, removed
afterwards, so `data/` is never touched. The tests cover the database schema,
backups and restore, data portability and encryption, focus timing, the
marketplace, the command palette, workflow executors, the vault (including
HTTP-level auth), the tool registry, chart maths, the offline app shell, and a
live server smoke test.

## Project layout

```
NexDesk/
├── server/            Express app, database, routes, AI gateway, domain modules
│   ├── index.js       entry point
│   ├── db.js          SQLite database + migrations
│   ├── routes.js      REST API
│   ├── ai-gateway.js  provider abstraction
│   ├── rhode.js       the assistant
│   ├── embeddings.js  local ONNX embeddings (RAG)
│   ├── backup-core.js backups, exports, restore, retention
│   ├── focus-core.js  focus engine
│   ├── workflow-core.js / workflow-executors.js
│   ├── marketplace-core.js
│   ├── vault-core.js
│   └── tools.js       plugin tool registry
├── public/            the browser client (no bundler)
│   ├── index.html     shell, navigation, design tokens
│   ├── app.js         routing, auth gate, command palette wiring
│   ├── api.js         API client
│   ├── state.js       reactive state
│   ├── components/    CommandPalette, Modal, Toast
│   └── views/         one module per screen
├── plugins/
│   ├── core-tools/    built-in workspace tools
│   └── ai-tools/      AI-powered tools
├── models/embedding/  local ONNX model (downloaded, not committed)
├── scripts/           model download, ambient sound generation
├── test/              node:test suites
└── data/              runtime database and backups (created at runtime)
```

## Writing a plugin

Create a folder under `plugins/your-plugin/` with a `manifest.json`:

```json
{
  "name": "your-plugin",
  "version": "1.0.0",
  "description": "What it does",
  "entryPoint": "index.js",
  "enabled": true,
  "config": {}
}
```

and an `index.js` that exports tools:

```js
const tools = [
  {
    name: 'your_tool',
    description: 'Tool description for Rhode',
    schema: { type: 'object', properties: { input: { type: 'string' } }, required: ['input'] },
    handler: async ({ input }) => ({ result: `Processed: ${input}` }),
  },
];

export default { tools };
```

Restart the server: the plugin is discovered, its tools are registered, and
Rhode can call them. Enable, disable and configure plugins from Settings or the
Marketplace.

## Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl/⌘ K` | Open the command palette |
| `Ctrl/⌘ Enter` | Run the query (Natural Language Query) |
| `Ctrl Shift Space` | Voice input (Rhode chat) |
| `Enter` | Send a message (chat) |
| `Shift Enter` | New line (chat) |
| `Esc` | Close a dialog or the palette; clear the search field |
| `↑` `↓` | Move through a list |
| `Tab` / `Shift Tab` | Move between controls |

## Known limitations

- The interface loads Tailwind CSS from its CDN. With no internet on the first
  load the page renders unstyled; afterwards the service worker serves it from
  cache.
- The AI assistant is only as good as the provider you configure. Without one,
  chat reports that no provider is available rather than inventing an answer.
- Semantic search needs the embedding model to be downloaded.
- Workflows are configured with forms; there is no visual node editor.
- Single-user only: there are no teams, roles or per-user data separation.

## Roadmap

- [ ] End-to-end encryption for the vault
- [ ] Mobile-responsive PWA
- [ ] Team workspaces with auth
- [ ] Git integration (commits, PRs, issues)
- [ ] Voice input for Rhode
- [ ] Custom dashboard widgets

## License

MIT. See [LICENSE](LICENSE).

---

**NexDesk** - your workspace, your projects, your AI, in one place.
