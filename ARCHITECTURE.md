# NexDesk Architecture

## Overview

NexDesk is a **local-first personal productivity OS** built as a modular Node.js application with a web frontend. The architecture prioritizes:

1. **Zero required cloud dependencies** — Works fully offline
2. **Extensibility** — Plugin system for tools and modules
3. **AI integration** — Unified gateway supporting cloud + local models
4. **Data ownership** — Local SQLite database, user-controlled keys

## System Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                        Browser (SPA)                            │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌────────────────┐  │
│  │Dashboard │  │ Projects │  │  Rhode   │  │   Settings     │  │
│  │  View    │  │  View    │  │   Chat   │  │   (Providers,  │  │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  │   Plugins)     │  │
│       │             │             │        └───────┬────────┘  │
│       └─────────────┼─────────────┼────────────────┘           │
│                     ▼             ▼                            │
│         ┌─────────────────────────────────┐                    │
│         │      Frontend State + API       │                    │
│         │  (Reactive state, fetch client) │                    │
│         └──────────────┬──────────────────┘                    │
└────────────────────────┼────────────────────────────────────────┘
                         │ HTTP/JSON (REST)
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Express Server (Node.js)                   │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐  │
│  │  Routes    │ │  Tools     │ │   Rhode    │ │  AI Gateway │  │
│  │  (REST)    │ │  Registry  │ │  Assistant │ │  (Providers)│  │
│  └─────┬──────┘ └─────┬──────┘ └─────┬──────┘ └─────┬──────┘  │
│        │              │              │               │          │
│        └──────────────┼──────────────┼───────────────┘          │
│                       ▼              ▼                          │
│              ┌──────────────────────────────┐                  │
│              │   SQLite Database (WAL)      │                  │
│              │  Projects, Tasks, Notes,     │                  │
│              │  Chat, Embeddings, Vault,    │                  │
│              │  Sustainability, Backups     │                  │
│              └──────────────────────────────┘                  │
│                       │                                        │
│                       ▼                                        │
│              ┌──────────────────────────────┐                  │
│              │   Plugin System              │                  │
│              │  plugins/core-tools/         │                  │
│              │  plugins/ai-tools/           │                  │
│              │  plugins/custom/             │                  │
│              └──────────────────────────────┘                  │
└─────────────────────────────────────────────────────────────────┘
                         │
          ┌──────────────┼──────────────┐
          ▼              ▼              ▼
   ┌────────────┐ ┌────────────┐ ┌────────────┐
   │  Ollama    │ │ LM Studio  │ │  OpenAI/   │
   │  (local)   │ │  (local)   │ │  Anthropic │
   └────────────┘ └────────────┘ └────────────┘
