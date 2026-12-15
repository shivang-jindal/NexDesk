// Downloads the local embedding model (all-MiniLM-L6-v2, ONNX) for offline semantic search.
import { mkdirSync, createWriteStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';

const destDir = process.argv[2] || 'models/embedding';
mkdirSync(destDir, { recursive: true });

const BASE = 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main';
const files = [
  'onnx/model.onnx',
  'tokenizer.json',
  'config.json',
  'special_tokens_map.json',
];

async function dl(url, out) {
  if (existsSync(out) && statSync(out).size > 1000) { console.log(`skip ${out}`); return; }
  console.log(`fetch ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const total = +res.headers.get('content-length') || 0;
  const file = createWriteStream(out);
  const reader = res.body.getReader();
  let got = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    file.write(value);
    if (total) process.stdout.write(`\r  ${(got / 1048576).toFixed(1)}/${(total / 1048576).toFixed(1)} MB`);
  }
  file.end();
  await new Promise(r => file.on('finish', r));
  console.log(`\ndone ${out} (${(statSync(out).size / 1048576).toFixed(1)} MB)`);
}

const t0 = Date.now();
for (const f of files) {
  await dl(`${BASE}/${f}`, path.join(destDir, path.basename(f)));
}
console.log(`All model files ready in ${destDir} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
