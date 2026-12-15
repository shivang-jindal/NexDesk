// dashboards.js — Custom Dashboard Builder
// Drag-drop widget builder, layouts, templates
import db from './db.js';
import { randomBytes } from 'node:crypto';

// Widget types available
const WIDGET_TYPES = {
  // Data widgets
  'widget:projects': { name: 'Projects Overview', category: 'data', icon: 'folder', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:tasks': { name: 'Task List', category: 'data', icon: 'check-square', sizes: ['sm', 'md', 'lg', 'xl'], defaultSize: 'md' },
  'widget:notes': { name: 'Recent Notes', category: 'data', icon: 'file-text', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:calendar': { name: 'Upcoming Events', category: 'data', icon: 'calendar', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:vault': { name: 'Vault Items', category: 'data', icon: 'lock', sizes: ['sm', 'md'], defaultSize: 'sm' },
  'widget:sustainability': { name: 'Sustainability Tracker', category: 'data', icon: 'leaf', sizes: ['sm', 'md'], defaultSize: 'md' },
  
  // Chart widgets
  'widget:chart:tasks': { name: 'Tasks by Status', category: 'chart', icon: 'bar-chart', chartType: 'pie', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:chart:projects': { name: 'Project Progress', category: 'chart', icon: 'trending-up', chartType: 'bar', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:chart:sustainability': { name: 'Carbon Footprint', category: 'chart', icon: 'cloud', chartType: 'line', sizes: ['md', 'lg', 'xl'], defaultSize: 'lg' },
  'widget:chart:activity': { name: 'Activity Heatmap', category: 'chart', icon: 'calendar', chartType: 'heatmap', sizes: ['md', 'lg', 'xl'], defaultSize: 'lg' },
  
  // AI widgets
  'widget:rhode': { name: 'Rhode AI Chat', category: 'ai', icon: 'message-square', sizes: ['md', 'lg', 'xl'], defaultSize: 'lg' },
  'widget:ai:summary': { name: 'AI Daily Summary', category: 'ai', icon: 'file-text', sizes: ['md', 'lg'], defaultSize: 'md' },
  'widget:ai:insights': { name: 'AI Insights', category: 'ai', icon: 'lightbulb', sizes: ['md', 'lg'], defaultSize: 'md' },
  
  // Utility widgets
  'widget:clock': { name: 'World Clock', category: 'utility', icon: 'clock', sizes: ['sm', 'md'], defaultSize: 'sm' },
  'widget:weather': { name: 'Weather', category: 'utility', icon: 'cloud-sun', sizes: ['sm', 'md'], defaultSize: 'sm' },
  'widget:focus': { name: 'Focus Timer', category: 'utility', icon: 'timer', sizes: ['sm', 'md'], defaultSize: 'md' },
  'widget:search': { name: 'Quick Search', category: 'utility', icon: 'search', sizes: ['sm', 'md'], defaultSize: 'md' },
  'widget:quick-actions': { name: 'Quick Actions', category: 'utility', icon: 'zap', sizes: ['sm', 'md', 'lg'], defaultSize: 'md' },
  'widget:shortcuts': { name: 'Keyboard Shortcuts', category: 'utility', icon: 'keyboard', sizes: ['sm', 'md'], defaultSize: 'sm' },
  
  // Custom widgets
  'widget:custom:markdown': { name: 'Markdown', category: 'custom', icon: 'file-text', sizes: ['sm', 'md', 'lg', 'xl'], defaultSize: 'md' },
  'widget:custom:html': { name: 'Custom HTML', category: 'custom', icon: 'code', sizes: ['sm', 'md', 'lg', 'xl'], defaultSize: 'md' },
  'widget:custom:iframe': { name: 'Embedded Page', category: 'custom', icon: 'monitor', sizes: ['lg', 'xl'], defaultSize: 'xl' },
};

// Dashboard layout presets
const LAYOUT_PRESETS = {
  default: {
    name: 'Default',
    description: 'Balanced overview',
    layout: [
      { id: 'w1', type: 'widget:projects', x: 0, y: 0, w: 6, h: 4 },
      { id: 'w2', type: 'widget:tasks', x: 6, y: 0, w: 6, h: 4 },
      { id: 'w3', type: 'widget:calendar', x: 0, y: 4, w: 4, h: 4 },
      { id: 'w4', type: 'widget:notes', x: 4, y: 4, w: 4, h: 4 },
      { id: 'w5', type: 'widget:rhode', x: 8, y: 4, w: 4, h: 4 },
    ],
  },
  developer: {
    name: 'Developer',
    description: 'Code-focused workspace',
    layout: [
      { id: 'w1', type: 'widget:tasks', x: 0, y: 0, w: 8, h: 6 },
      { id: 'w2', type: 'widget:vault', x: 8, y: 0, w: 4, h: 3 },
      { id: 'w3', type: 'widget:clock', x: 8, y: 3, w: 4, h: 3 },
      { id: 'w4', type: 'widget:rhode', x: 0, y: 6, w: 8, h: 4 },
      { id: 'w5', type: 'widget:search', x: 8, y: 6, w: 4, h: 4 },
    ],
  },
  manager: {
    name: 'Manager',
    description: 'Project oversight',
    layout: [
      { id: 'w1', type: 'widget:projects', x: 0, y: 0, w: 6, h: 4 },
      { id: 'w2', type: 'widget:chart:projects', x: 6, y: 0, w: 6, h: 4 },
      { id: 'w3', type: 'widget:chart:tasks', x: 0, y: 4, w: 6, h: 4 },
      { id: 'w4', type: 'widget:calendar', x: 6, y: 4, w: 6, h: 4 },
      { id: 'w5', type: 'widget:notes', x: 0, y: 8, w: 12, h: 4 },
    ],
  },
  minimal: {
    name: 'Minimal',
    description: 'Clean and focused',
    layout: [
      { id: 'w1', type: 'widget:tasks', x: 0, y: 0, w: 12, h: 6 },
      { id: 'w2', type: 'widget:focus', x: 0, y: 6, w: 6, h: 4 },
      { id: 'w3', type: 'widget:notes', x: 6, y: 6, w: 6, h: 4 },
    ],
  },
  analytics: {
    name: 'Analytics',
    description: 'Data-driven insights',
    layout: [
      { id: 'w1', type: 'widget:chart:tasks', x: 0, y: 0, w: 4, h: 4 },
      { id: 'w2', type: 'widget:chart:projects', x: 4, y: 0, w: 4, h: 4 },
      { id: 'w3', type: 'widget:chart:sustainability', x: 8, y: 0, w: 4, h: 4 },
      { id: 'w4', type: 'widget:chart:activity', x: 0, y: 4, w: 12, h: 6 },
    ],
  },
};

class DashboardManager {
  constructor() {
    this.initTables();
  }

  initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS dashboards (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        name TEXT NOT NULL,
        description TEXT,
        layout TEXT NOT NULL, -- JSON array of widget placements
        grid_settings TEXT DEFAULT '{"cols":12,"rowHeight":80,"margin":[10,10]}',
        theme TEXT DEFAULT 'system',
        is_default INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS dashboard_widgets (
        id TEXT PRIMARY KEY,
        dashboard_id TEXT NOT NULL,
        widget_type TEXT NOT NULL,
        config TEXT DEFAULT '{}', -- Widget-specific configuration
        position TEXT NOT NULL, -- JSON {x, y, w, h}
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (dashboard_id) REFERENCES dashboards(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS widget_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        widget_type TEXT NOT NULL,
        default_config TEXT DEFAULT '{}',
        default_size TEXT,
        category TEXT,
        icon TEXT,
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE INDEX IF NOT EXISTS idx_dashboards_user ON dashboards(user_id);
      CREATE INDEX IF NOT EXISTS idx_dashboard_widgets_dashboard ON dashboard_widgets(dashboard_id);
    `);

    // Seed widget templates
    this.seedWidgetTemplates();
  }

  seedWidgetTemplates() {
    const existing = db.prepare('SELECT COUNT(*) c FROM widget_templates').get().c;
    if (existing > 0) return;

    for (const [type, config] of Object.entries(WIDGET_TYPES)) {
      const id = `template:${type}`;
      db.prepare(`
        INSERT INTO widget_templates (id, name, widget_type, default_config, default_size, category, icon)
        VALUES (?,?,?,?,?,?,?)
      `).run(id, config.name, type, JSON.stringify({}), config.defaultSize, config.category, config.icon);
    }
  }

  // Dashboard CRUD
  async createDashboard(userId, data) {
    const id = randomBytes(16).toString('hex');
    const layout = data.layout || [];
    const gridSettings = data.gridSettings || { cols: 12, rowHeight: 80, margin: [10, 10] };
    
    db.prepare(`
      INSERT INTO dashboards (id, user_id, name, description, layout, grid_settings, theme, is_default)
      VALUES (?,?,?,?,?,?,?,?)
    `).run(
      id, userId, data.name, data.description || '', 
      JSON.stringify(layout), JSON.stringify(gridSettings),
      data.theme || 'system', data.isDefault ? 1 : 0
    );
    
    // If this is default, unset other defaults
    if (data.isDefault) {
      db.prepare('UPDATE dashboards SET is_default = 0 WHERE user_id = ? AND id != ?').run(userId, id);
    }
    
    return { ...data, id, userId, createdAt: Date.now(), updatedAt: Date.now() };
  }

  async getDashboard(id) {
    const row = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(id);
    if (!row) return null;
    
    const widgets = db.prepare('SELECT * FROM dashboard_widgets WHERE dashboard_id = ?').all(id);
    
    return {
      ...row,
      layout: JSON.parse(row.layout || '[]'),
      grid_settings: JSON.parse(row.grid_settings || '{}'),
      widgets: widgets.map(w => ({
        ...w,
        config: JSON.parse(w.config || '{}'),
        position: JSON.parse(w.position || '{}'),
      })),
    };
  }

  async getDashboards(userId) {
    const rows = db.prepare('SELECT * FROM dashboards WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC').all(userId);
    return rows.map(row => ({
      ...row,
      layout: JSON.parse(row.layout || '[]'),
      grid_settings: JSON.parse(row.grid_settings || '{}'),
    }));
  }

  async updateDashboard(id, data) {
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'layout' || key === 'grid_settings') {
        updates.push(`${key} = ?`);
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE dashboards SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    return this.getDashboard(id);
  }

  async deleteDashboard(id) {
    db.prepare('DELETE FROM dashboard_widgets WHERE dashboard_id = ?').run(id);
    db.prepare('DELETE FROM dashboards WHERE id = ?').run(id);
  }

  // Widget management
  async addWidget(dashboardId, widget) {
    const id = randomBytes(16).toString('hex');
    const position = widget.position || { x: 0, y: 0, w: 4, h: 4 };
    const config = widget.config || {};
    
    db.prepare(`
      INSERT INTO dashboard_widgets (id, dashboard_id, widget_type, config, position)
      VALUES (?,?,?,?,?)
    `).run(id, dashboardId, widget.type, JSON.stringify(config), JSON.stringify(position));
    
    return { ...widget, id, position, config };
  }

  async updateWidget(widgetId, data) {
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (key === 'config' || key === 'position') {
        updates.push(`${key} = ?`);
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(widgetId);
    
    db.prepare(`UPDATE dashboard_widgets SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    return this.getWidget(widgetId);
  }

  async removeWidget(widgetId) {
    db.prepare('DELETE FROM dashboard_widgets WHERE id = ?').run(widgetId);
  }

  async getWidget(widgetId) {
    const row = db.prepare('SELECT * FROM dashboard_widgets WHERE id = ?').get(widgetId);
    if (!row) return null;
    return {
      ...row,
      config: JSON.parse(row.config || '{}'),
      position: JSON.parse(row.position || '{}'),
    };
  }

  // Layouts & presets
  getLayoutPresets() {
    return Object.entries(LAYOUT_PRESETS).map(([id, preset]) => ({ id, ...preset }));
  }

  applyPreset(dashboardId, presetId) {
    const preset = LAYOUT_PRESETS[presetId];
    if (!preset) throw new Error('Preset not found');
    
    // Clear existing widgets
    db.prepare('DELETE FROM dashboard_widgets WHERE dashboard_id = ?').run(dashboardId);
    
    // Add preset widgets
    for (const widget of preset.layout) {
      this.addWidget(dashboardId, {
        type: widget.type,
        position: { x: widget.x, y: widget.y, w: widget.w, h: widget.h },
      });
    }
    
    return this.getDashboard(dashboardId);
  }

  // Widget types
  getWidgetTypes() {
    return Object.entries(WIDGET_TYPES).map(([type, config]) => ({ type, ...config }));
  }

  getWidgetCategories() {
    const categories = {};
    for (const [type, config] of Object.entries(WIDGET_TYPES)) {
      if (!categories[config.category]) {
        categories[config.category] = { name: config.category, widgets: [] };
      }
      categories[config.category].widgets.push({ type, ...config });
    }
    return categories;
  }

  // Dashboard sharing (export/import)
  async exportDashboard(id) {
    const dashboard = await this.getDashboard(id);
    if (!dashboard) throw new Error('Dashboard not found');
    
    return {
      version: 1,
      exportedAt: Date.now(),
      dashboard: {
        name: dashboard.name,
        description: dashboard.description,
        layout: dashboard.layout,
        grid_settings: dashboard.grid_settings,
        theme: dashboard.theme,
      },
    };
  }

  async importDashboard(userId, data) {
    const dashboard = await this.createDashboard(userId, {
      name: data.dashboard.name + ' (Imported)',
      description: data.dashboard.description,
      layout: data.dashboard.layout,
      grid_settings: data.dashboard.grid_settings,
      theme: data.dashboard.theme,
    });
    return dashboard;
  }

  // Stats
  async getStats(userId) {
    const dashboards = db.prepare('SELECT COUNT(*) c FROM dashboards WHERE user_id = ?').get(userId).c;
    const widgets = db.prepare(`
      SELECT COUNT(*) c FROM dashboard_widgets dw
      JOIN dashboards d ON dw.dashboard_id = d.id
      WHERE d.user_id = ?
    `).get(userId).c;
    
    return { dashboards, widgets };
  }
}

const dashboardManager = new DashboardManager();
export default dashboardManager;
export { WIDGET_TYPES, LAYOUT_PRESETS };