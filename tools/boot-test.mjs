// Boots the real game in headless Chromium and fails on breakage: the CI `boot` job (.github/workflows/ci.yml) runs it
// against wrangler dev serving the pinned, bundled release build (PIN_RELEASE=1), so the bundle Workers Builds ships is
// what loads. Each run opens the page with ?autostart (localhost only), a fixed hour and weather, and a seeded
// Math.random (spawn picks), then checks: no page errors or unhandled rejections; POST /api/session answers 200/201,
// /api/save answers 200 and the realtime WebSocket opens; the canvas draws a non-blank frame; and holding forward moves
// the player (read from the position packets on the realtime socket), then backing off moves them again, so a collider
// that holds the player fails. Console log and a JSON summary land in --out on every run, plus a screenshot on failure.
// node tools/boot-test.mjs [--url http://127.0.0.1:8787] [--out boot-test] [--phone] [--timeout 300]
// BOOT_CHROMIUM=/path/to/chrome uses that browser instead of Playwright's Chromium.
import fs from 'node:fs';
import path from 'node:path';
import { chromium, devices } from 'playwright';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const BASE = opt('url', 'http://127.0.0.1:8787').replace(/\/$/, '');
const OUT = opt('out', 'boot-test');
const PHONE = args.includes('--phone');
const NAME = PHONE ? 'phone' : 'desktop';
const BOOT_MS = Number(opt('timeout', 300)) * 1000;
const WALK_GOAL = 4, WALK_MS = 60000, MIN_MOVE = 1.5, SEED = 0x5eed;
const RT_PATH = '/api/rt';

fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's ';
const log = [];
const note = (line) => { log.push(stamp() + line); };
const say = (line) => { note('[boot-test] ' + line); console.log('[' + NAME + '] ' + line); };
const failures = [];
const fail = (msg) => { failures.push(msg); say('FAIL ' + msg); };

const browser = await chromium.launch({
  executablePath: process.env.BOOT_CHROMIUM || undefined,
  args: [
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const context = await browser.newContext(PHONE ? { ...devices['Pixel 7'] } : { viewport: { width: 800, height: 450 } });
await context.addInitScript((seed) => {
  let s = seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    return getContext.call(this, kind, /^webgl/.test(kind) ? { ...attrs, preserveDrawingBuffer: true } : attrs);
  };
  window.__bootFrames = 0;
  const tick = () => { window.__bootFrames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    console.error('[boot-test] unhandledrejection: ' + (r && r.stack ? r.stack : String(r)));
  });
}, SEED);
// One caught fish and one mushroom, so the notebook's Specimens pages draw caught entries (a fresh save has none).
await context.addInitScript(() => {
  if (localStorage.getItem('ubcsim.fishbook')) return;
  localStorage.setItem('ubcsim.fishbook', JSON.stringify({ v: 1, total: 1, species: { herring: { n: 1, s: 0, kg: 0.4, first: Date.now(), at: 'Wreck Beach' } } }));
  localStorage.setItem('ubcsim.fungi', JSON.stringify({ count: 1, best: { shaggy: 0.2 } }));
});
const page = await context.newPage();

const api = { session: [], save: [] };
const rt = { opened: false, closed: 0, states: [] };
page.on('console', (m) => {
  note('[' + m.type() + '] ' + m.text());
  if (m.text().startsWith('[boot-test] unhandledrejection')) fail(m.text().slice(12));
});
page.on('pageerror', (e) => { note('[pageerror] ' + (e.stack || e.message)); fail('page error: ' + e.message); });
page.on('crash', () => fail('page crashed'));
page.on('requestfailed', (r) => note('[requestfailed] ' + r.method() + ' ' + r.url() + ' ' + (r.failure()?.errorText || '')));
page.on('response', (r) => {
  const u = new URL(r.url());
  if (u.pathname === '/api/session' && r.request().method() === 'POST') api.session.push(r.status());
  else if (u.pathname === '/api/save') api.save.push(r.request().method() + ' ' + r.status());
  if (r.status() >= 400) note('[http ' + r.status() + '] ' + r.request().method() + ' ' + r.url());
});
page.on('websocket', (ws) => {
  const u = new URL(ws.url());
  note('[websocket] open ' + u.pathname);
  if (u.pathname !== RT_PATH) return;
  rt.opened = true;
  ws.on('close', () => { rt.closed++; note('[websocket] closed ' + u.pathname); });
  ws.on('framesent', ({ payload }) => {
    if (typeof payload === 'string' || payload.length < 22 || payload[0] !== 1) return;
    const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    rt.states.push({ at: Date.now(), x: dv.getFloat32(5, true), y: dv.getFloat32(9, true), z: dv.getFloat32(13, true) });
  });
});

async function until(what, fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (failures.length) return false;
    try { if (await fn()) return true; } catch {}
    await page.waitForTimeout(500);
  }
  fail(what + ' (timed out after ' + Math.round(ms / 1000) + ' s)');
  return false;
}