```

## Core Components

### 1. Database Layer (`server/db.js`)
- **Node.js built-in `node:sqlite`** — Zero native dependencies
- **WAL mode** — Better concurrency for web workloads
- **Migrations on startup** — Schema versioning via `CREATE TABLE IF NOT EXISTS`
- **Tables**: users, sessions, settings, projects, tasks, notes, calendar_events, ai_providers, chat_sessions, chat_messages, embeddings, plugins, tools, sustainability_log, backups, developer_vault, workflows, workflow_executions - plus module-owned tables created by their own migrations (focus, palette, agents, dashboards)
- **Indexes** on foreign keys and common query patterns

### 2. AI Gateway (`server/ai-gateway.js`)
- **Provider abstraction** — Common interface for OpenAI, Anthropic, Ollama, LM Studio, custom
- **Model listing** — Auto-discover available models from local servers
- **Tool calling support** — Converts to provider-specific formats (OpenAI tools, Anthropic tools, Ollama tools)
- **Fallback handling** — Graceful degradation when providers unavailable

### 3. Local Embeddings (`server/embeddings.js`)
- **ONNX Runtime** — Runs all-MiniLM-L6-v2 (384-dim) locally
- **Tokenizer** — Byte-pair encoding (BPE) ported from tokenizer.json
- **Mean pooling + L2 normalization** — Cosine similarity ready
- **No external API calls** — Fully offline semantic search

### 4. Rhode Assistant (`server/rhode.js`)
- **Session management** — Persistent chat history in SQLite
- **RAG pipeline** — Embed user messages, retrieve relevant context from embeddings table
- **Tool calling loop** — Up to 5 rounds of tool execution per user message
- **Context injection** — System prompt + RAG context + conversation history
- **Provider-agnostic** — Uses AI Gateway for multi-provider support

### 5. Tool Registry (`server/tools.js`)
- **Plugin auto-discovery** — Scans `plugins/` directory for manifest.json
- **DB-backed** — Tools stored in SQLite, loaded on startup
- **Inline handlers** — Plugin tools can export functions directly (stored in memory)
- **Schema validation** — Basic JSON Schema property checking
- **Execution sandbox** — Async execution with context passing

### 6. REST API (`server/routes.js`)

A representative subset - `routes.js` is the source of truth for the full list.

| Endpoint | Description |
|----------|-------------|
| `GET/POST /api/projects` | Project CRUD |
| `GET/POST/PATCH/DELETE /api/tasks` | Task management |
| `GET/POST/PATCH/DELETE /api/notes` | Note management |
| `GET/POST/PATCH/DELETE /api/calendar` | Calendar events |
| `GET/POST /api/ai/providers` | AI provider config |
| `POST /api/chat` | Rhode chat (with tool calling) |
| `GET/POST /api/tools/execute` | Direct tool execution |
| `GET/POST /api/search` | Global semantic + keyword search |
| `GET/POST /api/sustainability` | Carbon/energy logging |
| `PATCH/DELETE /api/sustainability/:date` | Update or delete a daily entry |
| `GET/POST /api/vault` | Developer secrets |
| `GET/POST/DELETE /api/backups` | Real backup files (SQLite/JSON/Markdown) |
| `GET /api/backups/:id/download` | Download a backup file |
| `GET/POST /api/backups/schedule` | Automated backup schedule |
| `POST /api/backups/prune` | Delete backups older than retention |
| `GET /api/data/export` | Full JSON workspace export |
| `POST /api/data/export/encrypted` | AES-256-GCM encrypted export |
| `POST /api/data/import` | Merge/replace import (plain or encrypted) |
| `POST /api/data/clear` | Guarded workspace reset |

### 7. Frontend (`public/`)
- **ES Modules** — No bundler needed, runs in modern browsers
- **Reactive State** (`state.js`) — Pub/sub pattern with computed values
- **Component-based views** — Each view in `views/` renders to container
- **Command Palette** — `⌘K` fuzzy search for commands
- **Modal/Toast system** — Accessible dialogs and notifications
- **Tailwind CSS (CDN)** — Utility-first styling, dark mode support

### 8. Plugin System
```
plugins/
├── core-tools/     # 28 built-in tools (projects, tasks, notes, calendar, search, vault, sustainability, backups, settings)
└── ai-tools/       # 6 AI-powered tools (summarize, explain_code, generate_tasks, analyze_sentiment, translate, review_text)
```
- **Manifest-driven** — `manifest.json` declares metadata
- **Auto-load** — Server scans `plugins/*/manifest.json` on startup
- **Tool registration** — Plugins export `{ tools: [...] }` array
- **Enable/disable** — Per-plugin toggle via Settings or API

## Data Flow: Chat with Rhode

```
User types message
       │
       ▼
Frontend: POST /api/chat { message, providerId?, sessionId? }
       │
       ▼
Server: Rhode.chat(message)
       │
       ├─► Retrieve RAG context (embeddings similarity search)
       │
       ├─► Build messages: [system + RAG] + history + [user]
       │
       ├─► Get available tools from ToolRegistry
       │
       ├─► Call provider.chat(messages, { tools, toolChoice: 'auto' })
       │
       ├─► If tool_calls: execute each via ToolRegistry.execute()
       │       │
       │       └─► Tool handler runs (DB ops, AI calls, etc.)
       │       │
       │       ▼
       │   Return tool results to model (loop up to 5x)
       │
       ▼
Final assistant message → save to chat_messages + embeddings
       │
       ▼
Return { content, sessionId } to frontend
       │
       ▼
Frontend: render streaming response
```

## Security Model

NexDesk is a **single-user, local-first application**, not a multi-tenant
service. The model is deliberately simple, and it depends on the machine being
trusted:

- **Accounts and sessions**: register/sign in, server-issued session IDs,
  scrypt password hashing (`server/crypto.js`), expiring `sessions` rows.
- **The HTTP surface is not the security boundary.** Many API routes use
  `optionalAuth`, so they answer without a session. The interface hides views
  from signed-out users; the server does not enforce that on every route. Bind
  the server to a trusted network only - never expose it to the internet.
- **API provider keys**: stored in SQLite and protected by filesystem
  permissions and disk encryption, not by an OS keychain.
- **Vault**: secrets are encrypted with AES-256-GCM under a key derived from the
  master password. The master password is held in memory for the session and
  sent in the `X-Master-Password` header; unlock state is per login session.
- **Exports**: plain JSON, or AES-256-GCM encrypted with a password you supply.
- **Transport**: the app speaks plain HTTP. Use the included `nginx.conf` (or
  another proxy) for TLS.
- **CORS**: configure for your deployment domain.

## Deployment Considerations

- **Process manager**: PM2, systemd, or Docker
- **Reverse proxy**: Nginx/Caddy for TLS termination
- **Database backup**: Daily SQLite dump via cron + `/api/backups`
- **Model storage**: Persist `models/embedding/` volume
- **Plugin volume**: Mount `plugins/` for custom plugins

## Extending NexDesk

### New Module (e.g., "Contacts")
1. Add tables in `db.js` migrations
2. Create `plugins/contacts/` with tools for CRUD
3. Add view in `public/views/contacts.js`
4. Register route in `routes.js`
5. Add nav item in `index.html`

### New AI Provider
1. Add class in `ai-gateway.js` extending `AIProvider`
2. Register with `registerProvider('type', Class)`
3. Add UI in Settings view

### Custom Rhode Skill
1. Add tool in any plugin (or core-tools)
2. Rhode automatically discovers and can call it
3. Describe clearly in tool schema for best results

---

*Architecture version 1.0 — NexDesk*