// embeddings.js — Local ONNX embeddings for offline RAG (all-MiniLM-L6-v2)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL_DIR = path.join(__dirname, '..', 'models', 'embedding');

let ort, session, tokenizer, initialized = false;

export async function initEmbeddings() {
  if (initialized) return;
  const modelPath = path.join(MODEL_DIR, 'model.onnx');
  const tokenizerPath = path.join(MODEL_DIR, 'tokenizer.json');
  if (!existsSync(modelPath) || !existsSync(tokenizerPath)) {
    console.warn('[embeddings] Model files not found; run `node scripts/download-model.mjs`');
    return;
  }
  ort = await import('onnxruntime-node');
  session = await ort.InferenceSession.create(modelPath, { executionProviders: ['cpu'] });
  const tokData = JSON.parse(readFileSync(tokenizerPath, 'utf8'));
  tokenizer = new Tokenizer(tokData);
  initialized = true;
  console.log('[embeddings] Ready: all-MiniLM-L6-v2 (384-d)');
}

class Tokenizer {
  constructor(data) {
    this.vocab = data.model?.vocab || {};
    this.merges = (data.model?.merges || []).map(m => m.split(' '));
    this.special = {
      unk: data.model?.vocab?.['<unk>'] || 0,
      cls: data.model?.vocab?.['<s>'] || data.model?.vocab?.['[CLS]'] || 0,
      sep: data.model?.vocab?.['</s>'] || data.model?.vocab?.['[SEP]'] || 2,
      pad: data.model?.vocab?.['<pad>'] || data.model?.vocab?.['[PAD]'] || 1,
    };
    this.bpeCache = new Map();
  }

  encode(text, maxLen = 256) {
    let tokens = this.bpe(text.toLowerCase());
    tokens = [this.special.cls, ...tokens, this.special.sep];
    if (tokens.length > maxLen) tokens = tokens.slice(0, maxLen - 1).concat(this.special.sep);
    const attentionMask = tokens.map(t => t !== this.special.pad ? 1 : 0);
    while (tokens.length < maxLen) { tokens.push(this.special.pad); attentionMask.push(0); }
    return { input_ids: new Int64Array(tokens), attention_mask: new Int64Array(attentionMask) };
  }

  bpe(text) {
    if (this.bpeCache.has(text)) return this.bpeCache.get(text);
    let words = text.split(/\s+/).filter(Boolean);
    let tokens = [];
    for (const w of words) {
      let sub = w.split('');
      sub[sub.length - 1] += '</w>';
      let merged = true;
      while (merged) {
        merged = false;
        let best = -1, bestIdx = -1;
        for (let i = 0; i < this.merges.length; i++) {
          const [a, b] = this.merges[i];
          const idx = sub.findIndex((v, j) => v === a && sub[j + 1] === b);
          if (idx !== -1 && (best === -1 || i < best)) { best = i; bestIdx = idx; }
        }
        if (bestIdx !== -1) {
          sub.splice(bestIdx, 2, this.merges[best].join(''));
          merged = true;
        }
      }
      for (const s of sub) {
        const id = this.vocab[s] ?? this.special.unk;
        tokens.push(id);
      }
    }
    this.bpeCache.set(text, tokens);
    return tokens;
  }
}

export async function embed(texts) {
  if (!initialized) await initEmbeddings();
  if (!initialized) throw new Error('Embeddings not initialized');
  const isArray = Array.isArray(texts);
  const arr = isArray ? texts : [texts];
  const embeddings = [];
  for (const t of arr) {
    const { input_ids, attention_mask } = tokenizer.encode(t);
    const feeds = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(input_ids), [1, input_ids.length]),
      attention_mask: new ort.Tensor('int64', BigInt64Array.from(attention_mask), [1, attention_mask.length]),
    };
    const results = await session.run(feeds);
    // last_hidden_state: [1, seq, 384] -> mean pool over seq (excluding padding)
    const hidden = results.last_hidden_state?.data || results.output?.data;
    const seqLen = input_ids.length;
    const dim = 384;
    const vec = new Float32Array(dim);
    let count = 0;
    for (let i = 0; i < seqLen; i++) {
      if (attention_mask[i] === 0) continue;
      for (let d = 0; d < dim; d++) vec[d] += hidden[i * dim + d];
      count++;
    }
    for (let d = 0; d < dim; d++) vec[d] /= Math.max(1, count);
    // L2 normalize
    let norm = 0;
    for (let d = 0; d < dim; d++) norm += vec[d] * vec[d];
    norm = Math.sqrt(norm);
    for (let d = 0; d < dim; d++) vec[d] /= norm || 1;
    embeddings.push(vec);
  }
  return isArray ? embeddings : embeddings[0];
}

export function cosineSim(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}