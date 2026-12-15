// components/CommandPalette.js
export class CommandPalette {
  constructor() {
    this.commands = [];
    this.filtered = [];
    this.selectedIndex = 0;
    this.isOpen = false;
    this.el = document.getElementById('cmd-palette');
    this.input = document.getElementById('cmd-input');
    this.results = document.getElementById('cmd-results');
    this.hint = document.getElementById('cmd-hint');
    this.backdrop = document.getElementById('cmd-backdrop');
    this.bindEvents();
  }

  setCommands(commands) {
    this.commands = commands;
  }

  bindEvents() {
    this.input?.addEventListener('input', () => this.filter(this.input.value));
    this.input?.addEventListener('keydown', (e) => this.onKeydown(e));
    this.backdrop?.addEventListener('click', () => this.close());
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle() { this.isOpen ? this.close() : this.open(); }

  open() {
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.filtered = this.commands;
    this.selectedIndex = 0;
    this.render();
    setTimeout(() => this.input?.focus(), 10);
    document.body.style.overflow = 'hidden';
  }

  close() {
    this.isOpen = false;
    this.el.classList.add('hidden');
    this.input.value = '';
    document.body.style.overflow = '';
  }

  filter(query) {
    const q = query.toLowerCase().trim();
    if (!q) { this.filtered = this.commands; }
    else { this.filtered = this.commands.filter(c => c.label.toLowerCase().includes(q) || c.id.includes(q)); }
    this.selectedIndex = 0;
    this.render();
  }

  onKeydown(e) {
    if (e.key === 'Escape') { this.close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); this.selectedIndex = Math.min(this.selectedIndex + 1, this.filtered.length - 1); this.updateSelection(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.selectedIndex = Math.max(this.selectedIndex - 1, 0); this.updateSelection(); }
    else if (e.key === 'Enter') { e.preventDefault(); this.select(); }
  }

  select() {
    const cmd = this.filtered[this.selectedIndex];
    if (cmd?.action) cmd.action();
    this.close();
  }

  updateSelection() {
    if (!this.results) return;
    this.results.querySelectorAll('.cmd-item').forEach((btn, i) => {
      btn.setAttribute('aria-selected', String(i === this.selectedIndex));
    });
    this.results.querySelector('.cmd-item[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  render() {
    if (!this.results) return;
    if (!this.filtered.length) {
      this.results.innerHTML = `
        <div class="empty-state py-10">
          <div class="empty-state-icon">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          </div>
          <h3>No matching commands</h3>
          <p>Try a different keyword.</p>
        </div>
      `;
    } else {
      this.results.innerHTML = this.filtered.map((cmd, i) => `
        <button class="cmd-item w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-left text-slate-700 dark:text-slate-200" data-index="${i}" role="option" aria-selected="${i === this.selectedIndex}" tabindex="-1">
          <span class="w-5 h-5 flex items-center justify-center flex-shrink-0">${this.icon(cmd.icon)}</span>
          <span class="flex-1 text-[13.5px] font-medium truncate">${cmd.label}</span>
          ${cmd.shortcut ? `<kbd class="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-slate-500">${cmd.shortcut}</kbd>` : ''}
        </button>
      `).join('');
      this.results.querySelectorAll('.cmd-item').forEach((btn, i) => {
        btn.addEventListener('click', () => { this.selectedIndex = i; this.select(); });
        btn.addEventListener('mouseenter', () => { this.selectedIndex = i; this.updateSelection(); });
      });
    }
    this.hint.textContent = this.filtered.length ? `${this.filtered.length} command${this.filtered.length !== 1 ? 's' : ''}` : 'No matches';
  }

  icon(name) {
    const icons = {
      plus: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>',
      checkSquare: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>',
      fileText: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z"/></svg>',
      calendar: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>',
      search: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>',
      messageSquare: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>',
      layout: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"/></svg>',
      settings: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>',
      sun: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>',
      logOut: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>',
    };
    return icons[name] || icons.plus;
  }
}
