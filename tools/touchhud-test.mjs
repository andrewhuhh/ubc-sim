// The touch play HUD (touch.css, ui/touch.js) under real browser touch: tools/capture-touchhud.js at six phone sizes,
// driven through CDP (Input.dispatchTouchEvent, several fingers with their own ids) in headless Chromium. Simulated
// input, not a device. Checks the layout (no overlapping boxes or targets, everything inside the safe area, the notice's
// answers inside it with 44 px targets clear of its message), the movement fade (a second finger on a faded button
// turns the camera, held mic and Ping keep their press, nothing answers before the buttons show, a fresh press after),
// map taps, camera drags across the buttons and through the Jump-Emote gap, repeated and cancelled movement.
// node tools/touchhud-test.mjs                  every size; fails on the first broken check
// node tools/touchhud-test.mjs --out <dir>      also writes <dir>/<state>-<size>.png and <dir>/measures.json
// node tools/touchhud-test.mjs --report         measure and write only, no assertions (a base checkout for comparison)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const args = process.argv.slice(2), OUT = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : null, REPORT = args.includes('--report');
const SIZES = (args.includes('--sizes') ? args[args.indexOf('--sizes') + 1] : '412x915,915x412,360x740,740x360,320x568,568x320').split(',').map((s) => s.split('x').map(Number));
const FORBIDDEN = [/\/src\/main\.js$/, /\/src\/world\/world\.js$/, /\/data\/(campus|lots)\.json$/, /terrain\.bin$/, /\/data\/world\//, /\/src\/world\/(tileload|chunks)\.js$/];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const measures = {}, failures = [];
const check = (name, fn) => { if (REPORT) return; try { fn(); } catch (e) { failures.push(name + ': ' + e.message.split('\n')[0]); } };

async function open(vw, vh, arg) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), page = await ctx.newPage(), loaded = [], errors = [];
  page.on('request', (r) => loaded.push(new URL(r.url()).pathname));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?ui=touchhud&arg=' + arg);
  await page.waitForFunction(() => window.capture, null, { timeout: 90000 });
  const res = await page.evaluate(() => window.capture);
  if (!res.ok) throw new Error(res.error);
  const bad = loaded.filter((u) => FORBIDDEN.some((re) => re.test(u)));
  if (bad.length) throw new Error('loaded world data: ' + [...new Set(bad)].join(', '));
  const cdp = await ctx.newCDPSession(page), live = new Map();
  let next = 10;
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...live.values()].map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 5, radiusY: 5 })) });
  const T = {
    down: async (f, [x, y]) => { live.set(f, { x, y, id: next++ }); await send('touchStart'); },
    move: async (f, [x, y]) => { Object.assign(live.get(f), { x, y }); await send('touchMove'); },
    // touchEnd lists the fingers that lift (the others stay down); a touchMove that leaves a finger out does not lift it
    up: async (f) => { const p = live.get(f); live.delete(f); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: p.x, y: p.y, id: p.id, radiusX: 5, radiusY: 5 }] }); },
    cancel: async () => { live.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); },
    tap: async (f, p) => { await T.down(f, p); await T.up(f); },
  };
  return { ctx, page, T, errors, requests: loaded.length };
}

/** Painted box vs hit area of each tap target by hit test (elementFromPoint follows border-radius, pointer-events and pseudo-element extensions), and the clear gap between neighbouring hit areas. */
const hits = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('#hud-btns > button, #touch .t-btn, #touch .t-pill, #toast .note-act, #minimap, #cash')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 0);
  const name = (e) => e.id || e.dataset.act || (e.classList.contains('note-act') ? 'note:' + e.textContent : 'pill');
  const out = {}, edges = {};
  for (const e of els) {
    const r = e.getBoundingClientRect(), pad = 14, pts = new Set();
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let y = Math.floor(r.top - pad); y <= r.bottom + pad; y++) for (let x = Math.floor(r.left - pad); x <= r.right + pad; x++) {
      const t = document.elementFromPoint(x + 0.5, y + 0.5);
      if (t && (t === e || e.contains(t))) { pts.add(x + ',' + y); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
    }
    const k = name(e);
    edges[k] = [...pts].filter((p) => { const [x, y] = p.split(',').map(Number); return !(pts.has(x + 1 + ',' + y) && pts.has(x - 1 + ',' + y) && pts.has(x + ',' + (y + 1)) && pts.has(x + ',' + (y - 1))); }).map((p) => p.split(',').map(Number));
    out[k] = { painted: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], hit: pts.size ? [x0, y0, x1 - x0, y1 - y0] : null };
  }
  const gaps = [], keys = Object.keys(edges).filter((k) => edges[k].length);
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = out[keys[i]].hit, b = out[keys[j]].hit, dx = Math.max(a[0] - (b[0] + b[2]), b[0] - (a[0] + a[2]), 0), dy = Math.max(a[1] - (b[1] + b[3]), b[1] - (a[1] + a[3]), 0);
    if (Math.hypot(dx, dy) > 60 || [keys[i], keys[j]].sort().join() === 'cash,minimap') continue;
    let best = 1e9;
    for (const [x, y] of edges[keys[i]]) for (const [u, v] of edges[keys[j]]) best = Math.min(best, Math.hypot(x - u, y - v));
    gaps.push([keys[i], keys[j], Math.max(0, Math.round(best - 1))]);
  }
  return { targets: out, gaps: gaps.sort((p, q) => p[2] - q[2]) };
});

