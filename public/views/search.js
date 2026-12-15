// views/search.js
import { api } from '../api.js';

const searchIcon = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>';
const emptyIcon = '<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>';

export async function renderSearch(container) {
  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 class="text-2xl font-semibold text-slate-900 dark:text-white">Search</h2>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Find anything across your workspace</p>
        </div>
        <div class="flex gap-2">
          <select id="search-type" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white text-[13px] focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
            <option value="all">All Types</option>
            <option value="note">Notes</option>
            <option value="task">Tasks</option>
            <option value="project">Projects</option>
          </select>
        </div>
      </div>

      <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div class="p-4 border-b border-slate-200 dark:border-slate-700">
          <div class="relative max-w-3xl">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" aria-hidden="true">${searchIcon}</span>
            <input type="text" id="search-input" placeholder="Search notes, tasks, projects… (semantic + keyword)" class="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-600 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" autocomplete="off" spellcheck="false" aria-label="Search workspace">
            <kbd class="absolute right-3 top-1/2 -translate-y-1/2 px-1.5 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded text-slate-400 hidden sm:inline-flex" aria-hidden="true"><span data-mod-key>Ctrl</span>&nbsp;K</kbd>
          </div>
        </div>
        <div class="p-4" id="search-results" aria-live="polite">
          ${initialState()}
        </div>
      </div>
    </div>
  `;

  const modKey = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '') ? '⌘' : 'Ctrl';
  container.querySelectorAll('[data-mod-key]').forEach(el => { el.textContent = modKey; });

  bindEvents();
}

function initialState() {
  return `
    <div class="empty-state py-12">
      <div class="empty-state-icon">${searchIcon}</div>
      <h3>Start typing to search</h3>
      <p>Results appear instantly with semantic matching.</p>
    </div>
  `;
}

function bindEvents() {
  const input = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  const typeSelect = document.getElementById('search-type');

  let debounceTimer = null;
  let lastQuery = '';

  input?.addEventListener('input', () => {
    const query = input.value.trim();
    clearTimeout(debounceTimer);
    if (query === lastQuery) return;
    debounceTimer = setTimeout(() => performSearch(query), 150);
  });

  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; results.innerHTML = initialState(); input.blur(); }
  });

  typeSelect?.addEventListener('change', () => {
    if (input.value.trim()) performSearch(input.value.trim());
  });

  async function performSearch(query) {
    if (!query) {
      results.innerHTML = initialState();
      return;
    }
    lastQuery = query;
    results.innerHTML = `
      <div class="space-y-2" aria-hidden="true">
        ${Array.from({ length: 3 }).map(() => '<div class="skeleton h-14 w-full"></div>').join('')}
      </div>
    `;
    try {
      const data = await api.search(query, 50);
      const filtered = typeSelect.value === 'all' ? data : data.filter(r => r.type === typeSelect.value);
      renderResults(filtered, query);
    } catch (err) {
      results.innerHTML = `
        <div class="empty-state py-10">
          <div class="empty-state-icon">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
          </div>
          <h3>Search failed</h3>
          <p class="error-detail"></p>
          <button id="search-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
        </div>
      `;
      const detail = results.querySelector('.error-detail');
      if (detail) detail.textContent = err?.message || 'Something went wrong.';
      results.querySelector('#search-retry')?.addEventListener('click', () => performSearch(query));
    }
  }

  function renderResults(items, query) {
    if (!items.length) {
      results.innerHTML = `
        <div class="empty-state py-12">
          <div class="empty-state-icon">${emptyIcon}</div>
          <h3>No results for "${escapeHtml(query)}"</h3>
          <p>Try different keywords or check spelling.</p>
        </div>
      `;
      return;
    }

    const typeIcons = {
      note: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z"/></svg>',
      task: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>',
      project: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>',
    };

    const typeLabels = { note: 'Note', task: 'Task', project: 'Project' };

    results.innerHTML = `
      <div class="space-y-1">
        ${items.map(item => `
          <a href="#${item.type === 'note' ? 'notes' : item.type === 'task' ? 'tasks' : 'projects'}" data-view="${item.type === 'note' ? 'notes' : item.type === 'task' ? 'tasks' : 'projects'}" class="search-result flex items-start gap-3 p-3 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/40 transition border border-transparent hover:border-slate-200 dark:hover:border-slate-600">
            <div class="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center flex-shrink-0 text-slate-500 dark:text-slate-300" aria-hidden="true">${typeIcons[item.type] || ''}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-[13.5px] font-medium text-slate-900 dark:text-white">${highlightMatch(item.title, query)}</span>
                <span class="text-[10px] px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-300">${typeLabels[item.type] || item.type}</span>
                ${item.score ? `<span class="text-[10px] px-1.5 py-0.5 bg-primary-50 dark:bg-primary-500/10 text-primary-700 dark:text-primary-400 rounded tabular-nums">${(item.score * 100).toFixed(0)}%</span>` : ''}
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">${highlightMatch(item.snippet, query)}</p>
            </div>
          </a>
        `).join('')}
      </div>
    `;

    // Bind navigation
    results.querySelectorAll('[data-view]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        window.location.hash = el.dataset.view;
      });
    });
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function highlightMatch(text, query) {
    if (!query) return escapeHtml(text);
    const escaped = escapeHtml(text);
    const regex = new RegExp(`(${escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    return escaped.replace(regex, '<mark>$1</mark>');
  }
}
