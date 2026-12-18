// views/workflows.js — AI Agent Workflows (form/template-based, no graph editor)
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

export async function renderWorkflows(container) {
  try {
    const [workflows, templates, nodeTypes] = await Promise.all([
      api.getWorkflows(),
      api.getWorkflowTemplates(),
      api.getWorkflowNodeTypes(),
    ]);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Workflows</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Create workflows from templates or a short form, run them, and inspect results. Node graphs are executed by the server; there is no visual node-graph editor.</p>
          </div>
          <div class="flex gap-3">
            <button id="new-workflow-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Workflow
            </button>
            <button id="templates-btn" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-medium flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z"/></svg>
              Templates
            </button>
          </div>
        </div>

        <div class="grid gap-4 lg:grid-cols-4" id="workflows-grid">
          ${workflows.length ? workflows.map(w => workflowCard(w)).join('') : emptyState()}
        </div>
      </div>
    `;

    bindEvents(workflows, templates, nodeTypes);

  } catch (err) {
    console.error('Workflows error:', err);
    renderViewError(container, { title: 'Failed to load workflows', error: err, retry: () => renderWorkflows(container) });
  }
}

function workflowCard(w) {
  return `
    <article class="workflow-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition flex flex-col" data-id="${escapeHtml(w.id)}">
      <div class="flex items-start justify-between mb-3">
        <h3 class="font-semibold text-slate-900 dark:text-white truncate pr-2">${escapeHtml(w.name)}</h3>
        <div class="flex gap-1">
          <button class="edit-workflow p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${escapeHtml(w.id)}" aria-label="Edit">
            <svg class="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button class="run-workflow p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-primary-600" data-id="${escapeHtml(w.id)}" aria-label="Run">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
          </button>
          <button class="delete-workflow p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-red-500" data-id="${escapeHtml(w.id)}" aria-label="Delete">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </div>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">${w.description ? escapeHtml(w.description) : '<span class="text-slate-400 dark:text-slate-500">No description</span>'}</p>
      <div class="flex-1"></div>
      <div class="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
        <span>${(w.nodes?.length || 0)} nodes</span>
        <span>${(w.edges?.length || 0)} connections</span>
        <span>v${escapeHtml(w.version)}</span>
        <span>Updated ${formatDate(w.updated_at)}</span>
      </div>
    </article>
  `;
}

function emptyState() {
  return `
    <div class="col-span-full bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-12 text-center">
      <div class="w-16 h-16 mx-auto mb-4 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
        <svg class="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v2m-6 0a2 2 0 00-2 2h2a2 2 0 002-2V5a2 2 0 012-2h2a2 2 0 012 2v2"/></svg>
      </div>
      <h3 class="text-lg font-semibold text-slate-900 dark:text-white">No workflows yet</h3>
      <p class="text-slate-500 dark:text-slate-400 mt-1">Create your first AI agent workflow</p>
      <button id="first-workflow-btn" class="mt-4 px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium">Create Workflow</button>
    </div>
  `;
}

function formatDate(ts) {
  if (!ts) return 'Never';
  const d = new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff/3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff/86400000)}d ago`;
  return d.toLocaleDateString();
}

function bindEvents(workflows, templates, nodeTypes = []) {
  const grid = document.getElementById('workflows-grid');
  const newBtn = document.getElementById('new-workflow-btn');
  const firstBtn = document.getElementById('first-workflow-btn');
  const templatesBtn = document.getElementById('templates-btn');

  const openForm = (workflow = null) => {
    const isEdit = !!workflow;
    Modal.open(workflowFormHTML(workflow), { title: isEdit ? 'Edit Workflow' : 'New Workflow', size: 'xl' });
    setTimeout(() => {
      const form = document.getElementById('workflow-form');
      if (workflow) {
        form.name.value = workflow.name;
        form.description.value = workflow.description || '';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          name: form.name.value.trim(),
          description: form.description.value.trim(),
          // The form only edits name/description; keep the graph intact.
          nodes: isEdit ? workflow.nodes : [],
          edges: isEdit ? workflow.edges : [],
        };
        if (!data.name) return toast.error('Name is required');
        try {
          if (isEdit) {
            await api.updateWorkflow(workflow.id, data);
            toast.success('Workflow updated');
          } else {
            await api.createWorkflow(data);
            toast.success('Workflow created');
          }
          Modal.open('');
          renderWorkflows(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  templatesBtn?.addEventListener('click', () => {
    if (!templates.length) return toast.info('No workflow templates are available');
    Modal.open(templatesModalHTML(templates, nodeTypes), { title: 'Workflow Templates', size: 'lg' });
    document.querySelectorAll('.template-card').forEach(card => {
      card.addEventListener('click', async () => {
        const template = templates.find(t => t.id === card.dataset.template);
        if (!template) return;
        card.disabled = true;
        try {
          await api.createWorkflow({
            name: template.name,
            description: template.description,
            nodes: template.nodes,
            edges: template.edges,
          });
          toast.success(`Workflow created from "${template.name}"`);
          Modal.open('');
          renderWorkflows(document.getElementById('view-container'));
        } catch (err) {
          card.disabled = false;
          toast.error(err.message);
        }
      });
    });
  });

  grid?.querySelectorAll('.edit-workflow').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const workflow = workflows.find(w => w.id === id);
      if (workflow) openForm(workflow);
    });
  });

  grid?.querySelectorAll('.run-workflow').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      btn.disabled = true;
      btn.innerHTML = '<svg class="w-4 h-4 animate-spin" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>';
      try {
        const input = await Modal.prompt('Workflow input (JSON):', '{}', { title: 'Run Workflow', type: 'textarea' });
        if (input === null) return;
        let parsed = {};
        try { parsed = JSON.parse(input); } catch { return toast.error('Invalid JSON'); }
        const { result } = await api.executeWorkflow(id, parsed);
        toast.success('Workflow completed');
        // Show result
        Modal.open(`<pre class="p-4 bg-slate-100 dark:bg-slate-700 rounded text-sm font-mono max-h-96 overflow-auto whitespace-pre-wrap">${escapeHtml(JSON.stringify(result, null, 2))}</pre>`, { title: 'Workflow Result', size: 'lg' });
      } catch (err) {
        toast.error(err.message);
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';
      }
    });
  });

  grid?.querySelectorAll('.delete-workflow').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this workflow?', { title: 'Delete Workflow', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteWorkflow(id);
          toast.success('Workflow deleted');
          renderWorkflows(grid.parentElement);
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });
}

