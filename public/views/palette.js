// views/palette.js — Smart Command Palette View
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderPalette(container) {
  try {
    const [categories, history] = await Promise.all([
      api.getPaletteCategories(),
      api.getPaletteHistory(20),
    ]);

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
    container.innerHTML = `<div class="p-8 text-center text-red-500">Failed to load palette: ${err.message}</div>`;
  }
}

function bindEvents() {
  const container = document.getElementById('view-container');
  const searchInput = document.getElementById('palette-search');
  const categoryFilter = document.getElementById('category-filter');
  const commandsGrid = document.getElementById('commands-grid');
  const macrosGrid = document.getElementById('macros-grid');
  const chainsGrid = document.getElementById('chains-grid');
  const historyList = document.getElementById('history-list');
  const categoryFilterSelect = document.getElementById('category-filter');

  let allCommands = [];
  let currentCategory = '';
  let searchQuery = '';

  // Load categories for filter
  api.getPaletteCategories().then(cats => {
    categoryFilterSelect.innerHTML = '<option value="">All Categories</option>' + 
      Object.entries(cats).map(([key, cat]) => `<option value="${key}">${cat.name}</option>`).join('');
  });

  // Load commands
  async function loadCommands() {
    try {
      const results = await api.searchPaletteCommands(searchQuery, currentCategory, 100);
      allCommands = results;
      renderCommands(results);
      updateCounts(results);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function loadMacros() {
    try {
      // Macros would be loaded from a separate endpoint in a real implementation
      // For now, we'll show them in the same list
    } catch (err) {
      console.error('Failed to load macros:', err);
    }
  }

  async function loadChains() {
    try {
      // Chains would be loaded from a separate endpoint
    } catch (err) {
      console.error('Failed to load chains:', err);
    }
  }

  async function loadHistory() {
    try {
      const history = await api.getPaletteHistory(20);
      renderHistory(history);
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  }

  function renderCommands(commands) {
    commandsGrid.innerHTML = commands.filter(c => c.type === 'command').map(cmd => commandCard(cmd)).join('') || 
      '<div class="col-span-full text-center text-slate-500 dark:text-slate-400 py-8">No commands found</div>';
    
    // Bind execute buttons
    commandsGrid.querySelectorAll('.execute-cmd').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cmdId = btn.dataset.id;
        const cmd = allCommands.find(c => c.id === cmdId);
        if (!cmd) return;
        
        // Check if command needs args
        if (cmd.action?.argsPrompt) {
          const value = await Modal.prompt(cmd.action.argsPrompt, '', { title: `Execute: ${cmd.name}` });
          if (value === null) return;
          executeCommand(cmdId, { [cmd.action.argsPrompt]: value });
        } else if (cmd.action?.type === 'navigate') {
          window.location.hash = cmd.action.target;
        } else if (cmd.action?.type === 'modal') {
          Modal.open(''); // Would open the specific modal
          toast.info(`Would open ${cmd.action.modal}`);
        } else {
          executeCommand(cmdId, {});
        }
      });
    });
  }

  function renderMacros(macros) {
    // Implementation similar to commands
  }

  function renderChains(chains) {
    // Implementation similar to commands
  }

  function renderHistory(history) {
    if (!history.length) {
      historyList.innerHTML = '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No history yet</div>';
      return;
    }
    
    historyList.innerHTML = history.map(h => `
      <div class="p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between">
        <div class="flex items-center gap-3">
          <span class="px-2 py-1 text-xs rounded ${h.success ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}">${h.success ? 'Success' : 'Failed'}</span>
          <span class="font-mono text-sm text-slate-900 dark:text-white">${h.commandId}</span>
          <span class="text-sm text-slate-500 dark:text-slate-400">${new Date(h.executed_at).toLocaleString()}</span>
        </div>
        <span class="text-xs text-slate-400">${h.duration_ms}ms</span>
      </div>
    `).join('');
  }

  function updateCounts(commands) {
    const cmdCount = commands.filter(c => c.type === 'command').length;
    const macroCount = commands.filter(c => c.type === 'macro').length;
    const chainCount = commands.filter(c => c.type === 'chain').length;
    
    document.getElementById('command-count').textContent = `${cmdCount} commands`;
    document.getElementById('macro-count').textContent = `${macroCount} macros`;
    document.getElementById('chain-count').textContent = `${chainCount} chains`;
  }

  function commandCard(cmd) {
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

    return `
      <div class="command-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-primary-300 dark:hover:border-primary-700 transition flex flex-col" data-id="${cmd.id}">
        <div class="flex items-start justify-between mb-3">
          <div class="flex items-center gap-2">
            ${actionIcons[cmd.action?.type] || '<svg class="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0"/></svg>'}
            <h4 class="font-semibold text-slate-900 dark:text-white">${cmd.name}</h4>
          </div>
          <span class="text-xs px-2 py-0.5 rounded ${categoryColors[cmd.category] || categoryColors.custom}">${COMMAND_CATEGORIES[cmd.category]?.name || cmd.category}</span>
        </div>
        <p class="text-sm text-slate-500 dark:text-slate-400 mb-3 line-clamp-2 flex-1">${cmd.description || 'No description'}</p>
        <div class="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-700">
          ${cmd.shortcut ? `<kbd class="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-500">${cmd.shortcut}</kbd>` : ''}
          <button class="execute-cmd px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-id="${cmd.id}">Execute</button>
        </div>
      </div>
    `;
  }

  const categoryColors = {
    navigation: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    action: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    workflow: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    ai: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400',
    system: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-400',
    custom: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  };

  // Category filter
  const COMMAND_CATEGORIES = {
    navigation: { name: 'Navigation', icon: 'compass' },
    action: { name: 'Actions', icon: 'zap' },
    workflow: { name: 'Workflows', icon: 'git-branch' },
    ai: { name: 'AI', icon: 'brain' },
    system: { name: 'System', icon: 'settings' },
    custom: { name: 'Custom', icon: 'plus-circle' },
  };

  // Search & filter
  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value.trim();
    loadCommands();
  });

  categoryFilterSelect?.addEventListener('change', () => {
    currentCategory = categoryFilterSelect.value;
    loadCommands();
  });

  // New command button
  document.getElementById('new-command-btn')?.addEventListener('click', () => {
    openCommandForm();
  });

  // New macro button
  document.getElementById('new-macro-btn')?.addEventListener('click', () => {
    openMacroForm();
  });

  // New chain button
  document.getElementById('new-chain-btn')?.addEventListener('click', () => {
    openChainForm();
  });

  // Search input
  searchInput?.addEventListener('input', () => {
    clearTimeout(searchInput.debounceTimer);
    searchInput.debounceTimer = setTimeout(() => {
      searchQuery = searchInput.value.trim();
      loadCommands();
    }, 150);
  });

  // Category filter
  categoryFilterSelect?.addEventListener('change', () => {
    currentCategory = categoryFilterSelect.value;
    loadCommands();
  });

  // Load initial data
  loadCommands();
  loadMacros();
  loadChains();
  loadHistory();

  function openCommandForm(cmd = null) {
    const isEdit = !!cmd;
    Modal.open(commandFormHTML(cmd), { title: isEdit ? 'Edit Command' : 'New Command', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('command-form');
      if (cmd) {
        form.name.value = cmd.name;
        form.description.value = cmd.description || '';
        form.category.value = cmd.category;
        form.action.value = JSON.stringify(cmd.action, null, 2);
        form.shortcut.value = cmd.shortcut || '';
        form.icon.value = cmd.icon || '';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          description: form.description.value.trim(),
          category: form.category.value,
          action: form.action.value ? JSON.parse(form.action.value) : {},
          shortcut: form.shortcut.value.trim(),
          icon: form.icon.value.trim(),
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) {
            await api.updatePaletteCommand(cmd.id, data);
            toast.success('Command updated');
          } else {
            await api.createPaletteCommand(data);
            toast.success('Command created');
          }
          Modal.open('');
          loadCommands();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  }

  function openMacroForm(macro = null) {
    // Similar to command form but for macros
    alert('Macro creation coming soon');
  }

  function openChainForm(chain = null) {
    // Similar to command form but for chains
    alert('Chain creation coming soon');
  }

  async function executeCommand(commandId, args) {
    try {
      const result = await api.executePaletteCommand(commandId, args);
      toast.success('Command executed');
      console.log('Result:', result);
      loadHistory();
    } catch (err) {
      toast.error(err.message);
    }
  }
}