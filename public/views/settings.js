// views/settings.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

// One list, rendered in two places. The previous list advertised shortcuts
// that were never implemented (focus search on Ctrl+/, new item on Ctrl+N),
// and named the wrong key for voice input.
const SHORTCUTS = [
  { keys: ['Ctrl/⌘', 'K'], desc: 'Open the command palette' },
  { keys: ['Ctrl/⌘', 'Enter'], desc: 'Run the query (Natural Language Query)' },
  { keys: ['Ctrl', 'Shift', 'Space'], desc: 'Voice input (Rhode chat)' },
  { keys: ['Enter'], desc: 'Send a message (chat)' },
  { keys: ['Shift', 'Enter'], desc: 'New line (chat)' },
  { keys: ['Esc'], desc: 'Close a dialog or the palette' },
  { keys: ['↑', '↓'], desc: 'Move through a list' },
  { keys: ['Tab'], desc: 'Move between controls' },
];

function shortcutGrid() {
  return SHORTCUTS.map((s) => `
    <div class="flex items-center gap-3 p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
      <kbd class="px-2 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded text-xs font-mono whitespace-nowrap">${s.keys.join(' + ')}</kbd>
      <span class="text-slate-600 dark:text-slate-400">${s.desc}</span>
    </div>
  `).join('');
}

