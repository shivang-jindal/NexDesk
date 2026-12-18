// app.js — Main frontend application
import { State } from './state.js';
import { api } from './api.js';
import { wsClient, initWSClient } from './ws-client.js';
import { renderDashboard } from './views/dashboard.js';
import { renderProjects } from './views/projects.js';
import { renderTasks } from './views/tasks.js';
import { renderNotes } from './views/notes.js';
import { renderCalendar } from './views/calendar.js';
import { renderChat } from './views/chat.js';
import { renderSearch } from './views/search.js';
import { renderSustainability } from './views/sustainability.js';
import { renderVault } from './views/vault.js';
import { renderBackups } from './views/backups.js';
import { renderSettings } from './views/settings.js';
import { renderLLM } from './views/llm.js';
import { renderMarketplace } from './views/marketplace.js';
import { renderWorkflows } from './views/workflows.js';
import { renderFocus } from './views/focus.js';
import { renderPalette } from './views/palette.js';
import { renderDashboards } from './views/dashboards.js';
import { renderNlQuery } from './views/nl-query.js';
import { renderAgents } from './views/agents.js';
import { renderLogin, renderRegister } from './views/auth.js';
import { CommandPalette } from './components/CommandPalette.js';
import { Toast } from './components/Toast.js';
import { Modal } from './components/Modal.js';

// Global state
window.NexDesk = { State, api, wsClient, Toast, Modal };

// Protected views (require authentication)
const protectedViews = new Set([
  'dashboard', 'projects', 'tasks', 'notes', 'calendar', 
  'chat', 'search', 'sustainability', 'vault', 'backups', 'settings', 'llm', 'marketplace', 'workflows', 'focus', 'palette', 'dashboards', 'nl-query', 'agents'
]);

// Public views (no auth required)
const publicViews = new Set(['login', 'register']);

// View renderers
const views = {
  dashboard: renderDashboard,
  projects: renderProjects,
  tasks: renderTasks,
  notes: renderNotes,
  calendar: renderCalendar,
  chat: renderChat,
  search: renderSearch,
  sustainability: renderSustainability,
  vault: renderVault,
  backups: renderBackups,
  settings: renderSettings,
  llm: renderLLM,
  marketplace: renderMarketplace,
  workflows: renderWorkflows,
  focus: renderFocus,
  palette: renderPalette,
  dashboards: renderDashboards,
  nlQuery: renderNlQuery,
  agents: renderAgents,
  login: renderLogin,
  register: renderRegister,
};

const viewTitles = {
  dashboard: 'Dashboard',
  projects: 'Projects',
  tasks: 'Tasks',
  notes: 'Notes',
  calendar: 'Calendar',
  chat: 'Rhode AI',
  search: 'Search',
  sustainability: 'Sustainability',
  vault: 'Developer Vault',
  backups: 'Backups',
  settings: 'Settings',
  llm: 'Local LLM',
  agents: 'AI Agents',
  marketplace: 'Plugin Marketplace',
  workflows: 'Workflows',
  nlQuery: 'Natural Language Query',
  focus: 'Focus Mode',
  palette: 'Smart Command Palette',
  dashboards: 'Custom Dashboards',
  login: 'Sign In',
  register: 'Create Account',
};

// DOM elements
const viewContainer = document.getElementById('view-container');
const viewTitle = document.getElementById('view-title');
const sidebar = document.getElementById('sidebar');
const sidebarNav = document.getElementById('sidebar-nav');
const sidebarOverlay = document.getElementById('sidebar-overlay');
const sidebarToggle = document.getElementById('sidebar-toggle');
const sidebarClose = document.getElementById('sidebar-close');
const navItems = document.querySelectorAll('.nav-item');
const themeToggle = document.getElementById('theme-toggle');
const userMenuBtn = document.getElementById('user-menu-btn');
const userMenu = document.getElementById('user-menu');
const userNameEl = document.getElementById('user-name');

// Platform-aware shortcut labels (⌘ on macOS, Ctrl elsewhere)
const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform || '');
const modKeyLabel = isMac ? '⌘' : 'Ctrl';
document.querySelectorAll('#cmd-key, #cmd-key-inline').forEach(el => { el.textContent = modKeyLabel; });

// Initialize
const cmdPalette = new CommandPalette();
const toast = new Toast();

