// plugins/core-tools/index.js — Built-in core tool implementations
import db from '../../server/db.js';

const tools = [
  // Project tools
  {
    name: 'create_project',
    description: 'Create a new project',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        description: { type: 'string', description: 'Project description' },
        color: { type: 'string', description: 'Hex color', default: '#3b82f6' },
        icon: { type: 'string', description: 'Icon name', default: 'folder' },
      },
      required: ['name'],
    },
    handler: async ({ name, description, color, icon }) => {
      const r = db.prepare('INSERT INTO projects (name, description, color, icon) VALUES (?,?,?,?)')
        .run(name, description || '', color || '#3b82f6', icon || 'folder');
      return { id: r.lastInsertRowid, name, description, color, icon, status: 'active' };
    },
  },
  {
    name: 'list_projects',
    description: 'List all projects with task counts',
    schema: { type: 'object', properties: { status: { type: 'string', enum: ['active', 'archived', 'all'] } } },
    handler: async ({ status = 'active' }) => {
      let sql = 'SELECT * FROM projects';
      if (status !== 'all') sql += ` WHERE status='${status}'`;
      sql += ' ORDER BY updated_at DESC';
      const projects = db.prepare(sql).all();
      for (const p of projects) {
        p.taskCounts = db.prepare('SELECT status, COUNT(*) c FROM tasks WHERE project_id = ? GROUP BY status').all(p.id);
      }
      return projects;
    },
  },
  {
    name: 'update_project',
    description: 'Update a project',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        name: { type: 'string' },
        description: { type: 'string' },
        color: { type: 'string' },
        icon: { type: 'string' },
        status: { type: 'string', enum: ['active', 'archived'] },
      },
      required: ['id'],
    },
    handler: async ({ id, ...fields }) => {
      const updates = [], vals = [];
      for (const [k, v] of Object.entries(fields)) { updates.push(`${k}=?`); vals.push(v); }
      updates.push('updated_at=strftime(\'%s\',\'now\')');
      vals.push(id);
      db.prepare(`UPDATE projects SET ${updates.join(',')} WHERE id=?`).run(...vals);
      return { ok: true };
    },
  },
  {
    name: 'delete_project',
    description: 'Delete a project',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => { db.prepare('DELETE FROM projects WHERE id=?').run(id); return { ok: true }; },
  },

  // Task tools
  {
    name: 'create_task',
    description: 'Create a task',
    schema: {
      type: 'object',
      properties: {
        project_id: { type: 'integer' },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'integer', default: 0 },
        due_date: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
      },
      required: ['title'],
    },
    handler: async ({ project_id, title, description, priority, due_date, tags }) => {
      const r = db.prepare('INSERT INTO tasks (project_id, title, description, priority, due_date, tags) VALUES (?,?,?,?,?,?)')
        .run(project_id || null, title, description || '', priority || 0, due_date || null, JSON.stringify(tags || []));
      return { id: r.lastInsertRowid, project_id, title, description, priority, due_date, tags, status: 'todo' };
    },
  },
  {
    name: 'list_tasks',
    description: 'List tasks with filters',
    schema: {
      type: 'object',
      properties: {
        project_id: { type: 'integer' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done', 'all'] },
        limit: { type: 'integer', default: 50 },
      },
    },
    handler: async ({ project_id, status = 'all', limit = 50 }) => {
      let sql = 'SELECT * FROM tasks WHERE 1=1', params = [];
      if (project_id) { sql += ' AND project_id=?'; params.push(project_id); }
      if (status !== 'all') { sql += ' AND status=?'; params.push(status); }
      sql += ' ORDER BY priority DESC, created_at LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params);
    },
  },
  {
    name: 'update_task',
    description: 'Update a task',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        project_id: { type: 'integer' },
        title: { type: 'string' },
        description: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'done'] },
        priority: { type: 'integer' },
        due_date: { type: 'integer' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['id'],
    },
    handler: async ({ id, ...fields }) => {
      const updates = [], vals = [];
      for (const [k, v] of Object.entries(fields)) { updates.push(`${k}=?`); vals.push(k === 'tags' ? JSON.stringify(v) : v); }
      updates.push('updated_at=strftime(\'%s\',\'now\')');
      vals.push(id);
      db.prepare(`UPDATE tasks SET ${updates.join(',')} WHERE id=?`).run(...vals);
      return { ok: true };
    },
  },
  {
    name: 'delete_task',
    description: 'Delete a task',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => { db.prepare('DELETE FROM tasks WHERE id=?').run(id); return { ok: true }; },
  },

  // Note tools
  {
    name: 'create_note',
    description: 'Create a note',
    schema: {
      type: 'object',
      properties: {
        project_id: { type: 'integer' },
        title: { type: 'string' },
        content: { type: 'string', default: '' },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
      },
      required: ['title'],
    },
    handler: async ({ project_id, title, content, tags }) => {
      const r = db.prepare('INSERT INTO notes (project_id, title, content, tags) VALUES (?,?,?,?)')
        .run(project_id || null, title, content || '', JSON.stringify(tags || []));
      return { id: r.lastInsertRowid, project_id, title, content, tags };
    },
  },
  {
    name: 'list_notes',
    description: 'List notes',
    schema: { type: 'object', properties: { project_id: { type: 'integer' }, limit: { type: 'integer', default: 50 } } },
    handler: async ({ project_id, limit = 50 }) => {
      let sql = 'SELECT * FROM notes WHERE 1=1', params = [];
      if (project_id) { sql += ' AND project_id=?'; params.push(project_id); }
      sql += ' ORDER BY updated_at DESC LIMIT ?';
      params.push(limit);
      return db.prepare(sql).all(...params);
    },
  },
  {
    name: 'update_note',
    description: 'Update a note',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        project_id: { type: 'integer' },
        title: { type: 'string' },
        content: { type: 'string' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['id'],
    },
    handler: async ({ id, ...fields }) => {
      const updates = [], vals = [];
      for (const [k, v] of Object.entries(fields)) { updates.push(`${k}=?`); vals.push(k === 'tags' ? JSON.stringify(v) : v); }
      updates.push('updated_at=strftime(\'%s\',\'now\')');
      vals.push(id);
      db.prepare(`UPDATE notes SET ${updates.join(',')} WHERE id=?`).run(...vals);
      return { ok: true };
    },
  },
  {
    name: 'delete_note',
    description: 'Delete a note',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => { db.prepare('DELETE FROM notes WHERE id=?').run(id); return { ok: true }; },
  },

  // Calendar tools
  {
    name: 'create_event',
    description: 'Create a calendar event',
    schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        start_time: { type: 'integer' },
        end_time: { type: 'integer' },
        all_day: { type: 'boolean', default: false },
        color: { type: 'string', default: '#3b82f6' },
      },
      required: ['title', 'start_time', 'end_time'],
    },
    handler: async ({ title, description, start_time, end_time, all_day, color }) => {
      const r = db.prepare('INSERT INTO calendar_events (title, description, start_time, end_time, all_day, color) VALUES (?,?,?,?,?,?)')
        .run(title, description || '', start_time, end_time, all_day ? 1 : 0, color || '#3b82f6');
      return { id: r.lastInsertRowid, title, description, start_time, end_time, all_day, color };
    },
  },
  {
    name: 'list_events',
    description: 'List calendar events in a range',
    schema: { type: 'object', properties: { start: { type: 'integer' }, end: { type: 'integer' } } },
    handler: async ({ start, end }) => {
      let sql = 'SELECT * FROM calendar_events WHERE 1=1', params = [];
      if (start) { sql += ' AND end_time >= ?'; params.push(start); }
      if (end) { sql += ' AND start_time <= ?'; params.push(end); }
      sql += ' ORDER BY start_time';
      return db.prepare(sql).all(...params);
    },
  },
  {
    name: 'update_event',
    description: 'Update a calendar event',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        title: { type: 'string' },
        description: { type: 'string' },
        start_time: { type: 'integer' },
        end_time: { type: 'integer' },
        all_day: { type: 'boolean' },
        color: { type: 'string' },
      },
      required: ['id'],
    },
    handler: async ({ id, ...fields }) => {
      const updates = [], vals = [];
      for (const [k, v] of Object.entries(fields)) { updates.push(`${k}=?`); vals.push(k === 'all_day' ? (v ? 1 : 0) : v); }
      vals.push(id);
      db.prepare(`UPDATE calendar_events SET ${updates.join(',')} WHERE id=?`).run(...vals);
      return { ok: true };
    },
  },
  {
    name: 'delete_event',
    description: 'Delete a calendar event',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => { db.prepare('DELETE FROM calendar_events WHERE id=?').run(id); return { ok: true }; },
  },

  // Search tool
  {
    name: 'search_workspace',
    description: 'Search across notes, tasks, projects (keyword + semantic)',
    schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        limit: { type: 'integer', default: 20 },
      },
      required: ['query'],
    },
    handler: async ({ query, limit = 20 }) => {
      const results = [];
      // Keyword search
      for (const n of db.prepare('SELECT id, title, content, project_id FROM notes').all()) {
        if (`${n.title} ${n.content}`.toLowerCase().includes(query.toLowerCase())) {
          results.push({ type: 'note', id: n.id, title: n.title, snippet: n.content.slice(0, 160), score: 1 });
        }
      }
      for (const t of db.prepare('SELECT id, title, description, project_id FROM tasks').all()) {
        if (`${t.title} ${t.description || ''}`.toLowerCase().includes(query.toLowerCase())) {
          results.push({ type: 'task', id: t.id, title: t.title, snippet: t.description?.slice(0, 160) || '', score: 0.9 });
        }
      }
      for (const p of db.prepare('SELECT id, name, description FROM projects').all()) {
        if (`${p.name} ${p.description || ''}`.toLowerCase().includes(query.toLowerCase())) {
          results.push({ type: 'project', id: p.id, title: p.name, snippet: p.description?.slice(0, 160) || '', score: 0.8 });
        }
      }
      results.sort((a, b) => b.score - a.score);
      return results.slice(0, limit);
    },
  },

  // Sustainability tools
  {
    name: 'log_sustainability',
    description: 'Log carbon/energy data for a date',
    schema: {
      type: 'object',
      properties: {
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        carbon_footprint: { type: 'number', default: 0 },
        energy_kwh: { type: 'number', default: 0 },
        notes: { type: 'string' },
      },
      required: ['date'],
    },
    handler: async ({ date, carbon_footprint, energy_kwh, notes }) => {
      db.prepare('INSERT OR REPLACE INTO sustainability_log (date, carbon_footprint, energy_kwh, notes) VALUES (?,?,?,?)')
        .run(date, carbon_footprint || 0, energy_kwh || 0, notes || '');
      return { ok: true, date, carbon_footprint, energy_kwh };
    },
  },
  {
    name: 'get_sustainability',
    description: 'Get sustainability logs for a range',
    schema: { type: 'object', properties: { days: { type: 'integer', default: 30 } } },
    handler: async ({ days = 30 }) => {
      const cutoff = Date.now() - days * 86400000;
      return db.prepare('SELECT * FROM sustainability_log WHERE created_at >= ? ORDER BY date').all(cutoff);
    },
  },

  // Backup tools
  {
    name: 'create_backup',
    description: 'Record a backup entry',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        path: { type: 'string' },
        size: { type: 'integer' },
        tables: { type: 'string', default: 'all' },
      },
      required: ['name', 'path'],
    },
    handler: async ({ name, path, size, tables }) => {
      const r = db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)')
        .run(name, path, size || 0, tables || 'all');
      return { id: r.lastInsertRowid, name, path, size, tables };
    },
  },
  {
    name: 'list_backups',
    description: 'List backups',
    schema: { type: 'object', properties: {} },
    handler: async () => db.prepare('SELECT * FROM backups ORDER BY created_at DESC').all(),
  },

  // Developer Vault tools
  {
    name: 'vault_add',
    description: 'Add a secret to the developer vault',
    schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        type: { type: 'string', enum: ['ssh', 'api_key', 'token', 'cert', 'password', 'note'] },
        value: { type: 'string' },
        metadata: { type: 'object', default: {} },
        tags: { type: 'array', items: { type: 'string' }, default: [] },
      },
      required: ['name', 'type', 'value'],
    },
    handler: async ({ name, type, value, metadata, tags }) => {
      const r = db.prepare('INSERT INTO developer_vault (name, type, value, metadata, tags) VALUES (?,?,?,?,?)')
        .run(name, type, value, JSON.stringify(metadata || {}), JSON.stringify(tags || []));
      return { id: r.lastInsertRowid, name, type };
    },
  },
  {
    name: 'vault_list',
    description: 'List vault entries (without values)',
    schema: { type: 'object', properties: {} },
    handler: async () => db.prepare('SELECT id, name, type, metadata, tags, created_at, updated_at FROM developer_vault ORDER BY updated_at DESC').all(),
  },
  {
    name: 'vault_get',
    description: 'Get a vault entry with its value',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => db.prepare('SELECT * FROM developer_vault WHERE id=?').get(id),
  },
  {
    name: 'vault_update',
    description: 'Update a vault entry',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'integer' },
        name: { type: 'string' },
        type: { type: 'string' },
        value: { type: 'string' },
        metadata: { type: 'object' },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['id'],
    },
    handler: async ({ id, ...fields }) => {
      const updates = [], vals = [];
      for (const [k, v] of Object.entries(fields)) { updates.push(`${k}=?`); vals.push(k === 'metadata' || k === 'tags' ? JSON.stringify(v) : v); }
      updates.push('updated_at=strftime(\'%s\',\'now\')');
      vals.push(id);
      db.prepare(`UPDATE developer_vault SET ${updates.join(',')} WHERE id=?`).run(...vals);
      return { ok: true };
    },
  },
  {
    name: 'vault_delete',
    description: 'Delete a vault entry',
    schema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    handler: async ({ id }) => { db.prepare('DELETE FROM developer_vault WHERE id=?').run(id); return { ok: true }; },
  },

  // Settings
  {
    name: 'get_settings',
    description: 'Get all settings',
    schema: { type: 'object', properties: {} },
    handler: async () => {
      const rows = db.prepare('SELECT key, value FROM settings').all();
      return Object.fromEntries(rows.map(r => [r.key, JSON.parse(r.value)]));
    },
  },
  {
    name: 'set_settings',
    description: 'Update settings',
    schema: { type: 'object', properties: { settings: { type: 'object' } }, required: ['settings'] },
    handler: async ({ settings }) => {
      for (const [k, v] of Object.entries(settings)) {
        db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)').run(k, JSON.stringify(v));
      }
      return { ok: true };
    },
  },
];

export default { tools };