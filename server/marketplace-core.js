// marketplace-core.js — Real plugin install/uninstall/config against local packages.
// A plugin can only be installed from plugins/.marketplace/packages/<name>/;
// there is no remote registry, so the UI must not pretend there is one.
import path from 'node:path';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';

function readJSON(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

export function createMarketplace({ database, pluginsDir, packagesDir, loadPlugin, reload = async () => {}, logger = console } = {}) {
  if (!database) throw new Error('database is required');
  if (!pluginsDir) throw new Error('pluginsDir is required');
  const packageRoot = packagesDir || path.join(pluginsDir, '.marketplace', 'packages');

  function getPluginRow(name) {
    return database.prepare('SELECT * FROM plugins WHERE name = ?').get(name) || null;
  }

  function toolsFor(pluginName) {
    return database.prepare(`
      SELECT t.name FROM tools t JOIN plugins p ON t.plugin_id = p.id WHERE p.name = ? ORDER BY t.name
    `).all(pluginName).map(r => r.name);
  }

  function readPackage(name) {
    const dir = path.join(packageRoot, name);
    const manifestPath = path.join(dir, 'manifest.json');
    if (!existsSync(manifestPath)) return null;
    const manifest = readJSON(manifestPath);
    if (!manifest || typeof manifest !== 'object') throw new Error(`Invalid manifest.json in package "${name}"`);
    if (manifest.name && manifest.name !== name) throw new Error(`Package folder "${name}" contains a manifest for "${manifest.name}"`);
    const entryPoint = manifest.entryPoint || 'index.js';
    if (!existsSync(path.join(dir, entryPoint))) throw new Error(`Package "${name}" is missing its entry point ${entryPoint}`);
    return { name, dir, manifest, entryPoint };
  }

  function listPackages() {
    if (!existsSync(packageRoot)) return [];
    return readdirSync(packageRoot, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => d.name)
      .map(name => {
        try { return readPackage(name); } catch (error) {
          logger.warn?.(`[marketplace] Skipping package ${name}: ${error.message}`);
          return null;
        }
      })
      .filter(Boolean);
  }

  // Everything the UI needs: installed plugins plus packages that can be installed.
  function listCatalog() {
    const installed = new Map(database.prepare('SELECT * FROM plugins ORDER BY name').all().map(row => [row.name, row]));
    const packages = new Map(listPackages().map(pkg => [pkg.name, pkg]));
    const names = [...new Set([...installed.keys(), ...packages.keys()])].sort();

    return names.map(name => {
      const row = installed.get(name);
      const pkg = packages.get(name);
      const manifest = pkg?.manifest || {};
      return {
        name,
        version: row?.version || manifest.version || '0.0.0',
        description: row?.description || manifest.description || '',
        author: manifest.author || '',
        tags: manifest.tags || [],
        dependencies: manifest.dependencies || [],
        tools: row ? toolsFor(name) : (manifest.tools || []),
        installed: !!row,
        enabled: row ? !!row.enabled : false,
        source: row?.source || (pkg ? 'package' : 'unknown'),
        installable: !row && !!pkg,
        uninstallable: !!row && (row.source || 'builtin') === 'marketplace',
        config: row ? readConfig(row) : (manifest.config || {}),
      };
    });
  }

  function readConfig(row) {
    try { return JSON.parse(row.config || '{}'); } catch { return {}; }
  }

  async function install(name) {
    if (!name) throw new Error('Plugin name is required');
    if (getPluginRow(name)) throw new Error(`Plugin "${name}" is already installed`);
    const pkg = readPackage(name);
    if (!pkg) {
      throw new Error(`No package for "${name}". Add it to ${packageRoot} first: this marketplace has no remote registry.`);
    }

    for (const dependency of pkg.manifest.dependencies || []) {
      const dep = getPluginRow(dependency);
      if (!dep) throw new Error(`Plugin "${name}" requires "${dependency}", which is not installed`);
      if (!dep.enabled) throw new Error(`Plugin "${name}" requires "${dependency}", which is disabled`);
    }

    const target = path.join(pluginsDir, name);
    if (existsSync(target)) throw new Error(`Plugin directory already exists: ${target}`);

    cpSync(pkg.dir, target, { recursive: true });
    const inserted = database.prepare(`
      INSERT INTO plugins (name, version, description, entry_point, enabled, config, source)
      VALUES (?,?,?,?,1,?,?)
    `).run(name, pkg.manifest.version || '1.0.0', pkg.manifest.description || '', pkg.entryPoint, JSON.stringify(pkg.manifest.config || {}), 'marketplace');

    try {
      await loadPlugin(name);
    } catch (error) {
      // Roll back the file copy and registry row so a broken package leaves no trace.
      rmSync(target, { recursive: true, force: true });
      database.prepare('DELETE FROM plugins WHERE name = ?').run(name);
      throw new Error(`Install failed for "${name}": ${error.message}`);
    }

    await reload();
    logger.log?.(`[marketplace] Installed ${name} (#${inserted.lastInsertRowid})`);
    return listCatalog().find(plugin => plugin.name === name);
  }

  async function uninstall(name) {
    const row = getPluginRow(name);
    if (!row) throw new Error(`Plugin "${name}" is not installed`);
    if ((row.source || 'builtin') !== 'marketplace') {
      throw new Error(`"${name}" is a built-in plugin and cannot be uninstalled. Disable it instead.`);
    }

    // Refuse to break other plugins that depend on this one.
    const dependents = database.prepare('SELECT name FROM plugins WHERE id != ?').all(row.id).filter(other => {
      const manifestPath = path.join(pluginsDir, other.name, 'manifest.json');
      const manifest = existsSync(manifestPath) ? readJSON(manifestPath) : null;
      return (manifest?.dependencies || []).includes(name);
    }).map(other => other.name);
    if (dependents.length) throw new Error(`Cannot uninstall "${name}": required by ${dependents.join(', ')}`);

    database.prepare('DELETE FROM plugins WHERE id = ?').run(row.id); // tools cascade
    rmSync(path.join(pluginsDir, name), { recursive: true, force: true });
    await reload();
    logger.log?.(`[marketplace] Uninstalled ${name}`);
    return { ok: true, name };
  }

  function setConfig(name, config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('config must be a JSON object');
    const row = getPluginRow(name);
    if (!row) throw new Error(`Plugin "${name}" is not installed`);
    database.prepare('UPDATE plugins SET config = ? WHERE id = ?').run(JSON.stringify(config), row.id);
    return { ok: true, name, config };
  }

  return { listCatalog, listPackages, install, uninstall, setConfig, packageRoot };
}
