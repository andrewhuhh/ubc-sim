// A bowl at Big Way Hot Pot under real browser input, in Chromium: the isolated live capture (tools/capture-hotpot-live.js,
// interior=bigway&hotpot=live) runs the real venue, seats, touch controls, colliders and ledger, and main.js's own source
// for the E target, the prompt and the dispatcher. Played on a phone in landscape and in portrait (taps on the scene and
// the action pills, the stick) and on desktop (keys and aim): fill a bowl, call its price, pay, cook, collect, walk to a
// chair, eat, stand part way and sit again, finish, stand; then a second bowl, leaving with a bowl in hand, the store
// closing and opening again at every step, refusals, and an ordinary seat. Any request for world, campus or terrain data
// fails it. node tools/hotpot-test.mjs [--out dir]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? path.resolve(process.argv[oi + 1]) : null;
const DATA = /^\/(api|data)\/|^\/src\/world\/world\.js$/;
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
if (OUT) fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
async function play(name, viewport, touch) {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) }), page = await ctx.newPage(), errors = [], data = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { const p = new URL(r.url()).pathname; if (DATA.test(p)) data.push(p); });
  const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + ': ' + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); return ok; };
  await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?interior=bigway@eye:1,1,1,0&hotpot=live');
  await page.waitForFunction(() => window.capture, null, { timeout: 90000 });
  const cap = await page.evaluate(() => window.capture);
  if (!cap.ok) throw new Error(cap.error);
  const cdp = await ctx.newCDPSession(page), send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const pot = (fn, ...a) => page.evaluate(([f, args]) => window.pot[f](...args), [fn, a]);
  const frames = (n = 3) => page.evaluate((k) => new Promise((r) => { const f = () => (--k < 0 ? r() : requestAnimationFrame(f)); f(); }), n);
  const view = async () => { await frames(); return pot('view'); };
  const until = async (test, ms = 12000) => { const end = Date.now() + ms; let v = await view(); while (!test(v) && Date.now() < end) v = await view(); return v; };
  const shot = async (what) => { if (OUT) await page.screenshot({ path: path.join(OUT, name + '-' + what + '.png') }); };
  const tap = async (x, y) => { await send('touchStart', [{ x, y, id: 1 }]); await send('touchEnd', []); };
  /** Presses the action showing this label: its pill on touch (which must be the thing under the finger), E on desktop. */
  const act = async (label) => {
    const v = await until((x) => x.prompt.includes(label), 2500);
    if (!check(v.prompt.includes(label), 'offers "' + label + '"', v)) throw new Error(name + ' stops at "' + label + '"');
    if (!touch) return void (await page.keyboard.press('KeyE'));
    const p = await page.locator('#touch .t-pill', { hasText: label }).first().evaluate((el) => {
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return { x, y, h: r.height, hit: el.contains(document.elementFromPoint(x, y)) };
    });
    check(v.kbd === 0, 'no keycap with "' + label + '"', v.kbd);
    if (!p.hit) check(false, 'the "' + label + '" pill is under something', p);
    await tap(p.x, p.y);
  };
  /** Points at an ingredient or a pot: a tap on it in the scene, or looking at it. */
  const aim = async (role, id) => {
    await pot('lookAt', role, id);
    await frames(2);
    if (!touch) return;
    const p = await pot('screen', role, id);
    await tap(p.x, p.y);
  };
  /** Walks to (s, t) on the stick or W, facing it, until within near m. */
  const walk = async (s, t, near = 0.3) => {
    await pot('face', s, t);
    const x = viewport.width * 0.2, y = viewport.height * 0.7;
    if (touch) { await send('touchStart', [{ x, y, id: 2 }]); await send('touchMove', [{ x, y: y - 50, id: 2 }]); } else await page.keyboard.down('KeyW');
    let v = await pot('view');
    for (const end = Date.now() + 15000; Math.hypot(v.at[0] - s, v.at[1] - t) > near && Date.now() < end; v = await pot('view')) { await pot('face', s, t); await frames(1); }
    if (touch) await send('touchEnd', []); else await page.keyboard.up('KeyW');
    await page.waitForTimeout(350);
    return Math.hypot(v.at[0] - s, v.at[1] - t) <= near;
  };
  /** Pushes the stick or W for ms, or until done(view). */
  const push = async (ms, done = () => false) => {
    const x = viewport.width * 0.2, y = viewport.height * 0.7;
    if (touch) { await send('touchStart', [{ x, y, id: 2 }]); await send('touchMove', [{ x, y: y - 50, id: 2 }]); } else await page.keyboard.down('KeyW');
    for (const end = Date.now() + ms; Date.now() < end && !done(await view()); );
    if (touch) await send('touchEnd', []); else await page.keyboard.up('KeyW');
    await page.waitForTimeout(350);
  };
  const bowls = await pot('spot', 'bowls'), scale = await pot('spot', 'scale'), order = await pot('spot', 'order'), pass = await pot('spot', 'pass'), seat = await pot('seat');
  const grab = async () => { await pot('put', bowls.s - 1.2, bowls.t + 0.1); await pot('face', bowls.s, bowls.t + 0.7, 0.95); await act('Grab a bowl'); return until((v) => v.state === 'fill'); };
  const add = async (id, label) => { await aim('pan', id); await act('Add ' + label); await page.waitForTimeout(420); };
  const callIt = async (cents) => {
    const press = async (key, label) => {
      if (!touch) return page.keyboard.press(key);
      const b = await page.locator('#touch .t-pill', { hasText: label }).first().boundingBox();
      await tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await until((v) => v.hud);
    await press('KeyD', '+10¢');
    const first = await until((v) => v.guess != null, 2000);
    let v = first;
    for (let i = 0; i < 60 && Math.abs(v.guess - cents) >= 50; i++) { await (v.guess < cents ? press('KeyW', '+$1') : press('KeyS', '−$1')); v = await view(); }
    for (let i = 0; i < 12 && Math.abs(v.guess - cents) > 5; i++) { await (v.guess < cents ? press('KeyD', '+10¢') : press('KeyA', '−10¢')); v = await view(); }
    return [first.guess, v.guess];
  };
  /** From a filled bowl to the table: weighed with a call, paid, cooked, collected and carried to a chair. */
  const weigh = async (call) => {
    check(await walk(scale.s, scale.t - 0.2, 0.35), 'walks to the scale with the bowl');
    await act('Put it on the scale');
    await until((v) => v.state === 'call');
    if (call) {
      const [first, guess] = await callIt(call);
      check(first === 1500 && Math.abs(guess - call) <= 5, 'the call starts at $15.00 and reaches ' + call, [first, guess]);
      await shot('call');
      if (touch) check((await view()).kbd === 0, 'the call panel shows no keycaps', (await view()).kbd);
      const p0 = await view();
      await push(600);
      const p1 = await view();
      check(p1.state === 'call' && Math.hypot(p1.at[0] - p0.at[0], p1.at[1] - p0.at[1]) < 0.35, 'stays at the scale while calling', [p0.at, p1.at]);
    }
    const before = await view();
    await act(call ? 'Call $' : 'Weigh it');
    const mid = await until((v) => v.state === 'weigh' && v.result);
    check(mid.shown === before.shown, 'the wallet waits for the scale', [before.shown, mid.shown]);
    const v = await until((x) => x.state !== 'weigh');
    const x = v.result, guess = call ? before.guess : null, gap = guess == null ? Infinity : Math.abs(x.price - guess), cut = gap <= 10 ? 1 : gap <= 20 ? 0.2 : gap <= 30 ? 0.1 : 0;
    check(v.state === 'broth' && x.ok && x.off === cut && x.c === x.price - Math.round(x.price * cut) && before.cents - v.cents === x.c && v.shown === '$' + (v.cents / 100).toFixed(2), 'pays once, what the scale and the call say', { x, guess, before: before.cents, after: v.cents, shown: v.shown });
    return v;
  };
  const cook = async () => {
    await pot('put', order.s, order.t - 0.1);
    await aim('broth', 'tomato');
    await act('Tomato');
    await until((v) => v.state === 'ready');
    await pot('put', pass.s + 1.2, pass.t - 0.6);
    check(await walk(pass.s, pass.t - 0.1, 0.35), 'walks to the pass');
    await act('Take your bowl');
    await until((v) => v.state === 'carry');
  };
  const toChair = async () => {
    await pot('put', seat.s - seat.ds * 1.6 - seat.dt * 0.9, seat.t - seat.dt * 1.6 - seat.ds * 0.9);
    await walk(seat.s, seat.t, 0.85);
    await act('Sit and eat');
    return until((v) => v.sitting);
  };
  const eat = async (n = 99) => {
    let v = await view();
    for (let i = 0; i < n && v.state === 'eat' && v.left > 1e-6; i++) { await act('Eat'); await page.waitForTimeout(620); v = await view(); }
    return until((x) => n < 99 || x.state === null, 3000);
  };
  const standing = async (what) => { const v = await view(); check(!v.sitting && Math.abs(v.y - v.floor) < 0.02 && v.clear, what + ' stands on the floor, clear of the furniture', v); return v; };

  try {
    await pot('pay', 6000);
    let v = await grab();
    check(v.state === 'fill' && v.picks === 0, 'takes an empty bowl', v);
    // A light bowl is refused at the scale and nothing is paid.
    await pot('put', 18.0, 8.9);
    await add('puff', 'tofu puffs');
    await shot('fill');
    const poor = await view();
    await walk(scale.s, scale.t - 0.2, 0.35);
    await act('Put it on the scale');
    await until((x) => x.state === 'call');
    await act('Weigh it');
    v = await until((x) => x.state === 'fill');
    check(v.state === 'fill' && v.cents === poor.cents && v.shown === poor.shown && v.picks === 1, 'a light bowl is refused and costs nothing', v);
    // Fill it to the brim at the pans nearest the scale, so a finger's pick is still held on the way there.
    for (const [id, label] of [['beef', 'sliced beef'], ['corn', 'corn'], ['lotus', 'lotus root'], ['shrimp', 'shrimp']]) {
      await pot('put', 18.0, { beef: 4.2, shrimp: 5.2, lotus: 6.2, corn: 7.2 }[id]);
      await add(id, label);
    }
    await pot('put', 18.0, 8.9);
    await aim('pan', 'udon');
    for (v = await view(); v.prompt.includes('Add udon'); v = await view()) { await act('Add udon'); await page.waitForTimeout(420); }
    check(v.prompt === 'Bowl is full', 'fills the bowl until it is full', v);
    const mean = await page.evaluate(async () => { const [{ INGREDIENT }, { bowlPrice }] = await Promise.all([import('/src/activities/venues/bigwaydata.js'), import('/src/economy/prices.js')]); return bowlPrice(window.pot.venue.run.picks.reduce((g, id) => g + INGREDIENT[id].g, 0)); });
    await weigh(Math.round(mean / 10) * 10);
    await shot('verdict');
    await cook();
    v = await toChair();
    check(v.sitting && v.state === 'eat', 'sits down to eat', v);
    await eat(2);
    await shot('eat');
    v = await view();
    const left = v.left;
    check(left < 1 && left > 0 && v.sitting, 'eats while seated', v);
    await push(3000, (x) => !x.sitting);
    v = await standing('moving off mid-meal');
    check(v.state === 'carry' && v.left === left, 'the bowl comes along, as full as it was', v);
    await toChair();
    v = await eat();
    check(v.state === null && v.sitting && v.prompt.includes('Stand up') && !v.prompt.includes('Eat'), 'finishes the bowl and is offered to stand', v);
    await act('Stand up');
    await until((x) => !x.sitting);
    v = await standing('after the meal');
    check(v.best.bowls === 1, 'the record counts one bowl', v.best);

    // A second bowl, with a tongful picked by a finger and then walked away from.
    v = await grab();
    check(v.picks === 0 && v.left === 1, 'a second bowl starts empty and whole', v);
    await pot('put', 18.0, 4.2);
    await add('beef', 'sliced beef');
    await walk(18.0, 8.9);
    v = await view();
    check(!v.prompt.includes('sliced beef'), 'an ingredient out of reach is let go', v);
    // Leaving puts it back.
    if (touch) {
      const w = await until((x) => x.pills.some((p) => p.includes('leave')), 9000);
      check(w.pills.some((p) => p.includes('leave')), 'the leave pill shows', w.pills);
      const b = await page.locator('#touch .t-pill', { hasText: 'leave' }).first().boundingBox();
      await send('touchStart', [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 3 }]);
      await until((x) => x.state === null, 2500);
      await send('touchEnd', []);
    } else { await page.keyboard.down('Backspace'); await until((x) => x.state === null, 2500); await page.keyboard.up('Backspace'); }
    v = await view();
    check(v.state === null && !v.bowl, 'leaving lets go of the bowl', v);

    // The store closes and opens again with a bowl in hand, on the scale's far side of paying, and at the table.
    const reopen = async (what) => {
      const cast = (await view()).cast;
      await pot('close');
      let w = await view();
      check(w.state === null && !w.bowl && !w.hud, what + ': closing lets go of the bowl', w);
      await pot('open');
      w = await view();
      check(w.state === null && w.cast === cast && !w.error, what + ': it opens again with the same people', [w.cast, cast, w.error]);
    };
    await pot('pay', 6000);
    await grab();
    await reopen('bowl in hand');
    await grab();
    for (const [id, label, t] of [['corn', 'corn', 7.2], ['corn', 'corn', 7.2], ['beef', 'sliced beef', 4.2], ['lotus', 'lotus root', 6.2], ['shrimp', 'shrimp', 5.2]]) { await pot('put', 18.0, t); await add(id, label); }
    v = await weigh(null);
    check(v.best.bowls === 2 && v.result.off === 0, 'a bowl weighed without a call pays full price', v);
    await cook();
    await toChair();
    await eat(1);
    v = await view();
    const paid = v.cents;
    await reopen('at the table');
    v = await view();
    check(v.sitting && v.prompt.includes('Stand up'), 'still seated, and offered to stand', v);
    await act('Stand up');
    await until((x) => !x.sitting);
    v = await standing('after it reopened');
    check(v.cents === paid, 'closing never pays or charges again', [v.cents, paid]);

    // Short of the full price: refused, with the bowl kept.
    await grab();
    for (const [id, label, t] of [['corn', 'corn', 7.2], ['corn', 'corn', 7.2], ['corn', 'corn', 7.2], ['beef', 'sliced beef', 4.2]]) { await pot('put', 18.0, t); await add(id, label); }
    await pot('pay', 100);
    await walk(scale.s, scale.t - 0.2, 0.35);
    await act('Put it on the scale');
    await until((x) => x.state === 'call');
    await act('Weigh it');
    v = await until((x) => x.state === 'fill');
    check(v.cents === 100 && v.picks === 4, 'a bowl past the balance is refused and kept', v);
    await reopen('refused bowl');

    // An ordinary seat, with nothing to use: E stands.
    await pot('stool');
    v = await view();
    check(v.sitting && v.prompt.endsWith('Stand up'), 'an ordinary seat offers to stand', v);
    await act('Stand up');
    await until((x) => !x.sitting);
    await standing('an ordinary seat');
  } catch (e) {
    failed++;
    console.log('FAIL ' + e.message.split('\n')[0]);
    await shot('fail');
  }
  const end = await pot('view');
  check(!end.error && !errors.length, 'no errors', [end.error, errors]);
  check(!data.length, 'no world data', data);
  await ctx.close();
}

try {
  await play('landscape', { width: 844, height: 390 }, true);
  await play('portrait', { width: 390, height: 844 }, true);
  await play('desktop', { width: 1280, height: 720 }, false);
} finally {
  await browser.close();
  server.close();
}
console.log(failed ? 'hotpot-test: ' + failed + ' failed' : 'hotpot-test: OK');
process.exit(failed ? 1 : 0);
