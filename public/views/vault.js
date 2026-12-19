// views/vault.js — Developer Vault with encryption support
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';
import { openVaultUnlockModal, lockVault } from '../views/auth.js';

const toast = new Toast();

export async function renderVault(container, query = '') {
  try {
    const [entries, status] = await Promise.all([
      api.getVault(query),
      api.vaultStatus().catch(() => ({ unlocked: false })),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div class="flex items-center gap-4">
            <div>
              <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Developer Vault</h2>
              <p class="text-slate-500 dark:text-slate-400 mt-1">Securely store SSH keys, API tokens, certificates, and secrets</p>
            </div>
            <div class="flex items-center gap-2">
              <span id="vault-lock-status" class="vault-status-badge ${status.unlocked ? 'unlocked' : 'locked'}">
                ${status.unlocked 
                  ? '<svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>Unlocked'
                  : '<svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>Locked'}
              </span>
              <button id="${status.unlocked ? 'lock-vault-btn' : 'unlock-vault-btn'}" 
                class="px-3 py-1.5 text-sm ${status.unlocked ? 'bg-amber-600 hover:bg-amber-700' : 'bg-primary-600 hover:bg-primary-700'} text-white rounded-lg">
                ${status.unlocked ? 'Lock Vault' : 'Unlock Vault'}
              </button>
            </div>
          </div>
          <button id="new-vault-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2 self-sm-end">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
            Add Secret
          </button>
        </div>

        <form id="vault-search-form" class="flex flex-wrap items-center gap-2" role="search">
          <input id="vault-search-input" type="search" value="${escapeHtml(query)}" placeholder="Search name, type, tags or metadata" aria-label="Search vault entries"
            class="flex-1 min-w-52 px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <button type="submit" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Search</button>
          ${query ? '<button type="button" id="vault-search-clear" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-sm hover:bg-slate-100 dark:hover:bg-slate-700">Clear</button>' : ''}
        </form>

        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          ${entries.length ? `
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead class="bg-slate-50 dark:bg-slate-700/50">
                  <tr class="text-left text-sm font-medium text-slate-500 dark:text-slate-400">
                    <th class="p-4">Name</th>
                    <th class="p-4">Type</th>
                    <th class="p-4">Status</th>
                    <th class="p-4">Tags</th>
                    <th class="p-4">Updated</th>
                    <th class="p-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200 dark:divide-slate-700" id="vault-body">
                  ${entries.map(v => vaultRow(v, status.unlocked)).join('')}
                </tbody>
              </table>
            </div>
          ` : emptyState(query)}
        </div>
      </div>
    `;

    bindEvents(entries, status.unlocked, query);
    bindSearch(container, query);

  } catch (err) {
    console.error('Vault error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load vault</h3>
        <p class="error-detail"></p>
        <button id="vault-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#vault-retry')?.addEventListener('click', () => renderVault(container));
  }
}

function vaultRow(v, unlocked) {
  const typeColors = {
    ssh: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    api_key: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    token: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    cert: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    password: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
    note: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-400',
  };
  const typeIcons = {
    ssh: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>',
    api_key: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg>',
    token: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"/></svg>',
    cert: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    password: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>',
    note: '<svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z"/></svg>',
  };

  const tags = Array.isArray(v.tags) ? v.tags : safeJSON(v.tags, []);
  const meta = v.metadata && typeof v.metadata === 'object' ? v.metadata : safeJSON(v.metadata, {});

  let statusBadge;
  if (!v.encrypted) {
    statusBadge = '<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>Accessible</span>';
  } else if (!unlocked) {
    statusBadge = '<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>Encrypted (locked)</span>';
  } else if (v.needsPassword) {
    statusBadge = '<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>Needs password</span>';
  } else {
    statusBadge = '<span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400"><svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>Decrypted</span>';
  }

  return `
    <tr class="hover:bg-slate-50 dark:hover:bg-slate-700/50" data-id="${v.id}">
      <td class="p-4">
        <div class="font-medium text-slate-900 dark:text-white">${escapeHtml(v.name)}</div>
        ${Object.keys(meta).length ? `<div class="text-xs text-slate-500 dark:text-slate-400 mt-1">${Object.entries(meta).map(([k,val]) => `${escapeHtml(k)}: ${escapeHtml(val)}`).join(' • ')}</div>` : ''}
      </td>
      <td class="p-4">
        <span class="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium ${typeColors[v.type] || typeColors.note}">
          ${typeIcons[v.type] || typeIcons.note} ${escapeHtml(v.type)}
        </span>
      </td>
      <td class="p-4">${statusBadge}</td>
      <td class="p-4">
        <div class="flex flex-wrap gap-1">
          ${tags.map(t => `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-400">${escapeHtml(t)}</span>`).join('') || '<span class="text-xs text-slate-400">—</span>'}
        </div>
      </td>
      <td class="p-4 text-sm text-slate-500 dark:text-slate-400">${formatDate(v.updated_at)}</td>
      <td class="p-4 text-right">
        <div class="flex items-center justify-end gap-2">
          <button class="view-vault p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${v.id}" aria-label="View" title="View">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7z"/></svg>
          </button>
          <button class="edit-vault p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${v.id}" aria-label="Edit" title="Edit">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button class="delete-vault p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-red-500" data-id="${v.id}" aria-label="Delete" title="Delete">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </td>
    </tr>
  `;
}

function emptyState(query = '') {
  if (query) {
    return `
      <div class="empty-state">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z"/></svg>
        </div>
        <h3>No entries match "${escapeHtml(query)}"</h3>
        <p>The search covers the name, type, tags and metadata of every saved entry.</p>
      </div>
    `;
  }
  return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
      </div>
      <h3>Vault is empty</h3>
      <p>Add your first secret: SSH key, API token, password, or note.</p>
      <button id="first-vault-btn" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Add Secret</button>
    </div>
  `;
}

function safeJSON(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function formatDate(ts) {
  if (!ts) return 'Never';
  const d = new Date(ts * 1000);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function bindSearch(container, query) {
  const form = container.querySelector('#vault-search-form');
  const input = container.querySelector('#vault-search-input');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    renderVault(container, input?.value?.trim() || '');
  });
  container.querySelector('#vault-search-clear')?.addEventListener('click', () => renderVault(container, ''));
}

function bindEvents(entries, unlocked, query = '') {
  const newBtn = document.getElementById('new-vault-btn');
  const firstBtn = document.getElementById('first-vault-btn');
  const unlockBtn = document.getElementById('unlock-vault-btn');
  const lockBtn = document.getElementById('lock-vault-btn');
  const body = document.getElementById('vault-body');
  // Re-render keeps the active search instead of resetting it after a change.
  const refresh = () => renderVault(document.getElementById('view-container'), query);

  // Unlock/Lock vault
  unlockBtn?.addEventListener('click', () => {
    openVaultUnlockModal(() => {
      // Refresh after unlock
      refresh();
    });
  });

  lockBtn?.addEventListener('click', async () => {
    await lockVault();
    refresh();
  });

  const openForm = (entry = null) => {
    const isEdit = !!entry;
    Modal.open(vaultFormHTML(entry), { title: isEdit ? 'Edit Secret' : 'Add Secret', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('vault-form');
      if (entry) {
        form.name.value = entry.name;
        form.type.value = entry.type;
        // For encrypted entries, we can't pre-fill the value without decrypting
        if (!entry.encrypted || unlocked) {
          form.value.value = entry.value;
        } else {
          form.value.value = '';
          form.value.required = false;
          form.value.placeholder = '[Encrypted - leave empty to keep it, or enter a new value]';
        }
        form.metadata.value = JSON.stringify(safeJSON(entry.metadata, {}), null, 2);
        form.tags.value = safeJSON(entry.tags, []).join(', ');
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        let metadata;
        try {
          metadata = JSON.parse(form.metadata.value || '{}');
        } catch {
          return toast.error('Invalid JSON in metadata');
        }
        const data = {
          name: form.name.value.trim(),
          type: form.type.value,
          value: form.value.value,
          metadata,
          tags: form.tags.value.split(',').map(s => s.trim()).filter(Boolean),
        };
        // PATCH keeps the stored ciphertext when value is omitted; an empty
        // field on a locked encrypted entry means "keep it", not "erase it".
        if (isEdit && entry.encrypted && !unlocked && !data.value) delete data.value;
        if (!data.name) return toast.error('Name is required');
        if (data.value === '' ) return toast.error('Value is required');
        try {
          if (isEdit) {
            await api.updateVault(entry.id, data);
            toast.success('Secret updated');
          } else {
            await api.createVault(data);
            toast.success('Secret added');
          }
          Modal.open('');
          refresh();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  // View entry (decrypts when the vault is unlocked and the master password is known)
  body?.querySelectorAll('.view-vault').forEach(btn => {
    btn.addEventListener('click', () => viewEntry(+btn.dataset.id));
  });

  // Edit entry
  body?.querySelectorAll('.edit-vault').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = +btn.dataset.id;
      const entry = entries.find(v => v.id === id);
      if (entry) openForm(entry);
    });
  });

  // Delete entry
  body?.querySelectorAll('.delete-vault').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this secret? This cannot be undone.', { title: 'Delete Secret', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteVault(id);
          toast.success('Secret deleted');
          refresh();
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  async function viewEntry(id) {
    const summary = entries.find(v => v.id === id);
    if (!summary) return toast.error('Entry not found');
    try {
      // Encrypted entries need an unlocked session AND the master password in
      // the X-Master-Password header; the API client attaches it to requests.
      if (summary.encrypted) {
        const status = await api.vaultStatus();
        if (!status.unlocked) {
          toast.info('Unlock the vault to read this secret');
          openVaultUnlockModal(() => viewEntry(id));
          return;
        }
        const masterPassword = api.getMasterPassword()
          || await Modal.prompt('Enter master password to decrypt:', '', { title: 'Decrypt Secret', type: 'password' });
        if (!masterPassword) return;
        api.setMasterPassword(masterPassword);
      }

      const entry = await api.getVaultEntry(id);
      const value = entry.value ?? '[Encrypted - master password required]';
      Modal.open(`
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">${escapeHtml(entry.name)} (${escapeHtml(entry.type)})</label>
            <textarea readonly rows="10" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-slate-50 dark:bg-slate-700 text-slate-900 dark:text-white font-mono text-sm">${escapeHtml(value)}</textarea>
          </div>
          <div class="text-xs text-slate-500 dark:text-slate-400">
            ${entry.encrypted ? '<span class="text-amber-600 dark:text-amber-400">🔒 This entry is encrypted</span>' : '<span class="text-green-600 dark:text-green-400">🔓 This entry is accessible</span>'}
          </div>
          <div class="flex justify-end">
            <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium bg-primary-600 hover:bg-primary-700 text-white">Close</button>
          </div>
        </div>
      `, { title: entry.name, size: 'md' });
    } catch (err) {
      // A wrong master password would otherwise poison every later vault call.
      if (summary.encrypted) api.clearMasterPassword();
      toast.error(err.message);
    }
  }
}

function vaultFormHTML(entry) {
  const isEdit = !!entry;
  return `
    <form id="vault-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
        <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(entry?.name || '')}" placeholder="e.g., AWS Production Key">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Type *</label>
        <select name="type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="ssh" ${entry?.type === 'ssh' ? 'selected' : ''}>SSH Key</option>
          <option value="api_key" ${entry?.type === 'api_key' ? 'selected' : ''}>API Key</option>
          <option value="token" ${entry?.type === 'token' ? 'selected' : ''}>Token</option>
          <option value="cert" ${entry?.type === 'cert' ? 'selected' : ''}>Certificate</option>
          <option value="password" ${entry?.type === 'password' ? 'selected' : ''}>Password</option>
          <option value="note" ${entry?.type === 'note' ? 'selected' : ''}>Secure Note</option>
        </select>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Value *</label>
        <textarea name="value" rows="6" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm" placeholder="Paste your secret here...">${escapeHtml(entry?.value || '')}</textarea>
        <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Will be encrypted with your master password when vault is unlocked.</p>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Metadata (JSON)</label>
        <textarea name="metadata" rows="4" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm" placeholder='{"region": "us-east-1", "service": "AWS"}'>${escapeHtml(JSON.stringify(safeJSON(entry?.metadata, {}), null, 2))}</textarea>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tags (comma-separated)</label>
        <input type="text" name="tags" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(safeJSON(entry?.tags, []).join(', '))}" placeholder="production, aws, critical">
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Add Secret'}</button>
      </div>
    </form>
  `;
}