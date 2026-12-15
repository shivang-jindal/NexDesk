// agents.js — Autonomous AI Agent System
// Multi-step agents with planning, tool use, and memory
import db from './db.js';
import { createRhode } from './rhode.js';
import tools from './tools.js';
import workflows from './workflows.js';
import knowledgeGraph from './knowledge-graph.js';
import memorySystem from './memory.js';
import { randomBytes } from 'node:crypto';

// Agent types
const AGENT_TYPES = {
  researcher: { 
    name: 'Researcher', 
    description: 'Gathers information from multiple sources',
    tools: ['search_workspace', 'ai_summarize', 'ai_explain_code', 'create_note'],
    systemPrompt: 'You are a research agent. Your job is to gather comprehensive information on topics by searching the workspace, web, and using tools. Always cite sources and provide structured findings.'
  },
  planner: { 
    name: 'Planner', 
    description: 'Creates detailed execution plans',
    tools: ['ai_generate_tasks', 'create_task', 'create_project'],
    systemPrompt: 'You are a planning agent. Break down complex goals into actionable, prioritized tasks. Create clear dependencies and milestones.'
  },
  executor: { 
    name: 'Executor', 
    description: 'Executes plans and completes tasks',
    tools: ['create_task', 'update_task', 'create_note', 'create_event', 'execute_workflow'],
    systemPrompt: 'You are an execution agent. Complete tasks efficiently. Update progress and report blockers.'
  },
  analyst: { 
    name: 'Analyst', 
    description: 'Analyzes data and generates insights',
    tools: ['search_workspace', 'ai_analyze_sentiment', 'ai_summarize', 'execute_workflow'],
    systemPrompt: 'You are an analytical agent. Find patterns, trends, and insights in data. Provide actionable recommendations.'
  },
  coder: { 
    name: 'Coder', 
    description: 'Writes and reviews code',
    tools: ['ai_explain_code', 'ai_summarize', 'create_note', 'execute_workflow'],
    systemPrompt: 'You are a coding agent. Write clean, documented code. Explain complex logic. Follow best practices.'
  },
  custom: { 
    name: 'Custom', 
    description: 'User-defined agent',
    tools: [],
    systemPrompt: ''
  },
};

// Agent states
const AGENT_STATUS = {
  idle: 'idle',
  planning: 'planning',
  executing: 'executing',
  waiting: 'waiting',
  completed: 'completed',
  failed: 'failed',
};

class AgentSystem {
  constructor() {
    this.agents = new Map();
    this.runs = new Map();
    this.initTables();
  }

  initTables() {
    db.exec(`
      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        user_id INTEGER,
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        description TEXT,
        system_prompt TEXT,
        tools TEXT DEFAULT '[]',
        config TEXT DEFAULT '{}',
        status TEXT DEFAULT 'idle',
        created_at INTEGER DEFAULT (strftime('%s','now')),
        updated_at INTEGER DEFAULT (strftime('%s','now'))
      );

      CREATE TABLE IF NOT EXISTS agent_runs (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        goal TEXT NOT NULL,
        plan TEXT, -- JSON
        status TEXT DEFAULT 'pending',
        current_step INTEGER DEFAULT 0,
        total_steps INTEGER DEFAULT 0,
        context TEXT DEFAULT '{}',
        result TEXT,
        error TEXT,
        started_at INTEGER,
        completed_at INTEGER,
        FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS agent_steps (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        step_number INTEGER NOT NULL,
        action TEXT NOT NULL,
        tool TEXT,
        args TEXT,
        result TEXT,
        status TEXT DEFAULT 'pending',
        started_at INTEGER,
        completed_at INTEGER,
        error TEXT,
        FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS agent_memories (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT,
        expires_at INTEGER,
        created_at INTEGER DEFAULT (strftime('%s','now')),
        FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_agents_user ON agents(user_id);
      CREATE INDEX IF NOT EXISTS idx_agent_runs_agent ON agent_runs(agent_id);
      CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_steps(run_id);
    `);
  }

