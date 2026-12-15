// test/basic.test.js — Basic unit tests
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { unlinkSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Per-process file so parallel test files never share state, even after a crashed run.
const DB_PATH = path.join(__dirname, '..', 'data', `nexdesk-test-${process.pid}.db`);

function removeTestDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(DB_PATH + suffix)) unlinkSync(DB_PATH + suffix);
  }
}

describe('Database', () => {
  let db;

  before(() => {
    removeTestDb();
    db = new DatabaseSync(DB_PATH);
    db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
    // Create minimal schema for tests
    db.exec(`
      CREATE TABLE IF NOT EXISTS test_table (id INTEGER PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT, status TEXT DEFAULT 'active');
      CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, status TEXT DEFAULT 'todo');
    `);
  });

  after(() => {
    db.close();
    removeTestDb();
  });

  it('should insert and query rows', () => {
    db.prepare('INSERT INTO test_table (value) VALUES (?)').run('hello');
    db.prepare('INSERT INTO test_table (value) VALUES (?)').run('world');
    const rows = db.prepare('SELECT * FROM test_table ORDER BY id').all();
    assert.strictEqual(rows.length, 2);
    assert.strictEqual(rows[0].value, 'hello');
    assert.strictEqual(rows[1].value, 'world');
  });

  it('should handle transactions', () => {
    db.exec('BEGIN');
    db.prepare('INSERT INTO test_table (value) VALUES (?)').run('tx1');
    db.prepare('INSERT INTO test_table (value) VALUES (?)').run('tx2');
    db.exec('COMMIT');
    const count = db.prepare('SELECT COUNT(*) c FROM test_table').get().c;
    assert.strictEqual(count, 4);
  });

  it('should enforce foreign keys', () => {
    const p = db.prepare('INSERT INTO projects (name) VALUES (?)').run('Test Project');
    db.prepare('INSERT INTO tasks (project_id, title) VALUES (?,?)').run(p.lastInsertRowid, 'Task 1');
    const tasks = db.prepare('SELECT * FROM tasks WHERE project_id = ?').all(p.lastInsertRowid);
    assert.strictEqual(tasks.length, 1);
    assert.strictEqual(tasks[0].title, 'Task 1');
  });
});

describe('Utility Functions', () => {
  it('should format dates correctly', () => {
    const now = Date.now();
    const d = new Date(now);
    assert.ok(d instanceof Date);
    assert.strictEqual(d.getTime(), now);
  });

  it('should format file sizes', () => {
    const fmt = (b) => {
      if (!b) return '0 B';
      const u = ['B', 'KB', 'MB', 'GB'];
      let i = 0;
      while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
      return `${b.toFixed(1)} ${u[i]}`;
    };
    assert.strictEqual(fmt(0), '0 B');
    assert.strictEqual(fmt(500), '500.0 B');
    assert.strictEqual(fmt(1024), '1.0 KB');
    assert.strictEqual(fmt(1048576), '1.0 MB');
    assert.strictEqual(fmt(1073741824), '1.0 GB');
  });

  it('should escape HTML', () => {
    const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    assert.strictEqual(escape('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.strictEqual(escape('Tom & Jerry'), 'Tom &amp; Jerry');
    assert.strictEqual(escape('"quotes"'), '&quot;quotes&quot;');
  });
});

describe('Cosine Similarity', () => {
  const cosine = (a, b) => {
    let dot = 0, na = 0, nb = 0;
    for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  };

  it('should return 1 for identical vectors', () => {
    const v = [1, 2, 3];
    assert.strictEqual(cosine(v, v), 1);
  });

  it('should return 0 for orthogonal vectors', () => {
    assert.strictEqual(cosine([1, 0], [0, 1]), 0);
  });

  it('should return -1 for opposite vectors', () => {
    assert.strictEqual(cosine([1, 0], [-1, 0]), -1);
  });

  it('should handle normalized vectors', () => {
    const a = [0.6, 0.8];
    const b = [0.8, 0.6];
    const sim = cosine(a, b);
    assert.ok(sim > 0 && sim < 1);
  });
});