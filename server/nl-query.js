// nl-query.js — Natural Language Query Interface
// SQL/NoSQL from English, query builder, AI-powered
import db from './db.js';
import { createRhode } from './rhode.js';
import { randomBytes } from 'node:crypto';

// Supported query types
const QUERY_TYPES = {
  sql: { name: 'SQL', description: 'Structured Query Language for relational data' },
  nosql: { name: 'NoSQL', description: 'Document/key-value queries' },
  graph: { name: 'Graph', description: 'Knowledge graph traversal queries' },
  natural: { name: 'Natural Language', description: 'Plain English to query translation' },
};

// Database schema context for LLM
const SCHEMA_CONTEXT = `
-- NexDesk Database Schema

-- Users
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  name TEXT,
  theme TEXT,
  master_password_hash TEXT,
  vault_unlocked INTEGER,
  created_at INTEGER
);

-- Projects
CREATE TABLE projects (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT,
  icon TEXT,
  status TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- Tasks
CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'todo',
  priority INTEGER DEFAULT 0,
  due_date INTEGER,
  tags TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- Notes
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id),
  title TEXT NOT NULL,
  content TEXT,
  tags TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- Calendar Events
CREATE TABLE calendar_events (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  start_time INTEGER,
  end_time INTEGER,
  all_day INTEGER,
  color TEXT,
  created_at INTEGER
);

-- AI Providers
CREATE TABLE ai_providers (
  id INTEGER PRIMARY KEY,
  name TEXT,
  type TEXT,
  base_url TEXT,
  api_key TEXT,
  model TEXT,
  is_default INTEGER,
  enabled INTEGER,
  config TEXT
);

-- Chat Sessions
CREATE TABLE chat_sessions (
  id INTEGER PRIMARY KEY,
  title TEXT,
  provider_id INTEGER,
  model TEXT,
  system_prompt TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- Chat Messages
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY,
  session_id INTEGER REFERENCES chat_sessions(id),
  role TEXT,
  content TEXT,
  tool_calls TEXT,
  tool_results TEXT,
  created_at INTEGER
);

-- Knowledge Graph Entities
CREATE TABLE kg_entities (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  type TEXT,
  name TEXT,
  description TEXT,
  properties TEXT,
  embedding BLOB,
  importance INTEGER,
  tags TEXT,
  source TEXT,
  source_id TEXT,
  context TEXT,
  associations TEXT,
  created_at INTEGER,
  updated_at INTEGER,
  expires_at INTEGER,
  consolidated INTEGER
);

-- Knowledge Graph Relationships
CREATE TABLE kg_relationships (
  id TEXT PRIMARY KEY,
  source_id TEXT,
  target_id TEXT,
  type TEXT,
  properties TEXT,
  weight REAL,
  confidence REAL,
  created_at INTEGER
);

-- Memories
CREATE TABLE memories (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  type TEXT,
  content TEXT,
  summary TEXT,
  embedding BLOB,
  importance INTEGER,
  tags TEXT,
  source TEXT,
  source_id TEXT,
  context TEXT,
  associations TEXT,
  importance_config TEXT,
  expires_at INTEGER,
  consolidated INTEGER,
  created_at INTEGER,
  updated_at INTEGER
);

-- Focus Sessions
CREATE TABLE focus_sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  type TEXT,
  status TEXT,
  work_duration INTEGER,
  break_duration INTEGER,
  cycles INTEGER,
  current_cycle INTEGER,
  phase TEXT,
  started_at INTEGER,
  paused_at INTEGER,
  completed_at INTEGER,
  total_work_time INTEGER,
  total_break_time INTEGER,
  ambient_sound TEXT,
  sound_volume REAL,
  distractions_blocked INTEGER,
  notes TEXT,
  created_at INTEGER
);

-- Dashboards
CREATE TABLE dashboards (
  id TEXT PRIMARY KEY,
  user_id INTEGER,
  name TEXT,
  description TEXT,
  layout TEXT,
  grid_settings TEXT,
  theme TEXT,
  is_default INTEGER,
  created_at INTEGER,
  updated_at INTEGER
);

-- Dashboard Widgets
CREATE TABLE dashboard_widgets (
  id TEXT PRIMARY KEY,
  dashboard_id TEXT,
  widget_type TEXT,
  config TEXT,
  position TEXT,
  created_at INTEGER,
  updated_at INTEGER
);

-- Focus Blocks
CREATE TABLE focus_blocks (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  type TEXT,
  target TEXT,
  action TEXT,
  created_at INTEGER
);
`;

class NLQueryEngine {
  constructor() {
    this.queryCache = new Map();
    this.history = [];
  }

  // Translate natural language to SQL
  async translateToSQL(naturalQuery, context = {}) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `You are an expert SQL query generator for the NexDesk database.
    
Database Schema:
${SCHEMA_CONTEXT}

Instructions:
1. Generate a SINGLE SQLite-compatible SELECT query
2. Use proper JOINs when needed
3. Use parameterized queries with ? placeholders
4. Include LIMIT for safety (default 50)
5. Return ONLY the SQL query, no explanations
6. If the query cannot be answered with the schema, return: -- ERROR: Cannot answer with current schema

Natural language query: "${naturalQuery}"

Context: ${JSON.stringify(context)}

SQL Query:`;

