// views/palette.js — Smart Command Palette View
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const COMMAND_CATEGORIES = {
  navigation: { name: 'Navigation', icon: 'compass' },
  action: { name: 'Actions', icon: 'zap' },
  workflow: { name: 'Workflows', icon: 'git-branch' },
  ai: { name: 'AI', icon: 'brain' },
  system: { name: 'System', icon: 'settings' },
  custom: { name: 'Custom', icon: 'plus-circle' },
};

const categoryColors = {
  navigation: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  action: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
  workflow: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  ai: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
  system: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-400',
  custom: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
};

const actionIcons = {
  navigate: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>',
  modal: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>',
  tool: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/></svg>',
  workflow_run: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l4-4a4 4 0 00-5.656-5.656l-4 4a4 4 0 005.656 5.656l4-4a4 4 0 00-5.656-5.656z"/></svg>',
  new_chat: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>',
  theme_toggle: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>',
  theme_set: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>',
  logout: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function applyThemeChoice(value) {
  localStorage.setItem('theme', value);
  const resolved = value === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : value;
  document.documentElement.classList.toggle('dark', resolved === 'dark');
}

// Built-in palette actions are instructions returned by the server; the
// frontend is what actually navigates, switches theme or signs out.
function applyResult(result) {
  if (!result || typeof result !== 'object') return;
  switch (result.type) {
    case 'navigate':
      if (result.target) location.hash = result.target;
      break;
    case 'modal':
      toast.info(`"${result.modal}" is opened from its own view, not from this palette.`);
      break;
    case 'theme_toggle':
      applyThemeChoice(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
      break;
    case 'theme_set':
      applyThemeChoice(result.value || 'system');
      break;
    case 'logout':
      api.clearSession();
      localStorage.clear();
      location.reload();
      break;
    case 'new_chat':
      location.hash = 'chat';
      break;
    case 'workflow_run':
      toast.info('Pick a workflow to run on the Workflows page');
      location.hash = 'workflows';
      break;
    case 'tool_result':
      toast.success(`Tool "${result.tool}" finished`);
      break;
    case 'macro_result':
      (result.results || []).forEach(step => applyResult(step.result));
      break;
    case 'chain_result':
      (result.steps || []).forEach(step => applyResult(step.result));
      break;
    default:
      break;
  }
}

export async function renderPalette(container) {
  try {
    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Smart Command Palette</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Commands, macros, and automation chains</p>
          </div>
          <div class="flex gap-3">
            <button id="new-command-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Command
            </button>
            <button id="new-macro-btn" class="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              New Macro
            </button>
            <button id="new-chain-btn" class="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l4-4a4 4 0 00-5.656-5.656l-4 4a4 4 0 005.656 5.656l4-4a4 4 0 00-5.656-5.656z"/></svg>
              New Chain
            </button>
          </div>
        </div>

        <!-- Search & Category Filter -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
          <div class="flex flex-col sm:flex-row gap-4">
            <div class="flex-1 relative">
              <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
              <input type="text" id="palette-search" placeholder="Search commands, macros, chains..." class="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <kbd class="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-500 hidden sm:inline-flex">⌘K</kbd>
            </div>
            <select id="category-filter" class="px-3 py-3 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="">All Categories</option>
            </select>
          </div>
        </div>

        <!-- Commands Grid -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900 dark:text-white">Commands</h3>
            <span class="text-sm text-slate-500 dark:text-slate-400" id="command-count">0 commands</span>
          </div>
          <div class="grid gap-3 p-4" id="commands-grid" style="grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));">
          </div>
        </div>

        <!-- Macros -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <svg class="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
              Macros
            </h3>
            <span class="text-sm text-slate-500 dark:text-slate-400" id="macro-count">0 macros</span>
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="macros-grid">
          </div>
        </div>

        <!-- Chains -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <svg class="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l4-4a4 4 0 00-5.656-5.656l-4 4a4 4 0 005.656 5.656l4-4a4 4 0 00-5.656-5.656z"/></svg>
              Chains
            </h3>
            <span class="text-sm text-slate-500 dark:text-slate-400" id="chain-count">0 chains</span>
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="chains-grid">
          </div>
        </div>

        <!-- History -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <svg class="w-5 h-5 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
              Recent History
            </h3>
          </div>
          <div class="divide-y divide-slate-200 dark:divide-slate-700" id="history-list">
          </div>
        </div>
      </div>
    `;

    bindEvents();

  } catch (err) {
    console.error('Palette error:', err);
    renderViewError(container, { title: 'Failed to load palette', error: err, retry: () => renderPalette(container) });
  }
}

function bindEvents() {
  const searchInput = document.getElementById('palette-search');
  const categoryFilter = document.getElementById('category-filter');
  const commandsGrid = document.getElementById('commands-grid');
  const macrosGrid = document.getElementById('macros-grid');
  const chainsGrid = document.getElementById('chains-grid');
  const historyList = document.getElementById('history-list');

  let allEntries = [];
  let searchQuery = '';
  let currentCategory = '';
  let macroSteps = []; // command ids, in execution order
  let chainSteps = []; // { commandId, args, condition }
  let editingChainId = null;

  const commandsOf = () => allEntries.filter(entry => entry.type === 'command');
  const macrosOf = () => allEntries.filter(entry => entry.type === 'macro');
  const chainsOf = () => allEntries.filter(entry => entry.type === 'chain');
  const entryName = (id) => allEntries.find(entry => entry.id === id)?.name || id;

  // Load categories for filter
  api.getPaletteCategories().then(cats => {
    categoryFilter.innerHTML = '<option value="">All Categories</option>' +
      Object.entries(cats).map(([key, cat]) => `<option value="${escapeHtml(key)}">${escapeHtml(cat.name)}</option>`).join('');
  }).catch(() => {});

  async function loadAll() {
    try {
      allEntries = await api.searchPaletteCommands(searchQuery, currentCategory, 200);
      renderCommands(commandsOf());
      renderAutomations(macrosGrid, macrosOf(), 'macro');
      renderAutomations(chainsGrid, chainsOf(), 'chain');
      updateCounts();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function loadHistory() {
    try {
      renderHistory(await api.getPaletteHistory(20));
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  }

  function updateCounts() {
    document.getElementById('command-count').textContent = `${commandsOf().length} commands`;
    document.getElementById('macro-count').textContent = `${macrosOf().length} macros`;
    document.getElementById('chain-count').textContent = `${chainsOf().length} chains`;
  }

  function renderCommands(commands) {
    commandsGrid.innerHTML = commands.map(commandCard).join('') ||
      '<div class="col-span-full text-center text-slate-500 dark:text-slate-400 py-8">No commands found</div>';

    commandsGrid.querySelectorAll('.execute-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = allEntries.find(entry => entry.id === btn.dataset.id);
        if (!cmd) return;

        if (cmd.action?.argsPrompt) {
          const value = await Modal.prompt(escapeHtml(cmd.action.argsPrompt), '', { title: `Execute: ${cmd.name}` });
          if (value === null) return;
          executeCommand(cmd.id, { [cmd.action.argsPrompt]: value });
        } else if (cmd.action?.type === 'navigate') {
          location.hash = cmd.action.target;
        } else {
          executeCommand(cmd.id, {});
        }
      });
    });

    commandsGrid.querySelectorAll('.edit-cmd').forEach(btn => {
      btn.addEventListener('click', () => {
        const cmd = allEntries.find(entry => entry.id === btn.dataset.id);
        if (cmd) openCommandForm(cmd);
      });
    });

    commandsGrid.querySelectorAll('.delete-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmd = allEntries.find(entry => entry.id === btn.dataset.id);
        if (!cmd) return;
        const confirmed = await Modal.confirm(`Delete command "${escapeHtml(cmd.name)}"? This cannot be undone.`, { title: 'Delete Command', variant: 'danger' });
        if (!confirmed) return;
        try {
          await api.deletePaletteCommand(cmd.id);
          toast.success('Command deleted');
          loadAll();
        } catch (err) {
          toast.error(err.message);
        }
      });
    });
  }

  function automationCard(item, kind) {
    const steps = kind === 'macro' ? (item.commands || []) : (item.steps || []);
    const stepLabel = kind === 'macro'
      ? `${steps.length} command${steps.length === 1 ? '' : 's'}`
      : `${steps.length} step${steps.length === 1 ? '' : 's'}`;
    const detail = kind === 'macro'
      ? steps.map((id, index) => `${index + 1}. ${entryName(id)}`).join(' → ')
      : steps.map((step, index) => `${index + 1}. ${entryName(step.commandId)}${step.condition ? ' (conditional)' : ''}`).join(' → ');

    return `
      <div class="bg-slate-50 dark:bg-slate-700/50 rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-col" data-id="${escapeHtml(item.id)}">
        <div class="flex items-start justify-between gap-2 mb-2">
          <h4 class="font-semibold text-slate-900 dark:text-white">${escapeHtml(item.name)}</h4>
          <span class="text-xs px-2 py-0.5 rounded ${kind === 'macro' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400' : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'}">${kind}</span>
        </div>
        <p class="text-sm text-slate-500 dark:text-slate-400 mb-2 flex-1">${escapeHtml(item.description || 'No description')}</p>
        <p class="text-xs text-slate-500 dark:text-slate-400 mb-3">${stepLabel}</p>
        <p class="text-xs font-mono text-slate-400 dark:text-slate-500 mb-3 truncate" title="${escapeHtml(detail)}">${escapeHtml(detail) || 'No steps'}</p>
        <div class="flex gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
          <button class="run-automation flex-1 px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-id="${escapeHtml(item.id)}" data-kind="${kind}">Run</button>
          <button class="edit-automation px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${escapeHtml(item.id)}" data-kind="${kind}">Edit</button>
          <button class="delete-automation px-3 py-1.5 text-sm text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20" data-id="${escapeHtml(item.id)}" data-kind="${kind}">Delete</button>
        </div>
      </div>
    `;
  }

  function renderAutomations(grid, items, kind) {
    grid.innerHTML = items.map(item => automationCard(item, kind)).join('') ||
      `<div class="col-span-full text-center text-slate-500 dark:text-slate-400 py-6">No ${kind}s yet. Create one with "New ${kind === 'macro' ? 'Macro' : 'Chain'}".</div>`;

    grid.querySelectorAll('.run-automation').forEach(btn => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const result = await api.executePaletteCommand(btn.dataset.id, {});
          applyResult(result);
          toast.success(`${kind === 'macro' ? 'Macro' : 'Chain'} executed`);
          loadHistory();
        } catch (err) {
          toast.error(err.message);
        } finally {
          btn.disabled = false;
        }
      });
    });

    grid.querySelectorAll('.edit-automation').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = items.find(entry => entry.id === btn.dataset.id);
        if (!item) return;
        if (kind === 'macro') openMacroForm(item);
        else openChainForm(item);
      });
    });

    grid.querySelectorAll('.delete-automation').forEach(btn => {
      btn.addEventListener('click', async () => {
        const item = items.find(entry => entry.id === btn.dataset.id);
        if (!item) return;
        const confirmed = await Modal.confirm(`Delete ${kind} "${escapeHtml(item.name)}"? This cannot be undone.`, { title: `Delete ${kind === 'macro' ? 'Macro' : 'Chain'}`, variant: 'danger' });
        if (!confirmed) return;
        try {
          if (kind === 'macro') await api.deletePaletteMacro(item.id);
          else await api.deletePaletteChain(item.id);
          toast.success(`${kind === 'macro' ? 'Macro' : 'Chain'} deleted`);
          loadAll();
        } catch (err) {
          toast.error(err.message);
        }
      });
    });
  }

  function renderHistory(history) {
    if (!history.length) {
      historyList.innerHTML = '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No history yet</div>';
      return;
    }

    historyList.innerHTML = history.map(h => `
      <div class="p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <span class="px-2 py-1 text-xs rounded shrink-0 ${h.success ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}">${h.success ? 'Success' : 'Failed'}</span>
          <span class="font-mono text-sm text-slate-900 dark:text-white truncate" title="${escapeHtml(h.commandId)}">${escapeHtml(entryName(h.commandId))}</span>
          <span class="text-sm text-slate-500 dark:text-slate-400 shrink-0">${new Date(h.timestamp ?? h.executed_at).toLocaleString()}</span>
        </div>
        <span class="text-xs text-slate-400 shrink-0">${h.duration ?? h.duration_ms ?? 0}ms</span>
      </div>
    `).join('');
  }

  function commandCard(cmd) {
    return `
      <div class="command-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-primary-300 dark:hover:border-primary-700 transition flex flex-col" data-id="${escapeHtml(cmd.id)}">
        <div class="flex items-start justify-between mb-3">
          <div class="flex items-center gap-2 min-w-0">
            ${actionIcons[cmd.action?.type] || '<svg class="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0"/></svg>'}
            <h4 class="font-semibold text-slate-900 dark:text-white truncate">${escapeHtml(cmd.name)}</h4>
          </div>
          <span class="text-xs px-2 py-0.5 rounded shrink-0 ${categoryColors[cmd.category] || categoryColors.custom}">${COMMAND_CATEGORIES[cmd.category]?.name || escapeHtml(cmd.category)}</span>
        </div>
        <p class="text-sm text-slate-500 dark:text-slate-400 mb-3 line-clamp-2 flex-1">${escapeHtml(cmd.description || 'No description')}</p>
        <div class="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-700">
          ${cmd.shortcut ? `<kbd class="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-500">${escapeHtml(cmd.shortcut)}</kbd>` : '<span></span>'}
          <div class="flex items-center gap-2">
            ${cmd.isCustom ? `
              <button class="edit-cmd p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${escapeHtml(cmd.id)}" aria-label="Edit command" title="Edit">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
              </button>
              <button class="delete-cmd p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20" data-id="${escapeHtml(cmd.id)}" aria-label="Delete command" title="Delete">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
              </button>
            ` : ''}
            <button class="execute-cmd px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-id="${escapeHtml(cmd.id)}">Execute</button>
          </div>
        </div>
      </div>
    `;
  }

  async function executeCommand(commandId, args) {
    try {
      const result = await api.executePaletteCommand(commandId, args);
      applyResult(result);
      toast.success('Command executed');
      loadHistory();
    } catch (err) {
      toast.error(err.message);
    }
  }

  // ---- Macro form ----
  function renderMacroSteps() {
    const list = document.getElementById('macro-steps');
    if (!list) return;
    list.innerHTML = macroSteps.length ? macroSteps.map((id, index) => `
      <li class="flex items-center gap-2 p-2 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
        <span class="text-xs text-slate-400 w-5 shrink-0">${index + 1}</span>
        <span class="flex-1 text-sm text-slate-700 dark:text-slate-200 truncate">${escapeHtml(entryName(id))}</span>
        <button type="button" class="macro-move-up px-1.5 py-0.5 text-xs border border-slate-300 dark:border-slate-600 rounded disabled:opacity-30" data-index="${index}" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="macro-move-down px-1.5 py-0.5 text-xs border border-slate-300 dark:border-slate-600 rounded disabled:opacity-30" data-index="${index}" ${index === macroSteps.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="macro-remove px-1.5 py-0.5 text-xs text-red-600 border border-red-200 dark:border-red-900/50 rounded" data-index="${index}">×</button>
      </li>
    `).join('') : '<li class="text-sm text-slate-500 dark:text-slate-400">No commands added yet.</li>';

    list.querySelectorAll('.macro-move-up').forEach(btn => btn.addEventListener('click', () => {
      const index = Number(btn.dataset.index);
      [macroSteps[index - 1], macroSteps[index]] = [macroSteps[index], macroSteps[index - 1]];
      renderMacroSteps();
    }));
    list.querySelectorAll('.macro-move-down').forEach(btn => btn.addEventListener('click', () => {
      const index = Number(btn.dataset.index);
      [macroSteps[index + 1], macroSteps[index]] = [macroSteps[index], macroSteps[index + 1]];
      renderMacroSteps();
    }));
    list.querySelectorAll('.macro-remove').forEach(btn => btn.addEventListener('click', () => {
      macroSteps.splice(Number(btn.dataset.index), 1);
      renderMacroSteps();
    }));
  }

  function openMacroForm(macro = null) {
    macroSteps = macro ? [...(macro.commands || [])] : [];
    const isEdit = !!macro;
    Modal.open(`
      <form id="macro-form" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
          <input type="text" name="name" required value="${escapeHtml(macro?.name || '')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
          <textarea name="description" rows="2" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">${escapeHtml(macro?.description || '')}</textarea>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Commands (run top to bottom)</label>
          <ol id="macro-steps" class="space-y-2 mb-2"></ol>
          <div class="flex gap-2">
            <select id="macro-command-select" class="flex-1 px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              ${commandsOf().map(cmd => `<option value="${escapeHtml(cmd.id)}">${escapeHtml(cmd.name)}</option>`).join('')}
            </select>
            <button type="button" id="macro-add-step" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-600">Add</button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Shortcut</label>
            <input type="text" name="shortcut" value="${escapeHtml(macro?.shortcut || '')}" placeholder="⌘⇧M" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Icon</label>
            <input type="text" name="icon" value="${escapeHtml(macro?.icon || '')}" placeholder="zap" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
          <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-purple-600 hover:bg-purple-700">${isEdit ? 'Save Macro' : 'Create Macro'}</button>
        </div>
      </form>
    `, { title: isEdit ? 'Edit Macro' : 'New Macro', size: 'lg' });

    setTimeout(() => {
      const form = document.getElementById('macro-form');
      if (!form) return;
      renderMacroSteps();
      document.getElementById('macro-add-step')?.addEventListener('click', () => {
        const select = document.getElementById('macro-command-select');
        if (select?.value) {
          macroSteps.push(select.value);
          renderMacroSteps();
        }
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!macroSteps.length) return toast.error('Add at least one command');
        const data = {
          name: form.elements.name.value.trim(),
          description: form.elements.description.value.trim(),
          shortcut: form.elements.shortcut.value.trim(),
          icon: form.elements.icon.value.trim(),
          commands: macroSteps,
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) await api.updatePaletteMacro(macro.id, data);
          else await api.createPaletteMacro(data);
          toast.success(isEdit ? 'Macro updated' : 'Macro created');
          Modal.open('');
          loadAll();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  }

  // ---- Chain form ----
  function syncChainStepsFromDom() {
    document.querySelectorAll('#chain-steps > li').forEach((row, index) => {
      const step = chainSteps[index];
      if (!step) return;
      step.commandId = row.querySelector('.chain-step-command')?.value || '';
      step.condition = row.querySelector('.chain-step-condition')?.value.trim() || '';
      const argsText = row.querySelector('.chain-step-args')?.value.trim() || '';
      if (!argsText) {
        step.args = {};
      } else {
        try {
          step.args = JSON.parse(argsText);
          step.argsError = false;
        } catch {
          step.argsError = true;
        }
      }
    });
  }

  function renderChainSteps() {
    const list = document.getElementById('chain-steps');
    if (!list) return;
    const options = allEntries.filter(entry => entry.id !== editingChainId);
    const optionFor = (step) => {
      const known = options.some(entry => entry.id === step.commandId);
      // A step can point at a command that the current search filter hides.
      // Keep it selectable so saving the chain never silently swaps it out.
      const current = known ? '' : `<option value="${escapeHtml(step.commandId)}" selected>${escapeHtml(entryName(step.commandId))} (unavailable)</option>`;
      return current + options.map(entry => `<option value="${escapeHtml(entry.id)}" ${entry.id === step.commandId ? 'selected' : ''}>${escapeHtml(entry.name)} (${entry.type})</option>`).join('');
    };
    list.innerHTML = chainSteps.length ? chainSteps.map((step, index) => `
      <li class="border border-slate-200 dark:border-slate-700 rounded-lg p-3 space-y-2">
        <div class="flex items-center gap-2">
          <span class="text-xs text-slate-400 w-5 shrink-0">${index + 1}</span>
          <select class="chain-step-command flex-1 px-2 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white outline-none">
            ${optionFor(step)}
          </select>
          <button type="button" class="chain-move-up px-1.5 py-0.5 text-xs border border-slate-300 dark:border-slate-600 rounded disabled:opacity-30" data-index="${index}" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="chain-move-down px-1.5 py-0.5 text-xs border border-slate-300 dark:border-slate-600 rounded disabled:opacity-30" data-index="${index}" ${index === chainSteps.length - 1 ? 'disabled' : ''}>↓</button>
          <button type="button" class="chain-remove px-1.5 py-0.5 text-xs text-red-600 border border-red-200 dark:border-red-900/50 rounded" data-index="${index}">×</button>
        </div>
        <input type="text" class="chain-step-args w-full px-2 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white outline-none" placeholder='Args JSON (optional, e.g. {"query":"notes"})' value="${escapeHtml(JSON.stringify(step.args || {}))}">
        <input type="text" class="chain-step-condition w-full px-2 py-1.5 text-xs font-mono border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white outline-none" placeholder="Condition (optional JS evaluated server-side, e.g. data.target === 'tasks')" value="${escapeHtml(step.condition || '')}">
        ${step.argsError ? '<p class="text-xs text-red-500">Args must be valid JSON.</p>' : ''}
      </li>
    `).join('') : '<li class="text-sm text-slate-500 dark:text-slate-400">No steps added yet.</li>';

    list.querySelectorAll('.chain-move-up').forEach(btn => btn.addEventListener('click', () => {
      syncChainStepsFromDom();
      const index = Number(btn.dataset.index);
      [chainSteps[index - 1], chainSteps[index]] = [chainSteps[index], chainSteps[index - 1]];
      renderChainSteps();
    }));
    list.querySelectorAll('.chain-move-down').forEach(btn => btn.addEventListener('click', () => {
      syncChainStepsFromDom();
      const index = Number(btn.dataset.index);
      [chainSteps[index + 1], chainSteps[index]] = [chainSteps[index], chainSteps[index + 1]];
      renderChainSteps();
    }));
    list.querySelectorAll('.chain-remove').forEach(btn => btn.addEventListener('click', () => {
      syncChainStepsFromDom();
      chainSteps.splice(Number(btn.dataset.index), 1);
      renderChainSteps();
    }));
  }

  function openChainForm(chain = null) {
    editingChainId = chain?.id || null;
    chainSteps = chain ? (chain.steps || []).map(step => ({ commandId: step.commandId, args: step.args || {}, condition: step.condition || '' })) : [];
    const isEdit = !!chain;
    Modal.open(`
      <form id="chain-form" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
          <input type="text" name="name" required value="${escapeHtml(chain?.name || '')}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
          <textarea name="description" rows="2" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">${escapeHtml(chain?.description || '')}</textarea>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Steps (run top to bottom; each step can pass args and read previous results through <code class="font-mono">data</code>)</label>
          <ol id="chain-steps" class="space-y-2 mb-2"></ol>
          <div class="flex gap-2">
            <select id="chain-command-select" class="flex-1 px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              ${allEntries.filter(entry => entry.id !== editingChainId).map(entry => `<option value="${escapeHtml(entry.id)}">${escapeHtml(entry.name)} (${entry.type})</option>`).join('')}
            </select>
            <button type="button" id="chain-add-step" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 rounded-lg text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-600">Add Step</button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Shortcut</label>
            <input type="text" name="shortcut" value="${escapeHtml(chain?.shortcut || '')}" placeholder="⌘⇧C" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Icon</label>
            <input type="text" name="icon" value="${escapeHtml(chain?.icon || '')}" placeholder="link" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
          <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-green-600 hover:bg-green-700">${isEdit ? 'Save Chain' : 'Create Chain'}</button>
        </div>
      </form>
    `, { title: isEdit ? 'Edit Chain' : 'New Chain', size: 'lg' });

    setTimeout(() => {
      const form = document.getElementById('chain-form');
      if (!form) return;
      renderChainSteps();
      document.getElementById('chain-add-step')?.addEventListener('click', () => {
        syncChainStepsFromDom();
        const select = document.getElementById('chain-command-select');
        if (select?.value) {
          chainSteps.push({ commandId: select.value, args: {}, condition: '' });
          renderChainSteps();
        }
      });
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        syncChainStepsFromDom();
        if (!chainSteps.length) return toast.error('Add at least one step');
        if (chainSteps.some(step => step.argsError)) return toast.error('Every step args value must be valid JSON');
        const data = {
          name: form.elements.name.value.trim(),
          description: form.elements.description.value.trim(),
          shortcut: form.elements.shortcut.value.trim(),
          icon: form.elements.icon.value.trim(),
          steps: chainSteps.map(step => ({ commandId: step.commandId, args: step.args || {}, condition: step.condition || '' })),
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) await api.updatePaletteChain(chain.id, data);
          else await api.createPaletteChain(data);
          toast.success(isEdit ? 'Chain updated' : 'Chain created');
          Modal.open('');
          loadAll();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  }

  // ---- Command form ----
  function commandFormHTML(cmd) {
    return `
      <form id="command-form" class="space-y-4">
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
            <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(cmd?.name || '')}">
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Category</label>
            <select name="category" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              ${Object.entries(COMMAND_CATEGORIES).map(([key, cat]) => `<option value="${key}" ${cmd?.category === key ? 'selected' : ''}>${cat.name}</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
          <input type="text" name="description" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(cmd?.description || '')}">
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Action (JSON) *</label>
          <textarea name="action" rows="5" spellcheck="false" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm">${escapeHtml(cmd ? JSON.stringify(cmd.action, null, 2) : '{\n  "type": "navigate",\n  "target": "dashboard"\n}')}</textarea>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Action types: navigate, modal, tool, theme_toggle, theme_set, new_chat, workflow_run, logout.</p>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Shortcut</label>
            <input type="text" name="shortcut" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(cmd?.shortcut || '')}">
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Icon</label>
            <input type="text" name="icon" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(cmd?.icon || '')}">
          </div>
        </div>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
          <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${cmd ? 'Save Command' : 'Create Command'}</button>
        </div>
      </form>
    `;
  }

  function openCommandForm(cmd = null) {
    const isEdit = !!cmd;
    Modal.open(commandFormHTML(cmd), { title: isEdit ? 'Edit Command' : 'New Command', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('command-form');
      if (!form) return;
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        let action;
        try {
          action = JSON.parse(form.elements.action.value || '{}');
        } catch {
          return toast.error('Action must be valid JSON');
        }
        const data = {
          name: form.elements.name.value.trim(),
          description: form.elements.description.value.trim(),
          category: form.elements.category.value,
          action,
          shortcut: form.elements.shortcut.value.trim(),
          icon: form.elements.icon.value.trim(),
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) await api.updatePaletteCommand(cmd.id, data);
          else await api.createPaletteCommand(data);
          toast.success(isEdit ? 'Command updated' : 'Command created');
          Modal.open('');
          loadAll();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  }

  // Search & filter (debounced)
  let searchTimer = null;
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = searchInput.value.trim();
      loadAll();
    }, 150);
  });

  categoryFilter?.addEventListener('change', () => {
    currentCategory = categoryFilter.value;
    loadAll();
  });

  document.getElementById('new-command-btn')?.addEventListener('click', () => openCommandForm());
  document.getElementById('new-macro-btn')?.addEventListener('click', () => openMacroForm());
  document.getElementById('new-chain-btn')?.addEventListener('click', () => openChainForm());

  // Load initial data
  loadAll();
  loadHistory();
}
