// views/projects.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const projectIcon = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>';

const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

export async function renderProjects(container) {
  try {
    const projects = await api.getProjects();

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 class="text-2xl font-semibold text-slate-900 dark:text-white">Projects</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage your projects and track progress</p>
          </div>
          <button id="new-project-btn" class="self-start sm:self-auto px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-[13px] flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
            New Project
          </button>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" id="projects-grid">
          ${projects.map(p => projectCard(p)).join('')}
          ${projects.length === 0 ? emptyState() : ''}
        </div>
      </div>
    `;

    bindEvents();

  } catch (err) {
    console.error('Projects error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load projects</h3>
        <p class="error-detail"></p>
        <button id="projects-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#projects-retry')?.addEventListener('click', () => renderProjects(container));
  }
}

function projectCard(p) {
  const total = (p.taskCounts || []).reduce((a, b) => a + b.c, 0);
  const done = (p.taskCounts || []).find(t => t.status === 'done')?.c || 0;
  const progress = total ? Math.round((done / total) * 100) : 0;
  const isActive = p.status !== 'archived';
  return `
    <article class="project-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 flex flex-col" data-id="${p.id}">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div class="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0" style="background:${p.color}1a;color:${p.color}">
          ${projectIcon}
        </div>
        <span class="text-[11px] font-medium px-2 py-0.5 rounded-full ${isActive ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}">${p.status}</span>
      </div>
      <h3 class="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">${p.name}</h3>
      <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">${p.description || 'No description'}</p>
      <div class="flex-1"></div>
      <div class="space-y-2 mt-4">
        <div class="flex items-center justify-between text-[12px]">
          <span class="text-slate-500 dark:text-slate-400">Progress</span>
          <span class="font-medium text-slate-900 dark:text-white tabular-nums">${done}/${total}</span>
        </div>
        <div class="h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
          <div class="h-full rounded-full transition-all" style="width:${progress}%;background:${p.color}"></div>
        </div>
        <div class="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-100 dark:border-slate-700">
          <span>Updated ${formatDate(p.updated_at)}</span>
          <div class="flex gap-0.5 -mr-1">
            <button class="edit-project p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${p.id}" aria-label="Edit">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
            </button>
            <button class="delete-project p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" data-id="${p.id}" aria-label="Delete">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            </button>
          </div>
        </div>
      </div>
    </article>
  `;
}

function emptyState() {
  return `
    <div class="col-span-full bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
      <div class="empty-state">
        <div class="empty-state-icon">${projectIcon}</div>
        <h3>No projects yet</h3>
        <p>Create your first project to start organizing work.</p>
        <button id="first-project-btn" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Create Project</button>
      </div>
    </div>
  `;
}

function formatDate(ts) {
  if (!ts) return 'Never';
  const d = new Date(ts * 1000);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff/3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff/86400000)}d ago`;
  return d.toLocaleDateString();
}

function bindEvents() {
  const grid = document.getElementById('projects-grid');
  const newBtn = document.getElementById('new-project-btn');
  const firstBtn = document.getElementById('first-project-btn');

  const openForm = (project = null) => {
    const isEdit = !!project;
    const title = isEdit ? 'Edit Project' : 'New Project';
    Modal.open(projectFormHTML(project), { title, size: 'md', onClose: () => {} });
    setTimeout(() => {
      const form = document.getElementById('project-form');
      if (project) {
        form.name.value = project.name;
        form.description.value = project.description || '';
        form.color.value = project.color;
        form.icon.value = project.icon;
        form.status.value = project.status;
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          description: form.description.value.trim(),
          color: form.color.value,
          icon: form.icon.value,
          status: form.status.value,
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) {
            await api.updateProject(project.id, data);
            toast.success('Project updated');
          } else {
            await api.createProject(data);
            toast.success('Project created');
          }
          Modal.open(''); // close
          renderProjects(grid.parentElement);
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  grid?.querySelectorAll('.edit-project').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const project = (await api.getProjects()).find(p => p.id === id);
      if (project) openForm(project);
    });
  });

  grid?.querySelectorAll('.delete-project').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this project? Tasks will be unassigned.', { title: 'Delete Project', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteProject(id);
          toast.success('Project deleted');
          renderProjects(grid.parentElement);
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });
}

function projectFormHTML(p = null) {
  const isEdit = !!p;
  return `
    <form id="project-form" class="space-y-4">
      <div>
        <label class="${labelClass}">Name *</label>
        <input type="text" name="name" required class="${fieldClass}" value="${p?.name || ''}" placeholder="Project name">
      </div>
      <div>
        <label class="${labelClass}">Description</label>
        <textarea name="description" rows="3" class="${fieldClass}" placeholder="What's this project about?">${p?.description || ''}</textarea>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="${labelClass}">Color</label>
          <input type="color" name="color" class="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer" value="${p?.color || '#3b82f6'}">
        </div>
        <div>
          <label class="${labelClass}">Icon</label>
          <select name="icon" class="${fieldClass}">
            <option value="folder" ${p?.icon === 'folder' ? 'selected' : ''}>Folder</option>
            <option value="code" ${p?.icon === 'code' ? 'selected' : ''}>Code</option>
            <option value="book" ${p?.icon === 'book' ? 'selected' : ''}>Book</option>
            <option value="leaf" ${p?.icon === 'leaf' ? 'selected' : ''}>Leaf</option>
            <option value="database" ${p?.icon === 'database' ? 'selected' : ''}>Database</option>
            <option value="design" ${p?.icon === 'design' ? 'selected' : ''}>Design</option>
            <option value="rocket" ${p?.icon === 'rocket' ? 'selected' : ''}>Rocket</option>
          </select>
        </div>
      </div>
      <div>
        <label class="${labelClass}">Status</label>
        <select name="status" class="${fieldClass}">
          <option value="active" ${p?.status === 'active' ? 'selected' : ''}>Active</option>
          <option value="archived" ${p?.status === 'archived' ? 'selected' : ''}>Archived</option>
        </select>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Project'}</button>
      </div>
    </form>
  `;
}
