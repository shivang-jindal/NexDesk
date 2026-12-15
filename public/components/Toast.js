// components/Toast.js
export class Toast {
  constructor() {
    this.container = document.getElementById('toast-container');
  }

  show(message, type = 'info', duration = 4000) {
    const id = Date.now() + Math.random();
    const icons = {
      success: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
      error: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
      warning: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>',
      info: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    };
    const iconColors = {
      success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
      error: 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400',
      warning: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
      info: 'bg-primary-50 text-primary-600 dark:bg-primary-500/10 dark:text-primary-400',
    };
    const el = document.createElement('div');
    el.id = `toast-${id}`;
    el.className = 'pointer-events-auto flex items-start gap-3 w-[min(22rem,calc(100vw-2rem))] p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg animate-slide-in';
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <span class="flex-shrink-0 p-1.5 rounded-md ${iconColors[type] || iconColors.info}">${icons[type] || icons.info}</span>
      <div class="flex-1 text-[13px] leading-snug text-slate-700 dark:text-slate-200 pt-1">${message}</div>
      <button class="flex-shrink-0 p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Dismiss">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    `;
    el.querySelector('button').addEventListener('click', () => this.dismiss(id));
    this.container.appendChild(el);
    if (duration > 0) setTimeout(() => this.dismiss(id), duration);
    return id;
  }

  success(msg, d) { return this.show(msg, 'success', d); }
  error(msg, d) { return this.show(msg, 'error', d); }
  warning(msg, d) { return this.show(msg, 'warning', d); }
  info(msg, d) { return this.show(msg, 'info', d); }

  dismiss(id) {
    const el = document.getElementById(`toast-${id}`);
    if (el) {
      el.style.animation = 'slideOut 150ms ease-in forwards';
      setTimeout(() => el.remove(), 150);
    }
  }
}

// Toast animations
if (!document.getElementById('toast-style')) {
  const style = document.createElement('style');
  style.id = 'toast-style';
  style.textContent = `
    @keyframes slideIn { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
    @keyframes slideOut { from { opacity: 1; transform: translateY(0); } to { opacity: 0; transform: translateY(6px); } }
    .animate-slide-in { animation: slideIn 180ms ease-out; }
  `;
  document.head.appendChild(style);
}
