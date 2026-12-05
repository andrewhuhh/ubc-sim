// Checks that the baked parcel thumbnail sheets (data/thumbs/, made by tools/bake-thumbs.mjs) are current: the index
// lists every theme with the cells src/ui/parcels/sheetdata.js asks for, each theme's pieces hash as they did at the
// bake, the code that draws a thumbnail (every module the garment model, the thumbnail renderer and the Parcels view
// import, and three.js) hashes the same, and each sheet is a WebP of the right size. Rebake with node tools/bake-thumbs.mjs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRIES = ['src/player/garments.js', 'src/render/dressroom.js', 'src/ui/parcels/pieceshot.js', 'src/ui/parcels/sheetdata.js'];
const DATA = ['src/player/cosmeticdata.js', 'src/player/boxdata.js'];
const IMPORT = /(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|[\s;])import\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

const { PIECE, PATTERNS, SLOTS, THEMES } = await import(pathToFileURL(path.join(ROOT, 'src/player/cosmeticdata.js')).href);
const { SHEET, sheetKeys } = await import(pathToFileURL(path.join(ROOT, 'src/ui/parcels/sheetdata.js')).href);

/** The source files a thumbnail depends on (the catalog aside, which is hashed per theme), sorted. */
export function sources() {
  const seen = new Set(), todo = [...ENTRIES];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || DATA.includes(f)) continue;
    seen.add(f);
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of text.matchAll(IMPORT)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1] || m[2])));
  }
  return [...seen, 'vendor/three.module.min.js'].sort();
}

/** What the index records: the code hash, and per theme its cells and the hash of its pieces. */
export function fingerprint() {
  const code = sha(sources().map((f) => f + '\n' + fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') + JSON.stringify([PATTERNS, SLOTS]));
  const themes = {};
  for (const t of THEMES) {
    const keys = sheetKeys(t.id);
    themes[t.id] = { file: t.id + '.webp', keys, data: sha(JSON.stringify([...new Set(keys.map((k) => k.split(':')[0]))].map((id) => PIECE[id]))) };
  }
  return { v: 1, size: SHEET.size, cols: SHEET.cols, code, themes };
}

/** A WebP's pixel size, or null. */
export function webpSize(b) {
  if (b.length < 30 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return null;
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const want = fingerprint(), file = path.join(ROOT, SHEET.index), bad = [];
  const have = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (!have) bad.push(SHEET.index + ' is missing');
  else {
    if (have.v !== want.v || have.size !== want.size || have.cols !== want.cols) bad.push('the sheet layout changed (size ' + have.size + ', ' + have.cols + ' columns)');
    if (have.code !== want.code) bad.push('the code that draws a thumbnail changed since the bake (' + sources().length + ' files, see sources())');
    for (const [id, t] of Object.entries(want.themes)) {
      const h = have.themes?.[id];
      if (!h) { bad.push(id + ' has no sheet'); continue; }
      if (h.file !== t.file || JSON.stringify(h.keys) !== JSON.stringify(t.keys)) bad.push(id + "'s cells changed (pieces or variants added, removed or moved)");
      else if (h.data !== t.data) bad.push(id + "'s pieces changed since the bake");
      const img = path.join(ROOT, SHEET.dir, t.file), dims = fs.existsSync(img) && webpSize(fs.readFileSync(img));
      const rows = Math.ceil(t.keys.length / want.cols);
      if (!dims) bad.push(SHEET.dir + t.file + ' is missing or not a WebP');
      else if (dims[0] !== want.cols * want.size || dims[1] !== rows * want.size) bad.push(SHEET.dir + t.file + ' is ' + dims.join('x') + ', not ' + want.cols * want.size + 'x' + rows * want.size);
    }
    for (const id of Object.keys(have.themes || {})) if (!want.themes[id]) bad.push(id + ' is no longer a theme');
  }
  if (bad.length) {
    for (const b of bad) console.error('thumbs-check: ' + b);
    console.error('thumbs-check: rebake with node tools/bake-thumbs.mjs (needs: npx playwright install chromium)');
    process.exit(1);
  }
  console.log('thumbs-check: ' + Object.keys(want.themes).length + ' theme sheets match the catalog and the ' + sources().length + ' files that draw them');
}
