// routes.js — All REST API endpoints
import db from './db.js';
import tools from './tools.js';
import { createRhode } from './rhode.js';
import { embed } from './embeddings.js';
import { listProviders, getProvider } from './ai-gateway.js';
import { verifyPassword, hashPassword } from './crypto.js';
import { randomBytes } from 'node:crypto';
import workflows from './workflows.js';
import knowledgeGraph, { ENTITY_TYPES, RELATIONSHIP_TYPES } from './knowledge-graph.js';
import focusManager from './focus.js';
import commandPalette, { COMMAND_CATEGORIES, BUILTIN_COMMANDS } from './command-palette.js';
import memorySystem, { MEMORY_TYPES, IMPORTANCE } from './memory.js';
import dashboardManager, { WIDGET_TYPES, LAYOUT_PRESETS } from './dashboards.js';
import nlQuery, { QUERY_TYPES, SCHEMA_CONTEXT } from './nl-query.js';
import agentSystem, { AGENT_TYPES } from './agents.js';
import backups, { BACKUP_TYPES } from './backups.js';
import dataPortability from './data-portability.js';
import {
  getMasterPassword,
  isVaultUnlocked,
  setVaultUnlocked,
  encryptSecret,
  presentVaultEntry,
} from './vault-core.js';

// Session duration: 30 days
const SESSION_DURATION = 30 * 24 * 60 * 60 * 1000;

