// test/static-assets.test.js - the offline app shell must actually exist
//
// The service worker precaches a hand-written list of files. A view missing
// from that list works online and fails offline, which is the opposite of what
// an offline-first application promises - and nothing else would notice, so
// the list is checked against the filesystem here.

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

/** Every browser module under public/, as a URL path. The service worker is not one of them. */
function appModules(dir = PUBLIC_DIR) {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...appModules(full));
    } else if (entry.name.endsWith('.js') && entry.name !== 'service-worker.js') {
      found.push(`/${path.relative(PUBLIC_DIR, full).split(path.sep).join('/')}`);
    }
  }
  return found;
}

const serviceWorker = readFileSync(path.join(PUBLIC_DIR, 'service-worker.js'), 'utf8');
const block = /const STATIC_ASSETS = \[([\s\S]*?)\];/.exec(serviceWorker);
const assets = [...(block?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);

describe('Offline app shell', () => {
  it('declares assets to precache', () => {
    assert.ok(assets.length > 0, 'STATIC_ASSETS could not be read from service-worker.js');
  });

  it('every precached asset exists on disk', () => {
    // '/' is the server's SPA entry, not a file in public/.
    const missing = assets.filter((asset) => asset !== '/' && !existsSync(path.join(PUBLIC_DIR, asset)));
    assert.deepStrictEqual(missing, [], 'these precached assets are missing from public/');
  });

  it('every browser module is precached', () => {
    const missing = appModules().filter((module) => !assets.includes(module));
    assert.deepStrictEqual(
      missing,
      [],
      'these modules would fail offline because the service worker does not cache them',
    );
  });
});
