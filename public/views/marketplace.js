// views/marketplace.js — Plugin Marketplace backed by the real plugin registry
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const reload = () => renderMarketplace(document.getElementById('view-container'));

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

export async function renderMarketplace(container) {
  try {
    const [catalog, registry] = await Promise.all([
      api.getMarketplace(),
      api.getMarketplaceIndex().catch(() => null),
    ]);
    const installed = catalog.filter(plugin => plugin.installed);
    const available = catalog.filter(plugin => !plugin.installed);
    const tags = [...new Set(catalog.flatMap(plugin => plugin.tags || []))].sort();
    const registryCount = registry?.packages?.length ?? catalog.length;
    const registryUpdated = registry?.updated ? new Date(registry.updated).toLocaleString() : null;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Plugin Marketplace</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Install plugins from local packages and configure the ones you run</p>
          </div>
          <div class="flex gap-3">
            <input type="text" id="marketplace-search" placeholder="Search plugins..." aria-label="Search plugins" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none w-64">
            ${tags.length ? `
              <select id="marketplace-tag-filter" aria-label="Filter by tag" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <option value="">All Tags</option>
                ${tags.map(tag => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join('')}
              </select>
            ` : ''}
            <button id="refresh-marketplace" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-medium flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              Refresh
            </button>
          </div>
        </div>

        <div class="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-800 dark:text-amber-300">
          This marketplace installs only from local packages in <code class="font-mono">plugins/.marketplace/packages/</code>: there is no remote registry and nothing is fetched from the network.
          The local registry index (<code class="font-mono">plugins/.marketplace/index.json</code>) lists ${registryCount} entr${registryCount === 1 ? 'y' : 'ies'}; every local package carries a sha256 checksum${registryUpdated ? `, last written ${escapeHtml(registryUpdated)}` : ''}.
        </div>

        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white">Available</h3>
            <span class="text-sm text-slate-500 dark:text-slate-400">${available.length} not installed</span>
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="available-plugins">
            ${available.length
              ? available.map(pluginCard).join('')
              : '<div class="col-span-full text-center text-slate-500 dark:text-slate-400 py-8">No installable packages found. Add a package folder under plugins/.marketplace/packages to make one available.</div>'}
          </div>
        </div>

        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white">Installed</h3>
            <span class="text-sm text-slate-500 dark:text-slate-400">${installed.length} installed</span>
          </div>
          <div class="space-y-3" id="installed-plugins">
            ${installed.length
              ? installed.map(installedPluginRow).join('')
              : '<div class="text-center text-slate-500 dark:text-slate-400 py-8">No plugins installed</div>'}
          </div>
        </div>
      </div>
    `;

    bindEvents(tags.length > 0);
  } catch (err) {
    console.error('Marketplace error:', err);
    renderViewError(container, { title: 'Failed to load marketplace', error: err, retry: () => renderMarketplace(container) });
  }
}

function toolBadges(tools = []) {
  if (!tools.length) return '';
  return `
    <div class="mb-3">
      <p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Tools: ${tools.length}</p>
      <div class="flex flex-wrap gap-1">
        ${tools.slice(0, 4).map(name => `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-400">${escapeHtml(name)}</span>`).join('')}
        ${tools.length > 4 ? `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-500">+${tools.length - 4}</span>` : ''}
      </div>
    </div>
  `;
}

function pluginCard(plugin) {
  return `
    <div class="marketplace-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition"
         data-name="${escapeHtml(plugin.name)}" data-search="${escapeHtml(`${plugin.name} ${plugin.description} ${(plugin.tags || []).join(' ')}`)}" data-tags="${escapeHtml((plugin.tags || []).join(','))}">
      <div class="flex items-start justify-between mb-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
          </div>
          <div>
            <h4 class="font-semibold text-slate-900 dark:text-white">${escapeHtml(plugin.name)}</h4>
            <span class="text-xs text-slate-500 dark:text-slate-400">v${escapeHtml(plugin.version)}</span>
          </div>
        </div>
      </div>

      <p class="text-sm text-slate-600 dark:text-slate-400 mb-3 line-clamp-2">${escapeHtml(plugin.description || 'No description')}</p>

      ${plugin.author ? `<div class="text-xs text-slate-500 dark:text-slate-400 mb-3">by ${escapeHtml(plugin.author)}</div>` : ''}
      ${plugin.checksum ? `<div class="text-xs font-mono text-slate-400 dark:text-slate-500 mb-3 truncate" title="sha256:${escapeHtml(plugin.checksum)}">sha256:${escapeHtml(plugin.checksum.slice(0, 16))}…</div>` : ''}
      ${toolBadges(plugin.tools)}

      ${plugin.dependencies?.length ? `
        <div class="mb-3 p-2 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
          <p class="text-xs text-amber-700 dark:text-amber-400">Requires: ${plugin.dependencies.map(escapeHtml).join(', ')}</p>
        </div>
      ` : ''}

      <div class="flex gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
        <button class="install-plugin flex-1 px-3 py-2 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-name="${escapeHtml(plugin.name)}">Install</button>
        <button class="details-plugin flex-1 px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-name="${escapeHtml(plugin.name)}">Details</button>
      </div>
    </div>
  `;
}

function installedPluginRow(plugin) {
  return `
    <div class="installed-plugin flex items-center justify-between gap-4 p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition"
         data-name="${escapeHtml(plugin.name)}" data-search="${escapeHtml(`${plugin.name} ${plugin.description} ${(plugin.tags || []).join(' ')}`)}" data-tags="${escapeHtml((plugin.tags || []).join(','))}">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-10 h-10 shrink-0 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h4 class="font-medium text-slate-900 dark:text-white">${escapeHtml(plugin.name)}</h4>
            <span class="text-xs px-2 py-0.5 rounded ${plugin.enabled ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300'}">${plugin.enabled ? 'Enabled' : 'Disabled'}</span>
            <span class="text-xs px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300">${escapeHtml(plugin.source)}</span>
          </div>
          <p class="text-sm text-slate-500 dark:text-slate-400 truncate">${escapeHtml(plugin.description || 'No description')}</p>
          <p class="text-xs text-slate-400 mt-1">v${escapeHtml(plugin.version)} • ${(plugin.tools || []).length} tools</p>
        </div>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button class="toggle-plugin px-3 py-1.5 text-sm ${plugin.enabled ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} text-white rounded-lg" data-name="${escapeHtml(plugin.name)}" data-enabled="${plugin.enabled}">
          ${plugin.enabled ? 'Disable' : 'Enable'}
        </button>
        <button class="configure-plugin px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-name="${escapeHtml(plugin.name)}">Configure</button>
        ${plugin.uninstallable
          ? `<button class="uninstall-plugin px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-name="${escapeHtml(plugin.name)}">Uninstall</button>`
          : `<button class="px-3 py-1.5 text-sm bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 rounded-lg cursor-not-allowed" disabled title="Built-in plugins cannot be uninstalled. Disable it instead.">Uninstall</button>`}
      </div>
    </div>
  `;
}

function bindEvents(hasTags) {
  const searchInput = document.getElementById('marketplace-search');
  const tagFilter = document.getElementById('marketplace-tag-filter');

  const applyFilters = () => {
    const query = (searchInput?.value || '').toLowerCase();
    const tag = tagFilter?.value || '';
    document.querySelectorAll('.marketplace-card, .installed-plugin').forEach(card => {
      const haystack = card.dataset.search || '';
      const cardTags = (card.dataset.tags || '').split(',');
      const matchesQuery = !query || haystack.includes(query);
      const matchesTag = !tag || cardTags.includes(tag);
      card.style.display = matchesQuery && matchesTag ? '' : 'none';
    });
  };

  searchInput?.addEventListener('input', applyFilters);
  if (hasTags) tagFilter?.addEventListener('change', applyFilters);
  document.getElementById('refresh-marketplace')?.addEventListener('click', reload);

  document.querySelectorAll('.install-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      btn.disabled = true;
      btn.textContent = 'Installing...';
      try {
        await api.installPlugin(name);
        toast.success(`Plugin ${name} installed`);
        reload();
      } catch (err) {
        toast.error(err.message);
        btn.disabled = false;
        btn.textContent = 'Install';
      }
    });
  });

  document.querySelectorAll('.uninstall-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const confirmed = await Modal.confirm(`Uninstall ${escapeHtml(name)}? Its files and tools are removed.`, { title: 'Uninstall Plugin', variant: 'danger' });
      if (!confirmed) return;
      try {
        await api.uninstallPlugin(name);
        toast.success(`Plugin ${name} uninstalled`);
        reload();
      } catch (err) {
        toast.error(err.message);
      }
    });
  });

  document.querySelectorAll('.toggle-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const enabled = btn.dataset.enabled === 'true';
      btn.disabled = true;
      try {
        if (enabled) {
          await api.disablePlugin(name);
          toast.success(`Plugin ${name} disabled`);
        } else {
          await api.enablePlugin(name);
          toast.success(`Plugin ${name} enabled`);
        }
        reload();
      } catch (err) {
        toast.error(err.message);
        btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('.configure-plugin').forEach(btn => {
    btn.addEventListener('click', () => openConfigModal(btn.dataset.name));
  });

  document.querySelectorAll('.details-plugin').forEach(btn => {
    btn.addEventListener('click', () => openDetailsModal(btn.dataset.name));
  });
}

async function openConfigModal(name) {
  try {
    const catalog = await api.getMarketplace();
    const plugin = catalog.find(item => item.name === name);
    if (!plugin) return toast.error(`Plugin ${name} is not in the catalog`);

    Modal.open(`
      <form id="plugin-config-form" class="space-y-4">
        <p class="text-sm text-slate-600 dark:text-slate-300">
          Configure <strong>${escapeHtml(plugin.name)}</strong>. Values are stored as a JSON object and exposed to the plugin's tools as <code class="font-mono">context.pluginConfig</code>.
        </p>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Config (JSON object)</label>
          <textarea name="config" rows="12" spellcheck="false" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm">${escapeHtml(JSON.stringify(plugin.config || {}, null, 2))}</textarea>
        </div>
        <p class="text-xs text-slate-500 dark:text-slate-400">Saving reloads the plugin registry so the new values take effect immediately.</p>
        <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
          <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
          <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Save Config</button>
        </div>
      </form>
    `, { title: `Configure ${plugin.name}`, size: 'lg' });

    setTimeout(() => {
      const form = document.getElementById('plugin-config-form');
      form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        let config;
        try {
          config = JSON.parse(form.config.value || '{}');
        } catch {
          return toast.error('Config must be valid JSON');
        }
        if (!config || typeof config !== 'object' || Array.isArray(config)) {
          return toast.error('Config must be a JSON object');
        }
        const submit = form.querySelector('button[type="submit"]');
        submit.disabled = true;
        submit.textContent = 'Saving...';
        try {
          await api.updatePluginConfig(plugin.name, config);
          toast.success(`Config saved for ${plugin.name}`);
          Modal.open('');
          reload();
        } catch (err) {
          toast.error(err.message);
          submit.disabled = false;
          submit.textContent = 'Save Config';
        }
      });
    }, 0);
  } catch (err) {
    toast.error(err.message);
  }
}

async function openDetailsModal(name) {
  try {
    const catalog = await api.getMarketplace();
    const plugin = catalog.find(item => item.name === name);
    if (!plugin) return toast.error(`Plugin ${name} is not in the catalog`);

    Modal.open(`
      <div class="space-y-4">
        <h3 class="text-lg font-semibold">${escapeHtml(plugin.name)} v${escapeHtml(plugin.version)}</h3>
        <p class="text-slate-600 dark:text-slate-400">${escapeHtml(plugin.description || 'No description')}</p>
        <div class="grid gap-2 sm:grid-cols-2 text-sm">
          <div><span class="font-medium">Author:</span> ${escapeHtml(plugin.author || 'Unknown')}</div>
          <div><span class="font-medium">Tags:</span> ${plugin.tags?.length ? plugin.tags.map(escapeHtml).join(', ') : 'None'}</div>
          <div><span class="font-medium">Source:</span> ${escapeHtml(plugin.source)}</div>
          <div><span class="font-medium">Status:</span> ${plugin.installed ? (plugin.enabled ? 'Installed, enabled' : 'Installed, disabled') : 'Not installed'}</div>
          <div><span class="font-medium">Tools:</span> ${(plugin.tools || []).length}</div>
          <div><span class="font-medium">Dependencies:</span> ${plugin.dependencies?.length ? plugin.dependencies.map(escapeHtml).join(', ') : 'None'}</div>
          <div class="sm:col-span-2"><span class="font-medium">Checksum:</span> ${plugin.checksum ? `<code class="font-mono text-xs break-all" title="sha256 of the local package files">sha256:${escapeHtml(plugin.checksum)}</code>` : '<span class="text-slate-500">No local package (installed from a built-in or removed package)</span>'}</div>
        </div>
        ${plugin.tools?.length ? `
          <div>
            <h4 class="font-medium mb-2">Tools</h4>
            <ul class="space-y-1 text-sm">
              ${plugin.tools.map(tool => `<li class="flex items-center gap-2"><svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>${escapeHtml(tool)}</li>`).join('')}
            </ul>
          </div>
        ` : ''}
        <div class="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-700">
          <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Close</button>
        </div>
      </div>
    `, { title: plugin.name, size: 'md' });
  } catch (err) {
    toast.error(err.message);
  }
}
