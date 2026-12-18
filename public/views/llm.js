// views/llm.js — Local LLM Management UI
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderLLM(container) {
  try {
    const [providers, models] = await Promise.all([
      api.getProviders(),
      fetchLocalModels(),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Local LLM Management</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Manage local AI models (Ollama, LM Studio) and monitor health</p>
          </div>
          <div class="flex gap-3">
            <button id="refresh-models" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-medium flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              Refresh
            </button>
            <button id="add-provider-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              Add Provider
            </button>
          </div>
        </div>

        <!-- Provider Status Cards -->
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="provider-cards">
          ${providers.map(p => providerCard(p, models[p.id] || [])).join('')}
        </div>

        <!-- Model Library -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-6">
            <h3 class="font-semibold text-slate-900 dark:text-white">Recommended Models</h3>
            <span class="text-xs text-slate-500 dark:text-slate-400">Click to install via Ollama</span>
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="model-library">
            ${recommendedModels().map(m => modelCard(m)).join('')}
          </div>
        </div>

        <!-- Ollama Management -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Ollama Server</h3>
          <div class="grid gap-4 sm:grid-cols-3">
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg">
              <h4 class="font-medium text-slate-900 dark:text-white mb-2">Status</h4>
              <div class="flex items-center gap-3">
                <div id="ollama-status" class="w-3 h-3 rounded-full bg-slate-300"></div>
                <span id="ollama-status-text" class="text-sm text-slate-500">Checking...</span>
              </div>
              <div class="mt-3 text-sm text-slate-500">
                <p>Version: <span id="ollama-version">—</span></p>
                <p>Running: <span id="ollama-running">—</span></p>
              </div>
            </div>
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg">
              <h4 class="font-medium text-slate-900 dark:text-white mb-2">Quick Actions</h4>
              <div class="space-y-2">
                <button id="ollama-pull" class="w-full px-3 py-2 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg">Pull Model...</button>
                <button id="ollama-list" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700">List Models</button>
                <button id="ollama-restart" class="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700">How to Restart</button>
              </div>
            </div>
            <div class="p-4 border border-slate-200 dark:border-slate-700 rounded-lg">
              <h4 class="font-medium text-slate-900 dark:text-white mb-2">Install Model</h4>
              <form id="pull-model-form" class="space-y-2">
                <input type="text" name="model" placeholder="e.g., llama3.2:3b, codellama:7b" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <button type="submit" class="w-full px-3 py-2 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg">Pull</button>
              </form>
              <div id="pull-progress" class="hidden mt-3">
                <div class="h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div id="pull-bar" class="h-full bg-primary-600 transition-all" style="width: 0%"></div>
                </div>
                <p id="pull-status" class="text-xs text-slate-500 mt-1 text-center"></p>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents(providers);
    checkOllamaStatus();

  } catch (err) {
    console.error('LLM Management error:', err);
    renderViewError(container, { title: 'Failed to load LLM management', error: err, retry: () => renderLLM(container) });
  }
}

function providerCard(provider, models) {
  const typeColors = {
    ollama: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400',
    lmstudio: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-400',
    openai: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400',
    anthropic: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400',
    custom: 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-400',
  };
  
  const typeIcons = {
    ollama: '<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>',
    lmstudio: '<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 3.5L18 2l-11 11 1.5 1.5 11-11zM3 21l9-9 1.5 1.5-9 9z"/></svg>',
    openai: '<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 0C5.374 0 0 5.373 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.925 1.407-6.24 1.407-6.24.013-.012.013-.012.013-.012.837-.962 2.148-.962 2.984 0 .836.962 2.148.962 2.984 0 0 0 .013.013.013.013 0 0 1.19-5.315 1.407-6.24.242 1.036.142 2.492.043 3.441C20.84 21.424 24 17.082 24 12c0-6.627-5.373-12-12-12z"/></svg>',
    anthropic: '<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm0 18c-4.411 0-8-3.589-8-8s3.589-8 8-8 8 3.589 8 8-3.589 8-8 8zm-1-13h2v2h-2zm0 4h2v6h-2z"/></svg>',
  };

  const isLocal = ['ollama', 'lmstudio'].includes(provider.type);
  const status = provider.enabled ? 'enabled' : 'disabled';
  const statusColor = provider.enabled ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';

  return `
    <div class="provider-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5" data-id="${provider.id}">
      <div class="flex items-start justify-between mb-4">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-xl ${typeColors[provider.type] || typeColors.custom} flex items-center justify-center">
            ${typeIcons[provider.type] || typeIcons.custom}
          </div>
          <div>
            <h3 class="font-semibold text-slate-900 dark:text-white">${provider.name}</h3>
            <span class="text-xs px-2 py-0.5 rounded ${statusColor}">${status}</span>
          </div>
        </div>
        ${provider.isDefault ? '<span class="text-xs px-2 py-1 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded">Default</span>' : ''}
      </div>
      
      <div class="space-y-2 text-sm">
        <div class="flex justify-between text-slate-500 dark:text-slate-400">
          <span>Type</span>
          <span class="font-medium text-slate-900 dark:text-white capitalize">${provider.type}</span>
        </div>
        <div class="flex justify-between text-slate-500 dark:text-slate-400">
          <span>Base URL</span>
          <span class="font-medium text-slate-900 dark:text-white font-mono truncate max-w-[150px]">${provider.baseUrl || '—'}</span>
        </div>
        <div class="flex justify-between text-slate-500 dark:text-slate-400">
          <span>Default Model</span>
          <span class="font-medium text-slate-900 dark:text-white">${provider.model || 'auto'}</span>
        </div>
        ${models.length ? `
          <div class="pt-2 border-t border-slate-200 dark:border-slate-700">
            <p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Available Models (${models.length})</p>
            <div class="flex flex-wrap gap-1">
              ${models.slice(0, 5).map(m => `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-400">${m}</span>`).join('')}
              ${models.length > 5 ? `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-500">+${models.length - 5} more</span>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
      
      <div class="flex gap-2 mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button class="test-provider flex-1 px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${provider.id}">Test Connection</button>
        <button class="edit-provider flex-1 px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${provider.id}">Edit</button>
        <button class="delete-provider flex-1 px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-id="${provider.id}">Delete</button>
      </div>
    </div>
  `;
}

function modelCard(model) {
  const sizeColors = {
    small: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    medium: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    large: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  };
  
  return `
    <div class="model-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 hover:border-primary-300 dark:hover:border-primary-700 transition">
      <div class="flex items-start justify-between mb-3">
        <div>
          <h4 class="font-semibold text-slate-900 dark:text-white">${model.name}</h4>
          <p class="text-sm text-slate-500 dark:text-slate-400">${model.description}</p>
        </div>
        <span class="text-xs px-2 py-1 rounded-full ${sizeColors[model.size] || sizeColors.medium}">${model.size}</span>
      </div>
      <div class="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mb-3">
        <span>${model.params}B params</span>
        <span>${model.size === 'small' ? '~2GB' : model.size === 'medium' ? '~4-8GB' : '~16GB+'} VRAM</span>
        <span>${model.quantization}</span>
      </div>
      <div class="flex gap-2">
        <button class="install-model flex-1 px-3 py-2 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-model="${model.ollamaName}">Install via Ollama</button>
        <button class="model-details px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-model="${model.ollamaName}">Details</button>
      </div>
    </div>
  `;
}

function recommendedModels() {
  return [
    { name: 'Llama 3.2 3B', ollamaName: 'llama3.2:3b', description: 'Fast, efficient general-purpose model', size: 'small', params: '3', quantization: 'Q4_K_M' },
    { name: 'Llama 3.2 1B', ollamaName: 'llama3.2:1b', description: 'Ultra-fast, minimal resource usage', size: 'small', params: '1', quantization: 'Q4_K_M' },
    { name: 'Phi-3 Mini', ollamaName: 'phi3:mini', description: 'Microsoft\'s compact powerhouse', size: 'small', params: '3.8', quantization: 'Q4_K_M' },
    { name: 'Gemma 2 2B', ollamaName: 'gemma2:2b', description: 'Google\'s efficient open model', size: 'small', params: '2', quantization: 'Q4_K_M' },
    { name: 'Qwen 2.5 7B', ollamaName: 'qwen2.5:7b', description: 'Alibaba\'s strong multilingual model', size: 'medium', params: '7', quantization: 'Q4_K_M' },
    { name: 'CodeLlama 7B', ollamaName: 'codellama:7b', description: 'Meta\'s code-specialized model', size: 'medium', params: '7', quantization: 'Q4_K_M' },
    { name: 'Llama 3.1 8B', ollamaName: 'llama3.1:8b', description: 'Meta\'s flagship open model', size: 'medium', params: '8', quantization: 'Q4_K_M' },
    { name: 'Nemotron 3 Ultra', ollamaName: 'nemotron3:ultra', description: 'NVIDIA\'s high-performance model', size: 'large', params: '53', quantization: 'Q4_K_M' },
    { name: 'Llama 3.1 70B', ollamaName: 'llama3.1:70b', description: 'Maximum quality, needs 48GB+ VRAM', size: 'large', params: '70', quantization: 'Q4_K_M' },
  ];
}

async function fetchLocalModels() {
  const models = {};
  try {
    // Try to fetch from Ollama
    const res = await fetch('http://localhost:11434/api/tags');
    if (res.ok) {
      const data = await res.json();
      models.ollama = (data.models || []).map(m => m.name);
    }
  } catch {}
  try {
    // Try to fetch from LM Studio
    const res = await fetch('http://localhost:1234/v1/models');
    if (res.ok) {
      const data = await res.json();
      models.lmstudio = (data.data || []).map(m => m.id);
    }
  } catch {}
  return models;
}

async function checkOllamaStatus() {
  const statusEl = document.getElementById('ollama-status');
  const textEl = document.getElementById('ollama-status-text');
  const versionEl = document.getElementById('ollama-version');
  const runningEl = document.getElementById('ollama-running');
  
  try {
    const res = await fetch('http://localhost:11434/api/version');
    if (res.ok) {
      const data = await res.json();
      statusEl.className = 'w-3 h-3 rounded-full bg-green-500';
      textEl.textContent = 'Running';
      textEl.className = 'text-sm text-green-600 dark:text-green-400';
      versionEl.textContent = data.version || 'Unknown';
      runningEl.textContent = 'Yes';
    } else {
      throw new Error('Not running');
    }
  } catch {
    statusEl.className = 'w-3 h-3 rounded-full bg-red-500';
    textEl.textContent = 'Not Running';
    textEl.className = 'text-sm text-red-600 dark:text-red-400';
    versionEl.textContent = '—';
    runningEl.textContent = 'No';
  }
}

function bindEvents(providers) {
  const refreshBtn = document.getElementById('refresh-models');
  const addBtn = document.getElementById('add-provider-btn');
  const pullForm = document.getElementById('pull-model-form');
  const ollamaPull = document.getElementById('ollama-pull');
  const ollamaList = document.getElementById('ollama-list');
  const ollamaRestart = document.getElementById('ollama-restart');

  refreshBtn?.addEventListener('click', () => {
    renderLLM(document.getElementById('view-container'));
  });

  addBtn?.addEventListener('click', () => openProviderForm());

  // Test provider
  document.querySelectorAll('.test-provider').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      btn.disabled = true;
      btn.textContent = 'Testing...';
      try {
        await api.testProvider(id);
        toast.success('Connection successful');
      } catch (err) {
        toast.error(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Test Connection';
      }
    });
  });

  // Edit provider
  document.querySelectorAll('.edit-provider').forEach(btn => {
    btn.addEventListener('click', () => {
      const provider = providers.find(p => p.id == btn.dataset.id);
      if (provider) openProviderForm(provider);
    });
  });

  // Delete provider
  document.querySelectorAll('.delete-provider').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this provider?', { title: 'Delete Provider', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteProvider(id);
          toast.success('Provider deleted');
          renderLLM(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  // Install model buttons
  document.querySelectorAll('.install-model').forEach(btn => {
    btn.addEventListener('click', () => pullModel(btn.dataset.model));
  });

  // Pull model form
  pullForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const model = pullForm.querySelector('input[name="model"]').value.trim();
    if (model) pullModel(model);
  });

  ollamaPull?.addEventListener('click', async () => {
    const model = await Modal.prompt('Enter the model name to pull:', '', { title: 'Pull Ollama Model' });
    if (model) pullModel(model);
  });

  ollamaList?.addEventListener('click', async () => {
    try {
      const res = await fetch('http://localhost:11434/api/tags');
      if (res.ok) {
        const data = await res.json();
        const models = (data.models || []).map(m => m.name).join('\n');
        Modal.open(`<pre class="p-4 bg-slate-100 dark:bg-slate-700 rounded text-sm font-mono max-h-64 overflow-auto">${models || 'No models installed'}</pre>`, { title: 'Ollama Models', size: 'md' });
      }
    } catch {
      toast.error('Could not connect to Ollama');
    }
  });

  // Ollama is a separate process: the browser cannot restart it, so the
  // control opens the instructions instead of pretending to do it.
  ollamaRestart?.addEventListener('click', () => {
    Modal.open(`
      <div class="space-y-3 text-sm text-slate-600 dark:text-slate-300">
        <p>Ollama runs as its own program, so NexDesk cannot restart it for you.</p>
        <p>In a terminal, stop it with <kbd class="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-xs">Ctrl+C</kbd> and start it again with:</p>
        <pre class="p-3 bg-slate-100 dark:bg-slate-700 rounded font-mono text-xs">ollama serve</pre>
      </div>
    `, { title: 'Restart Ollama', size: 'sm' });
  });
}

