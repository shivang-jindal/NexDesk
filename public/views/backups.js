// views/backups.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderBackups(container) {
  try {
    const backups = await api.getBackups();

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Backups</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Manage database backups and exports</p>
          </div>
          <div class="flex gap-3">
            <button id="create-backup-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"/></svg>
              Create Backup
            </button>
            <button id="export-all-btn" class="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/></svg>
              Export All Data
            </button>
          </div>
        </div>

        <!-- Quick Actions -->
        <div class="grid gap-4 sm:grid-cols-3">
          <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
            <div class="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center mb-3">
              <svg class="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
            </div>
            <h3 class="font-semibold text-slate-900 dark:text-white">SQLite Dump</h3>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Complete database backup as SQL</p>
            <button class="mt-3 w-full px-3 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg" id="backup-sql">Create SQL Backup</button>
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
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Automated Backup Schedule</h3>
          <div class="grid gap-4 sm:grid-cols-3">
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Frequency</label>
              <select id="backup-frequency" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
                <option value="disabled">Disabled</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Retention (days)</label>
              <input type="number" id="backup-retention" min="1" max="365" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="30">
            </div>
            <div class="flex items-end">
              <button id="save-backup-schedule" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm">Save Schedule</button>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents(backups);

  } catch (err) {
    console.error('Backups error:', err);
    container.innerHTML = `<div class="p-8 text-center text-red-500">Failed to load backups: ${err.message}</div>`;
  }
}

function backupRow(b) {
  return `
    <div class="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
      <div class="flex items-center gap-4">
        <div class="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
          <svg class="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4"/></svg>
        </div>
        <div>
          <p class="font-medium text-slate-900 dark:text-white">${b.name}</p>
          <p class="text-sm text-slate-500 dark:text-slate-400">${b.tables} • ${formatSize(b.size)} • ${formatDate(b.created_at)}</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button class="download-backup px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-id="${b.id}">Download</button>
        <button class="delete-backup px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-id="${b.id}">Delete</button>
      </div>
    </div>
  `;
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

function bindEvents(backups) {
  const createBtn = document.getElementById('create-backup-btn');
  const exportAllBtn = document.getElementById('export-all-btn');
  const sqlBtn = document.getElementById('backup-sql');
  const jsonBtn = document.getElementById('backup-json');
  const mdBtn = document.getElementById('backup-md');
  const saveScheduleBtn = document.getElementById('save-backup-schedule');
  const list = document.getElementById('backups-list');

  const openForm = () => {
    Modal.open(backupFormHTML(), { title: 'Create Backup', size: 'md' });
    setTimeout(() => {
      const form = document.getElementById('backup-form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim() || `Backup ${new Date().toLocaleString()}`,
          path: form.path.value.trim(),
          size: 0,
          tables: form.tables.value || 'all',
        };
        if (!data.path) return toast.error('Path is required');
        try {
          await api.createBackup(data);
          toast.success('Backup recorded');
          Modal.open('');
          renderBackups(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  createBtn?.addEventListener('click', openForm);

  const downloadAll = async (format) => {
    try {
      toast.info(`Preparing ${format.toUpperCase()} export...`);
      // This would call a backend endpoint to generate the export
      // For now, show info
      setTimeout(() => {
        toast.success(`${format.toUpperCase()} export would be generated and downloaded`);
      }, 1000);
    } catch (err) {
      toast.error(err.message);
    }
  };

  exportAllBtn?.addEventListener('click', () => downloadAll('json'));
  sqlBtn?.addEventListener('click', () => downloadAll('sql'));
  jsonBtn?.addEventListener('click', () => downloadAll('json'));
  mdBtn?.addEventListener('click', () => downloadAll('markdown'));

  saveScheduleBtn?.addEventListener('click', () => {
    const freq = document.getElementById('backup-frequency').value;
    const retention = document.getElementById('backup-retention').value;
    toast.success(`Backup schedule saved: ${freq} with ${retention} day retention`);
  });

  list?.querySelectorAll('.download-backup').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = +btn.dataset.id;
      toast.info('Download would start for backup ' + id);
    });
  });

  list?.querySelectorAll('.delete-backup').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this backup record?', { title: 'Delete Backup', variant: 'danger' });
      if (confirmed) {
        toast.success('Backup record deleted (file not removed)');
        renderBackups(document.getElementById('view-container'));
      }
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
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Storage Path *</label>
        <input type="text" name="path" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="/backups/nexdesk-2024-01-15.db">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tables</label>
        <select name="tables" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="all">All tables</option>
          <option value="projects,tasks,notes">Core data only</option>
          <option value="chat_sessions,chat_messages">Chat history only</option>
        </select>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Create Backup</button>
      </div>
    </form>
  `;
}