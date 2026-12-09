// Bakes each hub's window view (activities/hubs/hubview.js) from the game itself: the title camera held inside the shut
// building (?hubview=<key>&band=<band>), square and 90° wide, at Ultra with full render scale, one screenshot per cube
// face once the world has settled. Writes assets/hubs/<key>-<band>-<face>-<size>.webp at each VIEW_SIZE.
// node tools/bake-hubview.mjs [key ...] [--band day|night] [--settle 25] [--gpu]
//   --gpu draws on the machine's GPU instead of SwiftShader. BAKE_CHROMIUM=/path/to/chrome uses that browser.
//   Needs ffmpeg with libwebp, and playwright's chromium. A full-map load: run it by hand, never in CI.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const SETTLE = +opt('settle', 25), GPU = args.includes('--gpu');
/** Frames drawn on a face before it is read (SwiftShader can take seconds a frame, so a fixed wait reads the last face). */
const FRAMES = 24;
const { HUBS } = await import('../src/interiors/hubdata.js');
const { BANDS, FACES, VIEW_SIZE } = await import('../src/activities/hubs/hubviewdata.js');
const named = args.filter((a, i) => !a.startsWith('--') && !['--settle', '--band'].includes(args[i - 1]));
const keys = named.length ? named : Object.keys(HUBS);
for (const k of keys) if (!HUBS[k]) throw new Error('bake-hubview: no hub ' + k);
if (!fs.existsSync(path.join(ROOT, 'data/world/ubc/index.json'))) throw new Error('bake-hubview: bake the world tiles first (node tools/bake-world.mjs); the page reloads without them');
const bands = opt('band', null) ? [opt('band')] : Object.keys(BANDS);
const SIZE = Math.max(...Object.values(VIEW_SIZE));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') url = '/index.html';
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const gl = GPU ? ['--ignore-gpu-blocklist', '--enable-gpu'] : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({
  executablePath: process.env.BAKE_CHROMIUM || undefined,
  args: [...gl, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});

/** Page setup: a named player at Ultra with full render scale, focused, with a canvas that keeps its last frame. */
function setup() {
  localStorage.setItem('ubcsim.look', JSON.stringify({ name: 'Bake' }));
  localStorage.setItem('ubcsim.graphics', JSON.stringify({ preset: 'ultra', over: { scale: '100' } }));
  Document.prototype.hasFocus = () => true;
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    return getContext.call(this, kind, /^webgl/.test(kind) ? { ...attrs, preserveDrawingBuffer: true } : attrs);
  };
}

const say = (s) => console.log('bake-hubview: ' + s);
fs.mkdirSync(path.join(ROOT, 'assets/hubs'), { recursive: true });
try {
  for (const key of keys) {
    for (const band of bands) {
      const t0 = Date.now();
      const context = await browser.newContext({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
      await context.addInitScript(setup);
      const page = await context.newPage();
      page.on('pageerror', (e) => say('page error: ' + e.message));
      await page.goto('http://127.0.0.1:' + server.address().port + '/?hubview=' + key + '&band=' + band + '&backdrop=live');
      await page.waitForSelector('#backdrop.live', { timeout: 20 * 60000 });
      await page.waitForTimeout(SETTLE * 1000);
      for (const face of Object.keys(FACES)) {
        await page.evaluate((f) => window.ubcHubFace(f), face);
        await page.waitForFunction((n) => window.ubcHubShown() >= n, FRAMES, { timeout: 10 * 60000, polling: 250 });
        const png = path.join(os.tmpdir(), 'hubview-' + key + '-' + band + '-' + face + '.png');
        fs.writeFileSync(png, Buffer.from((await page.evaluate(() => document.getElementById('scene').toDataURL('image/png'))).slice(22), 'base64'));
        for (const size of Object.values(VIEW_SIZE)) {
          const out = path.join(ROOT, 'assets/hubs', key + '-' + band + '-' + face + '-' + size + '.webp');
          execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=' + size + ':' + size + ':flags=lanczos', '-c:v', 'libwebp', '-quality', '78', out], { stdio: 'inherit' });
          say(path.relative(ROOT, out) + ': ' + (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
        }
        fs.renameSync(png, path.join(os.tmpdir(), 'hubview-last-' + face + '.png'));
      }
      await context.close();
      say(key + ' ' + band + ': done in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    }
  }
} finally {
  await browser.close();
  server.close();
}
