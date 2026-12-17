// test/tools-context.test.js — Tool handlers receive the real execution context
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const tempRoot = mkdtempSync(path.join(tmpdir(), 'nexdesk-tools-'));
process.env.NEXDESK_DB_PATH = path.join(tempRoot, 'test.db');
process.env.NEXDESK_PLUGINS_DIR = path.join(tempRoot, 'plugins');
process.env.NEXDESK_BACKUP_DIR = path.join(tempRoot, 'backups');

describe('Tool registry execution context', () => {
  let tools;
  let db;

  before(async () => {
    ({ default: tools } = await import('../server/tools.js'));
    ({ default: db } = await import('../server/db.js'));
  });

  after(() => {
    db?.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('hands handlers the real context with plugin config, not the hook wrapper', async () => {
    let seen;
    tools.registerTool(
      'context_probe',
      { type: 'object', properties: {} },
      async (_args, context) => { seen = context; return context; },
      'probe-plugin',
    );
    tools.plugins.set('probe-plugin', { config: { region: 'eu' } });

    const result = await tools.execute('context_probe', { a: 1 }, { userId: 7 });
    assert.strictEqual(result.userId, 7);
    assert.deepStrictEqual(result.pluginConfig, { region: 'eu' });
    assert.ok(!('toolName' in seen), 'the hook wrapper must not be the handler context');
  });

  it('skips a plugin with a broken manifest instead of failing the whole registry', async () => {
    const pluginsDir = process.env.NEXDESK_PLUGINS_DIR;
    const brokenDir = path.join(pluginsDir, 'broken-plugin');
    mkdirSync(brokenDir, { recursive: true });
    writeFileSync(path.join(brokenDir, 'manifest.json'), '{ this is not json');

    const goodDir = path.join(pluginsDir, 'good-plugin');
    mkdirSync(goodDir, { recursive: true });
    writeFileSync(path.join(goodDir, 'manifest.json'), JSON.stringify({ name: 'good-plugin', entryPoint: 'index.js' }));
    writeFileSync(path.join(goodDir, 'index.js'), 'export default { tools: [] };');

    await tools.loadAll();
    assert.ok(db.prepare('SELECT 1 FROM plugins WHERE name = ?').get('good-plugin'), 'healthy plugins still load');
  });

  it('unregisters hooks by callback', async () => {
    let calls = 0;
    const callback = async () => { calls++; };
    tools.registerHook('probe:hook', callback);
    await tools.runHook('probe:hook', {});
    assert.strictEqual(calls, 1);

    tools.unregisterHook('probe:hook', callback);
    await tools.runHook('probe:hook', {});
    assert.strictEqual(calls, 1, 'an unregistered hook must not run again');
  });
});
