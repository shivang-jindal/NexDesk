// views/dashboards.js — Custom Dashboard Builder
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

// Grid constants
const GRID_COLS = 12;
const ROW_HEIGHT = 80;
const MARGIN = [10, 10];

export async function renderDashboards(container) {
  try {
    const [dashboards, presets, widgetTypes, widgetCategories] = await Promise.all([
      api.getDashboards(),
      api.getDashboardPresets(),
      api.getDashboardWidgetTypes(),
      api.getDashboardWidgetCategories(),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Custom Dashboards</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Build custom dashboards with drag-and-drop widgets</p>
          </div>
          <div class="flex gap-3">
            <button id="new-dashboard-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Dashboard
            </button>
          </div>
        </div>

        <!-- Dashboards Grid -->
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" id="dashboards-grid">
          ${dashboards.length ? dashboards.map(d => dashboardCard(d)).join('') : emptyState()}
        </div>

        <!-- Widget Library Modal will be injected here -->
      </div>
    `;

    bindEvents(dashboards);

  } catch (err) {
    console.error('Dashboards error:', err);
    renderViewError(container, { title: 'Failed to load dashboards', error: err, retry: () => renderDashboards(container) });
  }
}

function dashboardCard(d) {
  const widgetCount = d.widgets?.length || (d.layout?.length || 0);
  return `
    <article class="dashboard-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition flex flex-col" data-id="${d.id}">
      <div class="flex items-start justify-between mb-3">
        <h3 class="font-semibold text-slate-900 dark:text-white truncate pr-2">${d.name}</h3>
        <div class="flex gap-1">
          <button class="edit-dashboard p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${d.id}" aria-label="Edit">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button class="duplicate-dashboard p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${d.id}" aria-label="Duplicate">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
          </button>
          <button class="delete-dashboard p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-red-500" data-id="${d.id}" aria-label="Delete">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </div>
      ${d.description ? `<p class="text-sm text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${d.description}</p>` : ''}
      <div class="flex-1"></div>
      <div class="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
        <span>${d.widgets?.length || 0} widgets</span>
        <span>Grid: ${d.grid_settings?.cols || 12} cols</span>
        ${d.is_default ? '<span class="px-2 py-0.5 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 rounded text-xs">Default</span>' : ''}
      </div>
    </article>
  `;
}

function emptyState() {
  return `
    <div class="col-span-full bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
      <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
        <svg class="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z"/></svg>
      </div>
      <h3 class="text-lg font-semibold text-slate-900 dark:text-white">No dashboards yet</h3>
      <p class="text-slate-500 dark:text-slate-400 mt-1">Create your first custom dashboard</p>
      <button id="first-dashboard-btn" class="mt-4 px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium">Create Dashboard</button>
    </div>
  `;
}

function bindEvents(dashboards) {
  const grid = document.getElementById('dashboards-grid');
  const newBtn = document.getElementById('new-dashboard-btn');
  const firstBtn = document.getElementById('first-dashboard-btn');

  const openForm = (dashboard = null) => {
    const isEdit = !!dashboard;
    Modal.open(dashboardFormHTML(dashboard), { title: isEdit ? 'Edit Dashboard' : 'New Dashboard', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('dashboard-form');
      if (dashboard) {
        form.name.value = dashboard.name;
        form.description.value = dashboard.description || '';
        form.theme.value = dashboard.theme || 'system';
        form.is_default.checked = dashboard.is_default || false;
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          description: form.description.value.trim(),
          theme: form.theme.value,
          is_default: form.is_default.checked,
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) {
            await api.updateDashboard(dashboard.id, data);
            toast.success('Dashboard updated');
          } else {
            await api.createDashboard(data);
            toast.success('Dashboard created');
          }
          Modal.open('');
          renderDashboards(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  grid?.querySelectorAll('.edit-dashboard').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const dashboard = dashboards.find(d => d.id === id);
      if (dashboard) openForm(dashboard);
    });
  });

  grid?.querySelectorAll('.duplicate-dashboard').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const dashboard = dashboards.find(d => d.id === id);
      if (dashboard) {
        try {
          const newDash = await api.createDashboard({
            name: dashboard.name + ' (Copy)',
            description: dashboard.description,
            layout: dashboard.layout,
            grid_settings: dashboard.grid_settings,
            theme: dashboard.theme,
            is_default: false,
          });
          toast.success('Dashboard duplicated');
          renderDashboards(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  grid?.querySelectorAll('.delete-dashboard').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this dashboard? All widgets will be removed.', { title: 'Delete Dashboard', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteDashboard(id);
          toast.success('Dashboard deleted');
          renderDashboards(grid.parentElement);
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  // Open dashboard builder on click (excluding buttons)
  grid?.querySelectorAll('.dashboard-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const id = card.dataset.id;
      window.location.hash = `dashboard-builder?id=${id}`;
    });
  });
}

function dashboardFormHTML(dashboard) {
  const isEdit = !!dashboard;
  return `
    <form id="dashboard-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
        <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${dashboard?.name || ''}" placeholder="Dashboard name">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
        <textarea name="description" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="What's this dashboard for?">${dashboard?.description || ''}</textarea>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Theme</label>
        <select name="theme" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          <option value="system" ${dashboard?.theme === 'system' ? 'selected' : ''}>System</option>
          <option value="light" ${dashboard?.theme === 'light' ? 'selected' : ''}>Light</option>
          <option value="dark" ${dashboard?.theme === 'dark' ? 'selected' : ''}>Dark</option>
        </select>
      </div>
      <div class="flex items-center gap-3">
        <input type="checkbox" name="is_default" id="is_default" class="w-4 h-4 text-primary-600 border-slate-300 rounded focus:ring-primary-500" ${dashboard?.is_default ? 'checked' : ''}>
        <label for="is_default" class="text-sm text-slate-700 dark:text-slate-300">Set as default dashboard</label>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Dashboard'}</button>
      </div>
    </form>
  `;
}