// The baked thumbnail sheet sets under data/thumbs/ and when each sheet is stale, for tools/bake-thumbs.mjs. Each set
// (SETS) has an index listing its sheets; a sheet is current when its cells are the ones the set's data module lists,
// the catalog records it draws hash as they did at the bake, the code that draws it (every module its entries import,
// catalog data aside, and three.js) hashes the same, and its WebP has the right size. bake-thumbs redraws only the
// stale sheets. (A library, not a verify check: the thumbs check was retired in #618.)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (f) => pathToFileURL(path.join(ROOT, f)).href;
const DATA = ['src/player/cosmeticdata.js', 'src/player/boxdata.js', 'src/player/collectiondata.js', 'src/activities/residences/decordata.js'];
const IMPORT = /(?:^|[\s;])(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|[\s;])import\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/gm;
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);

const { PIECE, PATTERNS, SLOTS } = await import(at('src/player/cosmeticdata.js'));
const parcels = await import(at('src/ui/parcels/sheetdata.js'));
const tiles = await import(at('src/ui/inventory/tiledata.js'));
const { itemOf } = await import(at('src/economy/prices.js'));
const decor = await import(at('src/activities/residences/decordata.js'));
const garage = await import(at('src/activities/garage/garagedata.js'));
const { PAINTS } = await import(at('src/world/vehicledata.js'));
const GARMENT = ['src/player/garments.js', 'src/render/dressroom.js', 'src/ui/parcels/pieceshot.js'];
const pieces = (keys) => JSON.stringify([...new Set(keys.map((k) => k.split(':')[0]))].map((id) => PIECE[id]));

/**
 * The sets: where the index goes, the sheet layout, every sheet's cells (sheets()), what each sheet's drawing reads
 * from the catalog (data(id, keys), hashed per sheet) and the modules that draw a cell (entries, hashed per set).
 */
export const SETS = {
  parcels: { spec: parcels.SHEET, sheets: parcels.sheets, entries: [...GARMENT, 'src/ui/parcels/sheetdata.js'], extra: [PATTERNS, SLOTS], data: (id, keys) => pieces(keys) },
  clothes: { spec: tiles.CLOTHES, sheets: tiles.clothesSheets, entries: GARMENT, extra: [PATTERNS, SLOTS], data: (id, keys) => pieces(keys) + tiles.BAND_WEAR[+id.split('.')[1]] },
  items: { spec: tiles.ITEMS, sheets: tiles.itemSheets, entries: ['src/ui/inventory/itemmodel.js', 'src/render/dressroom.js', 'src/activities/fishing/fishmodels.js'], extra: [], data: (id, keys) => JSON.stringify(keys.map((k) => itemOf({ k: k.split(':')[0], id: k.split(':')[1].replace('*', '') }))) },
};
SETS.decor = { spec: decor.DECOR_THUMBS, sheets: decor.decorSheets, entries: ['src/activities/residences/decorshot.js', 'src/render/dressroom.js'], extra: [], data: (id, keys) => JSON.stringify(keys.map((k) => decor.DECOR_PIECE[k])) };
SETS.decorBig = { ...SETS.decor, spec: decor.DECOR_THUMBS_BIG };
SETS.cars = { spec: garage.CAR_THUMBS, sheets: garage.carSheets, entries: ['src/activities/garage/carshot.js', 'src/render/dressroom.js'], extra: [], data: (id, keys) => JSON.stringify(keys.map((k) => PAINTS[k.split(':')[0]][+k.split(':')[1]])) };
SETS.carsBig = { ...SETS.cars, spec: garage.CAR_THUMBS_BIG };
SETS.clothesBig = { ...SETS.clothes, spec: tiles.CLOTHES_BIG };
SETS.itemsBig = { ...SETS.items, spec: tiles.ITEMS_BIG };
SETS.lookFirst = { ...SETS.clothes, spec: tiles.LOOK_FIRST, sheets: () => ({ first: tiles.lookFirstKeys() }), data: (id, keys) => pieces(keys) + tiles.BAND_WEAR[0] };

/** The source files a set's cells depend on (the catalog aside, which is hashed per sheet), sorted. */
export function sources(set) {
  const seen = new Set(), todo = [...SETS[set].entries];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f) || DATA.includes(f)) continue;
    seen.add(f);
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of text.matchAll(IMPORT)) todo.push(path.posix.normalize(path.posix.join(path.posix.dirname(f), m[1] || m[2])));
  }
  return [...seen, 'vendor/three.module.min.js'].sort();
}

/** What a set's index records: the layout, the code hash, and per sheet its file, cells and catalog hash. */
export function fingerprint(set) {
  const S = SETS[set];
  const code = sha(sources(set).map((f) => f + '\n' + fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') + JSON.stringify(S.extra));
  const sheets = {};
  for (const [id, keys] of Object.entries(S.sheets())) sheets[id] = { file: id + '.webp', keys, data: sha(S.data(id, keys)) };
  return { v: 2, size: S.spec.size, cols: S.spec.cols, code, sheets };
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

export const indexFile = (set) => path.join(ROOT, SETS[set].spec.index);
export const readIndex = (set) => (fs.existsSync(indexFile(set)) ? JSON.parse(fs.readFileSync(indexFile(set), 'utf8')) : null);

/** Why each of a set's sheets is stale, by sheet id (none when current), plus set-wide problems under ''. */
export function stale(set) {
  const want = fingerprint(set), have = readIndex(set), out = {}, dir = path.dirname(indexFile(set));
  const add = (id, why) => (out[id] ??= []).push(why);
  if (!have) add('', SETS[set].spec.index + ' is missing');
  else if (have.v !== want.v || have.size !== want.size || have.cols !== want.cols) add('', 'the sheet layout changed');
  const code = have && have.code === want.code;
  for (const [id, t] of Object.entries(want.sheets)) {
    const h = have?.sheets?.[id];
    if (!have) continue;
    if (!h) { add(id, 'no sheet'); continue; }
    if (!code) add(id, 'the code that draws it changed (' + sources(set).length + ' files)');
    if (h.file !== t.file || JSON.stringify(h.keys) !== JSON.stringify(t.keys)) add(id, 'its cells changed');
    else if (h.data !== t.data) add(id, 'its catalog entries changed');
    const img = path.join(dir, t.file), dims = fs.existsSync(img) && webpSize(fs.readFileSync(img)), rows = Math.ceil(t.keys.length / want.cols);
    if (!dims) add(id, t.file + ' is missing or not a WebP');
    else if (dims[0] !== want.cols * want.size || dims[1] !== rows * want.size) add(id, t.file + ' is ' + dims.join('x') + ', not ' + want.cols * want.size + 'x' + rows * want.size);
  }
  for (const id of Object.keys(have?.sheets || {})) if (!want.sheets[id]) add('', id + ' is no longer a sheet');
  return out;
}
