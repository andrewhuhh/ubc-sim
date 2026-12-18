// Boots the real game in headless Chromium and fails on breakage: the CI boot jobs (.github/workflows/ci.yml) run it
// against wrangler dev serving the pinned, bundled release build (PIN_RELEASE=1), so the bundle Workers Builds ships is
// what loads. Every boot opens the page with ?autostart (localhost only), ?quality=low, a fixed hour and weather and a
// seeded Math.random, and checks: no page errors or unhandled rejections; POST /api/session answers 200/201, /api/save
// answers 200 and the realtime WebSocket carries position packets; the loop draws 5 frames within 90 s of play
// (software GL's first frames in play can take 10 s each) and the canvas isn't blank.
// Then, from a spot seeded into the saved spot the game resumes from (localStorage ubcsim.spot), the default run walks
// into a long building face, presses into it, slides along it (forward + strafe) and backs away, and fails if the player
// ends up inside the footprint (tunnelled), stops short of the wall, can't slide, or can't get 1 m away within 2 s
// (stuck); --walk door walks straight through a doorway and fails unless the player gets 1.5 m inside.
// Positions come from the packets the game sends on the realtime socket and footprints from data/campus.json, so the
// game needs no test hook. Durations are game time: the game steps at most 50 ms a frame, and the init script sums
// frame time the same way, so slow software-GL frames don't shorten a walk.
// Every boot then opens the notebook on each tab (with one caught fish and mushroom seeded) and fails on a blank page,
// and fails unless the inventory's Notebook tile draws the book, then opens Nearby and Parcels and fails if the page
// made more than the world's one WebGL context, then opens the phone and every app on it, the map, the tips guidebook
// and feedback. Any WebGL program linked after play began fails the boot (the warm-up behind the loader must build
// them all; the game's '[shader] compiled in play' warning names each one's owner), and so does a failed warm-up draw.
// The boot warms everything before unlock (?warm=all); --warm lazy boots with the lazy warm-up (core/perf.js lazyWarm),
// waits in play until its second half (warmRest) has finished, and fails on a program linked in play outside one of
// its tasks (window.ubcWarm.task) or on one that never finishes.
// Every WebGL program is linked under watch: drawing with a program whose shaders failed to compile or link (a GLSL
// error, such as two chunks declaring one uniform), or a THREE.WebGLProgram / 'ERROR: 0:n' line in the console, fails
// the boot, and so does reaching play without a linked avatar program (the body paint shader, render/bodypaint.js).
// A failed program three.js never draws with fails too: it is a compile wasted on a variant the material can't build
// (core/perf.js precompile and material.userData.instanced).
// Console log and a JSON summary land in --out on every run, plus a screenshot of each failed boot.
// node tools/boot-test.mjs [--url http://127.0.0.1:8787] [--out boot-test] [--phone | --walk wall|door] [--quality low] [--hour 12] [--timeout 300]
// --quality and --hour replace the boot's ?quality=low and noon (?time=12). --ios boots with the iPhone boot profile (?ios=1, core/quality.js IOS_BOOT). --angle picks Chrome's ANGLE backend
// (swiftshader; d3d11 on Windows, where a runner without a GPU uses WARP). Frames in play over 250 ms outside script are
// reported; --max-out MS fails the boot when one is longer (only meaningful on a real GPU). --flags '...' adds Chrome
// switches (such as --disable-features=SkiaGraphite).
// It runs Playwright's full Chromium in new headless mode, not the headless shell: under software GL the shell's renderer
// and browser processes grow by several GB a minute in play until the runner kills them.
// BOOT_CHROMIUM=/path/to/chrome uses that browser instead of Playwright's Chromium.
// --programs FILE writes the source of every program linked before play (gzipped JSON, in link order) for
// tools/shader-bench.mjs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';
import { recordCatch } from '../src/activities/fishing/fishloot.js';
import { SECTION_OF } from '../src/net/protocol.js';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const BASE = opt('url', 'http://127.0.0.1:8787').replace(/\/$/, '');
const OUT = opt('out', 'boot-test');
const PHONE = args.includes('--phone');
const IOS = args.includes('--ios');
const WALK = PHONE ? null : opt('walk', 'wall');
const NAME = PHONE ? 'phone' : WALK === 'door' ? 'door' : 'desktop';
const BOOT_MS = Number(opt('timeout', 300)) * 1000;
const FLAGS = opt('flags', '').split(' ').filter(Boolean), ANGLE = opt('angle', 'swiftshader'), MAX_OUT = Number(opt('max-out', 0)), QUALITY = opt('quality', 'low'), HOUR = opt('hour', '12'), WARM = opt('warm', 'all');
const PROGRAMS = opt('programs');
const HOLD_MS = 120000, SETTLE_FRAMES = 5, SETTLE_MS = 90000, SEED = 0x5eed, RT_PATH = '/api/rt';

