// Bakes the far-shell facade atlas (src/buildings/facadeatlas.js drawFacades) in headless Chromium, so a ?baked=1 boot
// uploads it as is instead of drawing ten canvases and reading them back (getImageData). Canvas pixels depend on the
// rasterizer (Node's @napi-rs/canvas and Chrome's CPU raster agree, GPU raster differs at gradient and arc edges), so the
// bake runs the game's own code in Chromium with a GPU-rasterized canvas (SwiftShader), as a player's browser draws it,
// and the result is committed: data/facades/atlas.bin (gzip of the maps then the lits layers, lossless) and atlas.json
// (tools/facades-check.mjs). pin-release hashes it under h/ with the rest of data/.
// node tools/bake-facades.mjs [--force]   Needs: npx playwright install chromium
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
import { ENTRY, DIR, code, stale } from './facades-check.mjs';

const ROOT = path.resolve(DIR, '../..');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json' };
const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "/vendor/three.module.min.js" } }</script>
<script type="module">
import { drawFacades } from '/${ENTRY}';
window.bake = () => {
  const { maps, lits } = drawFacades(), all = new Uint8Array(maps.length * 2);
  all.set(maps);
  all.set(lits, maps.length);
  let s = '';
  for (let i = 0; i < all.length; i += 32768) s += String.fromCharCode(...all.subarray(i, i + 32768));
  return btoa(s);
};
window.ready = true;
</script>`;

await import('./browserish.mjs');
if (!process.argv.includes('--force') && !(await stale())) {
  console.log('bake-facades: the atlas is current');
  process.exit(0);
}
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
  page.on('pageerror', (e) => console.error('bake-facades: page error: ' + e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/bake.html');
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  const raw = Buffer.from(await page.evaluate(() => window.bake()), 'base64');
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, 'atlas.bin'), zlib.gzipSync(raw, { level: 9 }));
  fs.writeFileSync(path.join(DIR, 'atlas.json'), JSON.stringify({ code: code(), sha256: crypto.createHash('sha256').update(raw).digest('hex') }) + '\n');
  console.log('bake-facades: ' + (raw.length >> 20) + ' MB raw, ' + (fs.statSync(path.join(DIR, 'atlas.bin')).size >> 10) + ' KB gzip');
} finally {
  await browser.close();
  server.close();
}
