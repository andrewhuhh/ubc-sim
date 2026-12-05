// Records the loading screen's backdrop loops (index.html #backdrop) from the game itself: each title shot in
// render/introcam.js SHOTS, played with ?backdrop=loop (a LOOP-second out-and-back drift) at Ultra on a virtual clock,
// one frame per step, so the result is smooth however slow the renderer is. The camera path repeats every LOOP
// seconds; the clock also runs FADE seconds past it and those frames are faded over the start, so trees, water and
// people loop too. Per shot and form it writes to assets/backdrop/:
//   <shot>-<form>.webp   the poster (the loop's first frame): 2560x1440 desktop (and -1920.webp), 1080x1920 phone
//   <shot>-<form>.mp4    H.264, 1920x1080 / 720x1280 (frames drawn at poster size and scaled down), about 2.6 / 1.6 MB
//   <shot>-<form>.webm   AV1, same size, about 2.1 / 1.3 MB
// node tools/bake-backdrop.mjs [shot ...] [--form desktop|phone] [--gpu] [--fps 30] [--settle 20] [--frames N]
//   --gpu draws on the machine's GPU instead of SwiftShader. --frames stops early (a quick look, no seam).
//   BAKE_CHROMIUM=/path/to/chrome uses that browser. Needs ffmpeg with libx264 and libsvtav1, and playwright's chromium.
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
const FPS = +opt('fps', 30), SETTLE = +opt('settle', 20), LIMIT = +opt('frames', 0), GPU = args.includes('--gpu');
const valued = ['--fps', '--settle', '--frames', '--form'];
const named = args.filter((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]));
const intro = fs.readFileSync(path.join(ROOT, 'src/render/introcam.js'), 'utf8');
const LOOP = +intro.match(/LOOP = ([\d.]+)/)[1], FADE = 1.5;
const SHOT_IDS = [...intro.matchAll(/^  (\w+): \{ at:/gm)].map((m) => m[1]);
const FORMS = {
  desktop: { draw: [2560, 1440], video: [1920, 1080], small: 1920, kbps: [1500, 1200] },
  phone: { draw: [1080, 1920], video: [720, 1280], kbps: [900, 750] },
};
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

/** Page setup: a named player at Ultra with full render scale, and a clock that stops on __freeze() and moves only on __step(ms). */
function clock() {
  localStorage.setItem('ubcsim.look', JSON.stringify({ name: 'Bake' }));
  localStorage.setItem('ubcsim.graphics', JSON.stringify({ preset: 'ultra', over: { scale: '100' } }));
  Document.prototype.hasFocus = () => true;
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    return getContext.call(this, kind, /^webgl/.test(kind) ? { ...attrs, preserveDrawingBuffer: true } : attrs);
  };
  const raf = window.requestAnimationFrame.bind(window), pnow = performance.now.bind(performance), dnow = Date.now;
  let frozen = null, queue = [];
  window.requestAnimationFrame = (cb) => (frozen ? (queue.push(cb), queue.length) : raf(cb));
  performance.now = () => (frozen ? frozen.t : pnow());
  Date.now = () => (frozen ? frozen.d + (frozen.t - frozen.t0) : dnow());
  window.__freeze = () => { frozen = { t: pnow(), t0: pnow(), d: dnow() }; };
  window.__step = (ms) => {
    frozen.t += ms;
    const run = queue;
    queue = [];
    for (const cb of run) cb(frozen.t);
    return run.length;
  };
}

const say = (s) => console.log('bake-backdrop: ' + s);
try {
  for (const form of forms) {
    const F = FORMS[form];
    for (const shot of shots) {
      const t0 = Date.now(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backdrop-'));
      const context = await browser.newContext({ viewport: { width: F.draw[0], height: F.draw[1] }, deviceScaleFactor: 1 });
      await context.addInitScript(clock);
      const page = await context.newPage();
      page.on('pageerror', (e) => say('page error: ' + e.message));
      await page.goto('http://127.0.0.1:' + server.address().port + '/?shot=' + shot + '&backdrop=loop');
      await page.waitForSelector('#backdrop.live', { timeout: 20 * 60000 });
      await page.waitForTimeout(SETTLE * 1000);
      await page.evaluate(() => window.__freeze());
      const total = LIMIT || Math.round((LOOP + FADE) * FPS), step = 1000 / FPS;
      for (let i = 0; i < 3; i++) await page.evaluate((ms) => window.__step(ms), step);
      for (let i = 0; i < total; i++) {
        const png = await page.evaluate((ms) => { window.__step(ms); return document.getElementById('scene').toDataURL('image/png').slice(22); }, step);
        fs.writeFileSync(path.join(dir, String(i).padStart(4, '0') + '.png'), Buffer.from(png, 'base64'));
        if (i % 60 === 0) say(shot + '-' + form + ': frame ' + i + '/' + total + ', ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
      }
      await context.close();
      encode(shot, form, F, dir, total);
      fs.rmSync(dir, { recursive: true, force: true });
      say(shot + '-' + form + ': done in ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
    }
  }
} finally {
  await browser.close();
  server.close();
}

/** Encodes the frames: the loop is frames [0, L), with frames [L, L + FADE) faded out over its start. Poster is frame L, the loop's first frame as shown. */
function encode(shot, form, F, dir, total) {
  const out = path.join(ROOT, 'assets/backdrop', shot + '-' + form), L = Math.round(LOOP * FPS), seam = total >= L + FADE * FPS;
  const [w, h] = F.video, input = ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.png')];
  const scale = 'scale=' + w + ':' + h + ':flags=lanczos';
  const filter = seam
    ? '[0:v]split[a][b];[a]trim=end_frame=' + L + ',setpts=PTS-STARTPTS[base];[b]trim=start_frame=' + L + ',setpts=PTS-STARTPTS,format=rgba,fade=t=out:st=0:d=' + FADE + ':alpha=1[tail];[base][tail]overlay=eof_action=pass,' + scale + ',format=yuv420p[v]'
    : '[0:v]' + scale + ',format=yuv420p[v]';
  const env = { ...process.env, SVT_LOG: '1' };
  const run = (extra) => execFileSync('ffmpeg', [...input, '-filter_complex', filter, '-map', '[v]', '-an', ...extra], { stdio: 'inherit', env });
  const [h264, av1] = F.kbps, log = path.join(dir, 'x264');
  const x264 = ['-c:v', 'libx264', '-preset', 'veryslow', '-b:v', h264 + 'k', '-maxrate', h264 * 1.5 + 'k', '-bufsize', h264 * 2 + 'k', '-passlogfile', log];
  run([...x264, '-pass', '1', '-f', 'null', os.devNull]);
  run([...x264, '-pass', '2', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out + '.mp4']);
  run(['-c:v', 'libsvtav1', '-preset', '4', '-b:v', av1 + 'k', '-svtav1-params', 'rc=1', '-g', String(FPS * 2), '-pix_fmt', 'yuv420p', out + '.webm']);
  const poster = path.join(dir, String(seam ? L : 0).padStart(4, '0') + '.png');
  const still = (file, w) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', poster, ...(w ? ['-vf', 'scale=' + w + ':-1:flags=lanczos'] : []), '-c:v', 'libwebp', '-quality', '80', file], { stdio: 'inherit' });
  still(out + '.webp');
  if (F.small) still(out + '-' + F.small + '.webp', F.small);
  for (const file of [out + '.webp', ...(F.small ? [out + '-' + F.small + '.webp'] : []), out + '.mp4', out + '.webm']) say(path.relative(ROOT, file) + ': ' + (fs.statSync(file).size / 1024).toFixed(0) + ' KB');
}
