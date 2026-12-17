// test/backup.test.js — Backup/export/retention/schedule against a temp database
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBackupService, exportJSON, exportMarkdown } from '../server/backup-core.js';
import { createDataPortability } from '../server/data-portability-core.js';

describe('Backup service', () => {
  let db;
  let dir;
  let fakeNow;
  let service;

  before(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'nexdesk-backup-test-'));
    db = new DatabaseSync(':memory:');
    db.exec(`
      PRAGMA foreign_keys=ON;
      CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, description TEXT, created_at INTEGER DEFAULT 1);
      CREATE TABLE tasks (id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id), title TEXT, description TEXT, status TEXT DEFAULT 'todo', priority INTEGER DEFAULT 0, due_date INTEGER);
      CREATE TABLE notes (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, content TEXT, updated_at INTEGER DEFAULT 1);
      CREATE TABLE calendar_events (id INTEGER PRIMARY KEY, title TEXT, description TEXT, start_time INTEGER, end_time INTEGER);
      CREATE TABLE sustainability_log (id INTEGER PRIMARY KEY, date TEXT UNIQUE, carbon_footprint REAL, energy_kwh REAL, notes TEXT);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE backups (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT NOT NULL, size INTEGER, tables TEXT, created_at INTEGER DEFAULT (strftime('%s','now')));
      CREATE TABLE blobs (id INTEGER PRIMARY KEY, data BLOB);
      CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE sessions (id TEXT PRIMARY KEY);
    `);
    db.prepare('INSERT INTO projects (name, description) VALUES (?,?)').run('Alpha', 'First project');
    db.prepare('INSERT INTO tasks (project_id, title, status, priority, due_date) VALUES (?,?,?,?,?)').run(1, 'Ship it', 'done', 5, 1767225600000);
    db.prepare('INSERT INTO notes (project_id, title, content) VALUES (?,?,?)').run(1, 'Kickoff', 'Decisions from kickoff');
    db.prepare('INSERT INTO calendar_events (title, start_time, end_time) VALUES (?,?,?)').run('Review', 1767225600000, 1767229200000);
    db.prepare('INSERT INTO sustainability_log (date, carbon_footprint, energy_kwh, notes) VALUES (?,?,?,?)').run('2026-01-02', 2.5, 9, 'commute');
    db.prepare('INSERT INTO blobs (data) VALUES (?)').run(new Uint8Array([1, 2, 3, 255]));
    db.prepare('INSERT INTO users (name) VALUES (?)').run('Tester');
    fakeNow = Date.now();
    service = createBackupService({ database: db, dir, now: () => fakeNow });
  });

  after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('creates a real SQLite snapshot that can be reopened', () => {
    const record = service.createBackup({ name: 'Nightly', type: 'sqlite' });
    assert.ok(record.id > 0);
    assert.strictEqual(record.name, 'Nightly');
    assert.ok(record.size > 0);
    assert.ok(existsSync(record.path));

    const snapshot = new DatabaseSync(record.path);
    try {
      const project = snapshot.prepare('SELECT * FROM projects WHERE id = 1').get();
      assert.strictEqual(project.name, 'Alpha');
      assert.strictEqual(snapshot.prepare('SELECT COUNT(*) c FROM tasks').get().c, 1);
    } finally {
      snapshot.close();
    }
  });

  it('writes a JSON export with meta, systems excluded, and blobs preserved', () => {
    const record = service.createBackup({ type: 'json' });
    const payload = JSON.parse(readFileSync(record.path, 'utf8'));
    assert.strictEqual(payload.meta.app, 'NexDesk');
    assert.strictEqual(payload.data.projects.length, 1);
    assert.strictEqual(payload.data.projects[0].name, 'Alpha');
    assert.ok(!('users' in payload.data), 'auth tables must not be exported');
    assert.ok(!('sessions' in payload.data), 'auth tables must not be exported');
    const blob = payload.data.blobs[0].data;
    assert.deepStrictEqual(Buffer.from(blob.__nexdesk_blob, 'base64'), Buffer.from([1, 2, 3, 255]));
  });

  it('writes a human-readable Markdown export', () => {
    const record = service.createBackup({ type: 'markdown' });
    const text = readFileSync(record.path, 'utf8');
    assert.match(text, /# NexDesk workspace export/);
    assert.match(text, /## Project: Alpha/);
    assert.match(text, /- \[x\] \*\*Ship it\*\*/);
    assert.match(text, /### Note: Kickoff/);
    assert.match(text, /Decisions from kickoff/);
    assert.match(text, /\| 2026-01-02 \| 2.5 \| 9 \| commute \|/);
  });

  it('supports table selection and rejects unknown tables', () => {
    const record = service.createBackup({ type: 'json', tables: 'projects,tasks' });
    const payload = JSON.parse(readFileSync(record.path, 'utf8'));
    assert.deepStrictEqual(payload.meta.tables, ['projects', 'tasks']);
    assert.ok(!('notes' in payload.data));
    assert.throws(() => service.createBackup({ type: 'json', tables: 'projects,nope' }), /Unknown table/);
    assert.throws(() => service.createBackup({ type: 'zip' }), /Unsupported backup type/);
  });

  it('deletes the record and its file, but never files outside the backup folder', () => {
    const record = service.createBackup({ name: 'Temp', type: 'json' });
    const result = service.deleteBackup(record.id);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.fileRemoved, true);
    assert.ok(!existsSync(record.path));
    assert.strictEqual(service.getBackup(record.id), null);
    assert.strictEqual(service.deleteBackup(record.id).ok, false);

    const outside = path.join(dir, '..', `nexdesk-outside-${process.pid}.txt`);
    writeFileSync(outside, 'keep me');
    const inserted = db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)').run('Outside', outside, 7, 'all');
    const outsideResult = service.deleteBackup(Number(inserted.lastInsertRowid));
    assert.strictEqual(outsideResult.fileRemoved, false);
    assert.ok(existsSync(outside), 'file outside the backup dir must not be deleted');
    rmSync(outside, { force: true });
  });

  it('prunes backups older than the retention window', () => {
    const old = service.createBackup({ name: 'Old', type: 'json' });
    const fresh = service.createBackup({ name: 'Fresh', type: 'json' });
    db.prepare('UPDATE backups SET created_at = ? WHERE id = ?').run(Math.floor((fakeNow - 10 * 86400000) / 1000), old.id);
    const result = service.pruneBackups(5);
    assert.strictEqual(result.removed, 1);
    assert.strictEqual(service.getBackup(old.id), null);
    assert.ok(service.getBackup(fresh.id));
  });

  it('persists the schedule and only runs backups when due', () => {
    assert.deepStrictEqual(service.getSchedule(), { frequency: 'disabled', retentionDays: 30, lastRunAt: null });
    assert.strictEqual(service.runScheduledBackupIfDue(), null);

    service.setSchedule({ frequency: 'daily', retentionDays: 7 });
    assert.strictEqual(service.getSchedule().frequency, 'daily');

    const first = service.runScheduledBackupIfDue();
    assert.ok(first);
    assert.ok(service.getSchedule().lastRunAt);
    assert.strictEqual(service.runScheduledBackupIfDue(), null, 'not due again immediately');

    fakeNow += 86400000 + 1000;
    const second = service.runScheduledBackupIfDue();
    assert.ok(second);
    assert.notStrictEqual(first.id, second.id);

    assert.throws(() => service.setSchedule({ frequency: 'hourly' }), /frequency must be one/);
    assert.throws(() => service.setSchedule({ retentionDays: 0 }), /retentionDays/);
  });

  it('exposes standalone export helpers', () => {
    const json = exportJSON({ database: db, tables: 'notes' });
    assert.deepStrictEqual(json.meta.tables, ['notes']);
    assert.strictEqual(json.data.notes[0].title, 'Kickoff');
    const markdown = exportMarkdown({ database: db });
    assert.match(markdown, /## Inbox tasks|## Project: Alpha/);
  });

  it('reads a SQLite snapshot back into an importable payload', () => {
    const record = service.createBackup({ name: 'Restore source', type: 'sqlite' });
    db.prepare('UPDATE projects SET name = ? WHERE id = 1').run('Changed after backup');

    const { type, payload } = service.readRestorePayload(record.id);
    assert.strictEqual(type, 'sqlite');
    assert.strictEqual(payload.meta.app, 'NexDesk');
    assert.strictEqual(payload.data.projects[0].name, 'Alpha');
    assert.ok(!('users' in payload.data), 'auth tables are never restored');
    assert.ok(!('sessions' in payload.data), 'auth tables are never restored');
    assert.ok(!('backups' in payload.data), 'backup records are never restored');
    assert.deepStrictEqual(Buffer.from(payload.data.blobs[0].data.__nexdesk_blob, 'base64'), Buffer.from([1, 2, 3, 255]));

    const portability = createDataPortability({ database: db });
    const result = portability.importAll(payload);
    assert.strictEqual(result.tables.projects, 1);
    assert.strictEqual(db.prepare('SELECT name FROM projects WHERE id = 1').get().name, 'Alpha');
  });

  it('reads JSON backups for restore and rejects non-restorable files', () => {
    const json = service.createBackup({ type: 'json' });
    const { type, payload } = service.readRestorePayload(json.id);
    assert.strictEqual(type, 'json');
    assert.ok(payload.data.projects.length >= 1);

    const markdown = service.createBackup({ type: 'markdown' });
    assert.throws(() => service.readRestorePayload(markdown.id), /cannot be restored/);
    assert.throws(() => service.readRestorePayload(999999), /Backup not found/);
  });

  it('only hands out backup files that live inside the backup folder', () => {
    const record = service.createBackup({ type: 'json' });
    assert.strictEqual(service.getBackupFile(record.id).path, record.path);
    assert.throws(() => service.getBackupFile(999999), /Backup not found/);

    const outside = path.join(dir, '..', `nexdesk-download-outside-${process.pid}.txt`);
    writeFileSync(outside, 'secret');
    const row = db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)').run('Outside', outside, 6, 'all');
    assert.throws(() => service.getBackupFile(Number(row.lastInsertRowid)), /outside the backup folder/);
    rmSync(outside, { force: true });
  });

  it('rejects restore files outside the backup folder or from another app', () => {
    const outside = path.join(dir, '..', `nexdesk-restore-outside-${process.pid}.json`);
    writeFileSync(outside, JSON.stringify({ meta: { app: 'NexDesk' }, data: { projects: [{ id: 1 }] } }));
    const outsideRow = db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)').run('Outside', outside, 1, 'all');
    assert.throws(() => service.readRestorePayload(Number(outsideRow.lastInsertRowid)), /outside the backup folder/);
    rmSync(outside, { force: true });

    const foreign = path.join(dir, 'foreign.json');
    writeFileSync(foreign, JSON.stringify({ meta: { app: 'OtherApp' }, data: { projects: [{ id: 1 }] } }));
    const foreignRow = db.prepare('INSERT INTO backups (name, path, size, tables) VALUES (?,?,?,?)').run('Foreign', foreign, 1, 'all');
    assert.throws(() => service.readRestorePayload(Number(foreignRow.lastInsertRowid)), /Unsupported backup/);
  });
});
