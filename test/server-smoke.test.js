// test/server-smoke.test.js — Live Express server smoke test on a temp DB/port
// Exercises the real routes (auth, palette macros/chains, focus sounds,
// marketplace index, workflow templates, static sound files) end to end.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempRoot = mkdtempSync(path.join(tmpdir(), 'nexdesk-smoke-'));
process.env.NEXDESK_DB_PATH = path.join(tempRoot, 'test.db');
process.env.NEXDESK_PLUGINS_DIR = path.join(tempRoot, 'plugins');
process.env.NEXDESK_BACKUP_DIR = path.join(tempRoot, 'backups');

describe('Live server smoke test', () => {
  let server;
  let base;
  let db;
  let session;

  const call = async (method, route, { body } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (session) headers['X-Session-ID'] = session;
    const res = await fetch(base + route, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };

  before(async () => {
    const { registerRoutes } = await import('../server/routes.js');
    ({ default: db } = await import('../server/db.js'));

    const app = express();
    app.use(express.json());
    registerRoutes(app);
    app.use(express.static(path.join(__dirname, '..', 'public')));
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    db?.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('answers the health endpoint', async () => {
    const { status, data } = await call('GET', '/api/health');
    assert.strictEqual(status, 200);
    assert.strictEqual(data.ok, true);
  });

  it('registers a user and keeps the session', async () => {
    const registered = await call('POST', '/api/auth/register', { body: { name: 'Smoke User', password: 'smoke-password' } });
    assert.strictEqual(registered.status, 200);
    session = registered.data.sessionId;
    assert.ok(session);
  });

  it('rejects malformed auth input with 400 instead of crashing', async () => {
    const register = await call('POST', '/api/auth/register', { body: { name: 'Number Password', password: 12345678 } });
    assert.strictEqual(register.status, 400);

    const login = await call('POST', '/api/auth/login', { body: { name: 'Smoke User' } });
    assert.strictEqual(login.status, 400);

    const unlock = await call('POST', '/api/vault/unlock', { body: {} });
    assert.strictEqual(unlock.status, 400);
  });

  it('rejects malformed sustainability dates', async () => {
    const bad = await call('POST', '/api/sustainability', { body: { date: '"><img src=x onerror=alert(1)>', carbon_footprint: 1 } });
    assert.strictEqual(bad.status, 400);
    const good = await call('POST', '/api/sustainability', { body: { date: '2026-01-02', carbon_footprint: 1.5, energy_kwh: 2 } });
    assert.strictEqual(good.status, 200);
  });

  it('creates, lists, runs and deletes a palette macro over HTTP', async () => {
    const created = await call('POST', '/api/palette/macros', { body: { name: 'Smoke macro', commands: ['theme:light', 'go:notes'] } });
    assert.strictEqual(created.status, 200);
    assert.match(created.data.id, /^macro:/);

    const search = await call('GET', '/api/palette/commands?q=Smoke%20macro');
    assert.ok(search.data.some(entry => entry.id === created.data.id && entry.type === 'macro'));

    const run = await call('POST', '/api/palette/execute', { body: { commandId: created.data.id } });
    assert.strictEqual(run.status, 200);
    assert.strictEqual(run.data.type, 'macro_result');
    assert.strictEqual(run.data.results.length, 2);
    assert.strictEqual(run.data.results[0].result.value, 'light');
    assert.strictEqual(run.data.results[1].result.target, 'notes');

    const removed = await call('DELETE', `/api/palette/macros/${created.data.id}`);
    assert.deepStrictEqual(removed.data, { ok: true });
  });

  it('creates and runs a palette chain over HTTP', async () => {
    const created = await call('POST', '/api/palette/chains', {
      body: {
        name: 'Smoke chain',
        steps: [
          { commandId: 'go:tasks' },
          { commandId: 'theme:dark', condition: "data.target === 'tasks'" },
        ],
      },
    });
    assert.strictEqual(created.status, 200);

    const run = await call('POST', '/api/palette/execute', { body: { commandId: created.data.id } });
    assert.strictEqual(run.data.type, 'chain_result');
    assert.strictEqual(run.data.steps.length, 2);
    assert.strictEqual(run.data.steps[1].result.value, 'dark');
  });

  it('reports only ambient sounds that exist and serves their files', async () => {
    const { status, data } = await call('GET', '/api/focus/sounds');
    assert.strictEqual(status, 200);
    const white = data.find(sound => sound.id === 'white_noise');
    assert.ok(white, 'white noise should be available');
    assert.strictEqual(white.file, '/sounds/white-noise.wav');

    const file = await fetch(base + white.file);
    assert.strictEqual(file.status, 200);
    const bytes = Buffer.from(await file.arrayBuffer());
    assert.strictEqual(bytes.subarray(0, 4).toString(), 'RIFF');
    assert.ok(bytes.length > 1000);
  });

  it('serves the local marketplace catalog and registry index', async () => {
    const catalog = await call('GET', '/api/marketplace');
    assert.strictEqual(catalog.status, 200);
    assert.ok(Array.isArray(catalog.data));

    const index = await call('GET', '/api/marketplace/index');
    assert.strictEqual(index.status, 200);
    assert.ok(Array.isArray(index.data.packages));
  });

  it('serves workflow templates and node types', async () => {
    const templates = await call('GET', '/api/workflows/templates');
    assert.strictEqual(templates.status, 200);
    assert.ok(templates.data.length > 0);

    const nodeTypes = await call('GET', '/api/workflows/node-types');
    assert.strictEqual(nodeTypes.status, 200);
    assert.ok(nodeTypes.data.some(node => node.supported));
  });

  it('serves specific memory and dashboard routes instead of falling into :id handlers', async () => {
    const types = await call('GET', '/api/memory/types');
    assert.strictEqual(types.status, 200);
    assert.ok(types.data.episodic, 'memory types should be returned');

    const importance = await call('GET', '/api/memory/importance');
    assert.strictEqual(importance.status, 200);
    assert.ok(importance.data.high, 'importance levels should be returned');

    const stats = await call('GET', '/api/dashboards/stats');
    assert.strictEqual(stats.status, 200);
    assert.strictEqual(typeof stats.data.dashboards, 'number');
    assert.strictEqual(typeof stats.data.widgets, 'number');
  });

  it('clears working memory at DELETE /api/memory/working', async () => {
    await call('POST', '/api/memory/working', { body: { key: 'smoke-key', value: { hello: 'world' } } });
    const stored = await call('GET', '/api/memory/working/smoke-key');
    assert.strictEqual(stored.status, 200);
    assert.deepStrictEqual(stored.data.value, { hello: 'world' });

    const cleared = await call('DELETE', '/api/memory/working');
    assert.strictEqual(cleared.status, 200);
    const after = await call('GET', '/api/memory/working/smoke-key');
    assert.strictEqual(after.status, 404);
  });
});
