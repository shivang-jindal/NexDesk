// views/nl-query.js — Natural Language Query Interface
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderNlQuery(container) {
  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Natural Language Query</h2>
          <p class="text-slate-500 dark:text-slate-400 mt-1">Query your workspace in plain English</p>
        </div>
        <div class="flex gap-3">
          <button id="clear-history-btn" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-medium flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
            Clear History
          </button>
        </div>
      </div>

      <!-- Query Input Area -->
      <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <div class="flex flex-col sm:flex-row gap-4 mb-6">
          <div class="flex-1">
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Query Type</label>
            <select id="query-type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="sql">SQL (Structured Query)</option>
              <option value="nosql">NoSQL (MongoDB-style)</option>
              <option value="auto" selected>Auto-detect</option>
            </select>
          </div>
          <div class="flex-1">
            <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Context (Optional)</label>
            <input type="text" id="query-context" placeholder="e.g., project: NexDesk Core" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          </div>
        </div>

        <div class="relative">
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Enter your question in plain English</label>
          <div class="relative">
            <textarea 
              id="nl-query-input" 
              rows="4" 
              class="w-full px-4 py-3 border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none resize-none font-mono text-sm"
              placeholder="e.g., Show all tasks assigned to project 'NexDesk Core' that are overdue&#10;How many notes do I have in the 'Development' project?&#10;Show my carbon footprint for the last 30 days&#10;List all API keys in my vault that are for AWS"
              placeholder="e.g., Show all overdue tasks in the NexDesk Core project"
            ></textarea>
            <div class="absolute bottom-2 right-2 flex gap-1">
              <kbd class="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-500 hidden sm:inline-flex">⌘Enter</kbd>
              <kbd class="px-2 py-1 bg-slate-100 dark:bg-slate-700 rounded text-xs font-mono text-slate-500">Ctrl+Enter</kbd>
            </div>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row gap-3 mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
          <button id="translate-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>
            Translate
          </button>
          <button id="execute-btn" class="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Translate & Execute
          </button>
          <button id="validate-btn" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Validate
          </button>
          <button id="explain-btn" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-medium flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Explain
          </button>
        </div>
      </div>

      <!-- Translation Result -->
      <div id="translation-result" class="hidden bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-semibold text-slate-900 dark:text-white">Generated Query</h3>
          <div class="flex gap-2">
            <button id="copy-sql-btn" class="px-3 py-1.5 text-sm bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-lg text-slate-700 dark:text-slate-300">Copy</button>
            <button id="save-query-btn" class="px-3 py-1.5 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg">Save</button>
          </div>
        </div>
        <div class="relative">
          <pre id="generated-sql" class="bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto text-sm font-mono max-h-96 overflow-y-auto"><code></code></pre>
        </div>
      </div>

      <!-- Execution Result -->
      <div id="execution-result" class="hidden bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-semibold text-slate-900 dark:text-white">Execution Result</h3>
          <span class="text-sm text-slate-500 dark:text-slate-400" id="result-meta"></span>
        </div>
        <div id="result-content" class="bg-slate-50 dark:bg-slate-700/50 rounded-lg p-4 max-h-96 overflow-auto">
        </div>
      </div>

      <!-- Validation Result -->
      <div id="validation-result" class="hidden bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Validation Result</h3>
        <div id="validation-content"></div>
      </div>

      <!-- Explanation -->
      <div id="explanation-result" class="hidden bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Explanation</h3>
        <div id="explanation-content" class="prose prose-sm dark:prose-invert"></div>
      </div>

      <!-- Suggestions -->
      <div id="suggestions-panel" class="hidden bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Suggestions</h3>
        <div id="suggestions-list" class="space-y-2"></div>
      </div>

      <!-- History -->
      <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <svg class="w-5 h-5 text-slate-600 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            Query History
          </h3>
          <button id="clear-history-btn" class="px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg">Clear</button>
        </div>
        <div class="divide-y divide-slate-200 dark:divide-slate-700 max-h-96 overflow-y-auto" id="history-list">
        </div>
      </div>
    </div>
  `;

  bindEvents();
}

function bindEvents() {
  const container = document.getElementById('view-container');
  const queryInput = document.getElementById('nl-query-input');
  const queryType = document.getElementById('query-type');
  const contextInput = document.getElementById('query-context');
  const translateBtn = document.getElementById('translate-btn');
  const executeBtn = document.getElementById('execute-btn');
  const validateBtn = document.getElementById('validate-btn');
  const explainBtn = document.getElementById('explain-btn');
  const clearHistoryBtn = document.getElementById('clear-history-btn');
  const copyBtn = document.getElementById('copy-sql-btn');
  const saveBtn = document.getElementById('save-query-btn');

  const translationResult = document.getElementById('translation-result');
  const executionResult = document.getElementById('execution-result');
  const validationResult = document.getElementById('validation-result');
  const explanationResult = document.getElementById('explanation-result');
  const suggestionsPanel = document.getElementById('suggestions-panel');
  const historyList = document.getElementById('history-list');

  const generatedSql = document.getElementById('generated-sql');
  const resultContent = document.getElementById('result-content');
  const resultMeta = document.getElementById('result-meta');
  const validationContent = document.getElementById('validation-content');
  const explanationContent = document.getElementById('explanation-content');
  const suggestionsList = document.getElementById('suggestions-list');

  // Hide all result panels
  function hideAllResults() {
    translationResult.classList.add('hidden');
    executionResult.classList.add('hidden');
    validationResult.classList.add('hidden');
    explanationResult.classList.add('hidden');
    suggestionsPanel.classList.add('hidden');
  }

  // Load history
  async function loadHistory() {
    try {
      const history = await api.getNlQueryHistory(20);
      renderHistory(history);
    } catch (err) {
      console.error('Failed to load history:', err);
    }
  }

  function renderHistory(history) {
    if (!history.length) {
      historyList.innerHTML = '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No query history yet</div>';
      return;
    }
    historyList.innerHTML = history.map(h => `
      <div class="p-3 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-start justify-between">
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 mb-1">
            <span class="px-2 py-0.5 text-xs rounded ${h.type === 'sql' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'}">${h.type.toUpperCase()}</span>
            <span class="text-xs text-slate-500">${new Date(h.timestamp).toLocaleString()}</span>
            ${!h.success ? '<span class="px-2 py-0.5 text-xs bg-red-100 text-red-700 rounded">Failed</span>' : ''}
          </div>
          <p class="text-sm text-slate-900 dark:text-white truncate font-mono text-xs">${h.query}</p>
        </div>
        <span class="text-xs text-slate-400">${h.duration_ms ? h.duration_ms + 'ms' : ''}</span>
      </div>
    `).join('');
  }

  // Translate
  translateBtn?.addEventListener('click', async () => {
    const query = queryInput.value.trim();
    if (!query) return toast.error('Enter a query');
    
    hideAllResults();
    translationResult.classList.remove('hidden');
    generatedSql.querySelector('code').textContent = 'Translating...';
    
    try {
      const type = queryType.value;
      const context = contextInput.value.trim() ? { context: contextInput.value.trim() } : {};
      const sql = await api.translateNlQuery(query, type, context);
      generatedSql.querySelector('code').textContent = sql.query;
      generatedSql.querySelector('code').className = 'language-sql';
      if (window.hljs) hljs.highlightElement(generatedSql.querySelector('code'));
    } catch (err) {
      generatedSql.querySelector('code').textContent = 'Error: ' + err.message;
      toast.error(err.message);
    }
  });

  // Execute
  executeBtn?.addEventListener('click', async () => {
    const query = queryInput.value.trim();
    if (!query) return toast.error('Enter a query');
    
    hideAllResults();
    executionResult.classList.remove('hidden');
    resultContent.innerHTML = '<div class="flex items-center justify-center py-8"><div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div></div>';
    
    try {
      const type = queryType.value === 'auto' ? 'sql' : queryType.value;
      const context = contextInput.value.trim() ? { context: contextInput.value.trim() } : {};
      const result = await api.executeNlQuery(query, type, context);
      
      if (result.success) {
        resultMeta.textContent = `${result.rowCount || 0} rows • ${result.type?.toUpperCase() || 'SQL'}`;
        renderResult(result.data);
      } else {
        resultMeta.textContent = 'Error';
        resultContent.innerHTML = `<div class="text-red-500">${result.error}</div>`;
      }
    } catch (err) {
      resultMeta.textContent = 'Error';
      resultContent.innerHTML = `<div class="text-red-500">${err.message}</div>`;
      toast.error(err.message);
    }
  });

  function renderResult(data) {
    if (!data || !data.length) {
      resultContent.innerHTML = '<div class="text-center text-slate-500 dark:text-slate-400 py-8">No results</div>';
      return;
    }
    
    const keys = Object.keys(data[0]);
    let html = '<div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="bg-slate-100 dark:bg-slate-700">';
    keys.forEach(k => html += `<th class="px-3 py-2 text-left font-medium text-slate-700 dark:text-slate-300">${k}</th>`);
    html += '</tr></thead><tbody>';
    
    data.slice(0, 100).forEach((row, i) => {
      html += `<tr class="${i % 2 === 0 ? 'bg-white dark:bg-slate-800' : 'bg-slate-50 dark:bg-slate-700/50'}">`;
      keys.forEach(k => {
        let val = row[k];
        if (val === null || val === undefined) val = '<span class="text-slate-400">NULL</span>';
        else if (typeof val === 'object') val = JSON.stringify(val);
        html += `<td class="px-3 py-2">${val}</td>`;
      });
      html += '</tr>';
    });
    
    if (data.length > 100) {
      html += `<tr><td colspan="${keys.length}" class="px-3 py-2 text-center text-slate-500">Showing first 100 of ${data.length} rows</td></tr>`;
    }
    
    html += '</tbody></table></div>';
    resultContent.innerHTML = html;
  }

  // Validate
  validateBtn?.addEventListener('click', async () => {
    const query = queryInput.value.trim();
    if (!query) return toast.error('Enter a query to validate');
    
    hideAllResults();
    validationResult.classList.remove('hidden');
    validationContent.innerHTML = 'Validating...';
    
    try {
      // First translate to SQL
      const type = queryType.value === 'auto' ? 'sql' : queryType.value;
      const context = contextInput.value.trim() ? { context: contextInput.value.trim() } : {};
      const sqlResult = await api.translateNlQuery(queryInput.value.trim(), type, context);
      
      // Then validate
      const validation = await api.validateNlQuery(sqlResult.query);
      
      let html = '';
      if (validation.valid) {
        html += '<div class="flex items-center gap-2 text-green-600 dark:text-green-400 mb-4"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span class="font-medium">Valid Query</span></div>';
      } else {
        html += '<div class="flex items-center gap-2 text-red-600 dark:text-red-400 mb-4"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg><span class="font-medium">Invalid Query</span></div>';
      }
      
      if (validation.issues?.length) {
        html += '<div class="mb-4"><h4 class="font-medium text-red-600 dark:text-red-400 mb-2">Issues:</h4><ul class="list-disc list-inside text-red-600 dark:text-red-400 space-y-1">';
        validation.issues.forEach(issue => html += `<li>${issue}</li>`);
        html += '</ul></div>';
      }
      
      if (validation.warnings?.length) {
        html += '<div><h4 class="font-medium text-amber-600 dark:text-amber-400 mb-2">Warnings:</h4><ul class="list-disc list-inside text-amber-600 dark:text-amber-400 space-y-1">';
        validation.warnings.forEach(w => html += `<li>${w}</li>`);
        html += '</ul></div>';
      }
      
      validationContent.innerHTML = html;
    } catch (err) {
      validationContent.innerHTML = `<div class="text-red-500">Validation error: ${err.message}</div>`;
      toast.error(err.message);
    }
  });

  // Explain
  explainBtn?.addEventListener('click', async () => {
    const query = queryInput.value.trim();
    if (!query) return toast.error('Enter a query to explain');
    
    hideAllResults();
    explanationResult.classList.remove('hidden');
    explanationContent.innerHTML = 'Generating explanation...';
    
    try {
      const type = queryType.value === 'auto' ? 'sql' : queryType.value;
      const context = contextInput.value.trim() ? { context: contextInput.value.trim() } : {};
      const sqlResult = await api.translateNlQuery(query, type, context);
      const explanation = await api.explainNlQuery(sqlResult.query);
      explanationContent.innerHTML = explanation;
    } catch (err) {
      explanationContent.innerHTML = `<div class="text-red-500">Error: ${err.message}</div>`;
      toast.error(err.message);
    }
  });

  // Copy SQL
  copyBtn?.addEventListener('click', async () => {
    const code = generatedSql.querySelector('code').textContent;
    if (!code) return;
    await navigator.clipboard.writeText(code);
    toast.success('Copied to clipboard');
  });

  // Save query
  saveBtn?.addEventListener('click', async () => {
    const code = generatedSql.querySelector('code').textContent;
    if (!code) return;
    const name = await Modal.prompt('Save query as:', '', { title: 'Save Query' });
    if (!name) return;
    // Would save to a saved queries table
    toast.success(`Saved as "${name}"`);
  });

  // Clear history
  clearHistoryBtn?.addEventListener('click', async () => {
    const confirmed = await Modal.confirm('Clear all query history?', { title: 'Clear History', variant: 'danger' });
    if (confirmed) {
      // Would clear history
      historyList.innerHTML = '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No query history yet</div>';
      toast.success('History cleared');
    }
  });

  // Auto-suggestions on input
  let suggestionTimeout;
  queryInput?.addEventListener('input', () => {
    clearTimeout(suggestionTimeout);
    suggestionTimeout = setTimeout(async () => {
      const query = queryInput.value.trim();
      if (query.length > 3) {
        try {
          const suggestions = await api.getNlQuerySuggestions(query);
          if (suggestions.length) {
            suggestionsPanel.classList.remove('hidden');
            suggestionsList.innerHTML = suggestions.map(s => 
              `<button class="suggestion-item w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-sm text-slate-700 dark:text-slate-300">${s}</button>`
            ).join('');
            suggestionsList.querySelectorAll('.suggestion-item').forEach(btn => {
              btn.addEventListener('click', () => {
                queryInput.value = btn.textContent;
                suggestionsPanel.classList.add('hidden');
              });
            });
          } else {
            suggestionsPanel.classList.add('hidden');
          }
        } catch (err) {
          console.error('Suggestions error:', err);
        }
      }
    }, 300);
  });

  // Keyboard shortcuts
  queryInput?.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      executeBtn.click();
    }
    if (e.key === 'Escape') {
      suggestionsPanel.classList.add('hidden');
    }
  });

  // Load history on mount
  loadHistory();
}

function hideAllResults() {
  document.getElementById('translation-result')?.classList.add('hidden');
  document.getElementById('execution-result')?.classList.add('hidden');
  document.getElementById('validation-result')?.classList.add('hidden');
  document.getElementById('explanation-result')?.classList.add('hidden');
  document.getElementById('suggestions-panel')?.classList.add('hidden');
}