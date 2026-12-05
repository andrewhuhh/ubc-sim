// Bakes the loading screen's backdrop posters (index.html #backdrop) from the game itself: each title shot in
// render/introcam.js SHOTS, drawn live (?backdrop=live) at Ultra with full render scale, read off the canvas once the
// world has settled. Per shot it writes to assets/backdrop/:
//   <shot>-desktop.webp (2560x1440) and <shot>-desktop-1920.webp, and <shot>-phone.webp (1080x1920, portrait framing)
// node tools/bake-backdrop.mjs [shot ...] [--form desktop|phone] [--gpu] [--settle 20]
//   --gpu draws on the machine's GPU instead of SwiftShader. BAKE_CHROMIUM=/path/to/chrome uses that browser.
//   Needs ffmpeg with libwebp, and playwright's chromium.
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
const SETTLE = +opt('settle', 20), GPU = args.includes('--gpu');
const named = args.filter((a, i) => !a.startsWith('--') && !['--settle', '--form'].includes(args[i - 1]));
const SHOT_IDS = [...fs.readFileSync(path.join(ROOT, 'src/render/introcam.js'), 'utf8').matchAll(/^  (\w+): \{ at:/gm)].map((m) => m[1]);
const FORMS = { desktop: { size: [2560, 1440], small: 1920 }, phone: { size: [1080, 1920] } };
const forms = opt('form', null) ? [opt('form')] : Object.keys(FORMS);
const shots = named.length ? named : SHOT_IDS;
for (const s of shots) if (!SHOT_IDS.includes(s)) throw new Error('bake-backdrop: no shot ' + s + ' (have ' + SHOT_IDS.join(', ') + ')');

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

const say = (s) => console.log('bake-backdrop: ' + s);
try {
  for (const form of forms) {
    const F = FORMS[form];
    for (const shot of shots) {
      const t0 = Date.now(), out = path.join(ROOT, 'assets/backdrop', shot + '-' + form), png = path.join(os.tmpdir(), 'backdrop-' + shot + '-' + form + '.png');
      const context = await browser.newContext({ viewport: { width: F.size[0], height: F.size[1] }, deviceScaleFactor: 1 });
      await context.addInitScript(setup);
      const page = await context.newPage();
      page.on('pageerror', (e) => say('page error: ' + e.message));
      await page.goto('http://127.0.0.1:' + server.address().port + '/?shot=' + shot + '&backdrop=live');
      await page.waitForSelector('#backdrop.live', { timeout: 20 * 60000 });
      await page.waitForTimeout(SETTLE * 1000);
      fs.writeFileSync(png, Buffer.from((await page.evaluate(() => document.getElementById('scene').toDataURL('image/png'))).slice(22), 'base64'));
      await context.close();
      const webp = (file, w) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, ...(w ? ['-vf', 'scale=' + w + ':-1:flags=lanczos'] : []), '-c:v', 'libwebp', '-quality', '80', file], { stdio: 'inherit' });
      const files = [out + '.webp', ...(F.small ? [out + '-' + F.small + '.webp'] : [])];
      webp(files[0]);
      if (F.small) webp(files[1], F.small);
      fs.rmSync(png, { force: true });
      for (const f of files) say(path.relative(ROOT, f) + ': ' + (fs.statSync(f).size / 1024).toFixed(0) + ' KB');
      say(shot + '-' + form + ': done in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    }
  }
} finally {
  await browser.close();
  server.close();
}
