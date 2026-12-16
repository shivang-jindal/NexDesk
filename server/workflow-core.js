// workflow-core.js — AI Agent Workflow engine with an injected database/tool registry.
// Visual flow builder with nodes, edges and a real execution engine.
// Kept free of app-wide singletons so it can be unit-tested against a temp DB.
import { randomBytes } from 'node:crypto';
import { createNodeExecutors, resolveTemplate, getPath, UNSUPPORTED_NODE_TYPES } from './workflow-executors.js';

// Built-in node types
export const NODE_TYPES = {
  // Triggers
  'trigger.manual': { name: 'Manual Trigger', category: 'trigger', inputs: 0, outputs: 1, config: {} },
  'trigger.schedule': { name: 'Schedule', category: 'trigger', inputs: 0, outputs: 1, config: { cron: '', timezone: 'UTC' } },
  'trigger.webhook': { name: 'Webhook', category: 'trigger', inputs: 0, outputs: 1, config: { path: '', method: 'POST' } },
  'trigger.ai_intent': { name: 'AI Intent', category: 'trigger', inputs: 0, outputs: 1, config: { intent: '', examples: [] } },

  // Actions
  'action.tool_call': { name: 'Tool Call', category: 'action', inputs: 1, outputs: 1, config: { tool: '', args: {} } },
  'action.ai_chat': { name: 'AI Chat', category: 'action', inputs: 1, outputs: 1, config: { provider: '', model: '', systemPrompt: '', temperature: 0.7 } },
  'action.ai_extract': { name: 'AI Extract', category: 'action', inputs: 1, outputs: 1, config: { schema: {}, prompt: '' } },
  'action.ai_summarize': { name: 'AI Summarize', category: 'action', inputs: 1, outputs: 1, config: { maxLength: 200, style: 'bullet' } },
  'action.create_task': { name: 'Create Task', category: 'action', inputs: 1, outputs: 1, config: { projectId: null, titleTemplate: '', descriptionTemplate: '' } },
  'action.create_note': { name: 'Create Note', category: 'action', inputs: 1, outputs: 1, config: { projectId: null, titleTemplate: '', contentTemplate: '' } },
  'action.send_notification': { name: 'Send Notification', category: 'action', inputs: 1, outputs: 1, config: { title: '', body: '', channel: 'in_app' } },
  'action.http_request': { name: 'HTTP Request', category: 'action', inputs: 1, outputs: 1, config: { url: '', method: 'GET', headers: {}, bodyTemplate: '' } },
  'action.code_exec': { name: 'Code Execution', category: 'action', inputs: 1, outputs: 1, config: { language: 'javascript', code: '', timeout: 5000 } },

  // Logic
  'logic.condition': { name: 'Condition', category: 'logic', inputs: 1, outputs: 2, config: { expression: '' } },
  'logic.branch': { name: 'Branch', category: 'logic', inputs: 1, outputs: 3, config: { cases: [] } },
  'logic.loop': { name: 'Loop', category: 'logic', inputs: 1, outputs: 1, config: { collection: '', maxIterations: 10 } },
  'logic.delay': { name: 'Delay', category: 'logic', inputs: 1, outputs: 1, config: { ms: 1000 } },
  'logic.merge': { name: 'Merge', category: 'logic', inputs: 2, outputs: 1, config: {} },
  'logic.filter': { name: 'Filter', category: 'logic', inputs: 1, outputs: 1, config: { predicate: '' } },
  'logic.map': { name: 'Map', category: 'logic', inputs: 1, outputs: 1, config: { transform: '' } },

  // Data
  'data.transform': { name: 'Transform', category: 'data', inputs: 1, outputs: 1, config: { mapping: {} } },
  'data.aggregate': { name: 'Aggregate', category: 'data', inputs: 1, outputs: 1, config: { groupBy: '', operations: [] } },
  'data.query': { name: 'Database Query', category: 'data', inputs: 1, outputs: 1, config: { table: '', where: {}, select: [] } },
  'data.cache_get': { name: 'Cache Get', category: 'data', inputs: 1, outputs: 1, config: { key: '' } },
  'data.cache_set': { name: 'Cache Set', category: 'data', inputs: 1, outputs: 1, config: { key: '', ttl: 3600 } },

  // Output
  'output.response': { name: 'Response', category: 'output', inputs: 1, outputs: 0, config: { template: '' } },
  'output.log': { name: 'Log', category: 'output', inputs: 1, outputs: 0, config: { level: 'info', prefix: '' } },
  'output.webhook': { name: 'Webhook Response', category: 'output', inputs: 1, outputs: 0, config: { url: '', method: 'POST' } },
};

