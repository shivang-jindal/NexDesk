// test/integration.test.js — Integration tests
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unlinkSync, existsSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', 'data', 'nexdesk-integration-test.db');

describe('Integration Tests', () => {
  let db;

  before(() => {
    // Clean up any existing test database
    if (existsSync(DB_PATH)) unlinkSync(DB_PATH);
    
    db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    
    // Full schema with IF NOT EXISTS
    db.exec(`
      CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT, master_password_hash TEXT, vault_unlocked INTEGER DEFAULT 0, created_at INTEGER DEFAULT (strftime('%s','now')));
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT, description TEXT, color TEXT, icon TEXT, status TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, description TEXT, status TEXT, priority INTEGER, due_date INTEGER, tags TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, content TEXT, tags TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS calendar_events (id INTEGER PRIMARY KEY, title TEXT, description TEXT, start_time INTEGER, end_time INTEGER, all_day INTEGER, color TEXT, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS ai_providers (id INTEGER PRIMARY KEY, name TEXT, type TEXT, base_url TEXT, api_key TEXT, model TEXT, is_default INTEGER, enabled INTEGER, config TEXT);
      CREATE TABLE IF NOT EXISTS chat_sessions (id INTEGER PRIMARY KEY, title TEXT, provider_id INTEGER, model TEXT, system_prompt TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS chat_messages (id INTEGER PRIMARY KEY, session_id INTEGER, role TEXT, content TEXT, tool_calls TEXT, tool_results TEXT, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS embeddings (id INTEGER PRIMARY KEY, source_type TEXT, source_id INTEGER, chunk_index INTEGER, content TEXT, vector BLOB, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS plugins (id INTEGER PRIMARY KEY, name TEXT, version TEXT, description TEXT, entry_point TEXT, enabled INTEGER, config TEXT);
      CREATE TABLE IF NOT EXISTS tools (id INTEGER PRIMARY KEY, plugin_id INTEGER, name TEXT, description TEXT, schema TEXT, handler TEXT);
      CREATE TABLE IF NOT EXISTS sustainability_log (id INTEGER PRIMARY KEY, date TEXT, carbon_footprint REAL, energy_kwh REAL, notes TEXT, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS backups (id INTEGER PRIMARY KEY, name TEXT, path TEXT, size INTEGER, tables TEXT, created_at INTEGER);
      CREATE TABLE IF NOT EXISTS developer_vault (id INTEGER PRIMARY KEY, name TEXT, type TEXT, value TEXT, encrypted INTEGER, metadata TEXT, tags TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER, created_at INTEGER, expires_at INTEGER);
    `);
  });

  after(() => {
    db.close();
    if (existsSync(DB_PATH)) unlinkSync(DB_PATH);
  });

  it('should handle full CRUD cycle for projects and tasks', () => {
    // Create project
    const p = db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)')
      .run('Test Project', 'Description', '#3b82f6', 'code');
    assert.ok(p.lastInsertRowid > 0);
    
    // Create tasks for project
    db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)')
      .run(p.lastInsertRowid, 'Task 1', 'todo', 5);
    db.prepare('INSERT INTO tasks (project_id, title, status, priority) VALUES (?,?,?,?)')
      .run(p.lastInsertRowid, 'Task 2', 'in_progress', 8);
    
    // Read back
    const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(p.lastInsertRowid);
    assert.strictEqual(project.name, 'Test Project');
    
    const tasks = db.prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY priority DESC').all(p.lastInsertRowid);
    assert.strictEqual(tasks.length, 2);
    assert.strictEqual(tasks[0].title, 'Task 2'); // Higher priority first
    assert.strictEqual(tasks[1].title, 'Task 1');
    
    // Update task
    db.prepare('UPDATE tasks SET status = ? WHERE id = ?').run('done', tasks[0].id);
    const updated = db.prepare('SELECT status FROM tasks WHERE id = ?').get(tasks[0].id);
    assert.strictEqual(updated.status, 'done');
    
    // Delete task
    db.prepare('DELETE FROM tasks WHERE id = ?').run(tasks[1].id);
    const remaining = db.prepare('SELECT COUNT(*) c FROM tasks WHERE project_id = ?').get(p.lastInsertRowid).c;
    assert.strictEqual(remaining, 1);
  });

  it('should handle notes with tags and project linking', () => {
    const p = db.prepare('INSERT INTO projects (name) VALUES (?)').run('Notes Project');
    
    // Create notes with tags
    db.prepare('INSERT INTO notes (project_id, title, content, tags) VALUES (?,?,?,?)')
      .run(p.lastInsertRowid, 'Note 1', 'Content 1', JSON.stringify(['tag1', 'tag2']));
    db.prepare('INSERT INTO notes (project_id, title, content, tags) VALUES (?,?,?,?)')
      .run(p.lastInsertRowid, 'Note 2', 'Content 2', JSON.stringify(['tag2', 'tag3']));
    db.prepare('INSERT INTO notes (title, content, tags) VALUES (?,?,?)')
      .run('Orphan Note', 'No project', JSON.stringify(['tag1']));
    
    // Query by project
    const projectNotes = db.prepare('SELECT * FROM notes WHERE project_id = ?').all(p.lastInsertRowid);
    assert.strictEqual(projectNotes.length, 2);
    
    // Query by tag (JSON search)
    const tag1Notes = db.prepare("SELECT * FROM notes WHERE tags LIKE '%tag1%'").all();
    assert.strictEqual(tag1Notes.length, 2);
    
    // Query all notes
    const allNotes = db.prepare('SELECT * FROM notes ORDER BY updated_at DESC').all();
    assert.strictEqual(allNotes.length, 3);
  });

  it('should handle calendar events with date ranges', () => {
    const now = Date.now();
    const day = 86400000;
    
    db.prepare('INSERT INTO calendar_events (title, start_time, end_time, all_day, color) VALUES (?,?,?,?,?)')
      .run('Event 1', now, now + 3600000, 0, '#3b82f6');
    db.prepare('INSERT INTO calendar_events (title, start_time, end_time, all_day, color) VALUES (?,?,?,?,?)')
      .run('Event 2', now + day, now + day + 7200000, 1, '#10b981');
    db.prepare('INSERT INTO calendar_events (title, start_time, end_time, all_day, color) VALUES (?,?,?,?,?)')
      .run('Event 3', now - day, now - day + 3600000, 0, '#f59e0b');
    
    // Query today's events
    const todayEvents = db.prepare('SELECT * FROM calendar_events WHERE start_time >= ? AND start_time < ? ORDER BY start_time')
      .all(now, now + day);
    assert.strictEqual(todayEvents.length, 1);
    assert.strictEqual(todayEvents[0].title, 'Event 1');
    
    // Query this week
    const weekEvents = db.prepare('SELECT * FROM calendar_events WHERE start_time >= ? AND start_time < ? ORDER BY start_time')
      .all(now - day, now + 7 * day);
    // Should have Event 1, Event 2, and Event 3 (3 total in the week range)
    assert.strictEqual(weekEvents.length, 3);
    
    // All day events
    const allDayEvents = db.prepare('SELECT * FROM calendar_events WHERE all_day = 1').all();
    assert.strictEqual(allDayEvents.length, 1);
    assert.strictEqual(allDayEvents[0].title, 'Event 2');
  });

  it('should handle AI providers and chat sessions', () => {
    // Create providers
    const ollama = db.prepare('INSERT INTO ai_providers (name, type, base_url, model, is_default, enabled) VALUES (?,?,?,?,?,?)')
      .run('Ollama Local', 'ollama', 'http://localhost:11434', 'llama3.2:3b', 1, 1);
    const openai = db.prepare('INSERT INTO ai_providers (name, type, base_url, api_key, model, is_default, enabled) VALUES (?,?,?,?,?,?,?)')
      .run('OpenAI', 'openai', 'https://api.openai.com', 'sk-test', 'gpt-4', 0, 1);
    
    // Create chat session
    const session = db.prepare('INSERT INTO chat_sessions (title, provider_id, model, system_prompt) VALUES (?,?,?,?)')
      .run('Test Chat', ollama.lastInsertRowid, 'llama3.2:3b', 'You are helpful');
    
    // Add messages
    db.prepare('INSERT INTO chat_messages (session_id, role, content) VALUES (?,?,?)')
      .run(session.lastInsertRowid, 'user', 'Hello');
    db.prepare('INSERT INTO chat_messages (session_id, role, content) VALUES (?,?,?)')
      .run(session.lastInsertRowid, 'assistant', 'Hi there!');
    db.prepare('INSERT INTO chat_messages (session_id, role, content, tool_calls) VALUES (?,?,?,?)')
      .run(session.lastInsertRowid, 'assistant', 'Let me check', JSON.stringify([{ name: 'search_workspace', arguments: '{"query":"test"}' }]));
    
    // Query session with messages
    const messages = db.prepare('SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at').all(session.lastInsertRowid);
    assert.strictEqual(messages.length, 3);
    assert.strictEqual(messages[0].role, 'user');
    assert.strictEqual(messages[1].role, 'assistant');
    assert.ok(messages[2].tool_calls);
    
    // Get default provider
    const defaultProv = db.prepare('SELECT * FROM ai_providers WHERE is_default = 1 AND enabled = 1').get();
    assert.strictEqual(defaultProv.name, 'Ollama Local');
  });

  it('should handle sustainability logging with aggregations', () => {
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    const lastWeek = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
    const now = Date.now();
    
    db.prepare('INSERT INTO sustainability_log (date, carbon_footprint, energy_kwh, notes, created_at) VALUES (?,?,?,?,?)')
      .run(today, 2.5, 10.0, 'Commute', now);
    db.prepare('INSERT INTO sustainability_log (date, carbon_footprint, energy_kwh, notes, created_at) VALUES (?,?,?,?,?)')
      .run(yesterday, 1.8, 7.5, 'Home office', now - 86400000);
    db.prepare('INSERT INTO sustainability_log (date, carbon_footprint, energy_kwh, notes, created_at) VALUES (?,?,?,?,?)')
      .run(lastWeek, 3.2, 12.0, 'Travel', now - 7 * 86400000);
    
    // Total last 30 days
    const cutoff = now - 30 * 86400000;
    const recent = db.prepare('SELECT * FROM sustainability_log WHERE created_at >= ? ORDER BY date').all(cutoff);
    assert.strictEqual(recent.length, 3);
    
    // Aggregations
    const totalCarbon = recent.reduce((sum, r) => sum + (r.carbon_footprint || 0), 0);
    const totalEnergy = recent.reduce((sum, r) => sum + (r.energy_kwh || 0), 0);
    assert.ok(totalCarbon > 0);
    assert.ok(totalEnergy > 0);
    
    // By date
    const todayLog = db.prepare('SELECT * FROM sustainability_log WHERE date = ?').get(today);
    assert.strictEqual(todayLog.carbon_footprint, 2.5);
  });

  it('should handle developer vault with encryption flag', () => {
    // Add vault entries
    db.prepare('INSERT INTO developer_vault (name, type, value, encrypted, metadata, tags) VALUES (?,?,?,?,?,?)')
      .run('AWS Key', 'api_key', 'plain-value', 0, JSON.stringify({ region: 'us-east-1' }), JSON.stringify(['prod', 'aws']));
    db.prepare('INSERT INTO developer_vault (name, type, value, encrypted, metadata, tags) VALUES (?,?,?,?,?,?)')
      .run('SSH Key', 'ssh', 'encrypted-value-here', 1, JSON.stringify({ host: 'github.com' }), JSON.stringify(['ssh', 'github']));
    
    // Query all (without values for list view)
    const list = db.prepare('SELECT id, name, type, metadata, tags, created_at, updated_at FROM developer_vault ORDER BY updated_at DESC').all();
    assert.strictEqual(list.length, 2);
    // First inserted is AWS Key, second is SSH Key - both have same updated_at so order may vary
    const names = list.map(l => l.name).sort();
    assert.deepStrictEqual(names, ['AWS Key', 'SSH Key']);
    
    // Get single with value - find SSH Key
    const sshKeyEntry = list.find(l => l.name === 'SSH Key');
    assert.ok(sshKeyEntry, 'SSH Key should exist');
    const sshKey = db.prepare('SELECT * FROM developer_vault WHERE id = ?').get(sshKeyEntry.id);
    assert.strictEqual(sshKey.encrypted, 1);
    assert.strictEqual(sshKey.value, 'encrypted-value-here');
    
    // Update
    db.prepare('UPDATE developer_vault SET value = ?, updated_at = strftime(\'%s\',\'now\') WHERE id = ?')
      .run('new-encrypted-value', sshKeyEntry.id);
    const updatedRow = db.prepare('SELECT value FROM developer_vault WHERE id = ?').get(sshKeyEntry.id);
    assert.strictEqual(updatedRow.value, 'new-encrypted-value');
  });

  it('should handle embeddings for semantic search', () => {
    // Mock embeddings (384-dim vectors)
    const vec1 = new Float32Array(384).fill(0.1);
    const vec2 = new Float32Array(384).fill(0.2);
    const vec3 = new Float32Array(384).fill(0.9);
    
    db.prepare('INSERT INTO embeddings (source_type, source_id, chunk_index, content, vector) VALUES (?,?,?,?,?)')
      .run('note', 1, 0, 'First note content', Buffer.from(vec1.buffer));
    db.prepare('INSERT INTO embeddings (source_type, source_id, chunk_index, content, vector) VALUES (?,?,?,?,?)')
      .run('task', 1, 0, 'Task description', Buffer.from(vec2.buffer));
    db.prepare('INSERT INTO embeddings (source_type, source_id, chunk_index, content, vector) VALUES (?,?,?,?,?)')
      .run('note', 2, 0, 'Another note', Buffer.from(vec3.buffer));
    
    // Query all embeddings
    const all = db.prepare('SELECT * FROM embeddings').all();
    assert.strictEqual(all.length, 3);
    
    // Verify vector data can be read back
    for (const row of all) {
      assert.ok(row.vector);
      const vec = new Float32Array(row.vector.buffer, row.vector.byteOffset, row.vector.byteLength / 4);
      assert.strictEqual(vec.length, 384);
    }
  });

  it('should handle plugin and tool registration', () => {
    // Create plugin
    const plugin = db.prepare('INSERT INTO plugins (name, version, description, entry_point, enabled, config) VALUES (?,?,?,?,?,?)')
      .run('test-plugin', '1.0.0', 'Test plugin', 'index.js', 1, JSON.stringify({ setting: 'value' }));
    
    // Add tools
    db.prepare('INSERT INTO tools (plugin_id, name, description, schema, handler) VALUES (?,?,?,?,?)')
      .run(plugin.lastInsertRowid, 'tool_one', 'First tool', JSON.stringify({ type: 'object', properties: { input: { type: 'string' } } }), 'handler1');
    db.prepare('INSERT INTO tools (plugin_id, name, description, schema, handler) VALUES (?,?,?,?,?)')
      .run(plugin.lastInsertRowid, 'tool_two', 'Second tool', JSON.stringify({ type: 'object', properties: { input: { type: 'number' } } }), 'handler2');
    
    // Query with join
    const tools = db.prepare(`
      SELECT t.*, p.name as plugin_name 
      FROM tools t JOIN plugins p ON t.plugin_id = p.id 
      WHERE p.enabled = 1
    `).all();
    assert.strictEqual(tools.length, 2);
    assert.strictEqual(tools[0].plugin_name, 'test-plugin');
    assert.strictEqual(tools[1].plugin_name, 'test-plugin');
    
    // Verify schema parsing
    const schema1 = JSON.parse(tools[0].schema);
    assert.strictEqual(schema1.properties.input.type, 'string');
  });

  it('should handle backup records', () => {
    db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)')
      .run('Backup 1', '/backups/1.db', 1024000, 'all');
    // Small delay to ensure different timestamps
    const start = Date.now();
    while (Date.now() - start < 10) {}
    db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)')
      .run('Backup 2', '/backups/2.db', 512000, 'projects,tasks');
    
    const backups = db.prepare('SELECT * FROM backups ORDER BY created_at DESC').all();
    assert.strictEqual(backups.length, 2);
    // Both should exist regardless of order
    const names = backups.map(b => b.name).sort();
    assert.deepStrictEqual(names, ['Backup 1', 'Backup 2']);
    const tables = backups.map(b => b.tables).sort();
    assert.ok(tables.includes('projects,tasks'));
  });

  it('should handle user sessions', () => {
    // Create user
    const user = db.prepare('INSERT INTO users (name, master_password_hash) VALUES (?,?)')
      .run('TestUser', 'hash123');
    
    // Create session
    const sessionId = 'session-' + Date.now();
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?,?,?)')
      .run(sessionId, user.lastInsertRowid, expiresAt);
    
    // Query valid session
    const validSession = db.prepare('SELECT s.*, u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > ?')
      .get(sessionId, Date.now());
    assert.ok(validSession);
    assert.strictEqual(validSession.name, 'TestUser');
    
    // Expire session
    db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?')
      .run(Date.now() - 1000, sessionId);
    const expiredSession = db.prepare('SELECT s.*, u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > ?')
      .get(sessionId, Date.now());
    assert.ok(!expiredSession);
    
    // Cleanup old sessions
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    const remaining = db.prepare('SELECT COUNT(*) c FROM sessions').get().c;
    assert.strictEqual(remaining, 0);
  });

  it('should handle complex queries with joins', () => {
    // Setup: project -> tasks -> notes
    const proj = db.prepare('INSERT INTO projects (name) VALUES (?)').run('Complex Project');
    const task1 = db.prepare('INSERT INTO tasks (project_id, title, status) VALUES (?,?,?)').run(proj.lastInsertRowid, 'Task 1', 'done');
    const task2 = db.prepare('INSERT INTO tasks (project_id, title, status) VALUES (?,?,?)').run(proj.lastInsertRowid, 'Task 2', 'todo');
    db.prepare('INSERT INTO notes (project_id, title, content) VALUES (?,?,?)').run(proj.lastInsertRowid, 'Project Notes', 'Content');
    
    // Project with task counts
    const projectWithCounts = db.prepare(`
      SELECT p.*, 
        COUNT(t.id) as task_count,
        SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) as done_count
      FROM projects p
      LEFT JOIN tasks t ON t.project_id = p.id
      WHERE p.id = ?
      GROUP BY p.id
    `).get(proj.lastInsertRowid);
    
    assert.strictEqual(projectWithCounts.task_count, 2);
    assert.strictEqual(projectWithCounts.done_count, 1);
    
    // Tasks with project name
    const tasksWithProject = db.prepare(`
      SELECT t.*, p.name as project_name
      FROM tasks t
      JOIN projects p ON t.project_id = p.id
      WHERE p.id = ?
    `).all(proj.lastInsertRowid);
    
    assert.strictEqual(tasksWithProject.length, 2);
    assert.strictEqual(tasksWithProject[0].project_name, 'Complex Project');
  });
});