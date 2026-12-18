// views/backups.js
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderBackups(container) {
  try {
    const [backups, schedule] = await Promise.all([
      api.getBackups(),
      api.getBackupSchedule().catch(() => ({ frequency: 'disabled', retentionDays: 30, lastRunAt: null })),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Backups</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Create snapshots and exports, then restore or download them</p>
          </div>
          <div class="flex gap-3">
            <button id="create-backup-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"/></svg>
              Create Backup
            </button>
            <button id="export-all-btn" class="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Create Full Export
            </button>
          </div>
        </div>

        <!-- Quick Actions -->
        <div class="grid gap-4 sm:grid-cols-3">
          <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <div class="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center mb-3">
              <svg class="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">SQLite Snapshot</h3>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Complete database snapshot (.db), restorable</p>
            <button class="mt-3 w-full px-3 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg" id="backup-sql">Create SQLite Snapshot</button>
          </div>
          <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <div class="w-10 h-10 rounded-lg bg-green-100 dark:bg-green-900/30 flex items-center justify-center mb-3">
              <svg class="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">JSON Export</h3>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">All data as structured JSON</p>
            <button class="mt-3 w-full px-3 py-2 text-sm bg-green-600 hover:bg-green-700 text-white rounded-lg" id="backup-json">Export JSON</button>
          </div>
          <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <div class="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-900/30 flex items-center justify-center mb-3">
              <svg class="w-5 h-5 text-purple-600 dark:text-purple-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"/></svg>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">Markdown Export</h3>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Human-readable notes & docs</p>
            <button class="mt-3 w-full px-3 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg" id="backup-md">Export Markdown</button>
          </div>
        </div>

        <!-- Backups List -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700">
            <h3 class="font-semibold text-slate-900 dark:text-white">Backup History</h3>
          </div>
          <div class="divide-y divide-slate-200 dark:divide-slate-700" id="backups-list">
            ${backups.length ? backups.map(backupRow).join('') : '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No backups yet. Create your first backup!</div>'}
          </div>
        </div>

        <!-- Auto-backup Settings -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white">Automated Backup Schedule</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Last run: ${schedule.lastRunAt ? formatDate(Math.floor(schedule.lastRunAt / 1000)) : 'Never'}</p>
          </div>
          <div class="grid gap-4 sm:grid-cols-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Frequency</label>
              <select id="backup-frequency" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <option value="disabled" ${schedule.frequency === 'disabled' ? 'selected' : ''}>Disabled</option>
                <option value="daily" ${schedule.frequency === 'daily' ? 'selected' : ''}>Daily</option>
                <option value="weekly" ${schedule.frequency === 'weekly' ? 'selected' : ''}>Weekly</option>
                <option value="monthly" ${schedule.frequency === 'monthly' ? 'selected' : ''}>Monthly</option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Retention (days)</label>
              <input type="number" id="backup-retention" min="1" max="3650" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${schedule.retentionDays}">
            </div>
            <div class="flex items-end">
              <button id="save-backup-schedule" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm">Save Schedule</button>
            </div>
            <div class="flex items-end">
              <button id="prune-backups" class="px-4 py-2 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-900 dark:text-white rounded-lg font-medium text-sm" title="Delete backups older than the retention period">Prune Old Backups</button>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents();

  } catch (err) {
    console.error('Backups error:', err);
    renderViewError(container, { title: 'Failed to load backups', error: err, retry: () => renderBackups(container) });
  }
}

function backupRow(b) {
  const file = (b.path || '').split(/[\\/]/).pop() || 'unknown';
  const type = file.endsWith('.db') ? 'SQLite' : file.endsWith('.json') ? 'JSON' : file.endsWith('.md') ? 'Markdown' : 'Backup';
  const restorable = file.endsWith('.db') || file.endsWith('.json');
  return `
    <div class="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
      <div class="flex items-center gap-4">
        <div class="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
          <svg class="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"/></svg>
        </div>
        <div>
          <p class="font-medium text-slate-900 dark:text-white">${escapeHtml(b.name)}</p>
          <p class="text-sm text-slate-500 dark:text-slate-400">${type} • ${escapeHtml(b.tables || 'all')} • ${formatSize(b.size)} • ${formatDate(b.created_at)}</p>
          <p class="text-xs text-slate-400 dark:text-slate-500 font-mono">${escapeHtml(file)}</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        ${restorable
          ? `<button class="restore-backup px-3 py-1.5 text-sm bg-amber-600 hover:bg-amber-700 text-white rounded-lg" data-id="${b.id}">Restore</button>`
          : `<button class="px-3 py-1.5 text-sm bg-slate-200 dark:bg-slate-700 text-slate-400 dark:text-slate-500 rounded-lg cursor-not-allowed" disabled title="Markdown exports are human-readable only and cannot be restored">Restore</button>`}
        <button class="download-backup px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-id="${b.id}" data-filename="${escapeHtml(file)}">Download</button>
        <button class="delete-backup px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-id="${b.id}">Delete</button>
      </div>
    </div>
  `;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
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

function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toFixed(1)} ${units[i]}`;
}

function formatDate(ts) {
  if (!ts) return 'Unknown';
  const d = new Date(ts * 1000);
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function bindEvents() {
  const rerender = () => renderBackups(document.getElementById('view-container'));

  const create = async (type, label) => {
    try {
      toast.info(`Creating ${label} backup...`);
      const record = await api.createBackup({ type });
      toast.success(`Backup created: ${record.name}`);
      rerender();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openForm = () => {
    Modal.open(backupFormHTML(), { title: 'Create Backup', size: 'md' });
    setTimeout(() => {
      const form = document.getElementById('backup-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          type: form.type.value,
          tables: form.tables.value,
        };
        try {
          const record = await api.createBackup(data);
          toast.success(`Backup created: ${record.name}`);
          Modal.open('');
          rerender();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  document.getElementById('create-backup-btn')?.addEventListener('click', openForm);
  document.getElementById('export-all-btn')?.addEventListener('click', () => create('json', 'JSON'));
  document.getElementById('backup-sql')?.addEventListener('click', () => create('sqlite', 'SQLite'));
  document.getElementById('backup-json')?.addEventListener('click', () => create('json', 'JSON'));
  document.getElementById('backup-md')?.addEventListener('click', () => create('markdown', 'Markdown'));

  document.getElementById('save-backup-schedule')?.addEventListener('click', async () => {
    const frequency = document.getElementById('backup-frequency').value;
    const retentionDays = +document.getElementById('backup-retention').value;
    try {
      await api.saveBackupSchedule({ frequency, retentionDays });
      toast.success('Backup schedule saved');
      rerender();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById('prune-backups')?.addEventListener('click', async () => {
    const retentionDays = +document.getElementById('backup-retention').value;
    const confirmed = await Modal.confirm(`Delete backup files older than ${retentionDays} days? This cannot be undone.`, { title: 'Prune Backups', variant: 'danger' });
    if (!confirmed) return;
    try {
      const result = await api.pruneBackups(retentionDays);
      toast.success(`Removed ${result.removed} backup(s)`);
      rerender();
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.querySelectorAll('.download-backup').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const blob = await api.downloadBackup(+btn.dataset.id);
        saveBlob(blob, btn.dataset.filename || 'nexdesk-backup');
        toast.success('Download started');
      } catch (err) {
        toast.error(err.message);
      } finally {
        btn.disabled = false;
      }
    });
  });

  document.querySelectorAll('.delete-backup').forEach(btn => {
    btn.addEventListener('click', async () => {
      const confirmed = await Modal.confirm('Delete this backup? The file on disk is removed as well.', { title: 'Delete Backup', variant: 'danger' });
      if (!confirmed) return;
      try {
        const result = await api.deleteBackup(+btn.dataset.id);
        toast.success(result.fileRemoved ? 'Backup and file deleted' : 'Backup record deleted (file was outside the backup folder)');
        rerender();
      } catch (err) {
        toast.error(err.message);
      }
    });
  });

  document.querySelectorAll('.restore-backup').forEach(btn => {
    btn.addEventListener('click', () => {
      Modal.open(restoreFormHTML(), { title: 'Restore Backup', size: 'md' });
      setTimeout(() => {
        const form = document.getElementById('restore-form');
        form?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const mode = form.mode.value;
          const id = +btn.dataset.id;
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          submit.textContent = 'Restoring...';
          try {
            const result = await api.restoreBackup(id, mode);
            if (result.warning) toast.info(result.warning);
            else toast.success(`Restored ${result.total} row(s) across ${Object.keys(result.tables || {}).length} table(s)`);
            Modal.open('');
            rerender();
          } catch (err) {
            toast.error(err.message);
            submit.disabled = false;
            submit.textContent = 'Restore';
          }
        });
      }, 0);
    });
  });
}

function backupFormHTML() {
  return `
    <form id="backup-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name</label>
        <input type="text" name="name" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="Auto-generated if empty">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Format</label>
        <select name="type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="sqlite">SQLite snapshot (.db) — complete database, restorable</option>
          <option value="json">JSON export (.json) — structured data, importable</option>
          <option value="markdown">Markdown export (.md) — human-readable notes &amp; docs</option>
        </select>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tables (JSON export only)</label>
        <select name="tables" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="all">All tables</option>
          <option value="projects,tasks,notes">Core data only</option>
          <option value="chat_sessions,chat_messages">Chat history only</option>
          <option value="developer_vault">Developer vault only</option>
        </select>
      </div>
      <p class="text-xs text-slate-500 dark:text-slate-400">Files are written to the server's backup folder (data/backups by default).</p>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Create Backup</button>
      </div>
    </form>
  `;
}

function restoreFormHTML() {
  return `
    <form id="restore-form" class="space-y-4">
      <p class="text-sm text-slate-600 dark:text-slate-300">Restore this backup into the current workspace. Account, session and backup records are never restored.</p>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Restore mode</label>
        <select name="mode" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="merge">Merge — keep existing rows, replace matching IDs</option>
          <option value="replace">Replace — delete workspace rows in the restored tables first</option>
        </select>
      </div>
      <p class="text-xs text-amber-600 dark:text-amber-400">Replace mode can remove workspace data that is not in this backup. Export a fresh backup first if you are unsure.</p>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-amber-600 hover:bg-amber-700">Restore</button>
      </div>
    </form>
  `;
}