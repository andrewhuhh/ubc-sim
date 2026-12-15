import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const browser = await chromium.launch();

async function run(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2.625 : 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://capture.test' || /^\/(api|data\/world)\/|\/(main|world|tileload|chunks)\.js$|\/(campus|lots)\.json$|terrain\.bin$/.test(url.pathname)) {
      errors.push(url.pathname);
      return route.abort();
    }
    if (url.pathname === '/src/net/ledger.js' && !url.search) return route.fulfill({
      contentType: 'text/javascript',
      body: `export * from './ledger.js?fixture';
        window.orders = [];
        export function request(action) {
          orders.push(action);
          return new Promise((resolve) => window.refuse = () => resolve({ ok: false, err: 'offline' }));
        }`,
    });
    return route.fulfill({ path: root + url.pathname.slice(1) });
  });
  const cdp = await page.context().newCDPSession(page);
  const finger = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const click = (b) => touch ? b.tap() : b.click();
  const orders = () => page.evaluate(() => window.orders);
  const load = async (arg) => {
    await page.goto('http://capture.test/tools/capture.html?ui=shop&arg=' + arg);
    await page.waitForFunction(() => window.capture);
    assert.equal(await page.evaluate(() => capture.error), undefined);
  };
  await load('packintro');
  for (const qty of [1, 10]) {
    const b = page.locator(qty === 1 ? '[data-act="boxbuy"]' : '[data-act="boxpack"]');
    const initial = await b.innerText();
    const before = await b.boundingBox(), x = before.x + before.width / 2, y = before.y + before.height / 2;
    if (touch) await finger('touchStart', [{ x, y }]);
    else { await page.mouse.move(x, y); await page.mouse.down(); }
    await page.waitForTimeout(120);
    const ratio = (await b.boundingBox()).width / before.width;
    assert.ok(ratio < 1 && ratio > 0.9);
    if (touch) await finger('touchCancel');
    else { await page.mouse.move(0, 0); await page.mouse.up(); }
    assert.deepEqual(await b.boundingBox(), before);
    assert.equal(await b.innerText(), initial);
    const count = (await orders()).length;
    await click(b);
    assert.equal(await b.innerText(), 'Click to confirm');
    assert.ok(await b.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.ok((await page.locator('.ui-arm-context').innerText()).endsWith(initial));
    assert.equal((await orders()).length, count);
    await page.waitForTimeout(400);
    await click(b);
    assert.deepEqual((await orders()).slice(count), [{ t: 'boxbuy', shop: 'phone', id: 'kitchen-reserve', ...(qty === 10 ? { qty } : {}) }]);
    assert.ok(await b.isDisabled());
    await page.evaluate(() => window.refuse());
    assert.equal(await b.innerText(), initial);
  }
  await load('item');
  const buy = page.locator('[data-act="buy"]');
  const price = await buy.innerText();
  await click(buy);
  await page.waitForTimeout(400);
  await page.locator('[data-way="0"]').evaluate((b) => b.click());
  assert.equal(await page.locator('button.armed').count(), 0);
  await click(buy);
  assert.deepEqual(await orders(), []);
  await page.waitForTimeout(400);
  await buy.evaluate((b) => {
    const link = document.createElement('button');
    link.dataset.open = 'campus.wordmark-hoodie';
    b.parentElement.append(link);
    link.click();
  });
  assert.equal(await buy.innerText(), price);
  await click(buy);
  assert.deepEqual(await orders(), []);
  assert.equal(await buy.innerText(), 'Click to confirm');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.ui-arm-context').count(), 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const box = await buy.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(120);
  assert.deepEqual(await buy.boundingBox(), box);
  await page.mouse.up();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(`${width}×${height}: Shop press, cancel, variant, reduced motion, single and pack orders OK`);
}

try {
  await run(1280, 800, false);
  await run(360, 740, true);
  await run(412, 915, true);
} finally {
  await browser.close();
}
