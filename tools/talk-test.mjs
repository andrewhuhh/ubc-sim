// The Homecoming conversation (activities/quests/talk.js, quests.js) under real browser input, in Chromium: the isolated
// talk capture (tools/capture-talk.js, talk=live) runs the real Quests, Talk, Esc stack, bindings, touch controls and
// tips with a frame loop, and main.js's own source for its part (the Quests ctx's release and interrupts, focused(),
// the look listeners and every key handler, the E dispatcher among them), run with stand-in systems; still simulated:
// resolveTarget (the giver is the only target), updatePrompt, the CameraRig blend and the systems behind
// held.active and the knock screen (flags the test raises). Playwright keys and taps start the
// conversation through the giver's E target (the touch action pill on phones), step it, skip it and end it; the game's
// interruptions are raised the way main.js reports them (a held object such as the phone out, the knock screen,
// leaving play, walking off, a hidden tab), never by calling end(). Checks no double advance from held or repeated
// keys, that Skip only fast-forwards (no step moves or posts), that nothing reaches play during the conversation or
// from the press that ended it (Crouch included), that the camera, keys, look and HUD come back exactly, and that only
// still-applicable tips come back. Releases held from before it (hold-to-talk voice, a drag look) still let go; a
// late server reply never opens it over chat or Feedback; on short landscape phones it clears the tracker and both heads.
// node tools/talk-test.mjs [--out dir]   (writes the live touch layout at 390x844 and 360x740 there)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.ktx2': 'application/octet-stream' };
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? path.resolve(process.argv[oi + 1]) : null;
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  ' + JSON.stringify(got))); };
const GUARD = 500;