async function shot(name) {
  const file = path.join(OUT, NAME + '-' + name + '.png');
  try { await page.screenshot({ path: file, timeout: 60000 }); return file; } catch (e) { note('[boot-test] screenshot failed: ' + e.message); return null; }
}

/** Standard deviation of the luma of #scene scaled to 160x90 (the init script keeps WebGL drawing buffers, so this is the last frame): a blank or single-colour canvas scores near 0. Page screenshots wait for a fresh compositor frame, which takes over 30 s in software GL. */
const contrast = () => page.evaluate(() => {
  const scene = document.getElementById('scene'), c = document.createElement('canvas');
  c.width = 160; c.height = 90;
  const g = c.getContext('2d');
  g.drawImage(scene, 0, 0, c.width, c.height);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let n = 0, sum = 0, sq = 0;
  for (let i = 0; i < data.length; i += 4) {
    const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    n++; sum += l; sq += l * l;
  }
  return Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
});

const latest = () => rt.states[rt.states.length - 1];
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const frames = () => page.evaluate(() => window.__bootFrames);

/** Holds a key until position packets on the realtime socket show the player WALK_GOAL m from where they started, or
 * WALK_MS pass, and returns the farthest they got. Slow, uneven software-GL frames make a fixed time or frame count flaky;
 * the game steps at most 50 ms a frame, so distance is the measure that doesn't depend on the frame rate. */
async function walk(code) {
  const key = (type) => page.evaluate(([type, code]) => window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true })), [type, code]);
  const start = latest(), first = rt.states.length, began = Date.now();
  const far = () => Math.max(0, ...rt.states.slice(first).map((s) => dist(start, s)));
  await key('keydown');
  while (far() < WALK_GOAL && Date.now() - began < WALK_MS && !failures.length) await page.waitForTimeout(250);
  await key('keyup');
  note('[boot-test] held ' + code + ' for ' + ((Date.now() - began) / 1000).toFixed(1) + ' s');
  const released = Date.now();
  while (latest().at <= released && Date.now() - released < 30000) await page.waitForTimeout(250);
  return { start, end: latest(), far: far() };
}

