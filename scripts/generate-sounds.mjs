// scripts/generate-sounds.mjs — Generate the tiny looping ambient WAV files
// shipped in public/sounds/. Pure Node, no dependencies; re-run after changing
// the noise recipes. The files are deterministic enough in character (each run
// produces different noise, which is fine for ambience).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, '..', 'public', 'sounds');
const SAMPLE_RATE = 22050;
const SECONDS = 2;
const COUNT = SAMPLE_RATE * SECONDS;

// 16-bit mono PCM WAV.
function toWav(samples, sampleRate = SAMPLE_RATE) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);          // PCM
  buffer.writeUInt16LE(1, 22);          // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => {
    const clamped = Math.max(-1, Math.min(1, value));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  });
  return buffer;
}

function whiteNoise() {
  return Array.from({ length: COUNT }, () => Math.random() * 2 - 1);
}

// Paul Kellet's pink-noise filter.
function pinkNoise() {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return Array.from({ length: COUNT }, () => {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    return pink;
  });
}

// Leaky integration turns white noise into the deeper brown spectrum.
function brownNoise() {
  let last = 0;
  return Array.from({ length: COUNT }, () => {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    return last;
  });
}

function normalize(samples, peak = 0.22) {
  const max = Math.max(...samples.map(Math.abs)) || 1;
  return samples.map(sample => (sample / max) * peak);
}

// Fade the edges to zero so looping never clicks.
function fadeEdges(samples, ms = 20) {
  const fade = Math.round((SAMPLE_RATE * ms) / 1000);
  const out = samples.slice();
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    out[i] *= t;
    out[out.length - 1 - i] *= t;
  }
  return out;
}

mkdirSync(OUT_DIR, { recursive: true });
const recipes = {
  'white-noise.wav': whiteNoise,
  'pink-noise.wav': pinkNoise,
  'brown-noise.wav': brownNoise,
};

for (const [file, recipe] of Object.entries(recipes)) {
  const samples = fadeEdges(normalize(recipe()));
  writeFileSync(path.join(OUT_DIR, file), toWav(samples));
  console.log(`wrote public/sounds/${file} (${SECONDS}s, ${SAMPLE_RATE}Hz mono)`);
}
