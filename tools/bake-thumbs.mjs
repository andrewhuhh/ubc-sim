// Bakes the parcel thumbnail sheets the Parcels strips and results paint from (src/ui/parcels/thumbsheets.js): one
// WebP per box theme with every piece of its pools in every variant (src/ui/parcels/sheetdata.js), plus
// data/thumbs/index.json. Each cell is drawn in headless Chromium by the game's own thumbnailer (render/dressroom.js
// Thumbs) from the same garment model and view as a live thumbnail (ui/parcels/pieceshot.js), so a baked cell and a
// live one match. The sheets are committed: Workers Builds has no browser to draw them, and tools/thumbs-check.mjs
// fails once the catalog or the drawing code moves on. pin-release hashes them under h/ with the rest of data/.
// node tools/bake-thumbs.mjs [--quality 0.82] [theme ...]   (needs: npx playwright install chromium)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { fingerprint } from './thumbs-check.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const qi = args.indexOf('--quality'), QUALITY = qi >= 0 ? +args[qi + 1] : 0.82;
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--quality');
const OUT = path.join(ROOT, 'data/thumbs');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json' };

const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script>
<script type="module">
import { PIECE } from '/src/player/cosmeticdata.js';
import { pieceModel } from '/src/player/garments.js';
import { Thumbs } from '/src/render/dressroom.js';
import { fitPiece, pieceView } from '/src/ui/parcels/pieceshot.js';
import { SHEET } from '/src/ui/parcels/sheetdata.js';
const thumbs = new Thumbs({ size: SHEET.size, cap: 1 });
window.bake = async (keys, quality) => {
  const n = SHEET.size, sheet = Object.assign(document.createElement('canvas'), { width: SHEET.cols * n, height: Math.ceil(keys.length / SHEET.cols) * n });
  const g = sheet.getContext('2d');
  keys.forEach((key, i) => {
    const [id, v] = key.split(':'), p = PIECE[id], c = v === '' ? undefined : +v;
    const shot = thumbs.shoot({ key, make: () => ({ object: fitPiece(pieceModel(p, { c, w: 0.05, s: 0 })), view: pieceView(p) }) });
    g.drawImage(shot, (i % SHEET.cols) * n, Math.floor(i / SHEET.cols) * n);
  });
  const blob = await new Promise((done) => sheet.toBlob(done, 'image/webp', quality));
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

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('bake-thumbs: page error: ' + e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/bake.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const index = fingerprint(), old = fs.existsSync(path.join(OUT, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'index.json'), 'utf8')) : null;
  fs.mkdirSync(OUT, { recursive: true });
  let total = 0;
  for (const [id, t] of Object.entries(index.themes)) {
    if (only.length && !only.includes(id)) {
      if (old?.themes?.[id]) index.themes[id] = old.themes[id];
      continue;
    }
    const t0 = Date.now(), bytes = Buffer.from(await page.evaluate(([keys, q]) => window.bake(keys, q), [t.keys, QUALITY]), 'base64');
    fs.writeFileSync(path.join(OUT, t.file), bytes);
    total += bytes.length;
    console.log('bake-thumbs: ' + id + ': ' + t.keys.length + ' cells, ' + (bytes.length / 1024).toFixed(0) + ' KB, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index) + '\n');
  console.log('bake-thumbs: wrote ' + (total / 1024).toFixed(0) + ' KB of sheets and data/thumbs/index.json');
} finally {
  await browser.close();
  server.close();
}
