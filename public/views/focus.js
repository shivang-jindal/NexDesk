// views/focus.js — Focus Mode View
import { renderViewError } from '../components/ViewState.js';
import { api } from '../api.js';
import { Modal } from '../components/Modal.js';
import { Toast } from '../components/Toast.js';

const toast = new Toast();

export async function renderFocus(container) {
  try {
    const [sessionTypes, stats, recentSessions, analytics, sounds] = await Promise.all([
      api.getFocusSessionTypes(),
      api.getFocusStats(),
      api.getFocusSessions({ limit: 10 }),
      api.getFocusAnalytics(7).catch(() => []),
      api.getFocusSounds().catch(() => []),
    ]);

    const currentRow = recentSessions.find(s => s.status === 'active' || s.status === 'paused') || null;
    const currentSession = currentRow ? await api.getFocusSession(currentRow.id).catch(() => null) : null;

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 class="text-2xl font-bold text-slate-900 dark:text-white">Focus Mode</h2>
            <p class="text-slate-500 dark:text-slate-400 mt-1">Pomodoro sessions with a server-synced countdown, phase skipping, and focus analytics</p>
          </div>
          <button id="new-session-btn" class="px-4 py-2 bg-primary-600 hover:bg-primary-700 text-white rounded-lg font-medium text-sm flex items-center gap-2">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"/></svg>
            New Session
          </button>
        </div>

        <!-- Stats -->
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-4">
          ${renderStatCard('Total Sessions', stats.totalSessions, 'clock', 'primary')}
          ${renderStatCard('Completed', stats.completedSessions, 'check-circle', 'green')}
          ${renderStatCard('Work Time', formatDuration(stats.totalWorkTime), 'timer', 'amber')}
          ${renderStatCard('Streak', `${stats.currentStreak} days`, 'flame', 'red')}
          ${renderStatCard('Avg Session', formatDuration(stats.avgSessionLength), 'bar-chart', 'blue')}
        </div>

        <!-- Active Session -->
        <div id="active-session-container" class="hidden">
          <div id="active-session" class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          </div>
        </div>

        <!-- Session Types -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Session Types</h3>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" id="session-types">
            ${Object.entries(sessionTypes).map(([key, type]) => sessionTypeCard(key, type)).join('')}
          </div>
        </div>

        <!-- Recent Sessions -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div class="p-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900 dark:text-white">Recent Sessions</h3>
            <span class="text-sm text-slate-500 dark:text-slate-400">Last ${recentSessions.length || 0}</span>
          </div>
          <div class="divide-y divide-slate-200 dark:divide-slate-700" id="recent-sessions">
            ${recentSessions.length ? recentSessions.map(s => sessionHistoryItem(s)).join('') : '<div class="p-8 text-center text-slate-500 dark:text-slate-400">No sessions yet. Start your first focus session!</div>'}
          </div>
        </div>

        <!-- Analytics Chart -->
        <div class="bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
          <h3 class="font-semibold text-slate-900 dark:text-white mb-4">Focus Time — Last 7 Days</h3>
          ${focusChart(analytics)}
        </div>
      </div>
    `;

    bindEvents(sessionTypes, currentSession, sounds);

  } catch (err) {
    console.error('Focus error:', err);
    renderViewError(container, { title: 'Failed to load focus', error: err, retry: () => renderFocus(container) });
  }
}

function renderStatCard(label, value, icon, color) {
  const colors = {
    primary: 'bg-primary-100 dark:bg-primary-900/30 text-primary-600 dark:text-primary-400',
    green: 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400',
    amber: 'bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400',
    red: 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400',
    blue: 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400',
  };
  
  const icons = {
    clock: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    'check-circle': '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    timer: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    flame: '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 4-5 4-5s4 3 4 5 2 3.657 4.343 5.343z"/></svg>',
    'bar-chart': '<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg>',
  };

  return `
    <div class="stat-card bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5">
      <div class="flex items-center justify-between">
        <div>
          <p class="text-sm font-medium text-slate-500 dark:text-slate-400">${label}</p>
          <p class="text-3xl font-bold text-slate-900 dark:text-white mt-1">${value}</p>
        </div>
        <div class="w-12 h-12 rounded-xl ${colors[color]} flex items-center justify-center">
          ${icons[icon]}
        </div>
      </div>
    </div>
  `;
}

function sessionTypeCard(key, type) {
  const timing = type.workDuration > 0
    ? `${type.workDuration / 60}min work • ${type.breakDuration / 60}min break`
    : `${type.breakDuration / 60}min break`;
  return `
    <button class="session-type-btn bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition text-left" data-type="${key}">
      <div class="flex items-center gap-3 mb-3">
        <div class="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
        </div>
        <h4 class="font-semibold text-slate-900 dark:text-white">${type.name}</h4>
      </div>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-3">${timing}</p>
      <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>${type.cycles || 1} cycles</span>
        ${type.longBreakDuration && type.workDuration > 0 ? `<span>• Long break: ${type.longBreakDuration / 60}min</span>` : ''}
      </div>
    </button>
  `;
}

function sessionHistoryItem(s) {
  const statusColors = {
    completed: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400',
    cancelled: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400',
    active: 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400',
    paused: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400',
  };
  
  const phaseIcons = {
    work: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    break: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
    long_break: '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>',
  };

  return `
    <div class="p-4 hover:bg-slate-50 dark:hover:bg-slate-700/50 flex items-center justify-between gap-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-slate-500">
          ${phaseIcons[s.phase] || phaseIcons.work}
        </div>
        <div>
          <p class="font-medium text-slate-900 dark:text-white">${s.type.replace('_', ' ')}</p>
          <p class="text-sm text-slate-500 dark:text-slate-400">${formatDate(s.created_at)} • ${s.current_cycle}/${s.cycles} cycles</p>
        </div>
      </div>
      <div class="flex items-center gap-3">
        <span class="text-sm px-2 py-1 rounded ${statusColors[s.status] || 'bg-slate-100 text-slate-700'}">${s.status}</span>
        <span class="text-sm text-slate-500 dark:text-slate-400">${formatDuration(s.total_work_time)} work</span>
      </div>
    </div>
  `;
}

function focusChart(analytics) {
  const days = 7;
  const byDate = new Map((analytics || []).map(row => [row.date, row]));
  const series = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
    const row = byDate.get(date);
    const seconds = (row?.total_work_time || 0) + (row?.total_break_time || 0);
    series.push({ date, minutes: Math.round(seconds / 60) });
  }
  const max = Math.max(1, ...series.map(entry => entry.minutes));
  return `
    <div class="flex items-end gap-2 h-40" role="img" aria-label="Focus minutes per day for the last 7 days">
      ${series.map(entry => `
        <div class="flex-1 flex flex-col items-center justify-end gap-1 h-full" title="${entry.date}: ${entry.minutes} focus minutes">
          <span class="text-[10px] text-slate-500 dark:text-slate-400">${entry.minutes}</span>
          <div class="w-full rounded-t bg-primary-500 dark:bg-primary-400" style="height:${Math.max(2, Math.round((entry.minutes / max) * 120))}px"></div>
          <span class="text-[10px] text-slate-400">${entry.date.slice(5)}</span>
        </div>
      `).join('')}
    </div>
    ${series.every(entry => entry.minutes === 0) ? '<p class="text-center text-sm text-slate-500 dark:text-slate-400 mt-3">No focus time recorded in the last 7 days.</p>' : ''}
  `;
}

function formatDuration(seconds) {
  if (!seconds) return '0m';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function formatDate(ts) {
  if (!ts) return 'Never';
  // focus_sessions.created_at is stored in seconds by SQLite.
  const d = new Date(Number(ts) * 1000);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff/3600000)}h ago`;
  if (diff < 604800000) return `${Math.floor(diff/86400000)}d ago`;
  return d.toLocaleDateString();
}

function bindEvents(sessionTypes, currentSession, sounds = []) {
  const container = document.getElementById('view-container');
  const activeContainer = document.getElementById('active-session-container');
  const activeSession = document.getElementById('active-session');
  const newBtn = document.getElementById('new-session-btn');
  const playableSounds = sounds.filter(sound => sound.id !== 'none');

  let active = null;   // latest server session
  let endsAt = null;   // local deadline derived from the server's remainingMs
  let tickTimer = null;
  let syncTimer = null;
  let syncing = false;
  let disposed = false; // the view was left: never re-render over another view
  let audio = null;
  let soundMuted = false;

  const stopTimers = () => {
    if (tickTimer) clearInterval(tickTimer);
    if (syncTimer) clearInterval(syncTimer);
    tickTimer = syncTimer = null;
  };

  const soundFor = (id) => playableSounds.find(sound => sound.id === id);
  const stopAudio = () => {
    if (audio) {
      audio.pause();
      audio.src = '';
      audio = null;
    }
  };
  const updateSoundButton = () => {
    const btn = document.getElementById('sound-btn');
    if (btn) btn.textContent = audio && !audio.paused ? 'Mute' : 'Play sound';
  };
  const ensureAudio = () => {
    if (!active || active.ambient_sound === 'none') return null;
    const entry = soundFor(active.ambient_sound);
    if (!entry) return null;
    if (!audio) {
      audio = new Audio(entry.file);
      audio.loop = true;
      audio.volume = Math.min(1, Math.max(0, Number(active.sound_volume) || entry.volume || 0.3));
    }
    return audio;
  };
  const playAudio = async () => {
    if (soundMuted) return;
    const el = ensureAudio();
    if (!el) return;
    try {
      await el.play();
    } catch {
      toast.info('The browser blocked autoplay. Use the sound button to start it.');
    }
    updateSoundButton();
  };
  const pauseAudio = () => {
    audio?.pause();
    updateSoundButton();
  };

  // Leaving the view must not leave ambient audio or the sync pollers running
  // in the background: both are re-created when the view is opened again.
  window.addEventListener('hashchange', () => {
    disposed = true;
    stopTimers();
    stopAudio();
  }, { once: true });

  const openForm = (initialType = 'pomodoro') => {
    const type = sessionTypes[initialType] ? initialType : 'pomodoro';
    Modal.open(sessionFormHTML(type, sessionTypes[type], playableSounds), { title: 'Start Focus Session', size: 'lg' });
    setTimeout(() => {
      const form = document.getElementById('focus-session-form');
      if (!form) return;
      const applyType = () => {
        const config = sessionTypes[form.elements.type.value] || sessionTypes.pomodoro;
        form.elements.workDuration.value = Math.round(config.workDuration / 60);
        form.elements.breakDuration.value = Math.round(config.breakDuration / 60);
        form.elements.cycles.value = config.cycles || 1;
      };
      form.elements.type.addEventListener('change', applyType);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const data = {
          type: fd.get('type'),
          workDuration: parseInt(fd.get('workDuration'), 10) * 60,
          breakDuration: parseInt(fd.get('breakDuration'), 10) * 60,
          cycles: parseInt(fd.get('cycles'), 10),
          notes: fd.get('notes'),
          ambientSound: fd.get('ambientSound') || 'none',
          soundVolume: Number(fd.get('soundVolume') ?? 0.3),
        };
        try {
          const session = await api.startFocusSession(data);
          Modal.open('');
          toast.success('Focus session started');
          adopt(session);
        } catch (err) {
          toast.error(err.message);
        }
      });
    }, 0);
  };

  newBtn?.addEventListener('click', () => openForm());

  container.querySelectorAll('.session-type-btn').forEach(btn => {
    btn.addEventListener('click', () => openForm(btn.dataset.type));
  });

  // Adopt a server session: the countdown is anchored to the server's
  // remainingMs and reconciled every 5 seconds, so reloads and multiple tabs
  // show the same time remaining.
  function adopt(session) {
    if (!session || session.status === 'completed' || session.status === 'cancelled') {
      finish();
      return;
    }
    active = session;
    endsAt = Date.now() + Math.max(0, session.remainingMs ?? 0);
    activeContainer.classList.remove('hidden');
    renderActive();
    if (session.status === 'paused') pauseAudio();
    else playAudio();
    stopTimers();
    tickTimer = setInterval(tick, 1000);
    syncTimer = setInterval(syncSession, 5000);
    tick();
  }

  async function syncSession() {
    if (!active || syncing) return;
    syncing = true;
    try {
      const fresh = await api.getFocusSession(active.id);
      if (disposed) return;
      if (!fresh || fresh.status === 'completed' || fresh.status === 'cancelled') return finish();
      const phaseChanged = fresh.phase !== active.phase || fresh.current_cycle !== active.current_cycle;
      active = fresh;
      endsAt = Date.now() + Math.max(0, fresh.remainingMs ?? 0);
      if (fresh.status === 'paused') pauseAudio();
      else if (!soundMuted && (!audio || audio.paused)) playAudio();
      if (phaseChanged) {
        renderActive();
        toast.info(`Now: ${phaseLabel(fresh.phase)}`);
      } else {
        updateMeta();
      }
      tick();
    } catch {
      // Session disappeared (deleted DB, server restart with a new DB): stop cleanly.
      finish();
    } finally {
      syncing = false;
    }
  }

  function tick() {
    if (!active || active.status === 'paused') return;
    const leftMs = Math.max(0, endsAt - Date.now());
    const secondsLeft = Math.ceil(leftMs / 1000);
    const display = document.getElementById('countdown-display');
    if (display) display.textContent = formatClock(secondsLeft);
    const progress = document.getElementById('phase-progress');
    if (progress) {
      const total = active.phaseDurationMs || 0;
      const elapsed = total ? Math.max(0, total - leftMs) : 0;
      progress.style.width = `${total ? Math.min(100, Math.round((elapsed / total) * 100)) : 0}%`;
    }
    if (leftMs <= 0) syncSession();
  }

  function soundLabel(id) {
    if (!id || id === 'none') return 'None';
    return soundFor(id)?.name || id;
  }

  function updateMeta() {
    const meta = document.getElementById('active-session-meta');
    if (meta && active) {
      meta.innerHTML = `
        <span>Cycle ${active.current_cycle}/${active.cycles}</span>
        <span>Sound: ${soundLabel(active.ambient_sound)}</span>
        <span class="capitalize">${active.status}</span>
      `;
    }
    const pauseBtn = document.getElementById('pause-btn');
    if (pauseBtn && active) pauseBtn.textContent = active.status === 'paused' ? 'Resume' : 'Pause';
  }

  function renderActive() {
    if (!active) return;
    const paused = active.status === 'paused';
    const phaseColors = { work: 'bg-red-500', break: 'bg-green-500', long_break: 'bg-blue-500' };

    activeSession.innerHTML = `
      <div class="text-center">
        <div class="inline-flex items-center gap-2 mb-4">
          <span class="px-3 py-1 rounded-full text-sm font-medium ${phaseColors[active.phase] || 'bg-red-500'} text-white">
            ${phaseLabel(active.phase)}
          </span>
          ${paused ? '<span class="px-3 py-1 rounded-full text-sm font-medium bg-amber-500 text-white">Paused</span>' : ''}
        </div>
        <div class="text-6xl font-mono font-bold text-slate-900 dark:text-white mb-4" id="countdown-display">${formatClock(Math.ceil((active.remainingMs || 0) / 1000))}</div>
        <div class="w-full max-w-md mx-auto h-2 bg-slate-100 dark:bg-slate-700 rounded-full mb-6 overflow-hidden">
          <div id="phase-progress" class="h-full bg-primary-500 transition-all" style="width: ${progressPercent(active)}%"></div>
        </div>
        <div class="flex items-center justify-center gap-4 mb-6 flex-wrap">
          <button id="pause-btn" class="px-6 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl font-medium text-lg">${paused ? 'Resume' : 'Pause'}</button>
          <button id="skip-btn" class="px-6 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl font-medium text-lg">Skip</button>
          <button id="complete-btn" class="px-6 py-3 bg-primary-100 dark:bg-primary-900/30 hover:bg-primary-200 dark:hover:bg-primary-800 rounded-xl font-medium text-lg text-primary-700 dark:text-primary-300">Complete</button>
          <button id="cancel-btn" class="px-6 py-3 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-800 rounded-xl font-medium text-lg text-red-600 dark:text-red-400">Cancel</button>
          ${active.ambient_sound && active.ambient_sound !== 'none' && soundFor(active.ambient_sound) ? '<button id="sound-btn" class="px-6 py-3 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 rounded-xl font-medium text-lg">Play sound</button>' : ''}
        </div>
        <div class="flex items-center justify-center gap-6 text-sm text-slate-500 dark:text-slate-400" id="active-session-meta">
          <span>Cycle ${active.current_cycle}/${active.cycles}</span>
          <span>Sound: ${soundLabel(active.ambient_sound)}</span>
          <span class="capitalize">${active.status}</span>
        </div>
      </div>
    `;

    document.getElementById('pause-btn')?.addEventListener('click', async () => {
      try {
        const updated = active.status === 'paused'
          ? await api.resumeFocusSession(active.id)
          : await api.pauseFocusSession(active.id);
        adopt(updated);
      } catch (err) {
        toast.error(err.message);
      }
    });

    document.getElementById('skip-btn')?.addEventListener('click', async () => {
      try {
        const updated = await api.skipFocusPhase(active.id);
        adopt(updated);
      } catch (err) {
        toast.error(err.message);
      }
    });

    document.getElementById('complete-btn')?.addEventListener('click', async () => {
      try {
        await api.completeFocusSession(active.id);
        toast.success('Session completed');
        finish();
      } catch (err) {
        toast.error(err.message);
      }
    });

    document.getElementById('cancel-btn')?.addEventListener('click', async () => {
      const confirmed = await Modal.confirm('Cancel this focus session? Elapsed time is kept in your analytics.', { title: 'Cancel Session', variant: 'danger' });
      if (!confirmed) return;
      try {
        await api.cancelFocusSession(active.id);
        toast.info('Session cancelled');
        finish();
      } catch (err) {
        toast.error(err.message);
      }
    });

    document.getElementById('sound-btn')?.addEventListener('click', () => {
      if (audio && !audio.paused) {
        soundMuted = true;
        pauseAudio();
      } else {
        soundMuted = false;
        playAudio();
      }
    });
    updateSoundButton();
  }

  function finish() {
    stopTimers();
    stopAudio();
    active = null;
    endsAt = null;
    activeContainer.classList.add('hidden');
    if (!disposed) renderFocus(container);
  }

  if (currentSession) adopt(currentSession);
}