async function open(viewport, touch, step = 0) {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) }), page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?talk=live&step=' + step);
  await page.waitForFunction(() => window.capture, null, { timeout: 90000 });
  const cap = await page.evaluate(() => window.capture);
  if (!cap.ok) throw new Error(cap.error);
  await page.evaluate(async () => {
    const { Tips } = await import('/src/ui/tips.js');
    if (!document.getElementById('tip-stack')) document.body.append(Object.assign(document.createElement('div'), { id: 'tip-stack' }));
    window.tips = new Tips(() => {});
    window.talk.quests.ctx.tips = window.tips;
  });
  const view = () => page.evaluate(() => window.talk.view());
  const frames = (n = 3) => page.evaluate((n) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  const settle = async () => { await frames(); return view(); };
  const reset = () => page.evaluate(() => window.talk.reset());
  const started = () => page.waitForFunction(() => window.talk.view().active, null, { timeout: 5000 }).then(() => true, () => false);
  return { ctx, page, view, settle, frames, reset, started, errors };
}
const center = async (page, sel) => { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

// Desktop: keyboard and mouse.
{
  const { ctx, page, view, settle, frames, reset, started, errors } = await open({ width: 1280, height: 720 }, false, 0);
  await page.evaluate(() => { window.talk.still = true; window.talk.rest(); });
  const yaw0 = (await view()).yaw;
  await page.evaluate(() => window.tips.show('quest'));
  await page.keyboard.down('KeyE'); await page.keyboard.down('KeyE'); await page.keyboard.up('KeyE');
  check(await started(), 'desktop: E on the giver (the E dispatcher, then the server) starts the conversation');
  let v = await settle();
  check(v.line === 0 && v.posts === 1 && v.step === 1 && v.of === 3, 'desktop: meeting moves the step once and opens on the fish conversation, the held E adds nothing', v);
  check(v.toggles === 0 && !v.keys.includes('KeyE'), 'desktop: that E never falls through to play (no bike toggle)', v);
  check(await page.evaluate(() => !window.tips.active), 'desktop: the Talk to the Thunderbird tip goes once you talk');
  await page.mouse.move(400, 300); await page.mouse.move(700, 320);
  check((await view()).yaw === yaw0, 'desktop: mouse look is held while it runs');
  const caps = () => page.evaluate(() => ({ skip: document.querySelector('.talk-skip')?.innerText.replace(/\s+/g, ' ').trim(), skipKey: document.querySelector('.talk-skip kbd')?.textContent, next: document.querySelector('.talk-next kbd')?.dataset.k }));
  let k = await caps();
  check(k.skip?.toLowerCase() === 'esc skip' && k.skipKey === 'Esc' && k.next === 'KeyE', 'desktop: Skip shows its Esc keycap and Next the interact key', k);
  k = await page.evaluate(async () => {
    const { bindings: K } = await import('/src/core/bindings.js');
    const was = K.bound('interact')[0];
    K.set('interact', 0, 'KeyF');
    window.talk.quests.talk.draw();
    const next = document.querySelector('.talk-next kbd')?.dataset.k;
    K.set('interact', 0, was);
    window.talk.quests.talk.draw();
    return { next, back: document.querySelector('.talk-next kbd')?.dataset.k };
  });
  check(k.next === 'KeyF' && k.back === 'KeyE', 'desktop: Next follows a remapped interact key', k);
  await page.keyboard.down('KeyE'); await page.keyboard.down('KeyE'); await page.keyboard.down('KeyE'); await page.keyboard.up('KeyE');
  v = await view();
  check(v.line === 1 && v.text.startsWith('You:'), 'desktop: one E press (held, with repeats) goes one line on, to the player\'s line', v);
  await page.keyboard.press('KeyE');
  v = await view();
  check(v.line === 2 && v.skip === 'hidden', 'desktop: on the last line Skip hides', v);
  await page.keyboard.press('KeyE');
  v = await settle();
  check(v.reason === 'done' && !v.active && v.restored && v.hud === 'visible' && !v.focus, 'desktop: E on the last line ends it; camera, HUD and focus back exactly', v);
  await page.keyboard.press('KeyE'); await page.keyboard.press('KeyC');
  v = await view();
  check(!v.active && v.guarded && v.toggles === 0 && v.crouches === 0 && v.posts === 1, 'desktop: E or Crouch right after the end never reaches play or talks again', v);
  await page.waitForTimeout(GUARD);
  await page.keyboard.press('KeyC');
  check((await view()).crouches === 1, 'desktop: after the guard, Crouch reaches play again');

  await page.evaluate(() => (window.game.moves = false));
  await reset();
  await page.keyboard.press('KeyE');
  check(await started(), 'desktop: talking again starts the reminder');
  v = await view();
  check(v.of === 1 && v.step === 1 && v.posts === 2, 'desktop: talking while the fish step is current moves nothing and says the reminder', v);
  await page.keyboard.press('KeyE');
  await page.waitForTimeout(GUARD);

  await page.evaluate(() => { window.game.moves = true; window.talk.step(1); });
  await reset();
  await page.keyboard.press('KeyE');
  await started();
  await frames();
  const before = await view();
  check(before.step === 2 && before.of === 3, 'desktop: handing in the fish opens the Courier conversation', before);
  await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.up('Escape');
  v = await view();
  check(v.active && v.line === 2 && !v.reason, 'desktop: Esc (held, with repeats) fast-forwards to the last line once and keeps it open', v);
  await page.keyboard.press('Escape'); await page.keyboard.press('KeyE');
  v = await view();
  check(v.active && v.line === 2 && v.toggles === 0, 'desktop: a second Esc or E right after Skip never closes the last line or reaches play', v);
  await page.waitForTimeout(GUARD);
  await page.keyboard.press('Escape');
  v = await settle();
  check(v.reason === 'done' && v.restored && v.step === before.step && v.posts === before.posts && v.tracker === before.tracker, 'desktop: Esc on the last line closes it; Skip moved no step, posted nothing, left the tracker as it was', { before, v });
  await page.waitForTimeout(GUARD);
  await page.evaluate(() => { window.game.moves = false; window.talk.step(2); });

  for (const [what, raise, clear, reason] of [
    ['the phone (a held object) coming out', () => (window.game.held.active = 'phone'), () => (window.game.held.active = null), 'held'],
    ['the fight\'s knock screen', () => (window.game.knock = true), () => (window.game.knock = false), 'knock'],
    ['leaving play', () => window.talk.setState('menu'), () => window.talk.setState('play'), 'state'],
    ['walking off out of earshot', () => window.talk.walk(5), () => window.talk.walk(-5), 'gone'],
  ]) {
    await reset();
    await page.evaluate(() => window.talk.rest());
    await page.keyboard.press('KeyE');
    check(await started(), 'desktop: talking starts before ' + what);
    await page.evaluate(raise);
    v = await settle();
    check(v.reason === reason && !v.active && !v.focus && !v.said, 'desktop: ' + what + ' ends it at once (' + reason + ')', v);
    await page.evaluate(clear);
    await page.waitForTimeout(GUARD);
    await frames();
    check((await view()).restored, 'desktop: and the camera is back exactly after ' + what);
  }
  await reset();
  await page.keyboard.press('KeyE');
  await started();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  v = await view();
  check(v.reason === 'hidden' && !v.active, 'desktop: a hidden tab ends it at once', v);
  await page.evaluate(() => { delete document.hidden; });
  await page.waitForTimeout(GUARD);

  await reset();
  await page.keyboard.down('KeyQ');
  check((await view()).voice, 'desktop: hold-to-talk voice is on while Q is held');
  await page.keyboard.press('KeyE');
  check(await started(), 'desktop: E while Q is held starts it');
  await page.keyboard.up('KeyQ');
  check(!(await view()).voice, 'desktop: releasing Q during the conversation still stops the voice', await view());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(GUARD);

  await reset();
  await page.evaluate(() => (window.talk.still = false));
  const turned0 = (await view()).turned;
  await page.mouse.move(600, 400);
  await page.mouse.down();
  await page.mouse.move(610, 400);
  await page.keyboard.press('KeyE');
  check(await started(), 'desktop: E during a drag look starts it');
  await page.mouse.up();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(GUARD);
  const turned1 = (await view()).turned;
  await page.mouse.move(700, 420); await page.mouse.move(760, 430);
  check((await view()).turned === turned1 && turned1 - turned0 <= 1, 'desktop: a drag released during the conversation never keeps turning the camera after it', { turned0, turned1, now: (await view()).turned });
  await page.evaluate(() => (window.talk.still = true));

  for (const [what, open, close] of [
    ['chat opened with T', () => page.keyboard.press('KeyT'), () => page.evaluate(() => (window.game.chat = false))],
    ['Feedback opened', () => page.evaluate(() => (window.game.feedback = true)), () => page.evaluate(() => (window.game.feedback = false))],
  ]) {
    await reset();
    await page.evaluate(() => (window.game.delay = 600));
    await page.keyboard.press('KeyE');
    await open();
    await page.waitForTimeout(900);
    v = await view();
    check(!v.active && v.posts >= 1, 'desktop: a server reply landing after ' + what + ' never opens the conversation over it', v);
    await close();
    await page.evaluate(() => (window.game.delay = 0));
    await page.waitForTimeout(GUARD);
  }

  await reset();
  await page.keyboard.down('KeyW');
  await page.keyboard.press('KeyE');
  check(await started(), 'desktop: E while W is held starts it');
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyW');
  v = await view();
  check(v.active && !v.keys.includes('KeyW'), 'desktop: the held W (its repeats) neither ends it nor keeps walking', v);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.tips.show('courierhand'));
  check(await page.evaluate(() => getComputedStyle(document.getElementById('tip-stack')).visibility === 'hidden'), 'desktop: a tip raised mid-conversation stays out of it');
  await page.keyboard.press('KeyW');
  v = await view();
  check(v.reason === 'move' && !v.active && v.played.includes('KeyW'), 'desktop: a fresh W ends it and still reaches play', v);
  check(await page.evaluate(() => window.tips.active === 'courierhand' && getComputedStyle(document.getElementById('tip-stack')).visibility === 'visible'), 'desktop: the still-applicable tip shows once it ends');
  await page.waitForTimeout(GUARD);
  const book = (fn, ...a) => page.evaluate(([fn, a]) => {
    const q = window.talk.quests, b = q.book, t = q.ctx.tracker, id = 'homecoming';
    if (fn === 'untrack') { window.talk.step(1); b.load([{ id, step: 1, done: false }], 'acct-untrack'); if (b.selected === id) b.toggle(id); t.show('track', { name: 'Rose Garden', icon: 'target', value: '900 m', dir: 1 }); }
    if (fn === 'reload') b.load([{ id, step: q.step, done: false }], 'acct-untrack');
    if (fn === 'retrack') b.toggle(id);
    if (fn === 'unpin') t.clear('track');
    return { selected: b.selected, step: q.step };
  }, [fn, a]);
  const quest = (v) => /homecoming/i.test(v.tracker || '');
  await page.evaluate(() => { window.game.moves = true; });
  await reset();
  await book('untrack');
  v = await settle();
  check(!quest(v) && /rose garden/i.test(v.tracker || ''), 'untracked: the quest leaves the tracker and the unrelated pin stays', v.tracker);
  await page.keyboard.press('KeyE');
  await started();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(GUARD);
  await page.keyboard.press('Escape');
  v = await settle();
  let b = await book('state');
  check(!v.active && v.step === 2 && b.selected === null && !quest(v) && /rose garden/i.test(v.tracker || ''), 'untracked: talking, Skip and the step it passed leave it untracked, the pin kept', { v: { step: v.step, tracker: v.tracker, active: v.active }, b });
  b = await book('reload');
  v = await settle();
  check(b.selected === null && !quest(v), 'untracked: still off after a reload', { b, tracker: v.tracker });
  b = await book('retrack');
  v = await settle();
  check(b.selected === 'homecoming' && quest(v) && /rose garden/i.test(v.tracker || ''), 'tracking it again from the Notebook brings it back under the pin', { b, tracker: v.tracker });
  await book('unpin');
  v = await settle();
  check(quest(v), 'and with the pin cleared it shows on its own', v.tracker);
  check(!errors.length, 'desktop: no page errors', errors);
  await ctx.close();
}

