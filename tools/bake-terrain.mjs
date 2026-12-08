// Bakes which RTIN midpoints split at each preset's terrainError (src/world/rtin.js) for the campus terrain, so
// the game skips the error pass at boot. Run by wrangler's custom build after bake-world; the game computes the pass
// itself when a file is missing or was baked from other terrain. Locally: node tools/bake-terrain.mjs
import './browserish.mjs';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodeTerrain, rtinErrors, splitBits, splitPath, packSplit } from '../src/world/rtin.js';
import { applyGrade, GRADE } from '../src/world/mainmallgrade.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { district } = await import('../src/core/district.js');
const { PRESETS } = await import('../src/core/quality.js');
const { WATER_LEVEL } = await import('../src/world/terrain.js');

fs.rmSync(path.join(ROOT, 'data/world/split'), { recursive: true, force: true });
fs.mkdirSync(path.join(ROOT, 'data/world/split'), { recursive: true });
const url = district.terrain;
const t0 = Date.now(), raw = fs.readFileSync(path.join(ROOT, url));
const src = crypto.createHash('sha1').update(raw).digest('hex');
const buf = raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw;
const [inner] = decodeTerrain(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), WATER_LEVEL).levels;
applyGrade(inner);
const errors = rtinErrors(inner);
let bytes = 0;
for (const err of new Set(Object.values(PRESETS).map((p) => p.terrainError))) {
  const out = zlib.gzipSync(packSplit({ src, err, n: inner.n, grade: GRADE }, splitBits(errors, err)), { level: 9 });
  fs.writeFileSync(path.join(ROOT, splitPath(url, err)), out);
  bytes += out.length;
}
console.log('terrain ' + url + ': split bits for ' + new Set(Object.values(PRESETS).map((p) => p.terrainError)).size + ' presets (' + Math.round(bytes / 1024) + ' KB) in ' + (Date.now() - t0) + ' ms');