    const { content } = await rhode.chat(prompt);
    return content.trim();
  }

  // Translate to NoSQL (MongoDB-style)
  async translateToNoSQL(naturalQuery, context = {}) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `Convert this natural language query to a MongoDB-style query for NexDesk data.

Collections:
- projects: {id, name, description, color, icon, status, created_at, updated_at}
- tasks: {id, project_id, title, description, status, priority, due_date, tags, created_at, updated_at}
- notes: {id, project_id, title, content, tags, created_at, updated_at}
- calendar_events: {id, title, description, start_time, end_time, all_day, color}
- chat_sessions: {id, title, provider_id, model, system_prompt}
- chat_messages: {id, session_id, role, content, tool_calls, tool_results}
- kg_entities: {id, user_id, type, name, description, properties, importance, tags, source, source_id, context, associations}
- kg_relationships: {id, source_id, target_id, type, properties, weight, confidence}
- memories: {id, user_id, type, content, summary, importance, tags, source, source_id, context, associations, importance_config, expires_at, consolidated}
- focus_sessions: {id, user_id, type, status, work_duration, break_duration, cycles, current_cycle, phase, started_at, paused_at, completed_at, total_work_time, total_break_time}
- dashboards: {id, user_id, name, description, layout, grid_settings, theme, is_default}
- dashboard_widgets: {id, dashboard_id, widget_type, config, position}

Return a MongoDB aggregation pipeline or find query as JSON.

Natural language query: "${naturalQuery}"

Context: ${JSON.stringify(context)}

MongoDB Query:`;

    const { content } = await rhode.chat(prompt);
    try {
      return JSON.parse(content);
    } catch {
      return { error: 'Failed to parse query', raw: content };
    }
  }

  // Execute SQL query safely
  async executeSQL(sql, params = []) {
    try {
      // Validate it's a SELECT query
      const trimmed = sql.trim().toUpperCase();
      if (!trimmed.startsWith('SELECT') && !trimmed.startsWith('WITH')) {
        throw new Error('Only SELECT queries are allowed');
      }
      
      // Check for dangerous keywords
      const dangerous = ['DROP', 'DELETE', 'INSERT', 'UPDATE', 'CREATE', 'ALTER', 'TRUNCATE', 'EXEC', 'EXECUTE'];
      for (const word of dangerous) {
        if (trimmed.includes(word)) {
          throw new Error(`Dangerous keyword detected: ${word}`);
        }
      }
      
      // Add LIMIT if not present
      if (!trimmed.includes('LIMIT')) {
        sql += ' LIMIT 50';
      }
      
      const stmt = db.prepare(sql);
      const results = params.length > 0 ? stmt.all(...params) : stmt.all();
      
      return { success: true, data: results, rowCount: results.length };
    } catch (e) {
      return { success: false, error: e.message, sql };
    }
  }

  // Execute natural language query end-to-end
  async query(naturalQuery, options = {}) {
    const { userId = 1, type = 'sql', context = {} } = options;
    
    try {
      let result;
      
      if (type === 'sql') {
        const sql = await this.translateToSQL(naturalQuery, { userId, ...context });
        const execResult = await this.executeSQL(sql);
        return { type: 'sql', query: sql, ...execResult };
      } else if (type === 'nosql') {
        const query = await this.translateToNoSQL(naturalQuery, { userId, ...context });
        return { type: 'nosql', query };
      } else {
        // Auto-detect best type
        const sql = await this.translateToSQL(naturalQuery, { userId, ...context });
        const execResult = await this.executeSQL(sql);
        return { type: 'sql', query: sql, ...execResult };
      }
    } catch (e) {
      return { success: false, error: e.message };
    }
  }

  // Generate query suggestions
  async getSuggestions(partialQuery) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `Given this partial query: "${partialQuery}"
    
Suggest 5 possible completions for a NexDesk workspace query.
Return as JSON array of strings.`;
    
    const { content } = await rhode.chat(prompt);
    try {
      return JSON.parse(content);
    } catch {
      return [];
    }
  }

  // Explain query in plain English
  async explainQuery(sql) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `Explain this SQL query in simple English:
    
${sql}

Provide a clear, concise explanation of what this query does.`;
    
    const { content } = await rhode.chat(prompt);
    return content;
  }

  // Validate and optimize query
  async validateQuery(sql) {
    const issues = [];
    const warnings = [];
    
    const trimmed = sql.trim().toUpperCase();
    
    if (!trimmed.startsWith('SELECT') && !trimmed.startsWith('WITH')) {
      issues.push('Query must be a SELECT statement');
    }
    
    if (!trimmed.includes('LIMIT')) {
      warnings.push('Consider adding LIMIT for performance');
    }
    
    if (trimmed.includes('*')) {
      warnings.push('SELECT * can be slow; specify columns');
    }
    
    if (trimmed.includes('OR') && !trimmed.includes('(')) {
      warnings.push('OR conditions may need parentheses');
    }
    
    return { valid: issues.length === 0, issues, warnings };
  }

  // Get query history
  getHistory(limit = 50) {
    return this.history.slice(-limit);
  }

  // Save query to history
  addToHistory(query, type, result) {
    this.history.unshift({
      query,
      type,
      timestamp: Date.now(),
      success: result.success !== false,
    });
    if (this.history.length > 1000) this.history.pop();
  }
}

const nlQuery = new NLQueryEngine();

export default nlQuery;
export { QUERY_TYPES, SCHEMA_CONTEXT };