// ai-gateway.js — Unified AI provider gateway: OpenAI, Anthropic, Ollama, LM Studio, custom
import db from './db.js';

const providerClasses = new Map();

export function registerProvider(type, clazz) {
  providerClasses.set(type, clazz);
}

export class AIProvider {
  constructor(config) {
    this.id = config.id;
    this.name = config.name;
    this.type = config.type;
    this.baseUrl = config.base_url;
    this.apiKey = config.api_key;
    this.model = config.model;
    this.config = JSON.parse(config.config || '{}');
  }

  async chat(messages, options = {}) {
    throw new Error('chat() must be implemented by subclass');
  }

  async listModels() {
    return [this.model];
  }

  static fromRow(row) {
    const Clazz = providerClasses.get(row.type) || AIProvider;
    return new Clazz(row);
  }
}

class OpenAIProvider extends AIProvider {
  async chat(messages, { tools, toolChoice, stream = false } = {}) {
    const body = {
      model: this.model,
      messages,
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens ?? 4096,
      stream,
    };
    if (tools) body.tools = tools;
    if (toolChoice) body.tool_choice = toolChoice;

    const res = await fetch(`${this.baseUrl || 'https://api.openai.com'}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${this.name}: ${res.status} ${await res.text()}`);
    return res.json();
  }
}

class AnthropicProvider extends AIProvider {
  async chat(messages, { tools, stream = false } = {}) {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
    const msgs = messages.filter(m => m.role !== 'system');
    const body = {
      model: this.model,
      system,
      messages: msgs,
      temperature: 0.7,
      max_tokens: 4096,
      stream,
    };
    if (tools) body.tools = tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));

    const res = await fetch(`${this.baseUrl || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${this.name}: ${res.status} ${await res.text()}`);
    const data = await res.json();
    return {
      choices: [{ message: { role: 'assistant', content: data.content?.[0]?.text || '', tool_calls: data.content?.filter(c => c.type === 'tool_use').map((c, i) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) } }],
    };
  }
}

class OllamaProvider extends AIProvider {
  async chat(messages, { tools, stream = false } = {}) {
    const body = {
      model: this.model,
      messages,
      stream,
      options: { temperature: 0.7, num_predict: 4096 },
    };
    if (tools) body.tools = tools;
    if (tools && tools.length) body.tool_choice = 'auto';

    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${this.name}: ${res.status} ${await res.text()}`);
    return res.json();
  }

  async listModels() {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`);
      if (res.ok) {
        const data = await res.json();
        return (data.models || []).map(m => m.name);
      }
    } catch {}
    return [this.model];
  }
}

class LMStudioProvider extends AIProvider {
  async chat(messages, { tools, stream = false } = {}) {
    const body = {
      model: this.model,
      messages,
      temperature: 0.7,
      max_tokens: 4096,
      stream,
    };
    if (tools) body.tools = tools;

    const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${this.name}: ${res.status} ${await res.text()}`);
    return res.json();
  }

  async listModels() {
    try {
      const res = await fetch(`${this.baseUrl}/v1/models`);
      if (res.ok) {
        const data = await res.json();
        return (data.data || []).map(m => m.id);
      }
    } catch {}
    return [this.model];
  }
}

registerProvider('openai', OpenAIProvider);
registerProvider('anthropic', AnthropicProvider);
registerProvider('ollama', OllamaProvider);
registerProvider('lmstudio', LMStudioProvider);
registerProvider('custom', AIProvider);

export async function getProvider(id) {
  const row = db.prepare('SELECT * FROM ai_providers WHERE id = ? AND enabled = 1').get(id);
  if (!row) throw new Error('Provider not found or disabled');
  return AIProvider.fromRow(row);
}

export async function getDefaultProvider() {
  const row = db.prepare('SELECT * FROM ai_providers WHERE is_default = 1 AND enabled = 1').get();
  if (!row) {
    const any = db.prepare('SELECT * FROM ai_providers WHERE enabled = 1 LIMIT 1').get();
    if (!any) throw new Error('No AI providers configured');
    return AIProvider.fromRow(any);
  }
  return AIProvider.fromRow(row);
}

export async function listProviders() {
  const rows = db.prepare('SELECT * FROM ai_providers WHERE enabled = 1 ORDER BY is_default DESC, name').all();
  return rows.map(r => AIProvider.fromRow(r));
}