let summary = {};
try {
  const url = BASE + '/?autostart&quality=low&time=12&weather=clear';
  say('open ' + url);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const bundled = await page.evaluate(() => !!document.querySelector('script[type=module][src^="/h/main."]'));
  if (!bundled) fail('index.html does not load the hashed bundle: serve the pinned build (PIN_RELEASE=1)');

  if (await until('reach play (body leaves .intro)', () => page.evaluate(() => !document.body.classList.contains('intro')), BOOT_MS)) say('in play after ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  if (!failures.length) await until('a position packet on the realtime socket', () => rt.opened && rt.states.length > 0, 60000);
  if (!failures.length) await until('POST /api/session answers 200 or 201', () => api.session.some((s) => s === 200 || s === 201), 30000);
  if (!failures.length) await until('/api/save answers 200', () => api.save.some((s) => s.endsWith(' 200')), 60000);

  if (!failures.length) {
    const f = await frames();
    await page.waitForTimeout(5000);
    const fps = ((await frames()) - f) / 5;
    say('frame rate ' + fps.toFixed(1) + ' fps');
    summary.fps = fps;
    if (fps <= 0) fail('no frames drawn in 5 s');
  }
  if (!failures.length) {
    const score = await contrast();
    say('frame contrast ' + score.toFixed(1));
    if (score < 4) fail('the canvas looks blank (luma deviation ' + score.toFixed(1) + ')');
  }

  if (!failures.length && !PHONE) {
    const fwd = await walk('KeyW');
    say('forward ' + fwd.far.toFixed(2) + ' m');
    if (fwd.far < MIN_MOVE) fail('holding W moved the player ' + fwd.far.toFixed(2) + ' m (want ≥ ' + MIN_MOVE + ')');
    const back = await walk('KeyS');
    say('back ' + back.far.toFixed(2) + ' m');
    if (back.far < MIN_MOVE) fail('holding S after walking forward moved the player ' + back.far.toFixed(2) + ' m: stuck in a collider?');
    summary.walk = { start: fwd.start, forward: fwd.end, back: back.end, forwardM: fwd.far, backM: back.far };
  }
  if (!failures.length) {
    const press = (code) => page.evaluate((code) => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true })); }, code);
    const pagesText = () => page.evaluate(() => {
      const nb = document.getElementById('notebook');
      if (!nb || nb.hidden) return null;
      return [...nb.querySelectorAll(':scope .nb-book > .nb-page')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.textContent.trim().length);
    });
    await press('KeyJ');
    if (await until('the notebook opens (J)', async () => (await pagesText()) !== null, 30000)) {
      for (const sec of await page.evaluate(() => [...document.querySelectorAll('#notebook [data-sec]')].map((b) => b.dataset.sec))) {
        await page.evaluate((sec) => document.querySelector('#notebook [data-sec="' + sec + '"]').click(), sec);
        await page.waitForTimeout(1500);
        const lens = await pagesText();
        say('notebook ' + sec + ' page text ' + JSON.stringify(lens));
        if (!lens?.length || lens.some((n) => n === 0)) fail('the notebook\'s ' + sec + ' pages are blank: ' + JSON.stringify(lens));
      }
      await press('KeyJ');
    }
  }
  if (!failures.length) {
    await page.waitForTimeout(1500);
    await page.evaluate(() => { for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyI', key: 'i', bubbles: true })); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelector('.inv-tabs [data-tab="tools"]')?.click());
    const inked = () => page.evaluate(() => {
      const cv = document.querySelector('canvas[data-thumb="tool:notebook"]');
      if (!cv) return 0;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    });
    if (await until('the inventory\'s Notebook tile draws the book', async () => (await inked()) > 0, 60000)) say('notebook tile ' + (await inked()) + ' px');
  }
  if (rt.closed && !failures.length) note('[boot-test] realtime socket closed ' + rt.closed + ' time(s) during the run');
} catch (e) {
  fail('harness error: ' + (e.stack || e.message));
} finally {
  if (failures.length) await shot('failure');
  summary = { name: NAME, url: BASE, ok: !failures.length, seconds: Math.round((Date.now() - t0) / 1000), failures, session: api.session, save: api.save, realtime: { opened: rt.opened, packets: rt.states.length, closes: rt.closed }, ...summary };
  fs.writeFileSync(path.join(OUT, NAME + '-console.log'), log.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, NAME + '-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  await browser.close().catch(() => {});
}
console.log('[' + NAME + '] ' + (failures.length ? 'FAILED' : 'ok') + ' in ' + summary.seconds + ' s');
process.exit(failures.length ? 1 : 0);