  // Agent CRUD
  async createAgent(userId, data) {
    const id = randomBytes(16).toString('hex');
    const agent = {
      id,
      userId,
      name: data.name,
      type: data.type || 'custom',
      description: data.description || '',
      systemPrompt: data.systemPrompt || AGENT_TYPES[data.type]?.systemPrompt || '',
      tools: JSON.stringify(data.tools || AGENT_TYPES[data.type]?.tools || []),
      config: JSON.stringify(data.config || {}),
      status: 'idle',
    };

    db.prepare(`
      INSERT INTO agents (id, user_id, name, type, description, system_prompt, tools, config, status)
      VALUES (?,?,?,?,?,?,?,?,?)
    `).run(id, userId, agent.name, agent.type, agent.description, agent.systemPrompt, agent.tools, agent.config, 'idle');

    return { ...agent, createdAt: Date.now(), updatedAt: Date.now() };
  }

  async getAgent(id) {
    const row = db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
    if (!row) return null;
    return {
      ...row,
      tools: JSON.parse(row.tools || '[]'),
      config: JSON.parse(row.config || '{}'),
    };
  }

  async listAgents(userId) {
    return db.prepare('SELECT * FROM agents WHERE user_id = ? ORDER BY updated_at DESC').all(userId);
  }

  async updateAgent(id, data) {
    const updates = [], values = [];
    for (const [key, value] of Object.entries(data)) {
      if (key === 'id') continue;
      if (['tools', 'config'].includes(key)) {
        updates.push(`${key} = ?`);
        values.push(JSON.stringify(value));
      } else {
        updates.push(`${key} = ?`);
        values.push(value);
      }
    }
    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(id);
    
    db.prepare(`UPDATE agents SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    return this.getAgent(id);
  }

  async deleteAgent(id) {
    db.prepare('DELETE FROM agents WHERE id = ?').run(id);
  }

  // Agent execution
  async runAgent(agentId, goal, options = {}) {
    const agent = await this.getAgent(agentId);
    if (!agent) throw new Error('Agent not found');

    const runId = randomBytes(16).toString('hex');
    const run = {
      id: runId,
      agentId,
      goal,
      status: 'planning',
      currentStep: 0,
      totalSteps: 0,
      context: JSON.stringify(options.context || {}),
      startedAt: Date.now(),
    };

    db.prepare(`
      INSERT INTO agent_runs (id, agent_id, goal, status, current_step, total_steps, context, started_at)
      VALUES (?,?,?,?,?,?,?,?)
    `).run(runId, agentId, goal, 'planning', 0, 0, run.context, run.startedAt);

    // Create plan
    const plan = await this.createPlan(agent, goal, options);
    run.totalSteps = plan.length;
    run.plan = JSON.stringify(plan);
    
    db.prepare('UPDATE agent_runs SET plan = ?, total_steps = ?, status = ? WHERE id = ?')
      .run(run.plan, run.totalSteps, 'executing', runId);

    // Execute plan
    const result = await this.executePlan(runId, agent, plan, options);
    
    return result;
  }

  async createPlan(agent, goal, options) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const tools = JSON.parse(agent.tools);
    const toolDescriptions = tools.map(t => {
      const tool = tools.getTool(t);
      return tool ? `- ${t}: ${tool.schema?.description || 'No description'}` : `- ${t}`;
    }).join('\n');

    const prompt = `You are ${agent.name}, a ${agent.type} agent.
    
Goal: ${goal}

Available tools:
${toolDescriptions}

Context: ${JSON.stringify(options.context || {})}

Create a detailed, step-by-step plan to achieve this goal. 
Return a JSON array of steps, each with:
- step: step number
- action: description of what to do
- tool: tool name (or 'reasoning' for internal steps)
- args: arguments for the tool (if applicable)
- expected_outcome: what should happen
- dependencies: array of step numbers this depends on

Return ONLY the JSON array.`;

    const { content } = await rhode.chat(prompt);
    try {
      const plan = JSON.parse(content);
      return plan;
    } catch {
      // Fallback simple plan
      return [{
        step: 1,
        action: `Work towards: ${goal}`,
        tool: 'reasoning',
        args: {},
        expected_outcome: 'Progress made towards goal'
      }];
    }
  }

  async executePlan(runId, agent, plan, options) {
    const steps = JSON.parse(plan);
    let results = [];
    let context = {};

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      
      // Check dependencies
      if (step.dependencies) {
        for (const dep of step.dependencies) {
          if (dep > i) throw new Error(`Invalid dependency: step ${dep} depends on future step`);
        }
      }

      // Record step start
      const stepId = randomBytes(16).toString('hex');
      db.prepare(`
        INSERT INTO agent_steps (id, run_id, step_number, action, tool, args, status, started_at)
        VALUES (?,?,?,?,?,?,?,?)
      `).run(stepId, runId, i + 1, step.action, step.tool, JSON.stringify(step.args || {}), 'running', Date.now());

      try {
        let result;
        
        if (step.tool === 'reasoning' || !step.tool) {
          // Internal reasoning step
          result = await this.reason(step, context, agent);
        } else {
          // Tool execution
          result = await this.executeTool(step.tool, step.args || {}, { ...context, runId, stepNumber: i + 1 });
        }

        // Update step with result
        db.prepare(`
          UPDATE agent_steps SET result = ?, status = ?, completed_at = ? WHERE id = ?
        `).run(JSON.stringify(result), 'completed', Date.now(), stepId);

        // Merge result into context
        context = { ...context, ...result, [`step_${i + 1}`]: result };
        results.push({ step: i + 1, action: step.action, result });

        // Update run progress
        db.prepare('UPDATE agent_runs SET current_step = ?, context = ? WHERE id = ?')
          .run(i + 1, JSON.stringify(context), runId);

      } catch (error) {
        db.prepare('UPDATE agent_steps SET status = ?, error = ?, completed_at = ? WHERE id = ?')
          .run('failed', error.message, Date.now(), stepId);
        
        // Update run as failed
        db.prepare('UPDATE agent_runs SET status = ?, error = ?, completed_at = ? WHERE id = ?')
          .run('failed', error.message, Date.now(), runId);
        
        throw error;
      }
    }

    // Mark run as completed
    db.prepare('UPDATE agent_runs SET status = ?, completed_at = ?, result = ? WHERE id = ?')
      .run('completed', Date.now(), JSON.stringify({ steps: results, finalContext: context }), runId);

    return { success: true, steps: results, finalContext: context };
  }

  async reason(step, context, agent) {
    const { createRhode } = await import('./rhode.js');
    const rhode = await createRhode();
    
    const prompt = `You are ${agent.name}. 
    
Current step: ${step.action}
Context: ${JSON.stringify(context)}

Think through this step and provide your reasoning and any conclusions.`;

    const { content } = await rhode.chat(prompt);
    return { reasoning: content, step: step.step };
  }

  async executeTool(toolName, args, context) {
    // Check if it's a workflow
    if (toolName.startsWith('workflow:')) {
      const workflowId = toolName.replace('workflow:', '');
      return await workflows.executeWorkflow(workflowId, args);
    }
    
    // Execute regular tool
    return await tools.execute(toolName, args, context);
  }

  // Memory management
  async setMemory(agentId, key, value, ttl = null) {
    const id = randomBytes(16).toString('hex');
    const expiresAt = ttl ? Date.now() + ttl : null;
    
    db.prepare(`
      INSERT OR REPLACE INTO agent_memories (id, agent_id, key, value, expires_at)
      VALUES (?,?,?,?,?)
    `).run(id, agentId, key, JSON.stringify(value), expiresAt);
  }

  async getMemory(agentId, key) {
    const row = db.prepare('SELECT * FROM agent_memories WHERE agent_id = ? AND key = ? AND (expires_at IS NULL OR expires_at > ?)')
      .get(agentId, key, Date.now());
    return row ? JSON.parse(row.value) : null;
  }

  async getAgentRuns(agentId, limit = 50) {
    return db.prepare('SELECT * FROM agent_runs WHERE agent_id = ? ORDER BY started_at DESC LIMIT ?').all(agentId, limit);
  }

  async getRun(runId) {
    const run = db.prepare('SELECT * FROM agent_runs WHERE id = ?').get(runId);
    if (!run) return null;
    
    const steps = db.prepare('SELECT * FROM agent_steps WHERE run_id = ? ORDER BY step_number').all(runId);
    return { ...run, plan: JSON.parse(run.plan || '[]'), context: JSON.parse(run.context || '{}'), steps };
  }

  // Agent types
  getAgentTypes() {
    return AGENT_TYPES;
  }
}

const agentSystem = new AgentSystem();
export default agentSystem;
export { AGENT_TYPES };