function parseJSONColumn(value, fallback = {}) {
  if (value && typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

// Authentication middleware
function requireAuth(req, res, next) {
  const sessionId = req.headers['x-session-id'] || req.cookies?.session_id;
  if (!sessionId) {
    return res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
  }
  const session = db.prepare('SELECT s.*, u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > ?')
    .get(sessionId, Date.now());
  if (!session) {
    return res.status(401).json({ error: 'Invalid or expired session', code: 'SESSION_INVALID' });
  }
  req.user = session;
  req.sessionId = sessionId;
  next();
}

// Optional auth - doesn't fail if no session
function optionalAuth(req, res, next) {
  const sessionId = req.headers['x-session-id'] || req.cookies?.session_id;
  if (sessionId) {
    const session = db.prepare('SELECT s.*, u.* FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.id = ? AND s.expires_at > ?')
      .get(sessionId, Date.now());
    if (session) {
      req.user = session;
      req.sessionId = sessionId;
    }
  }
  next();
}

export function registerRoutes(app) {
  // Cookie parser (simple)
  app.use((req, res, next) => {
    req.cookies = {};
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      cookieHeader.split(';').forEach(c => {
        const [k, v] = c.trim().split('=');
        if (k && v) req.cookies[k] = decodeURIComponent(v);
      });
    }
    next();
  });

  // ---- Health ----
  app.get('/api/health', (_, res) => res.json({ ok: true, time: Date.now() }));

  // ---- Authentication ----
  app.post('/api/auth/register', (req, res) => {
    const { name, password } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Name and password required' });
    }
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    
    const existing = db.prepare('SELECT 1 FROM users WHERE name = ?').get(name);
    if (existing) return res.status(409).json({ error: 'User already exists' });
    
    const masterHash = hashPassword(password); // Same for now, could be separate
    const r = db.prepare('INSERT INTO users (name, master_password_hash) VALUES (?,?)').run(name, masterHash);
    
    const sessionId = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_DURATION;
    db.prepare('INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?,?,?,?,?)')
      .run(sessionId, r.lastInsertRowid, expiresAt, req.ip, req.headers['user-agent'] || '');
    
    res.cookie('session_id', sessionId, { httpOnly: true, sameSite: 'lax', maxAge: SESSION_DURATION });
    res.json({ ok: true, user: { id: r.lastInsertRowid, name }, sessionId });
  });

  app.post('/api/auth/login', (req, res) => {
    const { name, password } = req.body || {};
    if (typeof name !== 'string' || !name || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Name and password required' });
    }
    
    const user = db.prepare('SELECT * FROM users WHERE name = ?').get(name);
    if (!user || !user.master_password_hash || !verifyPassword(password, user.master_password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const sessionId = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_DURATION;
    db.prepare('INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES (?,?,?,?,?)')
      .run(sessionId, user.id, expiresAt, req.ip, req.headers['user-agent'] || '');
    
    res.cookie('session_id', sessionId, { httpOnly: true, sameSite: 'lax', maxAge: SESSION_DURATION });
    res.json({ ok: true, user: { id: user.id, name: user.name }, sessionId });
  });

  app.post('/api/auth/logout', (req, res) => {
    const sessionId = req.headers['x-session-id'] || req.cookies?.session_id;
    if (sessionId) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
    }
    res.clearCookie('session_id');
    res.json({ ok: true });
  });

  app.get('/api/auth/me', optionalAuth, (req, res) => {
    if (req.user) {
      res.json({ authenticated: true, user: { id: req.user.id, name: req.user.name, theme: req.user.theme } });
    } else {
      res.json({ authenticated: false });
    }
  });

  // Vault unlock/lock. Unlock state belongs to the login session, so two
  // browsers signed in as the same user do not unlock each other.
  app.post('/api/vault/unlock', requireAuth, (req, res) => {
    const { password } = req.body || {};
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Master password is required' });
    }
    const user = db.prepare('SELECT master_password_hash FROM users WHERE id = ?').get(req.user.id);
    if (!user?.master_password_hash || !verifyPassword(password, user.master_password_hash)) {
      return res.status(401).json({ error: 'Incorrect master password' });
    }
    setVaultUnlocked(db, req.sessionId, true);
    res.json({ ok: true, unlocked: true });
  });

  app.post('/api/vault/lock', requireAuth, (req, res) => {
    setVaultUnlocked(db, req.sessionId, false);
    res.json({ ok: true, unlocked: false });
  });

  app.get('/api/vault/status', requireAuth, (req, res) => {
    res.json({ unlocked: isVaultUnlocked(db, req.sessionId) });
  });

  // ---- Settings ----
  app.get('/api/settings', optionalAuth, (_, res) => {
    const rows = db.prepare('SELECT key, value FROM settings').all();
    res.json(Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.value)])));
  });
  app.post('/api/settings', optionalAuth, (req, res) => {
    for (const [k, v] of Object.entries(req.body)) {
      db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)').run(k, JSON.stringify(v));
    }
    res.json({ ok: true });
  });

  // ---- Projects ----
  app.get('/api/projects', optionalAuth, (_, res) => {
    const projects = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all();
    for (const p of projects) {
      p.taskCounts = db.prepare('SELECT status, COUNT(*) c FROM tasks WHERE project_id = ? GROUP BY status').all(p.id);
    }
    res.json(projects);
  });
  app.post('/api/projects', optionalAuth, (req, res) => {
    const { name, description, color, icon } = req.body;
    const r = db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)')
      .run(name, description, color || '#3b82f6', icon || 'folder');
    res.json({ id: r.lastInsertRowid, name, description, color, icon });
  });
  app.patch('/api/projects/:id', optionalAuth, (req, res) => {
    const fields = [], vals = [];
    for (const k of ['name', 'description', 'color', 'icon', 'status']) {
      if (req.body[k] !== undefined) { fields.push(`${k}=?`); vals.push(req.body[k]); }
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields' });
    vals.push(req.params.id);
    db.prepare(`UPDATE projects SET ${fields.join(',')}, updated_at=strftime('%s','now') WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });
  app.delete('/api/projects/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM projects WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- Tasks ----
  app.get('/api/tasks', optionalAuth, (req, res) => {
    const { project_id, status } = req.query;
    let sql = 'SELECT * FROM tasks WHERE 1=1', params = [];
    if (project_id) { sql += ' AND project_id=?'; params.push(project_id); }
    if (status) { sql += ' AND status=?'; params.push(status); }
    sql += ' ORDER BY priority DESC, created_at';
    res.json(db.prepare(sql).all(...params));
  });
  app.post('/api/tasks', optionalAuth, (req, res) => {
    const { project_id, title, description, priority, due_date, tags } = req.body;
    const r = db.prepare('INSERT INTO tasks (project_id, title, description, priority, due_date, tags) VALUES (?,?,?,?,?,?)')
      .run(project_id || null, title, description || '', priority || 0, due_date || null, JSON.stringify(tags || []));
    res.json({ id: r.lastInsertRowid, project_id, title, description, priority, due_date, tags, status: 'todo' });
  });
  app.patch('/api/tasks/:id', optionalAuth, (req, res) => {
    const fields = [], vals = [];
    for (const k of ['project_id', 'title', 'description', 'status', 'priority', 'due_date', 'tags']) {
      if (req.body[k] !== undefined) { fields.push(`${k}=?`); vals.push(k === 'tags' ? JSON.stringify(req.body[k]) : req.body[k]); }
    }
    fields.push('updated_at=strftime(\'%s\',\'now\')');
    vals.push(req.params.id);
    db.prepare(`UPDATE tasks SET ${fields.join(',')} WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });
  app.delete('/api/tasks/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM tasks WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- Notes ----
  app.get('/api/notes', optionalAuth, (req, res) => {
    const { project_id } = req.query;
    let sql = 'SELECT * FROM notes WHERE 1=1', params = [];
    if (project_id) { sql += ' AND project_id=?'; params.push(project_id); }
    sql += ' ORDER BY updated_at DESC';
    res.json(db.prepare(sql).all(...params));
  });
  app.post('/api/notes', optionalAuth, (req, res) => {
    const { project_id, title, content, tags } = req.body;
    const r = db.prepare('INSERT INTO notes (project_id, title, content, tags) VALUES (?,?,?,?)')
      .run(project_id || null, title, content || '', JSON.stringify(tags || []));
    res.json({ id: r.lastInsertRowid, project_id, title, content, tags });
  });
  app.patch('/api/notes/:id', optionalAuth, (req, res) => {
    const fields = [], vals = [];
    for (const k of ['project_id', 'title', 'content', 'tags']) {
      if (req.body[k] !== undefined) { fields.push(`${k}=?`); vals.push(k === 'tags' ? JSON.stringify(req.body[k]) : req.body[k]); }
    }
    fields.push('updated_at=strftime(\'%s\',\'now\')');
    vals.push(req.params.id);
    db.prepare(`UPDATE notes SET ${fields.join(',')} WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });
  app.delete('/api/notes/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM notes WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- Calendar ----
  app.get('/api/calendar', optionalAuth, (req, res) => {
    const { start, end } = req.query;
    let sql = 'SELECT * FROM calendar_events WHERE 1=1', params = [];
    if (start) { sql += ' AND end_time >= ?'; params.push(+start); }
    if (end) { sql += ' AND start_time <= ?'; params.push(+end); }
    sql += ' ORDER BY start_time';
    res.json(db.prepare(sql).all(...params));
  });
  app.post('/api/calendar', optionalAuth, (req, res) => {
    const { title, description, start_time, end_time, all_day, color } = req.body;
    const r = db.prepare('INSERT INTO calendar_events (title, description, start_time, end_time, all_day, color) VALUES (?,?,?,?,?,?)')
      .run(title, description || '', start_time, end_time, all_day ? 1 : 0, color || '#3b82f6');
    res.json({ id: r.lastInsertRowid, title, description, start_time, end_time, all_day, color });
  });
  app.patch('/api/calendar/:id', optionalAuth, (req, res) => {
    const fields = [], vals = [];
    for (const k of ['title', 'description', 'start_time', 'end_time', 'all_day', 'color']) {
      if (req.body[k] !== undefined) { fields.push(`${k}=?`); vals.push(k === 'all_day' ? (req.body[k] ? 1 : 0) : req.body[k]); }
    }
    vals.push(req.params.id);
    db.prepare(`UPDATE calendar_events SET ${fields.join(',')} WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });
  app.delete('/api/calendar/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM calendar_events WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- AI Providers ----
  app.get('/api/ai/providers', optionalAuth, async (_, res) => {
    const provs = await listProviders();
    res.json(provs.map(p => ({ id: p.id, name: p.name, type: p.type, baseUrl: p.baseUrl, model: p.model, isDefault: !!p.config?.isDefault })));
  });
  app.post('/api/ai/providers', optionalAuth, (req, res) => {
    const { name, type, base_url, api_key, model, is_default, config } = req.body;
    if (is_default) db.prepare('UPDATE ai_providers SET is_default=0').run();
    const r = db.prepare('INSERT INTO ai_providers (name, type, base_url, api_key, model, is_default, enabled, config) VALUES (?,?,?,?,?,?,1,?)')
      .run(name, type, base_url || '', api_key || '', model || '', is_default ? 1 : 0, JSON.stringify(config || {}));
    res.json({ id: r.lastInsertRowid });
  });
  app.patch('/api/ai/providers/:id', optionalAuth, (req, res) => {
    const fields = [], vals = [];
    for (const k of ['name', 'type', 'base_url', 'api_key', 'model', 'is_default', 'enabled', 'config']) {
      if (req.body[k] !== undefined) { fields.push(`${k}=?`); vals.push(k === 'config' ? JSON.stringify(req.body[k]) : req.body[k]); }
    }
    if (req.body.is_default) db.prepare('UPDATE ai_providers SET is_default=0').run();
    vals.push(req.params.id);
    db.prepare(`UPDATE ai_providers SET ${fields.join(',')} WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });
  app.delete('/api/ai/providers/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM ai_providers WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });
  app.post('/api/ai/providers/:id/test', optionalAuth, async (req, res) => {
    try {
      const p = await getProvider(req.params.id);
      const models = await p.listModels();
      res.json({ ok: true, models });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });

  // ---- Rhode Chat ----
  const rhodeCache = new Map();
  function getRhode(providerId) {
    const key = providerId || 'default';
    if (!rhodeCache.has(key)) rhodeCache.set(key, createRhode(providerId));
    return rhodeCache.get(key);
  }
  app.post('/api/chat', optionalAuth, async (req, res) => {
    try {
      const { message, providerId, sessionId, title } = req.body;
      const rhode = await getRhode(providerId);
      if (sessionId) rhode.sessionId = sessionId;
      const result = await rhode.chat(message, { title });
      res.json(result);
    } catch (e) {
      console.error('[chat]', e);
      res.status(500).json({ error: e.message });
    }
  });
  app.get('/api/chat/sessions', optionalAuth, async (req, res) => {
    const rhode = await getRhode();
    res.json(await rhode.listSessions());
  });
  app.get('/api/chat/sessions/:id', optionalAuth, async (req, res) => {
    const rhode = await getRhode();
    res.json(await rhode.getHistory(+req.params.id));
  });
  app.delete('/api/chat/sessions/:id', optionalAuth, (req, res) => {
    db.prepare('DELETE FROM chat_sessions WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- Tools / Plugins ----
  app.get('/api/tools', optionalAuth, (_, res) => {
    res.json(tools.getAllTools());
  });
  app.post('/api/tools/execute', optionalAuth, async (req, res) => {
    try {
      const { name, args } = req.body;
      const result = await tools.execute(name, args);
      res.json({ ok: true, result });
    } catch (e) {
      res.status(400).json({ ok: false, error: e.message });
    }
  });
  app.get('/api/plugins', optionalAuth, (_, res) => {
    const rows = db.prepare('SELECT * FROM plugins ORDER BY name').all();
    res.json(rows.map(r => ({ ...r, config: parseJSONColumn(r.config), tools: tools.getAllTools().filter(t => t.plugin === r.name) })));
  });
  app.post('/api/plugins/:name/enable', optionalAuth, async (req, res) => {
    const row = db.prepare('SELECT id FROM plugins WHERE name = ?').get(req.params.name);
    if (!row) return res.status(404).json({ error: 'Plugin not found' });
    db.prepare('UPDATE plugins SET enabled=1 WHERE name=?').run(req.params.name);
    await tools.loadAll();
    res.json({ ok: true });
  });
  app.post('/api/plugins/:name/disable', optionalAuth, async (req, res) => {
    const row = db.prepare('SELECT id FROM plugins WHERE name = ?').get(req.params.name);
    if (!row) return res.status(404).json({ error: 'Plugin not found' });
    db.prepare('UPDATE plugins SET enabled=0 WHERE name=?').run(req.params.name);
    await tools.loadAll();
    res.json({ ok: true });
  });
  app.patch('/api/plugins/:name/config', optionalAuth, async (req, res) => {
    try {
      const result = tools.setPluginConfig(req.params.name, req.body.config);
      // Apply the saved config to the running registry, not just the DB row.
      try {
        await tools.loadAll();
      } catch (error) {
        return res.status(500).json({ error: `Config saved, but the plugin registry failed to reload: ${error.message}` });
      }
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/plugins/:name', optionalAuth, async (req, res) => {
    try {
      res.json(await tools.uninstallPlugin(req.params.name));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // ---- Marketplace ----
  // Local packages only: plugins/.marketplace/packages/<name>. There is no
  // remote registry, so nothing is advertised as installable without a package.
  app.get('/api/marketplace', optionalAuth, async (_, res) => {
    try {
      res.json(await tools.getMarketplace());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
  // Local registry snapshot (package list + sha256 checksums), never a remote feed.
  app.get('/api/marketplace/index', optionalAuth, (_, res) => {
    try {
      res.json(tools.getMarketplaceIndex());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
  app.post('/api/marketplace/install', optionalAuth, async (req, res) => {
    try {
      res.json(await tools.installPlugin(req.body.name));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  // ---- Sustainability ----
  app.get('/api/sustainability', optionalAuth, (req, res) => {
    const requested = Number(req.query.days);
    const days = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 3650) : 30;
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
    const rows = db.prepare('SELECT * FROM sustainability_log WHERE date >= ? ORDER BY date').all(cutoff);
    res.json(rows);
  });
  app.post('/api/sustainability', optionalAuth, (req, res) => {
    const { date, carbon_footprint, energy_kwh, notes } = req.body;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'date is required in YYYY-MM-DD format' });
    }
    db.prepare('INSERT OR REPLACE INTO sustainability_log (date, carbon_footprint, energy_kwh, notes) VALUES (?,?,?,?)')
      .run(date, carbon_footprint || 0, energy_kwh || 0, notes || '');
    res.json({ ok: true });
  });
  app.patch('/api/sustainability/:date', optionalAuth, (req, res) => {
    const { carbon_footprint, energy_kwh, notes } = req.body;
    const result = db.prepare('UPDATE sustainability_log SET carbon_footprint = COALESCE(?, carbon_footprint), energy_kwh = COALESCE(?, energy_kwh), notes = COALESCE(?, notes) WHERE date = ?')
      .run(carbon_footprint ?? null, energy_kwh ?? null, notes ?? null, req.params.date);
    if (!result.changes) return res.status(404).json({ error: 'No entry for that date' });
    res.json({ ok: true });
  });
  app.delete('/api/sustainability/:date', optionalAuth, (req, res) => {
    const result = db.prepare('DELETE FROM sustainability_log WHERE date = ?').run(req.params.date);
    if (!result.changes) return res.status(404).json({ error: 'No entry for that date' });
    res.json({ ok: true });
  });

  // ---- Backups ----
  app.get('/api/backups', optionalAuth, (_, res) => {
    res.json(backups.listBackups());
  });
  app.post('/api/backups', optionalAuth, (req, res) => {
    try {
      const { name, type = 'sqlite', tables = 'all' } = req.body;
      if (!BACKUP_TYPES.includes(type)) return res.status(400).json({ error: `type must be one of ${BACKUP_TYPES.join(', ')}` });
      res.json(backups.createBackup({ name, type, tables }));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/backups/schedule', optionalAuth, (_, res) => {
    res.json(backups.getSchedule());
  });
  app.post('/api/backups/schedule', optionalAuth, (req, res) => {
    try {
      res.json(backups.setSchedule(req.body));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/backups/prune', optionalAuth, (req, res) => {
    try {
      const retentionDays = req.body.retentionDays ?? backups.getSchedule().retentionDays;
      res.json(backups.pruneBackups(retentionDays));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.get('/api/backups/:id/download', optionalAuth, (req, res) => {
    try {
      const record = backups.getBackupFile(Number(req.params.id));
      res.download(record.path, record.path.split(/[\\/]/).pop());
    } catch (e) {
      const status = /outside the backup folder/.test(e.message) ? 403 : 404;
      res.status(status).json({ error: e.message });
    }
  });
  // Restore workspace rows from a SQLite snapshot or JSON export. Account and
  // session state is never restored, so a restore cannot lock the user out.
  app.post('/api/backups/:id/restore', optionalAuth, async (req, res) => {
    try {
      const mode = req.body?.mode || 'merge';
      const { type, payload } = backups.readRestorePayload(Number(req.params.id));
      const result = dataPortability.importAll(payload, { mode });
      // Plugin rows may have been restored too; reload so the registry matches.
      let warning;
      try {
        await tools.loadAll();
      } catch (error) {
        warning = `Workspace restored, but plugins failed to reload: ${error.message}`;
      }
      res.json({ ok: true, type, mode, ...result, ...(warning ? { warning } : {}) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.delete('/api/backups/:id', optionalAuth, (req, res) => {
    const result = backups.deleteBackup(Number(req.params.id));
    if (!result.ok) return res.status(404).json({ error: result.error });
    res.json(result);
  });

  // ---- Data portability (export / import / encrypted export / reset) ----
  app.get('/api/data/export', optionalAuth, (req, res) => {
    try {
      res.json(dataPortability.exportAll(req.query.tables || 'all'));
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/data/export/encrypted', optionalAuth, (req, res) => {
    try {
      const { password, tables = 'all' } = req.body;
      if (!password) return res.status(400).json({ error: 'password is required' });
      res.json({ format: 'nexdesk-encrypted-export', version: 1, encrypted: dataPortability.exportEncrypted(password, tables) });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/data/import', optionalAuth, (req, res) => {
    try {
      const { payload, mode = 'merge', password } = req.body;
      if (!payload) return res.status(400).json({ error: 'payload is required' });
      const result = typeof payload === 'string'
        ? dataPortability.importEncrypted(payload, password, { mode })
        : dataPortability.importAll(payload, { mode });
      res.json(result);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/data/clear', optionalAuth, (req, res) => {
    if (req.body.confirm !== 'DELETE') return res.status(400).json({ error: 'Send { confirm: "DELETE" } to clear workspace data' });
    try {
      res.json(dataPortability.clearAll());
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });
  app.post('/api/settings/reset', optionalAuth, (_, res) => {
    db.prepare('DELETE FROM settings').run();
    res.json({ ok: true });
  });

  // ---- Developer Vault (with encryption) ----
  // List vault entries. Encrypted values are only decrypted when the session is
  // unlocked AND the master password arrives in the X-Master-Password header.
  app.get('/api/vault', requireAuth, (req, res) => {
    const unlocked = isVaultUnlocked(db, req.sessionId);
    const masterPassword = getMasterPassword(req);
    const columns = 'id, name, type, value, encrypted, metadata, tags, created_at, updated_at';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    let entries;
    if (q) {
      // LIKE wildcards in the query are escaped, so a search is always literal.
      const needle = `%${q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
      entries = db.prepare(
        `SELECT ${columns} FROM developer_vault
          WHERE name LIKE ? ESCAPE '\\' OR type LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\' OR metadata LIKE ? ESCAPE '\\'
          ORDER BY updated_at DESC`
      ).all(needle, needle, needle, needle);
    } else {
      entries = db.prepare(`SELECT ${columns} FROM developer_vault ORDER BY updated_at DESC`).all();
    }

    const result = entries.map(e => presentVaultEntry(e, { unlocked, masterPassword }));
    const broken = result.find(e => e.decryptError);
    if (broken) {
      return res.status(400).json({ error: `Decryption failed for "${broken.name}": ${broken.decryptError}` });
    }
    res.json(result);
  });

  // Get single vault entry with decrypted value
  app.get('/api/vault/:id', requireAuth, (req, res) => {
    const unlocked = isVaultUnlocked(db, req.sessionId);
    const entry = db.prepare('SELECT * FROM developer_vault WHERE id = ?').get(req.params.id);
    if (!entry) return res.status(404).json({ error: 'Not found' });

    if (entry.encrypted) {
      if (!unlocked) return res.status(403).json({ error: 'Vault is locked' });
      const masterPassword = getMasterPassword(req);
      if (!masterPassword) return res.status(400).json({ error: 'Master password required in the X-Master-Password header' });
      const shaped = presentVaultEntry(entry, { unlocked, masterPassword });
      if (shaped.decryptError) return res.status(400).json({ error: shaped.decryptError });
      return res.json(shaped);
    }

    res.json(presentVaultEntry(entry, { unlocked, masterPassword: getMasterPassword(req) }));
  });

  // Add vault entry (encrypted when the session vault is unlocked)
  app.post('/api/vault', requireAuth, (req, res) => {
    const unlocked = isVaultUnlocked(db, req.sessionId);
    const { name, type, value, metadata, tags } = req.body;
    if (!name || value === undefined) return res.status(400).json({ error: 'name and value are required' });

    let storedValue = value;
    let encrypted = 0;

    if (unlocked) {
      const masterPassword = getMasterPassword(req);
      if (!masterPassword) {
        return res.status(400).json({ error: 'Master password required in the X-Master-Password header to store a secret while the vault is unlocked' });
      }
      storedValue = encryptSecret(value, masterPassword);
      encrypted = 1;
    }

    const r = db.prepare('INSERT INTO developer_vault (name, type, value, encrypted, metadata, tags) VALUES (?,?,?,?,?,?)')
      .run(name, type || 'note', storedValue, encrypted, JSON.stringify(metadata || {}), JSON.stringify(tags || []));
    res.json({ id: r.lastInsertRowid, encrypted });
  });

  // Update vault entry
  app.patch('/api/vault/:id', requireAuth, (req, res) => {
    const unlocked = isVaultUnlocked(db, req.sessionId);
    const entry = db.prepare('SELECT * FROM developer_vault WHERE id = ?').get(req.params.id);
    if (!entry) return res.status(404).json({ error: 'Not found' });

    const fields = [], vals = [];
    for (const k of ['name', 'type', 'value', 'metadata', 'tags']) {
      if (req.body[k] === undefined) continue;
      let val = req.body[k];
      if (k === 'value') {
        if (entry.encrypted && !unlocked) {
          return res.status(403).json({ error: 'Unlock the vault before changing an encrypted value' });
        }
        if (unlocked) {
          const masterPassword = getMasterPassword(req);
          if (!masterPassword) {
            return res.status(400).json({ error: 'Master password required in the X-Master-Password header to encrypt the new value' });
          }
          val = encryptSecret(val, masterPassword);
          fields.push('encrypted=?');
          vals.push(1);
        }
      }
      fields.push(`${k}=?`);
      vals.push(k === 'metadata' || k === 'tags' ? JSON.stringify(val) : val);
    }
    if (!fields.length) return res.status(400).json({ error: 'No fields to update' });
    fields.push('updated_at=strftime(\'%s\',\'now\')');
    vals.push(req.params.id);
    db.prepare(`UPDATE developer_vault SET ${fields.join(',')} WHERE id=?`).run(...vals);
    res.json({ ok: true });
  });

  // Delete vault entry
  app.delete('/api/vault/:id', requireAuth, (req, res) => {
    db.prepare('DELETE FROM developer_vault WHERE id=?').run(req.params.id);
    res.json({ ok: true });
  });

  // ---- Global Search (semantic + keyword) ----
  app.get('/api/search', optionalAuth, async (req, res) => {
    const { q, limit = 20 } = req.query;
    if (!q) return res.json([]);
    try {
      const qVec = await embed(q);
      const results = [];
      // Notes
      for (const n of db.prepare('SELECT id, title, content, project_id FROM notes').all()) {
        const hay = `${n.title} ${n.content}`.toLowerCase();
        if (hay.includes(q.toLowerCase())) results.push({ type: 'note', id: n.id, title: n.title, snippet: n.content.slice(0, 160), score: 1 });
      }
      // Tasks
      for (const t of db.prepare('SELECT id, title, description, project_id FROM tasks').all()) {
        const hay = `${t.title} ${t.description}`.toLowerCase();
        if (hay.includes(q.toLowerCase())) results.push({ type: 'task', id: t.id, title: t.title, snippet: t.description?.slice(0, 160) || '', score: 0.9 });
      }
      // Projects
      for (const p of db.prepare('SELECT id, name, description FROM projects').all()) {
        const hay = `${p.name} ${p.description}`.toLowerCase();
        if (hay.includes(q.toLowerCase())) results.push({ type: 'project', id: p.id, title: p.name, snippet: p.description?.slice(0, 160) || '', score: 0.8 });
      }
      // Semantic via embeddings
      const embRows = db.prepare('SELECT source_type, source_id, content, vector FROM embeddings').all();
      for (const r of embRows) {
        if (!r.vector) continue;
        const vec = new Float32Array(r.vector.buffer, r.vector.byteOffset, r.vector.byteLength / 4);
        const sim = qVec.reduce((a, b, i) => a + b * vec[i], 0);
        if (sim > 0.4) results.push({ type: r.source_type, id: r.source_id, title: r.content.slice(0, 80), snippet: r.content.slice(80, 240), score: sim });
      }
      results.sort((a, b) => b.score - a.score);
      res.json(results.slice(0, +limit));
    } catch (e) {
      console.error('[search]', e);
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Dashboard Summary ----
  app.get('/api/dashboard', optionalAuth, (_, res) => {
    const projects = db.prepare('SELECT COUNT(*) c FROM projects WHERE status=\'active\'').get().c;
    const tasksTodo = db.prepare('SELECT COUNT(*) c FROM tasks WHERE status=\'todo\'').get().c;
    const tasksDoing = db.prepare('SELECT COUNT(*) c FROM tasks WHERE status=\'in_progress\'').get().c;
    const tasksDone = db.prepare('SELECT COUNT(*) c FROM tasks WHERE status=\'done\'').get().c;
    const notes = db.prepare('SELECT COUNT(*) c FROM notes').get().c;
    const eventsToday = db.prepare('SELECT COUNT(*) c FROM calendar_events WHERE start_time >= ? AND start_time < ?').get(Date.now(), Date.now() + 86400000).c;
    res.json({ projects, tasksTodo, tasksDoing, tasksDone, notes, eventsToday });
  });

  // ---- Workflows ----
  app.get('/api/workflows', optionalAuth, async (_, res) => {
    try {
      const list = await workflows.listWorkflows();
      res.json(list);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/workflows/templates', optionalAuth, async (_, res) => {
    try {
      res.json(workflows.getTemplates());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/workflows/node-types', optionalAuth, async (_, res) => {
    try {
      res.json(workflows.getNodeTypes());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/workflows/:id', optionalAuth, async (req, res) => {
    try {
      const workflow = await workflows.getWorkflow(req.params.id);
      if (!workflow) return res.status(404).json({ error: 'Not found' });
      res.json(workflow);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/workflows', optionalAuth, async (req, res) => {
    try {
      const workflow = await workflows.createWorkflow(req.body);
      res.json(workflow);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/workflows/:id', optionalAuth, async (req, res) => {
    try {
      const workflow = await workflows.updateWorkflow(req.params.id, req.body);
      res.json(workflow);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/workflows/:id', optionalAuth, async (req, res) => {
    try {
      await workflows.deleteWorkflow(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/workflows/:id/execute', optionalAuth, async (req, res) => {
    try {
      const { input } = req.body;
      const result = await workflows.executeWorkflow(req.params.id, input || {});
      res.json({ result });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/workflows/:id/executions', optionalAuth, async (req, res) => {
    try {
      const executions = await workflows.listExecutions(req.params.id, parseInt(req.query.limit) || 50);
      res.json(executions);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/workflows/executions/:id', optionalAuth, async (req, res) => {
    try {
      const execution = await workflows.getExecution(req.params.id);
      if (!execution) return res.status(404).json({ error: 'Not found' });
      res.json(execution);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Knowledge Graph ----
  app.get('/api/kg/stats', optionalAuth, async (_, res) => {
    try {
      const stats = await knowledgeGraph.getStats();
      res.json(stats);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/entities', optionalAuth, async (req, res) => {
    try {
      const { q, type, limit = 50, semantic = 'true' } = req.query;
      const entities = await knowledgeGraph.searchEntities(q, { type, limit: +limit, semantic: semantic === 'true' });
      res.json(entities);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/entities/:id', optionalAuth, async (req, res) => {
    try {
      const entity = await knowledgeGraph.getEntity(req.params.id);
      if (!entity) return res.status(404).json({ error: 'Not found' });
      res.json(entity);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/kg/entities', optionalAuth, async (req, res) => {
    try {
      const entity = await knowledgeGraph.createEntity(req.body);
      res.json(entity);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/kg/entities/:id', optionalAuth, async (req, res) => {
    try {
      const entity = await knowledgeGraph.updateEntity(req.params.id, req.body);
      res.json(entity);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/kg/entities/:id', optionalAuth, async (req, res) => {
    try {
      await knowledgeGraph.deleteEntity(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/entities/:id/neighbors', optionalAuth, async (req, res) => {
    try {
      const { depth = 1, maxNodes = 100, relationshipTypes } = req.query;
      const graph = await knowledgeGraph.getNeighbors(req.params.id, +depth, { maxNodes: +maxNodes, relationshipTypes: relationshipTypes?.split(',') });
      res.json(graph);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/entities/:id/observations', optionalAuth, async (req, res) => {
    try {
      const { limit = 50, semantic = 'false', q } = req.query;
      const observations = await knowledgeGraph.getObservations(req.params.id, { limit: +limit, semantic: semantic === 'true', query: q });
      res.json(observations);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/kg/entities/:id/observations', optionalAuth, async (req, res) => {
    try {
      const observation = await knowledgeGraph.addObservation(req.params.id, req.body.content, req.body);
      res.json(observation);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/relationships', optionalAuth, async (req, res) => {
    try {
      const { sourceId, targetId, type, limit = 100 } = req.query;
      if (sourceId) {
        const rels = await knowledgeGraph.getRelationships(sourceId, { type, limit: +limit });
        res.json(rels);
      } else if (targetId) {
        const rels = await knowledgeGraph.getRelationships(targetId, { type, limit: +limit, direction: 'incoming' });
        res.json(rels);
      } else {
        res.status(400).json({ error: 'sourceId or targetId required' });
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/kg/relationships', optionalAuth, async (req, res) => {
    try {
      const relationship = await knowledgeGraph.createRelationship(req.body);
      res.json(relationship);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/kg/relationships/:id', optionalAuth, async (req, res) => {
    try {
      await knowledgeGraph.deleteRelationship(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/path', optionalAuth, async (req, res) => {
    try {
      const { source, target, maxDepth = 4 } = req.query;
      if (!source || !target) return res.status(400).json({ error: 'source and target required' });
      const path = await knowledgeGraph.findPath(source, target, +maxDepth);
      res.json({ path });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/kg/extract', optionalAuth, async (req, res) => {
    try {
      const { text, sourceType = 'note', sourceId } = req.body;
      if (!text) return res.status(400).json({ error: 'text required' });
      const result = await knowledgeGraph.extractEntitiesFromText(text, sourceType, sourceId);
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/kg/entity-types', optionalAuth, async (_, res) => {
    res.json(ENTITY_TYPES);
  });

  app.get('/api/kg/relationship-types', optionalAuth, async (_, res) => {
    res.json(RELATIONSHIP_TYPES);
  });

  // ---- Focus Mode ----
  app.get('/api/focus/session-types', optionalAuth, async (_, res) => {
    try {
      res.json(focusManager.getSessionTypes());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/focus/sounds', optionalAuth, async (_, res) => {
    try {
      res.json(focusManager.getSounds());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1; // Default to user 1 for demo
      const session = await focusManager.startSession(userId, req.body);
      res.json(session);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get('/api/focus/sessions', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const { limit = 50, status, startDate, endDate } = req.query;
      const sessions = await focusManager.getHistory(userId, { limit: +limit, status, startDate, endDate });
      res.json(sessions);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/focus/sessions/:id', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.getSession(req.params.id);
      if (!session) return res.status(404).json({ error: 'Not found' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/focus/sessions/:id', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.updateSession(req.params.id, req.body);
      res.json(session);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/pause', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.pauseSession(req.params.id);
      if (!session) return res.status(400).json({ error: 'Cannot pause' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/resume', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.resumeSession(req.params.id);
      if (!session) return res.status(400).json({ error: 'Cannot resume' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/skip', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.skipPhase(req.params.id);
      if (!session) return res.status(400).json({ error: 'Cannot skip this session' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/complete', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.completeSession(req.params.id);
      if (!session) return res.status(400).json({ error: 'Cannot complete' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/cancel', optionalAuth, async (req, res) => {
    try {
      const session = await focusManager.cancelSession(req.params.id);
      if (!session) return res.status(400).json({ error: 'Cannot cancel' });
      res.json(session);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/focus/sessions/:id/blocks', optionalAuth, async (req, res) => {
    try {
      const blocks = await focusManager.getBlocks(req.params.id);
      res.json(blocks);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/blocks', optionalAuth, async (req, res) => {
    try {
      const { type, target, action } = req.body;
      const block = await focusManager.addBlock(req.params.id, type, target, action);
      res.json(block);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/focus/blocks/:id', optionalAuth, async (req, res) => {
    try {
      await focusManager.removeBlock(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/focus/sessions/:id/sound', optionalAuth, async (req, res) => {
    try {
      const { soundId, volume } = req.body;
      const sound = await focusManager.setSound(req.params.id, soundId, volume);
      if (!sound) return res.status(400).json({ error: 'Invalid sound' });
      res.json(sound);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/focus/analytics', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const { days = 30 } = req.query;
      const analytics = await focusManager.getAnalytics(userId, +days);
      res.json(analytics);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/focus/stats', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const stats = await focusManager.getStats(userId);
      res.json(stats);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Command Palette ----
  app.get('/api/palette/commands', optionalAuth, async (req, res) => {
    try {
      const { q, category, limit = 50 } = req.query;
      const results = commandPalette.searchCommands(q || '', { category, limit: +limit });
      res.json(results);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/palette/categories', optionalAuth, async (_, res) => {
    try {
      res.json(COMMAND_CATEGORIES);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/palette/execute', optionalAuth, async (req, res) => {
    try {
      const { commandId, args } = req.body;
      if (!commandId) return res.status(400).json({ error: 'commandId required' });
      const result = await commandPalette.executeCommand(commandId, args || {}, { userId: req.user?.id });
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/palette/history', optionalAuth, async (req, res) => {
    try {
      const { limit = 50 } = req.query;
      res.json(commandPalette.getHistory(+limit));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/palette/commands', optionalAuth, async (req, res) => {
    try {
      const command = await commandPalette.createCommand(req.body);
      res.json(command);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/palette/commands/:id', optionalAuth, async (req, res) => {
    try {
      const command = await commandPalette.updateCommand(req.params.id, req.body);
      res.json(command);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/palette/commands/:id', optionalAuth, async (req, res) => {
    try {
      await commandPalette.deleteCommand(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/palette/macros', optionalAuth, async (req, res) => {
    try {
      const macro = await commandPalette.createMacro(req.body);
      res.json(macro);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/palette/macros/:id', optionalAuth, async (req, res) => {
    try {
      const macro = await commandPalette.updateMacro(req.params.id, req.body);
      res.json(macro);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/palette/macros/:id', optionalAuth, async (req, res) => {
    try {
      await commandPalette.deleteMacro(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/palette/chains', optionalAuth, async (req, res) => {
    try {
      const chain = await commandPalette.createChain(req.body);
      res.json(chain);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/palette/chains/:id', optionalAuth, async (req, res) => {
    try {
      const chain = await commandPalette.updateChain(req.params.id, req.body);
      res.json(chain);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/palette/chains/:id', optionalAuth, async (req, res) => {
    try {
      await commandPalette.deleteChain(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- AI Memory System ----
  app.get('/api/memory/stats', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const stats = await memorySystem.getStats(userId);
      res.json(stats);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Working memory
  app.post('/api/memory/working', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const { key, value, ttl } = req.body;
      if (!key) return res.status(400).json({ error: 'key required' });
      const result = await memorySystem.setWorkingMemory(userId, key, value, ttl);
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/memory/working/:key', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const value = await memorySystem.getWorkingMemory(userId, req.params.key);
      if (value === null) return res.status(404).json({ error: 'Not found' });
      res.json({ key: req.params.key, value });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/memory/working', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      await memorySystem.clearWorkingMemory(userId);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Memory types
  app.get('/api/memory/types', optionalAuth, async (_, res) => {
    res.json(MEMORY_TYPES);
  });

  app.get('/api/memory/importance', optionalAuth, async (_, res) => {
    res.json(IMPORTANCE);
  });

  app.get('/api/memory', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const { q, type, limit = 20, minSimilarity = 0.3, importanceMin = 0 } = req.query;
      const memories = await memorySystem.searchMemories(userId, q, { type, limit: +limit, minSimilarity: +minSimilarity, importanceMin: +importanceMin });
      res.json(memories);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/memory/:id', optionalAuth, async (req, res) => {
    try {
      const memory = await memorySystem.getMemory(req.params.id);
      if (!memory) return res.status(404).json({ error: 'Not found' });
      await memorySystem.recordAccess(req.params.id);
      res.json(memory);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/memory', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const memory = await memorySystem.createMemory(userId, req.body);
      res.json(memory);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/memory/:id', optionalAuth, async (req, res) => {
    try {
      const memory = await memorySystem.updateMemory(req.params.id, req.body);
      res.json(memory);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/memory/:id', optionalAuth, async (req, res) => {
    try {
      await memorySystem.deleteMemory(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/memory/:id/related', optionalAuth, async (req, res) => {
    try {
      const { depth = 2, maxNodes = 50 } = req.query;
      const graph = await memorySystem.getRelated(req.params.id, +depth, +maxNodes);
      res.json(graph);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/memory/consolidate', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const { strategy = 'summarize', maxMemories = 10, minSimilarity = 0.7 } = req.body;
      const results = await memorySystem.consolidate(userId, { strategy, maxMemories, minSimilarity });
      res.json(results);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/memory/link', optionalAuth, async (req, res) => {
    try {
      const { sourceId, targetId, type = 'related', strength = 1.0 } = req.body;
      if (!sourceId || !targetId) return res.status(400).json({ error: 'sourceId and targetId required' });
      const link = await memorySystem.linkMemories(sourceId, targetId, type, strength);
      res.json(link);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Dashboards ----
  app.get('/api/dashboards', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const dashboards = await dashboardManager.getDashboards(userId);
      res.json(dashboards);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/dashboards/presets', optionalAuth, async (_, res) => {
    try {
      res.json(dashboardManager.getLayoutPresets());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/dashboards/widget-types', optionalAuth, async (_, res) => {
    try {
      res.json(dashboardManager.getWidgetTypes());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/dashboards/widget-categories', optionalAuth, async (_, res) => {
    try {
      res.json(dashboardManager.getWidgetCategories());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Registered before /api/dashboards/:id so "stats" is not read as an id.
  app.get('/api/dashboards/stats', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const stats = await dashboardManager.getStats(userId);
      res.json(stats);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/dashboards/:id', optionalAuth, async (req, res) => {
    try {
      const dashboard = await dashboardManager.getDashboard(req.params.id);
      if (!dashboard) return res.status(404).json({ error: 'Not found' });
      res.json(dashboard);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/dashboards', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const dashboard = await dashboardManager.createDashboard(userId, req.body);
      res.json(dashboard);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/dashboards/:id', optionalAuth, async (req, res) => {
    try {
      const dashboard = await dashboardManager.updateDashboard(req.params.id, req.body);
      res.json(dashboard);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/dashboards/:id', optionalAuth, async (req, res) => {
    try {
      await dashboardManager.deleteDashboard(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/dashboards/:id/apply-preset', optionalAuth, async (req, res) => {
    try {
      const { presetId } = req.body;
      if (!presetId) return res.status(400).json({ error: 'presetId required' });
      const dashboard = dashboardManager.applyPreset(req.params.id, presetId);
      res.json(dashboard);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/dashboards/:id/export', optionalAuth, async (req, res) => {
    try {
      const exported = await dashboardManager.exportDashboard(req.params.id);
      res.json(exported);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/dashboards/import', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const dashboard = await dashboardManager.importDashboard(userId, req.body);
      res.json(dashboard);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // Widget management
  app.post('/api/dashboards/:id/widgets', optionalAuth, async (req, res) => {
    try {
      const widget = await dashboardManager.addWidget(req.params.id, req.body);
      res.json(widget);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/dashboards/:dashboardId/widgets/:widgetId', optionalAuth, async (req, res) => {
    try {
      const widget = await dashboardManager.updateWidget(req.params.widgetId, req.body);
      res.json(widget);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/dashboards/:dashboardId/widgets/:widgetId', optionalAuth, async (req, res) => {
    try {
      await dashboardManager.removeWidget(req.params.widgetId);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Natural Language Query ----
  app.get('/api/nl-query/types', optionalAuth, async (_, res) => {
    try {
      res.json(QUERY_TYPES);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/nl-query/translate', optionalAuth, async (req, res) => {
    try {
      const { query, type = 'sql', context } = req.body;
      if (!query) return res.status(400).json({ error: 'query required' });
      
      if (type === 'sql') {
        const sql = await nlQuery.translateToSQL(query, context);
        res.json({ type: 'sql', query: sql });
      } else {
        const query = await nlQuery.translateToNoSQL(query, context);
        res.json({ type: 'nosql', query });
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/nl-query/execute', optionalAuth, async (req, res) => {
    try {
      const { query, type = 'sql', context, userId } = req.body;
      if (!query) return res.status(400).json({ error: 'query required' });
      
      const result = await nlQuery.query(query, { type, context, userId: userId || req.user?.id || 1 });
      nlQuery.addToHistory(query, type, result);
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/nl-query/suggest', optionalAuth, async (req, res) => {
    try {
      const { partial } = req.body;
      if (!partial) return res.status(400).json({ error: 'partial query required' });
      const suggestions = await nlQuery.getSuggestions(partial);
      res.json(suggestions);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/nl-query/explain', optionalAuth, async (req, res) => {
    try {
      const { sql } = req.body;
      if (!sql) return res.status(400).json({ error: 'sql required' });
      const explanation = await nlQuery.explainQuery(sql);
      res.json({ explanation });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/nl-query/validate', optionalAuth, async (req, res) => {
    try {
      const { sql } = req.body;
      if (!sql) return res.status(400).json({ error: 'sql required' });
      const validation = await nlQuery.validateQuery(sql);
      res.json(validation);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/nl-query/history', optionalAuth, async (req, res) => {
    try {
      const { limit = 50 } = req.query;
      res.json(nlQuery.getHistory(+limit));
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/nl-query/schema', optionalAuth, async (_, res) => {
    try {
      res.json({ schema: SCHEMA_CONTEXT });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- AI Agents ----
  app.get('/api/agents/types', optionalAuth, async (_, res) => {
    try {
      res.json(agentSystem.getAgentTypes());
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agents', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const agents = await agentSystem.listAgents(userId);
      res.json(agents);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agents/:id', optionalAuth, async (req, res) => {
    try {
      const agent = await agentSystem.getAgent(req.params.id);
      if (!agent) return res.status(404).json({ error: 'Not found' });
      res.json(agent);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/agents', optionalAuth, async (req, res) => {
    try {
      const userId = req.user?.id || 1;
      const agent = await agentSystem.createAgent(userId, req.body);
      res.json(agent);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.patch('/api/agents/:id', optionalAuth, async (req, res) => {
    try {
      const agent = await agentSystem.updateAgent(req.params.id, req.body);
      res.json(agent);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/agents/:id', optionalAuth, async (req, res) => {
    try {
      await agentSystem.deleteAgent(req.params.id);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/agents/:id/run', optionalAuth, async (req, res) => {
    try {
      const { goal, context } = req.body;
      if (!goal) return res.status(400).json({ error: 'goal required' });
      const result = await agentSystem.runAgent(req.params.id, goal, { context });
      res.json(result);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agents/:id/runs', optionalAuth, async (req, res) => {
    try {
      const { limit = 50 } = req.query;
      const runs = await agentSystem.getAgentRuns(req.params.id, +limit);
      res.json(runs);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agents/runs/:id', optionalAuth, async (req, res) => {
    try {
      const run = await agentSystem.getRun(req.params.id);
      if (!run) return res.status(404).json({ error: 'Not found' });
      res.json(run);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agents/:id/memory', optionalAuth, async (req, res) => {
    try {
      const { key } = req.query;
      if (key) {
        const value = await agentSystem.getMemory(req.params.id, key);
        res.json({ key, value });
      } else {
        res.status(400).json({ error: 'key required' });
      }
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/agents/:id/memory', optionalAuth, async (req, res) => {
    try {
      const { key, value, ttl } = req.body;
      if (!key) return res.status(400).json({ error: 'key required' });
      await agentSystem.setMemory(req.params.id, key, value, ttl);
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  // ---- Cleanup expired sessions (run periodically) ----
  const sessionCleanup = setInterval(() => {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  }, 60 * 60 * 1000); // Every hour
  // Do not keep a test process (or a shutdown) alive just for this timer.
  sessionCleanup.unref?.();
}