// focus-core.js — Focus Mode engine with an injected database handle
// Pomodoro timer, ambient sounds, distraction blocking, session analytics.
// Kept free of the app-wide DB import so it can be unit-tested against a temp DB.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// The shipped audio lives next to the frontend; tests can inject another folder.
export const DEFAULT_SOUNDS_DIR = path.join(__dirname, '..', 'public', 'sounds');

// Focus session types
export const SESSION_TYPES = {
  pomodoro: { name: 'Pomodoro', workDuration: 25 * 60, breakDuration: 5 * 60, longBreakDuration: 15 * 60, cycles: 4 },
  short_break: { name: 'Short Break', workDuration: 0, breakDuration: 5 * 60, cycles: 1 },
  long_break: { name: 'Long Break', workDuration: 0, breakDuration: 15 * 60, cycles: 1 },
  deep_work: { name: 'Deep Work', workDuration: 90 * 60, breakDuration: 20 * 60, cycles: 1 },
  custom: { name: 'Custom', workDuration: 25 * 60, breakDuration: 5 * 60, cycles: 1 },
};

// Ambient sound types. An entry is only offered when its file exists on disk;
// the generated WAVs come from scripts/generate-sounds.mjs.
export const AMBIENT_SOUNDS = {
  none: { name: 'None', file: null, volume: 0 },
  white_noise: { name: 'White Noise', file: '/sounds/white-noise.wav', volume: 0.3 },
  pink_noise: { name: 'Pink Noise', file: '/sounds/pink-noise.wav', volume: 0.3 },
  brown_noise: { name: 'Brown Noise', file: '/sounds/brown-noise.wav', volume: 0.3 },
  rain: { name: 'Rain', file: '/sounds/rain.mp3', volume: 0.4 },
  thunderstorm: { name: 'Thunderstorm', file: '/sounds/thunderstorm.mp3', volume: 0.4 },
  ocean_waves: { name: 'Ocean Waves', file: '/sounds/ocean-waves.mp3', volume: 0.4 },
  forest: { name: 'Forest Ambience', file: '/sounds/forest.mp3', volume: 0.35 },
  coffee_shop: { name: 'Coffee Shop', file: '/sounds/coffee-shop.mp3', volume: 0.3 },
  fireplace: { name: 'Fireplace', file: '/sounds/fireplace.mp3', volume: 0.3 },
  lofi: { name: 'Lo-fi Beats', file: '/sounds/lofi.mp3', volume: 0.35 },
  binaural_focus: { name: 'Binaural Focus (40Hz)', file: '/sounds/binaural-40hz.mp3', volume: 0.3 },
  binaural_relax: { name: 'Binaural Relax (8Hz)', file: '/sounds/binaural-8hz.mp3', volume: 0.3 },
};

// Fields that are safe to change through the generic PATCH endpoint. Timing and
// status changes must go through pause/resume/skip/complete/cancel so the
// countdown state and the server timers stay consistent.
const UPDATABLE_FIELDS = new Set(['notes', 'ambient_sound', 'sound_volume']);
const MAX_PHASE_SECONDS = 24 * 60 * 60;

// Volume is 0..1. Zero means muted and must survive: `Number(value) || default`
// would silently turn it into the catalog default.
function normalizeVolume(value, fallback = 0.3) {
  const volume = Number(value);
  if (!Number.isFinite(volume)) return fallback;
  return Math.min(1, Math.max(0, volume));
}

export function createFocusManager({ database, now = () => Date.now(), soundsDir = DEFAULT_SOUNDS_DIR } = {}) {
  if (!database) throw new Error('database is required');
  const manager = new FocusManager({ database, now, soundsDir });
  manager.initTables();
  return manager;
}

class FocusManager {
  constructor({ database, now, soundsDir }) {
    this.database = database;
    this.now = now;
    this.soundsDir = soundsDir;
    this.timers = new Map(); // sessionId -> timeout
  }

