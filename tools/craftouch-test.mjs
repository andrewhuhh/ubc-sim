// The hidden aircraft's flight controls on a touch phone (player/cabin.js through the game's touch HUD, ui/touch.js),
// in an isolated page with no world: the stick flies (forward and back, the turn), the jump and crouch buttons are
// the throttle or collective, the seated prompt's pills get out (E) and change seat (U), and nothing shows a keycap.
// Writes screenshots with --out dir. Run: node tools/craftouch-test.mjs [--out dir]
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
const browser = await chromium.launch();
const errors = [];
const page = await browser.newPage({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2.625 });
page.on('pageerror', (e) => errors.push(e.message));
await page.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world)\.js$|terrain|campus\.json/.test(url.pathname)) {
    errors.push(url.pathname);
    return route.abort();
  }
  return route.fulfill({ path: root + url.pathname.slice(1) });
});
const cdp = await page.context().newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
const centre = (sel) => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (!el.contains(document.elementFromPoint(x, y))) throw Error(el.className + ' is not hittable');
  return { x, y, w: r.width, h: r.height };
});
const step = () => page.evaluate(() => window.__craft.step());
const results = [];
for (const [i, name] of [[0, 'floatplane'], [1, 'helicopter']]) {
  await page.goto('http://capture.test/tools/capture.html?ui=craftouch&arg=' + i);
  await page.waitForFunction(() => window.capture);
  await page.evaluate(() => { if (!window.capture.ok) throw Error(window.capture.error); });
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#touch kbd:visible').count(), 0, 'no keycaps on touch');
  const jump = await centre('#touch .t-jump'), crouch = await centre('#touch .t-crouch');
  assert.ok(jump.w >= 44 && crouch.w >= 44, 'jump and crouch are thumb-sized');
  // Up: the jump button opens the throttle or raises the collective.
  await touch('touchStart', [{ x: jump.x, y: jump.y, id: 1 }]);
  const up = await step();
  await touch('touchEnd', []);
  assert.equal(up.input[2], 1, name + ': jump is not up');
  await touch('touchStart', [{ x: crouch.x, y: crouch.y, id: 2 }]);
  const down = await step();
  await touch('touchEnd', []);
  assert.equal(down.input[2], -1, name + ': crouch is not down');
  // The stick: pushed up and to the right, while the jump button is held with the other thumb.
  const stick = await page.evaluate(() => {
    const z = document.querySelector('#touch .t-zone') || document.querySelector('#touch');
    const r = z.getBoundingClientRect();
    return { x: r.x + r.width * 0.25, y: r.y + r.height * 0.75 };
  });
  await touch('touchStart', [{ x: stick.x, y: stick.y, id: 3 }]);
  await touch('touchMove', [{ x: stick.x + 30, y: stick.y - 30, id: 3 }]);
  await touch('touchStart', [{ x: stick.x + 30, y: stick.y - 30, id: 3 }, { x: jump.x, y: jump.y, id: 4 }]);
  const both = await step();
  await page.screenshot({ path: out ? out + '/craftouch-' + name + '.png' : undefined, scale: 'css' }).catch(() => {});
  await touch('touchEnd', []);
  await step();
  assert.ok(both.input[0] > 0.3 && both.input[1] > 0.3, name + ': the stick does not fly forward and turn right (' + both.input + ')');
  assert.equal(both.input[2], 1, name + ': the collective or throttle drops while steering');
  // The seated prompt's pills: get out and change seat.
  const pills = await page.locator('#touch .t-pill').evaluateAll((b) => b.map((x) => x.textContent.trim()));
  for (const k of [0, 1]) {
    const p = await centre('#touch .t-pill >> nth=' + k);
    await touch('touchStart', [{ x: p.x, y: p.y, id: 9 }]);
    await touch('touchEnd', []);
  }
  const acts = (await step()).acts;
  assert.equal(acts.out, 1, name + ': the Get out pill');
  assert.equal(acts.swap, 1, name + ': the Change seat pill');
  results.push({ name, up: up.input[2], down: down.input[2], stick: both.input.map((v) => +v.toFixed(2)), pills });
}
await browser.close();
for (const r of results) console.log(r.name + ': up ' + r.up + ', down ' + r.down + ', stick+jump ' + r.stick.join(' ') + ', pills ' + JSON.stringify(r.pills));
console.log('craftouch-test: OK');
