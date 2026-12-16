import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const errors = [];

async function check(touch) {
  const page = await browser.newPage({ viewport: touch ? { width: 360, height: 740 } : { width: 1280, height: 800 }, hasTouch: touch, isMobile: touch });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== 'http://capture.test' || /^\/(api\/|src\/(main\.js|world\/(world|tileload|chunks)\.js)|data\/(campus|lots|world\/|terrain))/.test(pathname)) {
      errors.push(pathname);
      return route.abort();
    }
    if (pathname === '/tools/capture.js') return route.fulfill({ contentType: 'text/javascript', body: '' });
    return route.fulfill({ path: fileURLToPath(new URL('..' + pathname, import.meta.url)) });
  });
  await page.goto('http://capture.test/tools/capture.html');
  await page.evaluate(async () => {
    const { fresh } = await import('/src/economy/actions.js');
    const { store } = await import('/src/core/store.js');
    const copies = [1, 2].map((i) => ({ id: 'campus.track-jacket', c: 1, u: 'cap0000' + i, s: 0, at: i }));
    store.set('ledger.base', { ...fresh(), wallet: { cents: 95000, owned: [] }, closet: { v: 2, pieces: copies } });
    const { Phone } = await import('/src/ui/phone/phone.js');
    const { shopApp } = await import('/src/ui/phone/shop.js');
    const { lookApp } = await import('/src/ui/phone/look.js');
    const { DEFAULT_LOOK } = await import('/src/player/look.js');
    const { Held } = await import('/src/player/held.js');
    const { bindings: K } = await import('/src/core/bindings.js');
    const { pushEsc, popEsc } = await import('/src/core/escape.js');
    const doc = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
    const root = Object.assign(document.createElement('div'), { id: 'phone' });
    root.append(doc.querySelector('#phone > [data-app="look"]'));
    document.body.append(root);
    const noop = () => {}, modal = () => popEsc(modal), clicks = [];
    const phone = new Phone({ root, name: () => 'Sam', isOut: () => true, place: 'UBC', buzz: noop });
    const held = new Held({ player: {}, blocked: () => false, release: noop, lock: noop });
    const look = { ...DEFAULT_LOOK, name: 'Sam' };
    const closet = lookApp({ look: () => look, update(p) { Object.assign(look, p); closet.sync(); }, rename: noop, selfie: noop, wardrobe: { owns: () => true }, closet: () => ({ pieces: copies }), wearLocal: noop, light: noop, drop: noop });
    phone.addApp(closet);
    phone.addApp(shopApp({ toast: noop, now: () => Date.UTC(2026, 11, 15, 20) }));
    held.register({ id: 'phone', key: 'phone', root, free: true, onKey: (e) => phone.onKey(e, held.esc), onEsc: () => phone.back() });
    held.open('phone');
    root.classList.add('held-in');
    K.context(() => ({}));
    phone.openApp('shop');
    Object.assign(window, { phone, held, K, clicks, look, modal: () => pushEsc(modal) });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-arm]');
      if (b) {
        clicks.push(b.dataset.act);
        e.stopPropagation();
      }
    }, true);
    addEventListener('keydown', (e) => {
      if (held.keydown(e)) e.preventDefault();
    }, true);
  });
  const press = (key) => page.keyboard.press(key);
  const caps = () => page.evaluate(() => {
    phone.syncShortcuts(held.esc);
    return [...document.querySelectorAll('button[data-phone-key][data-keycap]:enabled')].filter((b) => b.checkVisibility() && getComputedStyle(b, '::before').display !== 'none').map((b) => b.dataset.keycap);
  });
  const clicks = () => page.evaluate(() => clicks.splice(0));
  const app = () => page.evaluate(() => phone.app);
  const hero = page.locator('.ph-shop-today');
  await hero.waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (touch) {
    assert.deepEqual(await caps(), []);
    await press('4');
    await hero.tap();
    await page.tap('[data-link="look"]');
    assert.deepEqual(await caps(), []);
    await press('Escape');
    assert.equal(await app(), 'shop');
    await press('n');
    assert.equal(await page.evaluate(() => held.active), null);
    return;
  }
  await page.evaluate(() => modal());
  assert.deepEqual(await caps(), []);
  await press('4');
  assert(await hero.isVisible());
  await press('Escape');
  await caps();
  await press('BracketRight');
  await press('5');
  await press('8');
  await press('4');
  await press('BracketRight');
  await press('4');
  await press('9');
  assert.equal(await app(), 'look');
  assert.equal(await page.locator('.lk-tile[aria-current]').getAttribute('data-g'), 'campus.track-jacket|1');
  await press('5');
  await press('BracketRight');
  await press('4');
  assert.equal(await page.evaluate(() => look.fit.top[4]), 'cap00002');
  await press('Escape');
  await press('Escape');
  await press('Escape');
  assert(await hero.isVisible());
  await hero.click();
  const buy = page.locator('[data-act="buy"]');
  await press('7');
  assert.deepEqual(await caps(), ['7']);
  await page.click('[data-way="2"]');
  assert.equal(await page.locator('.armed').count(), 0);
  await press('7');
  assert.equal(await buy.innerText(), 'Click to confirm');
  assert.deepEqual(await clicks(), []);
  await page.click('.ph-up');
  await page.click('[data-open="costume.raccoon-onesie"]');
  await press('7');
  assert.equal(await buy.innerText(), 'Click to confirm');
  assert.deepEqual(await clicks(), []);
  await page.waitForTimeout(450);
  await press('7');
  assert.deepEqual(await clicks(), ['buy']);
  await press('Escape');
  await page.evaluate(() => { phone.body.scrollTop = 0; });
  await press('2');
  await page.click('[data-open="campus.wordmark-hoodie"]');
  await page.click('.ph-shop-outfit');
  await press('7');
  assert.deepEqual(await caps(), ['7']);
  await page.waitForTimeout(450);
  await press('7');
  assert.deepEqual(await clicks(), ['outfitbuy']);
  await press('Escape');
  await press('Escape');
  await page.evaluate(() => K.set('weapon3', 0, 'Digit6'));
  await press('6');
  await press('4');
  for (const [key, act] of [['7', 'boxbuy'], ['8', 'boxpack']]) {
    const b = page.locator(`[data-act="${act}"]`);
    await b.click();
    await page.waitForTimeout(450);
    assert.deepEqual(await caps(), [key]);
    assert.equal(await b.innerText(), 'Click to confirm');
    await press(key);
    assert.deepEqual(await clicks(), [act]);
    await page.mouse.move(0, 0);
    await b.blur();
    await caps();
    await page.keyboard.down(key);
    await page.waitForTimeout(450);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    assert.deepEqual(await clicks(), []);
    await b.click();
    assert.deepEqual(await clicks(), [act]);
    await b.blur();
    await caps();
  }
}

try {
  await check(false);
  await check(true);
  assert.deepEqual(errors, []);
  console.log('Shop and Closet keyboard, confirmation and touch checks passed');
} finally {
  await browser.close();
}