async function init() {
  // Restore session from localStorage
  const savedSession = api.getSession();
  if (savedSession) api.setSession(savedSession);

  // Initialize WebSocket client
  initWSClient();

  // Load theme
  const savedTheme = localStorage.getItem('theme') || 'system';
  applyTheme(savedTheme);

  // Setup command palette
  setupCommandPalette();
  
  // Listen for real-time events
  setupWSListeners();

  // Event listeners
  sidebarToggle?.addEventListener('click', () => toggleSidebar(true));
  sidebarClose?.addEventListener('click', () => toggleSidebar(false));
  sidebarOverlay?.addEventListener('click', () => toggleSidebar(false));

  // The skip link must not go through the hash: this application uses the hash
  // as its router, so "#view-container" would be read as a view name and
  // replace the page instead of skipping the navigation.
  document.querySelector('.skip-link')?.addEventListener('click', (event) => {
    event.preventDefault();
    viewContainer.focus();
    viewContainer.scrollIntoView();
  });

  // Wired once. It used to be attached inside updateUserUI, which runs on every
  // authenticated navigation, so the handler piled up.
  document.getElementById('logout-btn')?.addEventListener('click', handleLogout);

  themeToggle?.addEventListener('click', toggleTheme);

  userMenuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    userMenu.classList.toggle('hidden');
  });
  document.addEventListener('click', () => userMenu?.classList.add('hidden'));

  // Navigation
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const view = item.dataset.view;
      navigate(view);
      toggleSidebar(false);
    });
  });

  // Handle hash changes with auth check
  window.addEventListener('hashchange', () => handleNavigation());

  // Initial auth check and navigation
  await checkAuthAndNavigate();

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      cmdPalette.open();
    }
    if (e.key === 'Escape') {
      cmdPalette.close();
      userMenu?.classList.add('hidden');
    }
  });

  console.log('NexDesk initialized');
}

async function checkAuthAndNavigate() {
  const view = location.hash.slice(1) || 'dashboard';
  
  // If accessing protected view, check auth
  if (protectedViews.has(view)) {
    const authed = await verifyAuth();
    if (!authed) {
      location.hash = 'login';
      return;
    }
  }
  
  // If logged in and accessing login/register, redirect to dashboard
  if (publicViews.has(view)) {
    const authed = await verifyAuth();
    if (authed) {
      location.hash = 'dashboard';
      return;
    }
  }
  
  navigate(view);
}

async function verifyAuth() {
  try {
    const result = await api.me();
    if (result.authenticated) {
      updateUserUI(result.user);
      return true;
    }
  } catch (e) {
    // Not authenticated
  }
  updateUserUI(null);
  return false;
}

function updateUserUI(user) {
  const headerName = document.getElementById('user-name-header');
  if (user) {
    userNameEl.textContent = user.name;
    if (headerName) {
      headerName.textContent = user.name;
      headerName.classList.remove('hidden');
    }
    userMenuBtn?.classList.remove('hidden');
    sidebarNav?.classList.remove('hidden');
  } else {
    userNameEl.textContent = 'Guest';
    if (headerName) headerName.classList.add('hidden');
    // There is no account to act on while signed out, so the menu that only
    // offers Settings and Sign out is hidden with it.
    userMenuBtn?.classList.add('hidden');
    // Every sidebar view requires auth, so hide the whole nav for guests
    sidebarNav?.classList.add('hidden');
  }
}

async function handleNavigation() {
  const view = location.hash.slice(1) || 'dashboard';
  
  // Check auth for protected views
  if (protectedViews.has(view)) {
    const authed = await verifyAuth();
    if (!authed) {
      location.hash = 'login';
      return;
    }
  }
  
  // Redirect logged-in users from auth pages
  if (publicViews.has(view)) {
    const authed = await verifyAuth();
    if (authed) {
      location.hash = 'dashboard';
      return;
    }
  }
  
  navigate(view);
}

async function navigate(view) {
  if (!views[view]) view = 'dashboard';
  location.hash = view;
  const title = viewTitles[view] || 'Dashboard';
  viewTitle.textContent = title;
  document.title = `${title} · NexDesk`;

  // Update active nav item
  document.querySelectorAll('.nav-item').forEach(el => {
    const isActive = el.dataset.view === view;
    el.classList.toggle('is-active', isActive);
    if (isActive) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });

  viewContainer.scrollTop = 0;
  viewContainer.setAttribute('aria-busy', 'true');
  viewContainer.innerHTML = loadingSkeleton();

  try {
    await views[view](viewContainer, State, api);
  } catch (err) {
    console.error(`View ${view} error:`, err);
    renderViewError(err);
  } finally {
    viewContainer.removeAttribute('aria-busy');
  }
}

