// views/tasks.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

const columnMeta = {
  todo: { title: 'To Do', dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' },
  in_progress: { title: 'In Progress', dot: 'bg-primary-500', pill: 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-400' },
  done: { title: 'Done', dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' },
};

export async function renderTasks(container) {
  try {
    const [tasks, projects] = await Promise.all([
      api.getTasks({ limit: 100 }),
      api.getProjects(),
    ]);

    const projectMap = Object.fromEntries(projects.map(p => [p.id, p]));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h2 class="text-2xl font-semibold text-slate-900 dark:text-white">Tasks</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Track your work across all projects</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <select id="task-filter-status" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-[13px] focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="all">All Statuses</option>
              <option value="todo">To Do</option>
              <option value="in_progress">In Progress</option>
              <option value="done">Done</option>
            </select>
            <select id="task-filter-project" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-[13px] focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="">All Projects</option>
              ${projects.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
            <button id="new-task-btn" class="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-[13px] flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Task
            </button>
          </div>
        </div>

        <!-- Kanban Board -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-start" id="kanban-board">
          ${['todo', 'in_progress', 'done'].map(status => kanbanColumn(status, tasks.filter(t => t.status === status), projectMap)).join('')}
        </div>
      </div>
    `;

    bindEvents(tasks, projects);

  } catch (err) {
    console.error('Tasks error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load tasks</h3>
        <p class="error-detail"></p>
        <button id="tasks-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#tasks-retry')?.addEventListener('click', () => renderTasks(container));
  }
}

function kanbanColumn(status, tasks, projectMap) {
  const meta = columnMeta[status];
  return `
    <div class="kanban-column bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex flex-col" data-status="${status}">
      <div class="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
        <h3 class="text-[13px] font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <span class="w-1.5 h-1.5 rounded-full ${meta.dot}" aria-hidden="true"></span>
          ${meta.title}
          <span class="${meta.pill} text-[11px] px-1.5 py-0.5 rounded-full font-medium tabular-nums">${tasks.length}</span>
        </h3>
      </div>
      <div class="flex-1 overflow-y-auto p-2.5 space-y-2.5 min-h-[260px] max-h-[560px]" id="tasks-${status}">
        ${tasks.map(t => taskCard(t, projectMap)).join('') || `
          <div class="empty-state py-10">
            <div class="empty-state-icon">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"/></svg>
            </div>
            <p>No tasks in this column</p>
          </div>
        `}
      </div>
      <div class="p-2.5 border-t border-slate-200 dark:border-slate-700">
        <button class="add-task-column w-full py-1.5 text-[12px] text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-md font-medium flex items-center justify-center gap-1.5 transition-colors" data-status="${status}">
          <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
          Add task
        </button>
      </div>
    </div>
  `;
}

function taskCard(t, projectMap) {
  const proj = projectMap[t.project_id];
  const priorityColors = { 10: 'bg-red-500', 9: 'bg-red-500', 8: 'bg-orange-500', 7: 'bg-orange-500', 6: 'bg-amber-500', 5: 'bg-amber-500', 4: 'bg-lime-500', 3: 'bg-lime-500', 2: 'bg-green-500', 1: 'bg-green-500', 0: 'bg-slate-400' };
  return `
    <article class="task-card bg-slate-50/70 dark:bg-slate-700/40 rounded-lg border border-slate-200 dark:border-slate-600 p-3 hover:border-primary-300 dark:hover:border-primary-700 hover:shadow-sm transition cursor-pointer" data-id="${t.id}" draggable="true">
      <div class="flex items-start gap-2">
        <div class="w-1.5 h-1.5 rounded-full mt-1.5 flex-shrink-0 ${priorityColors[t.priority] || 'bg-slate-400'}" title="Priority ${t.priority}" aria-hidden="true"></div>
        <div class="flex-1 min-w-0">
          <p class="text-[13px] font-medium text-slate-900 dark:text-white leading-snug">${t.title}</p>
          ${t.description ? `<p class="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">${t.description}</p>` : ''}
          <div class="flex flex-wrap items-center gap-1.5 mt-2">
            ${proj ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${proj.name}</span>` : ''}
            ${t.due_date ? `<span class="text-[10px] px-1.5 py-0.5 rounded ${new Date(t.due_date) < new Date() ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400' : 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-400'}">${formatDate(t.due_date)}</span>` : ''}
            ${t.tags?.length ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">${t.tags[0]}${t.tags.length > 1 ? ` +${t.tags.length - 1}` : ''}</span>` : ''}
          </div>
        </div>
      </div>
    </article>
  `;
}

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString();
}

function bindEvents(tasks, projects) {
  const newBtn = document.getElementById('new-task-btn');
  const statusFilter = document.getElementById('task-filter-status');
  const projectFilter = document.getElementById('task-filter-project');

  const openForm = (task = null, defaultStatus = 'todo') => {
    const isEdit = !!task;
    Modal.open(taskFormHTML(task, projects, defaultStatus), { title: isEdit ? 'Edit Task' : 'New Task', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('task-form');
      if (task) {
        form.title.value = task.title;
        form.description.value = task.description || '';
        form.project_id.value = task.project_id || '';
        form.status.value = task.status;
        form.priority.value = task.priority;
        form.due_date.value = task.due_date ? new Date(task.due_date).toISOString().split('T')[0] : '';
        form.tags.value = task.tags?.join(', ') || '';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          title: form.title.value.trim(),
          description: form.description.value.trim(),
          project_id: form.project_id.value ? +form.project_id.value : null,
          status: form.status.value,
          priority: +form.priority.value,
          due_date: form.due_date.value ? new Date(form.due_date.value).getTime() : null,
          tags: form.tags.value.split(',').map(s => s.trim()).filter(Boolean),
        };
        if (!data.title) return toast.error('Title is required');
        try {
          if (isEdit) {
            await api.updateTask(task.id, data);
            toast.success('Task updated');
          } else {
            await api.createTask(data);
            toast.success('Task created');
          }
          Modal.open('');
          renderTasks(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  document.querySelectorAll('.add-task-column').forEach(btn => {
    btn.addEventListener('click', () => openForm(null, btn.dataset.status));
  });

  // Click to edit
  document.querySelectorAll('.task-card').forEach(card => {
    card.addEventListener('click', async () => {
      const id = +card.dataset.id;
      const task = tasks.find(t => t.id === id);
      if (task) openForm(task);
    });
  });

  // Filters
  const applyFilters = () => {
    const status = statusFilter.value;
    const projectId = projectFilter.value ? +projectFilter.value : null;
    // For simplicity, just reload with filters
    // In a full implementation, we'd filter client-side or re-fetch
  };
  statusFilter?.addEventListener('change', applyFilters);
  projectFilter?.addEventListener('change', applyFilters);

  // Drag and drop (basic)
  document.querySelectorAll('.kanban-column').forEach(col => {
    col.addEventListener('dragover', e => e.preventDefault());
    col.addEventListener('drop', async e => {
      e.preventDefault();
      const taskId = +e.dataTransfer.getData('task-id');
      const newStatus = col.dataset.status;
      const task = tasks.find(t => t.id === taskId);
      if (task && task.status !== newStatus) {
        try {
          await api.updateTask(taskId, { status: newStatus });
          toast.success('Task moved');
          renderTasks(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });
  document.querySelectorAll('.task-card').forEach(card => {
    card.addEventListener('dragstart', e => {
      e.dataTransfer.setData('task-id', card.dataset.id);
      card.classList.add('opacity-50');
    });
    card.addEventListener('dragend', () => card.classList.remove('opacity-50'));
  });
}

function taskFormHTML(task, projects, defaultStatus) {
  const isEdit = !!task;
  return `
    <form id="task-form" class="space-y-4">
      <div>
        <label class="${labelClass}">Title *</label>
        <input type="text" name="title" required class="${fieldClass}" value="${task?.title || ''}" placeholder="Task title">
      </div>
      <div>
        <label class="${labelClass}">Description</label>
        <textarea name="description" rows="3" class="${fieldClass}" placeholder="Details...">${task?.description || ''}</textarea>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="${labelClass}">Project</label>
          <select name="project_id" class="${fieldClass}">
            <option value="">None</option>
            ${projects.map(p => `<option value="${p.id}" ${task?.project_id === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="${labelClass}">Status</label>
          <select name="status" class="${fieldClass}">
            <option value="todo" ${task?.status === 'todo' || (!task && defaultStatus === 'todo') ? 'selected' : ''}>To Do</option>
            <option value="in_progress" ${task?.status === 'in_progress' || (!task && defaultStatus === 'in_progress') ? 'selected' : ''}>In Progress</option>
            <option value="done" ${task?.status === 'done' ? 'selected' : ''}>Done</option>
          </select>
        </div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="${labelClass}">Priority (0-10)</label>
          <input type="number" name="priority" min="0" max="10" class="${fieldClass}" value="${task?.priority ?? 0}">
        </div>
        <div>
          <label class="${labelClass}">Due Date</label>
          <input type="date" name="due_date" class="${fieldClass}" value="${task?.due_date ? new Date(task.due_date).toISOString().split('T')[0] : ''}">
        </div>
      </div>
      <div>
        <label class="${labelClass}">Tags (comma-separated)</label>
        <input type="text" name="tags" class="${fieldClass}" value="${task?.tags?.join(', ') || ''}" placeholder="work, urgent, frontend">
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Task'}</button>
      </div>
    </form>
  `;
}