export async function renderSettings(container) {
  try {
    const [settings, providers, plugins] = await Promise.all([
      api.getSettings(),
      api.getProviders(),
      api.getPlugins(),
    ]);

    container.innerHTML = `
      <div class="max-w-4xl mx-auto space-y-8">
        <div>
          <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Settings</h2>
          <p class="text-slate-500 dark:text-slate-400 mt-1">Configure NexDesk to match your workflow</p>
        </div>

        <!-- General -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <svg class="w-5 h-5 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
            General
          </h3>
          <div class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1" for="setting-name">Your Name</label>
              <input type="text" id="setting-name" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${settings.userName || ''}" placeholder="The name shown in the sidebar">
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Default Theme</label>
              <select id="setting-theme" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <option value="system" ${settings.theme === 'system' ? 'selected' : ''}>System</option>
                <option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Light</option>
                <option value="dark" ${settings.theme === 'dark' ? 'selected' : ''}>Dark</option>
              </select>
            </div>
            <div>
              <span class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Language</span>
              <p class="text-sm text-slate-500 dark:text-slate-400">English. The interface is not translated yet, so no language choice is offered.</p>
            </div>
            <div class="flex items-center gap-3">
              <input type="checkbox" id="setting-auto-save" class="w-4 h-4 text-primary-600 border-slate-300 rounded focus:ring-primary-500" ${settings.autoSave ? 'checked' : ''}>
              <label for="setting-auto-save" class="text-sm text-slate-700 dark:text-slate-300">Auto-save forms</label>
            </div>
            <div class="flex items-center gap-3">
              <input type="checkbox" id="setting-notifications" class="w-4 h-4 text-primary-600 border-slate-300 rounded focus:ring-primary-500" ${settings.notifications ? 'checked' : ''}>
              <label for="setting-notifications" class="text-sm text-slate-700 dark:text-slate-300">Enable notifications</label>
            </div>
            <button id="save-general" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium">Save General Settings</button>
          </div>
        </section>

        <!-- Keyboard Shortcuts -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <svg class="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>
              Keyboard Shortcuts
            </h3>
            <button id="shortcuts-help-btn" class="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg">Show Help</button>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
            ${shortcutGrid()}
          </div>
        </section>

        <!-- AI Providers -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <svg class="w-5 h-5 text-primary-600 dark:text-primary-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>
              AI Providers
            </h3>
            <button id="add-provider-btn" class="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg">Add Provider</button>
          </div>
          <div class="space-y-3" id="providers-list">
            ${providers.length ? providers.map(providerRow).join('') : '<div class="text-center text-slate-500 dark:text-slate-400 py-8">No AI providers configured. Add one to enable Rhode.</div>'}
          </div>
        </section>

        <!-- Plugins -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <svg class="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
            Plugins
          </h3>
          <div class="space-y-3" id="plugins-list">
            ${plugins.length ? plugins.map(pluginRow).join('') : '<div class="text-center text-slate-500 dark:text-slate-400 py-8">No plugins installed</div>'}
          </div>
        </section>

        <!-- Data Management -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <svg class="w-5 h-5 text-red-600 dark:text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4"/></svg>
            Data Management
          </h3>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg">
              <h4 class="font-medium text-slate-900 dark:text-white">Export All Data</h4>
              <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Download a complete JSON export of your workspace</p>
              <button id="export-all-data" class="mt-3 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg font-medium text-sm">Export JSON</button>
            </div>
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg">
              <h4 class="font-medium text-slate-900 dark:text-white">Import Data</h4>
              <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Restore from a previously exported JSON file</p>
              <input type="file" id="import-file" accept=".json" class="mt-3 w-full text-sm">
              <button id="import-data" class="mt-3 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg font-medium text-sm">Import</button>
            </div>
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg bg-blue-50 dark:bg-blue-900/20">
              <h4 class="font-medium text-blue-700 dark:text-blue-400">Export with Encryption</h4>
              <p class="text-sm text-blue-600 dark:text-blue-500 mt-1">Download encrypted backup (requires master password)</p>
              <div class="mt-3 space-y-2">
                <input type="password" id="export-password" placeholder="Master password for encryption" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <button id="export-encrypted" class="w-full px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-sm">Export Encrypted</button>
              </div>
            </div>
            <div class="p-4 border border-red-200 dark:border-red-800 rounded-lg bg-red-50 dark:bg-red-900/20">
              <h4 class="font-medium text-red-700 dark:text-red-400">Danger Zone</h4>
              <p class="text-sm text-red-600 dark:text-red-500 mt-1">These actions cannot be undone</p>
              <div class="flex gap-3 mt-3">
                <button id="clear-all-data" class="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium text-sm">Clear All Data</button>
                <button id="reset-settings" class="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg font-medium text-sm">Reset Settings</button>
              </div>
            </div>
          </div>
        </section>

        <!-- About -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6 text-center">
          <div class="w-14 h-14 mx-auto mb-4 rounded-xl bg-primary-600 flex items-center justify-center">
            <svg class="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/></svg>
          </div>
          <h3 class="text-xl font-bold text-slate-900 dark:text-white">NexDesk</h3>
          <p class="text-slate-500 dark:text-slate-400 mt-1">Version 1.0.0</p>
          <p class="text-sm text-slate-400 dark:text-slate-500 mt-4">Your AI-powered personal operating system</p>
          <div class="flex justify-center gap-4 mt-4">
            <a href="https://github.com/shivang-jindal/NexDesk#readme" target="_blank" rel="noopener noreferrer" class="text-sm text-primary-600 dark:text-primary-400 hover:underline">Documentation</a>
            <a href="https://github.com/shivang-jindal/NexDesk" target="_blank" rel="noopener noreferrer" class="text-sm text-primary-600 dark:text-primary-400 hover:underline">GitHub</a>
            <a href="https://github.com/shivang-jindal/NexDesk/blob/main/LICENSE" target="_blank" rel="noopener noreferrer" class="text-sm text-primary-600 dark:text-primary-400 hover:underline">License</a>
          </div>
        </section>
      </div>
    `;

    bindEvents(settings, providers, plugins);

  } catch (err) {
    console.error('Settings error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load settings</h3>
        <p class="error-detail"></p>
        <button id="settings-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#settings-retry')?.addEventListener('click', () => renderSettings(container));
  }
}

function bindEvents(settings, providers, plugins) {
  // General settings
  document.getElementById('save-general')?.addEventListener('click', async () => {
    const newSettings = {
      userName: document.getElementById('setting-name').value.trim(),
      theme: document.getElementById('setting-theme').value,
      autoSave: document.getElementById('setting-auto-save').checked,
      notifications: document.getElementById('setting-notifications').checked,
    };
    try {
      await api.saveSettings(newSettings);
      // Apply theme immediately, and persist it where the shell reads it on
      // startup - otherwise the choice is stored in the database and then
      // ignored on the next reload.
      localStorage.setItem('theme', newSettings.theme);
      if (newSettings.theme !== settings.theme) {
        document.documentElement.classList.toggle('dark', newSettings.theme === 'dark' || (newSettings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches));
      }
      // Reflect the name in the sidebar without a reload.
      const nameEl = document.getElementById('user-name');
      if (nameEl) nameEl.textContent = newSettings.userName || 'Guest';
      const headerName = document.getElementById('user-name-header');
      if (headerName && newSettings.userName) headerName.textContent = newSettings.userName;
      toast.success('Settings saved');
    } catch (err) {
      toast.error(err.message);
    }
  });

  // Keyboard shortcuts help
  document.getElementById('shortcuts-help-btn')?.addEventListener('click', () => {
    Modal.open(`
      <div class="space-y-4">
        <h3 class="font-semibold text-slate-900 dark:text-white">Keyboard Shortcuts</h3>
        <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
          ${shortcutGrid()}
        </div>
        <div class="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-700">
          <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Close</button>
        </div>
      </div>
    `, { title: 'Keyboard Shortcuts', size: 'lg' });
  });

  // Provider management
  document.getElementById('add-provider-btn')?.addEventListener('click', () => openProviderForm());
  document.querySelectorAll('.test-provider').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      btn.disabled = true;
      btn.textContent = 'Testing...';
      try {
        await api.testProvider(id);
        toast.success('Provider connection successful');
      } catch (err) {
        toast.error(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Test';
      }
    });
  });
  document.querySelectorAll('.edit-provider').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = providers.find(p => p.id == btn.dataset.id);
      if (provider) openProviderForm(provider);
    });
  });
  document.querySelectorAll('.delete-provider').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this provider? Its stored key is removed with it.', { title: 'Delete Provider', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteProvider(id);
          toast.success('Provider deleted');
          renderSettings(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  // Plugin management
  document.querySelectorAll('.enable-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await api.enablePlugin(btn.dataset.name);
        toast.success('Plugin enabled');
        renderSettings(document.getElementById('view-container'));
      } catch (err) {
        toast.error(err.message);
      }
    });
  });
  document.querySelectorAll('.disable-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await api.disablePlugin(btn.dataset.name);
        toast.success('Plugin disabled');
        renderSettings(document.getElementById('view-container'));
      } catch (err) {
        toast.error(err.message);
      }
    });
  });

  // Data management
  document.getElementById('export-all-data')?.addEventListener('click', async () => {
    try {
      toast.info('Preparing export...');
      const data = await api.exportData();
      saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `nexdesk-export-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById('export-encrypted')?.addEventListener('click', async () => {
    const password = document.getElementById('export-password').value;
    if (!password) return toast.error('Enter master password for encryption');
    try {
      toast.info('Encrypting export...');
      const data = await api.exportDataEncrypted(password);
      saveBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `nexdesk-export-encrypted-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success('Encrypted export downloaded');
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById('import-data')?.addEventListener('click', async () => {
    const file = document.getElementById('import-file').files[0];
    if (!file) return toast.error('Select a file first');
    try {
      const parsed = JSON.parse(await file.text());
      let password;
      if (typeof parsed.encrypted === 'string') {
        password = await Modal.prompt('This export is encrypted. Enter its password:', '', { title: 'Decrypt Import', type: 'password' });
        if (!password) return;
      }
      const confirmed = await Modal.confirm('Importing merges the file into your workspace and overwrites records with the same IDs. Continue?', { title: 'Import Data', variant: 'primary', confirmText: 'Import' });
      if (!confirmed) return;
      const result = await api.importData(parsed.encrypted || parsed, 'merge', password);
      toast.success(`Imported ${result.total} rows across ${Object.keys(result.tables).length} tables`);
      renderSettings(document.getElementById('view-container'));
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById('clear-all-data')?.addEventListener('click', async () => {
    const typed = await Modal.prompt('This deletes all workspace data (projects, notes, tasks, chats, vault, workflows and backup records; backup files on disk are kept). Your account and settings are kept. Type DELETE to confirm:', '', { title: 'Clear All Data' });
    if (typed === null) return;
    if (typed !== 'DELETE') return toast.error('Confirmation did not match — nothing deleted');
    try {
      const result = await api.clearAllData('DELETE');
      toast.success(`Cleared ${Object.keys(result.cleared).length} tables`);
      renderSettings(document.getElementById('view-container'));
    } catch (err) {
      toast.error(err.message);
    }
  });
  document.getElementById('reset-settings')?.addEventListener('click', async () => {
    const confirmed = await Modal.confirm('Reset all settings to defaults?', { title: 'Reset Settings', variant: 'danger' });
    if (!confirmed) return;
    try {
      await api.resetSettings();
      toast.success('Settings reset');
      renderSettings(document.getElementById('view-container'));
    } catch (err) {
      toast.error(err.message);
    }
  });
}

function openProviderForm(provider = null) {
  const isEdit = !!provider;
  Modal.open(`
    <form id="provider-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
        <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${provider?.name || ''}" placeholder="My Ollama">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Type *</label>
        <select name="type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="ollama" ${provider?.type === 'ollama' ? 'selected' : ''}>Ollama (Local)</option>
          <option value="lmstudio" ${provider?.type === 'lmstudio' ? 'selected' : ''}>LM Studio (Local)</option>
          <option value="openai" ${provider?.type === 'openai' ? 'selected' : ''}>OpenAI</option>
          <option value="anthropic" ${provider?.type === 'anthropic' ? 'selected' : ''}>Anthropic</option>
          <option value="custom" ${provider?.type === 'custom' ? 'selected' : ''}>Custom</option>
        </select>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Base URL</label>
        <input type="text" name="base_url" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${provider?.baseUrl || ''}" placeholder="http://localhost:11434">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">API Key</label>
        <input type="password" name="api_key" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="${isEdit ? 'Leave blank to keep the current key' : 'Required for cloud providers'}">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Model</label>
        <input type="text" name="model" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${provider?.model || ''}" placeholder="llama3.2:3b or auto">
      </div>
      <div class="flex items-center gap-2">
        <input type="checkbox" name="is_default" id="is_default" class="w-4 h-4 text-primary-600 border-slate-300 rounded focus:ring-primary-500" ${provider?.isDefault ? 'checked' : ''}>
        <label for="is_default" class="text-sm text-slate-700 dark:text-slate-300">Set as default</label>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Add Provider'}</button>
      </div>
    </form>
  `, { title: isEdit ? 'Edit Provider' : 'Add AI Provider', size: 'md' });

  setTimeout(() => {
    const form = document.getElementById('provider-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const data = {
        name: fd.get('name'),
        type: fd.get('type'),
        base_url: fd.get('base_url'),
        api_key: fd.get('api_key') || undefined,
        model: fd.get('model'),
        is_default: fd.get('is_default') === 'on',
      };
      try {
        if (isEdit) {
          await api.updateProvider(provider.id, data);
          toast.success('Provider updated');
        } else {
          await api.createProvider(data);
          toast.success('Provider added');
        }
        Modal.open('');
        renderSettings(document.getElementById('view-container'));
      } catch (err) {
        toast.error(err.message);
      }
    });
  }, 0);
}

function providerRow(p) {
  const typeIcons = {
    openai: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.374 0 0 5.373 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.925 1.407-6.24 1.407-6.24.013-.012.013-.012.013-.012.837-.962 2.148-.962 2.984 0 .836.962 2.148.962 2.984 0 0 0 .013.013.013.013 0 0 1.19-5.315 1.407-6.24.242 1.036.142 2.492.043 3.441C20.84 21.424 24 17.082 24 12c0-6.627-5.373-12-12-12z"/></svg>',
    anthropic: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm0 18c-4.411 0-8-3.589-8-8s3.589-8 8-8 8 3.589 8 8-3.589 8-8 8zm-1-13h2v2h-2zm0 4h2v6h-2z"/></svg>',
    ollama: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>',
    lmstudio: '<svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 3.5L18 2l-11 11 1.5 1.5 11-11zM3 21l9-9 1.5 1.5-9 9z"/></svg>',
  };

  return `
    <div class="provider-row bg-slate-50 dark:bg-slate-700/50 rounded-lg p-4 border border-slate-200 dark:border-slate-600" data-id="${p.id}">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
            ${typeIcons[p.type] || '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>'}
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="font-medium text-slate-900 dark:text-white">${p.name}</span>
              ${p.isDefault ? '<span class="text-xs px-2 py-0.5 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded">Default</span>' : ''}
              ${p.enabled ? '<span class="text-xs px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded">Enabled</span>' : '<span class="text-xs px-2 py-0.5 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded">Disabled</span>'}
            </div>
            <p class="text-sm text-slate-500 dark:text-slate-400">${p.type} • ${p.model}</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button class="test-provider px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${p.id}">Test</button>
          <button class="edit-provider px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${p.id}">Edit</button>
          <button class="delete-provider px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-id="${p.id}">Delete</button>
        </div>
      </div>
    </div>
  `;
}

function pluginRow(p) {
  return `
    <div class="plugin-row bg-slate-50 dark:bg-slate-700/50 rounded-lg p-4 border border-slate-200 dark:border-slate-600" data-name="${p.name}">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 dark:text-purple-400">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="font-medium text-slate-900 dark:text-white">${p.name}</span>
              <span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400 rounded">v${p.version}</span>
              ${p.enabled ? '<span class="text-xs px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded">Enabled</span>' : '<span class="text-xs px-2 py-0.5 bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded">Disabled</span>'}
            </div>
            <p class="text-sm text-slate-500 dark:text-slate-400">${p.description || 'No description'}</p>
            <p class="text-xs text-slate-400 dark:text-slate-500 mt-1">${p.tools?.length || 0} tools</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button class="${p.enabled ? 'disable-plugin' : 'enable-plugin'} px-3 py-1.5 text-sm ${p.enabled ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} text-white rounded-lg" data-name="${p.name}">${p.enabled ? 'Disable' : 'Enable'}</button>
        </div>
      </div>
    </div>
  `;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