function openProviderForm(provider = null) {
  const isEdit = !!provider;
  const types = ['ollama', 'lmstudio', 'openai', 'anthropic', 'custom'];
  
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
        <input type="password" name="api_key" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${provider?.config?.apiKey || ''}" placeholder="Required for cloud providers">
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
        api_key: fd.get('api_key'),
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
        renderLLM(document.getElementById('view-container'));
      } catch (err) {
        toast.error(err.message);
      }
    });
  }, 0);
}

async function pullModel(modelName) {
  const progressDiv = document.getElementById('pull-progress');
  const bar = document.getElementById('pull-bar');
  const status = document.getElementById('pull-status');
  
  progressDiv.classList.remove('hidden');
  bar.style.width = '0%';
  status.textContent = 'Starting...';
  
  try {
    // Use Ollama pull API with streaming
    const res = await fetch('http://localhost:11434/api/pull', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelName, stream: true }),
    });
    
    if (!res.ok) throw new Error('Failed to start pull');
    
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const data = JSON.parse(line);
          if (data.status) {
            status.textContent = data.status;
          }
          if (data.completed && data.total) {
            const pct = Math.round((data.completed / data.total) * 100);
            bar.style.width = `${pct}%`;
            status.textContent = `${data.status} (${pct}%)`;
          }
        } catch {}
      }
    }
    
    bar.style.width = '100%';
    status.textContent = 'Complete!';
    toast.success(`Model ${modelName} installed`);
    
    setTimeout(() => {
      progressDiv.classList.add('hidden');
      renderLLM(document.getElementById('view-container'));
    }, 2000);
    
  } catch (err) {
    status.textContent = `Error: ${err.message}`;
    status.className = 'text-xs text-red-600 mt-1 text-center';
    toast.error(err.message);
  }
}