/** Walk targets, each a spot { x, z, heading } in open ground facing it. Both were checked against the live game: Eton
 * (a terrace in Wesbrook) opens no interior, so its 29 m south face is a plain solid wall; Granite Terrace III opens one,
 * and this is the door it lays out on its east face (1.4 m wide, outward normal 0.88, -0.48, one 0.14 m step). Pick new targets the same way if a
 * map rebuild moves them: the test fails with "spawned … from the seeded spot" or "stopped … short". */
const WALL = { label: 'Eton south face', building: 363, edge: [972.2, 749.6, 943.7, 742.5], spot: { x: 963.5, z: 744.3, heading: -0.244 } };
const DOOR = { label: 'Granite Terrace III east door', building: 5788, spot: { x: 596.1, z: 650.1, heading: -1.073 } };

/** One caught fish and one mushroom (recorded as the game records them), added to every account save the server answers with, so the notebook's Specimens pages draw caught entries. The server owns both books, so a seed in localStorage would be replaced. */
const CAUGHT = { fishbook: { v: 1, total: 0, species: {} }, fungi: { count: 1, best: { shaggy: 0.2 } } };
recordCatch(CAUGHT.fishbook, { id: 'herring', kg: 0.4, shiny: false }, 'Wreck Beach', [], Date.now());

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const campus = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
const footprint = (id) => {
  const b = campus.buildings.find((b) => b.id === id);
  if (!b) throw new Error('boot-test: building ' + id + ' is gone from data/campus.json; pick a new walk target');
  return b.p;
};
const inside = (p, x, z) => {
  let c = false;
  for (let i = 0, j = p.length / 2 - 1; i < p.length / 2; j = i++) {
    const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
/** Distance from a polygon's boundary, negative inside. */
const depth = (p, x, z) => {
  let d = Infinity;
  for (let i = 0, j = p.length / 2 - 1; i < p.length / 2; j = i++) {
    const ax = p[2 * j], az = p[2 * j + 1], bx = p[2 * i], bz = p[2 * i + 1], L2 = (bx - ax) ** 2 + (bz - az) ** 2;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2));
    d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
  }
  return inside(p, x, z) ? -d : d;
};

fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now();
const stamp = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6) + 's ';
const log = [];
const note = (line) => { log.push(stamp() + line); };
const say = (line) => { note('[boot-test] ' + line); console.log('[' + NAME + '] ' + line); };
const failures = [];
const fail = (msg) => { failures.push(msg); say('FAIL ' + msg); };
const summary = { name: NAME, url: BASE };

const browser = await chromium.launch({
  executablePath: process.env.BOOT_CHROMIUM || undefined,
  channel: process.env.BOOT_CHROMIUM ? undefined : 'chromium',
  args: [
    '--use-gl=angle', '--use-angle=' + ANGLE, ...(ANGLE === 'swiftshader' ? ['--enable-unsafe-swiftshader'] : []), '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required', ...FLAGS,
  ],
});

