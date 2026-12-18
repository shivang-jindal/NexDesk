// views/sustainability.js
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';
import { buildChartSeries, barLayout } from './chart-utils.js';

const toast = new Toast();
let rangeDays = 30;

export async function renderSustainability(container) {
  try {
    const logs = await api.getSustainability(rangeDays);

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Sustainability</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Track your carbon footprint and energy usage</p>
          </div>
          <button id="new-log-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
            Log Entry
          </button>
        </div>

        <!-- Summary Cards -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          ${summaryCards(logs)}
        </div>

        <!-- Carbon trend -->
        ${chartHTML(logs)}

        <!-- Logs List -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900 dark:text-white">Recent Entries</h3>
            <select id="log-range" class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
              <option value="7" ${rangeDays === 7 ? 'selected' : ''}>Last 7 days</option>
              <option value="30" ${rangeDays === 30 ? 'selected' : ''}>Last 30 days</option>
              <option value="90" ${rangeDays === 90 ? 'selected' : ''}>Last 90 days</option>
            </select>
          </div>
          <div class="divide-y divide-slate-200 dark:divide-slate-700" id="logs-list">
            ${logs.length ? logs.map(logEntry).join('') : '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No sustainability logs yet. Start tracking your impact!</div>'}
          </div>
        </div>
      </div>
    `;

    bindEvents(logs);

  } catch (err) {
    console.error('Sustainability error:', err);
    renderViewError(container, { title: 'Failed to load sustainability', error: err, retry: () => renderSustainability(container) });
  }
}

function chartHTML(logs) {
  const series = buildChartSeries(logs, rangeDays);
  const { max, bars } = barLayout(series);
  const hasData = series.some(s => s.carbon > 0 || s.energy > 0);
  return `
    <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
      <div class="flex items-center justify-between mb-4">
        <h3 class="font-semibold text-slate-900 dark:text-white">Carbon Footprint Trend (Last ${rangeDays} Days)</h3>
        <span class="text-xs text-slate-500 dark:text-slate-400">Peak ${max.toFixed(1)} kg/day</span>
      </div>
      ${hasData ? `
        <svg viewBox="0 0 720 200" role="img" aria-label="Daily carbon footprint for the last ${rangeDays} days" class="w-full h-56">
          ${bars.map(b => `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.width.toFixed(1)}" height="${Math.max(0, b.height).toFixed(1)}" rx="1.5" class="fill-red-400 dark:fill-red-500"><title>${b.date}: ${b.carbon.toFixed(2)} kg CO₂ · ${b.energy.toFixed(2)} kWh</title></rect>`).join('')}
          <line x1="16" y1="184" x2="704" y2="184" class="stroke-slate-300 dark:stroke-slate-600" stroke-width="1"/>
        </svg>
        <div class="flex justify-between text-xs text-slate-500 dark:text-slate-400 mt-1">
          <span>${series[0].date}</span><span>${series[series.length - 1].date}</span>
        </div>
      ` : `<div class="h-48 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">No carbon or energy logged in this range yet.</div>`}
    </div>
  `;
}

function summaryCards(logs) {
  const totalCarbon = logs.reduce((a, b) => a + (b.carbon_footprint || 0), 0);
  const totalEnergy = logs.reduce((a, b) => a + (b.energy_kwh || 0), 0);
  const avgCarbon = logs.length ? (totalCarbon / logs.length).toFixed(2) : 0;
  const daysLogged = logs.length;

  return [
    { label: `Total CO₂ (${rangeDays}d)`, value: `${totalCarbon.toFixed(1)} kg`, icon: 'cloud', color: 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400' },
    { label: `Total Energy (${rangeDays}d)`, value: `${totalEnergy.toFixed(1)} kWh`, icon: 'bolt', color: 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400' },
    { label: 'Daily Avg CO₂', value: `${avgCarbon} kg`, icon: 'chart', color: 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400' },
    { label: 'Days Logged', value: `${daysLogged}`, icon: 'calendar', color: 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400' },
  ].map(c => `
    <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm font-medium text-slate-500 dark:text-slate-400">${c.label}</p>
          <p class="text-2xl font-bold text-slate-900 dark:text-white mt-1">${c.value}</p>
        </div>
        <div class="w-12 h-12 rounded-xl ${c.color} flex items-center justify-center">
          ${iconSVG(c.icon)}
        </div>
      </div>
    </div>
  `).join('');
}

function iconSVG(name) {
  const icons = {
    cloud: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z"/></svg>',
    bolt: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>',
    chart: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>',
    calendar: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>',
  };
  return icons[name] || icons.calendar;
}

function logEntry(l) {
  return `
    <div class="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
      <div class="flex items-center gap-4">
        <div class="w-12 h-12 rounded-xl bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
          <svg class="w-6 h-6 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
        </div>
        <div>
          <p class="font-medium text-slate-900 dark:text-white">${l.date}</p>
          <p class="text-sm text-slate-500 dark:text-slate-400">${l.notes || 'No notes'}</p>
        </div>
      </div>
      <div class="flex items-center gap-4 text-sm">
        <span class="text-slate-600 dark:text-slate-400"><strong>${l.carbon_footprint || 0} kg</strong> CO₂</span>
        <span class="text-slate-600 dark:text-slate-400"><strong>${l.energy_kwh || 0} kWh</strong> energy</span>
        <button class="edit-log p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-500" data-date="${l.date}" aria-label="Edit entry">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
        </button>
        <button class="delete-log p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700 text-red-500" data-date="${l.date}" aria-label="Delete">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
        </button>
      </div>
    </div>
  `;
}

function bindEvents(logs) {
  const newBtn = document.getElementById('new-log-btn');
  const rangeSelect = document.getElementById('log-range');
  const list = document.getElementById('logs-list');
  const rerender = () => renderSustainability(document.getElementById('view-container'));

  const openForm = (log = null) => {
    const isEdit = !!log;
    Modal.open(logFormHTML(log), { title: isEdit ? 'Edit Entry' : 'Log Sustainability', size: 'md' });
    setTimeout(() => {
      const form = document.getElementById('log-form');
      if (log) {
        form.date.value = log.date;
        form.carbon_footprint.value = log.carbon_footprint;
        form.energy_kwh.value = log.energy_kwh;
        form.notes.value = log.notes || '';
      } else {
        form.date.value = new Date().toISOString().split('T')[0];
      }
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
          carbon_footprint: +form.carbon_footprint.value || 0,
          energy_kwh: +form.energy_kwh.value || 0,
          notes: form.notes.value.trim(),
        };
        try {
          if (isEdit) {
            await api.updateSustainability(log.date, data);
          } else {
            await api.logSustainability({ ...data, date: form.date.value });
          }
          toast.success(isEdit ? 'Entry updated' : 'Entry logged');
          Modal.open('');
          rerender();
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());

  rangeSelect?.addEventListener('change', () => {
    rangeDays = +rangeSelect.value;
    rerender();
  });

  list?.querySelectorAll('.edit-log').forEach(btn => {
    btn.addEventListener('click', () => {
      const log = logs.find(l => l.date === btn.dataset.date);
      if (log) openForm(log);
    });
  });

  list?.querySelectorAll('.delete-log').forEach(btn => {
    btn.addEventListener('click', async () => {
      const date = btn.dataset.date;
      const confirmed = await Modal.confirm(`Delete the sustainability entry for ${date.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[ch]))}?`, { title: 'Delete Entry', variant: 'danger' });
      if (!confirmed) return;
      try {
        await api.deleteSustainability(date);
        toast.success('Entry deleted');
        rerender();
      } catch (err) {
        toast.error(err.message);
      }
    });
  });
}

function logFormHTML(log) {
  const isEdit = !!log;
  return `
    <form id="log-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Date *</label>
        <input type="date" name="date" required ${log ? 'readonly' : ''} class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none ${log ? 'opacity-70' : ''}" value="${log?.date || new Date().toISOString().split('T')[0]}">
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Carbon Footprint (kg CO₂)</label>
          <input type="number" name="carbon_footprint" step="0.1" min="0" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${log?.carbon_footprint || ''}" placeholder="e.g., 2.5">
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Energy (kWh)</label>
          <input type="number" name="energy_kwh" step="0.1" min="0" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${log?.energy_kwh || ''}" placeholder="e.g., 5.0">
        </div>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Notes</label>
        <textarea name="notes" rows="3" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="Commute, flight, home energy, etc.">${log?.notes || ''}</textarea>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">${isEdit ? 'Save Changes' : 'Log Entry'}</button>
      </div>
    </form>
  `;
}