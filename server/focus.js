// focus.js — Focus Mode System
// Pomodoro timer, ambient sounds, distraction blocking, session analytics
import db from './db.js';
import { randomBytes } from 'node:crypto';

// Focus session types
const SESSION_TYPES = {
  pomodoro: { name: 'Pomodoro', workDuration: 25 * 60, breakDuration: 5 * 60, longBreakDuration: 15 * 60, cycles: 4 },
  short_break: { name: 'Short Break', workDuration: 0, breakDuration: 5 * 60 },
  long_break: { name: 'Long Break', workDuration: 0, breakDuration: 15 * 60 },
  deep_work: { name: 'Deep Work', workDuration: 90 * 60, breakDuration: 20 * 60 },
  custom: { name: 'Custom', workDuration: 25 * 60, breakDuration: 5 * 60 },
};

// Ambient sound types
const AMBIENT_SOUNDS = {
  none: { name: 'None', file: null, volume: 0 },
  white_noise: { name: 'White Noise', file: '/sounds/white-noise.mp3', volume: 0.3 },
  pink_noise: { name: 'Pink Noise', file: '/sounds/pink-noise.mp3', volume: 0.3 },
  brown_noise: { name: 'Brown Noise', file: '/sounds/brown-noise.mp3', volume: 0.3 },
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

class FocusManager {
  constructor() {
    this.activeSessions = new Map(); // sessionId -> session data
    this.initTables();
  }

  initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS focus_sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        type TEXT NOT NULL,
        status TEXT DEFAULT 'active', -- 'active', 'paused', 'completed', 'cancelled'
        work_duration INTEGER NOT NULL,
        break_duration INTEGER NOT NULL,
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
  }

  // Session management
  async startSession(userId, options = {}) {
    const sessionType = options.type || 'pomodoro';
    const config = SESSION_TYPES[sessionType] || SESSION_TYPES.pomodoro;
    
    const session = {
      type: sessionType,
      status: 'active',
      workDuration: options.workDuration || config.workDuration,
      breakDuration: options.breakDuration || config.breakDuration,
      cycles: options.cycles || config.cycles,
      currentCycle: 1,
      phase: 'work',
      startedAt: Date.now(),
      ambientSound: options.ambientSound || 'none',
      soundVolume: options.soundVolume || 0.3,
      distractionsBlocked: 0,
      notes: options.notes || '',
    };

    const id = randomBytes(16).toString('hex');
    
    db.prepare(`
      INSERT INTO focus_sessions (id, user_id, type, status, work_duration, break_duration, cycles, current_cycle, phase, started_at, ambient_sound, sound_volume, notes)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      id, userId, session.type, session.status,
      session.workDuration, session.breakDuration, session.cycles,
      session.currentCycle, session.phase, session.startedAt,
      session.ambientSound, session.soundVolume, session.notes
    );

    // Set up break/block lists if provided
    if (options.blockList) {
      for (const block of options.blockList) {
        await this.addBlock(id, block.type, block.target, block.action);
      }
    }

    // Start phase timer
    this.schedulePhaseEnd(id, session.workDuration);

    return { ...session, id };
  }

  async getSession(id) {
    const row = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
    if (!row) return null;
    return {
      ...row,
      blocks: db.prepare('SELECT * FROM focus_blocks WHERE session_id = ?').all(row.id),
    };
  }

  async updateSession(id, updates) {
    const fields = [], values = [];
    for (const [key, value] of Object.entries(updates)) {
      fields.push(`${key} = ?`);
      values.push(value);
    }
    values.push(id);
    db.prepare(`UPDATE focus_sessions SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    return this.getSession(id);
  }

  async pauseSession(id) {
    const session = await this.getSession(id);
    if (!session || session.status !== 'active') return null;
    
    const now = Date.now();
    const elapsed = now - (session.paused_at || session.started_at);
    
    if (session.phase === 'work') {
      await db.prepare('UPDATE focus_sessions SET status = ?, paused_at = ?, total_work_time = total_work_time + ? WHERE id = ?')
        .run('paused', now, elapsed, session.id);
    } else {
      await db.prepare('UPDATE focus_sessions SET status = ?, paused_at = ?, total_break_time = total_break_time + ? WHERE id = ?')
        .run('paused', now, elapsed, session.id);
    }
    
    // Clear phase timer
    this.clearPhaseTimer(session.id);
    
    return this.getSession(id);
  }

  async resumeSession(id) {
    const session = await this.getSession(id);
    if (!session || session.status !== 'paused') return null;
    
    const now = Date.now();
    const remaining = session.phase === 'work' 
      ? session.workDuration * 1000 - session.total_work_time
      : session.breakDuration * 1000 - session.total_break_time;
    
    await db.prepare('UPDATE focus_sessions SET status = ?, paused_at = NULL WHERE id = ?')
      .run('active', session.id);
    
    // Resume phase timer
    this.schedulePhaseEnd(session.id, remaining);
    
    return this.getSession(id);
  }

  async completeSession(id) {
    const session = await this.getSession(id);
    if (!session) return null;
    
    const now = Date.now();
    const elapsed = now - session.started_at;
    
    // Calculate final work/break time
    let totalWork = session.total_work_time;
    let totalBreak = session.total_break_time;
    
    if (session.phase === 'work') {
      totalWork += now - (session.paused_at || session.started_at);
    } else {
      totalBreak += now - (session.paused_at || session.started_at);
    }
    
    await db.prepare(`
      UPDATE focus_sessions 
      SET status = ?, completed_at = ?, total_work_time = ?, total_break_time = ?
      WHERE id = ?
    `).run('completed', now, totalWork, totalBreak, session.id);
    
    // Clear timer
    this.clearPhaseTimer(session.id);
    
    // Update daily analytics
    await this.updateAnalytics(session.user_id, {
      workTime: totalWork,
      breakTime: totalBreak,
      completed: true,
    });
    
    return this.getSession(id);
  }

  async cancelSession(id) {
    const session = await this.getSession(id);
    if (!session) return null;
    
    const now = Date.now();
    await db.prepare(`
      UPDATE focus_sessions 
      SET status = ?, completed_at = ?, total_work_time = ?, total_break_time = ?
      WHERE id = ?
    `).run('cancelled', now, session.total_work_time, session.total_break_time, session.id);
    
    this.clearPhaseTimer(session.id);
    
    // Update analytics
    await this.updateAnalytics(session.user_id, { cancelled: true });
    
    return this.getSession(id);
  }

  // Phase management
  schedulePhaseEnd(sessionId, durationMs) {
    const timer = setTimeout(async () => {
      await this.phaseEnded(sessionId);
    }, durationMs);
    
    // Store timer reference
    if (!this.timers) this.timers = new Map();
    this.timers.set(sessionId, timer);
  }

  clearPhaseTimer(sessionId) {
    if (this.timers && this.timers.has(sessionId)) {
      clearTimeout(this.timers.get(sessionId));
      this.timers.delete(sessionId);
    }
  }

  async phaseEnded(sessionId) {
    const session = await this.getSession(sessionId);
    if (!session || session.status !== 'active') return;
    
    const now = Date.now();
    const elapsed = now - (session.paused_at || session.started_at);
    
    if (session.phase === 'work') {
      // Work phase ended, start break
      if (session.current_cycle < session.cycles) {
        // Short break
        await db.prepare(`
          UPDATE focus_sessions 
          SET phase = ?, current_cycle = ?, paused_at = NULL, started_at = ?
          WHERE id = ?
        `).run('break', session.current_cycle + 1, now, sessionId);
        
        // Schedule break end
        this.schedulePhaseEnd(sessionId, session.breakDuration * 1000);
      } else {
        // All cycles complete - long break or complete
        await db.prepare(`
          UPDATE focus_sessions 
          SET phase = ?, paused_at = NULL, started_at = ?
          WHERE id = ?
        `).run('long_break', now, sessionId);
        
        this.schedulePhaseEnd(sessionId, session.breakDuration * 1000 * 3); // 3x break
      }
    } else if (session.phase === 'break') {
      // Break ended, start next work cycle
      await db.prepare(`
        UPDATE focus_sessions 
        SET phase = ?, paused_at = NULL, started_at = ?
        WHERE id = ?
      `).run('work', now, sessionId);
      
      this.schedulePhaseEnd(sessionId, session.workDuration * 1000);
    } else if (session.phase === 'long_break') {
      // All done
      await this.completeSession(session.id);
    }
  }

  // Distraction blocking
  async addBlock(sessionId, type, target, action = 'block') {
    const id = randomBytes(16).toString('hex');
    db.prepare(`
      INSERT INTO focus_blocks (id, session_id, type, target, action)
      VALUES (?,?,?,?,?)
    `).run(id, sessionId, type, target, action);
    return { id, sessionId, type, target, action };
  }

  async removeBlock(blockId) {
    db.prepare('DELETE FROM focus_blocks WHERE id = ?').run(blockId);
  }

  async getBlocks(sessionId) {
    return db.prepare('SELECT * FROM focus_blocks WHERE session_id = ?').all(sessionId);
  }

  async checkBlocked(sessionId, type, target) {
    const blocks = await this.getBlocks(sessionId);
    for (const block of blocks) {
      if (block.type === type && this.matchTarget(block.target, target)) {
        return block.action;
      }
    }
    return 'allow';
  }

  matchTarget(pattern, target) {
    // Support wildcards
    const regex = new RegExp('^' + pattern.replace(/\*/g, '.*') + '$');
    return regex.test(target);
  }

  // Ambient sounds
  getSounds() {
    return Object.entries(AMBIENT_SOUNDS).map(([id, sound]) => ({ id, ...sound }));
  }

  async setSound(sessionId, soundId, volume) {
    if (!AMBIENT_SOUNDS[soundId]) return null;
    await this.updateSession(sessionId, { ambient_sound: soundId, sound_volume: volume || 0.3 });
    return AMBIENT_SOUNDS[soundId];
  }

  // Analytics
  async updateAnalytics(userId, data) {
    const date = new Date().toISOString().split('T')[0];
    
    const existing = db.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date = ?').get(userId, date);
    
    if (existing) {
      const updates = { total_sessions: existing.total_sessions };
      if (data.workTime) updates.total_work_time = existing.total_work_time + data.workTime;
      if (data.breakTime) updates.total_break_time = existing.total_break_time + data.breakTime;
      if (data.completed) updates.completed_cycles = existing.completed_cycles + 1;
      if (data.cancelled) updates.cancelled_sessions = existing.cancelled_sessions + 1;
      
      const fields = [], values = [];
      for (const [key, value] of Object.entries(updates)) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
      values.push(userId, date);
      db.prepare(`UPDATE focus_analytics SET ${fields.join(', ')} WHERE user_id = ? AND date = ?`).run(...values);
    } else {
      db.prepare(`
        INSERT INTO focus_analytics (id, user_id, date, total_sessions, total_work_time, total_break_time, completed_cycles, cancelled_sessions)
        VALUES (?,?,?,?,?,?,?,?)
      `).run(randomBytes(16).toString('hex'), userId, date, 1, data.workTime || 0, data.breakTime || 0, data.completed ? 1 : 0, data.cancelled ? 1 : 0);
    }
  }

  async getAnalytics(userId, days = 30) {
    const cutoff = new Date(Date.now() - days * 86400000).toISOString().split('T')[0];
    return db.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date >= ? ORDER BY date').all(userId, cutoff);
  }

  async getDailyStats(userId, date) {
    return db.prepare('SELECT * FROM focus_analytics WHERE user_id = ? AND date = ?').get(userId, date);
  }

  // Session history
  async getHistory(userId, options = {}) {
    const { limit = 50, status, startDate, endDate } = options;
    let sql = 'SELECT * FROM focus_sessions WHERE user_id = ?';
    const params = [userId];
    
    if (status) {
      sql += ' AND status = ?';
      params.push(status);
    }
    if (startDate) {
      sql += ' AND created_at >= ?';
      params.push(new Date(startDate).getTime());
    }
    if (endDate) {
      sql += ' AND created_at <= ?';
      params.push(new Date(endDate).getTime() + 86400000);
    }
    sql += ' ORDER BY created_at DESC LIMIT ?';
    params.push(options.limit || 50);
    
    return db.prepare(sql).all(...params);
  }

  // Statistics
  async getStats(userId) {
    const allTime = db.prepare('SELECT * FROM focus_sessions WHERE user_id = ?').all(userId);
    const completed = allTime.filter(s => s.status === 'completed');
    
    const totalWorkTime = completed.reduce((sum, s) => sum + s.total_work_time, 0);
    const totalBreakTime = completed.reduce((sum, s) => sum + s.total_break_time, 0);
    const totalSessions = allTime.length;
    const completedSessions = completed.length;
    const avgSessionLength = completed.length > 0 
      ? completed.reduce((sum, s) => sum + s.total_work_time + s.total_break_time, 0) / completed.length 
      : 0;
    
    // Current streak
    let streak = 0;
    const today = new Date().toISOString().split('T')[0];
    for (let i = 0; i < 365; i++) {
      const date = new Date(Date.now() - i * 86400000).toISOString().split('T')[0];
      const daySessions = allTime.filter(s => new Date(s.created_at).toISOString().split('T')[0] === date && s.status === 'completed');
      if (daySessions.length > 0) {
        streak++;
      } else if (i > 0) {
        break;
      }
    }
    
    // Most productive day
    const byDay = {};
    for (const s of completed) {
      const day = new Date(s.created_at).toISOString().split('T')[0];
      byDay[day] = (byDay[day] || 0) + s.total_work_time;
    }
    const bestDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0];
    
    return {
      totalSessions,
      completedSessions,
      totalWorkTime,
      totalBreakTime,
      avgSessionLength,
      currentStreak: streak,
      bestDay: bestDay ? { date: bestDay[0], workTime: bestDay[1] } : null,
    };
  }

  // Session types config
  getSessionTypes() {
    return SESSION_TYPES;
  }
}

export const focusManager = new FocusManager();
export default focusManager;