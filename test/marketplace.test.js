// test/marketplace.test.js — Plugin install/uninstall/config against temp dirs
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createMarketplace } from '../server/marketplace-core.js';

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE plugins (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      version TEXT,
      description TEXT,
      entry_point TEXT,
      enabled INTEGER DEFAULT 0,
      config TEXT DEFAULT '{}',
      source TEXT DEFAULT 'builtin',
      installed_at INTEGER DEFAULT 1
    );
    CREATE TABLE tools (
      id INTEGER PRIMARY KEY,
      plugin_id INTEGER REFERENCES plugins(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      schema TEXT NOT NULL,
      handler TEXT NOT NULL
    );
  `);
  return db;
}

describe('Marketplace', () => {
  let root;
  let pluginsDir;
  let packagesDir;
  let db;
  let loaded;
  let reloads;
  let marketplace;

  const silentLogger = { warn() {}, log() {} };

  function writePackage(name, manifest = {}, files = {}) {
    const dir = path.join(packagesDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
      name,
      version: '1.0.0',
      description: `${name} package`,
      entryPoint: 'index.js',
      ...manifest,
    }));
    writeFileSync(path.join(dir, 'index.js'), 'export default { tools: [] };');
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    }
    return dir;
  }

  before(() => {
    root = mkdtempSync(path.join(tmpdir(), 'nexdesk-marketplace-test-'));
    pluginsDir = path.join(root, 'plugins');
    packagesDir = path.join(pluginsDir, '.marketplace', 'packages');
    mkdirSync(pluginsDir, { recursive: true });
    db = createDb();
    loaded = [];
    reloads = 0;
    marketplace = createMarketplace({
      database: db,
      pluginsDir,
      packagesDir,
      loadPlugin: async (name) => { loaded.push(name); },
      reload: async () => { reloads++; },
      logger: silentLogger,
    });
  });

  after(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('lists installed built-ins without offering uninstall', () => {
    db.prepare('INSERT INTO plugins (name, version, description, entry_point, enabled, config, source) VALUES (?,?,?,?,?,?,?)')
      .run('core-tools', '1.0.0', 'Core', 'index.js', 1, '{}', 'builtin');

    const catalog = marketplace.listCatalog();
    const core = catalog.find(plugin => plugin.name === 'core-tools');
    assert.strictEqual(core.installed, true);
    assert.strictEqual(core.enabled, true);
    assert.strictEqual(core.uninstallable, false);
    assert.strictEqual(core.installable, false);
  });

  it('installs a local package, copies its files and seeds config', async () => {
    writePackage('extra-tools', { version: '2.0.0', description: 'Extra', config: { region: 'eu' } }, { 'lib/helper.js': 'export const x = 1;' });

    const catalog = marketplace.listCatalog();
    const available = catalog.find(plugin => plugin.name === 'extra-tools');
    assert.strictEqual(available.installed, false);
    assert.strictEqual(available.installable, true);

    const installed = await marketplace.install('extra-tools');
    assert.strictEqual(installed.installed, true);
    assert.strictEqual(installed.enabled, true);
    assert.strictEqual(installed.source, 'marketplace');
    assert.strictEqual(installed.uninstallable, true);
    assert.deepStrictEqual(installed.config, { region: 'eu' });
    assert.deepStrictEqual(loaded, ['extra-tools']);
    assert.strictEqual(reloads, 1);
    assert.ok(existsSync(path.join(pluginsDir, 'extra-tools', 'index.js')));
    assert.strictEqual(readFileSync(path.join(pluginsDir, 'extra-tools', 'lib', 'helper.js'), 'utf8'), 'export const x = 1;');

    await assert.rejects(() => marketplace.install('extra-tools'), /already installed/);
  });

  it('rejects installs without a package or with missing dependencies', async () => {
    await assert.rejects(() => marketplace.install('not-a-package'), /No package for "not-a-package"/);

    writePackage('needy', { dependencies: ['ghost'] });
    await assert.rejects(() => marketplace.install('needy'), /requires "ghost", which is not installed/);

    writePackage('dep-tools');
    await marketplace.install('dep-tools');
    db.prepare('UPDATE plugins SET enabled = 0 WHERE name = ?').run('dep-tools');
    writePackage('needy-two', { dependencies: ['dep-tools'] });
    await assert.rejects(() => marketplace.install('needy-two'), /requires "dep-tools", which is disabled/);
  });

  it('rolls back the file copy and registry row when loading fails', async () => {
    writePackage('broken');
    const failing = createMarketplace({
      database: db,
      pluginsDir,
      packagesDir,
      loadPlugin: async () => { throw new Error('plugin exploded'); },
      reload: async () => {},
      logger: silentLogger,
    });

    await assert.rejects(() => failing.install('broken'), /Install failed for "broken": plugin exploded/);
    assert.strictEqual(db.prepare('SELECT 1 FROM plugins WHERE name = ?').get('broken'), undefined);
    assert.ok(!existsSync(path.join(pluginsDir, 'broken')));
  });

  it('saves plugin config as a JSON object and exposes it in the catalog', () => {
    marketplace.setConfig('extra-tools', { region: 'us', token: 'abc' });
    const row = db.prepare('SELECT config FROM plugins WHERE name = ?').get('extra-tools');
    assert.deepStrictEqual(JSON.parse(row.config), { region: 'us', token: 'abc' });
    assert.deepStrictEqual(marketplace.listCatalog().find(plugin => plugin.name === 'extra-tools').config, { region: 'us', token: 'abc' });

    assert.throws(() => marketplace.setConfig('extra-tools', ['not', 'an', 'object']), /must be a JSON object/);
    assert.throws(() => marketplace.setConfig('missing-plugin', {}), /not installed/);
  });

  it('refuses to uninstall built-ins or plugins other plugins depend on', async () => {
    await assert.rejects(() => marketplace.uninstall('core-tools'), /built-in plugin/);

    writePackage('child-tools', { dependencies: ['extra-tools'] });
    await marketplace.install('child-tools');
    await assert.rejects(() => marketplace.uninstall('extra-tools'), /required by child-tools/);
  });

  it('uninstalls a marketplace plugin and removes its files', async () => {
    const result = await marketplace.uninstall('child-tools');
    assert.deepStrictEqual(result, { ok: true, name: 'child-tools' });
    assert.strictEqual(db.prepare('SELECT 1 FROM plugins WHERE name = ?').get('child-tools'), undefined);
    assert.ok(!existsSync(path.join(pluginsDir, 'child-tools')));
    assert.ok(existsSync(path.join(packagesDir, 'child-tools')), 'the package itself stays available');
  });

  it('skips invalid packages in the catalog and explains broken installs', async () => {
    writePackage('mismatch', { name: 'other-name' });
    const catalog = marketplace.listCatalog();
    assert.ok(!catalog.some(plugin => plugin.name === 'mismatch'));

    const dir = path.join(packagesDir, 'no-entry');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: 'no-entry', entryPoint: 'missing.js' }));
    await assert.rejects(() => marketplace.install('no-entry'), /missing its entry point/);
  });

  it('exposes deterministic sha256 checksums for local packages', () => {
    writePackage('checksummed', {}, { 'lib/a.js': 'export const a = 1;' });

    const first = marketplace.listCatalog().find(plugin => plugin.name === 'checksummed');
    assert.match(first.checksum, /^[a-f0-9]{64}$/);
    const second = marketplace.listCatalog().find(plugin => plugin.name === 'checksummed');
    assert.strictEqual(first.checksum, second.checksum);

    writeFileSync(path.join(packagesDir, 'checksummed', 'lib', 'a.js'), 'export const a = 2;');
    const changed = marketplace.listCatalog().find(plugin => plugin.name === 'checksummed');
    assert.notStrictEqual(first.checksum, changed.checksum);
  });

  it('refuses plugin names that escape the plugins directory', async () => {
    // A package planted next to plugins/ would be reachable through '../..'.
    const outsideSource = path.join(pluginsDir, 'outside-pkg');
    mkdirSync(outsideSource, { recursive: true });
    writeFileSync(path.join(outsideSource, 'manifest.json'), JSON.stringify({ name: 'outside-pkg', entryPoint: 'index.js' }));
    writeFileSync(path.join(outsideSource, 'index.js'), 'export default { tools: [] };');

    await assert.rejects(() => marketplace.install('../../outside-pkg'), /Invalid plugin name/);
    assert.ok(!existsSync(path.join(root, 'outside-pkg')), 'nothing is copied outside plugins/');

    // A row smuggled in through a data import must not let uninstall delete
    // files outside the plugins directory either.
    const outsideTarget = path.join(root, 'outside-installed');
    mkdirSync(outsideTarget, { recursive: true });
    writeFileSync(path.join(outsideTarget, 'keep.txt'), 'keep me');
    db.prepare('INSERT INTO plugins (name, version, entry_point, enabled, source) VALUES (?,?,?,?,?)')
      .run('../outside-installed', '1.0.0', 'index.js', 1, 'marketplace');
    await assert.rejects(() => marketplace.uninstall('../outside-installed'), /Invalid plugin name/);
    assert.ok(existsSync(path.join(outsideTarget, 'keep.txt')), 'files outside plugins/ must not be deleted');
  });

  it('writes and reads the local registry index with checksums', () => {
    const index = marketplace.writeRegistryIndex();
    assert.ok(Array.isArray(index.packages));
    const entry = index.packages.find(plugin => plugin.name === 'checksummed');
    assert.ok(entry);
    assert.match(entry.checksum, /^[a-f0-9]{64}$/);

    const onDisk = JSON.parse(readFileSync(marketplace.registryPath, 'utf8'));
    assert.strictEqual(onDisk.packages.find(plugin => plugin.name === 'checksummed').checksum, entry.checksum);
    assert.deepStrictEqual(
      marketplace.readRegistryIndex().packages.map(plugin => plugin.name),
      index.packages.map(plugin => plugin.name),
    );

    // Legacy index files written by the old tools.js generator stay readable.
    writeFileSync(marketplace.registryPath, JSON.stringify({ version: 1, updated: 1, plugins: [{ name: 'legacy' }] }));
    assert.strictEqual(marketplace.readRegistryIndex().packages[0].name, 'legacy');
  });
});
