// tools.js — Enhanced Plugin tool registry with hooks, dependencies, marketplace
import db from './db.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createMarketplace } from './marketplace-core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// NEXDESK_PLUGINS_DIR lets tests point the registry at a temp folder.
const PLUGINS_DIR = process.env.NEXDESK_PLUGINS_DIR || path.join(__dirname, '..', 'plugins');
const MARKETPLACE_DIR = path.join(PLUGINS_DIR, '.marketplace');

class ToolRegistry {
  constructor() {
    this.tools = new Map(); // name -> { schema, handler, plugin, hooks }
    this.plugins = new Map(); // pluginId -> { manifest, tools, hooks, dependencies }
    this.hooks = new Map(); // hookName -> Set<callback>
    this.executionOrder = []; // For dependency resolution
    this.marketplace = createMarketplace({
      database: db,
      pluginsDir: PLUGINS_DIR,
      loadPlugin: (name) => this.loadPlugin(name),
      reload: async () => { await this.loadAll(); },
      logger: console,
    });
  }

  // Hook system
  registerHook(hookName, callback, priority = 0) {
    if (!this.hooks.has(hookName)) this.hooks.set(hookName, new Set());
    this.hooks.get(hookName).add({ callback, priority });
    // Convert to sorted array for execution
    this.hooks.set(hookName, new Set([...this.hooks.get(hookName)].sort((a, b) => b.priority - a.priority)));
  }

  unregisterHook(hookName, callback) {
    const hooks = this.hooks.get(hookName);
    if (!hooks) return;
    // Hooks are stored as { callback, priority } entries, not raw callbacks.
    for (const entry of [...hooks]) {
      if (entry.callback === callback) hooks.delete(entry);
    }
  }

  async runHook(hookName, context) {
    const hooks = this.hooks.get(hookName);
    if (!hooks) return context;
    for (const { callback } of hooks) {
      try {
        context = await callback(context) || context;
      } catch (e) {
        console.error(`[Hook:${hookName}] Error:`, e);
      }
    }
    return context;
  }

  // Dependency resolution
  resolveDependencies(plugins) {
    const resolved = [];
    const visited = new Set();
    const visiting = new Set();

    const visit = (name) => {
      if (visiting.has(name)) throw new Error(`Circular dependency detected: ${name}`);
      if (visited.has(name)) return;
      
      visiting.add(name);
      const plugin = plugins.get(name);
      if (plugin?.manifest?.dependencies) {
        for (const dep of plugin.manifest.dependencies) {
          if (!plugins.has(dep)) throw new Error(`Missing dependency: ${dep} required by ${name}`);
          visit(dep);
        }
      }
      visiting.delete(name);
      visited.add(name);
      resolved.push(name);
    };

    for (const name of plugins.keys()) visit(name);
    return resolved;
  }

  async loadAll() {
    // Reloading (after enable/disable/install/uninstall) must not keep stale
    // tools or hooks from the previous pass.
    this.tools.clear();
    this.plugins.clear();
    this.hooks.clear();

    // Load from DB
    const rows = db.prepare(`
      SELECT t.*, p.name as plugin_name, p.entry_point as plugin_entry
      FROM tools t JOIN plugins p ON t.plugin_id = p.id
      WHERE p.enabled = 1
    `).all();
    for (const row of rows) {
      this.registerTool(row.name, JSON.parse(row.schema), row.handler, row.plugin_name);
    }
    
    // Auto-discover plugins in plugins/ dir
    if (existsSync(PLUGINS_DIR)) {
      const dirs = readdirSync(PLUGINS_DIR, { withFileTypes: true })
        .filter(d => d.isDirectory() && d.name !== '.marketplace')
        .map(d => d.name);
      
      // Load all plugin manifests first for dependency resolution
      const pluginManifests = new Map();
      for (const dir of dirs) {
        const manifestPath = path.join(PLUGINS_DIR, dir, 'manifest.json');
        if (!existsSync(manifestPath)) continue;
        try {
          const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
          pluginManifests.set(dir, { manifest, dir });
        } catch (error) {
          // One broken package must not take the whole registry down.
          console.warn(`[tools] Skipping plugin ${dir}: invalid manifest.json (${error.message})`);
        }
      }
      
      // Resolve load order based on dependencies
      try {
        this.executionOrder = this.resolveDependencies(pluginManifests);
      } catch (e) {
        console.error('[tools] Dependency resolution failed:', e.message);
        this.executionOrder = dirs; // Fallback to alphabetical
      }
      
      // Load in dependency order
      for (const name of this.executionOrder) {
        await this.loadPlugin(name);
      }
    }
    
    // Load marketplace index
    await this.loadMarketplaceIndex();

    // Publish the local registry snapshot once per load instead of per plugin.
    try {
      await this.updateMarketplaceIndex();
    } catch (e) {
      console.warn('[tools] Could not write marketplace index:', e.message);
    }

    console.log(`[tools] Loaded ${this.tools.size} tools from ${this.plugins.size} plugins`);
  }

