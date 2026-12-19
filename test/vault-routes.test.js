// test/vault-routes.test.js — HTTP-level vault auth against a temp database
// Runs the real Express routes (no server/index.js) so data/ is never touched.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const tempRoot = mkdtempSync(path.join(tmpdir(), 'nexdesk-vault-routes-'));
process.env.NEXDESK_DB_PATH = path.join(tempRoot, 'test.db');
process.env.NEXDESK_PLUGINS_DIR = path.join(tempRoot, 'plugins');
process.env.NEXDESK_BACKUP_DIR = path.join(tempRoot, 'backups');

describe('Vault HTTP routes', () => {
  let server;
  let base;
  let db;
  let sessionA;
  let sessionB;

  const call = async (method, route, { session, masterPassword, body } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (session) headers['X-Session-ID'] = session;
    if (masterPassword !== undefined) headers['X-Master-Password'] = masterPassword;
    const res = await fetch(base + route, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  before(async () => {
    const { registerRoutes } = await import('../server/routes.js');
    ({ default: db } = await import('../server/db.js'));

    const app = express();
    app.use(express.json());
    registerRoutes(app);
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

  it('rejects unauthenticated vault access', async () => {
    const { status } = await call('GET', '/api/vault');
    assert.strictEqual(status, 401);
  });

  it('registers two sessions for two users', async () => {
    const a = await call('POST', '/api/auth/register', { body: { name: 'Vault User A', password: 'password-a' } });
    assert.strictEqual(a.status, 200);
    sessionA = a.data.sessionId;
    assert.ok(sessionA);

    const b = await call('POST', '/api/auth/register', { body: { name: 'Vault User B', password: 'password-b' } });
    assert.strictEqual(b.status, 200);
    sessionB = b.data.sessionId;
    assert.ok(sessionB);
    assert.notStrictEqual(sessionA, sessionB);
  });

  it('unlocks the vault per session, not per user', async () => {
    assert.deepStrictEqual((await call('GET', '/api/vault/status', { session: sessionA })).data, { unlocked: false });

    const wrong = await call('POST', '/api/vault/unlock', { session: sessionA, body: { password: 'nope' } });
    assert.strictEqual(wrong.status, 401);

    const unlocked = await call('POST', '/api/vault/unlock', { session: sessionA, body: { password: 'password-a' } });
    assert.strictEqual(unlocked.status, 200);
    assert.strictEqual(unlocked.data.unlocked, true);

    assert.strictEqual((await call('GET', '/api/vault/status', { session: sessionA })).data.unlocked, true);
    assert.strictEqual((await call('GET', '/api/vault/status', { session: sessionB })).data.unlocked, false);
  });

  it('requires X-Master-Password to store a secret while unlocked', async () => {
    const withoutHeader = await call('POST', '/api/vault', { session: sessionA, body: { name: 'No header', value: 'x' } });
    assert.strictEqual(withoutHeader.status, 400);
    assert.match(withoutHeader.data.error, /X-Master-Password/);

    const withHeader = await call('POST', '/api/vault', {
      session: sessionA,
      masterPassword: 'password-a',
      body: { name: 'Encrypted token', type: 'token', value: 'top-secret' },
    });
    assert.strictEqual(withHeader.status, 200);
    assert.strictEqual(withHeader.data.encrypted, 1);
  });

  it('stores plaintext when the session vault is locked', async () => {
    const created = await call('POST', '/api/vault', {
      session: sessionB,
      body: { name: 'Locked note', type: 'note', value: 'plain-value' },
    });
    assert.strictEqual(created.status, 200);
    assert.strictEqual(created.data.encrypted, 0);
  });

  it('decrypts listed entries only with the master password header', async () => {
    const noHeader = await call('GET', '/api/vault', { session: sessionA });
    assert.strictEqual(noHeader.status, 200);
    const encryptedEntry = noHeader.data.find(entry => entry.name === 'Encrypted token');
    assert.strictEqual(encryptedEntry.value, undefined);
    assert.strictEqual(encryptedEntry.needsPassword, true);

    const withHeader = await call('GET', '/api/vault', { session: sessionA, masterPassword: 'password-a' });
    assert.strictEqual(withHeader.status, 200);
    assert.strictEqual(withHeader.data.find(entry => entry.name === 'Encrypted token').value, 'top-secret');

    const wrongHeader = await call('GET', '/api/vault', { session: sessionA, masterPassword: 'wrong' });
    assert.strictEqual(wrongHeader.status, 400);
    assert.match(wrongHeader.data.error, /Decryption failed/);
  });

  it('refuses to read an encrypted entry while the session is locked', async () => {
    const list = await call('GET', '/api/vault', { session: sessionA });
    const id = list.data.find(entry => entry.name === 'Encrypted token').id;

    const locked = await call('POST', '/api/vault/lock', { session: sessionA });
    assert.strictEqual(locked.data.unlocked, false);

    const read = await call('GET', `/api/vault/${id}`, { session: sessionA, masterPassword: 'password-a' });
    assert.strictEqual(read.status, 403);
    assert.match(read.data.error, /locked/i);
  });

  it('filters the vault list by a literal search query', async () => {
    await call('POST', '/api/vault', {
      session: sessionB,
      body: { name: 'GitHub deploy key', type: 'token', value: 'gh', tags: ['work'] },
    });
    await call('POST', '/api/vault', {
      session: sessionB,
      body: { name: 'Personal recipe', type: 'note', value: 'soup' },
    });

    const all = await call('GET', '/api/vault', { session: sessionB });
    const byName = await call('GET', '/api/vault?q=github', { session: sessionB });
    assert.strictEqual(byName.status, 200);
    assert.deepStrictEqual(byName.data.map(entry => entry.name), ['GitHub deploy key']);

    // Tags are searched too.
    const byTag = await call('GET', '/api/vault?q=work', { session: sessionB });
    assert.ok(byTag.data.some(entry => entry.name === 'GitHub deploy key'));

    // LIKE wildcards are escaped: a literal '%' matches nothing here.
    const wildcard = await call('GET', '/api/vault?q=%25', { session: sessionB });
    assert.deepStrictEqual(wildcard.data, []);

    // An empty query is not a filter.
    const empty = await call('GET', '/api/vault?q=', { session: sessionB });
    assert.strictEqual(empty.data.length, all.data.length);
  });
});
