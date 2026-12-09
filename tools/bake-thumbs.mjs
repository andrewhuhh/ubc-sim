// Bakes the thumbnail sheets the game paints from instead of drawing thumbnails live (render/thumbsheets.js), one set
// per user (tools/thumbsets.mjs SETS): Parcels (one WebP per box theme, every piece in every variant), the
// inventory's clothing (per theme and wear band) and its other items (per category), both again at 288 px for the
// detail page (clothesBig, itemsBig), a new player's first Look closet page (lookFirst), and the Decor app's furniture
// (decor, decorBig at 288 px), and the personal vehicles (cars, carsBig). Each cell is drawn in headless
// Chromium by the game's own thumbnailer (render/dressroom.js Thumbs) from the same model and view as the live
// thumbnail, so baked and live match. The sheets are committed under data/thumbs/: Workers Builds has no browser to
// draw them. A sheet is stale once the catalog or the drawing code moves on (tools/thumbsets.mjs). pin-release hashes them under h/
// with the rest of data/.
// node tools/bake-thumbs.mjs [set|set/sheet ...] [--all] [--quality 0.82] [--pages 3]
//   redraws the stale sheets of every set (or of the sets or single sheets named); --all redraws them all. Needs: npx playwright install chromium
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { SETS, fingerprint, indexFile, readIndex, stale } from './thumbsets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? +args[i + 1] : def; };
const QUALITY = opt('quality', 0.82), PAGES = opt('pages', 3), ALL = args.includes('--all');
const only = args.filter((a, i) => !a.startsWith('--') && !['--quality', '--pages'].includes(args[i - 1]));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json' };

const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script>
<script type="module">
import * as THREE from 'three';
import { PIECE } from '/src/player/cosmeticdata.js';
import { pieceModel } from '/src/player/garments.js';
import { Thumbs } from '/src/render/dressroom.js';
import { fitPiece, pieceView } from '/src/ui/parcels/pieceshot.js';
import { BAND_WEAR } from '/src/ui/inventory/tiledata.js';
import { bagItemModel, ITEM_VIEW } from '/src/ui/inventory/itemmodel.js';
import { LootModels } from '/src/activities/fishing/fishmodels.js';
import { BY_ID } from '/src/activities/fishing/fishloot.js';
import { decorShot } from '/src/activities/residences/decorshot.js';
import { carShot } from '/src/activities/garage/carshot.js';
let fish = null;
const piece = (key) => { const [id, v] = key.split(':'); return [PIECE[id], v === '' ? undefined : +v]; };
const SHOT = {
  parcels: (key) => { const [p, c] = piece(key); return { object: fitPiece(pieceModel(p, { c, w: 0.05, s: 0 })), view: pieceView(p) }; },
  clothes: (key, sheet) => { const [p, c] = piece(key); return { object: pieceModel(p, { c, w: BAND_WEAR[+sheet.split('.')[1]], s: 0 }), view: pieceView(p) }; },
  items: (key) => {
    fish ??= new LootModels(new THREE.WebGLRenderer(), BY_ID);
    const [k, id] = key.split(':');
    return { object: bagItemModel({ k, id: id.replace('*', ''), shiny: id.endsWith('*') }, fish), view: ITEM_VIEW };
  },
};
SHOT.decor = (key) => decorShot(key);
SHOT.decorBig = SHOT.decor;
SHOT.cars = (key) => carShot(key);
SHOT.carsBig = SHOT.cars;
SHOT.clothesBig = SHOT.clothes;
SHOT.itemsBig = SHOT.items;
SHOT.lookFirst = (key) => SHOT.clothes(key, 'first.0');
window.bake = async (set, sheet, keys, size, cols, quality) => {
  const thumbs = new Thumbs({ size, cap: 1 });
  const cv = Object.assign(document.createElement('canvas'), { width: cols * size, height: Math.ceil(keys.length / cols) * size });
  const g = cv.getContext('2d');
  keys.forEach((key, i) => g.drawImage(thumbs.shoot({ key, make: () => SHOT[set](key, sheet) }), (i % cols) * size, Math.floor(i / cols) * size));
  const blob = await new Promise((done) => cv.toBlob(done, 'image/webp', quality));
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
window.ready = true;
</script>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/bake.html') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const jobs = [];
for (const set of Object.keys(SETS)) {
  const picked = only.filter((a) => a.split('/')[0] === set);
  if (only.length && !picked.length) continue;
  const want = fingerprint(set), s = stale(set), redo = ALL || s[''];
  const sheet = (id) => picked.includes(set) || !picked.length || picked.includes(set + '/' + id);
  for (const id of Object.keys(want.sheets)) if ((redo || s[id]) && sheet(id)) jobs.push([set, id]);
}
if (!jobs.length) {
  server.close();
  console.log('bake-thumbs: every sheet is current');
  process.exit(0);
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const done = {};
try {
  const queue = [...jobs];
  await Promise.all(Array.from({ length: Math.min(PAGES, jobs.length) }, async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('bake-thumbs: page error: ' + e.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/bake.html');
    await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
    while (queue.length) {
      const [set, id] = queue.shift(), want = fingerprint(set), t = want.sheets[id], t0 = Date.now();
      const bytes = Buffer.from(await page.evaluate((a) => window.bake(...a), [set, id, t.keys, want.size, want.cols, QUALITY]), 'base64');
      fs.mkdirSync(path.dirname(indexFile(set)), { recursive: true });
      fs.writeFileSync(path.join(path.dirname(indexFile(set)), t.file), bytes);
      (done[set] ??= []).push(id);
      console.log('bake-thumbs: ' + set + '/' + id + ': ' + t.keys.length + ' cells, ' + (bytes.length / 1024).toFixed(0) + ' KB, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    }
    await page.close();
  }));
} finally {
  for (const [set, ids] of Object.entries(done)) {
    const want = fingerprint(set), have = readIndex(set), redo = ALL || stale(set)[''];
    const index = { ...want, sheets: {} };
    for (const [id, t] of Object.entries(want.sheets)) {
      if (ids.includes(id)) index.sheets[id] = t;
      else if (!redo && have?.sheets?.[id]) index.sheets[id] = have.sheets[id];
    }
    if (Object.keys(index.sheets).length === Object.keys(want.sheets).length) index.code = want.code;
    else index.code = have?.code ?? '';
    fs.writeFileSync(indexFile(set), JSON.stringify(index) + '\n');
    const dir = path.dirname(indexFile(set)), bytes = fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0);
    console.log('bake-thumbs: ' + set + ': ' + ids.length + ' sheets redrawn, ' + (bytes / 1024).toFixed(0) + ' KB in ' + path.relative(ROOT, dir) + '/');
  }
  await browser.close();
  server.close();
}
