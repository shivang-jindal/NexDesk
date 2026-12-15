// rhode.js — Rhode AI assistant: RAG, tool calling, multi-provider
import db from './db.js';
import { getDefaultProvider, getProvider } from './ai-gateway.js';
import { embed, cosineSim, initEmbeddings } from './embeddings.js';
import tools from './tools.js';

const SYSTEM_PROMPT = `You are Rhode, the AI assistant for NexDesk — a local-first personal productivity OS.
You have access to tools for: projects, tasks, notes, calendar, search, sustainability, backups, developer vault, settings.
Be concise, helpful, and proactive. Use tools when users ask for actions or data.
Always confirm before destructive operations.`;

const RAG_TOP_K = 5;
const RAG_THRESHOLD = 0.3;

export class Rhode {
  constructor(providerId) {
    this.providerId = providerId;
    this.provider = null;
    this.sessionId = null;
  }

  async init() {
    this.provider = this.providerId ? await getProvider(this.providerId) : await getDefaultProvider();
    await initEmbeddings();
    await tools.loadAll();
  }

  async ensureSession(title) {
    if (this.sessionId) return this.sessionId;
    const row = db.prepare('INSERT INTO chat_sessions (title, provider_id, model, system_prompt) VALUES (?,?,?,?)')
      .run(title || 'New Chat', this.provider.id, this.provider.model, SYSTEM_PROMPT);
    this.sessionId = row.lastInsertRowid;
    return this.sessionId;
  }

  async addMessage(role, content, extra = {}) {
    await this.ensureSession();
    db.prepare('INSERT INTO chat_messages (session_id, role, content, tool_calls, tool_results) VALUES (?,?,?,?,?)')
      .run(this.sessionId, role, content, extra.tool_calls ? JSON.stringify(extra.tool_calls) : null, extra.tool_results ? JSON.stringify(extra.tool_results) : null);
    // Index for RAG if user/assistant message
    if (role === 'user' || role === 'assistant') {
      await this.indexForRAG(role, content);
    }
  }

  async indexForRAG(role, content) {
    try {
      const vec = await embed(content);
      const blob = Buffer.from(new Float32Array(vec).buffer);
      db.prepare('INSERT INTO embeddings (source_type, source_id, chunk_index, content, vector) VALUES (?,?,?,?,?)')
        .run('chat', this.sessionId, 0, content.slice(0, 2000), blob);
    } catch (e) {
      console.warn('[RAG] index failed:', e.message);
    }
  }

  async retrieveContext(query, limit = RAG_TOP_K) {
    try {
      const qVec = await embed(query);
      const rows = db.prepare('SELECT source_type, source_id, chunk_index, content, vector FROM embeddings').all();
      const scored = [];
      for (const r of rows) {
        if (!r.vector) continue;
        const vec = new Float32Array(r.vector.buffer, r.vector.byteOffset, r.vector.byteLength / 4);
        const sim = cosineSim(qVec, vec);
        if (sim >= RAG_THRESHOLD) scored.push({ ...r, sim });
      }
      scored.sort((a, b) => b.sim - a.sim);
      return scored.slice(0, limit).map(r => `[${r.source_type}:${r.source_id}] ${r.content}`);
    } catch (e) {
      console.warn('[RAG] retrieve failed:', e.message);
      return [];
    }
  }

  async chat(userMessage, options = {}) {
    await this.ensureSession(options.title);

    // Retrieve RAG context
    const ragContext = await this.retrieveContext(userMessage);
    const ragBlock = ragContext.length ? `\n\n[Relevant context from your workspace:]\n${ragContext.join('\n---\n')}` : '';

    // Build message history
    const history = db.prepare('SELECT role, content, tool_calls, tool_results FROM chat_messages WHERE session_id = ? ORDER BY created_at')
      .all(this.sessionId);
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT + ragBlock },
      ...history.map(m => ({ role: m.role, content: m.content, ...(m.tool_calls ? { tool_calls: JSON.parse(m.tool_calls) } : {}), ...(m.tool_results ? { tool_results: JSON.parse(m.tool_results) } : {}) })),
      { role: 'user', content: userMessage },
    ];

    // Available tools for the model
    const availableTools = tools.getAllTools().map(t => ({
      type: 'function',
      function: { name: t.name, description: t.schema?.description || '', parameters: t.schema },
    }));

    // First call
    let response = await this.provider.chat(messages, { tools: availableTools, toolChoice: 'auto' });
    let msg = response.choices?.[0]?.message || { role: 'assistant', content: '' };

    // Tool calling loop (max 5 rounds)
    for (let round = 0; round < 5 && msg.tool_calls?.length; round++) {
      const toolResults = [];
      for (const tc of msg.tool_calls) {
        try {
          const args = JSON.parse(tc.function.arguments);
          const result = await tools.execute(tc.function.name, args, { sessionId: this.sessionId, userMessage });
          toolResults.push({ tool_call_id: tc.id, role: 'tool', content: JSON.stringify(result) });
        } catch (e) {
          toolResults.push({ tool_call_id: tc.id, role: 'tool', content: `Error: ${e.message}` });
        }
      }
      // Save assistant message with tool calls
      await this.addMessage('assistant', msg.content || '', { tool_calls: msg.tool_calls, tool_results: toolResults });
      // Continue conversation with tool results
      messages.push(msg, ...toolResults);
      response = await this.provider.chat(messages, { tools: availableTools });
      msg = response.choices?.[0]?.message || { role: 'assistant', content: '' };
    }

    // Save final assistant message
    await this.addMessage('assistant', msg.content || '', { tool_calls: msg.tool_calls, tool_results: msg.tool_calls?.length ? [] : undefined });
    return { content: msg.content, sessionId: this.sessionId };
  }

  async getHistory(sessionId = this.sessionId) {
    return db.prepare('SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at').all(sessionId);
  }

  async listSessions() {
    return db.prepare('SELECT * FROM chat_sessions ORDER BY updated_at DESC LIMIT 50').all();
  }
}

export async function createRhode(providerId) {
  const r = new Rhode(providerId);
  await r.init();
  return r;
}