export const WORKFLOW_TEMPLATES = [
  {
    id: 'ai_research',
    name: 'AI Research Agent',
    description: 'Research a topic and create a summary note',
    nodes: [
      { id: '1', type: 'trigger.manual', position: { x: 100, y: 100 } },
      { id: '2', type: 'action.ai_chat', position: { x: 300, y: 100 }, config: { systemPrompt: 'You are a research assistant. Research the topic thoroughly.' } },
      { id: '3', type: 'action.create_note', position: { x: 500, y: 100 }, config: { titleTemplate: 'Research: {{topic}}', contentTemplate: '{{ai_response}}' } },
      { id: '4', type: 'output.response', position: { x: 700, y: 100 }, config: { template: 'Research complete! Created note #{{created_note.id}}' } },
    ],
    edges: [
      { source: '1', target: '2' },
      { source: '2', target: '3' },
      { source: '3', target: '4' },
    ],
  },
  {
    id: 'task_breaker',
    name: 'Goal to Tasks',
    description: 'Break down a goal into actionable tasks',
    nodes: [
      { id: '1', type: 'trigger.manual', position: { x: 100, y: 100 } },
      { id: '2', type: 'action.ai_extract', position: { x: 300, y: 100 }, config: { schema: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, description: { type: 'string' }, priority: { type: 'number' } } } }, prompt: 'Break this goal into specific, actionable tasks.' } },
      { id: '3', type: 'logic.loop', position: { x: 500, y: 100 }, config: { collection: 'extracted', maxIterations: 20 } },
      { id: '4', type: 'action.create_task', position: { x: 700, y: 100 }, config: { titleTemplate: '{{item.title}}', descriptionTemplate: '{{item.description}}' } },
    ],
    edges: [
      { source: '1', target: '2' },
      { source: '2', target: '3' },
      { source: '3', target: '4' },
    ],
  },
  {
    id: 'filter_tasks',
    name: 'Filter High Priority',
    description: 'Keep only high-priority items, then log the result',
    nodes: [
      { id: '1', type: 'trigger.manual', position: { x: 100, y: 100 } },
      { id: '2', type: 'logic.filter', position: { x: 300, y: 100 }, config: { predicate: 'input.priority >= 5' } },
      { id: '3', type: 'output.log', position: { x: 500, y: 100 }, config: { prefix: 'High priority:' } },
    ],
    edges: [
      { source: '1', target: '2' },
      { source: '2', target: '3' },
    ],
  },
];

class WorkflowEngine {
  constructor({ database, toolRegistry = null, createChat = null, notify = null } = {}) {
    if (!database) throw new Error('database is required');
    this.database = database;
    this.workflows = new Map();
    this.executions = new Map();
    this.nodeExecutors = createNodeExecutors({ database, toolRegistry, createChat, notify });
    this.initTables();
  }