/** Opens a fresh browser context (its own storage and guest account) and wires its listeners. */
async function open(name, spot) {
  const context = await browser.newContext(PHONE ? { ...devices['Pixel 7'] } : { viewport: { width: 800, height: 450 } });
  await context.addInitScript(([seed, spot, keep]) => {
    let s = seed >>> 0;
    Math.random = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    if (spot) localStorage.setItem('ubcsim.spot', JSON.stringify(spot));
    const getContext = HTMLCanvasElement.prototype.getContext;
    window.__bootGL = [];
    HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
      const gl = /^webgl/.test(kind);
      if (gl && !this.__bootGL) {
        this.__bootGL = true;
        window.__bootGL.push(new Error().stack.split('\n').slice(2, 6).map((l) => l.trim()).join(' < '));
      }
      return getContext.call(this, kind, gl ? { ...attrs, preserveDrawingBuffer: true } : attrs);
    };
    window.__bootShaders = { linked: 0, body: 0, failed: [], drawn: [], late: [] };
    window.__bootSources = [];
    for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
      if (!C) continue;
      const P = C.prototype, source = new WeakMap(), attached = new WeakMap();
      const { shaderSource, attachShader, linkProgram, useProgram, deleteProgram } = P, broken = new WeakMap();
      P.shaderSource = function (sh, text) { source.set(sh, text); return shaderSource.call(this, sh, text); };
      P.attachShader = function (prog, sh) {
        if (!attached.has(prog)) attached.set(prog, []);
        attached.get(prog).push(sh);
        return attachShader.call(this, prog, sh);
      };
      // Link status is read when a program is first used or deleted, or at the summary, never right after linkProgram:
      // reading it there would wait for every link in turn and hide KHR_parallel_shader_compile from the boot's times.
      const pending = new Map();
      const settle = (gl, prog) => {
        const shaders = pending.get(prog);
        pending.delete(prog);
        const body = shaders.some((sh) => (source.get(sh) || '').includes('bodySplat('));
        if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
          window.__bootShaders.linked++;
          if (body) window.__bootShaders.body++;
          return;
        }
        const logs = shaders.map((sh) => {
          const log = gl.getShaderInfoLog(sh), line = /ERROR: \d+:(\d+)/.exec(log || '');
          const at = line && (source.get(sh) || '').split('\n')[line[1] - 1];
          return log && (at ? 'at `' + at.trim().slice(0, 120) + '`: ' : '') + log;
        }).concat(gl.getProgramInfoLog(prog)).filter(Boolean);
        const why = (body ? 'avatar program: ' : '') + logs.join(' ').replace(/\s+/g, ' ').trim().slice(0, 400);
        broken.set(prog, why);
        window.__bootShaders.failed.push(why);
      };
      (window.__bootSettle ||= []).push(() => {
        for (const [prog, shaders] of pending) if (shaders.gl) settle(shaders.gl, prog);
      });
      P.linkProgram = function (prog) {
        linkProgram.call(this, prog);
        const shaders = [...(attached.get(prog) || [])];
        shaders.gl = this;
        pending.set(prog, shaders);
        if (keep && document.body?.classList.contains('intro')) {
          const text = shaders.map((sh) => source.get(sh) || '');
          window.__bootSources.push({ vs: text.find((t) => /gl_Position/.test(t)) || text[0], fs: text.find((t) => !/gl_Position/.test(t)) || text[1] });
        }
        if (document.body && !document.body.classList.contains('intro') && !window.ubcWarm?.task) {
          const name = /#define SHADER_NAME (\S+)/.exec(shaders.map((sh) => source.get(sh) || '').join('\n'));
          window.__bootShaders.late.push((name ? name[1] : '?') + ' on ' + (this.canvas.id ? '#' + this.canvas.id : this.canvas.className ? '.' + this.canvas.className.split(' ')[0] : 'a canvas'));
        }
      };
      P.deleteProgram = function (prog) {
        if (prog && pending.has(prog)) settle(this, prog);
        return deleteProgram.call(this, prog);
      };
      P.useProgram = function (prog) {
        if (prog && pending.has(prog)) settle(this, prog);
        if (prog && broken.has(prog)) {
          window.__bootShaders.drawn.push(broken.get(prog));
          broken.delete(prog);
        }
        return useProgram.call(this, prog);
      };
    }
    const census = (window.__bootCalls = { frames: 0, n: 0, total: {}, recent: [{}], stacks: {} });
    const STACKED = new Set(['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'readPixels', 'getBufferSubData', 'clientWaitSync', 'getError', 'renderbufferStorageMultisample', 'texStorage2D']);
    const size = (a) => {
      for (const x of a) {
        if (x && typeof x === 'object' && 'byteLength' in x) return x.byteLength;
        if (x && typeof x === 'object' && (x.width || x.videoWidth)) return (x.width || x.videoWidth) * (x.height || x.videoHeight) * 4;
      }
      return 0;
    };
    for (const C of [window.WebGL2RenderingContext]) {
      if (!C) continue;
      const P = C.prototype;
      for (const name of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'copyTexSubImage2D', 'generateMipmap', 'texStorage2D', 'renderbufferStorage', 'renderbufferStorageMultisample', 'blitFramebuffer', 'readPixels', 'getBufferSubData', 'fenceSync', 'clientWaitSync', 'getSyncParameter', 'getError', 'getParameter', 'getQueryParameter', 'getProgramParameter', 'getShaderParameter', 'checkFramebufferStatus', 'finish', 'flush', 'createTexture', 'deleteTexture', 'createBuffer', 'deleteBuffer', 'createFramebuffer', 'deleteFramebuffer', 'invalidateFramebuffer']) {
        const fn = P[name];
        if (!fn) continue;
        P[name] = function (...a) {
          if (document.body && !document.body.classList.contains('intro')) {
            const f = census.recent[0], bytes = name === 'bufferData' && typeof a[1] === 'number' ? a[1] : name === 'bufferSubData' && a[4] ? a[4] * a[2].BYTES_PER_ELEMENT : size(a);
            const e = f[name] || (f[name] = [0, 0]);
            e[0]++;
            e[1] += bytes;
            if (STACKED.has(name) && ++census.n % 20 === 0) {
              const k = name + ' ' + (new Error().stack.split('\n').slice(2, 5).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '(').slice(0, 70)).join(' < '));
              census.stacks[k] = (census.stacks[k] || 0) + 1;
            }
          }
          return fn.apply(this, a);
        };
      }
    }
    const rotate = () => {
      if (document.body && !document.body.classList.contains('intro')) {
        census.frames++;
        for (const [k, [n, b]] of Object.entries(census.recent[0])) {
          const t = census.total[k] || (census.total[k] = [0, 0]);
          t[0] += n;
          t[1] += b;
        }
        census.recent.unshift({});
        census.recent.length = Math.min(census.recent.length, 4);
      }
      requestAnimationFrame(rotate);
    };
    requestAnimationFrame(rotate);
    const brief = (f) => Object.entries(f).map(([k, [n, b]]) => k + ' ' + n + (b ? ' ' + (b / 1048576).toFixed(1) + 'MB' : '')).join(', ');
    window.__bootOut = [];
    try {
      new PerformanceObserver((l) => {
        if (document.body?.classList.contains('intro') !== false) return;
        for (const e of l.getEntries()) {
          const js = e.scripts.reduce((t, s) => t + s.duration, 0);
          if (e.duration - js > 250) window.__bootOut.push([Math.round(e.duration), Math.round(js), census.recent.slice(1).map(brief).join(' | ')]);
        }
      }).observe({ type: 'long-animation-frame' });
    } catch {}
    window.__bootFrames = 0;
    window.__bootGame = 0;
    let last = 0;
    const tick = (now) => {
      if (last) window.__bootGame += Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      window.__bootFrames++;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.addEventListener('unhandledrejection', (e) => {
      const r = e.reason;
      console.error('[boot-test] unhandledrejection: ' + (r && r.stack ? r.stack : String(r)));
    });
  }, [SEED, spot || null, !!PROGRAMS]);
  await context.route(/\/api\/(save|econ)(\?|$)/, async (route) => {
    const res = await route.fetch();
    let body;
    try { body = await res.json(); } catch { return route.fulfill({ response: res }); }
    const seed = (o) => {
      if (!o || typeof o !== 'object') return;
      if (o.sections && typeof o.sections === 'object') {
        for (const [k, v] of Object.entries(CAUGHT)) {
          const sec = (o.sections[SECTION_OF[k]] ||= { v: 1, keys: {} });
          sec.keys = { ...sec.keys, [k]: v };
        }
      }
      for (const v of Object.values(o)) seed(v);
    };
    if (route.request().method() === 'GET' && /\/api\/save/.test(route.request().url()) && body && typeof body === 'object') body.data = { ...body.data, sections: body.data?.sections || {} };
    seed(body);
    return route.fulfill({ response: res, json: body });
  });
  const page = await context.newPage();
  const b = { name, context, page, api: { session: [], save: [] }, rt: { opened: false, closed: 0, states: [] } };
  const tag = '[' + name + '] ';
  page.on('console', (m) => {
    note(tag + '[' + m.type() + '] ' + m.text());
    if (m.text().startsWith('[boot-test] unhandledrejection')) fail(name + ': ' + m.text().slice(12));
    else if (m.text().startsWith('[warm] ')) fail(name + ': ' + m.text());
    else if (m.type() === 'error' && /THREE\.WebGLProgram|\bERROR: \d+:\d+/.test(m.text())) fail(name + ': shader error in the console: ' + m.text().replace(/\s+/g, ' ').slice(0, 300));
  });
  page.on('pageerror', (e) => { note(tag + '[pageerror] ' + (e.stack || e.message)); fail(name + ': page error: ' + e.message); });
  page.on('crash', () => fail(name + ': page crashed'));
  page.on('requestfailed', (r) => note(tag + '[requestfailed] ' + r.method() + ' ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/session' && r.request().method() === 'POST') b.api.session.push(r.status());
    else if (u.pathname === '/api/save') b.api.save.push(r.request().method() + ' ' + r.status());
    if (r.status() >= 400) note(tag + '[http ' + r.status() + '] ' + r.request().method() + ' ' + r.url());
  });
  page.on('websocket', (ws) => {
    const u = new URL(ws.url());
    note(tag + '[websocket] open ' + u.pathname);
    if (u.pathname !== RT_PATH) return;
    b.rt.opened = true;
    ws.on('close', () => { b.rt.closed++; note(tag + '[websocket] closed ' + u.pathname); });
    ws.on('framesent', ({ payload }) => {
      if (typeof payload === 'string' || payload.length < 22 || payload[0] !== 1) return;
      const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
      b.rt.states.push({ at: Date.now(), x: dv.getFloat32(5, true), y: dv.getFloat32(9, true), z: dv.getFloat32(13, true) });
    });
  });
  return b;
}

