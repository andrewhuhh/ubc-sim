// PROTOTYPE input test (AGA-581): the speaker-framed conversation (activities/quests/talkfocus.js) driven by real
// browser input in the isolated talk capture (tools/capture-talk.js, talk=live): Playwright key presses and touchscreen
// taps, live touch controls and the tips surface, no world. Checks E and Esc, synchronous ends (the last line, a hidden
// tab, a move key, with no frame in between), that nothing reaches play during the conversation or from the input that
// ended it, and that play input works again after the guard. Skip (and Esc) only fast-forward to the last line: held
// and double presses never close it or reach play, and no quest step moves or posts.
// node tools/talk-input.mjs [--out dir]   (writes the touch layout shots at 390x844 and 360x740 there)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream' };
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? path.resolve(process.argv[oi + 1]) : null;
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }).end(fs.readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

let failed = 0;
const check = (ok, what, got) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + what + (got === undefined ? '' : '  ' + JSON.stringify(got))); };

async function open(viewport, touch) {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) }), page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/tools/capture.html?talk=live&step=deliver');
  await page.waitForFunction(() => window.capture, null, { timeout: 60000 });
  const cap = await page.evaluate(() => window.capture);
  if (!cap.ok) throw new Error(cap.error);
  // What reaches play: keys and taps seen by listeners registered on window after the conversation's own, and the
  // touch controls' Crouch (its key event carries touch: true).
  await page.evaluate(() => {
    window.played = { keys: [], crouch: 0, taps: 0 };
    addEventListener('keydown', (e) => (e.touch && e.code === 'KeyC' ? window.played.crouch++ : window.played.keys.push(e.code)));
    addEventListener('pointerdown', () => window.played.taps++);
  });
  const view = () => page.evaluate(() => window.talk.view());
  const played = () => page.evaluate(() => window.played);
  const reset = () => page.evaluate(() => (window.played = { keys: [], crouch: 0, taps: 0 }));
  const restart = async () => { await page.waitForTimeout(500); await reset(); await page.evaluate(() => (window.talk.restart(), window.talk.tick(40))); };
  return { ctx, page, view, played, reset, restart, errors };
}
const center = async (page, sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

// Desktop: keyboard.
{
  const { ctx, page, view, played, restart, errors } = await open({ width: 1280, height: 720 }, false);
  await page.keyboard.press('e');
  check((await view()).line === 1, 'desktop: E goes to the next line', (await view()).said);
  check(!(await played()).keys.includes('KeyE'), 'desktop: that E never reaches play');
  await page.keyboard.press('KeyW');
  let v = await view();
  check(v.reason === 'move' && !v.active && v.restored && !v.locks, 'desktop: W ends it at once, camera and locks back with no frame between', v);
  check((await played()).keys.includes('KeyW'), 'desktop: and the W still reaches play');
  await restart();
  await page.keyboard.press('e'); await page.keyboard.press('e'); await page.keyboard.press('e');
  v = await view();
  check(v.reason === 'done' && v.restored && v.hud === 'visible', 'desktop: E on the last line ends it, HUD back', v);
  await page.keyboard.press('e');
  check(!(await played()).keys.includes('KeyE'), 'desktop: an E right after the end (the guard) never reaches play', (await played()).keys);
  await page.waitForTimeout(500);
  await page.keyboard.press('e');
  check((await played()).keys.includes('KeyE'), 'desktop: after the guard, E reaches play again');
  await restart();
  const before = await page.evaluate(() => window.talk.quest());
  await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.down('Escape'); await page.keyboard.up('Escape');
  v = await view();
  check(v.active && v.line === 2 && !v.reason, 'desktop: Esc (held, with repeats) fast-forwards to the last line once and keeps it open', v);
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.talk-skip')).visibility) === 'hidden', 'desktop: Skip hides on the last line');
  await page.keyboard.press('Escape'); await page.keyboard.press('e');
  v = await view();
  check(v.active && v.line === 2, 'desktop: a second Esc or E right after Skip never closes the last line', v);
  check(!(await played()).keys.length, 'desktop: and none of it reaches play', (await played()).keys);
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  v = await view();
  check(v.reason === 'done' && v.restored && !v.locks && !v.said, 'desktop: Esc on the last line closes it at once, bubble cleared', v);
  const after = await page.evaluate(() => window.talk.quest());
  check(after.step === before.step && after.posts === before.posts && after.tracker === before.tracker, 'desktop: Skip moves no quest step, posts nothing and leaves the tracker as it was', { before, after });
  await restart();
  await page.click('.talk-skip');
  v = await view();
  check(v.active && v.line === 2, 'desktop: clicking Skip fast-forwards to the last line', v);
  await restart();
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  v = await view();
  check(v.reason === 'hidden' && v.restored && !v.locks, 'desktop: a hidden tab ends it at once', v);
  await page.evaluate(() => { delete document.hidden; });
  await restart();
  await page.evaluate(() => window.talk.tips.show('courierhand'));
  check(!(await view()).tipShown, 'desktop: a tip raised mid-conversation stays out of it', await view());
  await page.keyboard.press('Escape'); await page.waitForTimeout(500); await page.keyboard.press('Escape');
  check((await view()).tipShown, 'desktop: and shows once it ends');
  check(!errors.length, 'desktop: no page errors', errors);
  await ctx.close();
}

// Touch: taps at both phone sizes.
for (const [w, h] of [[390, 844], [360, 740]]) {
  const { ctx, page, view, played, reset, restart, errors } = await open({ width: w, height: h }, true);
  const tag = 'touch ' + w + 'x' + h + ': ';
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: path.join(OUT, 'talk-live-' + w + '.png') }); }
  const next = await center(page, '.talk-next'), skip = await center(page, '.talk-skip');
  const stick = await page.evaluate(() => { const r = document.querySelector('#touch .t-stick, #touch [class*="stick"]')?.getBoundingClientRect(); return r ? { right: r.right } : null; });
  check(next.x > w * 0.6 && skip.x > w * 0.6, tag + 'Next and Skip sit in the lower-right thumb area', { next, skip, stick });
  const sizes = await page.evaluate(() => ['.talk-next', '.talk-skip'].map((q) => { const b = document.querySelector(q), r = b.getBoundingClientRect(), c = getComputedStyle(b); return { w: r.width, h: r.height, bg: c.backgroundColor, img: c.backgroundImage }; }));
  check(sizes.every((b) => b.w >= 44 && b.h >= 44 && b.bg === 'rgba(0, 0, 0, 0)' && b.img === 'none'), tag + 'Next and Skip are at least 44 px with no fill', sizes);
  await page.touchscreen.tap(w * 0.3, h * 0.45);
  let v = await view();
  check(v.line === 0 && v.active && (await played()).taps === 0, tag + 'a tap in a gap does nothing and never reaches play', { v, p: await played() });
  await page.touchscreen.tap(next.x, next.y);
  check((await view()).line === 1, tag + 'Next goes to the next line');
  await page.touchscreen.tap(next.x, next.y); await page.touchscreen.tap(next.x, next.y);
  v = await view();
  check(v.reason === 'done' && v.restored && !v.locks && !v.said, tag + 'Next on the last line ends it, camera back, bubble cleared', v);
  const crouch = await center(page, '#touch .t-crouch');
  await page.touchscreen.tap(next.x, next.y);
  await page.touchscreen.tap(crouch.x, crouch.y);
  check((await played()).crouch === 0, tag + 'repeat taps right after the end never press Crouch or any control', await played());
  await page.waitForTimeout(500);
  await reset();
  await page.touchscreen.tap(crouch.x, crouch.y);
  check((await played()).crouch === 1, tag + 'after the guard, Crouch works again', await played());
  await restart();
  const before = await page.evaluate(() => window.talk.quest());
  await page.touchscreen.tap(skip.x, skip.y);
  v = await view();
  check(v.active && v.line === 2 && !v.reason, tag + 'Skip fast-forwards to the last line and keeps it open', v);
  await page.touchscreen.tap(skip.x, skip.y);
  await page.touchscreen.tap(next.x, next.y);
  v = await view();
  check(v.active && v.line === 2 && (await played()).crouch === 0, tag + 'a double tap on Skip, or Next right after it, never closes the last line or presses a play control', { v, p: await played() });
  await page.waitForTimeout(500);
  await page.touchscreen.tap(next.x, next.y);
  v = await view();
  check(v.reason === 'done' && v.restored && !v.locks, tag + 'OK then closes it, camera and locks back', v);
  await page.touchscreen.tap(next.x, next.y);
  await page.touchscreen.tap(crouch.x, crouch.y);
  check((await played()).crouch === 0, tag + 'a repeat tap after OK never reaches play', await played());
  const after = await page.evaluate(() => window.talk.quest());
  check(after.step === before.step && after.posts === before.posts && after.tracker === before.tracker, tag + 'Skip moves no quest step, posts nothing and leaves the tracker as it was', { before, after });
  check(!errors.length, tag + 'no page errors', errors);
  await ctx.close();
}

await browser.close();
server.close();
console.log(failed ? failed + ' failed' : 'all pass');
process.exit(failed ? 1 : 0);
