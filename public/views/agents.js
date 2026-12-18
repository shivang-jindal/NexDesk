// views/agents.js — AI Agent Management View
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderAgents(container) {
  try {
    const [agents, types] = await Promise.all([
      api.getAgents(),
      api.getAgentTypes(),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">AI Agents</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Create and manage autonomous AI agents</p>
          </div>
          <button id="new-agent-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
            New Agent
          </button>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" id="agents-grid">
          ${agents.length ? agents.map(a => agentCard(a)).join('') : emptyState()}
        </div>

        <!-- Agent Types Reference -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Built-in Agent Types</h3>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            ${Object.entries(types).map(([key, type]) => agentTypeCard(key, type)).join('')}
          </div>
        </div>
      </div>
    `;

    bindEvents(agents, types);

  } catch (err) {
    console.error('Agents error:', err);
    renderViewError(container, { title: 'Failed to load agents', error: err, retry: () => renderAgents(container) });
  }
}

function agentCard(a) {
  const statusColors = {
    idle: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
    planning: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    executing: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    waiting: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    completed: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    failed: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  };

  const typeConfig = {
    researcher: { icon: 'search', color: 'blue' },
    planner: { icon: 'list', color: 'purple' },
    executor: { icon: 'play', color: 'green' },
    analyst: { icon: 'bar-chart', color: 'amber' },
    coder: { icon: 'code', color: 'orange' },
    custom: { icon: 'cog', color: 'slate' },
  };

  const config = typeConfig[a.type] || typeConfig.custom;
  const statusColor = statusColors[a.status] || statusColors.idle;

  return `
    <article class="agent-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition flex flex-col" data-id="${a.id}">
      <div class="flex items-start justify-between mb-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-${config.color}-100 dark:bg-${config.color}-900/30 flex items-center justify-center text-${config.color}-600 dark:text-${config.color}-400">
            ${agentIcon(config.icon)}
          </div>
          <div>
            <h3 class="font-semibold text-slate-900 dark:text-white truncate pr-2">${a.name}</h3>
            <span class="text-xs px-2 py-0.5 rounded ${statusColors[a.status] || statusColors.idle}">${a.status}</span>
          </div>
        </div>
        <span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-400">${a.type}</span>
      </div>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${a.description || 'No description'}</p>
      <div class="flex-1"></div>
      <div class="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-700">
        <span class="text-xs text-slate-500 dark:text-slate-400">${a.tools ? JSON.parse(a.tools).length : 0} tools</span>
        <div class="flex items-center gap-1">
          <button class="run-agent p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-green-600" data-id="${a.id}" aria-label="Run agent" title="Run">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </button>
          <button class="edit-agent p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${a.id}" aria-label="Edit">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button class="delete-agent p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-red-500" data-id="${a.id}" aria-label="Delete">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </div>
    </article>
  `;
}

function agentIcon(name) {
  const icons = {
    search: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>',
    list: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>',
    play: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    'bar-chart': '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>',
    code: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/></svg>',
    cog: '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>',
  };

  const typeLabels = {
    researcher: 'Researcher',
    planner: 'Planner',
    executor: 'Executor',
    analyst: 'Analyst',
    coder: 'Coder',
    custom: 'Custom',
  };

  return `
    <div class="agent-type-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition">
      <div class="flex items-center gap-3 mb-3">
        <div class="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
          ${agentIcon('cog')}
        </div>
        <div>
          <h4 class="font-semibold text-slate-900 dark:text-white">${typeLabels[key] || key}</h4>
        </div>
      </div>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-3">${type.description}</p>
      <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Tools: ${type.tools?.length || 0}</span>
      </div>
    </div>
  `;
}

function emptyState() {
  return `
    <div class="col-span-full bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
      <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
        <svg class="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>
      </div>
      <h3 class="text-lg font-semibold text-slate-900 dark:text-white">No agents yet</h3>
      <p class="text-slate-500 dark:text-slate-400 mt-1">Create your first AI agent</p>
      <button id="first-agent-btn" class="mt-4 px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium">Create Agent</button>
    </div>
  `;
}

function bindEvents(agents, types) {
  const grid = document.getElementById('agents-grid');
  const newBtn = document.getElementById('new-agent-btn');
  const firstBtn = document.getElementById('first-agent-btn');

  const openForm = (agent = null) => {
    const isEdit = !!agent;
    Modal.open(agentFormHTML(agent, types), { title: isEdit ? 'Edit Agent' : 'New Agent', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('agent-form');
      if (agent) {
        form.name.value = agent.name;
        form.type.value = agent.type;
        form.description.value = agent.description || '';
        form.system_prompt.value = agent.system_prompt || '';
        form.tools.value = agent.tools;
        form.config.value = agent.config;
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          type: form.type.value,
          description: form.description.value.trim(),
          system_prompt: form.system_prompt.value.trim(),
          tools: form.tools.value ? JSON.parse(form.tools.value) : [],
          config: form.config.value ? JSON.parse(form.config.value) : {},
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) {
            await api.updateAgent(agent.id, data);
            toast.success('Agent updated');
          } else {
            await api.createAgent(data);
            toast.success('Agent created');
          }
          Modal.open('');
          renderAgents(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  // Run agent
  document.querySelectorAll('.run-agent').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const goal = await Modal.prompt('Enter the goal for this agent:', '', { title: 'Run Agent' });
      if (!goal) return;
      
      btn.disabled = true;
      btn.innerHTML = '<svg class="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>';
      
      try {
        const result = await api.runAgent(id, goal);
        toast.success('Agent completed');
        const run = result.steps ? `Completed ${result.steps.length} steps` : 'Completed';
        Modal.open(`
          <div class="space-y-4">
            <h3 class="font-semibold">Run Result</h3>
            <pre class="p-4 bg-slate-100 dark:bg-slate-700 rounded text-sm font-mono max-h-96 overflow-auto">${JSON.stringify(result, null, 2)}</pre>
          </div>
        `, { title: 'Agent Run Result', size: 'lg' });
      } catch (err) {
        toast.error(err.message);
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
      }
    });
  });

  // View runs
  document.querySelectorAll('.view-runs').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      try {
        const runs = await api.getAgentRuns(id);
        Modal.open(runsListHTML(runs), { title: 'Agent Runs', size: 'lg' });
      } catch (err) {
        toast.error(err.message);
      }
    });
  });

  // Delete agent
  document.querySelectorAll('.delete-agent').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this agent?', { title: 'Delete Agent', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteAgent(id);
          toast.success('Agent deleted');
          renderAgents(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });
}

function agentFormHTML(agent, types) {
  const isEdit = !!agent;
  return `
    <form id="agent-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
        <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${agent?.name || ''}" placeholder="Agent name">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Type *</label>
        <select name="type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          ${Object.entries(types).map(([key, type]) => `<option value="${key}" ${agent?.type === key ? 'selected' : ''}>${type.name}</option>`).join('')}
        </select>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
        <textarea name="description" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="What does this agent do?">${agent?.description || ''}</textarea>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">System Prompt</label>
        <textarea name="system_prompt" rows="4" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm" placeholder="Custom instructions for the agent...">${agent?.system_prompt || ''}</textarea>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tools (JSON array)</label>
        <textarea name="tools" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm" placeholder='["tool1", "tool2"]'>${agent?.tools || '[]'}</textarea>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Config (JSON)</label>
        <textarea name="config" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none font-mono text-sm" placeholder='{}'>${agent?.config || '{}'}</textarea>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Agent'}</button>
      </div>
    </form>
  `;
}

function runsListHTML(runs) {
  if (!runs.length) return '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No runs yet</div>';
  return `
    <div class="space-y-3 max-h-96 overflow-y-auto">
      ${runs.map(r => `
        <div class="p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
          <div class="flex items-center justify-between mb-2">
            <span class="font-medium text-slate-900 dark:text-white truncate">${r.goal}</span>
            <span class="text-xs px-2 py-0.5 rounded ${r.status === 'completed' ? 'bg-green-100 text-green-700' : r.status === 'failed' ? 'bg-red-100 text-red-700' : r.status === 'executing' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700'}">${r.status}</span>
          </div>
          <p class="text-sm text-slate-500 dark:text-slate-400">${new Date(r.started_at).toLocaleString()}</p>
          ${r.completed_at ? `<p class="text-xs text-slate-400 mt-1">Completed: ${new Date(r.completed_at).toLocaleString()}</p>` : ''}
          ${r.error ? `<p class="text-xs text-red-500 mt-1">Error: ${r.error}</p>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}