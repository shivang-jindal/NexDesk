// test/workflow-executors.test.js — Workflow engine and node executors
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { createWorkflowEngine } from '../server/workflow-core.js';
import { UNSUPPORTED_NODE_TYPES, resolveTemplate, getPath } from '../server/workflow-executors.js';

function createDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE notes (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, content TEXT, tags TEXT DEFAULT '[]', created_at INTEGER DEFAULT 1, updated_at INTEGER DEFAULT 1);
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
  `);
  return db;
}

describe('Workflow engine', () => {
  let db;
  let engine;

  before(() => {
    db = createDb();
    engine = createWorkflowEngine({
      database: db,
      toolRegistry: { execute: async (name, args) => ({ tool: name, args }) },
    });
  });

  after(() => db.close());

  it('resolves templates and paths', () => {
    assert.strictEqual(resolveTemplate('{{user.name}}', { user: { name: 'Ada' } }), 'Ada');
    assert.strictEqual(resolveTemplate('Hi {{missing}}', {}), 'Hi {{missing}}');
    assert.strictEqual(resolveTemplate('{{count}}', { count: 3 }), 3);
    assert.deepStrictEqual(getPath({ a: { b: [1, 2] } }, 'a.b'), [1, 2]);
    assert.strictEqual(getPath({}, 'a.b'), undefined);
  });

  it('executes a workflow and persists the execution', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Greeting',
      nodes: [
        { id: '1', type: 'trigger.manual' },
        { id: '2', type: 'data.transform', config: { mapping: { greeting: 'Hello {{name}}' } } },
        { id: '3', type: 'output.response', config: { template: '{{greeting}}!' } },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
      ],
    });

    const result = await engine.executeWorkflow(workflow.id, { name: 'Ada' });
    assert.strictEqual(result, 'Hello Ada!');

    const executions = await engine.listExecutions(workflow.id);
    assert.strictEqual(executions.length, 1);
    assert.strictEqual(executions[0].status, 'completed');
  });

  it('routes condition branches by source handle', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Condition',
      nodes: [
        { id: 'start', type: 'trigger.manual' },
        { id: 'check', type: 'logic.condition', config: { expression: 'input.value > 5' } },
        { id: 'yes', type: 'output.log', config: { prefix: 'yes' } },
        { id: 'no', type: 'output.log', config: { prefix: 'no' } },
      ],
      edges: [
        { source: 'start', target: 'check' },
        { source: 'check', target: 'yes', sourceHandle: 'true' },
        { source: 'check', target: 'no', sourceHandle: 'false' },
      ],
    });

    await engine.executeWorkflow(workflow.id, { value: 10 });
    let [execution] = await engine.listExecutions(workflow.id);
    let started = execution.logs.filter(log => log.type === 'start').map(log => log.nodeId);
    assert.ok(started.includes('yes'));
    assert.ok(!started.includes('no'));

    await engine.executeWorkflow(workflow.id, { value: 1 });
    [execution] = await engine.listExecutions(workflow.id);
    started = execution.logs.filter(log => log.type === 'start').map(log => log.nodeId);
    assert.ok(started.includes('no'));
    assert.ok(!started.includes('yes'));
  });

  it('runs a loop body once per item up to maxIterations', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Loop',
      nodes: [
        { id: '1', type: 'trigger.manual' },
        { id: '2', type: 'logic.loop', config: { collection: 'items', maxIterations: 2 } },
        { id: '3', type: 'action.create_note', config: { titleTemplate: 'Note {{item}}', contentTemplate: 'index {{index}}' } },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
      ],
    });

    await engine.executeWorkflow(workflow.id, { items: ['a', 'b', 'c'] });
    const notes = db.prepare('SELECT title, content FROM notes ORDER BY id').all();
    assert.deepStrictEqual(notes.map(note => note.title), ['Note a', 'Note b']);
    assert.deepStrictEqual(notes.map(note => note.content), ['index 0', 'index 1']);
  });

  it('passes the input through a delay node', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Delay',
      nodes: [
        { id: '1', type: 'trigger.manual' },
        { id: '2', type: 'logic.delay', config: { ms: 0 } },
        { id: '3', type: 'output.response', config: { template: '{{value}}' } },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
      ],
    });

    const result = await engine.executeWorkflow(workflow.id, { value: 'kept' });
    assert.strictEqual(result, 'kept');
  });

  it('stops a branch when a filter rejects the input', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Filter',
      nodes: [
        { id: '1', type: 'trigger.manual' },
        { id: '2', type: 'logic.filter', config: { predicate: 'input.keep' } },
        { id: '3', type: 'output.log', config: { prefix: 'kept' } },
      ],
      edges: [
        { source: '1', target: '2' },
        { source: '2', target: '3' },
      ],
    });

    await engine.executeWorkflow(workflow.id, { keep: false });
    const [execution] = await engine.listExecutions(workflow.id);
    const started = execution.logs.filter(log => log.type === 'start').map(log => log.nodeId);
    assert.ok(!started.includes('3'));
  });

  it('fails loudly for every node type the engine cannot run', async () => {
    assert.ok(UNSUPPORTED_NODE_TYPES.size > 0);

    for (const type of UNSUPPORTED_NODE_TYPES) {
      const workflow = await engine.createWorkflow({
        name: `Unsupported ${type}`,
        nodes: [{ id: 'only', type }],
        edges: [],
      });
      await assert.rejects(
        () => engine.executeWorkflow(workflow.id, { value: 1 }),
        (error) => {
          assert.match(error.message, /cannot run inside the workflow engine|not supported/);
          return true;
        },
        `${type} must reject instead of silently passing input through`
      );

      const [execution] = await engine.listExecutions(workflow.id);
      assert.strictEqual(execution.status, 'failed');
      assert.ok(execution.error);
    }
  });

  it('rejects unknown node types', async () => {
    const workflow = await engine.createWorkflow({
      name: 'Unknown',
      nodes: [{ id: '1', type: 'action.does_not_exist' }],
      edges: [],
    });
    await assert.rejects(() => engine.executeWorkflow(workflow.id, {}), /Unknown node type/);
  });

  it('reports which declared node types are supported', () => {
    const types = engine.getNodeTypes();
    assert.ok(types.length > 0);
    for (const entry of types) {
      assert.strictEqual(entry.supported, !UNSUPPORTED_NODE_TYPES.has(entry.type), `${entry.type} supported flag`);
    }
  });

  it('fails with a clear message when an executor needs missing infrastructure', async () => {
    const bareEngine = createWorkflowEngine({ database: db });

    const toolWorkflow = await bareEngine.createWorkflow({ name: 'Tool', nodes: [{ id: '1', type: 'action.tool_call', config: { tool: 'anything' } }], edges: [] });
    await assert.rejects(() => bareEngine.executeWorkflow(toolWorkflow.id, {}), /tool registry/);

    const chatWorkflow = await bareEngine.createWorkflow({ name: 'Chat', nodes: [{ id: '1', type: 'action.ai_chat' }], edges: [] });
    await assert.rejects(() => bareEngine.executeWorkflow(chatWorkflow.id, {}), /AI provider/);
  });

  it('clears the code execution timeout once the code returns', async () => {
    const executor = engine.nodeExecutors.get('action.code_exec');
    const armed = () => process.getActiveResourcesInfo().filter(resource => resource === 'Timeout').length;
    const before = armed();
    const output = await executor({ config: { code: 'return 7', timeout: 30000 } }, {}, {});
    assert.deepStrictEqual(output.code_result, 7);
    assert.strictEqual(armed(), before, 'the timeout timer must be cleared, not left running');
  });

  it('rejects unsafe or invalid executor config', async () => {
    const run = async (type, config, input = {}) => {
      const workflow = await engine.createWorkflow({ name: `${type} invalid`, nodes: [{ id: '1', type, config }], edges: [] });
      return engine.executeWorkflow(workflow.id, input);
    };

    await assert.rejects(() => run('action.code_exec', { language: 'python', code: 'print(1)' }), /Unsupported language/);
    await assert.rejects(() => run('action.http_request', { url: 'file:///etc/passwd' }), /Unsupported URL protocol/);
    await assert.rejects(() => run('data.query', { table: 'users' }), /not queryable/);
    await assert.rejects(() => run('logic.loop', { collection: 'missing' }), /did not resolve to an array/);
  });
});