// Touch: taps at both phone sizes.
for (const [w, h] of [[390, 844], [360, 740]]) {
  const { ctx, page, view, settle, frames, reset, started, errors } = await open({ width: w, height: h }, true, 1);
  const tag = 'touch ' + w + 'x' + h + ': ';
  await page.evaluate(() => { window.game.moves = false; window.talk.rest(); });
  await page.waitForSelector('.t-pill[data-key="KeyE"]', { timeout: 5000 }).catch(() => {});
  const pill = await center(page, '.t-pill[data-key="KeyE"]');
  check(!!pill, tag + 'the giver\'s action pill shows');
  if (!pill) { await ctx.close(); continue; }
  await page.touchscreen.tap(pill.x, pill.y);
  check(await started(), tag + 'tapping the action pill starts the conversation');
  const painted = await page.waitForFunction(() => {
    const c = document.querySelector('.talk-panel canvas.face');
    if (!c?.width) return false;
    const t = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }), g = t.getContext('2d');
    g.drawImage(c, 0, 0);
    return g.getImageData(0, 0, c.width, c.height).data.some((x, i) => i % 4 === 3 && x > 0);
  }, null, { timeout: 5000 }).then(() => true, () => false);
  check(painted, tag + 'the speaker\'s portrait paints');
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, 'talk-live-' + w + '.png') }); }
  await page.evaluate(() => (window.talk.still = true));
  const next = await center(page, '.talk-next'), skip = await center(page, '.talk-skip');
  check(next.x > w * 0.6 && skip.x > w * 0.6 && next.y > h * 0.7, tag + 'Next and Skip sit in the lower-right thumb area', { next, skip });
  const sizes = await page.evaluate(() => ['.talk-next', '.talk-skip'].map((q) => { const b = document.querySelector(q), r = b.getBoundingClientRect(), c = getComputedStyle(b); return { w: r.width, h: r.height, bg: c.backgroundColor, img: c.backgroundImage }; }));
  check(sizes.every((b) => b.w >= 44 && b.h >= 44 && b.bg === 'rgba(0, 0, 0, 0)' && b.img === 'none'), tag + 'Next and Skip are at least 44 px with no fill', sizes);
  const kc = await page.evaluate(() => ({ kbd: document.querySelectorAll('.talk-ctl kbd').length, skip: document.querySelector('.talk-skip')?.textContent.trim().toLowerCase() }));
  check(kc.kbd === 0 && kc.skip === 'skip', tag + 'no keycaps on touch', kc);
  await page.evaluate(() => window.talk.quests.talk.end('test'));
  await page.waitForTimeout(GUARD);
  await page.evaluate(() => { window.game.moves = true; window.talk.step(1); });
  await reset();
  await page.touchscreen.tap(pill.x, pill.y);
  await started();
  await frames();
  const before = await view();
  const yaw0 = before.yaw;
  await page.touchscreen.tap(w * 0.75, h * 0.35);
  let v = await view();
  check(v.line === 0 && v.active && v.yaw === yaw0, tag + 'a tap or drag in the scene does nothing and never turns the camera', v);
  const t0 = await page.evaluate(() => performance.now());
  await page.touchscreen.tap(skip.x, skip.y);
  await page.touchscreen.tap(skip.x, skip.y);
  await page.touchscreen.tap(next.x, next.y);
  v = { ...(await view()), ms: Math.round(await page.evaluate(() => performance.now()) - t0) };
  check(v.active && v.line === 2 && !v.reason, tag + 'Skip fast-forwards to the last line; a double tap on it, or Next right after, never closes that line', v);
  await page.waitForTimeout(GUARD);
  await page.touchscreen.tap(next.x, next.y);
  v = await settle();
  check(v.reason === 'done' && v.restored && !v.focus && v.step === before.step && v.posts === before.posts, tag + 'OK closes it; camera back, and Skip moved no step and posted nothing', { before, v });
  const crouch = await center(page, '#touch .t-crouch');
  await page.touchscreen.tap(next.x, next.y);
  await page.touchscreen.tap(pill.x, pill.y);
  if (crouch) await page.touchscreen.tap(crouch.x, crouch.y);
  v = await view();
  check(v.crouches === 0 && !v.active && v.posts === before.posts, tag + 'repeat taps right after the end never press Crouch or talk again', v);
  await page.waitForTimeout(GUARD);
  if (crouch) {
    await page.touchscreen.tap(crouch.x, crouch.y);
    check((await view()).crouches === 1, tag + 'after the guard, Crouch works again');
  }
  check(!errors.length, tag + 'no page errors', errors);
  await ctx.close();
}