  initTables() {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS focus_sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        type TEXT NOT NULL,
        status TEXT DEFAULT 'active', -- 'active', 'paused', 'completed', 'cancelled'
        work_duration INTEGER NOT NULL,
        break_duration INTEGER NOT NULL,
        long_break_duration INTEGER,
        cycles INTEGER DEFAULT 1,
        current_cycle INTEGER DEFAULT 1,
        phase TEXT DEFAULT 'work', -- 'work', 'break', 'long_break'
        started_at INTEGER,
        paused_at INTEGER,
        completed_at INTEGER,
        total_work_time INTEGER DEFAULT 0,
        total_break_time INTEGER DEFAULT 0,
        ambient_sound TEXT DEFAULT 'none',
        sound_volume REAL DEFAULT 0.3,
        distractions_blocked INTEGER DEFAULT 0,
        notes TEXT,
        phase_started_at INTEGER,
        phase_elapsed INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS focus_blocks (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        type TEXT NOT NULL, -- 'website', 'app', 'notification'
        target TEXT NOT NULL,
        action TEXT DEFAULT 'block', -- 'block', 'allow', 'warn'
        created_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (session_id) REFERENCES focus_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS focus_analytics (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        date TEXT NOT NULL, -- YYYY-MM-DD
        total_sessions INTEGER DEFAULT 0,
        total_work_time INTEGER DEFAULT 0, -- seconds
        total_break_time INTEGER DEFAULT 0,
        completed_cycles INTEGER DEFAULT 0,
        cancelled_sessions INTEGER DEFAULT 0,
        avg_session_length REAL DEFAULT 0,
        focus_score REAL DEFAULT 0, -- 0-100
        distractions_encountered INTEGER DEFAULT 0,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        UNIQUE(user_id, date)
      );

      CREATE INDEX IF NOT EXISTS idx_focus_sessions_user ON focus_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(created_at);
      CREATE INDEX IF NOT EXISTS idx_focus_analytics_user_date ON focus_analytics(user_id, date);
    `);

    // Databases created before phase timing was tracked need the new columns.
    for (const [column, definition] of [
      ['phase_started_at', 'INTEGER'],
      ['phase_elapsed', 'INTEGER DEFAULT 0'],
      ['long_break_duration', 'INTEGER'],
    ]) {
      const columns = this.database.prepare('PRAGMA table_info(focus_sessions)').all().map(c => c.name);
      if (!columns.includes(column)) this.database.exec(`ALTER TABLE focus_sessions ADD COLUMN ${column} ${definition}`);
    }
  }

  // ---- Timing helpers ----
  phaseDurationMs(session) {
    let seconds = session.break_duration;
    if (session.phase === 'work') {
      seconds = session.work_duration;
    } else if (session.phase === 'long_break') {
      // Explicit value when present. Legacy rows fall back to the old
      // pomodoro assumption (3x a short break); other types use their break.
      if (session.long_break_duration != null) seconds = session.long_break_duration;
      else if (session.type === 'pomodoro') seconds = Number(session.break_duration) * 3;
    }
    return Math.max(0, Number(seconds) || 0) * 1000;
  }

  elapsedInPhase(session) {
    const stored = Math.max(0, Number(session.phase_elapsed) || 0);
    const running = session.status === 'active' && session.phase_started_at
      ? Math.max(0, this.now() - session.phase_started_at)
      : 0;
    return stored + running;
  }

  remainingMs(session) {
    return Math.max(0, this.phaseDurationMs(session) - this.elapsedInPhase(session));
  }

  // ---- Session management ----
  async startSession(userId, options = {}) {
    const sessionType = options.type && SESSION_TYPES[options.type] ? options.type : 'pomodoro';
    const config = SESSION_TYPES[sessionType];

    const workDuration = Number(options.workDuration ?? config.workDuration);
    const breakDuration = Number(options.breakDuration ?? config.breakDuration);
    const longBreakDuration = Number(options.longBreakDuration ?? config.longBreakDuration ?? breakDuration);
    const cycles = Number(options.cycles ?? config.cycles ?? 1);
    if (!Number.isFinite(workDuration) || workDuration < 0 || workDuration > MAX_PHASE_SECONDS) throw new Error('workDuration must be between 0 and 86400 seconds');
    if (!Number.isFinite(breakDuration) || breakDuration < 0 || breakDuration > MAX_PHASE_SECONDS) throw new Error('breakDuration must be between 0 and 86400 seconds');
    if (!Number.isFinite(longBreakDuration) || longBreakDuration < 0 || longBreakDuration > MAX_PHASE_SECONDS) throw new Error('longBreakDuration must be between 0 and 86400 seconds');
    if (!Number.isInteger(cycles) || cycles < 1 || cycles > 100) throw new Error('cycles must be an integer between 1 and 100');

    const ambientSound = options.ambientSound || 'none';
    if (!this.isSoundAvailable(ambientSound)) {
      throw new Error(`Ambient sound is not available: ${ambientSound}`);
    }

    // Break-only session types start in the break phase instead of a zero-length work phase.
    const phase = workDuration === 0 ? (sessionType === 'long_break' ? 'long_break' : 'break') : 'work';
    const startedAt = this.now();
    const session = {
      type: sessionType,
      status: 'active',
      workDuration,
      breakDuration,
      cycles,
      currentCycle: 1,
      phase,
      startedAt,
      ambientSound,
      soundVolume: normalizeVolume(options.soundVolume, 0.3),
      distractionsBlocked: 0,
      notes: options.notes || '',
    };

    const id = randomBytes(16).toString('hex');
    this.database.prepare(`
      INSERT INTO focus_sessions (id, user_id, type, status, work_duration, break_duration, long_break_duration, cycles, current_cycle, phase, started_at, ambient_sound, sound_volume, notes, phase_started_at, phase_elapsed)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, userId, session.type, session.status,
      session.workDuration, session.breakDuration, longBreakDuration, session.cycles,
      session.currentCycle, session.phase, session.startedAt,
      session.ambientSound, session.soundVolume, session.notes, startedAt, 0
    );

    if (Array.isArray(options.blockList)) {
      for (const block of options.blockList) {
        await this.addBlock(id, block.type, block.target, block.action);
      }
    }

    const created = await this.getSession(id);
    this.schedulePhaseEnd(id, created.remainingMs);
    return created;
  }

