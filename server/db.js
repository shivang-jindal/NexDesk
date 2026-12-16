// db.js — SQLite database with migrations, using node:sqlite (built-in, zero native deps)
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// NEXDESK_DB_PATH lets tests/deployments point at another database without touching data/.
export const DB_PATH = process.env.NEXDESK_DB_PATH || path.join(__dirname, '..', 'data', 'nexdesk.db');

class DB {
  constructor() {
    this.db = new DatabaseSync(DB_PATH);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    this.migrate();
  }

  migrate() {
    // v1: core tables
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT DEFAULT 'User',
        theme TEXT DEFAULT 'system',
        master_password_hash TEXT, -- scrypt hash for vault encryption
        vault_unlocked INTEGER DEFAULT 0, -- legacy: unlock state now lives on sessions
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        color TEXT DEFAULT '#3b82f6',
        icon TEXT DEFAULT 'folder',
        status TEXT DEFAULT 'active',
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id INTEGER PRIMARY KEY,
        project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        description TEXT,
        status TEXT DEFAULT 'todo',
        priority INTEGER DEFAULT 0,
        due_date INTEGER,
        tags TEXT DEFAULT '[]',
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS notes (
        id INTEGER PRIMARY KEY,
        project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        content TEXT DEFAULT '',
        tags TEXT DEFAULT '[]',
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS calendar_events (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        start_time INTEGER NOT NULL,
        end_time INTEGER NOT NULL,
        all_day INTEGER DEFAULT 0,
        color TEXT DEFAULT '#3b82f6',
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS ai_providers (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        type TEXT NOT NULL, -- 'openai', 'anthropic', 'ollama', 'lmstudio', 'custom'
        base_url TEXT,
        api_key TEXT,       -- encrypted in prod, plain for local dev
        model TEXT,
        is_default INTEGER DEFAULT 0,
        enabled INTEGER DEFAULT 1,
        config TEXT DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS chat_sessions (
        id INTEGER PRIMARY KEY,
        title TEXT,
        provider_id INTEGER REFERENCES ai_providers(id) ON DELETE SET NULL,
        model TEXT,
        system_prompt TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY,
        session_id INTEGER REFERENCES chat_sessions(id) ON DELETE CASCADE,
        role TEXT NOT NULL, -- 'user', 'assistant', 'system', 'tool'
        content TEXT NOT NULL,
        tool_calls TEXT,
        tool_results TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS embeddings (
        id INTEGER PRIMARY KEY,
        source_type TEXT NOT NULL, -- 'note', 'task', 'chat', 'doc'
        source_id INTEGER NOT NULL,
        chunk_index INTEGER DEFAULT 0,
        content TEXT NOT NULL,
        vector BLOB, -- float32 array
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS plugins (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        version TEXT,
        description TEXT,
        entry_point TEXT, -- relative to plugins dir
        enabled INTEGER DEFAULT 0,
        config TEXT DEFAULT '{}',
        source TEXT DEFAULT 'builtin', -- 'builtin' ships with the repo, 'marketplace' was installed
        installed_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS tools (
        id INTEGER PRIMARY KEY,
        plugin_id INTEGER REFERENCES plugins(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT,
        schema TEXT NOT NULL, -- JSON Schema
        handler TEXT NOT NULL -- module path or function name
      );

      CREATE TABLE IF NOT EXISTS sustainability_log (
        id INTEGER PRIMARY KEY,
        date TEXT NOT NULL, -- YYYY-MM-DD
        carbon_footprint REAL DEFAULT 0, -- kg CO2e
        energy_kwh REAL DEFAULT 0,
        notes TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        UNIQUE(date)
      );

      CREATE TABLE IF NOT EXISTS backups (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        path TEXT NOT NULL,
        size INTEGER,
        tables TEXT DEFAULT 'all',
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS developer_vault (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        type TEXT NOT NULL, -- 'ssh', 'api_key', 'token', 'cert', 'password', 'note'
        value TEXT NOT NULL, -- encrypted when vault is locked
        encrypted INTEGER DEFAULT 0, -- 1 if value is encrypted
        metadata TEXT DEFAULT '{}',
        tags TEXT DEFAULT '[]',
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, -- session token
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        expires_at INTEGER NOT NULL,
        ip TEXT,
        user_agent TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        version INTEGER DEFAULT 1,
        nodes TEXT NOT NULL,
        edges TEXT NOT NULL,
        config TEXT DEFAULT '{}',
        created_at INTEGER,
        updated_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        status TEXT NOT NULL,
        input TEXT NOT NULL,
        output TEXT,
        logs TEXT DEFAULT '[]',
        started_at INTEGER,
        completed_at INTEGER,
        error TEXT,
        node_outputs TEXT DEFAULT '{}',
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_workflow_executions_workflow ON workflow_executions(workflow_id);
      CREATE INDEX IF NOT EXISTS idx_workflow_executions_status ON workflow_executions(status);

      CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
      CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project_id);
      CREATE INDEX IF NOT EXISTS idx_calendar_start ON calendar_events(start_time);
      CREATE INDEX IF NOT EXISTS idx_embeddings_source ON embeddings(source_type, source_id);
      CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);
    `);

    // seed default user
    const hasUser = this.db.prepare('SELECT 1 FROM users LIMIT 1').get();
    if (!hasUser) {
      this.db.prepare('INSERT INTO users (name) VALUES (?)').run('Alex');
    }

    // Incremental migrations for databases created by older versions.
    this.ensureColumn('sessions', 'vault_unlocked', 'INTEGER DEFAULT 0');
    this.ensureColumn('plugins', 'source', "TEXT DEFAULT 'builtin'");

    // Tool rows were historically re-inserted on every plugin reload, creating
    // duplicates. Keep the oldest row per (plugin, name) and prevent repeats.
    this.db.exec(`
      DELETE FROM tools WHERE id NOT IN (SELECT MIN(id) FROM tools GROUP BY plugin_id, name);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_tools_plugin_name ON tools(plugin_id, name);
    `);

    // seed demo projects
    const projCount = this.db.prepare('SELECT COUNT(*) c FROM projects').get().c;
    if (projCount === 0) {
      const p1 = this.db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)').run('NexDesk Core', 'Build the foundation', '#3b82f6', 'code');
      const p2 = this.db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)').run('Study: Systems Design', 'Distributed systems reading list', '#10b981', 'book');
      const p3 = this.db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)').run('Sustainability Tracker', 'Carbon & energy logging', '#f59e0b', 'leaf');
      const p4 = this.db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)').run('Backup Manager', 'Automated backup scheduling', '#8b5cf6', 'database');
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'Scaffold project structure', 'done', 10);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'Database schema + migrations', 'done', 9);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'Plugin system + tool registry', 'in_progress', 8);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'AI Gateway (cloud + local)', 'todo', 7);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'Rhode AI assistant + RAG', 'todo', 6);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p1.lastInsertRowid, 'Dashboard UI + widgets', 'todo', 5);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p2.lastInsertRowid, 'Read: Designing Data-Intensive Apps Ch.1-3', 'todo', 5);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p3.lastInsertRowid, 'Log today\'s commute energy', 'todo', 3);
      this.db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)').run(p4.lastInsertRowid, 'Configure daily DB dump', 'todo', 4);
    }

    // seed default local AI providers
    const provCount = this.db.prepare('SELECT COUNT(*) c FROM ai_providers').get().c;
    if (provCount === 0) {
      this.db.prepare(`INSERT INTO ai_providers (name, type, base_url, model, is_default, enabled, config) VALUES (?,?,?,?,?,?,?)`).run('Ollama (local)', 'ollama', 'http://localhost:11434', 'llama3.2:3b', 1, 1, '{}');
      this.db.prepare(`INSERT INTO ai_providers (name, type, base_url, model, enabled, config) VALUES (?,?,?,?,?,?)`).run('LM Studio (local)', 'lmstudio', 'http://localhost:1234', 'auto', 1, '{}');
    }
  }

  // convenience
  prepare(sql) { return this.db.prepare(sql); }
  exec(sql) { return this.db.exec(sql); }
  close() { this.db.close(); }

  ensureColumn(table, column, definition) {
    const columns = this.db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!columns.includes(column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

export const db = new DB();
export default db;