async function until(b, what, fn, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (failures.length) return false;
    try { if (await fn()) return true; } catch {}
    await b.page.waitForTimeout(500);
  }
  fail(b.name + ': ' + what + ' (timed out after ' + Math.round(ms / 1000) + ' s)');
  return false;
}

/** Standard deviation of the luma of #scene scaled to 160x90 (the init script keeps WebGL drawing buffers, so this is the last frame): a blank or single-colour canvas scores near 0. Page screenshots wait for a fresh compositor frame, which takes over 30 s in software GL. */
const contrast = (b) => b.page.evaluate(() => {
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

/** Loads the game in a fresh context and runs the boot checks, which record any failure. */
async function boot(name, spot) {
  const b = await open(name, spot);
  const began = Date.now(), url = BASE + '/?autostart&quality=' + QUALITY + '&time=' + HOUR + '&weather=clear&warm=' + WARM + (IOS ? '&ios=1' : '');
  say(name + ': open ' + url + (spot ? ' at ' + spot.x + ', ' + spot.z : ''));
  await b.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!(await b.page.evaluate(() => !!document.querySelector('script[type=module][src^="/h/shell."]')))) fail(name + ': index.html does not load the hashed bundle: serve the pinned build (PIN_RELEASE=1)');
  if (await until(b, 'the shell shows the name step', () => b.page.evaluate(() => !!document.querySelector('#shell input:not([disabled])') && document.documentElement.dataset.boot === 'name'), 60000)) {
    if (await b.page.evaluate(() => window.__bootGL.length)) fail(name + ': the page made a WebGL context before the name step was done');
    await b.page.fill('#shell input', 'Boot ' + name);
    await b.page.evaluate(() => document.getElementById('shell').requestSubmit());
    say(name + ': name step done after ' + ((Date.now() - began) / 1000).toFixed(0) + ' s');
  }
  if (await until(b, 'reach play (body leaves .intro)', () => b.page.evaluate(() => !document.body.classList.contains('intro')), BOOT_MS)) say(name + ': in play after ' + ((Date.now() - began) / 1000).toFixed(0) + ' s');
  if (WARM === 'lazy' && !failures.length && await until(b, 'the lazy warm-up starts (core/perf.js warmRest)', () => b.page.evaluate(() => window.ubcWarm?.started), 30000)) {
    const t0 = Date.now();
    if (await until(b, 'the lazy warm-up finishes', () => b.page.evaluate(() => window.ubcWarm.done), BOOT_MS)) say(name + ': lazy warm-up finished ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s into play');
  }
  if (!failures.length) await until(b, 'a position packet on the realtime socket', () => b.rt.opened && b.rt.states.length > 0, 60000);
  if (!failures.length) await until(b, 'POST /api/session answers 200 or 201', () => b.api.session.some((s) => s === 200 || s === 201), 30000);
  if (!failures.length) await until(b, '/api/save answers 200', () => b.api.save.some((s) => s.endsWith(' 200')), 60000);
  if (!failures.length) {
    const frames = () => b.page.evaluate(() => window.__bootFrames);
    const f0 = await frames(), t0 = Date.now();
    while ((await frames()) - f0 < SETTLE_FRAMES && Date.now() - t0 < SETTLE_MS) await b.page.waitForTimeout(250);
    const settled = (await frames()) - f0;
    if (settled < SETTLE_FRAMES) fail(name + ': ' + settled + ' frames drawn in ' + SETTLE_MS / 1000 + ' s after play (want ' + SETTLE_FRAMES + '): the frame loop stalls');
    else {
      say(name + ': first ' + SETTLE_FRAMES + ' frames in play took ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
      const f = await frames(), t = Date.now();
      await b.page.waitForTimeout(10000);
      const fps = (((await frames()) - f) * 1000) / (Date.now() - t);
      const score = await contrast(b);
      say(name + ': ' + fps.toFixed(1) + ' fps, frame contrast ' + score.toFixed(1));
      if (score < 4) fail(name + ': the canvas looks blank (luma deviation ' + score.toFixed(1) + ')');
    }
  }
  const gl = await b.page.evaluate(() => (window.__bootSettle.forEach((f) => f()), { ...window.__bootShaders, play: !document.body.classList.contains('intro') })).catch(() => null);
  if (gl) {
    say(name + ': ' + gl.linked + ' WebGL programs linked (' + gl.body + ' avatar), ' + gl.failed.length + ' failed, ' + gl.drawn.length + ' of them drawn with');
    for (const f of gl.drawn.slice(0, 3)) fail(name + ': drew with a WebGL program that failed to compile or link: ' + f);
    for (const f of gl.failed.filter((f) => !gl.drawn.includes(f)).slice(0, 3)) fail(name + ': a WebGL program failed to compile or link: ' + f);
    if (gl.play && !gl.body) fail(name + ': the avatar program never compiled');
    if (PROGRAMS && name !== 'door') {
      const list = await b.page.evaluate(() => window.__bootSources);
      fs.writeFileSync(PROGRAMS, zlib.gzipSync(JSON.stringify(list)));
      say(name + ': wrote ' + list.length + ' program sources to ' + PROGRAMS);
    }
  }
  if (!failures.length && spot) {
    const at = latest(b), off = Math.hypot(at.x - spot.x, at.z - spot.z);
    if (off > 1.5) fail(name + ': spawned ' + off.toFixed(1) + ' m from the seeded spot (' + at.x.toFixed(1) + ', ' + at.z.toFixed(1) + '): is the ground there still open?');
  }
  summary[name] = { session: b.api.session, save: b.api.save };
  return b;
}

async function close(b) {
  if (!b) return;
  summary[b.name] = { ...summary[b.name], realtime: { opened: b.rt.opened, packets: b.rt.states.length, closes: b.rt.closed } };
  if (failures.some((f) => f.startsWith(b.name + ':'))) {
    try { await b.page.screenshot({ path: path.join(OUT, NAME + '-' + b.name + '-failure.png'), timeout: 60000 }); } catch (e) { note('[boot-test] screenshot failed: ' + e.message); }
  }
  await b.context.close().catch(() => {});
}

/** Why a hold that stopped on the wall-clock cap fell short, so a slow runner reads as one rather than as a game bug. */
const slow = (h) => (h.capped ? ' (frames too slow: the hold hit its ' + HOLD_MS / 1000 + ' s cap after ' + h.held.toFixed(2) + ' s of game time)' : '');

const latest = (b) => b.rt.states[b.rt.states.length - 1];
const gameTime = (b) => b.page.evaluate(() => window.__bootGame);
const keys = (b, type, codes) => b.page.evaluate(([type, codes]) => {
  for (const code of codes) window.dispatchEvent(new KeyboardEvent(type, { code, key: code.slice(3).toLowerCase(), bubbles: true }));
}, [type, codes]);

/** Holds keys for up to the given seconds of game time, or until done(packets so far) is true, then waits for a packet
 * sent after release. Returns the packets, the last position and the game time held. */
async function hold(b, codes, game, done) {
  const first = b.rt.states.length, start = latest(b), g0 = await gameTime(b), f0 = await b.page.evaluate(() => window.__bootFrames), began = Date.now();
  await keys(b, 'keydown', codes);
  let held = 0;
  while (!failures.length && Date.now() - began < HOLD_MS) {
    held = (await gameTime(b)) - g0;
    if (held >= game || (done && done(b.rt.states.slice(first)))) break;
    await b.page.waitForTimeout(100);
  }
  await keys(b, 'keyup', codes);
  const released = Date.now(), frames = (await b.page.evaluate(() => window.__bootFrames)) - f0;
  while (latest(b).at <= released && Date.now() - released < 30000) await b.page.waitForTimeout(200);
  const path = [start, ...b.rt.states.slice(first)];
  note('[boot-test] ' + b.name + ': held ' + (codes.join('+') || 'nothing') + ' for ' + held.toFixed(2) + ' s game time (' + frames + ' frames, ' + ((released - began) / 1000).toFixed(1) + ' s), now at ' + latest(b).x.toFixed(2) + ', ' + latest(b).z.toFixed(2));
  return { path, start, end: latest(b), held, capped: released - began >= HOLD_MS };
}

async function wallWalk(b) {
  const p = footprint(WALL.building), [ax, az, bx, bz] = WALL.edge, L = Math.hypot(bx - ax, bz - az);
  const tx = (bx - ax) / L, tz = (bz - az) / L;
  const gap = (s) => depth(p, s.x, s.z), along = (s) => s.x * tx + s.z * tz;
  const tunnelled = (path) => path.find((s) => inside(p, s.x, s.z));
  const r = { start: +gap(latest(b)).toFixed(2) };

  const go = await hold(b, ['KeyW'], 3, (path) => path.length && gap(path[path.length - 1]) < 0.8);
  const push = await hold(b, ['KeyW'], 0.5);
  r.contact = +gap(push.end).toFixed(2);
  say('wall: from ' + r.start + ' m to ' + r.contact + ' m off ' + WALL.label);
  let bad = tunnelled([...go.path, ...push.path]);
  if (bad) return fail('wall: walking into ' + WALL.label + ' put the player inside the building at (' + bad.x.toFixed(1) + ', ' + bad.z.toFixed(1) + '): tunnelled');
  if (r.contact > 1.2) return fail('wall: stopped ' + r.contact + ' m short of ' + WALL.label + ' (something else blocks the way, or the player is stuck)' + slow(go));

  const slide = await hold(b, ['KeyW', 'KeyA'], 1);
  r.slide = +Math.abs(along(slide.end) - along(push.end)).toFixed(2);
  say('wall: forward + strafe slid ' + r.slide + ' m along it');
  bad = tunnelled(slide.path);
  if (bad) return fail('wall: sliding along ' + WALL.label + ' put the player inside the building: tunnelled');
  if (r.slide < 0.75) return fail('wall: forward + strafe slid ' + r.slide + ' m along ' + WALL.label + ' in 1 s: stuck to the wall' + slow(slide));

  const from = gap(slide.end);
  const back = await hold(b, ['KeyS'], 2, (path) => path.length && gap(path[path.length - 1]) - from >= 1);
  r.back = +(gap(back.end) - from).toFixed(2);
  r.backSeconds = +back.held.toFixed(2);
  say('wall: backed off ' + r.back + ' m in ' + r.backSeconds + ' s');
  if (r.back < 1) fail('wall: holding S moved the player ' + r.back + ' m away from ' + WALL.label + ' in 2 s: stuck in the wall' + slow(back));
  summary.wall = r;
}

async function doorWalk(b) {
  const p = footprint(DOOR.building), gap = (s) => depth(p, s.x, s.z);
  const r = { start: +gap(latest(b)).toFixed(2) };
  const go = await hold(b, ['KeyW'], 3, (path) => path.some((s) => gap(s) <= -1.5));
  r.deepest = +Math.min(...go.path.map(gap)).toFixed(2);
  r.seconds = +go.held.toFixed(2);
  say('door: from ' + r.start + ' m outside to ' + -r.deepest + ' m inside ' + DOOR.label + ' in ' + r.seconds + ' s');
  if (r.deepest > -1.5) fail('door: walking through ' + DOOR.label + ' got ' + -r.deepest + ' m inside in 3 s (want 1.5 m): the doorway blocks' + slow(go));
  summary.door = r;
}

/** Opens the notebook (J) on each tab and fails if a page shown is blank, then fails unless the inventory's Notebook tile draws the book. */
async function books(b) {
  const press = (code) => keys(b, 'keydown', [code]).then(() => keys(b, 'keyup', [code]));
  const pagesText = () => b.page.evaluate(() => {
    const nb = document.getElementById('notebook');
    if (!nb || nb.hidden) return null;
    return [...nb.querySelectorAll(':scope .nb-book > .nb-page')].filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.textContent.trim().length);
  });
  await press('KeyJ');
  if (!(await until(b, 'the notebook opens (J)', async () => (await pagesText()) !== null, 30000))) return;
  for (const sec of await b.page.evaluate(() => [...document.querySelectorAll('#notebook [data-sec]')].map((el) => el.dataset.sec))) {
    await b.page.evaluate((sec) => document.querySelector('#notebook [data-sec="' + sec + '"]').click(), sec);
    await b.page.waitForTimeout(1500);
    const lens = await pagesText();
    say(b.name + ': notebook ' + sec + ' page text ' + JSON.stringify(lens));
    if (!lens?.length || lens.some((n) => n === 0)) fail(b.name + ': the notebook\'s ' + sec + ' pages are blank: ' + JSON.stringify(lens));
  }
  await press('KeyJ');
  await b.page.waitForTimeout(1500);
  await press('KeyI');
  await b.page.waitForTimeout(1500);
  await b.page.evaluate(() => document.querySelector('.inv-tabs [data-tab="tools"]')?.click());
  const inked = () => b.page.evaluate(() => {
    const cv = document.querySelector('canvas[data-thumb="tool:notebook"]');
    if (!cv) return 0;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
    return n;
  });
  if (await until(b, 'the inventory\'s Notebook tile draws the book', async () => (await inked()) > 0, 60000)) say(b.name + ': notebook tile ' + (await inked()) + ' px');
  await press('KeyI');
}

/** Opens Nearby (Tab) and Parcels (K) and fails if the page made more than one WebGL context: screens draw with the world's. */
async function contexts(b) {
  const press = (code) => keys(b, 'keydown', [code]).then(() => keys(b, 'keyup', [code]));
  for (const code of ['Tab', 'KeyK']) {
    await press(code);
    await b.page.waitForTimeout(3000);
    await press(code);
    await b.page.waitForTimeout(1000);
  }
  const made = await b.page.evaluate(() => window.__bootGL);
  say(b.name + ': ' + made.length + ' WebGL context(s)');
  if (made.length > 1) fail(b.name + ': ' + made.length + ' WebGL contexts (want 1, the world\'s): ' + made.slice(1).join('; '));
}

/** Opens the phone (N, or its HUD button on touch), goes home if it came up on an app, and opens every app on it, then on desktop the map (M), the tips guidebook (F2) and feedback (F8), a few seconds each. */
async function apps(b) {
  const press = (code) => keys(b, 'keydown', [code]).then(() => keys(b, 'keyup', [code]));
  const toggle = () => (PHONE ? b.page.evaluate(() => document.getElementById('phone-btn').click()) : press('KeyN'));
  await toggle();
  if (!(await until(b, 'the phone comes up', () => b.page.evaluate(() => document.getElementById('phone')?.classList.contains('held-in')), 60000))) return;
  const home = () => b.page.evaluate(() => [...document.querySelectorAll('#phone .ph-home [data-open]:not([hidden])')].map((el) => el.dataset.open));
  if (!(await home()).length) {
    say(b.name + ': the phone came up on an app (a notification it follows, such as the save nudge): going home');
    await b.page.evaluate(() => document.querySelector('#phone .ph-homebar').click());
    await until(b, 'the phone\'s home screen', async () => (await home()).length > 0, 10000);
  }
  const ids = await home();
  for (const id of ids) {
    await b.page.evaluate((id) => document.querySelector('#phone .ph-home [data-open="' + id + '"]').click(), id);
    await b.page.waitForTimeout(2500);
  }
  say(b.name + ': opened ' + ids.length + ' phone apps: ' + ids.join(' '));
  await toggle();
  await b.page.waitForTimeout(1000);
  if (PHONE) return;
  for (const code of ['KeyM', 'F2', 'F8']) {
    await press(code);
    await b.page.waitForTimeout(2500);
    await press(code === 'F8' ? 'Escape' : code);
    await b.page.waitForTimeout(1000);
  }
}

/** Fails on any WebGL program linked after play began: the warm-up behind the loader must have built every one. */
/** Reports frames in play that spent over 250 ms outside script (the GPU process, raster, decode); --max-out fails on the worst. */
async function outStalls(b) {
  const out = await b.page.evaluate(() => window.__bootOut).catch(() => []);
  const worst = out.reduce((m, [d, js]) => Math.max(m, d - js), 0);
  say(b.name + ': ' + out.length + ' frames in play over 250 ms outside script' + (out.length ? ', worst ' + worst + ' ms' : ''));
  for (const [d, js, before] of out.slice(0, 12)) say('  out ' + (d - js) + ' ms after: ' + before.slice(0, 600));
  const c = await b.page.evaluate(() => window.__bootCalls).catch(() => null);
  if (!c?.frames) return;
  const per = Object.entries(c.total).sort((x, y) => y[1][1] - x[1][1] || y[1][0] - x[1][0]);
  say(b.name + ': WebGL calls per frame in play (' + c.frames + ' frames): ' + per.map(([k, [n, by]]) => k + ' ' + (n / c.frames).toFixed(1) + (by ? ' ' + (by / c.frames / 1024).toFixed(0) + 'KB' : '')).join(', '));
  for (const [k, n] of Object.entries(c.stacks).sort((x, y) => y[1] - x[1]).slice(0, 25)) say('  ~' + n * 20 + ' ' + k);
  if (MAX_OUT && worst > MAX_OUT) fail(b.name + ': a frame in play spent ' + worst + ' ms outside script (--max-out ' + MAX_OUT + ')');
}

async function compiledInPlay(b) {
  const late = await b.page.evaluate(() => window.__bootShaders.late);
  const warm = await b.page.evaluate(() => ({ ...window.ubcWarm })).catch(() => ({}));
  if (warm.started) say(b.name + ': lazy warm-up ' + (warm.done ? 'finished' : 'still running'));
  if (warm.started && !warm.done) fail(b.name + ': the lazy warm-up (core/perf.js warmRest) never finished');
  say(b.name + ': ' + late.length + ' WebGL programs linked in play');
  const owners = log.filter((l) => l.includes('[shader] compiled in play: ')).map((l) => l.split('[shader] compiled in play: ')[1]);
  if (late.length) fail(b.name + ': ' + late.length + ' WebGL programs linked in play (the warm-up missed them): ' + [...new Set(owners.length ? owners : late)].join('; ').slice(0, 600));
}

let b = null;
try {
  if (PHONE) b = await boot('phone');
  else if (WALK === 'door') {
    b = await boot('door', DOOR.spot);
    if (!failures.length) await doorWalk(b);
  } else {
    b = await boot('desktop', WALL.spot);
    if (!failures.length) await wallWalk(b);
  }
  if (!failures.length) await books(b);
  if (!failures.length) await contexts(b);
  if (!failures.length) await apps(b);
  if (b) await compiledInPlay(b);
  if (b) await outStalls(b);
} catch (e) {
  fail('harness error: ' + (e.stack || e.message));
} finally {
  await close(b);
  Object.assign(summary, { ok: !failures.length, seconds: Math.round((Date.now() - t0) / 1000), failures });
  fs.writeFileSync(path.join(OUT, NAME + '-console.log'), log.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, NAME + '-summary.json'), JSON.stringify(summary, null, 2) + '\n');
  await browser.close().catch(() => {});
}
console.log('[' + NAME + '] ' + (failures.length ? 'FAILED' : 'ok') + ' in ' + summary.seconds + ' s');
process.exit(failures.length ? 1 : 0);
