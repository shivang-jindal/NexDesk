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

  async createCommand(data) {
    const id = 'custom:' + randomBytes(12).toString('hex');
    const cmd = {
      id,
      name: data.name,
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
    `).run(id, data.name, data.description || '', data.category || 'custom', 
      JSON.stringify(data.action), data.shortcut || '', data.icon || '', 1);
    
    this.commands.set(id, cmd);
    return cmd;
  }

  async updateCommand(id, data) {
    const cmd = this.commands.get(id);
    if (!cmd) throw new Error('Command not found');
    
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'action') {
        updates.push('action = ?');
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE palette_commands SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    
    Object.assign(cmd, data);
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
  async executeCommand(commandId, args = {}, context = {}) {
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
        result = await this.executeMacro(command, args, context);
      } else if (this.chains.has(commandId)) {
        result = await this.executeChain(command, args, context);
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
      
      case 'tool':
        const tool = await tools.execute(action.tool, action.argsPrompt ? this.promptForArgs(action.argsPrompt) : args, context);
        return { type: 'tool_result', tool: action.tool, result: tool };
      
      case 'workflow_run':
        return { type: 'workflow_run' };
      
      default:
        throw new Error(`Unknown action type: ${type}`);
    }
  }

  async executeMacro(macro, args, context) {
    const results = [];
    for (const cmdId of macro.commands) {
      const cmd = this.commands.get(cmdId);
      if (!cmd) continue;
      
      // Merge macro args with provided args
      const mergedArgs = { ...args };
      // In a real implementation, each macro step could have its own args
      const result = await this.executeCommand(cmdId, mergedArgs, context);
      results.push({ command: cmdId, result });
    }
    return { type: 'macro_result', macro: macro.id, results };
  }

  async executeChain(chain, args, context) {
    let currentData = { ...args };
    
    for (const step of chain.steps) {
      const { commandId, args: stepArgs = {}, condition } = step;
      
      // Check condition
      if (condition) {
        const condResult = await this.evaluateCondition(condition, currentData, context);
        if (!condResult) continue;
      }
      
      const result = await this.executeCommand(commandId, { ...currentData, ...stepArgs }, context);
      
      // Merge result into current data for next step
      if (result && typeof result === 'object') {
        currentData = { ...currentData, ...result };
      }
    }
    return { type: 'chain_result', chain: chain.id, finalData: currentData };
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

  promptForArgs(prompt) {
    // This would be handled by the frontend showing a prompt
    return { _prompt: prompt };
  }

  // Macro management
  async createMacro(data) {
    const id = 'macro:' + randomBytes(12).toString('hex');
    const macro = {
      id,
      name: data.name,
      description: data.description,
      commands: data.commands || [],
      shortcut: data.shortcut,
      icon: data.icon,
    };
    
    db.prepare(`
      INSERT INTO palette_macros (id, name, description, commands, shortcut, icon)
      VALUES (?,?,?,?,?,?)
    `).run(id, data.name, data.description || '', JSON.stringify(data.commands || []), data.shortcut || '', data.icon || '');
    
    this.macros.set(id, macro);
    return macro;
  }

  async updateMacro(id, data) {
    const macro = this.macros.get(id);
    if (!macro) throw new Error('Macro not found');
    
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'commands') {
        updates.push('commands = ?');
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE palette_macros SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    
    Object.assign(macro, data);
    if (data.commands) macro.commands = data.commands;
    
    return macro;
  }

  async deleteMacro(id) {
    db.prepare('DELETE FROM palette_macros WHERE id = ?').run(id);
    this.macros.delete(id);
  }

  // Chain management
  async createChain(data) {
    const id = 'chain:' + randomBytes(12).toString('hex');
    const chain = {
      id,
      name: data.name,
      description: data.description,
      steps: data.steps || [],
      shortcut: data.shortcut,
      icon: data.icon,
    };
    
    db.prepare(`
      INSERT INTO palette_chains (id, name, description, steps, shortcut, icon)
      VALUES (?,?,?,?,?,?)
    `).run(id, data.name, data.description || '', JSON.stringify(data.steps || []), data.shortcut || '', data.icon || '');
    
    this.chains.set(id, chain);
    return chain;
  }

  async updateChain(id, data) {
    const chain = this.chains.get(id);
    if (!chain) throw new Error('Chain not found');
    
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'steps') {
        updates.push('steps = ?');
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE palette_chains SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    
    Object.assign(chain, data);
    if (data.steps) chain.steps = data.steps;
    
    return chain;
  }

  async deleteChain(id) {
    db.prepare('DELETE FROM palette_chains WHERE id = ?').run(id);
    this.chains.delete(id);
  }

  // Search and listing
  searchCommands(query, options = {}) {
    const { category, limit = 50, includeBuiltins = true, includeCustom = true, includeMacros = true, includeChains = true } = options;
    const q = query.toLowerCase();
    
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
        if (category && macro.category !== category) continue;
        if (macro.name.toLowerCase().includes(q) || !q) {
          results.push({ ...macro, type: 'macro' });
        }
      }
    }
    
    if (includeChains) {
      for (const chain of this.chains.values()) {
        if (category && chain.category !== category) continue;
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
    
    return results.slice(0, limit);
  }

  getCategories() {
    return COMMAND_CATEGORIES;
  }

  getHistory(limit = 50) {
    return this.history.slice(0, limit);
  }
}

// Initialize
const commandPalette = new CommandPaletteEngine();

export default commandPalette;
export { COMMAND_CATEGORIES, BUILTIN_COMMANDS };