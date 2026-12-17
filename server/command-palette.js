// command-palette.js — Smart Command Palette System
// Macros, user-defined commands, scripting, command chaining
import db from './db.js';
import tools from './tools.js';
import workflows from './workflows.js';
import { randomBytes } from 'node:crypto';

// Built-in command categories
const COMMAND_CATEGORIES = {
  navigation: { name: 'Navigation', icon: 'compass', color: 'blue' },
  action: { name: 'Actions', icon: 'zap', color: 'purple' },
  workflow: { name: 'Workflows', icon: 'git-branch', color: 'green' },
  ai: { name: 'AI', icon: 'brain', color: 'pink' },
  system: { name: 'System', icon: 'settings', color: 'gray' },
  custom: { name: 'Custom', icon: 'plus-circle', color: 'orange' },
};

// Built-in commands
const BUILTIN_COMMANDS = {
  // Navigation
  'go:dashboard': { name: 'Go to Dashboard', category: 'navigation', action: { type: 'navigate', target: 'dashboard' }, shortcut: '⌘D' },
  'go:projects': { name: 'Go to Projects', category: 'navigation', action: { type: 'navigate', target: 'projects' }, shortcut: '⌘P' },
  'go:tasks': { name: 'Go to Tasks', category: 'navigation', action: { type: 'navigate', target: 'tasks' }, shortcut: '⌘T' },
  'go:notes': { name: 'Go to Notes', category: 'navigation', action: { type: 'navigate', target: 'notes' }, shortcut: '⌘N' },
  'go:calendar': { name: 'Go to Calendar', category: 'navigation', action: { type: 'navigate', target: 'calendar' }, shortcut: '⌘C' },
  'go:chat': { name: 'Ask Rhode', category: 'navigation', action: { type: 'navigate', target: 'chat' }, shortcut: '⌘K' },
  'go:search': { name: 'Search Workspace', category: 'navigation', action: { type: 'navigate', target: 'search' }, shortcut: '⌘F' },
  'go:vault': { name: 'Open Vault', category: 'navigation', action: { type: 'navigate', target: 'vault' }, shortcut: '⌘V' },
  'go:settings': { name: 'Open Settings', category: 'navigation', action: { type: 'navigate', target: 'settings' }, shortcut: '⌘,' },

  // Actions
  'new:project': { name: 'New Project', category: 'action', action: { type: 'modal', modal: 'project-form' }, shortcut: '⌘⇧P' },
  'new:task': { name: 'New Task', category: 'action', action: { type: 'modal', modal: 'task-form' }, shortcut: '⌘⇧T' },
  'new:note': { name: 'New Note', category: 'action', action: { type: 'modal', modal: 'note-form' }, shortcut: '⌘⇧N' },
  'new:event': { name: 'New Calendar Event', category: 'action', action: { type: 'modal', modal: 'event-form' }, shortcut: '⌘⇧E' },
  'new:chat': { name: 'New Chat', category: 'action', action: { type: 'new_chat' }, shortcut: '⌘⇧C' },

  // Workflows
  'wf:run': { name: 'Run Workflow', category: 'workflow', action: { type: 'workflow_run' }, shortcut: '⌘R' },
  'wf:list': { name: 'List Workflows', category: 'workflow', action: { type: 'navigate', target: 'workflows' } },
  'wf:new': { name: 'New Workflow', category: 'workflow', action: { type: 'modal', modal: 'workflow-form' } },

  // AI
  'ai:summarize': { name: 'Summarize Text', category: 'ai', action: { type: 'tool', tool: 'ai_summarize', argsPrompt: 'text' } },
  'ai:explain': { name: 'Explain Code', category: 'ai', action: { type: 'tool', tool: 'ai_explain_code', argsPrompt: 'code' } },
  'ai:tasks': { name: 'Generate Tasks', category: 'ai', action: { type: 'tool', tool: 'ai_generate_tasks', argsPrompt: 'goal' } },
  'ai:translate': { name: 'Translate Text', category: 'ai', action: { type: 'tool', tool: 'ai_translate', argsPrompt: 'text' } },
  'ai:review': { name: 'Review Writing', category: 'ai', action: { type: 'tool', tool: 'ai_review_text', argsPrompt: 'text' } },

  // System
  'theme:toggle': { name: 'Toggle Theme', category: 'system', action: { type: 'theme_toggle' } },
  'theme:light': { name: 'Light Theme', category: 'system', action: { type: 'theme_set', value: 'light' } },
  'theme:dark': { name: 'Dark Theme', category: 'system', action: { type: 'theme_set', value: 'dark' } },
  'theme:system': { name: 'System Theme', category: 'system', action: { type: 'theme_set', value: 'system' } },
  'logout': { name: 'Sign Out', category: 'system', action: { type: 'logout' } },
};

