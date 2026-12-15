// plugins/ai-tools/index.js — AI-powered tools
import { createRhode } from '../../server/rhode.js';

const tools = [
  {
    name: 'ai_summarize',
    description: 'Summarize text using Rhode',
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to summarize' },
        maxLength: { type: 'integer', default: 200 },
        style: { type: 'string', enum: ['bullet', 'paragraph', 'tldr'], default: 'bullet' },
      },
      required: ['text'],
    },
    handler: async ({ text, maxLength = 200, style = 'bullet' }) => {
      const rhode = await createRhode();
      const prompt = `Summarize the following text in ${style} style, max ${maxLength} words:\n\n${text}`;
      const { content } = await rhode.chat(prompt);
      return { summary: content };
    },
  },
  {
    name: 'ai_explain_code',
    description: 'Explain code in plain language',
    schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Code to explain' },
        language: { type: 'string', default: 'auto' },
        detail: { type: 'string', enum: ['brief', 'detailed', 'line-by-line'], default: 'detailed' },
      },
      required: ['code'],
    },
    handler: async ({ code, language, detail }) => {
      const rhode = await createRhode();
      const prompt = `Explain this ${language} code (${detail}):\n\n\`\`\`${language}\n${code}\n\`\`\``;
      const { content } = await rhode.chat(prompt);
      return { explanation: content };
    },
  },
  {
    name: 'ai_generate_tasks',
    description: 'Break down a goal into actionable tasks',
    schema: {
      type: 'object',
      properties: {
        goal: { type: 'string', description: 'High-level goal' },
        context: { type: 'string', description: 'Additional context' },
        count: { type: 'integer', default: 5 },
      },
      required: ['goal'],
    },
    handler: async ({ goal, context, count = 5 }) => {
      const rhode = await createRhode();
      const prompt = `Break down this goal into ${count} specific, actionable tasks. Return as JSON array with title, description, priority (1-10).\nGoal: ${goal}\n${context ? `Context: ${context}` : ''}`;
      const { content } = await rhode.chat(prompt);
      try {
        const tasks = JSON.parse(content.match(/\[[\s\S]*\]/)?.[0] || content);
        return { tasks };
      } catch {
        return { tasks: content.split('\n').filter(l => l.trim()).map((l, i) => ({ title: l.replace(/^[\d\-\.\)\s]+/, ''), priority: 5 })) };
      }
    },
  },
  {
    name: 'ai_analyze_sentiment',
    description: 'Analyze sentiment of text',
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
      },
      required: ['text'],
    },
    handler: async ({ text }) => {
      const rhode = await createRhode();
      const prompt = `Analyze sentiment of this text. Return JSON: {sentiment: "positive|negative|neutral", score: -1..1, emotions: [], keyPhrases: []}\n\nText: ${text}`;
      const { content } = await rhode.chat(prompt);
      try {
        return JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] || content);
      } catch {
        return { sentiment: 'neutral', score: 0, emotions: [], keyPhrases: [] };
      }
    },
  },
  {
    name: 'ai_translate',
    description: 'Translate text to another language',
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        targetLang: { type: 'string', default: 'English' },
        sourceLang: { type: 'string', default: 'auto' },
      },
      required: ['text'],
    },
    handler: async ({ text, targetLang, sourceLang }) => {
      const rhode = await createRhode();
      const prompt = `Translate from ${sourceLang} to ${targetLang}. Return only the translation:\n\n${text}`;
      const { content } = await rhode.chat(prompt);
      return { translation: content };
    },
  },
  {
    name: 'ai_review_text',
    description: 'Review and improve writing',
    schema: {
      type: 'object',
      properties: {
        text: { type: 'string' },
        tone: { type: 'string', enum: ['professional', 'casual', 'academic', 'persuasive'], default: 'professional' },
      },
      required: ['text'],
    },
    handler: async ({ text, tone }) => {
      const rhode = await createRhode();
      const prompt = `Review and improve this text for ${tone} tone. Provide: improved version, issues found, suggestions.\n\nText: ${text}`;
      const { content } = await rhode.chat(prompt);
      return { review: content };
    },
  },
];

export default { tools };