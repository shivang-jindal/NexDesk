// test/data-portability.test.js — Export/import/encrypted roundtrip/reset on a temp database
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createDataPortability } from '../server/data-portability-core.js';

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
    CREATE TABLE sessions (id TEXT PRIMARY KEY, user_id INTEGER);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, description TEXT);
    CREATE TABLE tasks (id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE, title TEXT, status TEXT);
    CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, content TEXT);
    CREATE TABLE blobs (id INTEGER PRIMARY KEY, data BLOB);
  `);
  db.prepare('INSERT INTO users (name) VALUES (?)').run('Tester');
  db.prepare('INSERT INTO sessions (id, user_id) VALUES (?,?)').run('session-1', 1);
  db.prepare('INSERT INTO settings (key, value) VALUES (?,?)').run('theme', '"dark"');
  db.prepare('INSERT INTO projects (name, description) VALUES (?,?)').run('Alpha', 'First');
  db.prepare('INSERT INTO tasks (project_id, title, status) VALUES (?,?,?)').run(1, 'Ship it', 'done');
  db.prepare('INSERT INTO notes (title, content) VALUES (?,?)').run('Kickoff', 'Notes');
  db.prepare('INSERT INTO blobs (data) VALUES (?)').run(new Uint8Array([9, 8, 7]));
  return db;
}

describe('Data portability', () => {
  let db;
  let portability;

  beforeEach(() => {
    db = createDb();
    portability = createDataPortability({ database: db });
  });

  afterEach(() => {
    db.close();
  });

  it('exports workspace tables but not auth state', () => {
    const exported = portability.exportAll();
    assert.strictEqual(exported.meta.app, 'NexDesk');
    assert.strictEqual(exported.data.projects.length, 1);
    assert.strictEqual(exported.data.tasks[0].title, 'Ship it');
    assert.ok(!('users' in exported.data));
    assert.ok(!('sessions' in exported.data));
    assert.deepStrictEqual(Buffer.from(exported.data.blobs[0].data.__nexdesk_blob, 'base64'), Buffer.from([9, 8, 7]));
  });

  it('merges an export back into the database', () => {
    const exported = portability.exportAll();
    db.exec('DELETE FROM tasks; DELETE FROM projects;');
    const result = portability.importAll(exported);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.tables.projects, 1);
    assert.strictEqual(result.tables.tasks, 1);
    assert.strictEqual(result.total, 5);
    assert.strictEqual(db.prepare('SELECT name FROM projects WHERE id = 1').get().name, 'Alpha');
    assert.strictEqual(db.prepare('SELECT title FROM tasks WHERE id = 1').get().title, 'Ship it');
  });

  it('replace mode removes rows absent from the export', () => {
    const exported = portability.exportAll();
    db.prepare('INSERT INTO projects (id, name) VALUES (?,?)').run(99, 'Extra');
    const result = portability.importAll(exported, { mode: 'replace' });
    assert.strictEqual(result.mode, 'replace');
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM projects').get().c, 1);
    assert.strictEqual(db.prepare('SELECT name FROM projects WHERE id = 1').get().name, 'Alpha');
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM tasks').get().c, 1);
  });

  it('roundtrips through an encrypted export', () => {
    const encrypted = portability.exportEncrypted('correct horse');
    assert.strictEqual(typeof encrypted, 'string');
    db.exec('DELETE FROM projects; DELETE FROM tasks;');
    assert.throws(() => portability.importEncrypted(encrypted, 'wrong password'), /Decryption failed/);
    const result = portability.importEncrypted(encrypted, 'correct horse');
    assert.strictEqual(result.tables.projects, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM tasks').get().c, 1);
  });

  it('clearAll wipes workspace data but keeps account, sessions and settings', () => {
    const result = portability.clearAll();
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.cleared.projects, 1);
    assert.strictEqual(result.cleared.tasks, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM projects').get().c, 0);
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM users').get().c, 1);
    assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM sessions').get().c, 1);
    assert.strictEqual(db.prepare('SELECT value FROM settings WHERE key = ?').get('theme').value, '"dark"');
  });

  it('rejects malformed payloads and unsupported sources', () => {
    assert.throws(() => portability.importAll(null), /Invalid export/);
    assert.throws(() => portability.importAll({ data: {} }), /Nothing to import/);
    assert.throws(() => portability.importAll({ meta: { app: 'OtherApp' }, data: { projects: [{ id: 1 }] } }), /Unsupported export/);
    assert.throws(() => portability.importAll({ data: { projects: [{ id: 1 }] } }, { mode: 'sideways' }), /mode must be/);
  });
});
