// workflow-executors.js — Node executors for the AI Agent Workflow engine.
// Every declared node type must either have a real executor here or fail with a
// clear error. There is deliberately no silent pass-through.

export function getPath(obj, path) {
  if (!path) return obj;
  return String(path).split('.').reduce((value, key) => (value == null ? undefined : value[key]), obj);
}

export function resolveTemplate(template, input, context = {}) {
  if (typeof template !== 'string') return template;

  const lookup = (path) => getPath(input, path) ?? getPath(context, path);
  const exact = template.match(/^\{\{([\w.]+)\}\}$/);
  if (exact) {
    const value = lookup(exact[1]);
    return value !== undefined ? value : template;
  }

  return template.replace(/\{\{([\w.]+)\}\}/g, (match, path) => {
    const value = lookup(path);
    if (value === undefined) return match;
    return typeof value === 'string' ? value : JSON.stringify(value);
  });
}

export function resolveValue(value, input, context) {
  if (typeof value === 'string') return resolveTemplate(value, input, context);
  if (Array.isArray(value)) return value.map(item => resolveValue(item, input, context));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveValue(item, input, context)]));
  }
  return value;
}

export function evaluateExpression(expression, scope = {}, context = {}) {
  if (typeof expression !== 'string' || !expression.trim()) throw new Error('Expression is empty');
  const names = Object.keys(scope).filter(name => /^[A-Za-z_$][\w$]*$/.test(name));
  const fn = new Function(...names, 'context', `"use strict"; return (${expression});`);
  return fn(...names.map(name => scope[name]), context);
}

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function createNodeExecutors({ database = null, toolRegistry = null, createChat = null, notify = null } = {}) {
  const executors = new Map();
  const cache = new Map();
  const set = (type, fn) => executors.set(type, fn);

  const requireTools = () => {
    if (!toolRegistry) throw new Error('This node needs the tool registry, but none was provided');
    return toolRegistry;
  };

  const chat = async (prompt, { systemPrompt, provider, model } = {}) => {
    if (!createChat) throw new Error('This node needs an AI provider, but no AI backend is configured');
    const rhode = await createChat(provider);
    if (model && rhode?.provider) rhode.provider.model = model;
    return rhode.chat(prompt, { systemPrompt });
  };

  const textOf = (input) => typeof input?.content === 'string' ? input.content : JSON.stringify(input);

  // ---- Triggers ----
  set('trigger.manual', async (_node, input) => input);
  for (const type of ['trigger.schedule', 'trigger.webhook', 'trigger.ai_intent']) {
    set(type, async () => {
      throw new Error(`${type} cannot run inside the workflow engine: there is no scheduler, webhook listener or intent classifier attached. Start this workflow manually or through POST /api/workflows/:id/execute.`);
    });
  }

  // ---- Actions ----
  set('action.tool_call', async (node, input, context) => {
    const tool = node.config?.tool;
    if (!tool) throw new Error('action.tool_call requires config.tool');
    const args = resolveValue(node.config.args || {}, input, context);
    const result = await requireTools().execute(tool, args, context);
    return { ...input, tool_result: result };
  });

  set('action.ai_chat', async (node, input, context) => {
    const { provider, model, systemPrompt } = node.config || {};
    const prompt = resolveTemplate(input.content || JSON.stringify(input), input, context);
    const { content } = await chat(String(prompt), { systemPrompt, provider, model });
    return { ...input, ai_response: content };
  });

  set('action.ai_extract', async (node, input, context) => {
    const { schema, prompt, provider, model } = node.config || {};
    const extractPrompt = `${prompt || 'Extract structured data from the following input.'}\n\nSchema: ${JSON.stringify(schema || {})}\n\nInput: ${JSON.stringify(input)}`;
    const { content } = await chat(extractPrompt, { provider, model });
    try {
      return { ...input, extracted: JSON.parse(content) };
    } catch {
      // Keep the raw answer but say why it is not structured.
      return { ...input, extracted: content, extract_warning: 'The model did not return valid JSON' };
    }
  });

  set('action.ai_summarize', async (node, input, context) => {
    const { maxLength = 200, style = 'bullet', provider, model } = node.config || {};
    const text = String(resolveTemplate(textOf(input), input, context));
    const { content } = await chat(
      `Summarize the following in ${style} style, at most ${maxLength} characters:\n\n${text}`,
      { provider, model }
    );
    return { ...input, summary: content };
  });

  set('action.create_task', async (node, input, context) => {
    const { projectId, titleTemplate, descriptionTemplate } = node.config || {};
    const title = resolveTemplate(titleTemplate || 'Workflow task', input, context);
    if (!title) throw new Error('action.create_task produced an empty title');
    const description = resolveTemplate(descriptionTemplate || '', input, context);
    const result = await requireTools().execute('create_task', { project_id: projectId || null, title: String(title), description: String(description) }, context);
    return { ...input, created_task: result };
  });

  set('action.create_note', async (node, input, context) => {
    if (!database) throw new Error('action.create_note requires a database');
    const { projectId, titleTemplate, contentTemplate } = node.config || {};
    const title = String(resolveTemplate(titleTemplate || 'Workflow note', input, context) || 'Untitled');
    const content = String(resolveTemplate(contentTemplate || '', input, context) || '');
    const result = database.prepare('INSERT INTO notes (project_id, title, content, tags) VALUES (?,?,?,?)')
      .run(projectId || null, title, content, '[]');
    return { ...input, created_note: { id: Number(result.lastInsertRowid), project_id: projectId || null, title, content } };
  });

  set('action.send_notification', async (node, input, context) => {
    const title = resolveTemplate(node.config?.title || 'Workflow notification', input, context);
    const body = resolveTemplate(node.config?.body || '', input, context);
    const notification = { title, body, channel: node.config?.channel || 'in_app', timestamp: Date.now() };
    context.notifications = context.notifications || [];
    context.notifications.push(notification);
    notify?.(notification);
    return { ...input, notification };
  });

  set('action.http_request', async (node, input, context) => {
    const { url, method = 'GET', headers = {}, bodyTemplate, timeout = 30000 } = node.config || {};
    const resolvedUrl = resolveTemplate(url, input, context);
    if (!resolvedUrl) throw new Error('action.http_request requires config.url');
    const parsed = new URL(resolvedUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
    const resolvedBody = bodyTemplate ? resolveValue(bodyTemplate, input, context) : undefined;
    const response = await fetch(parsed, {
      method,
      headers: { 'Content-Type': 'application/json', ...resolveValue(headers, input, context) },
      body: resolvedBody === undefined ? undefined : JSON.stringify(resolvedBody),
      signal: AbortSignal.timeout(clamp(timeout, 1000, 120000, 30000)),
    });
    const data = await response.json().catch(() => response.text());
    return { ...input, http_response: { status: response.status, ok: response.ok, data } };
  });

  set('action.code_exec', async (node, input, context) => {
    const { language = 'javascript', code = '', timeout = 5000 } = node.config || {};
    if (language !== 'javascript') throw new Error(`Unsupported language: ${language}. Only javascript is supported.`);
    const resolvedCode = resolveTemplate(code, input, context);

    // This is a restricted scope, not a security boundary: local workflow
    // authors are trusted. It keeps the code from accidentally clobbering
    // engine state, but it does not sandbox a hostile script.
    const scope = {
      input,
      context,
      console: { log: (...args) => context.logs?.push({ level: 'info', args, timestamp: Date.now() }) },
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
    const fn = new Function(...Object.keys(scope), `"use strict"; ${resolvedCode}`);
    let timeoutTimer;
    const timeoutPromise = new Promise((_, reject) => {
      timeoutTimer = setTimeout(() => reject(new Error(`Code execution timed out after ${timeout}ms`)), clamp(timeout, 100, 60000, 5000));
    });
    timeoutTimer.unref?.();
    try {
      const result = await Promise.race([fn(...Object.values(scope)), timeoutPromise]);
      return { ...input, code_result: result };
    } finally {
      // Do not leave the timeout armed (and the process alive) after the code returned.
      clearTimeout(timeoutTimer);
    }
  });

  // ---- Logic ----
  set('logic.condition', async (node, input, context) => {
    const expression = resolveTemplate(node.config?.expression || '', input, context);
    const result = evaluateExpression(String(expression), { input }, context);
    return { ...input, _branch: result ? 'true' : 'false' };
  });

  set('logic.branch', async (node, input, context) => {
    const cases = Array.isArray(node.config?.cases) ? node.config.cases : [];
    for (const [index, branch] of cases.entries()) {
      const expression = resolveTemplate(branch.when || branch.expression || '', input, context);
      if (!expression) continue;
      if (evaluateExpression(String(expression), { input }, context)) {
        return { ...input, _branch: branch.handle || branch.name || `case${index}` };
      }
    }
    return { ...input, _branch: node.config?.defaultHandle || 'default' };
  });

  set('logic.loop', async (node, input, context) => {
    const spec = node.config?.collection;
    let collection;
    if (typeof spec === 'string' && spec.includes('{{')) {
      collection = resolveTemplate(spec, input, context);
    } else {
      collection = getPath(input, spec) ?? getPath(context, spec);
    }
    if (!Array.isArray(collection)) {
      throw new Error(`logic.loop collection "${spec || ''}" did not resolve to an array (got ${collection === undefined ? 'undefined' : typeof collection})`);
    }
    const max = clamp(node.config?.maxIterations, 1, 1000, 10);
    const items = collection.slice(0, max);
    return { ...input, _loop: { items, total: collection.length, truncated: collection.length > items.length } };
  });

  set('logic.delay', async (node, input) => {
    const ms = clamp(node.config?.ms, 0, 600000, 1000);
    await new Promise(resolve => setTimeout(resolve, ms));
    // A delay is a pause in the flow, not a new value: keep the input for the
    // next node instead of returning undefined.
    return input;
  });

  set('logic.filter', async (node, input, context) => {
    const predicate = resolveTemplate(node.config?.predicate || '', input, context);
    const keep = evaluateExpression(String(predicate), { input }, context);
    return { ...input, _filtered: !keep };
  });

  set('logic.map', async (node, input, context) => {
    const transform = node.config?.transform || 'input';
    const spec = node.config?.collection;
    const collection = spec
      ? (typeof spec === 'string' && spec.includes('{{') ? resolveTemplate(spec, input, context) : getPath(input, spec))
      : (Array.isArray(input?.items) ? input.items : null);

    if (Array.isArray(collection)) {
      const mapped = collection.map((item, index) => evaluateExpression(String(transform), { input, item, index }, context));
      return { ...(Array.isArray(input) ? {} : input), mapped };
    }
    const mapped = evaluateExpression(String(transform), { input }, context);
    return { ...input, mapped };
  });

  set('logic.merge', async () => {
    throw new Error('logic.merge is not supported by the sequential execution engine. Split the flow into separate branches or use a single incoming edge.');
  });

  // ---- Data ----
  set('data.transform', async (node, input, context) => {
    const mapping = node.config?.mapping || {};
    const output = {};
    for (const [key, template] of Object.entries(mapping)) {
      output[key] = resolveValue(template, input, context);
    }
    return { ...input, ...output };
  });

  set('data.aggregate', async (node, input) => {
    const rows = Array.isArray(input) ? input : Array.isArray(input?.items) ? input.items : null;
    if (!rows) throw new Error('data.aggregate requires an array input (or input.items)');
    const { groupBy, operations } = node.config || {};
    const ops = Array.isArray(operations) && operations.length ? operations : [{ op: 'count', as: 'count' }];

    const groups = new Map();
    for (const row of rows) {
      const key = groupBy ? getPath(row, groupBy) : '__all__';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }

    const aggregated = [];
    for (const [key, group] of groups) {
      const entry = groupBy ? { [groupBy]: key } : {};
      for (const operation of ops) {
        const { op, field, as } = operation;
        const name = as || `${op}_${field || 'rows'}`;
        const values = field ? group.map(row => Number(getPath(row, field))).filter(Number.isFinite) : [];
        if (op === 'count') entry[name] = group.length;
        else if (op === 'sum') entry[name] = values.reduce((a, b) => a + b, 0);
        else if (op === 'avg') entry[name] = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
        else if (op === 'min') entry[name] = values.length ? Math.min(...values) : null;
        else if (op === 'max') entry[name] = values.length ? Math.max(...values) : null;
        else throw new Error(`data.aggregate: unsupported operation "${op}"`);
      }
      aggregated.push(entry);
    }
    return { ...(Array.isArray(input) ? {} : input), aggregated };
  });

  set('data.query', async (node, input) => {
    if (!database) throw new Error('data.query requires a database');
    const { table, where = {}, select = [], limit = 100 } = node.config || {};
    if (!table) throw new Error('data.query requires config.table');

    const known = database.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
    // Auth tables are off limits: querying them would leak password hashes.
    const forbidden = new Set(['users', 'sessions']);
    if (!known.includes(table) || forbidden.has(table)) throw new Error(`data.query: table "${table}" is not queryable`);

    const columns = new Set(database.prepare(`PRAGMA table_info("${table}")`).all().map(c => c.name));
    const selected = select.length ? select : ['*'];
    for (const column of selected) {
      if (column !== '*' && !columns.has(column)) throw new Error(`data.query: unknown column "${column}"`);
    }
    if (selected.includes('*') && forbidden.has(table)) throw new Error(`data.query: table "${table}" is not queryable`);

    const conditions = Object.entries(where);
    for (const [column] of conditions) {
      if (!columns.has(column)) throw new Error(`data.query: unknown where column "${column}"`);
    }
    const sql = `SELECT ${selected.join(', ')} FROM "${table}"${conditions.length ? ' WHERE ' + conditions.map(([c]) => `"${c}" = ?`).join(' AND ') : ''} LIMIT ?`;
    const rows = database.prepare(sql).all(...conditions.map(([, v]) => v), clamp(limit, 1, 1000, 100));
    return { ...input, rows };
  });

  set('data.cache_get', async (node) => {
    const key = String(node.config?.key || '');
    if (!key) throw new Error('data.cache_get requires config.key');
    const hit = cache.get(key);
    if (!hit || (hit.expiresAt && hit.expiresAt <= Date.now())) {
      cache.delete(key);
      return { cached: null, cache_hit: false };
    }
    return { cached: hit.value, cache_hit: true };
  });

  set('data.cache_set', async (node, input, context) => {
    const key = String(node.config?.key || '');
    if (!key) throw new Error('data.cache_set requires config.key');
    const value = node.config?.value !== undefined ? resolveValue(node.config.value, input, context) : input;
    const ttlMs = clamp(node.config?.ttl, 1, 86400, 3600) * 1000;
    cache.set(key, { value, expiresAt: Date.now() + ttlMs });
    return { ...input, cache_key: key };
  });

  // ---- Output ----
  set('output.response', async (node, input, context) => {
    context.workflowResponse = node.config?.template
      ? resolveTemplate(node.config.template, input, context)
      : input;
    return input;
  });

  set('output.log', async (node, input, context) => {
    const { level = 'info', prefix = '' } = node.config || {};
    const message = `${prefix} ${JSON.stringify(input)}`.trim();
    context.logs = context.logs || [];
    context.logs.push({ level, message, timestamp: Date.now() });
    return input;
  });

  set('output.webhook', async (node, input, context) => {
    const { url, method = 'POST' } = node.config || {};
    const resolvedUrl = resolveTemplate(url, input, context);
    if (!resolvedUrl) throw new Error('output.webhook requires config.url');
    const parsed = new URL(resolvedUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
    const response = await fetch(parsed, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'GET' ? undefined : JSON.stringify(input),
      signal: AbortSignal.timeout(30000),
    });
    context.workflowResponse = { webhook: { status: response.status, ok: response.ok } };
    return input;
  });

  return executors;
}

// Node types that are declared in the builder but cannot run in this engine.
// Kept in one place so the UI and tests can report them honestly.
export const UNSUPPORTED_NODE_TYPES = new Set([
  'trigger.schedule',
  'trigger.webhook',
  'trigger.ai_intent',
  'logic.merge',
]);