function workflowFormHTML(workflow) {
  const isEdit = !!workflow;
  return `
    <form id="workflow-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Name *</label>
        <input type="text" name="name" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escapeHtml(workflow?.name || '')}" placeholder="Workflow name">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
        <textarea name="description" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="What does this workflow do?">${escapeHtml(workflow?.description || '')}</textarea>
      </div>
      <p class="text-xs text-slate-500 dark:text-slate-400">This form edits the name and description only. Node graphs are created from templates; there is no drag-and-drop node editor.</p>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Workflow'}</button>
      </div>
    </form>
  `;
}

function templatesModalHTML(templates, nodeTypes = []) {
  const supported = nodeTypes.filter(node => node.supported).length;
  return `
    <div class="space-y-4">
      <p class="text-slate-600 dark:text-slate-400">Choose a template to start with:</p>
      <div class="grid gap-4 sm:grid-cols-2">
        ${templates.map(t => `
          <button class="template-card p-4 border border-slate-200 dark:border-slate-600 rounded-xl hover:border-primary-300 dark:hover:border-primary-700 text-left" data-template="${escapeHtml(t.id)}">
            <h4 class="font-semibold text-slate-900 dark:text-white">${escapeHtml(t.name)}</h4>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">${escapeHtml(t.description)}</p>
            <p class="text-xs text-slate-400 mt-2">${t.nodes.length} nodes • ${t.edges.length} connections</p>
          </button>
        `).join('')}
      </div>
      <p class="text-xs text-slate-500 dark:text-slate-400">${supported} of ${nodeTypes.length} node types have real executors; a workflow containing an unsupported node fails with a clear error instead of pretending to run.</p>
      <div class="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-700">
        <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
      </div>
    </div>
  `;
}