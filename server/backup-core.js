// backup-core.js — Backup/export logic with an injected database handle
// Kept free of the app-wide DB import so it can be unit-tested against a temp DB.
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, statSync, unlinkSync, existsSync, readFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_BACKUP_DIR = process.env.NEXDESK_BACKUP_DIR || path.join(__dirname, '..', 'data', 'backups');
export const BACKUP_TYPES = ['sqlite', 'json', 'markdown'];
export const BACKUP_FREQUENCIES = ['disabled', 'daily', 'weekly', 'monthly'];

// Auth state is not workspace data: never include it in export/restore.
const SYSTEM_TABLES = new Set(['users', 'sessions']);
// Backup records are operational metadata pointing at files on this machine;
// restoring them from a snapshot would resurrect stale paths.
const RESTORE_EXCLUDED_TABLES = new Set([...SYSTEM_TABLES, 'backups']);
const FREQUENCY_MS = { daily: 86400000, weekly: 7 * 86400000, monthly: 30 * 86400000 };
const EXTENSIONS = { sqlite: 'db', json: 'json', markdown: 'md' };

export function listTables(database) {
  return database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(r => r.name);
}

function hasTable(database, name) {
  return !!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function parseTables(spec, available) {
  if (!spec || spec === 'all') return available;
  const wanted = String(spec).split(',').map(s => s.trim()).filter(Boolean);
  const unknown = wanted.filter(t => !available.includes(t));
  if (unknown.length) throw new Error(`Unknown table(s): ${unknown.join(', ')}`);
  return wanted;
}

function serializeValue(value) {
  // node:sqlite returns BLOB columns as Uint8Array; JSON needs a reversible form.
  if (value instanceof Uint8Array) return { __nexdesk_blob: Buffer.from(value).toString('base64') };
  return value;
}

export function deserializeValue(value) {
  if (value && typeof value === 'object' && typeof value.__nexdesk_blob === 'string') {
    return Buffer.from(value.__nexdesk_blob, 'base64');
  }
  if (value && typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export function exportJSON({ database, tables = 'all' } = {}) {
  if (!database) throw new Error('database is required');
  const available = listTables(database).filter(t => !SYSTEM_TABLES.has(t));
  const selected = parseTables(tables, available);
  const data = {};
  for (const table of selected) {
    const rows = database.prepare(`SELECT * FROM "${table}"`).all();
    data[table] = rows.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, serializeValue(v)])));
  }
  return {
    meta: { app: 'NexDesk', format: 'nexdesk-export', version: 1, exportedAt: new Date().toISOString(), tables: selected },
    data,
  };
}