  async loadMarketplaceIndex() {
    if (!existsSync(MARKETPLACE_DIR)) {
      // Create default marketplace index
      await this.updateMarketplaceIndex();
    }
  }

  async updateMarketplaceIndex() {
    // The registry index is owned by the marketplace core so the file on disk
    // and the catalog the UI shows always agree.
    return this.marketplace.writeRegistryIndex();
  }

  async loadPlugin(name) {
    const pluginPath = path.join(PLUGINS_DIR, name);
    const manifestPath = path.join(pluginPath, 'manifest.json');
    if (!existsSync(manifestPath)) return;
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    } catch (error) {
      console.warn(`[tools] Skipping plugin ${name}: invalid manifest.json (${error.message})`);
      return;
    }
    
    // Check dependencies
    if (manifest.dependencies) {
      for (const dep of manifest.dependencies) {
        if (!this.plugins.has(dep)) {
          console.warn(`[tools] Plugin ${name} depends on ${dep} which is not loaded`);
        }
      }
    }
    
    // Upsert in DB
    let pluginRow = db.prepare('SELECT * FROM plugins WHERE name = ?').get(name);
    if (!pluginRow) {
      const inserted = db.prepare('INSERT INTO plugins (name, version, description, entry_point, enabled, config, source) VALUES (?,?,?,?,?,?,?)')
        .run(name, manifest.version || '1.0.0', manifest.description || '', manifest.entryPoint || 'index.js', manifest.enabled === false ? 0 : 1, JSON.stringify(manifest.config || {}), 'builtin');
      pluginRow = db.prepare('SELECT * FROM plugins WHERE id = ?').get(inserted.lastInsertRowid);
    } else {
      // Never overwrite the enabled flag or user config: a restart must not
      // re-enable a disabled plugin or discard marketplace configuration.
      db.prepare('UPDATE plugins SET version=?, description=?, entry_point=? WHERE id=?')
        .run(manifest.version || '1.0.0', manifest.description || '', manifest.entryPoint || 'index.js', pluginRow.id);
    }
    const pluginId = pluginRow.id;
    const config = { ...(manifest.config || {}), ...parseConfig(pluginRow.config) };
    const pluginMeta = {
      manifest: { ...manifest, config },
      tools: [],
      hooks: {},
      id: pluginId,
      dependencies: manifest.dependencies || [],
      config,
      enabled: !!pluginRow.enabled,
    };
    this.plugins.set(name, pluginMeta);

    // Disabled plugins stay visible in the catalog but expose no tools.
    if (!pluginRow.enabled) return pluginMeta;

    // Load the plugin module
    const entryPath = path.join(pluginPath, manifest.entryPoint || 'index.js');
    if (!existsSync(entryPath)) return pluginMeta;
    const mod = await import('file://' + entryPath);
    const pluginTools = mod.tools || mod.default?.tools || [];
    const hooks = mod.hooks || mod.default?.hooks || {};

    // Register hooks from plugin
    for (const [hookName, callbacks] of Object.entries(hooks)) {
      const cbArray = Array.isArray(callbacks) ? callbacks : [callbacks];
      for (const cb of cbArray) {
        this.registerHook(hookName, cb.callback, cb.priority || 0);
      }
    }

    // Re-registering a plugin must not duplicate its tool rows on every reload.
    db.prepare('DELETE FROM tools WHERE plugin_id = ?').run(pluginId);
    for (const tool of pluginTools) {
      const handlerKey = typeof tool.handler === 'function' ? `__inline__${tool.name}` : tool.handler;
      db.prepare('INSERT OR REPLACE INTO tools (plugin_id, name, description, schema, handler) VALUES (?,?,?,?,?)')
        .run(pluginId, tool.name, tool.description || '', JSON.stringify(tool.schema), handlerKey);
      this.registerTool(tool.name, tool.schema, tool.handler, name);
    }

