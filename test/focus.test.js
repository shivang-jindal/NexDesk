// test/focus.test.js — Focus engine phase timing, pause/skip sync and analytics
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFocusManager } from '../server/focus-core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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

  it('ignores a stale phase timer after the phase was skipped', async () => {
    const session = await manager.startSession(1, { type: 'pomodoro', workDuration: 60, breakDuration: 30, cycles: 2, longBreakDuration: 90 });
    await manager.skipPhase(session.id); // work -> break
    assert.strictEqual((await manager.getSession(session.id)).phase, 'break');

    // The timer that was armed for the work phase can still fire right after
    // the skip. It must not advance the fresh break phase a second time.
    await manager.phaseEnded(session.id);
    assert.strictEqual((await manager.getSession(session.id)).phase, 'break');
    assert.strictEqual((await manager.getSession(session.id)).status, 'active');
  });

  it('finishes a break-only session after its break', async () => {
    const session = await manager.startSession(1, { type: 'short_break' });
    const after = await manager.skipPhase(session.id);
    // A Short Break is one 5-minute break, not break -> 0s work -> another break.
    assert.strictEqual(after.status, 'completed');
    assert.strictEqual(after.phase, 'break');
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

  it('only advertises ambient sounds whose files exist and validates the choice', async () => {
    const soundsRoot = mkdtempSync(path.join(tmpdir(), 'nexdesk-sounds-'));
    writeFileSync(path.join(soundsRoot, 'white-noise.wav'), 'RIFF-test-data');
    const mgr = createFocusManager({ database: db, now: () => now, soundsDir: soundsRoot });
    try {
      assert.deepStrictEqual(mgr.getSounds().map(sound => sound.id), ['none', 'white_noise']);
      await assert.rejects(() => mgr.startSession(1, { ambientSound: 'rain' }), /not available/);

      const session = await mgr.startSession(1, { ambientSound: 'white_noise', soundVolume: 0.5 });
      assert.strictEqual(session.ambient_sound, 'white_noise');
      assert.strictEqual(session.sound_volume, 0.5);

      const changed = await mgr.setSound(session.id, 'white_noise', 0.25);
      assert.strictEqual(changed.name, 'White Noise');
      assert.strictEqual((await mgr.getSession(session.id)).sound_volume, 0.25);

      // Zero is a real volume (muted), not a missing value.
      const silent = await mgr.startSession(1, { ambientSound: 'white_noise', soundVolume: 0 });
      assert.strictEqual(silent.sound_volume, 0);
      await mgr.setSound(silent.id, 'white_noise', 0);
      assert.strictEqual((await mgr.getSession(silent.id)).sound_volume, 0);

      // The generic PATCH endpoint validates sound fields instead of writing junk.
      await assert.rejects(() => mgr.updateSession(silent.id, { sound_volume: 2 }), /sound_volume/);
      await assert.rejects(() => mgr.updateSession(silent.id, { sound_volume: 'loud' }), /sound_volume/);
      await assert.rejects(() => mgr.updateSession(silent.id, { ambient_sound: 'rain' }), /not available/);
      const patched = await mgr.updateSession(silent.id, { ambient_sound: 'none', sound_volume: 0.4 });
      assert.strictEqual(patched.ambient_sound, 'none');
      assert.strictEqual(patched.sound_volume, 0.4);

      assert.strictEqual(await mgr.setSound(session.id, 'rain'), null);
      assert.strictEqual(await mgr.setSound('missing-session', 'white_noise'), null);
    } finally {
      rmSync(soundsRoot, { recursive: true, force: true });
    }
  });

  it('ships valid WAV files for the default ambient catalog', () => {
    const defaultManager = createFocusManager({ database: db, now: () => now });
    const playable = defaultManager.getSounds().filter(sound => sound.id !== 'none');
    assert.ok(playable.length >= 3, 'expected at least white, pink and brown noise');
    for (const sound of playable) {
      const file = path.join(__dirname, '..', 'public', sound.file.replace(/^\//, ''));
      assert.ok(existsSync(file), `missing shipped sound ${file}`);
      assert.strictEqual(readFileSync(file).subarray(0, 4).toString(), 'RIFF');
    }
  });
});
