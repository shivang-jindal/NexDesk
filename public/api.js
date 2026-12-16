// api.js — API client with authentication, session management, and vault encryption
const BASE = '/api';

let sessionId = null;
let masterPassword = null; // Stored in memory only during vault session

function getHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (sessionId) headers['X-Session-ID'] = sessionId;
  if (masterPassword) headers['X-Master-Password'] = masterPassword;
  return headers;
}

async function request(path, options = {}) {
  const url = `${BASE}${path}`;
  const config = {
    headers: getHeaders(options.headers),
    credentials: 'include', // Include cookies
    ...options,
  };
  if (config.body && typeof config.body === 'object') config.body = JSON.stringify(config.body);
  const res = await fetch(url, config);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP ${res.status}`);
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  // Session management
  setSession(id) { sessionId = id; localStorage.setItem('nx_session', id); },
  clearSession() { sessionId = null; masterPassword = null; localStorage.removeItem('nx_session'); },
  getSession() { return sessionId || localStorage.getItem('nx_session'); },
  setMasterPassword(pw) { masterPassword = pw; },
  clearMasterPassword() { masterPassword = null; },
  getMasterPassword() { return masterPassword; },

  // Authentication
  register: (name, password) => request('/auth/register', { method: 'POST', body: { name, password } }),
  login: (name, password) => request('/auth/login', { method: 'POST', body: { name, password } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),

  // Vault lock/unlock
  unlockVault: (password) => request('/vault/unlock', { method: 'POST', body: { password } }),
  lockVault: () => request('/vault/lock', { method: 'POST' }),
  vaultStatus: () => request('/vault/status'),

  // Settings
  getSettings: () => request('/settings'),
  saveSettings: (s) => request('/settings', { method: 'POST', body: s }),

  // Projects
  getProjects: () => request('/projects'),
  createProject: (p) => request('/projects', { method: 'POST', body: p }),
  updateProject: (id, p) => request(`/projects/${id}`, { method: 'PATCH', body: p }),
  deleteProject: (id) => request(`/projects/${id}`, { method: 'DELETE' }),

  // Tasks
  getTasks: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/tasks${q ? '?' + q : ''}`);
  },
  createTask: (t) => request('/tasks', { method: 'POST', body: t }),
  updateTask: (id, t) => request(`/tasks/${id}`, { method: 'PATCH', body: t }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  // Notes
  getNotes: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/notes${q ? '?' + q : ''}`);
  },
  createNote: (n) => request('/notes', { method: 'POST', body: n }),
  updateNote: (id, n) => request(`/notes/${id}`, { method: 'PATCH', body: n }),
  deleteNote: (id) => request(`/notes/${id}`, { method: 'DELETE' }),

  // Calendar
  getEvents: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/calendar${q ? '?' + q : ''}`);
  },
  createEvent: (e) => request('/calendar', { method: 'POST', body: e }),
  updateEvent: (id, e) => request(`/calendar/${id}`, { method: 'PATCH', body: e }),
  deleteEvent: (id) => request(`/calendar/${id}`, { method: 'DELETE' }),

  // AI Providers
  getProviders: () => request('/ai/providers'),
  createProvider: (p) => request('/ai/providers', { method: 'POST', body: p }),
  updateProvider: (id, p) => request(`/ai/providers/${id}`, { method: 'PATCH', body: p }),
  deleteProvider: (id) => request(`/ai/providers/${id}`, { method: 'DELETE' }),
  testProvider: (id) => request(`/ai/providers/${id}/test`, { method: 'POST' }),

  // Chat
  chat: (message, providerId, sessionId) => request('/chat', { method: 'POST', body: { message, providerId, sessionId } }),
  getSessions: () => request('/chat/sessions'),
  getChatSession: (id) => request(`/chat/sessions/${id}`),
  deleteSession: (id) => request(`/chat/sessions/${id}`, { method: 'DELETE' }),

  // Tools
  getTools: () => request('/tools'),
  executeTool: (name, args) => request('/tools/execute', { method: 'POST', body: { name, args } }),

  // Plugins
  getPlugins: () => request('/plugins'),
  enablePlugin: (name) => request(`/plugins/${name}/enable`, { method: 'POST' }),
  disablePlugin: (name) => request(`/plugins/${name}/disable`, { method: 'POST' }),
  getMarketplace: () => request('/marketplace'),
  installPlugin: (name) => request('/marketplace/install', { method: 'POST', body: { name } }),
  uninstallPlugin: (name) => request(`/plugins/${name}`, { method: 'DELETE' }),
  updatePluginConfig: (name, config) => request(`/plugins/${name}/config`, { method: 'PATCH', body: { config } }),

  // Search
  search: (q, limit = 20) => request(`/search?q=${encodeURIComponent(q)}&limit=${limit}`),

  // Dashboard
  getDashboard: () => request('/dashboard'),

  // Sustainability
  getSustainability: (days = 30) => request(`/sustainability?days=${days}`),
  logSustainability: (d) => request('/sustainability', { method: 'POST', body: d }),
  updateSustainability: (date, d) => request(`/sustainability/${encodeURIComponent(date)}`, { method: 'PATCH', body: d }),
  deleteSustainability: (date) => request(`/sustainability/${encodeURIComponent(date)}`, { method: 'DELETE' }),

  // Backups
  getBackups: () => request('/backups'),
  createBackup: (b) => request('/backups', { method: 'POST', body: b }),
  deleteBackup: (id) => request(`/backups/${id}`, { method: 'DELETE' }),
  downloadBackup: async (id) => {
    const res = await fetch(`${BASE}/backups/${id}/download`, { headers: getHeaders(), credentials: 'include' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return res.blob();
  },
  getBackupSchedule: () => request('/backups/schedule'),
  saveBackupSchedule: (s) => request('/backups/schedule', { method: 'POST', body: s }),
  pruneBackups: (retentionDays) => request('/backups/prune', { method: 'POST', body: { retentionDays } }),
  restoreBackup: (id, mode = 'merge') => request(`/backups/${id}/restore`, { method: 'POST', body: { mode } }),

  // Data portability
  exportData: (tables = 'all') => request(`/data/export?tables=${encodeURIComponent(tables)}`),
  exportDataEncrypted: (password, tables = 'all') => request('/data/export/encrypted', { method: 'POST', body: { password, tables } }),
  importData: (payload, mode = 'merge', password) => request('/data/import', { method: 'POST', body: { payload, mode, password } }),
  clearAllData: (confirm) => request('/data/clear', { method: 'POST', body: { confirm } }),
  resetSettings: () => request('/settings/reset', { method: 'POST' }),

  // Vault (with encryption support)
  getVault: () => request('/vault'),
  getVaultEntry: (id) => request(`/vault/${id}`),
  createVault: (v) => request('/vault', { method: 'POST', body: v }),
  updateVault: (id, v) => request(`/vault/${id}`, { method: 'PATCH', body: v }),
  deleteVault: (id) => request(`/vault/${id}`, { method: 'DELETE' }),

  // Workflows
  getWorkflows: () => request('/workflows'),
  getWorkflowTemplates: () => request('/workflows/templates'),
  getWorkflowNodeTypes: () => request('/workflows/node-types'),
  getWorkflow: (id) => request(`/workflows/${id}`),
  createWorkflow: (w) => request('/workflows', { method: 'POST', body: w }),
  updateWorkflow: (id, w) => request(`/workflows/${id}`, { method: 'PATCH', body: w }),
  deleteWorkflow: (id) => request(`/workflows/${id}`, { method: 'DELETE' }),
  executeWorkflow: (id, input) => request(`/workflows/${id}/execute`, { method: 'POST', body: { input } }),
  getWorkflowExecutions: (id, limit) => request(`/workflows/${id}/executions${limit ? '?limit=' + limit : ''}`),
  getWorkflowExecution: (id) => request(`/workflows/executions/${id}`),

  // Focus Mode
  getFocusSessionTypes: () => request('/focus/session-types'),
  getFocusSounds: () => request('/focus/sounds'),
  startFocusSession: (data) => request('/focus/sessions', { method: 'POST', body: data }),
  getFocusSessions: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/focus/sessions${q ? '?' + q : ''}`);
  },
  getFocusSession: (id) => request(`/focus/sessions/${id}`),
  updateFocusSession: (id, data) => request(`/focus/sessions/${id}`, { method: 'PATCH', body: data }),
  pauseFocusSession: (id) => request(`/focus/sessions/${id}/pause`, { method: 'POST' }),
  resumeFocusSession: (id) => request(`/focus/sessions/${id}/resume`, { method: 'POST' }),
  skipFocusPhase: (id) => request(`/focus/sessions/${id}/skip`, { method: 'POST' }),
  completeFocusSession: (id) => request(`/focus/sessions/${id}/complete`, { method: 'POST' }),
  cancelFocusSession: (id) => request(`/focus/sessions/${id}/cancel`, { method: 'POST' }),
  getFocusSessionBlocks: (id) => request(`/focus/sessions/${id}/blocks`),
  addFocusBlock: (id, data) => request(`/focus/sessions/${id}/blocks`, { method: 'POST', body: data }),
  removeFocusBlock: (id) => request(`/focus/blocks/${id}`, { method: 'DELETE' }),
  setFocusSound: (id, data) => request(`/focus/sessions/${id}/sound`, { method: 'POST', body: data }),
  getFocusSounds: () => request('/focus/sounds'),
  getFocusAnalytics: (days = 30) => request(`/focus/analytics?days=${days}`),
  getFocusStats: () => request('/focus/stats'),

  // Command Palette
  searchPaletteCommands: (query, category, limit = 50) => {
    const params = new URLSearchParams({ q: query, limit: limit.toString() });
    if (category) params.append('category', category);
    return request(`/palette/commands?${params.toString()}`);
  },
  getPaletteCategories: () => request('/palette/categories'),
  executePaletteCommand: (commandId, args) => request('/palette/execute', { method: 'POST', body: { commandId, args } }),
  getPaletteHistory: (limit = 50) => request(`/palette/history?limit=${limit}`),
  createPaletteCommand: (data) => request('/palette/commands', { method: 'POST', body: data }),
  updatePaletteCommand: (id, data) => request(`/palette/commands/${id}`, { method: 'PATCH', body: data }),
  deletePaletteCommand: (id) => request(`/palette/commands/${id}`, { method: 'DELETE' }),
  createPaletteMacro: (data) => request('/palette/macros', { method: 'POST', body: data }),
  updatePaletteMacro: (id, data) => request(`/palette/macros/${id}`, { method: 'PATCH', body: data }),
  deletePaletteMacro: (id) => request(`/palette/macros/${id}`, { method: 'DELETE' }),
  createPaletteChain: (data) => request('/palette/chains', { method: 'POST', body: data }),
  updatePaletteChain: (id, data) => request(`/palette/chains/${id}`, { method: 'PATCH', body: data }),
  deletePaletteChain: (id) => request(`/palette/chains/${id}`, { method: 'DELETE' }),
  getPaletteHistory: (limit = 50) => request(`/palette/history?limit=${limit}`),

  // Agents
  getAgents: () => request('/agents'),
  getAgentTypes: () => request('/agents/types'),
  getAgent: (id) => request(`/agents/${id}`),
  createAgent: (data) => request('/agents', { method: 'POST', body: data }),
  updateAgent: (id, data) => request(`/agents/${id}`, { method: 'PATCH', body: data }),
  deleteAgent: (id) => request(`/agents/${id}`, { method: 'DELETE' }),
  runAgent: (id, goal, options = {}) => request(`/agents/${id}/run`, { method: 'POST', body: { goal, ...options } }),
  getAgentRuns: (id, limit = 50) => request(`/agents/${id}/runs?limit=${limit}`),
  getAgentRun: (id) => request(`/agents/runs/${id}`),
  getAgentMemory: (id, key) => request(`/agents/${id}/memory?key=${key}`),
  setAgentMemory: (id, key, value, ttl) => request(`/agents/${id}/memory`, { method: 'POST', body: { key, value, ttl } }),
};