  initTables() {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS workflows (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT,
        version INTEGER DEFAULT 1,
        nodes TEXT NOT NULL,
        edges TEXT NOT NULL,
        config TEXT DEFAULT '{}',
        created_at INTEGER,
        updated_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS workflow_executions (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        status TEXT NOT NULL,
        input TEXT NOT NULL,
        output TEXT,
        logs TEXT DEFAULT '[]',
        started_at INTEGER,
        completed_at INTEGER,
        error TEXT,
        node_outputs TEXT DEFAULT '{}',
        FOREIGN KEY (workflow_id) REFERENCES workflows(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_workflow_executions_workflow ON workflow_executions(workflow_id);
      CREATE INDEX IF NOT EXISTS idx_workflow_executions_status ON workflow_executions(status);
    `);
  }

  resolveTemplate(template, input, context) {
    return resolveTemplate(template, input, context);
  }

  getPath(obj, path) {
    return getPath(obj, path);
  }

  hasExecutor(type) {
    return this.nodeExecutors.has(type);
  }

  // Workflow CRUD
  async createWorkflow(definition = {}) {
    const name = String(definition.name || '').trim();
    if (!name) throw new Error('Workflow name is required');
    if (definition.nodes !== undefined && !Array.isArray(definition.nodes)) throw new Error('nodes must be an array');
    if (definition.edges !== undefined && !Array.isArray(definition.edges)) throw new Error('edges must be an array');

    const id = randomBytes(16).toString('hex');
    const workflow = {
      id,
      name,
      description: definition.description || '',
      version: 1,
      nodes: definition.nodes || [],
      edges: definition.edges || [],
      config: definition.config || {},
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.database.prepare(`
      INSERT INTO workflows (id, name, description, version, nodes, edges, config, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(
      id, workflow.name, workflow.description, workflow.version,
      JSON.stringify(workflow.nodes), JSON.stringify(workflow.edges),
      JSON.stringify(workflow.config), workflow.createdAt, workflow.updatedAt
    );

    this.workflows.set(id, workflow);
    return workflow;
  }

  async getWorkflow(id) {
    if (this.workflows.has(id)) return this.workflows.get(id);

    const row = this.database.prepare('SELECT * FROM workflows WHERE id = ?').get(id);
    if (!row) return null;

    const workflow = {
      ...row,
      nodes: JSON.parse(row.nodes),
      edges: JSON.parse(row.edges),
      config: JSON.parse(row.config || '{}'),
    };

    this.workflows.set(id, workflow);
    return workflow;
  }

  async listWorkflows() {
    const rows = this.database.prepare('SELECT * FROM workflows ORDER BY updated_at DESC').all();
    return rows.map(r => ({
      ...r,
      nodes: JSON.parse(r.nodes),
      edges: JSON.parse(r.edges),
      config: JSON.parse(r.config || '{}'),
    }));
  }

  async updateWorkflow(id, updates = {}) {
    const workflow = await this.getWorkflow(id);
    if (!workflow) throw new Error('Workflow not found');

    for (const key of ['name', 'description', 'nodes', 'edges', 'config']) {
      if (updates[key] === undefined) continue;
      if ((key === 'nodes' || key === 'edges') && !Array.isArray(updates[key])) throw new Error(`${key} must be an array`);
      workflow[key] = updates[key];
    }
    if (!String(workflow.name || '').trim()) throw new Error('Workflow name is required');
    workflow.updatedAt = Date.now();
    workflow.version = (workflow.version || 1) + 1;

    this.database.prepare(`
      UPDATE workflows SET name=?, description=?, version=?, nodes=?, edges=?, config=?, updated_at=?
      WHERE id=?
    `).run(
      workflow.name, workflow.description, workflow.version,
      JSON.stringify(workflow.nodes), JSON.stringify(workflow.edges),
      JSON.stringify(workflow.config), workflow.updatedAt, id
    );

    return workflow;
  }

  async deleteWorkflow(id) {
    this.database.prepare('DELETE FROM workflows WHERE id = ?').run(id);
    this.workflows.delete(id);
  }

  // Execution Engine
  async executeWorkflow(workflowId, input = {}, options = {}) {
    const workflow = await this.getWorkflow(workflowId);
    if (!workflow) throw new Error('Workflow not found');

    const executionId = randomBytes(16).toString('hex');
    const execution = {
      id: executionId,
      workflowId,
      status: 'running',
      input,
      output: null,
      logs: [],
      startedAt: Date.now(),
      completedAt: null,
      error: null,
      nodeOutputs: {},
      options,
    };

    this.executions.set(executionId, execution);

    this.database.prepare(`
      INSERT INTO workflow_executions (id, workflow_id, status, input, output, logs, started_at, completed_at, error, node_outputs)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `).run(
      executionId, workflowId, 'running', JSON.stringify(input), null, JSON.stringify([]),
      execution.startedAt, null, null, JSON.stringify({})
    );

    try {
      const result = await this.executeGraph(workflow, input, execution);
      execution.status = 'completed';
      execution.output = result;
      execution.completedAt = Date.now();

      this.database.prepare(`
        UPDATE workflow_executions SET status=?, output=?, logs=?, completed_at=?, node_outputs=?
        WHERE id=?
      `).run('completed', JSON.stringify(result), JSON.stringify(execution.logs), execution.completedAt, JSON.stringify(execution.nodeOutputs), executionId);

      return result;
    } catch (error) {
      execution.status = 'failed';
      execution.error = error.message;
      execution.completedAt = Date.now();

      this.database.prepare(`
        UPDATE workflow_executions SET status=?, error=?, logs=?, completed_at=?, node_outputs=?
        WHERE id=?
      `).run('failed', error.message, JSON.stringify(execution.logs), execution.completedAt, JSON.stringify(execution.nodeOutputs), executionId);

      throw error;
    }
  }

  async executeGraph(workflow, input, execution) {
    const { nodes, edges } = workflow;
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const adjacency = new Map();
    const incoming = new Map();

    for (const edge of edges) {
      if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
      adjacency.get(edge.source).push(edge);
      incoming.set(edge.target, (incoming.get(edge.target) || 0) + 1);
    }

    // Entry nodes: no incoming edges.
    const entryNodes = nodes.filter(n => !incoming.has(n.id));
    if (entryNodes.length === 0 && nodes.length > 0) entryNodes.push(nodes[0]);

    const visited = new Set(); // `${scope}|${nodeId}`
    const nodeOutputs = {};

    const executeNode = async (nodeId, nodeInput, scope = 'root') => {
      const key = `${scope}|${nodeId}`;
      if (visited.has(key)) return nodeOutputs[nodeId];

      const node = nodeMap.get(nodeId);
      if (!node) throw new Error(`Node not found: ${nodeId}`);
      if (!NODE_TYPES[node.type]) throw new Error(`Unknown node type: ${node.type}`);

      const executor = this.nodeExecutors.get(node.type);
      if (!executor) {
        throw new Error(`No executor is registered for node type "${node.type}". Supported types: ${[...this.nodeExecutors.keys()].join(', ')}`);
      }

      execution.logs.push({ timestamp: Date.now(), nodeId, type: 'start', input: nodeInput });
      let output = await executor(node, nodeInput, execution);
      execution.nodeOutputs[nodeId] = output;
      nodeOutputs[nodeId] = output;
      visited.add(key);
      execution.logs.push({ timestamp: Date.now(), nodeId, type: 'complete', output });

      const outgoing = adjacency.get(nodeId) || [];

      // Loop: run the downstream subgraph once per item, each in its own scope.
      if (node.type === 'logic.loop') {
        const items = output?._loop?.items || [];
        const results = [];
        for (let index = 0; index < items.length; index++) {
          const iterationInput = { ...output, item: items[index], index, loop: { index, total: items.length } };
          delete iterationInput._loop;
          for (const edge of outgoing) {
            results.push(await executeNode(edge.target, iterationInput, `${scope}|loop:${nodeId}:${index}`));
          }
        }
        const final = { ...output, loop_results: results };
        delete final._loop;
        execution.nodeOutputs[nodeId] = final;
        nodeOutputs[nodeId] = final;
        return final;
      }

      // Filter: stop the branch when the predicate is false.
      if (output && output._filtered) return output;

      // Branch routing: handled edges match the branch value; unlabeled edges
      // are the default only when no handled edge matched.
      let nextEdges = outgoing;
      if (output && output._branch !== undefined) {
        const handled = outgoing.filter(edge => edge.sourceHandle);
        const matched = handled.filter(edge => edge.sourceHandle === output._branch);
        if (matched.length) {
          nextEdges = matched;
        } else if (node.type === 'logic.condition' && !handled.length) {
          // Legacy unlabeled condition graphs: first edge is the true path,
          // second is the false path.
          nextEdges = output._branch === 'true' ? outgoing.slice(0, 1) : outgoing.slice(1, 2);
        } else {
          nextEdges = outgoing.filter(edge => !edge.sourceHandle);
        }
      }

      for (const edge of nextEdges) {
        await executeNode(edge.target, output, scope);
      }
      return output;
    };

    for (const entryNode of entryNodes) {
      await executeNode(entryNode.id, input);
    }

    if (execution.workflowResponse !== undefined) return execution.workflowResponse;

    const outputNode = nodes.find(n => n.type.startsWith('output.'));
    if (outputNode && nodeOutputs[outputNode.id] !== undefined) return nodeOutputs[outputNode.id];

    const lastKey = [...visited].pop();
    const lastId = lastKey?.split('|').pop();
    return (lastId && nodeOutputs[lastId]) ?? input;
  }

  async getExecution(id) {
    if (this.executions.has(id)) return this.executions.get(id);

    const row = this.database.prepare('SELECT * FROM workflow_executions WHERE id = ?').get(id);
    if (!row) return null;

    return {
      ...row,
      input: JSON.parse(row.input),
      output: row.output ? JSON.parse(row.output) : null,
      logs: JSON.parse(row.logs),
      nodeOutputs: JSON.parse(row.node_outputs),
    };
  }

  async listExecutions(workflowId, limit = 50) {
    const rows = this.database.prepare('SELECT * FROM workflow_executions WHERE workflow_id = ? ORDER BY started_at DESC LIMIT ?')
      .all(workflowId, Math.max(1, Math.min(500, Number(limit) || 50)));
    return rows.map(r => ({
      ...r,
      input: JSON.parse(r.input),
      output: r.output ? JSON.parse(r.output) : null,
      logs: JSON.parse(r.logs),
    }));
  }

  // Templates
  getNodeTypes() {
    return Object.entries(NODE_TYPES).map(([type, config]) => ({
      type,
      ...config,
      supported: !UNSUPPORTED_NODE_TYPES.has(type),
    }));
  }

  getTemplates() {
    return WORKFLOW_TEMPLATES;
  }
}

export function createWorkflowEngine(options) {
  return new WorkflowEngine(options);
}