// Short landscape phones, with the safe insets of a notched phone: the panel clears the tracker and both heads.
for (const [w, h] of [[844, 390], [740, 360]]) {
  const { ctx, page, view, frames, started, errors } = await open({ width: w, height: h }, true, 1);
  const tag = 'landscape ' + w + 'x' + h + ': ';
  await page.evaluate(() => { const s = document.documentElement.style; s.setProperty('--ui-safe-min-t', '12px'); s.setProperty('--ui-safe-min-x', '40px'); s.setProperty('--ui-safe-min-b', '24px'); window.game.moves = true; });
  await page.waitForSelector('.t-pill[data-key="KeyE"]', { timeout: 5000 }).catch(() => {});
  const pill = await center(page, '.t-pill[data-key="KeyE"]');
  if (pill) await page.touchscreen.tap(pill.x, pill.y);
  check(await started(), tag + 'the action pill starts it');
  await page.touchscreen.tap(...Object.values(await center(page, '.talk-skip')));
  await page.waitForTimeout(700);
  await frames();
  const v = await view();
  const over = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const covers = (r, p) => r && p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  if (OUT) await page.screenshot({ path: path.join(OUT, 'talk-landscape-' + w + '.png') });
  check(v.line === 2 && !over(v.panel, v.trackerBox), tag + 'on the Courier step\'s last line the panel clears the tracker', { panel: v.panel, tracker: v.trackerBox });
  check(v.heads.every((p) => !covers(v.panel, p)), tag + 'and both heads', { panel: v.panel, heads: v.heads });
  const next = await center(page, '.talk-next');
  await page.touchscreen.tap(next.x, next.y);
  check((await view()).reason === 'done', tag + 'OK closes it');
  check(!errors.length, tag + 'no page errors', errors);
  await ctx.close();
}

await browser.close();
server.close();
console.log(failed ? failed + ' failed' : 'all pass');
process.exit(failed ? 1 : 0);