function loadingSkeleton() {
  return `
    <div class="space-y-6" aria-hidden="true">
      <div class="space-y-2">
        <div class="skeleton h-7 w-48"></div>
        <div class="skeleton h-4 w-72 max-w-full"></div>
      </div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        ${Array.from({ length: 4 }).map(() => '<div class="skeleton h-24 w-full"></div>').join('')}
      </div>
      <div class="skeleton h-64 w-full"></div>
    </div>
  `;
}

function renderViewError(err) {
  viewContainer.innerHTML = `
    <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div class="empty-state-icon">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
      </div>
      <h3>Couldn't load this view</h3>
      <p class="error-detail"></p>
      <button id="retry-view" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
    </div>
  `;
  const detail = viewContainer.querySelector('.error-detail');
  if (detail) detail.textContent = err?.message || 'Something went wrong.';
  viewContainer.querySelector('#retry-view')?.addEventListener('click', () => navigate(location.hash.slice(1) || 'dashboard'));
}

function toggleSidebar(open) {
  if (open) {
    sidebar.classList.remove('-translate-x-full');
    sidebarOverlay?.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  } else {
    sidebar.classList.add('-translate-x-full');
    sidebarOverlay?.classList.add('hidden');
    document.body.style.overflow = '';
  }
}

function toggleTheme() {
  const current = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  localStorage.setItem('theme', next);
}

function applyTheme(theme) {
  if (theme === 'system') {
    theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.getElementById('icon-sun')?.classList.toggle('hidden', theme !== 'dark');
  document.getElementById('icon-moon')?.classList.toggle('hidden', theme !== 'light');
}

function setupWSListeners() {
  wsClient.on('projects', (payload) => {
    if (location.hash === '#projects') {
      // Refresh projects view
      navigate('projects');
    }
    // Could show a toast notification
  });
  
  wsClient.on('tasks', (payload) => {
    if (location.hash === '#tasks') {
      navigate('tasks');
    }
  });
  
  wsClient.on('notes', (payload) => {
    if (location.hash === '#notes') {
      navigate('notes');
    }
  });
  
  wsClient.on('chat', (payload) => {
    if (location.hash === '#chat') {
      // Could refresh chat messages
      console.log('[WS] Chat update:', payload);
    }
  });
  
  wsClient.on('vault', (payload) => {
    if (location.hash === '#vault') {
      navigate('vault');
    }
  });
}

function setupCommandPalette() {
  const commands = [
    { id: 'new-project', label: 'New Project', icon: 'plus', action: () => { navigate('projects'); setTimeout(() => Modal.open('project-form'), 100); } },
    { id: 'new-task', label: 'New Task', icon: 'check-square', action: () => { navigate('tasks'); setTimeout(() => Modal.open('task-form'), 100); } },
    { id: 'new-note', label: 'New Note', icon: 'file-text', action: () => { navigate('notes'); setTimeout(() => Modal.open('note-form'), 100); } },
    { id: 'new-event', label: 'New Calendar Event', icon: 'calendar', action: () => { navigate('calendar'); setTimeout(() => Modal.open('event-form'), 100); } },
    { id: 'search', label: 'Search Workspace', icon: 'search', action: () => navigate('search') },
    { id: 'chat', label: 'Ask Rhode', icon: 'message-square', action: () => navigate('chat') },
    { id: 'dashboard', label: 'Go to Dashboard', icon: 'layout', action: () => navigate('dashboard') },
    { id: 'settings', label: 'Settings', icon: 'settings', action: () => navigate('settings') },
    { id: 'theme', label: 'Toggle Theme', icon: 'sun', action: toggleTheme },
    { id: 'logout', label: 'Sign Out', icon: 'log-out', action: handleLogout },
  ];
  cmdPalette.setCommands(commands);
  document.getElementById('cmd-k-trigger')?.addEventListener('click', () => cmdPalette.open());
}

async function handleLogout() {
  try {
    await api.logout();
  } catch {}
  api.clearSession();
  // Clear anything the session left behind, but keep the theme: it is a
  // display preference, not session data, and signing out should not reset
  // the workspace to light mode.
  const theme = localStorage.getItem('theme');
  localStorage.clear();
  if (theme) localStorage.setItem('theme', theme);
  location.reload();
}

// Start
init();