export function exportMarkdown({ database } = {}) {
  if (!database) throw new Error('database is required');
  const lines = ['# NexDesk workspace export', '', `Generated ${new Date().toISOString()}`, ''];
  const table = (name) => hasTable(database, name);

  if (table('projects')) {
    const projects = database.prepare('SELECT * FROM projects ORDER BY created_at').all();
    for (const project of projects) {
      lines.push(`## Project: ${project.name}`, '');
      if (project.description) lines.push(`> ${project.description}`, '');
      if (table('tasks')) {
        const tasks = database.prepare('SELECT * FROM tasks WHERE project_id = ? ORDER BY status, priority DESC').all(project.id);
        if (tasks.length) {
          lines.push('### Tasks', '');
          for (const task of tasks) {
            const box = task.status === 'done' ? 'x' : ' ';
            const due = task.due_date ? ` (due ${new Date(task.due_date).toISOString().slice(0, 10)})` : '';
            lines.push(`- [${box}] **${task.title}**${due}${task.description ? ` — ${task.description}` : ''}`);
          }
          lines.push('');
        }
      }
      if (table('notes')) {
        const notes = database.prepare('SELECT * FROM notes WHERE project_id = ? ORDER BY updated_at DESC').all(project.id);
        for (const note of notes) {
          lines.push(`### Note: ${note.title}`, '', note.content || '', '');
        }
      }
    }
  }

  if (table('tasks')) {
    const loose = database.prepare('SELECT * FROM tasks WHERE project_id IS NULL ORDER BY status, priority DESC').all();
    if (loose.length) {
      lines.push('## Inbox tasks', '');
      for (const task of loose) {
        lines.push(`- [${task.status === 'done' ? 'x' : ' '}] ${task.title}${task.description ? ` — ${task.description}` : ''}`);
      }
      lines.push('');
    }
  }
  if (table('notes')) {
    const loose = database.prepare('SELECT * FROM notes WHERE project_id IS NULL ORDER BY updated_at DESC').all();
    for (const note of loose) {
      lines.push(`## Note: ${note.title}`, '', note.content || '', '');
    }
  }
  if (table('calendar_events')) {
    const events = database.prepare('SELECT * FROM calendar_events ORDER BY start_time').all();
    if (events.length) {
      lines.push('## Calendar', '');
      for (const event of events) {
        const when = new Date(event.start_time).toISOString().replace('T', ' ').slice(0, 16);
        lines.push(`- **${when}** ${event.title}${event.description ? ` — ${event.description}` : ''}`);
      }
      lines.push('');
    }
  }
  if (table('sustainability_log')) {
    const logs = database.prepare('SELECT * FROM sustainability_log ORDER BY date DESC LIMIT 366').all();
    if (logs.length) {
      lines.push('## Sustainability log', '', '| Date | CO₂ (kg) | Energy (kWh) | Notes |', '| --- | --- | --- | --- |');
      for (const log of logs) {
        lines.push(`| ${log.date} | ${log.carbon_footprint || 0} | ${log.energy_kwh || 0} | ${(log.notes || '').replace(/\|/g, '\\|')} |`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

function timestampSlug(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function isInside(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function createBackupService({ database, dir = DEFAULT_BACKUP_DIR, now = () => Date.now() } = {}) {
  if (!database) throw new Error('database is required');

  function listBackups() {
    return database.prepare('SELECT * FROM backups ORDER BY created_at DESC').all();
  }

  function getBackup(id) {
    return database.prepare('SELECT * FROM backups WHERE id = ?').get(id) || null;
  }

  // Resolve a backup record to a file that is safe to serve or open: it must
  // exist and live inside the configured backup folder.
  function getBackupFile(id) {
    const record = getBackup(id);
    if (!record) throw new Error('Backup not found');
    if (!record.path || !existsSync(record.path)) throw new Error('Backup file is missing from disk');
    if (!isInside(dir, record.path)) throw new Error('Backup file is outside the backup folder');
    return record;
  }

  function createBackup({ name, type = 'sqlite', tables = 'all' } = {}) {
    if (!BACKUP_TYPES.includes(type)) throw new Error(`Unsupported backup type: ${type}. Use one of ${BACKUP_TYPES.join(', ')}`);
    mkdirSync(dir, { recursive: true });

    const stamp = timestampSlug(new Date(now()));
    const suffix = randomBytes(3).toString('hex');
    const filename = `nexdesk-${stamp}-${suffix}.${EXTENSIONS[type]}`;
    const target = path.join(dir, filename);

    if (type === 'sqlite') {
      // VACUUM INTO produces a consistent snapshot even while the DB is in WAL mode.
      database.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    } else if (type === 'json') {
      writeFileSync(target, JSON.stringify(exportJSON({ database, tables }), null, 2), 'utf8');
    } else {
      writeFileSync(target, exportMarkdown({ database }), 'utf8');
    }

    const size = statSync(target).size;
    const label = name?.trim() || `${type === 'sqlite' ? 'SQLite' : type === 'json' ? 'JSON' : 'Markdown'} backup ${new Date(now()).toLocaleString()}`;
    const result = database.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)')
      .run(label, target, size, type === 'sqlite' ? 'all' : tables);
    return getBackup(Number(result.lastInsertRowid));
  }

  function deleteBackup(id) {
    const record = getBackup(id);
    if (!record) return { ok: false, error: 'Not found' };
    let fileRemoved = false;
    if (record.path && existsSync(record.path) && isInside(dir, record.path)) {
      unlinkSync(record.path);
      fileRemoved = true;
    }
    database.prepare('DELETE FROM backups WHERE id = ?').run(id);
    return { ok: true, fileRemoved, path: record.path };
  }

  // Read a backup file back into an importable payload. SQLite snapshots are
  // read with a separate read-only connection so the live database is never
  // swapped underneath running requests.
  function readRestorePayload(id) {
    const record = getBackupFile(id);

    const extension = path.extname(record.path).toLowerCase();
    if (extension === '.md') {
      throw new Error('Markdown backups are human-readable only and cannot be restored. Use a SQLite or JSON backup.');
    }

    if (extension === '.json') {
      let payload;
      try {
        payload = JSON.parse(readFileSync(record.path, 'utf8'));
      } catch {
        throw new Error('Backup file is not valid JSON');
      }
      if (!payload || typeof payload.data !== 'object' || payload.data === null) {
        throw new Error('Invalid JSON backup: expected { data: { table: rows } }');
      }
      if (payload.meta?.app && payload.meta.app !== 'NexDesk') {
        throw new Error(`Unsupported backup from ${payload.meta.app}`);
      }
      const data = Object.fromEntries(Object.entries(payload.data).filter(([table]) => !RESTORE_EXCLUDED_TABLES.has(table)));
      return { type: 'json', payload: { ...payload, data } };
    }

    if (extension !== '.db') throw new Error(`Unsupported backup file type: ${extension || 'unknown'}`);

    const snapshot = new DatabaseSync(record.path, { readOnly: true });
    try {
      const tables = listTables(snapshot).filter(table => !RESTORE_EXCLUDED_TABLES.has(table));
      const data = {};
      for (const table of tables) {
        const rows = snapshot.prepare(`SELECT * FROM "${table}"`).all();
        data[table] = rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, serializeValue(value)])));
      }
      return {
        type: 'sqlite',
        payload: {
          meta: { app: 'NexDesk', format: 'nexdesk-export', version: 1, source: 'sqlite-backup', exportedAt: new Date(now()).toISOString(), tables },
          data,
        },
      };
    } finally {
      snapshot.close();
    }
  }

  function pruneBackups(retentionDays = 30) {
    const days = Math.max(1, Math.min(3650, Number(retentionDays) || 30));
    const cutoff = Math.floor(now() / 1000) - days * 86400; // backups.created_at is seconds
    const stale = database.prepare('SELECT id FROM backups WHERE created_at < ?').all(cutoff);
    let removed = 0;
    for (const row of stale) {
      if (deleteBackup(row.id).ok) removed++;
    }
    return { ok: true, removed, retentionDays: days };
  }

  function readSetting(key) {
    const row = database.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return null;
    try { return JSON.parse(row.value); } catch { return null; }
  }

  function writeSetting(key, value) {
    database.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)').run(key, JSON.stringify(value));
  }

  function getSchedule() {
    const saved = readSetting('backup_schedule') || {};
    return {
      frequency: BACKUP_FREQUENCIES.includes(saved.frequency) ? saved.frequency : 'disabled',
      retentionDays: Number(saved.retentionDays) > 0 ? Number(saved.retentionDays) : 30,
      lastRunAt: saved.lastRunAt || null,
    };
  }

  function setSchedule({ frequency, retentionDays } = {}) {
    const current = getSchedule();
    const next = {
      frequency: frequency === undefined ? current.frequency : frequency,
      retentionDays: retentionDays === undefined ? current.retentionDays : Number(retentionDays),
      lastRunAt: current.lastRunAt,
    };
    if (!BACKUP_FREQUENCIES.includes(next.frequency)) throw new Error(`frequency must be one of ${BACKUP_FREQUENCIES.join(', ')}`);
    if (!Number.isFinite(next.retentionDays) || next.retentionDays < 1 || next.retentionDays > 3650) throw new Error('retentionDays must be between 1 and 3650');
    writeSetting('backup_schedule', next);
    return next;
  }

  function isDue(schedule, timestamp) {
    if (schedule.frequency === 'disabled') return false;
    if (!schedule.lastRunAt) return true;
    return timestamp - schedule.lastRunAt >= FREQUENCY_MS[schedule.frequency];
  }

  function runScheduledBackupIfDue() {
    const schedule = getSchedule();
    if (!isDue(schedule, now())) return null;
    const record = createBackup({ name: `Scheduled ${schedule.frequency} backup`, type: 'sqlite' });
    pruneBackups(schedule.retentionDays);
    writeSetting('backup_schedule', { ...schedule, lastRunAt: now() });
    return record;
  }

  function startScheduler({ intervalMs = 3600000, runImmediately = true } = {}) {
    const run = () => {
      try {
        const record = runScheduledBackupIfDue();
        if (record) console.log(`[backups] created scheduled backup #${record.id}`);
      } catch (error) {
        console.error('[backups] scheduled backup failed:', error.message);
      }
    };
    // A due schedule should not wait a full interval after a server restart.
    const initial = runImmediately ? setTimeout(run, 5000) : null;
    initial?.unref?.();
    const timer = setInterval(run, intervalMs);
    timer.unref?.();
    return () => {
      if (initial) clearTimeout(initial);
      clearInterval(timer);
    };
  }

  return { listBackups, getBackup, getBackupFile, createBackup, deleteBackup, readRestorePayload, pruneBackups, getSchedule, setSchedule, runScheduledBackupIfDue, startScheduler };
}
