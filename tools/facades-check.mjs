// The far-shell facade atlas (src/buildings/facadeatlas.js) is drawn by headless Chromium and committed under
// data/facades/ (tools/bake-facades.mjs): Node's canvas does not match a GPU-rasterized canvas, and Workers Builds has
// no browser. atlas.json records the hash of the code that draws it and of atlas.bin; this fails when either moved on.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = /(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
export const ENTRY = 'src/buildings/facadeatlas.js', DIR = path.join(ROOT, 'data/facades');

/** Hash of the atlas code and everything it imports. */
export function code() {
  const seen = new Set(), todo = [ENTRY];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const m of fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(IMPORT)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1])));
  }
  return sha([...seen].sort().map((f) => f + '\n' + fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'));
}

/** Why the committed atlas is stale, or null. */
export async function stale() {
  const { FACADE_SIZE, STYLES } = await import(pathToFileURL(path.join(ROOT, ENTRY)).href);
  const idx = path.join(DIR, 'atlas.json'), bin = path.join(DIR, 'atlas.bin');
  if (!fs.existsSync(idx) || !fs.existsSync(bin)) return 'data/facades/atlas.json or atlas.bin is missing';
  const have = JSON.parse(fs.readFileSync(idx, 'utf8')), raw = zlib.gunzipSync(fs.readFileSync(bin));
  if (have.code !== code()) return 'the code that draws it changed';
  if (raw.length !== FACADE_SIZE * FACADE_SIZE * 4 * (STYLES.length + 1) * 2) return 'atlas.bin is ' + raw.length + ' bytes, not the atlas size';
  if (have.sha256 !== sha(raw)) return 'atlas.bin does not match atlas.json';
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import('./browserish.mjs');
  const why = await stale();
  if (why) {
    console.error('facades-check: ' + why + '; rebake with node tools/bake-facades.mjs (needs: npx playwright install chromium)');
    process.exit(1);
  }
  console.log('facades-check: the facade atlas matches the code that draws it');
}
