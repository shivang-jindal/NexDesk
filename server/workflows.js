// workflows.js — AI Agent Workflow System
// Visual flow builder with nodes, edges, execution engine
import db from './db.js';
import tools from './tools.js';
import { createRhode } from './rhode.js';
import { randomBytes } from 'node:crypto';

// Built-in node types
const NODE_TYPES = {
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

class WorkflowEngine {
  constructor() {
    this.workflows = new Map();
    this.executions = new Map();
    this.nodeExecutors = new Map();
    this.registerBuiltinExecutors();
  }

  registerBuiltinExecutors() {
    // Tool Call Executor
    this.nodeExecutors.set('action.tool_call', async (node, input, context) => {
      const { tool, args } = node.config;
      const resolvedArgs = this.resolveTemplate(args, input, context);
      const result = await tools.execute(tool, resolvedArgs, context);
      return { ...input, tool_result: result };
    });

    // AI Chat Executor
    this.nodeExecutors.set('action.ai_chat', async (node, input, context) => {
      const { provider, model, systemPrompt, temperature } = node.config;
      const rhode = await createRhode(provider);
      if (model) rhode.provider.model = model;
      
      const messages = [
        { role: 'system', content: systemPrompt || 'You are a helpful assistant.' },
        { role: 'user', content: this.resolveTemplate(input.content || JSON.stringify(input), input, context) }
      ];
      
      const { content } = await rhode.chat(messages[1].content, { 
        providerId: provider,
        systemPrompt: messages[0].content 
      });
      
      return { ...input, ai_response: content };
    });

    // AI Extract Executor
    this.nodeExecutors.set('action.ai_extract', async (node, input, context) => {
      const { schema, prompt } = node.config;
      const rhode = await createRhode();
      
      const extractPrompt = `${prompt || 'Extract structured data from the following:'}\n\nSchema: ${JSON.stringify(schema)}\n\nInput: ${JSON.stringify(input)}`;
      const { content } = await rhode.chat(extractPrompt);
      
      try {
        const extracted = JSON.parse(content);
        return { ...input, extracted };
      } catch {
        return { ...input, extracted: content };
      }
    });

    // Code Execution Executor (sandboxed)
    this.nodeExecutors.set('action.code_exec', async (node, input, context) => {
      const { language, code, timeout } = node.config;
      const resolvedCode = this.resolveTemplate(code, input, context);
      
      if (language === 'javascript') {
        // Simple sandboxed execution
        const sandbox = {
          input,
          context,
          console: { log: (...args) => context.logs?.push({ level: 'info', args }) },
          setTimeout,
          Promise,
          JSON,
          Math,
          Date,
          Array,
          Object,
          String,
          Number,
          Boolean,
        };
        
        const fn = new Function(...Object.keys(sandbox), `"use strict"; ${resolvedCode}`);
        const result = await Promise.race([
          fn(...Object.values(sandbox)),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeout || 5000))
        ]);
        
        return { ...input, code_result: result };
      }
      
      throw new Error(`Unsupported language: ${language}`);
    });

    // HTTP Request Executor
    this.nodeExecutors.set('action.http_request', async (node, input, context) => {
      const { url, method, headers, bodyTemplate } = node.config;
      const resolvedUrl = this.resolveTemplate(url, input, context);
      const resolvedBody = bodyTemplate ? this.resolveTemplate(bodyTemplate, input, context) : undefined;
      const resolvedHeaders = this.resolveTemplate(headers, input, context);
      
      const response = await fetch(resolvedUrl, {
        method: method || 'GET',
        headers: { 'Content-Type': 'application/json', ...resolvedHeaders },
        body: resolvedBody ? JSON.stringify(resolvedBody) : undefined,
      });
      
      const data = await response.json().catch(() => response.text());
      return { ...input, http_response: { status: response.status, data } };
    });

    // Condition Executor
    this.nodeExecutors.set('logic.condition', async (node, input, context) => {
      const { expression } = node.config;
      const resolved = this.resolveTemplate(expression, input, context);
      
      try {
        const result = new Function('input', 'context', `return ${resolved}`)(input, context);
        return { ...input, _branch: result ? 'true' : 'false' };
      } catch (e) {
        return { ...input, _branch: 'false', _error: e.message };
      }
    });

    // Delay Executor
    this.nodeExecutors.set('logic.delay', async (node, input, context) => {
      const { ms } = node.config;
      await new Promise(r => setTimeout(r, ms || 1000));
      return input;
    });

    // Transform Executor
    this.nodeExecutors.set('data.transform', async (node, input, context) => {
      const { mapping } = node.config;
      const output = {};
      for (const [key, template] of Object.entries(mapping)) {
        output[key] = this.resolveTemplate(template, input, context);
      }
      return { ...input, ...output };
    });

    // Create Task Executor
    this.nodeExecutors.set('action.create_task', async (node, input, context) => {
      const { projectId, titleTemplate, descriptionTemplate } = node.config;
      const title = this.resolveTemplate(titleTemplate, input, context);
      const description = this.resolveTemplate(descriptionTemplate, input, context);
      
      const result = await tools.execute('create_task', { 
        project_id: projectId, 
        title, 
        description 
      }, context);
      
      return { ...input, created_task: result };
    });

    // Response Output Executor
    this.nodeExecutors.set('output.response', async (node, input, context) => {
      const { template } = node.config;
      const response = this.resolveTemplate(template, input, context);
      context.workflowResponse = response;
      return input;
    });

    // Log Executor
    this.nodeExecutors.set('output.log', async (node, input, context) => {
      const { level, prefix } = node.config;
      const message = `${prefix} ${JSON.stringify(input)}`;
      context.logs = context.logs || [];
      context.logs.push({ level: level || 'info', message, timestamp: Date.now() });
      return input;
    });
  }

  resolveTemplate(template, input, context) {
    if (typeof template !== 'string') return template;
    
    return template.replace(/\{\{(\w+)\}\}/g, (match, path) => {
      const value = this.getPath(input, path) ?? this.getPath(context, path);
      return value !== undefined ? JSON.stringify(value) : match;
    });
  }

  getPath(obj, path) {
    return path.split('.').reduce((o, k) => o?.[k], obj);
  }

  // Workflow CRUD
  async createWorkflow(definition) {
    const id = randomBytes(16).toString('hex');
    const workflow = {
      id,
      name: definition.name,
      description: definition.description,
      version: 1,
      nodes: definition.nodes || [],
      edges: definition.edges || [],
      config: definition.config || {},
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    
    db.prepare(`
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
    
    const row = db.prepare('SELECT * FROM workflows WHERE id = ?').get(id);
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
    const rows = db.prepare('SELECT * FROM workflows ORDER BY updated_at DESC').all();
    return rows.map(r => ({
      ...r,
      nodes: JSON.parse(r.nodes),
      edges: JSON.parse(r.edges),
      config: JSON.parse(r.config || '{}'),
    }));
  }

  async updateWorkflow(id, updates) {
    const workflow = await this.getWorkflow(id);
    if (!workflow) throw new Error('Workflow not found');
    
    Object.assign(workflow, updates, { updatedAt: Date.now(), version: workflow.version + 1 });
    
    db.prepare(`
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
    db.prepare('DELETE FROM workflows WHERE id = ?').run(id);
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
    };
    
    this.executions.set(executionId, execution);
    
    // Persist execution
    db.prepare(`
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
      
      db.prepare(`
        UPDATE workflow_executions SET status=?, output=?, logs=?, completed_at=?, node_outputs=?
        WHERE id=?
      `).run('completed', JSON.stringify(result), JSON.stringify(execution.logs), execution.completedAt, JSON.stringify(execution.nodeOutputs), executionId);
      
      return result;
    } catch (error) {
      execution.status = 'failed';
      execution.error = error.message;
      execution.completedAt = Date.now();
      
      db.prepare(`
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
    const reverseAdjacency = new Map();
    
    // Build adjacency lists
    for (const edge of edges) {
      if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
      adjacency.get(edge.source).push({ target: edge.target, sourceHandle: edge.sourceHandle, targetHandle: edge.targetHandle });
      
      if (!reverseAdjacency.has(edge.target)) reverseAdjacency.set(edge.target, []);
      reverseAdjacency.get(edge.target).push(edge.source);
    }
    
    // Find entry nodes (no incoming edges)
    const entryNodes = nodes.filter(n => !reverseAdjacency.has(n.id));
    if (entryNodes.length === 0 && nodes.length > 0) {
      // If no clear entry, start with first node
      entryNodes.push(nodes[0]);
    }
    
    const nodeOutputs = {};
    const visited = new Set();
    
    async function executeNode(nodeId, nodeInput) {
      if (visited.has(nodeId)) return nodeOutputs[nodeId];
      
      const node = nodeMap.get(nodeId);
      if (!node) throw new Error(`Node not found: ${nodeId}`);
      
      const nodeType = NODE_TYPES[node.type];
      if (!nodeType) throw new Error(`Unknown node type: ${node.type}`);
      
      execution.logs.push({ timestamp: Date.now(), nodeId, type: 'start', input: nodeInput });
      
      const executor = this.nodeExecutors.get(node.type);
      let output;
      
      if (executor) {
        output = await executor(node, nodeInput, execution);
      } else {
        // Pass-through for unknown types
        output = nodeInput;
      }
      
      execution.nodeOutputs[nodeId] = output;
      nodeOutputs[nodeId] = output;
      visited.add(nodeId);
      
      execution.logs.push({ timestamp: Date.now(), nodeId, type: 'complete', output });
      
      // Execute downstream nodes
      const outgoing = adjacency.get(nodeId) || [];
      for (const edge of outgoing) {
        // For condition nodes, route based on branch
        let nextInput = output;
        if (node.type === 'logic.condition') {
          const branch = output._branch === 'true' ? 'true' : 'false';
          if (edge.sourceHandle !== branch) continue;
          nextInput = { ...output, _branch: undefined };
        }
        
        await executeNode(edge.target, nextInput);
      }
      
      return output;
    }
    
    // Execute all entry nodes
    for (const entryNode of entryNodes) {
      await executeNode(entryNode.id, input);
    }
    
    // Return output from output nodes or last node
    const outputNodes = nodes.filter(n => n.type.startsWith('output.'));
    if (outputNodes.length > 0) {
      return execution.nodeOutputs[outputNodes[0].id]?.workflowResponse || nodeOutputs[outputNodes[0].id];
    }
    
    // Return last executed node's output
    const lastNode = [...visited].pop();
    return execution.nodeOutputs[lastNode] || input;
  }

  async getExecution(id) {
    if (this.executions.has(id)) return this.executions.get(id);
    
    const row = db.prepare('SELECT * FROM workflow_executions WHERE id = ?').get(id);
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
    const rows = db.prepare('SELECT * FROM workflow_executions WHERE workflow_id = ? ORDER BY started_at DESC LIMIT ?').all(workflowId, limit);
    return rows.map(r => ({
      ...r,
      input: JSON.parse(r.input),
      output: r.output ? JSON.parse(r.output) : null,
      logs: JSON.parse(r.logs),
    }));
  }

  // Templates
  getNodeTypes() {
    return Object.entries(NODE_TYPES).map(([type, config]) => ({ type, ...config }));
  }

  getTemplates() {
    return [
      {
        id: 'ai_research',
        name: 'AI Research Agent',
        description: 'Research a topic and create a summary note',
        nodes: [
          { id: '1', type: 'trigger.manual', position: { x: 100, y: 100 } },
          { id: '2', type: 'action.ai_chat', position: { x: 300, y: 100 }, config: { systemPrompt: 'You are a research assistant. Research the topic thoroughly.' } },
          { id: '3', type: 'action.create_note', position: { x: 500, y: 100 }, config: { titleTemplate: 'Research: {{topic}}', contentTemplate: '{{ai_response}}' } },
          { id: '4', type: 'output.response', position: { x: 700, y: 100 }, config: { template: 'Research complete! Created note: {{created_task.id}}' } },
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
    ];
  }
}

// Initialize database tables
function initWorkflowTables() {
  db.exec(`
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

initWorkflowTables();

export const workflows = new WorkflowEngine();
export default workflows;