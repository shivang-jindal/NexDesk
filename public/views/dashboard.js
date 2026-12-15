// views/dashboard.js
import { api } from '../api.js';

const icons = {
  projects: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/>',
  todo: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/>',
  inProgress: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/>',
  done: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>',
  notes: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z"/>',
  events: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>',
  chat: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>',
  search: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>',
  sustainability: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/>',
  vault: '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/>',
};

function svg(name, cls = 'w-4 h-4') {
  return `<svg class="${cls}" fill="none" stroke="currentColor" viewBox="0 0 24 24">${icons[name] || ''}</svg>`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function currentUserName() {
  const name = document.getElementById('user-name')?.textContent?.trim();
  return name && name !== 'Guest' ? name : 'there';
}

function statCard(label, value, icon) {
  return `
    <div class="stat-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
      <div class="flex items-center justify-between gap-2">
        <p class="text-[12px] font-medium text-slate-500 dark:text-slate-400">${label}</p>
        <span class="w-7 h-7 rounded-md bg-primary-50 dark:bg-primary-500/10 text-primary-600 dark:text-primary-400 flex items-center justify-center flex-shrink-0" aria-hidden="true">${svg(icon, 'w-4 h-4')}</span>
      </div>
      <p class="stat-value text-2xl font-semibold text-slate-900 dark:text-white mt-2">${value}</p>
    </div>
  `;
}

function actionCard(view, title, description, icon) {
  return `
    <a href="#${view}" data-view="${view}" class="action-card group bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex items-start gap-3">
      <span class="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-700/60 text-slate-500 dark:text-slate-300 flex items-center justify-center flex-shrink-0 transition-colors group-hover:bg-primary-50 dark:group-hover:bg-primary-500/10 group-hover:text-primary-600 dark:group-hover:text-primary-400" aria-hidden="true">${svg(icon, 'w-4 h-4')}</span>
      <span class="min-w-0">
        <span class="block text-[13px] font-semibold text-slate-900 dark:text-white">${title}</span>
        <span class="block text-xs leading-relaxed text-slate-500 dark:text-slate-400 mt-0.5">${description}</span>
      </span>
    </a>
  `;
}

function emptyBlock(icon, title, text, view, linkLabel) {
  return `
    <div class="empty-state">
      <div class="empty-state-icon">${svg(icon, 'w-5 h-5')}</div>
      <h3>${title}</h3>
      <p>${text}</p>
      <a href="#${view}" data-view="${view}" class="mt-4 text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">${linkLabel}</a>
    </div>
  `;
}

export async function renderDashboard(container) {
  try {
    const [stats, projects, tasks, notes, events] = await Promise.all([
      api.getDashboard(),
      api.getProjects(),
      api.getTasks({ status: 'todo', limit: 5 }),
      api.getNotes({ limit: 5 }),
      api.getEvents({ start: Date.now(), end: Date.now() + 7 * 86400000 }),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Welcome header -->
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div class="min-w-0">
            <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">Workspace overview</p>
            <h2 class="text-2xl font-semibold text-slate-900 dark:text-white mt-1">${greeting()}, ${currentUserName()}</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Here's what's moving across your workspace.</p>
          </div>
          <div class="flex gap-2 flex-shrink-0">
            <button id="quick-task" class="px-3.5 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-200 rounded-lg font-medium text-[13px] flex items-center gap-2">
              ${svg('todo', 'w-4 h-4')}
              New Task
            </button>
            <button id="quick-project" class="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-[13px] flex items-center gap-2">
              ${svg('projects', 'w-4 h-4')}
              New Project
            </button>
          </div>
        </div>

        <!-- Stats -->
        <section aria-label="Workspace statistics" class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          ${statCard('Active projects', stats.projects, 'projects')}
          ${statCard('Tasks to do', stats.tasksTodo, 'todo')}
          ${statCard('In progress', stats.tasksDoing, 'inProgress')}
          ${statCard('Completed', stats.tasksDone, 'done')}
          ${statCard('Notes', stats.notes, 'notes')}
          ${statCard('Events today', stats.eventsToday, 'events')}
        </section>

        <!-- Quick actions -->
        <section aria-label="Quick actions" class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          ${actionCard('chat', 'Ask Rhode', 'AI assistant for tasks, code and writing', 'chat')}
          ${actionCard('search', 'Search', 'Find anything across your workspace', 'search')}
          ${actionCard('sustainability', 'Sustainability', 'Track carbon and energy', 'sustainability')}
          ${actionCard('vault', 'Developer Vault', 'SSH keys, API tokens and secrets', 'vault')}
        </section>

        <!-- Recent activity -->
        <div class="grid gap-6 xl:grid-cols-2">
          <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <header class="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-700">
              <h3 class="text-[13px] font-semibold text-slate-900 dark:text-white">Recent tasks</h3>
              <a href="#tasks" data-view="tasks" class="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">View all</a>
            </header>
            <div class="divide-y divide-slate-100 dark:divide-slate-700/70">
              ${tasks.length ? tasks.map(t => `
                <div class="px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 flex items-center gap-3 transition-colors">
                  <span class="w-1.5 h-1.5 rounded-full flex-shrink-0 ${t.status === 'done' ? 'bg-emerald-500' : t.status === 'in_progress' ? 'bg-primary-500' : 'bg-amber-500'}" aria-hidden="true"></span>
                  <div class="flex-1 min-w-0">
                    <p class="text-[13px] font-medium text-slate-900 dark:text-white truncate">${t.title}</p>
                    <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${t.project_id ? 'Project #' + t.project_id : 'No project'}</p>
                  </div>
                  <span class="text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded-md ${t.priority > 7 ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400' : t.priority > 4 ? 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}">P${t.priority}</span>
                </div>
              `).join('') : emptyBlock('todo', 'No tasks yet', 'Create your first task to start tracking work.', 'tasks', 'Open tasks')}
            </div>
          </section>

          <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <header class="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-700">
              <h3 class="text-[13px] font-semibold text-slate-900 dark:text-white">Recent notes</h3>
              <a href="#notes" data-view="notes" class="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">View all</a>
            </header>
            <div class="divide-y divide-slate-100 dark:divide-slate-700/70">
              ${notes.length ? notes.map(n => `
                <div class="px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                  <p class="text-[13px] font-medium text-slate-900 dark:text-white truncate">${n.title}</p>
                  <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">${n.content.slice(0, 100)}${n.content.length > 100 ? '…' : ''}</p>
                  ${n.tags?.length ? `<div class="flex flex-wrap gap-1 mt-1.5">${n.tags.slice(0, 3).map(t => `<span class="text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-300">${t}</span>`).join('')}</div>` : ''}
                </div>
              `).join('') : emptyBlock('notes', 'No notes yet', 'Jot something down to capture an idea.', 'notes', 'Open notes')}
            </div>
          </section>
        </div>

        <!-- Upcoming events -->
        <section class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <header class="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-700">
            <h3 class="text-[13px] font-semibold text-slate-900 dark:text-white">Upcoming this week</h3>
            <a href="#calendar" data-view="calendar" class="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline">View all</a>
          </header>
          <div class="divide-y divide-slate-100 dark:divide-slate-700/70">
            ${events.length ? events.map(e => `
              <div class="px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 flex items-center gap-3 transition-colors">
                <div class="w-9 h-9 rounded-lg flex items-center justify-center text-white text-[13px] font-semibold flex-shrink-0" style="background:${e.color}" aria-hidden="true">${new Date(e.start_time).getDate()}</div>
                <div class="flex-1 min-w-0">
                  <p class="text-[13px] font-medium text-slate-900 dark:text-white truncate">${e.title}</p>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${new Date(e.start_time).toLocaleString()}${e.all_day ? ' · All day' : ''}</p>
                </div>
              </div>
            `).join('') : emptyBlock('events', 'Nothing scheduled', 'Your week is clear. Add an event when you need one.', 'calendar', 'Open calendar')}
          </div>
        </section>
      </div>
    `;

    // Bind navigation links
    container.querySelectorAll('[data-view]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        const view = el.dataset.view;
        window.location.hash = view;
      });
    });

    // Quick action buttons
    container.querySelector('#quick-project')?.addEventListener('click', () => {
      window.location.hash = 'projects';
      setTimeout(() => window.NexDesk.Modal.open('project-form'), 100);
    });
    container.querySelector('#quick-task')?.addEventListener('click', () => {
      window.location.hash = 'tasks';
      setTimeout(() => window.NexDesk.Modal.open('task-form'), 100);
    });

  } catch (err) {
    console.error('Dashboard error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load dashboard</h3>
        <p class="error-detail"></p>
        <button id="dashboard-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#dashboard-retry')?.addEventListener('click', () => renderDashboard(container));
  }
}
