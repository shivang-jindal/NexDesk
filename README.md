# NexDesk — Your AI-Powered Personal Operating System

A local-first, modular office workstation that combines development tools, academic planning, content creation, security, knowledge management, sustainability tracking, and backup management — all powered by **Rhode**, a central AI assistant that works with cloud providers (OpenAI, Anthropic), local models (Ollama, LM Studio), or fully offline.

## ✨ Features

### Core Workstation
- **Projects & Tasks** — Kanban board, priorities, due dates, tags, project grouping
- **Notes** — Rich text, tagging, project linking, full-text + semantic search
- **Calendar** — Monthly view, upcoming events list, all-day events, color coding
- **Search** — Global semantic + keyword search across notes, tasks, projects
- **Sustainability** — Carbon footprint & energy logging with 30/90-day trends
- **Developer Vault** — Encrypted storage for SSH keys, API tokens, certificates, passwords
- **Backups** — SQLite dumps, JSON exports, Markdown exports, automated scheduling

### AI Assistant (Rhode)
- **Multi-provider** — OpenAI, Anthropic, Ollama (local), LM Studio (local), custom endpoints
- **Tool calling** — Rhode can create tasks, search notes, manage projects, log sustainability, access vault
- **RAG (Retrieval-Augmented Generation)** — Local ONNX embeddings (all-MiniLM-L6-v2) for offline semantic search
- **Chat history** — Persistent sessions with full context
- **Plugin tools** — Summarize, explain code, generate tasks, analyze sentiment, translate, review writing

### Architecture
- **Local-first** — Works completely offline; no required cloud services
- **Plugin system** — Extensible tool registry with auto-discovery
- **Secure** — User-controlled API keys, local SQLite database (WAL mode)
- **Modular** — Add new modules without touching core

## 🚀 Quick Start

```bash
# Clone and install
cd NexDesk
npm install

# (Optional) Download local embedding model for offline RAG
node scripts/download-model.mjs

# Start the server
npm start

# Open http://localhost:3456
```

### For Local AI (Ollama / LM Studio)
1. Install [Ollama](https://ollama.ai) or [LM Studio](https://lmstudio.ai)
2. Pull a model: `ollama pull llama3.2:3b`
3. In NexDesk Settings → AI Providers, add provider with:
   - Type: `ollama` or `lmstudio`
   - Base URL: `http://localhost:11434` (Ollama) or `http://localhost:1234` (LM Studio)
   - Model: `llama3.2:3b` (or `auto` for LM Studio)
4. Test connection and set as default

## 📁 Project Structure

```
NexDesk/
├── server/
│   ├── index.js         # Express server entry
│   ├── db.js            # SQLite database + migrations
│   ├── routes.js        # REST API endpoints
│   ├── ai-gateway.js    # Multi-provider AI abstraction
│   ├── embeddings.js    # Local ONNX embeddings (RAG)
│   ├── rhode.js         # Rhode AI assistant
│   └── tools.js         # Plugin tool registry
├── plugins/
│   ├── core-tools/      # Built-in: projects, tasks, notes, calendar, vault, etc.
│   └── ai-tools/        # AI-powered: summarize, explain, generate, translate
├── public/
│   ├── index.html       # SPA shell
│   ├── app.js           # Main frontend (State, routing, command palette)
│   ├── state.js         # Reactive state management
│   ├── api.js           # API client
│   ├── components/      # CommandPalette, Toast, Modal
│   └── views/           # Dashboard, Projects, Tasks, Notes, Calendar, Chat, Search, Sustainability, Vault, Backups, Settings
├── models/
│   └── embedding/       # Local ONNX model (all-MiniLM-L6-v2)
├── scripts/
│   └── download-model.mjs  # Download embedding model
├── test/
│   └── run.mjs          # Unit tests
├── data/                # SQLite database (created at runtime)
└── package.json
```

## 🔌 Adding Custom Plugins

Create a folder under `plugins/your-plugin/` with:

**manifest.json**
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

**index.js**
```javascript
const tools = [
  {
    name: 'your_tool',
    description: 'Tool description for Rhode',
    schema: { type: 'object', properties: { input: { type: 'string' } }, required: ['input'] },
    handler: async ({ input }) => { return { result: `Processed: ${input}` }; }
  }
];
export default { tools };
```

Restart server — plugin auto-loads and tools become available to Rhode.

## 🎹 Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `⌘K` / `Ctrl+K` | Open Command Palette |
| `⌘/` | Focus search |
| `Escape` | Close modals/palette |
| `Enter` | Send chat message |
| `Shift+Enter` | New line in chat |

## 🔧 Configuration

Settings are stored in the database and editable via Settings view:
- User name, theme (light/dark/system), language
- Auto-save, notifications
- AI providers (API keys, base URLs, models)
- Plugin enable/disable
- Backup schedule & retention

## 📦 Tech Stack

- **Runtime**: Node.js 22+ (built-in `node:sqlite`, no native deps)
- **Backend**: Express.js
- **Frontend**: Vanilla ES Modules + Tailwind CSS (CDN)
- **Database**: SQLite (WAL mode, FK constraints)
- **Local AI**: ONNX Runtime (embeddings), Ollama/LM Studio compatible
- **Testing**: Node.js built-in test runner

## 🛡️ Security Notes

- API keys stored in local SQLite (encrypt in production)
- No telemetry, no external requests unless you configure AI providers
- Vault values not encrypted in this demo — add encryption for production use
- CORS: configure for your deployment

## 🗺️ Roadmap

- [ ] End-to-end encryption for vault
- [ ] Mobile-responsive PWA
- [ ] Team workspaces with auth
- [ ] Git integration (commits, PRs, issues)
- [ ] Plugin marketplace
- [ ] Voice input for Rhode
- [ ] Custom dashboard widgets

## 📄 License

MIT — Build your own personal OS.

---

**NexDesk** — *Your workspace. Your projects. Your AI. All in one place.*