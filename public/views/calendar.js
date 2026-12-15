// views/calendar.js
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderCalendar(container) {
  try {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const events = await api.getEvents({ start: startOfMonth.getTime(), end: endOfMonth.getTime() });

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 class="text-2xl font-semibold text-slate-900 dark:text-white">Calendar</h2>
            <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">Schedule and manage your events</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800">
              <button id="prev-month" class="p-2 rounded-l-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Previous month">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg>
              </button>
              <span id="current-month" class="px-2 py-2 text-center text-[13px] font-semibold text-slate-900 dark:text-white min-w-[150px]"></span>
              <button id="next-month" class="p-2 rounded-r-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700" aria-label="Next month">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/></svg>
              </button>
            </div>
            <button id="today-btn" class="px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-[13px] font-medium text-slate-700 dark:text-slate-200">Today</button>
            <button id="new-event-btn" class="px-3.5 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-[13px] flex items-center gap-2">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
              New Event
            </button>
          </div>
        </div>

        <div class="grid lg:grid-cols-4 gap-6">
          <!-- Month View -->
          <div class="lg:col-span-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div id="calendar-grid" class="p-4"></div>
          </div>

          <!-- Upcoming Events List -->
          <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
            <div class="p-4 border-b border-slate-200 dark:border-slate-700">
              <h3 class="font-semibold text-slate-900 dark:text-white">Upcoming Events</h3>
            </div>
            <div class="divide-y divide-slate-200 dark:divide-slate-700" id="upcoming-list">
              ${renderUpcomingList(events)}
            </div>
          </div>
        </div>
      </div>
    `;

    renderMonthView(now, events);
    bindEvents(events);

  } catch (err) {
    console.error('Calendar error:', err);
    container.innerHTML = `
      <div class="empty-state max-w-lg mx-auto mt-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div class="empty-state-icon">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
        </div>
        <h3>Failed to load calendar</h3>
        <p class="error-detail"></p>
        <button id="calendar-retry" class="mt-4 px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg text-sm font-medium">Try again</button>
      </div>
    `;
    const detail = container.querySelector('.error-detail');
    if (detail) detail.textContent = err?.message || 'Something went wrong.';
    container.querySelector('#calendar-retry')?.addEventListener('click', () => renderCalendar(container));
  }
}

function renderMonthView(date, events) {
  const grid = document.getElementById('calendar-grid');
  const monthLabel = document.getElementById('current-month');
  if (!grid || !monthLabel) return;

  monthLabel.textContent = date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  const startDay = firstDay.getDay(); // 0 = Sunday
  const daysInMonth = lastDay.getDate();
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Group events by day
  const eventsByDay = {};
  events.forEach(e => {
    const d = new Date(e.start_time);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!eventsByDay[key]) eventsByDay[key] = [];
    eventsByDay[key].push(e);
  });

  let html = `
    <div class="grid grid-cols-7 gap-0.5 mb-1">
      ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => `<div class="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 py-2">${d}</div>`).join('')}
    </div>
    <div class="grid grid-cols-7 gap-0.5">
  `;

  // Leading empty cells
  for (let i = 0; i < startDay; i++) {
    html += `<div class="aspect-square"></div>`;
  }

  // Days
  for (let day = 1; day <= daysInMonth; day++) {
    const current = new Date(date.getFullYear(), date.getMonth(), day);
    const key = `${current.getFullYear()}-${current.getMonth()}-${day}`;
    const dayEvents = eventsByDay[key] || [];
    const isToday = current.getTime() === today.getTime();
    const isCurrentMonth = current.getMonth() === date.getMonth();

    html += `
      <div class="calendar-day aspect-square relative p-1.5 rounded-lg border border-transparent cursor-pointer transition-colors ${isToday ? 'bg-primary-50 dark:bg-primary-500/10 ring-1 ring-primary-200 dark:ring-primary-500/30' : 'hover:bg-slate-50 dark:hover:bg-slate-700/40 hover:border-slate-200 dark:hover:border-slate-700'} ${!isCurrentMonth ? 'text-slate-300 dark:text-slate-600' : ''}" data-date="${key}">
        <span class="text-[13px] font-medium ${isToday ? 'text-primary-600 dark:text-primary-400' : 'text-slate-900 dark:text-white'}">${day}</span>
        <div class="mt-1 space-y-0.5 max-h-32 overflow-hidden">
          ${dayEvents.slice(0, 3).map(e => `
            <div class="text-[10px] leading-tight px-1 py-0.5 rounded truncate cursor-pointer hover:opacity-80" style="background:${e.color}1a; color:${e.color}; border:1px solid ${e.color}33" title="${e.title}">
              ${e.title}
            </div>
          `).join('')}
          ${dayEvents.length > 3 ? `<div class="text-[10px] text-center text-slate-500">+${dayEvents.length - 3} more</div>` : ''}
        </div>
      </div>
    `;
  }

  html += `</div>`;
  grid.innerHTML = html;

  // Click day to add event
  grid.querySelectorAll('.calendar-day').forEach(day => {
    day.addEventListener('click', (e) => {
      if (e.target.classList.contains('calendar-day') || e.target.tagName === 'SPAN') {
        const dateStr = day.dataset.date;
        openEventForm(null, dateStr);
      }
    });
  });
}

function renderUpcomingList(events) {
  const now = Date.now();
  const upcoming = events.filter(e => e.start_time >= now).sort((a, b) => a.start_time - b.start_time).slice(0, 10);
  if (!upcoming.length) return `
    <div class="empty-state">
      <div class="empty-state-icon">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
      </div>
      <h3>No upcoming events</h3>
      <p>Schedule something and it will show up here.</p>
    </div>
  `;
  return upcoming.map(e => `
    <div class="px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 flex items-start gap-3 transition-colors" data-id="${e.id}">
      <div class="w-9 h-9 rounded-lg flex items-center justify-center text-white text-[13px] font-semibold flex-shrink-0" style="background:${e.color}">${new Date(e.start_time).getDate()}</div>
      <div class="flex-1 min-w-0">
        <p class="text-[13px] font-medium text-slate-900 dark:text-white truncate">${e.title}</p>
        <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${formatDateTime(e.start_time, e.end_time, e.all_day)}</p>
      </div>
      <button class="delete-event p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" data-id="${e.id}" aria-label="Delete event">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
      </button>
    </div>
  `).join('');
}

function formatDateTime(start, end, allDay) {
  const s = new Date(start);
  const e = new Date(end);
  if (allDay) return `${s.toLocaleDateString()} (All day)`;
  if (s.toDateString() === e.toDateString()) {
    return `${s.toLocaleDateString()} ${s.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${e.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  return `${s.toLocaleDateString()} ${s.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${e.toLocaleDateString()} ${e.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString();
}

function bindEvents(events) {
  const newBtn = document.getElementById('new-event-btn');
  const prevBtn = document.getElementById('prev-month');
  const nextBtn = document.getElementById('next-month');
  const todayBtn = document.getElementById('today-btn');
  const upcomingList = document.getElementById('upcoming-list');

  let currentDate = new Date();

  const openForm = (event = null, defaultDate = null) => {
    const isEdit = !!event;
    Modal.open(eventFormHTML(event), { title: isEdit ? 'Edit Event' : 'New Event', size: 'md' });
    setTimeout(() => {
      const form = document.getElementById('event-form');
      if (event) {
        form.title.value = event.title;
        form.description.value = event.description || '';
        form.start_time.value = new Date(event.start_time).toISOString().slice(0, 16);
        form.end_time.value = new Date(event.end_time).toISOString().slice(0, 16);
        form.all_day.checked = event.all_day;
        form.color.value = event.color;
      } else if (defaultDate) {
        const d = new Date(defaultDate);
        d.setHours(9, 0, 0, 0);
        form.start_time.value = d.toISOString().slice(0, 16);
        d.setHours(10, 0, 0, 0);
        form.end_time.value = d.toISOString().slice(0, 16);
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          title: form.title.value.trim(),
          description: form.description.value.trim(),
          start_time: new Date(form.start_time.value).getTime(),
          end_time: new Date(form.end_time.value).getTime(),
          all_day: form.all_day.checked,
          color: form.color.value,
        };
        if (!data.title) return toast.error('Title is required');
        if (data.end_time <= data.start_time && !data.all_day) return toast.error('End time must be after start time');
        try {
          if (isEdit) {
            await api.updateEvent(event.id, data);
            toast.success('Event updated');
          } else {
            await api.createEvent(data);
            toast.success('Event created');
          }
          Modal.open('');
          renderCalendar(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());
  todayBtn?.addEventListener('click', () => { currentDate = new Date(); renderCalendar(document.getElementById('view-container')); });
  prevBtn?.addEventListener('click', () => { currentDate.setMonth(currentDate.getMonth() - 1); renderCalendar(document.getElementById('view-container')); });
  nextBtn?.addEventListener('click', () => { currentDate.setMonth(currentDate.getMonth() + 1); renderCalendar(document.getElementById('view-container')); });

  upcomingList?.querySelectorAll('.delete-event').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = +btn.dataset.id;
      const confirmed = await Modal.confirm('Delete this event?', { title: 'Delete Event', variant: 'danger' });
      if (confirmed) {
        try {
          await api.deleteEvent(id);
          toast.success('Event deleted');
          renderCalendar(document.getElementById('view-container'));
        } catch (err) {
          toast.error(err.message);
        }
      }
    });
  });
}

function eventFormHTML(event) {
  const isEdit = !!event;
  return `
    <form id="event-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Title *</label>
        <input type="text" name="title" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${event?.title || ''}" placeholder="Event title">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
        <textarea name="description" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="Details...">${event?.description || ''}</textarea>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">Start *</label>
          <input type="datetime-local" name="start_time" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${event ? new Date(event.start_time).toISOString().slice(0, 16) : ''}">
        </div>
        <div>
          <label class="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">End *</label>
          <input type="datetime-local" name="end_time" required class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${event ? new Date(event.end_time).toISOString().slice(0, 16) : ''}">
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <input type="checkbox" name="all_day" id="all_day" class="w-4 h-4 text-primary-600 border-slate-300 rounded focus:ring-primary-500" ${event?.all_day ? 'checked' : ''}>
        <label for="all_day" class="text-[13px] text-slate-700 dark:text-slate-300">All day</label>
        <label class="block text-[13px] font-medium text-slate-700 dark:text-slate-300 ml-4">Color</label>
        <input type="color" name="color" class="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer" value="${event?.color || '#3b82f6'}">
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Create Event'}</button>
      </div>
    </form>
  `;
}