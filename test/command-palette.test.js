// test/command-palette.test.js — Palette macros/chains against a temp database
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const tempRoot = mkdtempSync(path.join(tmpdir(), 'nexdesk-palette-'));
process.env.NEXDESK_DB_PATH = path.join(tempRoot, 'test.db');
process.env.NEXDESK_PLUGINS_DIR = path.join(tempRoot, 'plugins');
process.env.NEXDESK_BACKUP_DIR = path.join(tempRoot, 'backups');

describe('Command palette macros and chains', () => {
  let palette;
  let db;

  before(async () => {
    ({ default: palette } = await import('../server/command-palette.js'));
    ({ default: db } = await import('../server/db.js'));
  });

  after(() => {
    db?.close();
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('persists a macro and runs its commands in order', async () => {
    const macro = await palette.createMacro({ name: 'Morning setup', description: 'Theme + go to tasks', commands: ['theme:light', 'go:tasks'] });
    assert.match(macro.id, /^macro:/);

    const row = db.prepare('SELECT * FROM palette_macros WHERE id = ?').get(macro.id);
    assert.ok(row);
    assert.deepStrictEqual(JSON.parse(row.commands), ['theme:light', 'go:tasks']);

    const result = await palette.executeCommand(macro.id, {});
    assert.strictEqual(result.type, 'macro_result');
    assert.strictEqual(result.results.length, 2);
    assert.strictEqual(result.results[0].result.type, 'theme_set');
    assert.strictEqual(result.results[0].result.value, 'light');
    assert.deepStrictEqual(result.results[1].result, { type: 'navigate', target: 'tasks' });

    // The run is recorded in the persisted history.
    const history = db.prepare('SELECT * FROM palette_history WHERE command_id = ?').get(macro.id);
    assert.ok(history);
    assert.strictEqual(history.success, 1);
  });

  it('validates macro input instead of storing broken macros', async () => {
    await assert.rejects(() => palette.createMacro({ name: '', commands: ['theme:light'] }), /Name is required/);
    await assert.rejects(() => palette.createMacro({ name: 'Empty' }), /at least one command/);
    await assert.rejects(() => palette.createMacro({ name: 'Unknown', commands: ['nope:nope'] }), /Unknown command/);

    const macro = await palette.createMacro({ name: 'Editable', commands: ['theme:light'] });
    await assert.rejects(() => palette.updateMacro(macro.id, { commands: [] }), /at least one command/);
    await assert.rejects(() => palette.updateMacro(macro.id, { id: 'other' }), /No fields to update/);
  });

  it('updates and deletes a macro in memory and in the database', async () => {
    const macro = await palette.createMacro({ name: 'Temp', commands: ['theme:light'] });

    const updated = await palette.updateMacro(macro.id, { name: 'Renamed', commands: ['theme:dark'] });
    assert.strictEqual(updated.name, 'Renamed');
    assert.deepStrictEqual(updated.commands, ['theme:dark']);
    const row = db.prepare('SELECT * FROM palette_macros WHERE id = ?').get(macro.id);
    assert.strictEqual(row.name, 'Renamed');
    assert.deepStrictEqual(JSON.parse(row.commands), ['theme:dark']);

    await palette.deleteMacro(macro.id);
    assert.strictEqual(db.prepare('SELECT 1 FROM palette_macros WHERE id = ?').get(macro.id), undefined);
    assert.strictEqual(palette.macros.has(macro.id), false);
  });

  it('runs chain steps with args and conditions', async () => {
    const chain = await palette.createChain({
      name: 'Conditional chain',
      steps: [
        { commandId: 'go:tasks' },
        { commandId: 'theme:light', condition: "data.target === 'tasks'" },
        { commandId: 'theme:dark', condition: 'data.target === "nowhere"' },
      ],
    });

    const result = await palette.executeCommand(chain.id, {});
    assert.strictEqual(result.type, 'chain_result');
    assert.strictEqual(result.steps.length, 3);
    assert.strictEqual(result.steps[0].result.type, 'navigate');
    assert.strictEqual(result.steps[1].result.type, 'theme_set');
    assert.strictEqual(result.steps[2].skipped, true);
    assert.strictEqual(result.finalData.target, 'tasks');
  });

  it('rejects circular chains instead of recursing forever', async () => {
    const chain = await palette.createChain({ name: 'Loop', steps: [{ commandId: 'go:tasks' }] });
    // The UI excludes the chain itself from its step picker, but the API must
    // also survive a chain that points back at itself.
    await palette.updateChain(chain.id, { steps: [{ commandId: chain.id }] });
    await assert.rejects(() => palette.executeCommand(chain.id, {}), /Circular palette reference/);
  });

  it('validates chain steps', async () => {
    await assert.rejects(() => palette.createChain({ name: 'No steps', steps: [] }), /at least one step/);
    await assert.rejects(() => palette.createChain({ name: 'Bad step', steps: [{}] }), /needs a commandId/);
    await assert.rejects(() => palette.createChain({ name: 'Ghost', steps: [{ commandId: 'ghost:cmd' }] }), /Unknown command/);
    await assert.rejects(() => palette.createChain({ name: 'Bad args', steps: [{ commandId: 'go:tasks', args: ['x'] }] }), /args must be an object/);
  });

  it('passes prompted arguments to the tool instead of a placeholder', async () => {
    const { default: tools } = await import('../server/tools.js');
    const originalExecute = tools.execute;
    const calls = [];
    tools.execute = async (name, args) => { calls.push({ name, args }); return { ok: true }; };
    try {
      const command = await palette.createCommand({ name: 'Summarize', action: { type: 'tool', tool: 'ai_summarize', argsPrompt: 'text' } });
      await assert.rejects(() => palette.executeCommand(command.id, {}), /needs a "text" argument/);
      const result = await palette.executeCommand(command.id, { text: 'hello world' });
      assert.deepStrictEqual(calls, [{ name: 'ai_summarize', args: { text: 'hello world' } }]);
      assert.strictEqual(result.type, 'tool_result');
    } finally {
      tools.execute = originalExecute;
    }
  });

  it('refuses to create a command without an action or edit built-ins', async () => {
    await assert.rejects(() => palette.createCommand({ name: 'No action' }), /Action/);
    await assert.rejects(() => palette.updateCommand('theme:light', { name: 'Renamed' }), /built-in/);
    await assert.rejects(() => palette.deleteCommand('theme:light'), /built-in/);
  });

  it('lists macros and chains alongside commands in search', async () => {
    const entries = palette.searchCommands('', { limit: 500 });
    assert.ok(entries.some(entry => entry.type === 'macro'));
    assert.ok(entries.some(entry => entry.type === 'chain'));

    const onlyCustom = palette.searchCommands('', { category: 'custom', limit: 500 });
    assert.ok(onlyCustom.some(entry => entry.type === 'macro'));
    assert.ok(onlyCustom.some(entry => entry.type === 'chain'));

    // Odd inputs from the query string must not crash or return everything.
    assert.ok(palette.searchCommands(undefined).length > 0);
    assert.strictEqual(palette.searchCommands('', { limit: -5 }).length, 1);
    assert.strictEqual(palette.getHistory(Number.NaN).length <= 50, true);
  });
});