/** The notice: its box, its answer row, the bottom of its message and each answer's painted box and 44 px target. */
const notice = (page) => page.evaluate(() => {
  const t = document.getElementById('toast'), R = (r) => [r.left, r.top, r.right, r.bottom].map(Math.round), rng = document.createRange();
  if (t.hidden) return null;
  let textBottom = 0;
  for (const n of [t, ...t.querySelectorAll('*')]) { if (n.closest('.note-acts')) continue; for (const c of n.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { rng.selectNodeContents(c); for (const r of rng.getClientRects()) textBottom = Math.max(textBottom, r.bottom); } }
  const answers = [...t.querySelectorAll('.note-act')].map((e) => {
    const r = e.getBoundingClientRect(), a = getComputedStyle(e, '::after'), hh = a.content !== 'none' && a.position === 'absolute' ? r.height + 2 * Math.max(0, -parseFloat(a.top)) : r.height;
    return { name: e.textContent.trim(), paint: R(r), hit: [Math.round(r.left), Math.round(r.top + r.height / 2 - hh / 2), Math.round(r.right), Math.round(r.top + r.height / 2 + hh / 2)], font: getComputedStyle(e).fontSize, minHeight: getComputedStyle(e).minHeight };
  });
  return { toast: R(t.getBoundingClientRect()), textBottom: Math.round(textBottom), answers };
});

async function probe(page, T, W, H) {
  const ev = () => page.evaluate(() => { window.downs = []; window.keys = []; window.looks = 0; window.mapOpened = 0; });
  await page.evaluate(() => {
    document.addEventListener('pointerdown', (e) => window.downs.push(e.target.closest('[data-act], button, #minimap, #cash')?.id || e.target.closest('[data-act]')?.dataset.act || e.target.className || e.target.tagName), true);
    for (const t of ['keydown', 'keyup']) addEventListener(t, (e) => window.keys.push(t + ':' + e.code), true);
  });
  await ev();
  const read = () => page.evaluate(() => ({ downs: window.downs.slice(), keys: window.keys.slice(), looks: Math.round(window.looks || 0), map: window.mapOpened, stick: !!window.touchHud.tc.stick, fade: (document.body.className.match(/t-moving|t-restoring/) || ['none'])[0] }));
  const sel = (k) => (/-|minimap|cash/.test(k) ? '#' + k : '#touch [data-act="' + k + '"]');
  const centre = (k) => page.evaluate((s) => { const e = document.querySelector(s); if (!e || !e.checkVisibility()) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; }, sel(k));
  const state = (k) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); return { down: e.classList.contains('down'), opacity: +(+cs.opacity).toFixed(2), pe: cs.pointerEvents }; }, sel(k));
  const settle = async () => { for (let i = 0; i < 60 && (await page.evaluate(() => /t-moving|t-restoring/.test(document.body.className))); i++) await page.waitForTimeout(25); };
  const free = () => page.evaluate(() => {
    let best = null, bd = -1;
    const rects = [...document.querySelectorAll('#hud-btns > button, #touch .t-btn, #touch .t-pill, #minimap, #cash, #toast, #party-hud')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect());
    for (let y = 20; y < innerHeight - 20; y += 8) for (let x = innerWidth / 2 + 10; x < innerWidth - 10; x += 8) {
      if (!document.elementFromPoint(x, y)?.classList.contains('t-zone')) continue;
      const d = Math.min(...rects.map((r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))));
      if (d > bd) { bd = d; best = [Math.round(x), Math.round(y)]; }
    }
    return best;
  });
  const stick = [Math.round(W * 0.22), Math.round(H * 0.84)], go = async () => { await T.down(1, stick); await T.move(1, [stick[0] + 10, stick[1] - 34]); await page.waitForTimeout(250); };
  const FADED = ['chat', 'view', 'ping', 'bike', 'emote', 'voice', ...(H > W ? ['t-bag', 'nb-cue', 'phone-btn'] : [])];
  const out = {};
  // stick and camera at once, then the camera finger lifts
  await go();
  const spot = await free();
  await T.down(2, spot);
  for (let i = 1; i <= 5; i++) await T.move(2, [spot[0] - i * 8, spot[1] + i * 2]);
  out.concurrent = { spot, ...(await read()) };
  await T.up(2);
  out.concurrent.stickAfterCameraLift = (await read()).stick;
  // a second finger on each faded button while moving
  out.passThrough = {};
  for (const k of FADED) {
    const c = await centre(k);
    if (!c) continue;
    await ev();
    const st = await state(k);
    await T.tap(2, c);
    const r = await read();
    out.passThrough[k] = { at: c, ...st, first: r.downs[0] || 'none', keys: r.keys, stick: r.stick };
  }
  // release: fingers on Chat and the mic while they come back, the time until they answer, then fresh presses
  await ev();
  await T.up(1);
  const t0 = Date.now();
  out.restore = { events: await read() };
  const tapAt = async (k) => { const c = await centre(k), st = await state(k); await ev(); await T.tap(3, c); const r = await read(); return { ms: Date.now() - t0, at: c, ...st, first: r.downs[0] || 'none', keys: r.keys, fade: r.fade }; };
  out.restore.chatEarly = await tapAt('chat');
  await page.waitForTimeout(Math.max(0, 180 - (Date.now() - t0)));
  out.restore.chatFading = await tapAt('chat');
  await settle();
  out.restore.freshChat = (await tapAt('chat')).first;
  await page.evaluate(() => window.touchHud.tc.ctx.closeChat?.());
  // the mic just after release: in portrait it sits on the stick half, so a miss there starts the stick again
  await go();
  await T.up(1);
  const t1 = Date.now();
  await page.waitForTimeout(Math.max(0, 60 - (Date.now() - t1)));
  const vc = await centre('voice');
  await ev();
  const vst = await state('voice');
  await T.tap(3, vc);
  const vr = await read();
  out.restore.voiceEarly = { at: vc, ...vst, first: vr.downs[0] || 'none', keys: vr.keys };
  await settle();
  await ev();
  await T.tap(3, await centre('voice'));
  out.restore.freshVoice = (await read()).downs[0];
  await settle();
  // release to interactive, measured on the page's clock: stick released, then each frame until Chat takes touches again
  await go();
  out.restore.liveMs = await page.evaluate(() => new Promise((done) => {
    const b = document.querySelector('#touch [data-act="chat"]'), tc = window.touchHud.tc;
    const s = performance.now();
    tc.pointerEnd({ pointerId: tc.stick.id });
    const step = () => (getComputedStyle(b).pointerEvents === 'auto' && !/t-moving|t-restoring/.test(document.body.className) ? done(Math.round(performance.now() - s)) : performance.now() - s > 2000 ? done(-1) : requestAnimationFrame(step));
    step();
  }));
  await T.cancel();
  await settle();
  // held actions survive movement starting: hold the mic (and Ping), then move; release, and cancel
  for (const [k, cancel] of [['voice', false], ['voice', true], ['ping', false]]) {
    const c = await centre(k);
    await ev();
    await T.down(2, c);
    await page.waitForTimeout(60);
    await go();
    const during = await state(k);
    if (cancel) await T.cancel(); else await T.up(2);
    await page.waitForTimeout(40);
    const r = await read();
    if (!cancel) await T.up(1);
    await page.waitForTimeout(40);
    out['held_' + k + (cancel ? '_cancel' : '')] = { during, stickAfter: r.stick, keys: r.keys, downs: r.downs };
    await settle();
  }
  // a camera drag across the faded buttons; the stick lets go while the finger rests on one, which must not press it as it returns
  const path = [];
  for (const k of ['view', 'chat', 'ping']) { const c = await centre(k); if (c) path.push(c); }
  const s5 = await free();
  await ev();
  await T.down(2, s5);
  await T.move(2, [s5[0] - 6, s5[1]]);
  await go();
  for (const p of path) await T.move(2, p);
  await T.up(1);
  await settle();
  await page.waitForTimeout(100);
  const rest = path[path.length - 1];
  await T.move(2, [rest[0] + 2, rest[1] + 2]);
  await T.up(2);
  const r5 = await read();
  out.dragAcross = { path, looks: r5.looks, downs: r5.downs, keys: r5.keys };
  await settle();
  // repeated movement: five quick grabs and releases, then a touch cancel mid-move
  await ev();
  for (let i = 0; i < 5; i++) { await T.down(1, stick); await T.move(1, [stick[0] + 6, stick[1] - 30]); await page.waitForTimeout(40); await T.up(1); await page.waitForTimeout(60 + i * 30); }
  await go();
  await T.cancel();
  const afterCancel = await read();
  await settle();
  out.repeat = { downs: [...new Set(afterCancel.downs)], keys: afterCancel.keys, stickAfterCancel: afterCancel.stick, fadeAfterSettle: (await read()).fade };
  // map taps on the frame and its wallet edge; a drag that starts beside the frame turns the camera
  out.map = {};
  for (const k of ['minimap', 'cash']) { await ev(); await T.tap(4, await centre(k)); out.map[k] = (await read()).map; }
  // the gap between Jump and Emote: walk the line between their centres, drag from the middle of the camera run
  const g = await page.evaluate(() => {
    const c = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const a = c(document.querySelector('#touch [data-act="jump"]')), b = c(document.querySelector('#touch [data-act="emote"]')), d = Math.hypot(b[0] - a[0], b[1] - a[1]), runs = [];
    let cur = null;
    for (let t = 0; t <= d; t++) {
      const x = a[0] + ((b[0] - a[0]) * t) / d, y = a[1] + ((b[1] - a[1]) * t) / d, el = document.elementFromPoint(x, y);
      const who = el?.closest('[data-act]')?.dataset.act || (el?.classList.contains('t-zone') ? 'zone' : el?.id || 'none');
      if (!cur || cur.who !== who) runs.push((cur = { who, from: [x, y], n: 0 }));
      cur.n++;
      cur.to = [x, y];
    }
    const z = runs.filter((r) => r.who === 'zone').sort((p, q) => q.n - p.n)[0];
    return { jump: a.map(Math.round), emote: b.map(Math.round), runs: runs.map((r) => r.who + ':' + r.n), run: z?.n || 0, at: z ? [Math.round((z.from[0] + z.to[0]) / 2), Math.round((z.from[1] + z.to[1]) / 2)] : null };
  });
  if (g.at) { await ev(); await T.down(5, g.at); for (let i = 1; i <= 5; i++) await T.move(5, [g.at[0] - i * 8, g.at[1] - i * 2]); await T.up(5); const r = await read(); Object.assign(g, { first: r.downs[0], looks: r.looks }); }
  out.gap = g;
  return out;
}

