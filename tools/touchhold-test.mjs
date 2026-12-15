import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();
const errors = [];
async function check(width, height, mobile) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile, deviceScaleFactor: mobile ? 2.625 : 1 });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world)\.js$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  const frame = (ms = 0) => page.evaluate((ms) => window.advance(ms), ms);
  async function load(arg) {
    await page.goto('http://capture.test/tools/capture.html?ui=touchhold&arg=' + arg);
    await page.waitForFunction(() => window.capture);
    await page.evaluate(() => {
      if (!window.capture.ok) throw Error(window.capture.error);
      let now = Math.ceil(performance.now());
      performance.now = () => now;
      window.advance = (ms) => {
        now += ms;
        return window.__hold.frame();
      };
    });
    assert.deepEqual(errors, []);
    console.log(`${width}×${height} ${arg}`);
  }
  const pill = page.locator('.t-pill[data-hold]');
  const cancel = async () => {
    await page.evaluate(() => {
      window.cancelled = false;
      addEventListener('pointercancel', () => { window.cancelled = true; }, { once: true, capture: true });
    });
    await touch('touchCancel');
    await page.waitForFunction(() => window.cancelled, null, { timeout: 1000 });
    assert.equal(await pill.evaluate((b) => getComputedStyle(b).transform), 'none');
  };
  const down = async (key) => {
    if (!mobile) return page.keyboard.down(key);
    const point = await pill.evaluate((el) => {
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      if (!el.contains(document.elementFromPoint(x, y))) throw Error('Hold button is not hittable');
      return { x, y };
    });
    await touch('touchStart', point);
    return point;
  };
  const up = (key) => mobile ? touch('touchEnd') : page.keyboard.up(key);
  for (const arg of ['shift', 'study']) {
    await load(arg);
    if (mobile && arg === 'study') {
      assert.equal(await page.locator('.t-zone:visible, .t-btn:visible, .t-stick:visible, #hud-btns:visible').count(), 0);
      assert.equal(await page.locator('.t-pill:visible').count(), 1);
      const r = await pill.boundingBox(), timer = await page.locator('#study').boundingBox();
      assert.ok(r.height >= 44 && r.y + r.height <= height - 24 && timer.y + timer.height < r.y);
    }
    if (!mobile) assert.equal(await page.locator('#touch').count(), 0);
    await down('Backspace');
    assert.ok((await frame()).held);
    await frame(105);
    await up('Backspace');
    const early = await frame(600);
    assert.equal(early.leave, 0, 'early release never exits');
    assert.equal(early.held, false);
    if (mobile) {
      assert.ok(await pill.isVisible(), 'Leave does not restart its own quiet period');
      await down();
      await frame();
      await page.evaluate(() => window.__hold.leave.touched());
      await frame(100);
      assert.equal(await pill.count(), 0);
      await up();
      assert.equal((await frame(600)).leave, 0, 'release survives removal of the captured button');
      await frame(3299);
      assert.equal(await pill.count(), 0);
      await frame(1);
      await down();
      await frame();
      await cancel();
      assert.equal((await frame(600)).leave, 0);
    }
    const point = await down('Backspace');
    await frame();
    if (mobile) {
      await page.mouse.click(point.x, point.y);
      assert.ok((await frame()).held, 'another pointer cannot end the hold');
      await frame(250);
      assert.equal(await pill.evaluate((el) => +el.style.getPropertyValue('--hold')), 0.5);
    }
    assert.equal((await frame(mobile ? 249 : 499)).leave, 0);
    assert.equal((await frame(1)).leave, 1);
    assert.equal((await frame(600)).leave, 1);
    await up('Backspace');
    assert.equal((await frame()).held, false);
  }
  await load('shop');
  if (mobile) {
    await down();
    assert.ok((await frame(70)).pressing);
    await cancel();
    const cancelled = await frame(900);
    assert.equal(cancelled.tap, 0, 'browser cancellation must not count as a tap');
    assert.equal(cancelled.hold, 0);
    assert.equal(cancelled.pressing, false);
    const point = await down();
    await frame(70);
    await touch('touchMove', { x: point.x + 20, y: point.y });
    await page.evaluate(() => {
      const { ctxEl, held } = window.__cine.touch;
      ctxEl.releasePointerCapture(held.id);
    });
    await up();
    assert.equal((await frame()).tap, 0, 'lost capture cancels before a normal release');
    await down();
    await page.evaluate(() => window.__cine.touch.reset());
    await up();
    assert.equal((await frame()).tap, 0, 'reset is not a release');
  }
  await down('KeyE');
  await frame(mobile ? 180 : 100);
  await up('KeyE');
  assert.equal((await frame()).tap, 1);
  await down('KeyE');
  await frame(300);
  await up('KeyE');
  assert.equal((await frame()).tap, 1);
  await down('KeyE');
  assert.equal((await frame(799)).hold, 0);
  assert.equal((await frame(1)).hold, 1);
  await up('KeyE');
  assert.deepEqual(await frame(), { tap: 1, hold: 1, leave: 0, held: false, pressing: false });
  assert.deepEqual(errors, []);
  await page.close();
}

try {
  for (const [w, h] of [[360, 740], [412, 915], [740, 360], [915, 412], [1280, 800]]) await check(w, h, w !== 1280);
} finally {
  await browser.close();
}
