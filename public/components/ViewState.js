// components/ViewState.js
/**
 * The shared "this view could not load" state.
 *
 * Every view used to write its own one-line red message, which looked nothing
 * like the empty states beside it and offered no way to retry. This renders the
 * same panel everywhere, and takes the message as text rather than HTML so a
 * server error cannot become markup.
 */
export function renderViewError(container, { title, error, retry } = {}) {
  container.innerHTML = `
    <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div class="empty-state-icon">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
      </div>
      <h3 class="view-error-title"></h3>
      <p class="error-detail"></p>
      ${retry ? '<button class="view-error-retry mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>' : ''}
    </div>
  `;

  const titleEl = container.querySelector('.view-error-title');
  if (titleEl) titleEl.textContent = title || 'This view could not load';
  const detail = container.querySelector('.error-detail');
  if (detail) detail.textContent = error?.message || 'Something went wrong.';
  container.querySelector('.view-error-retry')?.addEventListener('click', retry);
}