// Only whitelisted columns can be updated: request body keys must never be
// interpolated into SQL directly.
function buildUpdate(data, fields, jsonFields = new Set()) {
  const updates = [];
  const values = [];
  for (const [key, value] of Object.entries(data || {})) {
    if (key === 'id' || !fields.has(key)) continue;
    updates.push(`${key} = ?`);
    values.push(jsonFields.has(key) ? JSON.stringify(value) : value);
  }
  return { updates, values };
}

function requireName(name) {
  if (typeof name !== 'string' || !name.trim()) throw new Error('Name is required');
  return name.trim();
}

class CommandPaletteEngine {
  constructor() {
    this.commands = new Map();
    this.macros = new Map();
    this.chains = new Map();
    this.history = [];
    this.initTables();
    this.loadBuiltins();
    this.loadCustomCommands();
    this.loadMacros();
    this.loadChains();
    this.loadHistory();
  }

  initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS palette_commands (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        category TEXT NOT NULL,
        action TEXT NOT NULL, -- JSON
        shortcut TEXT,
        icon TEXT,
        enabled INTEGER DEFAULT 1,
        is_custom INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS palette_macros (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        commands TEXT NOT NULL, -- JSON array of command IDs
        shortcut TEXT,
        icon TEXT,
        enabled INTEGER DEFAULT 1,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS palette_chains (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        steps TEXT NOT NULL, -- JSON array of {commandId, args, condition}
        shortcut TEXT,
        icon TEXT,
        enabled INTEGER DEFAULT 1,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS palette_history (
        id TEXT PRIMARY KEY,
        command_id TEXT,
        args TEXT, -- JSON
        result TEXT, -- JSON
        success INTEGER,
        executed_at INTEGER DEFAULT (strftime('%s','now')),
        duration_ms INTEGER
      );
    `);
  }

  loadBuiltins() {
    for (const [id, cmd] of Object.entries(BUILTIN_COMMANDS)) {
      this.registerCommand({
        id,
        name: cmd.name,
        category: cmd.category,
        action: JSON.stringify(cmd.action),
        shortcut: cmd.shortcut,
        icon: cmd.icon,
        is_custom: 0,
      });
    }
  }

  loadCustomCommands() {
    const rows = db.prepare('SELECT * FROM palette_commands WHERE is_custom = 1 AND enabled = 1').all();
    for (const row of rows) {
      this.commands.set(row.id, {
        id: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
        action: JSON.parse(row.action),
        shortcut: row.shortcut,
        icon: row.icon,
        isCustom: true,
      });
    }
  }

  loadMacros() {
    const rows = db.prepare('SELECT * FROM palette_macros WHERE enabled = 1').all();
    for (const row of rows) {
      this.macros.set(row.id, {
        id: row.id,
        name: row.name,
        description: row.description,
        commands: JSON.parse(row.commands),
        shortcut: row.shortcut,
        icon: row.icon,
      });
    }
  }

  loadChains() {
    const rows = db.prepare('SELECT * FROM palette_chains WHERE enabled = 1').all();
    for (const row of rows) {
      this.chains.set(row.id, {
        id: row.id,
        name: row.name,
        description: row.description,
        steps: JSON.parse(row.steps),
        shortcut: row.shortcut,
        icon: row.icon,
      });
    }
  }

  // Recent history survives a restart instead of starting empty every boot.
  loadHistory() {
    const rows = db.prepare('SELECT * FROM palette_history ORDER BY executed_at DESC LIMIT 100').all();
    this.history = rows.map(row => {
      let args = {};
      let result = null;
      try { args = JSON.parse(row.args || '{}'); } catch {}
      try { result = JSON.parse(row.result || 'null'); } catch {}
      return {
        id: row.id,
        commandId: row.command_id,
        args,
        result,
        success: !!row.success,
        // Legacy rows used SQLite's seconds default; new rows store milliseconds.
        timestamp: row.executed_at < 1e12 ? row.executed_at * 1000 : row.executed_at,
        duration: row.duration_ms,
      };
    });
  }

  // Command registration
  registerCommand(cmd) {
    this.commands.set(cmd.id, {
      id: cmd.id,
      name: cmd.name,
      description: cmd.description,
      category: cmd.category,
      action: typeof cmd.action === 'string' ? JSON.parse(cmd.action) : cmd.action,
      shortcut: cmd.shortcut,
      icon: cmd.icon,
      isCustom: cmd.is_custom || false,
    });
  }

  async createCommand(data = {}) {
    const name = requireName(data.name);
    if (!data.action || typeof data.action !== 'object' || Array.isArray(data.action)) {
      throw new Error('Action is required and must be an object');
    }
    const id = 'custom:' + randomBytes(12).toString('hex');
    const cmd = {
      id,
      name,
      description: data.description,
      category: data.category || 'custom',
      action: data.action,
      shortcut: data.shortcut,
      icon: data.icon,
      isCustom: true,
    };
    
    db.prepare(`
      INSERT INTO palette_commands (id, name, description, category, action, shortcut, icon, is_custom)
      VALUES (?,?,?,?,?,?,?,?)
    `).run(id, name, data.description || '', data.category || 'custom', 
      JSON.stringify(data.action), data.shortcut || '', data.icon || '', 1);
    
    this.commands.set(id, cmd);
    return cmd;
  }

  async updateCommand(id, data) {
    const cmd = this.commands.get(id);
    if (!cmd) throw new Error('Command not found');
    if (!cmd.isCustom) throw new Error('Cannot edit built-in command');

    const { updates, values } = buildUpdate(data, new Set(['name', 'description', 'category', 'action', 'shortcut', 'icon', 'enabled']), new Set(['action']));
    if (!updates.length) throw new Error('No fields to update');
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);

    db.prepare(`UPDATE palette_commands SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const { id: _ignored, ...applied } = data;
    Object.assign(cmd, applied);
    if (data.action) cmd.action = typeof data.action === 'string' ? JSON.parse(data.action) : data.action;

    return cmd;
  }

  async deleteCommand(id) {
    const cmd = this.commands.get(id);
    if (!cmd || !cmd.isCustom) throw new Error('Cannot delete built-in command');
    
    db.prepare('DELETE FROM palette_commands WHERE id = ?').run(id);
    this.commands.delete(id);
  }

  // Command execution
  async executeCommand(commandId, args = {}, context = {}, stack = []) {
    if (stack.includes(commandId)) {
      throw new Error(`Circular palette reference: ${[...stack, commandId].join(' -> ')}`);
    }
    const startTime = Date.now();
    const command = this.commands.get(commandId) || this.macros.get(commandId) || this.chains.get(commandId);
    
    if (!command) {
      throw new Error(`Command not found: ${commandId}`);
    }

    let result;
    let success = true;
    let error = null;

    try {
      if (this.macros.has(commandId)) {
        result = await this.executeMacro(command, args, context, [...stack, commandId]);
      } else if (this.chains.has(commandId)) {
        result = await this.executeChain(command, args, context, [...stack, commandId]);
      } else {
        result = await this.executeAction(command.action, args, context);
      }
    } catch (e) {
      success = false;
      error = e.message;
      result = { error: e.message };
    }

    // Record history
    const historyId = randomBytes(16).toString('hex');
    db.prepare(`
      INSERT INTO palette_history (id, command_id, args, result, success, executed_at, duration_ms)
      VALUES (?,?,?,?,?,?,?)
    `).run(historyId, commandId, JSON.stringify(args), JSON.stringify(result), success ? 1 : 0, Date.now(), Date.now() - startTime);

    this.history.unshift({ id: historyId, commandId, args, result, success, error, timestamp: Date.now(), duration: Date.now() - startTime });
    if (this.history.length > 1000) this.history.pop();

    if (!success) throw new Error(error);
    return result;
  }

  async executeAction(action, args, context) {
    const { type } = action;
    
    switch (type) {
      case 'navigate':
        return { type: 'navigate', target: action.target };
      
      case 'modal':
        return { type: 'modal', modal: action.modal };
      
      case 'new_chat':
        return { type: 'new_chat' };
      
      case 'theme_toggle':
        // Handled on frontend
        return { type: 'theme_toggle' };
      
      case 'theme_set':
        return { type: 'theme_set', value: action.value };
      
      case 'logout':
        return { type: 'logout' };
      
      case 'tool': {
        // The frontend prompts for argsPrompt and sends it back as args. A
        // server-side placeholder would silently discard what the user typed.
        const toolArgs = args && typeof args === 'object' ? { ...args } : {};
        if (action.argsPrompt && toolArgs[action.argsPrompt] === undefined) {
          throw new Error(`Command for tool "${action.tool}" needs a "${action.argsPrompt}" argument`);
        }
        const tool = await tools.execute(action.tool, toolArgs, context);
        return { type: 'tool_result', tool: action.tool, result: tool };
      }
      
      case 'workflow_run':
        return { type: 'workflow_run' };
      
      default:
        throw new Error(`Unknown action type: ${type}`);
    }
  }

  async executeMacro(macro, args, context, stack = []) {
    const results = [];
    for (const cmdId of macro.commands) {
      if (!this.commands.has(cmdId)) {
        throw new Error(`Macro "${macro.name}" references a missing command: ${cmdId}`);
      }
      // Merge macro args with provided args
      const mergedArgs = { ...args };
      const result = await this.executeCommand(cmdId, mergedArgs, context, stack);
      results.push({ command: cmdId, result });
    }
    return { type: 'macro_result', macro: macro.id, results };
  }

  async executeChain(chain, args, context, stack = []) {
    let currentData = { ...args };
    const steps = [];

    for (const step of chain.steps) {
      const { commandId, args: stepArgs = {}, condition } = step;
      if (!commandId) throw new Error(`Chain "${chain.name}" has a step without a command`);

      // Check condition
      if (condition) {
        const condResult = await this.evaluateCondition(condition, currentData, context);
        if (!condResult) {
          steps.push({ command: commandId, skipped: true });
          continue;
        }
      }

      const result = await this.executeCommand(commandId, { ...currentData, ...stepArgs }, context, stack);
      steps.push({ command: commandId, result });

      // Merge result into current data for next step
      if (result && typeof result === 'object') {
        currentData = { ...currentData, ...result };
      }
    }
    return { type: 'chain_result', chain: chain.id, steps, finalData: currentData };
  }

  async evaluateCondition(condition, data, context) {
    // Simple condition evaluation
    if (typeof condition === 'string') {
      try {
        return new Function('data', 'context', `return ${condition}`)(data, context);
      } catch {
        return false;
      }
    }
    return true;
  }

  // Macro management
  validateMacroCommands(commands) {
    if (!Array.isArray(commands) || commands.length === 0) throw new Error('A macro needs at least one command');
    for (const cmdId of commands) {
      if (!this.commands.has(cmdId)) throw new Error(`Unknown command in macro: ${cmdId}`);
    }
    return commands;
  }

  validateChainSteps(steps) {
    if (!Array.isArray(steps) || steps.length === 0) throw new Error('A chain needs at least one step');
    return steps.map((step, index) => {
      if (!step || typeof step.commandId !== 'string' || !step.commandId) {
        throw new Error(`Chain step ${index + 1} needs a commandId`);
      }
      if (!this.commands.has(step.commandId) && !this.macros.has(step.commandId) && !this.chains.has(step.commandId)) {
        throw new Error(`Unknown command in chain step ${index + 1}: ${step.commandId}`);
      }
      if (step.args !== undefined && (typeof step.args !== 'object' || Array.isArray(step.args) || step.args === null)) {
        throw new Error(`Chain step ${index + 1} args must be an object`);
      }
      if (step.condition !== undefined && typeof step.condition !== 'string') {
        throw new Error(`Chain step ${index + 1} condition must be a string`);
      }
      return { commandId: step.commandId, args: step.args || {}, condition: step.condition || '' };
    });
  }

  async createMacro(data = {}) {
    const name = requireName(data.name);
    const commands = this.validateMacroCommands(data.commands);
    const id = 'macro:' + randomBytes(12).toString('hex');
    const macro = {
      id,
      name,
      description: data.description,
      commands,
      shortcut: data.shortcut,
      icon: data.icon,
    };
    
    db.prepare(`
      INSERT INTO palette_macros (id, name, description, commands, shortcut, icon)
      VALUES (?,?,?,?,?,?)
    `).run(id, name, data.description || '', JSON.stringify(commands), data.shortcut || '', data.icon || '');
    
    this.macros.set(id, macro);
    return macro;
  }

  async updateMacro(id, data = {}) {
    const macro = this.macros.get(id);
    if (!macro) throw new Error('Macro not found');
    if (data.name !== undefined) requireName(data.name);
    if (data.commands !== undefined) this.validateMacroCommands(data.commands);

    const { updates, values } = buildUpdate(data, new Set(['name', 'description', 'commands', 'shortcut', 'icon', 'enabled']), new Set(['commands']));
    if (!updates.length) throw new Error('No fields to update');
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE palette_macros SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    
    const { id: _ignored, ...applied } = data;
    Object.assign(macro, applied);
    if (data.commands) macro.commands = data.commands;
    
    return macro;
  }

  async deleteMacro(id) {
    db.prepare('DELETE FROM palette_macros WHERE id = ?').run(id);
    this.macros.delete(id);
  }

  // Chain management
  async createChain(data = {}) {
    const name = requireName(data.name);
    const steps = this.validateChainSteps(data.steps);
    const id = 'chain:' + randomBytes(12).toString('hex');
    const chain = {
      id,
      name,
      description: data.description,
      steps,
      shortcut: data.shortcut,
      icon: data.icon,
    };
    
    db.prepare(`
      INSERT INTO palette_chains (id, name, description, steps, shortcut, icon)
      VALUES (?,?,?,?,?,?)
    `).run(id, name, data.description || '', JSON.stringify(steps), data.shortcut || '', data.icon || '');
    
    this.chains.set(id, chain);
    return chain;
  }

  async updateChain(id, data = {}) {
    const chain = this.chains.get(id);
    if (!chain) throw new Error('Chain not found');
    if (data.name !== undefined) requireName(data.name);
    if (data.steps !== undefined) this.validateChainSteps(data.steps);

    const { updates, values } = buildUpdate(data, new Set(['name', 'description', 'steps', 'shortcut', 'icon', 'enabled']), new Set(['steps']));
    if (!updates.length) throw new Error('No fields to update');
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE palette_chains SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    
    const { id: _ignored, ...applied } = data;
    Object.assign(chain, applied);
    if (data.steps) chain.steps = data.steps;
    
    return chain;
  }

  async deleteChain(id) {
    db.prepare('DELETE FROM palette_chains WHERE id = ?').run(id);
    this.chains.delete(id);
  }

  listMacros() { return [...this.macros.values()]; }
  listChains() { return [...this.chains.values()]; }

  // Search and listing
  searchCommands(query, options = {}) {
    const { category, limit = 50, includeBuiltins = true, includeCustom = true, includeMacros = true, includeChains = true } = options;
    const q = String(query || '').toLowerCase();
    const max = Math.max(1, Math.min(500, Number(limit) || 50));
    
    const results = [];
    
    for (const cmd of this.commands.values()) {
      if (!includeBuiltins && !cmd.isCustom) continue;
      if (!includeCustom && cmd.isCustom) continue;
      if (category && cmd.category !== category) continue;
      
      const matches = cmd.name.toLowerCase().includes(q) ||
        cmd.id.toLowerCase().includes(q) ||
        (cmd.description && cmd.description.toLowerCase().includes(q)) ||
        (cmd.shortcut && cmd.shortcut.toLowerCase().includes(q));
      
      if (matches || !q) {
        results.push({ ...cmd, type: 'command' });
      }
    }
    
    if (includeMacros) {
      for (const macro of this.macros.values()) {
        if (category && (macro.category || 'custom') !== category) continue;
        if (macro.name.toLowerCase().includes(q) || !q) {
          results.push({ ...macro, type: 'macro' });
        }
      }
    }
    
    if (includeChains) {
      for (const chain of this.chains.values()) {
        if (category && (chain.category || 'custom') !== category) continue;
        if (chain.name.toLowerCase().includes(q) || !q) {
          results.push({ ...chain, type: 'chain' });
        }
      }
    }
    
    // Sort: exact matches first, then by category priority
    const categoryOrder = { navigation: 1, action: 2, workflow: 3, ai: 4, system: 5, custom: 6 };
    results.sort((a, b) => {
      const aExact = a.name.toLowerCase() === q;
      const bExact = b.name.toLowerCase() === q;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;
      return (categoryOrder[a.category] || 99) - (categoryOrder[b.category] || 99);
    });
    
    return results.slice(0, max);
  }

  getCategories() {
    return COMMAND_CATEGORIES;
  }

  getHistory(limit = 50) {
    const max = Math.max(1, Math.min(1000, Number(limit) || 50));
    return this.history.slice(0, max);
  }
}

// Initialize
const commandPalette = new CommandPaletteEngine();

export default commandPalette;
export { COMMAND_CATEGORIES, BUILTIN_COMMANDS };