for (const [W, H] of SIZES) {
  const v = W + 'x' + H;
  for (const [state, arg, move] of [['idle', 'idle', false], ['moving', 'idle', true], ['request', 'busy', false], ['request-moving', 'busy', true], ['timed', 'timed', false], ['ride', 'ride', false], ['room', 'room', false]]) {
    const { ctx, page, T, errors, requests } = await open(W, H, arg);
    try {
      if (move) { await T.down(7, [Math.round(W * 0.22), Math.round(H * 0.84)]); await T.move(7, [Math.round(W * 0.22) + 10, Math.round(H * 0.84) - 34]); await page.waitForTimeout(250); }
      const m = await page.evaluate(() => window.touchHud.measure());
      m.hits = await hits(page);
      m.notice = await notice(page);
      if (OUT) await page.screenshot({ path: path.join(OUT, state + '-' + v + '.png') });
      if (state === 'request') m.probe = await probe(page, T, W, H);
      measures[state + '-' + v] = { ...m, requests, errors };
      console.log(state + '-' + v, 'overlaps', m.overlaps.length, 'unsafe', m.unsafe.length, 'centre%', m.centrePct, 'look%', m.lookFreePct, errors.length ? 'ERR ' + errors.join('; ') : '');
      const name = state + ' ' + v;
      const clipped = await page.evaluate(() => [...document.querySelectorAll('#touch .t-pill, #touch .t-pill .t-name, #toast .note-act, #hud-btns > button')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim()));
      const want = { ride: ['bike', 'lights', 'home'], room: ['bike', 'decor'] }[state];
      if (want) check(name + ' actions at once', () => assert.deepEqual(want.filter((k) => m.taps[k]), want));
      check(name + ' labels', () => assert.deepEqual(clipped, [], 'clipped labels ' + JSON.stringify(clipped)));
      check(name + ' errors', () => assert.deepEqual(errors, []));
      check(name + ' overlaps', () => assert.deepEqual(m.overlaps, []));
      check(name + ' safe area', () => assert.deepEqual(m.unsafe, []));
      if (m.notice?.answers.length) check(name + ' notice answers', () => {
        for (const a of m.notice.answers) {
          assert.ok(a.hit[3] - a.hit[1] >= 44, a.name + ' target under 44 px');
          assert.ok(a.paint[3] - a.paint[1] <= 30, a.name + ' paints taller than the small button');
          assert.ok(a.hit[1] >= m.notice.textBottom, a.name + ' target reaches the message');
          assert.ok(a.hit[0] >= m.notice.toast[0] && a.hit[2] <= m.notice.toast[2] && a.hit[1] >= m.notice.toast[1] && a.hit[3] <= m.notice.toast[3], a.name + ' target leaves the notice');
        }
      });
      const p = m.probe;
      if (p) check(name + ' input', () => {
        assert.ok(p.concurrent.stick && p.concurrent.looks > 0 && p.concurrent.stickAfterCameraLift, 'stick and camera at once');
        for (const [k, x] of Object.entries(p.passThrough)) assert.ok(x.first === 't-zone' && !x.keys.length && x.opacity === 0 && x.stick, k + ' acted under a second finger while moving: ' + JSON.stringify(x));
        assert.equal(p.restore.chatEarly.first, 't-zone', 'Chat answered while hidden');
        assert.equal(p.restore.chatFading.first, 't-zone', 'Chat answered while fading in');
        assert.equal(p.restore.voiceEarly.first, 't-zone', 'mic answered while hidden');
        assert.equal(p.restore.freshChat, 'chat');
        assert.equal(p.restore.freshVoice, 'voice');
        assert.deepEqual(p.restore.events.keys, [], 'keys on release');
        assert.ok(p.restore.liveMs > 0 && p.restore.liveMs < 450, 'release to interactive ' + p.restore.liveMs + ' ms');
        for (const k of ['held_voice', 'held_voice_cancel']) assert.ok(p[k].during.down && p[k].during.opacity === 1 && p[k].keys.includes('keydown:KeyQ') && p[k].keys.includes('keyup:KeyQ'), k + ' ' + JSON.stringify(p[k]));
        assert.ok(p.held_ping.during.down && p.held_ping.keys.includes('keydown:MouseMiddle') && p.held_ping.keys.includes('keyup:MouseMiddle'), 'held Ping ' + JSON.stringify(p.held_ping));
        assert.ok(p.dragAcross.looks > 100 && p.dragAcross.downs.every((d) => d === 't-zone') && !p.dragAcross.keys.length, 'drag across ' + JSON.stringify(p.dragAcross));
        assert.ok(p.repeat.downs.every((d) => d === 't-zone') && !p.repeat.keys.length && !p.repeat.stickAfterCancel && p.repeat.fadeAfterSettle === 'none', 'repeat ' + JSON.stringify(p.repeat));
        assert.deepEqual(p.map, { minimap: 1, cash: 1 }, 'map taps');
        assert.ok(p.gap.first === 't-zone' && p.gap.looks > 0, 'Jump-Emote gap ' + JSON.stringify(p.gap));
      });
    } catch (e) {
      failures.push(state + ' ' + v + ': ' + e.stack);
    } finally {
      await ctx.close();
    }
  }
}
if (OUT) fs.writeFileSync(path.join(OUT, 'measures.json'), JSON.stringify(measures, null, 1));
await browser.close();
server.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(REPORT ? 'measured' : 'touch HUD ok');