    pluginMeta.tools = pluginTools;
    pluginMeta.hooks = hooks;
    this.plugins.set(name, pluginMeta);
    return pluginMeta;
  }

  registerTool(name, schema, handler, plugin) {
    this.tools.set(name, { schema, handler, plugin });
  }

  getTool(name) { return this.tools.get(name); }
  getAllTools() { return Array.from(this.tools.entries()).map(([name, t]) => ({ name, schema: t.schema, plugin: t.plugin })); }

  // Get plugin info for marketplace
  getPluginInfo(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) return null;
    return {
      name: plugin.manifest.name,
      version: plugin.manifest.version,
      description: plugin.manifest.description,
      author: plugin.manifest.author,
      tags: plugin.manifest.tags || [],
      tools: plugin.tools.map(t => t.name),
      dependencies: plugin.dependencies,
      enabled: true,
    };
  }

  getAllPlugins() {
    return Array.from(this.plugins.entries()).map(([name, data]) => ({
      name,
      ...this.getPluginInfo(name),
    }));
  }

  async execute(name, args, context = {}) {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`Tool not found: ${name}`);

    // Plugin config is available to every handler through the context.
    context = { ...context, pluginConfig: this.plugins.get(tool.plugin)?.config || {} };

    // Hooks see a wrapper ({ toolName, args, context }) and may replace the
    // context; the handler itself must get the context, not the wrapper.
    const beforeHook = await this.runHook('tool:before', { toolName: name, args, context });
    context = beforeHook?.context ?? context;
    
    // Validate args against schema (basic)
    const validated = this.validateArgs(args, tool.schema);
    
    // Execute handler
    let fn = tool.handler;
    if (typeof fn !== 'function') {
      if (fn?.startsWith('__inline__')) {
        throw new Error(`Inline handler not registered in memory: ${name}`);
      }
      if (fn.includes(':')) {
        const [modPath, fnName] = fn.split(':');
        const mod = await import(modPath.startsWith('.') ? 'file://' + path.resolve(PLUGINS_DIR, tool.plugin, modPath) : modPath);
        fn = mod[fnName] || mod.default?.[fnName];
      } else {
        const mod = await import('file://' + path.resolve(PLUGINS_DIR, tool.plugin, fn));
        fn = mod.default || mod[fn];
      }
    }
    if (typeof fn !== 'function') throw new Error(`Handler not a function for ${name}`);
    
    let result = await fn(validated, context);
    
    // Post-execution hooks
    await this.runHook('tool:after', { toolName: name, args: validated, result, context });

    return result;
  }

  validateArgs(args, schema) {
    if (!schema?.properties) return args;
    const out = {};
    for (const [key, prop] of Object.entries(schema.properties)) {
      if (args[key] === undefined) {
        if (schema.required?.includes(key)) throw new Error(`Missing required arg: ${key}`);
        continue;
      }
      out[key] = args[key];
    }
    return out;
  }

  // Marketplace methods
  async searchMarketplace(query, tags = []) {
    const indexPath = path.join(MARKETPLACE_DIR, 'index.json');
    if (!existsSync(indexPath)) return [];
    
    const index = JSON.parse(readFileSync(indexPath, 'utf8'));
    let results = index.packages || index.plugins || [];
    
    if (query) {
      const q = query.toLowerCase();
      results = results.filter(p => 
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.tools || []).some(t => t.toLowerCase().includes(q))
      );
    }
    
    if (tags.length) {
      results = results.filter(p => (p.tags || []).some(t => tags.includes(t)));
    }
    
    return results;
  }

  // Marketplace: real local packages, see marketplace-core.js
  async getMarketplace() {
    return this.marketplace.listCatalog();
  }

  getMarketplaceIndex() {
    return this.marketplace.readRegistryIndex();
  }

  async installPlugin(name) {
    return this.marketplace.install(name);
  }

  async uninstallPlugin(name) {
    return this.marketplace.uninstall(name);
  }

  setPluginConfig(name, config) {
    return this.marketplace.setConfig(name, config);
  }
}

function parseConfig(value) {
  try {
    const parsed = JSON.parse(value || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export const tools = new ToolRegistry();
export default tools;