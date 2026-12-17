// components/Modal.js
const openModals = [];

const focusableSelector = [
  'a[href]', 'button:not([disabled])', 'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function escapeHtml(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function syncBodyScrollLock() {
  document.body.style.overflow = openModals.length ? 'hidden' : '';
}

export class Modal {
  static open(content, options = {}) {
    // Views call Modal.open('') to dismiss the current modal.
    if (content === '' || content === null || content === undefined) {
      Modal.closeAll();
      return { close: () => {}, element: null };
    }

    const { title, size = 'md', onClose, destroyOnClose = true } = options;
    const safeTitle = title ? escapeHtml(title) : '';
    const sizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-5xl' };
    const id = `modal-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const titleId = `${id}-title`;
    const previouslyFocused = document.activeElement;

    const overlay = document.createElement('div');
    overlay.id = id;
    overlay.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm';
    overlay.innerHTML = `
      <div role="dialog" aria-modal="true" ${title ? `aria-labelledby="${titleId}"` : 'aria-label="Dialog"'}
           class="w-full ${sizes[size]} bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 animate-modal-in max-h-[90vh] flex flex-col">
        ${title ? `
          <div class="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 sticky top-0 bg-white/95 dark:bg-slate-800/95 backdrop-blur z-10 rounded-t-xl">
            <h3 id="${titleId}" class="text-[15px] font-semibold text-slate-900 dark:text-white">${safeTitle}</h3>
            <button class="modal-close p-1.5 -mr-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200" aria-label="Close">
              <svg class="w-4.5 h-4.5" style="width:18px;height:18px" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>
        ` : ''}
        <div class="modal-body flex-1 overflow-y-auto scrollbar-thin p-5">${content}</div>
      </div>
    `;

    let closed = false;
    let keydownHandler = null;
    const close = () => {
      if (closed) return;
      closed = true;
      if (keydownHandler) document.removeEventListener('keydown', keydownHandler);
      const index = openModals.indexOf(entry);
      if (index !== -1) openModals.splice(index, 1);
      overlay.style.animation = 'fadeOut 150ms ease-in forwards';
      overlay.firstElementChild.style.animation = 'modalOut 150ms ease-in forwards';
      setTimeout(() => {
        if (destroyOnClose) overlay.remove();
        syncBodyScrollLock();
        if (previouslyFocused instanceof HTMLElement && document.contains(previouslyFocused)) {
          previouslyFocused.focus();
        }
        if (onClose) onClose();
      }, 150);
    };

    const entry = { overlay, close };
    openModals.push(entry);

    overlay.querySelector('.modal-close')?.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
      // Cancel buttons are markup-only in most forms; dismiss the dialog.
      if (e.target.closest('.modal-cancel')) close();
    });

    const onKeydown = (e) => {
      if (openModals[openModals.length - 1] !== entry) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [...overlay.querySelectorAll(focusableSelector)]
          .filter(el => el.offsetParent !== null || el === document.activeElement);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    keydownHandler = onKeydown;
    document.addEventListener('keydown', onKeydown);

    document.body.appendChild(overlay);
    syncBodyScrollLock();

    // Move focus into the dialog: first form control, otherwise first focusable element.
    requestAnimationFrame(() => {
      const preferred = overlay.querySelector('input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
      const focusTarget = preferred || overlay.querySelector(focusableSelector) || overlay.querySelector('.modal-body');
      focusTarget?.focus?.();
    });

    return { close: entry.close, element: overlay };
  }

  static closeAll() {
    [...openModals].forEach(entry => entry.close());
  }

  static confirm(message, options = {}) {
    return new Promise((resolve) => {
      const { title = 'Confirm', confirmText = 'Confirm', cancelText = 'Cancel', variant = 'danger' } = options;
      const colors = { danger: 'bg-red-600 hover:bg-red-700', primary: 'bg-primary-600 hover:bg-primary-700', secondary: 'bg-slate-600 hover:bg-slate-700' };
      const content = `
        <p class="text-sm leading-relaxed text-slate-600 dark:text-slate-300">${message}</p>
        <div class="flex justify-end gap-3 mt-6">
          <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">${cancelText}</button>
          <button class="modal-confirm px-4 py-2 rounded-lg text-sm font-medium text-white ${colors[variant]}">${confirmText}</button>
        </div>
      `;
      const { close } = Modal.open(content, { title, size: 'sm', onClose: () => resolve(false) });
      setTimeout(() => {
        document.querySelector('.modal-confirm')?.addEventListener('click', () => { close(); resolve(true); });
        document.querySelector('.modal-cancel')?.addEventListener('click', () => { close(); resolve(false); });
      }, 0);
    });
  }

  static prompt(message, defaultValue = '', options = {}) {
    return new Promise((resolve) => {
      const { title = 'Input', confirmText = 'OK', cancelText = 'Cancel', type = 'text' } = options;
      const escape = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const isTextarea = type === 'textarea';
      const field = isTextarea
        ? `<textarea rows="6" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white font-mono text-sm focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" id="modal-prompt-input">${escape(defaultValue)}</textarea>`
        : `<input type="${escape(type)}" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${escape(defaultValue)}" id="modal-prompt-input">`;
      const content = `
        <p class="text-sm text-slate-600 dark:text-slate-300 mb-4">${message}</p>
        ${field}
        <div class="flex justify-end gap-3 mt-5">
          <button class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">${cancelText}</button>
          <button class="modal-confirm px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${confirmText}</button>
        </div>
      `;
      const { close, element } = Modal.open(content, { title, size: 'sm', onClose: () => resolve(null) });
      setTimeout(() => {
        const input = element.querySelector('#modal-prompt-input');
        input?.focus();
        // Enter submits a single-line prompt; in a textarea it inserts a newline.
        if (!isTextarea) input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { close(); resolve(input.value); } });
        element.querySelector('.modal-confirm')?.addEventListener('click', () => { close(); resolve(input?.value ?? ''); });
        element.querySelector('.modal-cancel')?.addEventListener('click', () => { close(); resolve(null); });
      }, 0);
    });
  }
}

// Modal animations
if (!document.getElementById('modal-style')) {
  const style = document.createElement('style');
  style.id = 'modal-style';
  style.textContent = `
    @keyframes modalIn { from { opacity: 0; transform: scale(0.97) translateY(12px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    @keyframes modalOut { from { opacity: 1; transform: scale(1) translateY(0); } to { opacity: 0; transform: scale(0.97) translateY(8px); } }
    @keyframes fadeOut { from { opacity: 1; } to { opacity: 0; } }
    .animate-modal-in { animation: modalIn 150ms ease-out; }
  `;
  document.head.appendChild(style);
}
