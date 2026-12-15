// data-portability-core.js — Export/import/reset logic with an injected database handle
// Kept free of the app-wide DB import so it can be unit-tested against a temp DB.
import { encryptJSON, decryptJSON } from './crypto.js';
import { exportJSON, deserializeValue, listTables } from './backup-core.js';

// Account/session state is never imported or cleared: that would lock the user out.
const PROTECTED_TABLES = new Set(['users', 'sessions']);
// Settings survive "clear all data" so the app keeps its theme/preferences.
const CLEAR_EXEMPT_TABLES = new Set(['users', 'sessions', 'settings', 'sqlite_sequence']);

function columnsOf(database, table) {
  return new Set(database.prepare(`PRAGMA table_info("${table}")`).all().map(c => c.name));
}

export function createDataPortability({ database } = {}) {
  if (!database) throw new Error('database is required');

  function exportAll(tables = 'all') {
    return exportJSON({ database, tables });
  }

  function exportEncrypted(password, tables = 'all') {
    if (!password) throw new Error('password is required');
    return encryptJSON(exportAll(tables), password);
  }

  function importAll(payload, { mode = 'merge' } = {}) {
    if (!payload || typeof payload !== 'object' || typeof payload.data !== 'object' || payload.data === null) {
      throw new Error('Invalid export: expected { data: { table: rows } }');
    }
    if (payload.meta && payload.meta.app && payload.meta.app !== 'NexDesk') {
      throw new Error(`Unsupported export from ${payload.meta.app}`);
    }
    if (!['merge', 'replace'].includes(mode)) throw new Error("mode must be 'merge' or 'replace'");

    const available = new Set(listTables(database));
    const entries = Object.entries(payload.data)
      .filter(([table, rows]) => available.has(table) && !PROTECTED_TABLES.has(table) && Array.isArray(rows))
      .filter(([, rows]) => rows.length > 0);

    if (!entries.length) throw new Error('Nothing to import: no known tables with rows');

    const summary = {};
    database.exec('BEGIN');
    try {
      // Replace mode deletes parents before children; defer FK checks until COMMIT.
      database.exec('PRAGMA defer_foreign_keys = ON');
      if (mode === 'replace') {
        for (const [table] of entries) database.exec(`DELETE FROM "${table}"`);
      }
      for (const [table, rows] of entries) {
        const columns = columnsOf(database, table);
        let imported = 0;
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const keys = Object.keys(row).filter(k => columns.has(k));
          if (!keys.length) continue;
          const sql = `INSERT OR REPLACE INTO "${table}" (${keys.map(k => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
          database.prepare(sql).run(...keys.map(k => deserializeValue(row[k])));
          imported++;
        }
        summary[table] = imported;
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
    return { ok: true, mode, tables: summary, total: Object.values(summary).reduce((a, b) => a + b, 0) };
  }

  function importEncrypted(encrypted, password, options = {}) {
    if (!password) throw new Error('password is required');
    return importAll(decryptJSON(encrypted, password), options);
  }

  function clearAll() {
    const tables = listTables(database).filter(t => !CLEAR_EXEMPT_TABLES.has(t));
    // Count first: deleting a parent table cascades to children, which would
    // otherwise make the later tables look empty in the summary.
    const counts = Object.fromEntries(tables.map(t => [t, database.prepare(`SELECT COUNT(*) c FROM "${t}"`).get().c]));
    database.exec('BEGIN');
    try {
      database.exec('PRAGMA defer_foreign_keys = ON');
      for (const table of tables) {
        database.exec(`DELETE FROM "${table}"`);
      }
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
    const cleared = Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
    return { ok: true, cleared };
  }

  return { exportAll, exportEncrypted, importAll, importEncrypted, clearAll };
}
