// Garment graphics (render/gfxdata.js): every graphic has a cell inside the atlas that no other painted graphic uses,
// an anchor player/garments.js knows, and ops that leave ink in its cell; every catalog piece's gfx keys (its own and
// its colourways') name a graphic or are listed here as part of the model.
// node tools/gfx-check.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GFX, GFX_ATLAS, gfxPixels } from '../src/render/gfxdata.js';
import { CATALOG } from '../src/player/cosmeticdata.js';

const MODELLED = new Set(['chenille-u']);
const cells = GFX_ATLAS.cols ** 2, px = gfxPixels(), seen = new Map(), bad = [];
const anchors = fs.readFileSync(new URL('../src/player/garments.js', import.meta.url), 'utf8');
assert.equal(GFX_ATLAS.size, GFX_ATLAS.cols * GFX_ATLAS.cell, 'the atlas is cols x cell wide');
for (const [key, g] of Object.entries(GFX)) {
  if (!(Number.isInteger(g.cell) && g.cell >= 0 && g.cell < cells)) bad.push(key + ': cell ' + g.cell + ' is outside the atlas');
  if (!anchors.includes("g.on === '" + g.on + "'")) bad.push(key + ': no anchor ' + g.on);
  if (!g.ops) continue;
  if (seen.has(g.cell)) bad.push(key + ' and ' + seen.get(g.cell) + ' paint the same cell');
  seen.set(g.cell, key);
  const ox = (g.cell % GFX_ATLAS.cols) * GFX_ATLAS.cell, oy = Math.floor(g.cell / GFX_ATLAS.cols) * GFX_ATLAS.cell;
  let ink = 0;
  for (let y = 0; y < GFX_ATLAS.cell; y++) for (let x = 0; x < GFX_ATLAS.cell; x++) ink += px[(oy + y) * GFX_ATLAS.size + ox + x] ? 1 : 0;
  if (ink < 200) bad.push(key + ': its cell is nearly empty (' + ink + ' px)');
}
for (const [key, g] of Object.entries(GFX)) if (!g.ops && !seen.has(g.cell)) bad.push(key + ': shares cell ' + g.cell + ', which nothing paints');
for (const p of CATALOG) for (const k of [p.gfx, ...(p.ways || []).map((w) => w[3])]) if (k && !GFX[k] && !MODELLED.has(k)) bad.push(p.id + ': gfx ' + k + ' is not a graphic');
assert.deepEqual(bad, []);
console.log('gfx-check: ' + Object.keys(GFX).length + ' graphics in ' + seen.size + ' of ' + cells + ' cells: ok');