function phaseLabel(phase) {
  return { work: 'Focus Time', break: 'Short Break', long_break: 'Long Break' }[phase] || 'Focus Time';
}

function progressPercent(session) {
  const duration = session.phaseDurationMs || 0;
  if (!duration) return 0;
  const elapsed = Math.max(0, duration - (session.remainingMs || 0));
  return Math.min(100, Math.round((elapsed / duration) * 100));
}

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function sessionFormHTML(type, config, sounds = []) {
  const types = ['pomodoro', 'short_break', 'long_break', 'deep_work', 'custom'];
  const labels = { pomodoro: 'Pomodoro (25/5)', short_break: 'Short Break (5min)', long_break: 'Long Break (15min)', deep_work: 'Deep Work (90/20)', custom: 'Custom' };
  const hasSounds = sounds.length > 0;
  return `
    <form id="focus-session-form" class="space-y-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Session Type *</label>
        <select name="type" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
          ${types.map(t => `<option value="${t}" ${t === type ? 'selected' : ''}>${labels[t]}</option>`).join('')}
        </select>
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Work Duration (min)</label>
          <input type="number" name="workDuration" min="0" max="1440" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${Math.round((config?.workDuration || 0) / 60)}">
        </div>
        <div>
          <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Break Duration (min)</label>
          <input type="number" name="breakDuration" min="0" max="1440" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${Math.round((config?.breakDuration || 0) / 60)}">
        </div>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cycles</label>
        <input type="number" name="cycles" min="1" max="100" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" value="${config?.cycles || 1}">
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Ambient Sound</label>
        <div class="flex gap-3">
          <select name="ambientSound" ${hasSounds ? '' : 'disabled'} class="flex-1 px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg ${hasSounds ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'} focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none">
            <option value="none">None</option>
            ${sounds.map(sound => `<option value="${sound.id}">${sound.name}</option>`).join('')}
          </select>
          ${hasSounds ? `<input type="range" name="soundVolume" min="0" max="1" step="0.05" value="0.3" aria-label="Sound volume" class="w-28 self-center">` : ''}
        </div>
        ${hasSounds
          ? '<p class="text-xs text-slate-500 dark:text-slate-400 mt-1">The sound loops during the session and pauses with the timer.</p>'
          : '<p class="text-xs text-amber-600 dark:text-amber-400 mt-1">Sound playback is not available: no ambient audio files are installed.</p>'}
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Notes</label>
        <textarea name="notes" rows="2" class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none" placeholder="Session intention..."></textarea>
      </div>
      <div class="flex justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
        <button type="button" class="modal-cancel px-4 py-2 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600">Cancel</button>
        <button type="submit" class="px-4 py-2 rounded-lg text-sm font-medium text-white bg-primary-600 hover:bg-primary-700">Start Session</button>
      </div>
    </form>
  `;
}
