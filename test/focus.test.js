// test/focus.test.js — Focus engine phase timing, pause/skip sync and analytics
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createFocusManager } from '../server/focus-core.js';

describe('Focus engine', () => {
  let db;
  let now;
  let manager;
  let secondClient;

  before(() => {
    db = new DatabaseSync(':memory:');
    now = 1_700_000_000_000;
    manager = createFocusManager({ database: db, now: () => now });
    // A second manager stands in for a second browser/tab hitting the same DB.
    secondClient = createFocusManager({ database: db, now: () => now });
  });

  after(() => db.close());

  it('counts down from the server clock and freezes on pause', async () => {
    const session = await manager.startSession(1, { type: 'pomodoro', workDuration: 60, breakDuration: 30, cycles: 2, longBreakDuration: 90 });
    assert.strictEqual(session.phase, 'work');
    assert.strictEqual(session.status, 'active');
    assert.strictEqual(session.remainingMs, 60000);

    now += 20000;
    assert.strictEqual((await manager.getSession(session.id)).remainingMs, 40000);

    const paused = await manager.pauseSession(session.id);
    assert.strictEqual(paused.status, 'paused');
    assert.strictEqual(paused.remainingMs, 40000);

    // Time passing while paused must not consume the countdown, and another
    // client reading the same row sees the same frozen state.
    now += 10000;
    const fromOtherClient = await secondClient.getSession(session.id);
    assert.strictEqual(fromOtherClient.status, 'paused');
    assert.strictEqual(fromOtherClient.remainingMs, 40000);

    const resumed = await secondClient.resumeSession(session.id);
    assert.strictEqual(resumed.status, 'active');
    assert.strictEqual(resumed.remainingMs, 40000);

    now += 5000;
    assert.strictEqual((await manager.getSession(session.id)).remainingMs, 35000);
  });

  it('skips phases on the server so every client sees the same phase', async () => {
    const session = await manager.startSession(1, { type: 'pomodoro', workDuration: 60, breakDuration: 30, cycles: 2, longBreakDuration: 90 });

    const toBreak = await manager.skipPhase(session.id);
    assert.strictEqual(toBreak.phase, 'break');
    assert.strictEqual(toBreak.current_cycle, 2);
    assert.strictEqual(toBreak.remainingMs, 30000);
    assert.strictEqual((await secondClient.getSession(session.id)).phase, 'break');

    const backToWork = await secondClient.skipPhase(session.id);
    assert.strictEqual(backToWork.phase, 'work');
    assert.strictEqual(backToWork.remainingMs, 60000);

    const toLongBreak = await manager.skipPhase(session.id);
    assert.strictEqual(toLongBreak.phase, 'long_break');
    assert.strictEqual(toLongBreak.remainingMs, 90000);

    const finished = await secondClient.skipPhase(session.id);
    assert.strictEqual(finished.status, 'completed');
  });

  it('skips while paused without leaving a dead timer', async () => {
    const session = await manager.startSession(1, { type: 'custom', workDuration: 60, breakDuration: 30, cycles: 1, longBreakDuration: 30 });
    await manager.pauseSession(session.id);
    now += 5000;
    const skipped = await manager.skipPhase(session.id);
    assert.strictEqual(skipped.status, 'active');
    assert.strictEqual(skipped.phase, 'long_break');
    assert.strictEqual(skipped.remainingMs, 30000);
  });

  it('uses the configured long-break duration instead of tripling short breaks', async () => {
    const standalone = await manager.startSession(1, { type: 'long_break' });
    assert.strictEqual(standalone.phase, 'long_break');
    assert.strictEqual(standalone.phaseDurationMs, 15 * 60 * 1000);

    const short = await manager.startSession(1, { type: 'short_break' });
    assert.strictEqual(short.phase, 'break');
    assert.strictEqual(short.phaseDurationMs, 5 * 60 * 1000);
  });

  it('rejects invalid session options and unsafe field updates', async () => {
    await assert.rejects(() => manager.startSession(1, { workDuration: -1 }), /workDuration/);
    await assert.rejects(() => manager.startSession(1, { cycles: 0 }), /cycles/);
    await assert.rejects(() => manager.startSession(1, { longBreakDuration: 90000 }), /longBreakDuration/);

    const session = await manager.startSession(1, { type: 'custom', workDuration: 60, breakDuration: 30 });
    await assert.rejects(() => manager.updateSession(session.id, { status: 'paused' }), /Unsupported focus session field/);
    const updated = await manager.updateSession(session.id, { notes: 'updated notes' });
    assert.strictEqual(updated.notes, 'updated notes');
  });

  it('records completed and cancelled sessions in analytics', async () => {
    const session = await manager.startSession(1, { type: 'custom', workDuration: 120, breakDuration: 60, cycles: 1 });
    now += 30000;
    const completed = await manager.completeSession(session.id);
    assert.strictEqual(completed.status, 'completed');
    assert.strictEqual(completed.total_work_time, 30000);
    // Completing a terminal session must not add its time again.
    const again = await manager.completeSession(session.id);
    assert.strictEqual(again.total_work_time, 30000);

    const cancelledSession = await manager.startSession(1, { type: 'custom', workDuration: 120, breakDuration: 60, cycles: 1 });
    now += 10000;
    const cancelled = await manager.cancelSession(cancelledSession.id);
    assert.strictEqual(cancelled.status, 'cancelled');
    assert.strictEqual(cancelled.total_work_time, 10000);
    assert.strictEqual((await manager.cancelSession(cancelledSession.id)).status, 'cancelled');

    const analytics = await manager.getAnalytics(1, 1);
    assert.ok(analytics.length >= 1);
    assert.ok(analytics[0].total_work_time >= 40000);
    const stats = await manager.getStats(1);
    assert.ok(stats.completedSessions >= 1);
  });
});
