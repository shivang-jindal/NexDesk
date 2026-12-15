// views/marketplace.js — Plugin Marketplace
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderMarketplace(container) {
  try {
    const [installedPlugins, marketplace] = await Promise.all([
      api.getPlugins(),
      fetchMarketplace(),
    ]);

    const installedNames = new Set(installedPlugins.map(p => p.name));

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Plugin Marketplace</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Discover and install plugins to extend NexDesk</p>
          </div>
          <div class="flex gap-3">
            <input type="text" id="marketplace-search" placeholder="Search plugins..." class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none w-64">
            <select id="marketplace-tag-filter" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="">All Tags</option>
              <option value="productivity">Productivity</option>
              <option value="ai">AI</option>
              <option value="integration">Integration</option>
              <option value="utility">Utility</option>
              <option value="developer">Developer</option>
            </select>
            <button id="refresh-marketplace" class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-medium flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
              Refresh
            </button>
          </div>
        </div>

        <!-- Featured Plugins -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Featured</h3>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="featured-plugins">
            ${featuredPlugins(installedNames).map(p => marketplaceCard(p, installedNames.has(p.name))).join('')}
          </div>
        </div>

        <!-- All Plugins -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <div class="flex items-center justify-between mb-4">
            <h3 class="font-semibold text-slate-900 dark:text-white">All Plugins</h3>
            <span class="text-sm text-slate-500 dark:text-slate-400">${marketplace.length} available</span>
          </div>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="all-plugins">
            ${marketplace.map(p => marketplaceCard(p, installedNames.has(p.name))).join('')}
          </div>
        </div>

        <!-- Installed Plugins -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Installed</h3>
          <div class="space-y-3" id="installed-plugins">
            ${installedPlugins.length ? installedPlugins.map(p => installedPluginRow(p)).join('') : '<div class="text-center text-slate-500 dark:text-slate-400 py-8">No plugins installed</div>'}
          </div>
        </div>
      </div>
    `;

    bindEvents(installedPlugins, marketplace);

  } catch (err) {
    console.error('Marketplace error:', err);
    container.innerHTML = `<div class="p-8 text-center text-red-500">Failed to load marketplace: ${err.message}</div>`;
  }
}

function marketplaceCard(plugin, installed) {
  const tagColors = {
    productivity: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
    ai: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
    integration: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
    utility: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
    developer: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
  };

  return `
    <div class="marketplace-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition ${installed ? 'ring-2 ring-primary-500/50' : ''}" data-name="${plugin.name}">
      <div class="flex items-start justify-between mb-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
          </div>
          <div>
            <h4 class="font-semibold text-slate-900 dark:text-white">${plugin.name}</h4>
            <span class="text-xs px-2 py-0.5 rounded ${tagColors[plugin.tags?.[0]] || 'bg-slate-100 text-slate-700'}">${plugin.tags?.[0] || 'utility'}</span>
          </div>
        </div>
        ${installed ? '<span class="text-xs px-2 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded">Installed</span>' : ''}
      </div>
      
      <p class="text-sm text-slate-600 dark:text-slate-400 mb-3 line-clamp-2">${plugin.description}</p>
      
      <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
        <span>v${plugin.version}</span>
        ${plugin.author ? `<span>•</span><span>by ${plugin.author}</span>` : ''}
      </div>
      
      ${plugin.tools?.length ? `
        <div class="mb-3">
          <p class="text-xs text-slate-500 dark:text-slate-400 mb-1">Tools: ${plugin.tools.length}</p>
          <div class="flex flex-wrap gap-1">
            ${plugin.tools.slice(0, 4).map(t => `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-600 dark:text-slate-400">${t}</span>`).join('')}
            ${plugin.tools.length > 4 ? `<span class="text-xs px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-slate-500">+${plugin.tools.length - 4}</span>` : ''}
          </div>
        </div>
      ` : ''}
      
      ${plugin.dependencies?.length ? `
        <div class="mb-3 p-2 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
          <p class="text-xs text-amber-700 dark:text-amber-400">Requires: ${plugin.dependencies.join(', ')}</p>
        </div>
      ` : ''}
      
      <div class="flex gap-2 pt-3 border-t border-slate-200 dark:border-slate-700">
        ${installed ? `
          <button class="uninstall-plugin flex-1 px-3 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-name="${plugin.name}">Uninstall</button>
          <button class="configure-plugin flex-1 px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-name="${plugin.name}">Configure</button>
        ` : `
          <button class="install-plugin flex-1 px-3 py-2 text-sm bg-primary-600 hover:bg-primary-700 text-white rounded-lg" data-name="${plugin.name}">Install</button>
          <button class="details-plugin flex-1 px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-name="${plugin.name}">Details</button>
        `}
      </div>
    </div>
  `;
}

function installedPluginRow(plugin) {
  return `
    <div class="installed-plugin flex items-center justify-between p-4 bg-slate-50 dark:bg-slate-700/50 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition" data-name="${plugin.name}">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
        </div>
        <div>
          <div class="flex items-center gap-2">
            <h4 class="font-medium text-slate-900 dark:text-white">${plugin.name}</h4>
            <span class="text-xs px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 rounded">Enabled</span>
          </div>
          <p class="text-sm text-slate-500 dark:text-slate-400">${plugin.description}</p>
          <p class="text-xs text-slate-400 mt-1">v${plugin.version} • ${plugin.tools?.length || 0} tools</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button class="toggle-plugin px-3 py-1.5 text-sm ${plugin.enabled ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'} text-white rounded-lg" data-name="${plugin.name}" data-enabled="${plugin.enabled}">
          ${plugin.enabled ? 'Disable' : 'Enable'}
        </button>
        <button class="configure-plugin px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700" data-name="${plugin.name}">Configure</button>
        <button class="uninstall-plugin px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg" data-name="${plugin.name}">Uninstall</button>
      </div>
    </div>
  `;
}

function featuredPlugins(installedNames) {
  // Return a curated list of featured plugins
  return [
    {
      name: 'github-integration',
      version: '1.2.0',
      description: 'Manage GitHub repos, issues, and PRs from NexDesk',
      author: 'NexDesk Team',
      tags: ['integration', 'developer'],
      tools: ['github_list_repos', 'github_create_issue', 'github_create_pr'],
      dependencies: [],
    },
    {
      name: 'notion-sync',
      version: '1.0.0',
      description: 'Sync notes and tasks with Notion workspace',
      author: 'Community',
      tags: ['integration', 'productivity'],
      tools: ['notion_sync_notes', 'notion_create_page'],
      dependencies: [],
    },
    {
      name: 'ai-code-review',
      version: '2.1.0',
      description: 'Automated code review using local LLMs',
      author: 'NexDesk Team',
      tags: ['ai', 'developer'],
      tools: ['ai_review_pr', 'ai_suggest_fixes'],
      dependencies: ['core-tools'],
    },
    {
      name: 'time-tracker',
      version: '1.3.0',
      description: 'Track time spent on tasks and projects',
      author: 'Community',
      tags: ['productivity', 'utility'],
      tools: ['timer_start', 'timer_stop', 'time_report'],
      dependencies: [],
    },
    {
      name: 'docker-manager',
      version: '1.0.0',
      description: 'Manage Docker containers and images',
      author: 'NexDesk Team',
      tags: ['developer', 'utility'],
      tools: ['docker_list', 'docker_logs', 'docker_exec'],
      dependencies: [],
    },
    {
      name: 'slack-notify',
      version: '1.1.0',
      description: 'Send notifications to Slack channels',
      author: 'Community',
      tags: ['integration', 'utility'],
      tools: ['slack_send', 'slack_create_channel'],
      dependencies: [],
    },
  ].filter(p => !installedNames.has(p.name));
}

async function fetchMarketplace() {
  // In production, this would fetch from a registry
  // For now, return a comprehensive list
  return [
    {
      name: 'github-integration',
      version: '1.2.0',
      description: 'Manage GitHub repositories, issues, and pull requests directly from NexDesk',
      author: 'NexDesk Team',
      tags: ['integration', 'developer'],
      tools: ['github_list_repos', 'github_create_issue', 'github_create_pr', 'github_list_prs'],
      dependencies: [],
    },
    {
      name: 'notion-sync',
      version: '1.0.0',
      description: 'Bi-directional sync between NexDesk notes/tasks and Notion',
      author: 'Community',
      tags: ['integration', 'productivity'],
      tools: ['notion_sync_notes', 'notion_create_page', 'notion_query_db'],
      dependencies: [],
    },
    {
      name: 'ai-code-review',
      version: '2.1.0',
      description: 'Automated code review using local LLMs (Ollama/LM Studio)',
      author: 'NexDesk Team',
      tags: ['ai', 'developer'],
      tools: ['ai_review_pr', 'ai_suggest_fixes', 'ai_explain_changes'],
      dependencies: ['core-tools'],
    },
    {
      name: 'time-tracker',
      version: '1.3.0',
      description: 'Track time spent on tasks with reports and analytics',
      author: 'Community',
      tags: ['productivity', 'utility'],
      tools: ['timer_start', 'timer_stop', 'time_report', 'time_export'],
      dependencies: [],
    },
    {
      name: 'docker-manager',
      version: '1.0.0',
      description: 'Manage Docker containers, images, and compose stacks',
      author: 'NexDesk Team',
      tags: ['developer', 'utility'],
      tools: ['docker_list', 'docker_logs', 'docker_exec', 'docker_compose_up'],
      dependencies: [],
    },
    {
      name: 'slack-notify',
      version: '1.1.0',
      description: 'Send formatted notifications to Slack channels',
      author: 'Community',
      tags: ['integration', 'utility'],
      tools: ['slack_send', 'slack_create_channel', 'slack_invite'],
      dependencies: [],
    },
    {
      name: 'jira-sync',
      version: '1.0.0',
      description: 'Sync tasks with Jira projects',
      author: 'Community',
      tags: ['integration', 'developer'],
      tools: ['jira_create_issue', 'jira_transition', 'jira_search'],
      dependencies: [],
    },
    {
      name: 'obsidian-sync',
      version: '1.0.0',
      description: 'Sync notes with Obsidian vault',
      author: 'Community',
      tags: ['integration', 'productivity'],
      tools: ['obsidian_sync', 'obsidian_create_note'],
      dependencies: [],
    },
    {
      name: 'linear-sync',
      version: '1.0.0',
      description: 'Sync tasks with Linear',
      author: 'Community',
      tags: ['integration', 'developer'],
      tools: ['linear_create_issue', 'linear_update'],
      dependencies: [],
    },
    {
      name: 'calendar-ics',
      version: '1.2.0',
      description: 'Import/export calendar events in ICS format',
      author: 'NexDesk Team',
      tags: ['utility', 'productivity'],
      tools: ['calendar_import_ics', 'calendar_export_ics'],
      dependencies: [],
    },
    {
      name: 'markdown-export',
      version: '1.0.0',
      description: 'Export notes and docs as Markdown files',
      author: 'NexDesk Team',
      tags: ['utility', 'developer'],
      tools: ['md_export_notes', 'md_export_project'],
      dependencies: [],
    },
    {
      name: 'password-generator',
      version: '1.0.0',
      description: 'Generate secure passwords and passphrases',
      author: 'Community',
      tags: ['utility', 'developer'],
      tools: ['generate_password', 'generate_passphrase'],
      dependencies: [],
    },
  ];
}

function bindEvents(installedPlugins, marketplace) {
  const searchInput = document.getElementById('marketplace-search');
  const tagFilter = document.getElementById('marketplace-tag-filter');
  const refreshBtn = document.getElementById('refresh-marketplace');

  // Search filter
  searchInput?.addEventListener('input', () => {
    const query = searchInput.value.toLowerCase();
    document.querySelectorAll('.marketplace-card').forEach(card => {
      const name = card.dataset.name.toLowerCase();
      const desc = card.querySelector('p')?.textContent.toLowerCase() || '';
      card.style.display = (name.includes(query) || desc.includes(query)) ? '' : 'none';
    });
  });

  // Tag filter
  tagFilter?.addEventListener('change', () => {
    const tag = tagFilter.value;
    document.querySelectorAll('.marketplace-card').forEach(card => {
      const cardTag = card.querySelector('.text-xs.px-2')?.textContent || '';
      card.style.display = (!tag || cardTag.includes(tag)) ? '' : 'none';
    });
  });

  // Refresh
  refreshBtn?.addEventListener('click', () => {
    renderMarketplace(document.getElementById('view-container'));
  });

  // Install plugin
  document.querySelectorAll('.install-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      btn.disabled = true;
      btn.textContent = 'Installing...';
      try {
        // In production, this would call an install API
        toast.success(`Plugin ${name} installed (demo)`);
        btn.textContent = 'Installed';
        btn.classList.remove('bg-primary-600', 'hover:bg-primary-700');
        btn.classList.add('bg-green-600');
        setTimeout(() => renderMarketplace(document.getElementById('view-container')), 1000);
      } catch (err) {
        toast.error(err.message);
        btn.disabled = false;
        btn.textContent = 'Install';
      }
    });
  });

  // Uninstall plugin
  document.querySelectorAll('.uninstall-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const confirmed = await Modal.confirm(`Uninstall ${name}? This will remove all its tools.`, { title: 'Uninstall Plugin', variant: 'danger' });
      if (confirmed) {
        try {
          toast.success(`Plugin ${name} uninstalled (demo)`);
          setTimeout(() => renderMarketplace(document.getElementById('view-container')), 500);
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });

  // Toggle plugin (enable/disable)
  document.querySelectorAll('.toggle-plugin').forEach(btn => {
    btn.addEventListener('click', async () => {
      const name = btn.dataset.name;
      const enabled = btn.dataset.enabled === 'true';
      try {
        if (enabled) {
          await api.disablePlugin(name);
          toast.success(`Plugin ${name} disabled`);
        } else {
          await api.enablePlugin(name);
          toast.success(`Plugin ${name} enabled`);
        }
        setTimeout(() => renderMarketplace(document.getElementById('view-container')), 500);
      } catch (err) {
        toast.error(err.message);
      }
    });
  });

  // Configure plugin
  document.querySelectorAll('.configure-plugin').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.name;
      toast.info(`Configuration for ${name} would open here`);
    });
  });

  // Details plugin
  document.querySelectorAll('.details-plugin').forEach(btn => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.name;
      const plugin = marketplace.find(p => p.name === name);
      if (plugin) {
        Modal.open(`
          <div class="space-y-4">
            <h3 class="text-lg font-semibold">${plugin.name} v${plugin.version}</h3>
            <p class="text-slate-600 dark:text-slate-400">${plugin.description}</p>
            <div class="grid gap-2 sm:grid-cols-2 text-sm">
              <div><span class="font-medium">Author:</span> ${plugin.author}</div>
              <div><span class="font-medium">Tags:</span> ${plugin.tags?.join(', ') || '—'}</div>
              <div><span class="font-medium">Tools:</span> ${plugin.tools?.length || 0}</div>
              <div><span class="font-medium">Dependencies:</span> ${plugin.dependencies?.join(', ') || 'None'}</div>
            </div>
            ${plugin.tools?.length ? `
              <div>
                <h4 class="font-medium mb-2">Available Tools</h4>
                <ul class="space-y-1 text-sm">
                  ${plugin.tools.map(t => `<li class="flex items-center gap-2"><svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>${t}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
            <div class="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-700">
              <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Close</button>
            </div>
          </div>
        `, { title: plugin.name, size: 'md' });
      }
    });
  });
}