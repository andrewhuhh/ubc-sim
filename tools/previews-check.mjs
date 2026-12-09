// Previews check: every backpack item the inventory paints from a baked tile (ui/inventory/tiledata.js itemTile,
// every species plain and shiny, Fabled trophies, junk, produce, ...) has its cell in the committed 128 px and 288 px
// sheets (data/thumbs/items*, tools/bake-thumbs.mjs), and every species in fishloot.js BY_ID builds a non-empty shape
// for the live previews (notebook, catch card, hands). A species added without a bake showed a blank placeholder in
// the inventory grid and detail page (AGA-462: swordfish, bluefin). Coverage only: a sheet drawn by older code passes.
// node tools/previews-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import './browserish.mjs';
import { SETS, readIndex, indexFile, webpSize } from './thumbsets.mjs';

const fails = [], rebake = new Set();
for (const set of ['items', 'itemsBig']) {
  const have = readIndex(set), S = SETS[set];
  if (!have) { fails.push(S.spec.index + ' is missing'); continue; }
  for (const [id, keys] of Object.entries(S.sheets())) {
    const before = fails.length, h = have.sheets?.[id], cells = new Set(h?.keys || []);
    const miss = keys.filter((k) => !cells.has(k));
    if (miss.length) fails.push(set + '/' + id + ' has no tile for ' + miss.join(', '));
    const img = h && path.join(path.dirname(indexFile(set)), h.file), dims = h && fs.existsSync(img) && webpSize(fs.readFileSync(img));
    if (h && (!dims || dims[0] < have.cols * have.size || dims[1] < Math.ceil(h.keys.length / have.cols) * have.size)) fails.push(set + '/' + h.file + ' is missing or smaller than its ' + h.keys.length + ' cells');
    if (fails.length > before) rebake.add(set + '/' + id);
  }
}

const [{ LootModels }, { BY_ID }] = await Promise.all([import('../src/activities/fishing/fishmodels.js'), import('../src/activities/fishing/fishloot.js')]);
const models = new LootModels(null, BY_ID);
for (const it of Object.values(BY_ID)) {
  let d;
  try { d = models.get(it); } catch (e) { fails.push(it.id + ': its shape threw: ' + e.message); continue; }
  if (!d.geo.attributes.position?.count || !(d.radius > 0 && Number.isFinite(d.radius))) fails.push(it.id + ': its shape is empty');
}

if (fails.length) {
  console.error('previews-check: ' + fails.length + ' problem(s)\n  ' + fails.join('\n  ') + (rebake.size ? '\nRebake: node tools/bake-thumbs.mjs ' + [...rebake].join(' ') : ''));
  process.exit(1);
}
console.log('previews-check: every item has its 128 and 288 px tile and all ' + Object.keys(BY_ID).length + ' fishing items build a shape');