  async getSession(id) {
    const row = this.database.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
    if (!row) return null;
    const session = {
      ...row,
      blocks: this.database.prepare('SELECT * FROM focus_blocks WHERE session_id = ?').all(row.id),
      serverNow: this.now(),
      phaseDurationMs: this.phaseDurationMs(row),
      elapsedMs: this.elapsedInPhase(row),
      remainingMs: this.remainingMs(row),
    };
    // Re-arm a timer after a server restart (or when a session was created by an
    // older version) so the countdown keeps advancing without a browser open.
    if (row.status === 'active' && !this.timers.has(row.id)) {
      this.schedulePhaseEnd(row.id, session.remainingMs);
    }
    return session;
  }

  async updateSession(id, updates) {
    const fields = [], values = [];
    for (const [key, value] of Object.entries(updates || {})) {
      if (!UPDATABLE_FIELDS.has(key)) throw new Error(`Unsupported focus session field: ${key}. Use the pause/resume/skip/complete/cancel endpoints to change session state.`);
      if (key === 'ambient_sound' && !this.isSoundAvailable(value)) {
        throw new Error(`Ambient sound is not available: ${value}`);
      }
      if (key === 'sound_volume') {
        const volume = Number(value);
        if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw new Error('sound_volume must be a number between 0 and 1');
        fields.push(`${key} = ?`);
        values.push(volume);
        continue;
      }
      fields.push(`${key} = ?`);
      values.push(value);
    }
    if (!fields.length) throw new Error('No fields to update');
    values.push(id);
    this.database.prepare(`UPDATE focus_sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.getSession(id);
  }

  async pauseSession(id) {
    const session = await this.getSession(id);
    if (!session || session.status !== 'active') return null;

    this.database.prepare('UPDATE focus_sessions SET status = ?, paused_at = ?, phase_elapsed = ?, phase_started_at = NULL WHERE id = ?')
      .run('paused', this.now(), this.elapsedInPhase(session), id);
    this.clearPhaseTimer(id);
    return this.getSession(id);
  }

  async resumeSession(id) {
    const session = await this.getSession(id);
    if (!session || session.status !== 'paused') return null;

    if (this.remainingMs(session) <= 0) {
      // Paused exactly at the end of a phase: advance instead of resuming a dead timer.
      await this.advancePhase(session, { skipped: false });
      return this.getSession(id);
    }

    this.database.prepare('UPDATE focus_sessions SET status = ?, paused_at = NULL, phase_started_at = ? WHERE id = ?')
      .run('active', this.now(), id);
    const resumed = await this.getSession(id);
    this.schedulePhaseEnd(id, resumed.remainingMs);
    return resumed;
  }

  async completeSession(id) {
    const session = await this.getSession(id);
    if (!session) return null;
    // Only a running or paused session can be completed; a terminal session is
    // returned unchanged instead of being resurrected with fresh totals.
    if (!['active', 'paused'].includes(session.status)) return session;

    const elapsed = Math.min(this.elapsedInPhase(session), this.phaseDurationMs(session));
    const work = (session.total_work_time || 0) + (session.phase === 'work' ? elapsed : 0);
    const brk = (session.total_break_time || 0) + (session.phase !== 'work' ? elapsed : 0);
    this.clearPhaseTimer(id);
    this.database.prepare(`
      UPDATE focus_sessions
      SET status = 'completed', completed_at = ?, total_work_time = ?, total_break_time = ?, phase_elapsed = ?, phase_started_at = NULL
      WHERE id = ?
    `).run(this.now(), work, brk, elapsed, id);

    await this.updateAnalytics(session.user_id, { workTime: work, breakTime: brk, completed: true });
    return this.getSession(id);
  }

  async cancelSession(id) {
    const session = await this.getSession(id);
    if (!session) return null;
    if (!['active', 'paused'].includes(session.status)) return session;

    const elapsed = Math.min(this.elapsedInPhase(session), this.phaseDurationMs(session));
    const work = (session.total_work_time || 0) + (session.phase === 'work' ? elapsed : 0);
    const brk = (session.total_break_time || 0) + (session.phase !== 'work' ? elapsed : 0);
    this.clearPhaseTimer(id);
    this.database.prepare(`
      UPDATE focus_sessions
      SET status = 'cancelled', completed_at = ?, total_work_time = ?, total_break_time = ?, phase_elapsed = ?, phase_started_at = NULL
      WHERE id = ?
    `).run(this.now(), work, brk, elapsed, id);

    await this.updateAnalytics(session.user_id, { workTime: work, breakTime: brk, cancelled: true });
    return this.getSession(id);
  }

  // Skip the current phase (button in the UI) without waiting for the timer.
  async skipPhase(id) {
    const session = await this.getSession(id);
    if (!session || !['active', 'paused'].includes(session.status)) return null;
    await this.advancePhase(session, { skipped: true });
    return this.getSession(id);
  }

  // ---- Phase management ----
  schedulePhaseEnd(sessionId, durationMs) {
    this.clearPhaseTimer(sessionId);
    const timer = setTimeout(async () => {
      try {
        await this.phaseEnded(sessionId);
      } catch (error) {
        console.error(`[focus] phase timer failed for ${sessionId}:`, error.message);
      }
    }, Math.max(0, Number(durationMs) || 0));
    timer.unref?.();
    this.timers.set(sessionId, timer);
  }

  clearPhaseTimer(sessionId) {
    if (this.timers.has(sessionId)) {
      clearTimeout(this.timers.get(sessionId));
      this.timers.delete(sessionId);
    }
  }

  async phaseEnded(sessionId) {
    const session = await this.getSession(sessionId);
    if (!session || session.status !== 'active') return;
    // A timer armed for an earlier phase can fire right after a skip, pause or
    // another client advanced the session. Only advance when this phase is
    // actually over; a fresh phase still has time left on the clock.
    if (this.remainingMs(session) > 250) return;
    await this.advancePhase(session, { skipped: false });
  }

  async advancePhase(session, { skipped }) {
    const duration = this.phaseDurationMs(session);
    // A late timer should count the phase length, not the extra wall time.
    const elapsed = skipped
      ? Math.min(this.elapsedInPhase(session), duration)
      : duration;
    const isWork = session.phase === 'work';
    const work = (session.total_work_time || 0) + (isWork ? elapsed : 0);
    const brk = (session.total_break_time || 0) + (isWork ? 0 : elapsed);
    const now = this.now();

    if (session.phase === 'long_break') {
      await this.finishSession(session, { elapsed, work, brk });
      return;
    }

    let nextPhase;
    let nextCycle = session.current_cycle;
    if (isWork && session.current_cycle >= session.cycles) {
      nextPhase = 'long_break';
    } else if (isWork) {
      nextPhase = 'break';
      nextCycle = session.current_cycle + 1;
    } else {
      nextPhase = 'work';
    }

    // Break-only session types (and custom sessions with no work phase) are
    // done after their break. Chaining into a zero-length work phase would
    // otherwise run an extra long break and double the session length.
    if (nextPhase === 'work' && !(Number(session.work_duration) > 0)) {
      await this.finishSession(session, { elapsed, work, brk });
      return;
    }

    this.database.prepare(`
      UPDATE focus_sessions
      SET phase = ?, current_cycle = ?, paused_at = NULL, phase_started_at = ?, phase_elapsed = 0,
          total_work_time = ?, total_break_time = ?, status = 'active'
      WHERE id = ?
    `).run(nextPhase, nextCycle, now, work, brk, session.id);

    const next = await this.getSession(session.id);
    if (next) this.schedulePhaseEnd(session.id, next.phaseDurationMs);
  }

  // Terminal transition shared by long-break completion and break-only types.
  async finishSession(session, { elapsed, work, brk }) {
    this.clearPhaseTimer(session.id);
    this.database.prepare(`
      UPDATE focus_sessions
      SET status = 'completed', completed_at = ?, total_work_time = ?, total_break_time = ?, phase_elapsed = ?, phase_started_at = NULL
      WHERE id = ?
    `).run(this.now(), work, brk, elapsed, session.id);
    await this.updateAnalytics(session.user_id, { workTime: work, breakTime: brk, completed: true });
  }

  // ---- Distraction blocking ----
  async addBlock(sessionId, type, target, action = 'block') {
    const id = randomBytes(16).toString('hex');
    this.database.prepare(`
      INSERT INTO focus_blocks (id, session_id, type, target, action)
      VALUES (?,?,?,?,?)
    `).run(id, sessionId, type, target, action);
    return { id, sessionId, type, target, action };
  }

  async removeBlock(blockId) {
    this.database.prepare('DELETE FROM focus_blocks WHERE id = ?').run(blockId);
  }

  async getBlocks(sessionId) {
    return this.database.prepare('SELECT * FROM focus_blocks WHERE session_id = ?').all(sessionId);
  }

  async checkBlocked(sessionId, type, target) {
    const blocks = await this.getBlocks(sessionId);
    for (const block of blocks) {
      if (block.type === type && this.matchTarget(block.target, target)) return block.action;
    }
    return 'allow';
  }

  matchTarget(pattern, target) {
    const regex = new RegExp('^' + String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    return regex.test(target);
  }

  // ---- Ambient sounds ----
  // Only sounds whose file is actually present are advertised: a stored choice
  // that can never play would be a lie.
  soundPath(soundId) {
    const sound = AMBIENT_SOUNDS[soundId];
    if (!sound?.file) return null;
    return path.join(this.soundsDir, path.basename(sound.file));
  }

  isSoundAvailable(soundId) {
    if (soundId === 'none') return true;
    const file = this.soundPath(soundId);
    return !!file && existsSync(file);
  }

  getSounds() {
    return Object.entries(AMBIENT_SOUNDS)
      .filter(([id]) => this.isSoundAvailable(id))
      .map(([id, sound]) => ({ id, name: sound.name, file: sound.file, volume: sound.volume }));
  }

  async setSound(sessionId, soundId, volume) {
    if (!this.isSoundAvailable(soundId)) return null;
    if (!(await this.getSession(sessionId))) return null;
    await this.updateSession(sessionId, { ambient_sound: soundId, sound_volume: normalizeVolume(volume, AMBIENT_SOUNDS[soundId].volume ?? 0.3) });
    return AMBIENT_SOUNDS[soundId];
  }

  // ---- Analytics ----
  async updateAnalytics(userId, data) {
    const date = new Date(this.now()).toISOString().split('T')[0];
    const existing = this.database.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date = ?').get(userId, date);

    if (existing) {
      const totalSessions = existing.total_sessions + 1;
      const totalWork = existing.total_work_time + (data.workTime || 0);
      const totalBreak = existing.total_break_time + (data.breakTime || 0);
      this.database.prepare(`
        UPDATE focus_analytics SET total_sessions = ?, total_work_time = ?, total_break_time = ?,
          completed_cycles = ?, cancelled_sessions = ?, avg_session_length = ?, focus_score = ?
        WHERE user_id = ? AND date = ?
      `).run(
        totalSessions, totalWork, totalBreak,
        existing.completed_cycles + (data.completed ? 1 : 0),
        existing.cancelled_sessions + (data.cancelled ? 1 : 0),
        totalSessions ? (totalWork + totalBreak) / totalSessions : 0,
        totalWork + totalBreak > 0 ? Math.round((totalWork / (totalWork + totalBreak)) * 100) : 0,
        userId, date
      );
    } else {
      this.database.prepare(`
        INSERT INTO focus_analytics (id, user_id, date, total_sessions, total_work_time, total_break_time, completed_cycles, cancelled_sessions, avg_session_length, focus_score)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `).run(
        randomBytes(16).toString('hex'), userId, date, 1, data.workTime || 0, data.breakTime || 0,
        data.completed ? 1 : 0, data.cancelled ? 1 : 0,
        (data.workTime || 0) + (data.breakTime || 0),
        (data.workTime || 0) + (data.breakTime || 0) > 0 ? Math.round(((data.workTime || 0) / ((data.workTime || 0) + (data.breakTime || 0))) * 100) : 0
      );
    }
  }

  async getAnalytics(userId, days = 30) {
    const cutoff = new Date(this.now() - days * 86400000).toISOString().split('T')[0];
    return this.database.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date >= ? ORDER BY date').all(userId, cutoff);
  }

  async getDailyStats(userId, date) {
    return this.database.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date = ?').get(userId, date);
  }

  // ---- Session history ----
  async getHistory(userId, options = {}) {
    const { status, startDate, endDate } = options;
    let sql = 'SELECT * FROM focus_sessions WHERE user_id = ?';
    const params = [userId];

    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (startDate) {
      sql += ' AND created_at >= ?';
      params.push(Math.floor(new Date(startDate).getTime() / 1000));
    }
    if (endDate) {
      sql += ' AND created_at <= ?';
      params.push(Math.floor((new Date(endDate).getTime() + 86400000) / 1000));
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(Math.max(1, Math.min(500, Number(options.limit) || 50)));

    return this.database.prepare(sql).all(...params);
  }

  // ---- Statistics ----
  async getStats(userId) {
    const allTime = this.database.prepare('SELECT * FROM focus_sessions WHERE user_id = ?').all(userId);
    const completed = allTime.filter(s => s.status === 'completed');
    const dayOf = (ts) => new Date((Number(ts) || 0) * 1000).toISOString().split('T')[0];

    const totalWorkTime = completed.reduce((sum, s) => sum + (s.total_work_time || 0), 0);
    const totalBreakTime = completed.reduce((sum, s) => sum + (s.total_break_time || 0), 0);
    const avgSessionLength = completed.length
      ? completed.reduce((sum, s) => sum + (s.total_work_time || 0) + (s.total_break_time || 0), 0) / completed.length
      : 0;

    // Current streak: consecutive days ending today (or yesterday if today has none yet).
    let streak = 0;
    const completedDays = new Set(completed.map(s => dayOf(s.created_at)));
    for (let i = 0; i < 365; i++) {
      const date = new Date(this.now() - i * 86400000).toISOString().split('T')[0];
      if (completedDays.has(date)) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }

    const byDay = {};
    for (const s of completed) {
      const day = dayOf(s.created_at);
      byDay[day] = (byDay[day] || 0) + (s.total_work_time || 0);
    }
    const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];

    return {
      totalSessions: allTime.length,
      completedSessions: completed.length,
      totalWorkTime,
      totalBreakTime,
      avgSessionLength,
      currentStreak: streak,
      bestDay: bestDay ? { date: bestDay[0], workTime: bestDay[1] } : null,
    };
  }

  getSessionTypes() {
    return SESSION_TYPES;
  }
}
