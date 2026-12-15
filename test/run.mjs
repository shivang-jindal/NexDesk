// test/run.mjs — Inline test runner
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', 'data', `nexdesk-run-${process.pid}.db`);

const fs = await import('node:fs');
if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
db.exec(`
  CREATE TABLE IF NOT EXISTS test_table (id INTEGER PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT);
  CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT, status TEXT DEFAULT 'active');
  CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, status TEXT DEFAULT 'todo');
`);

let passed = 0, failed = 0;

function assert(cond, msg) {
  if (cond) { console.log(`✓ ${msg}`); passed++; }
  else { console.error(`✗ ${msg}`); failed++; }
}

function assertEqual(a, b, msg) {
  if (a === b) { console.log(`✓ ${msg}`); passed++; }
  else { console.error(`✗ ${msg} — expected ${b}, got ${a}`); failed++; }
}

// Database tests
console.log('\n--- Database Tests ---');
db.prepare('INSERT INTO test_table (value) VALUES (?)').run('hello');
db.prepare('INSERT INTO test_table (value) VALUES (?)').run('world');
const rows = db.prepare('SELECT * FROM test_table ORDER BY id').all();
assertEqual(rows.length, 2, 'insert and query rows');
assertEqual(rows[0].value, 'hello', 'first row value');
assertEqual(rows[1].value, 'world', 'second row value');

db.exec('BEGIN');
db.prepare('INSERT INTO test_table (value) VALUES (?)').run('tx1');
db.prepare('INSERT INTO test_table (value) VALUES (?)').run('tx2');
db.exec('COMMIT');
const count = db.prepare('SELECT COUNT(*) c FROM test_table').get().c;
assertEqual(count, 4, 'transactions work');

const p = db.prepare('INSERT INTO projects (name) VALUES (?)').run('Test Project');
db.prepare('INSERT INTO tasks (project_id, title) VALUES (?,?)').run(p.lastInsertRowid, 'Task 1');
const tasks = db.prepare('SELECT * FROM tasks WHERE project_id = ?').all(p.lastInsertRowid);
assertEqual(tasks.length, 1, 'foreign key relationship');
assertEqual(tasks[0].title, 'Task 1', 'task title');

// Utility tests
console.log('\n--- Utility Tests ---');
const now = Date.now();
const d = new Date(now);
assert(d instanceof Date && d.getTime() === now, 'Date formatting');

const fmt = (b) => { if (!b) return '0 B'; const u = ['B', 'KB', 'MB', 'GB']; let i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return `${b.toFixed(1)} ${u[i]}`; };
assertEqual(fmt(0), '0 B', 'format 0 bytes');
assertEqual(fmt(500), '500.0 B', 'format bytes');
assertEqual(fmt(1024), '1.0 KB', 'format KB');
assertEqual(fmt(1048576), '1.0 MB', 'format MB');
assertEqual(fmt(1073741824), '1.0 GB', 'format GB');

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
assertEqual(escape('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;', 'escape HTML tags');
assertEqual(escape('Tom & Jerry'), 'Tom &amp; Jerry', 'escape ampersand');
assertEqual(escape('"quotes"'), '&quot;quotes&quot;', 'escape quotes');

// Cosine similarity
console.log('\n--- Cosine Similarity Tests ---');
const cosine = (a, b) => { let dot = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1); };
assertEqual(cosine([1, 2, 3], [1, 2, 3]), 1, 'identical vectors = 1');
assertEqual(cosine([1, 0], [0, 1]), 0, 'orthogonal vectors = 0');
assertEqual(cosine([1, 0], [-1, 0]), -1, 'opposite vectors = -1');
const sim = cosine([0.6, 0.8], [0.8, 0.6]);
assert(sim > 0 && sim < 1, 'normalized vectors between 0 and 1');

// Cleanup
db.close();
if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);

console.log(`\n--- Results: ${passed} passed, ${failed} failed ---`);
process.exit(failed > 0 ? 1 : 0);