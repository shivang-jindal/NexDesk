// views/notes.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

const noteIcon = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z"/></svg>';

const labelClass = 'block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5';
const fieldClass = 'w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none';

export async function renderNotes(container) {
  try {
    const [notes, projects] = await Promise.all([
      api.getNotes({ limit: 100 }),
      api.getProjects(),
    ]);

    const projectMap = Object.fromEntries(projects.map(p => [p.id, p]));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 class="text-2xl font-semibold text-slate-900 dark:text-white">Notes</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Capture ideas, meeting notes, and research</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <select id="note-filter-project" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-[13px] focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="">All Projects</option>
              ${projects.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
            </select>
            <button id="new-note-btn" class="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-[13px] flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Note
            </button>
          </div>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" id="notes-grid">
          ${notes.map(n => noteCard(n, projectMap)).join('') || emptyState()}
        </div>
      </div>
    `;

    bindEvents(notes, projects);

  } catch (err) {
    console.error('Notes error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load notes</h3>
        <p class="error-detail"></p>
        <button id="notes-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#notes-retry')?.addEventListener('click', () => renderNotes(container));
  }
}

function noteCard(n, projectMap) {
  const proj = projectMap[n.project_id];
  return `
    <article class="note-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-col" data-id="${n.id}">
      <div class="flex items-start justify-between gap-2 mb-1.5">
        <h3 class="text-[13.5px] font-semibold text-slate-900 dark:text-white truncate">${n.title}</h3>
        <div class="flex gap-0.5 -mr-1 flex-shrink-0">
          <button class="edit-note p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700" data-id="${n.id}" aria-label="Edit">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button class="delete-note p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" data-id="${n.id}" aria-label="Delete">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </div>
      </div>
      <div class="flex-1 max-h-40 overflow-hidden">
        <p class="text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap">${n.content.slice(0, 300)}${n.content.length > 300 ? '…' : ''}</p>
      </div>
      ${n.tags?.length ? `<div class="flex flex-wrap gap-1 mt-3">${n.tags.slice(0, 4).map(t => `<span class="text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-300">${t}</span>`).join('')}${n.tags.length > 4 ? `<span class="text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-500">+${n.tags.length - 4}</span>` : ''}</div>` : ''}
      <div class="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
        <span class="truncate">${proj ? proj.name : 'No project'}</span>
        <span class="flex-shrink-0">Updated ${formatDate(n.updated_at)}</span>
      </div>
    </article>
  `;
}

function emptyState() {
  return `
    <div class="col-span-full bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
      <div class="empty-state">
        <div class="empty-state-icon">${noteIcon}</div>
        <h3>No notes yet</h3>
        <p>Create your first note to start capturing ideas.</p>
        <button id="first-note-btn" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Create Note</button>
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

function bindEvents(notes, projects) {
  const grid = document.getElementById('notes-grid');
  const newBtn = document.getElementById('new-note-btn');
  const firstBtn = document.getElementById('first-note-btn');
  const projectFilter = document.getElementById('note-filter-project');

  const openForm = (note = null) => {
    const isEdit = !!note;
    Modal.open(noteFormHTML(note, projects), { title: isEdit ? 'Edit Note' : 'New Note', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('note-form');
      if (note) {
        form.title.value = note.title;
        form.content.value = note.content;
        form.project_id.value = note.project_id || '';
        form.tags.value = note.tags?.join(', ') || '';
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          title: form.title.value.trim(),
          content: form.content.value,
          project_id: form.project_id.value ? +form.project_id.value : null,
          tags: form.tags.value.split(',').map(s => s.trim()).filter(Boolean),
        };
        if (!data.title) return toast.error('Title is required');
        try {
          if (isEdit) {
            await api.updateNote(note.id, data);
            toast.success('Note updated');
          } else {
            await api.createNote(data);
            toast.success('Note created');
          }
          Modal.open('');
          renderNotes(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  firstBtn?.addEventListener('click', () => openForm());

  grid?.querySelectorAll('.edit-note').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = +btn.dataset.id;
      const note = notes.find(n => n.id === id);
      if (note) openForm(note);
    });
  });

  grid?.querySelectorAll('.delete-note').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this note?', { title: 'Delete Note', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteNote(id);
          toast.success('Note deleted');
          renderNotes(grid.parentElement);
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  projectFilter?.addEventListener('change', () => {
    // Would filter client-side or re-fetch
    renderNotes(document.getElementById('view-container'));
  });
}

function noteFormHTML(note, projects) {
  const isEdit = !!note;
  return `
    <form id="note-form" class="space-y-4">
      <div>
        <label class="${labelClass}">Title *</label>
        <input type="text" name="title" required class="${fieldClass}" value="${note?.title || ''}" placeholder="Note title">
      </div>
      <div>
        <label class="${labelClass}">Content</label>
        <textarea name="content" rows="12" class="${fieldClass} font-mono text-[13px]" placeholder="Write your note...">${note?.content || ''}</textarea>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="${labelClass}">Project</label>
          <select name="project_id" class="${fieldClass}">
            <option value="">None</option>
            ${projects.map(p => `<option value="${p.id}" ${note?.project_id === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="${labelClass}">Tags (comma-separated)</label>
          <input type="text" name="tags" class="${fieldClass}" value="${note?.tags?.join(', ') || ''}" placeholder="meeting, ideas, research">
        </div>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Note'}</button>
      </div>
    </form>
  `;
}
